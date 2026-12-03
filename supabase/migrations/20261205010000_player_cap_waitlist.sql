-- ── A player cap, and a waitlist behind it ─────────────────────────────────
--
-- 20261201000000 left capacity out on purpose: "it needs a limit on the pack,
-- a race-free claim, and an answer for what happens at the cap". This is the
-- answer. `battlepacks.player_cap` is the limit (null: none), the claim is
-- made under the pack's row lock, and past the cap a sign-up is taken but
-- WAITLISTED rather than refused — the organiser would rather know who wants
-- in than lose them at the door.
--
-- THE RULES
--
--   * A participant is either going or on the waitlist (`waitlisted`). Going
--     is what every count means: the public `going` number, a team's headcount,
--     a team's places. A waitlisted person's choices are kept but count for
--     nothing until they move up.
--   * Joining past the cap waitlists you. The organiser's own add does NOT —
--     capacity stops players, never the organiser (the same rule team places
--     follow) — and the organiser may move anyone either way by hand.
--   * The waitlist moves up BY ITSELF when a place opens: someone leaves or
--     is removed, the organiser moves someone down, or raises or clears the
--     cap. Earliest onto the waitlist moves first, by `waitlisted_at` rather
--     than `joined_at`, so a person the organiser has just moved down does not
--     bounce straight back up by having signed up first.
--   * Lowering the cap below the people already going demotes nobody. The
--     organiser chose a number knowing who was on the list.
--
-- Nobody is told when they move up. Every path that sends mail here is built
-- around calendar adds; the page says "You're going" the next time they look.

ALTER TABLE public.battlepacks
    ADD COLUMN IF NOT EXISTS player_cap integer CHECK (player_cap IS NULL OR player_cap > 0);

COMMENT ON COLUMN public.battlepacks.player_cap IS
  'How many may be going. Null: no limit. Sign-ups past it are waitlisted; the organiser''s own adds are not.';

ALTER TABLE public.battlepack_participants
    ADD COLUMN IF NOT EXISTS waitlisted    boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS waitlisted_at timestamptz;

COMMENT ON COLUMN public.battlepack_participants.waitlisted IS
  'On the waitlist rather than going. Counts for nothing until false. Moves up automatically, earliest waitlisted_at first.';

-- The one order the waitlist is ever read in.
CREATE INDEX IF NOT EXISTS battlepack_participants_waitlist_idx
    ON public.battlepack_participants (pack_id, waitlisted_at)
    WHERE waitlisted;

-- ── Moving the waitlist up ──────────────────────────────────────────────────
--
-- Internal. Takes the pack's row lock so that a join counting places and a
-- promotion filling them cannot interleave.

CREATE OR REPLACE FUNCTION public.battlepack_promote_waitlist(pack uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  cap   integer;
  going integer;
begin
  select p.player_cap into cap from public.battlepacks p where p.id = pack for update;
  if not found then
    return;
  end if;

  select count(*) into going
  from public.battlepack_participants pt
  where pt.pack_id = pack and not pt.waitlisted;

  -- No cap: everyone waiting is going. A cap: fill the places in order.
  update public.battlepack_participants pt
  set waitlisted = false, waitlisted_at = null
  where pt.pack_id = pack
    and pt.waitlisted
    and pt.user_id in (
      select w.user_id
      from public.battlepack_participants w
      where w.pack_id = pack and w.waitlisted
      order by w.waitlisted_at nulls first, w.joined_at
      limit case when cap is null then null else greatest(cap - going, 0) end
    );
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_promote_waitlist(uuid) FROM public, anon, authenticated;

-- A place opens when somebody going leaves or is removed…
CREATE OR REPLACE FUNCTION public.battlepack_participants_promote_after_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not old.waitlisted then
    perform public.battlepack_promote_waitlist(old.pack_id);
  end if;
  return null;
end;
$function$;

DROP TRIGGER IF EXISTS battlepack_participants_promote_after_delete ON public.battlepack_participants;
CREATE TRIGGER battlepack_participants_promote_after_delete
    AFTER DELETE ON public.battlepack_participants
    FOR EACH ROW EXECUTE FUNCTION public.battlepack_participants_promote_after_delete();

-- …or when the organiser raises or clears the cap.
CREATE OR REPLACE FUNCTION public.battlepacks_promote_after_cap_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  perform public.battlepack_promote_waitlist(new.id);
  return null;
end;
$function$;

DROP TRIGGER IF EXISTS battlepacks_promote_after_cap_change ON public.battlepacks;
CREATE TRIGGER battlepacks_promote_after_cap_change
    AFTER UPDATE OF player_cap ON public.battlepacks
    FOR EACH ROW
    WHEN (new.player_cap IS DISTINCT FROM old.player_cap)
    EXECUTE FUNCTION public.battlepacks_promote_after_cap_change();

-- ── Joining takes the claim under the pack lock ─────────────────────────────

CREATE OR REPLACE FUNCTION public.battlepack_join(
    lookup text, faction uuid DEFAULT NULL, team uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    me      uuid := auth.uid();
    target  public.battlepacks%ROWTYPE;
    going   integer;
    waiting boolean := false;
BEGIN
    IF me IS NULL THEN
        RETURN false;
    END IF;

    -- FOR UPDATE on the pack: the count below has to hold for the whole
    -- transaction, or two people taking the last place both get it.
    SELECT p.* INTO target
    FROM public.battlepack_slugs s
    JOIN public.battlepacks p ON p.id = s.pack_id
    WHERE s.slug = lower(trim(lookup))
      AND p.status = 'published'
    FOR UPDATE OF p;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF target.registration_mode <> 'battlepack' THEN
        RAISE EXCEPTION 'This event does not take sign-ups on BattlePack.'
            USING ERRCODE = '42501';
    END IF;

    IF (faction IS NOT NULL OR team IS NOT NULL) AND target.signup_locked THEN
        RAISE EXCEPTION 'The organiser has locked choices for this event; you can still sign up and they will place you.'
            USING ERRCODE = '42501';
    END IF;

    -- Already on the list, either way: one join is one join.
    IF EXISTS (SELECT 1 FROM public.battlepack_participants pt
               WHERE pt.pack_id = target.id AND pt.user_id = me) THEN
        RETURN true;
    END IF;

    IF target.player_cap IS NOT NULL THEN
        SELECT count(*) INTO going
        FROM public.battlepack_participants pt
        WHERE pt.pack_id = target.id AND NOT pt.waitlisted;
        waiting := going >= target.player_cap;
    END IF;

    -- A waitlisted person may still say what they are bringing; it is kept
    -- for when they move up. Team places are not checked for them, because
    -- they are not on the team until they are going.
    PERFORM public.battlepack_check_choice(target.id, me, faction, team, NOT waiting);

    INSERT INTO public.battlepack_participants (pack_id, user_id, faction_id, team_id, waitlisted, waitlisted_at)
    VALUES (target.id, me, faction, team, waiting, CASE WHEN waiting THEN now() END);

    RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_join(text, uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_join(text, uuid, uuid) TO authenticated;

-- ── Only the going count for places ─────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.battlepack_check_choice(
    pack uuid, who uuid, faction uuid, team uuid, strict boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  p     public.battlepacks%rowtype;
  t     public.battlepack_teams%rowtype;
  taken integer;
begin
  select * into p from public.battlepacks where id = pack;
  if not found then
    raise exception 'No such event.' using errcode = 'P0002';
  end if;

  if faction is not null then
    if p.game_id is null then
      raise exception 'This event is not for one game, so there is no faction to pick.' using errcode = '22023';
    end if;
    if not exists (select 1 from public.game_factions f where f.id = faction and f.game_id = p.game_id) then
      raise exception 'That faction is not one of this game''s.' using errcode = '22023';
    end if;
  end if;

  if team is not null then
    if strict and p.team_mode <> 'player' then
      raise exception 'The organiser decides the teams for this event.' using errcode = '42501';
    end if;

    select * into t from public.battlepack_teams where id = team for update;
    if not found or t.pack_id <> pack then
      raise exception 'That team is not part of this event.' using errcode = '22023';
    end if;

    if strict and t.capacity is not null then
      -- NEW: waitlisted people hold no place on a team.
      select count(*) into taken
      from public.battlepack_participants pt
      where pt.team_id = team and pt.user_id <> who and not pt.waitlisted;
      if taken >= t.capacity then
        raise exception 'That team is full.' using errcode = 'P0001';
      end if;
    end if;
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_check_choice(uuid, uuid, uuid, uuid, boolean) FROM public, anon, authenticated;

-- ── The organiser moving somebody either way ────────────────────────────────

CREATE OR REPLACE FUNCTION public.battlepack_set_waitlisted(pack uuid, target uuid, waiting boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if auth.uid() is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.can_edit_battlepack(pack) then
    raise exception 'You cannot edit this event.' using errcode = '42501';
  end if;

  -- Moving UP ignores the cap: the organiser is who it is for. Moving DOWN
  -- stamps a fresh waitlisted_at, so the person goes to the back of the queue
  -- rather than straight back up on the promotion that follows.
  update public.battlepack_participants pt
  set waitlisted    = waiting,
      waitlisted_at = case when waiting then now() else null end
  where pt.pack_id = pack and pt.user_id = target and pt.waitlisted <> waiting;

  if not found then
    -- Already there, or not on the list at all: either way nothing to do.
    return;
  end if;

  if waiting then
    perform public.battlepack_promote_waitlist(pack);
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_set_waitlisted(uuid, uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_set_waitlisted(uuid, uuid, boolean) TO authenticated;

-- ── The roster says who is waiting ──────────────────────────────────────────

DROP FUNCTION IF EXISTS public.battlepack_roster(uuid);

CREATE OR REPLACE FUNCTION public.battlepack_roster(pack uuid)
RETURNS TABLE (
    user_id uuid, handle text, avatar_path text, joined_at timestamptz, added_by uuid,
    faction_id uuid, faction_name text, team_id uuid,
    waitlisted boolean, waitlisted_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
    select pt.user_id, up.handle, up.avatar_path, pt.joined_at, pt.added_by,
           pt.faction_id, f.name, pt.team_id,
           pt.waitlisted, pt.waitlisted_at
    from public.battlepack_participants pt
    join public.user_profiles up on up.id = pt.user_id
    left join public.game_factions f on f.id = pt.faction_id
    where pt.pack_id = pack
      and public.can_edit_battlepack(pack)
    -- Going first in sign-up order, then the waitlist in ITS order.
    order by pt.waitlisted, pt.waitlisted_at nulls first, pt.joined_at;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_roster(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_roster(uuid) TO authenticated;

-- ── Teams count the people who are going ────────────────────────────────────

CREATE OR REPLACE FUNCTION public.battlepack_teams_json(pack uuid, with_members boolean)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
    select coalesce(jsonb_agg(jsonb_build_object(
        'id',         t.id,
        'name',       t.name,
        'sort_order', t.sort_order,
        'capacity',   t.capacity,
        'count',      (select count(*) from public.battlepack_participants pt
                       where pt.team_id = t.id and not pt.waitlisted),
        'members',    case when with_members then (
            select coalesce(jsonb_agg(jsonb_build_object('handle', up.handle, 'faction', f.name)
                                      order by pt.joined_at), '[]'::jsonb)
            from public.battlepack_participants pt
            join public.user_profiles up on up.id = pt.user_id
            left join public.game_factions f on f.id = pt.faction_id
            where pt.team_id = t.id and not pt.waitlisted
        ) else null end
    ) order by t.sort_order, t.name), '[]'::jsonb)
    from public.battlepack_teams t
    where t.pack_id = pack;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_teams_json(uuid, boolean) FROM public, anon, authenticated;

-- ── The public read: going, waiting, and the cap ────────────────────────────
--
-- Identical to 20261205000000 except the three NEW lines.

create or replace function public.battlepack_by_slug(lookup text)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(
    (
      select case
        when s.pack_id is null then
          jsonb_build_object('state', 'gone', 'display_slug', s.display_slug)

        when p.status <> 'published' then
          jsonb_build_object('state', 'withdrawn', 'display_slug', s.display_slug)

        else jsonb_build_object(
          'state',        'published',
          'display_slug', s.display_slug,
          'pack', jsonb_build_object(
            'id',               p.id,
            'name',             p.name,
            'game_id',          p.game_id,
            'location_id',      p.location_id,
            'host_location_id', p.host_location_id,
            'starts_on',        p.starts_on,
            'ends_on',          p.ends_on,
            'starts_at',        p.starts_at,
            'timeline',         p.timeline,
            'schedule_shape',   p.schedule_shape,
            'recurrence',       p.recurrence,
            'interval_weeks',   p.interval_weeks,
            'days_of_week',     p.days_of_week,
            'week_of_month',    p.week_of_month,
            'until_date',       p.until_date,
            'round_length_weeks', p.round_length_weeks,
            'format',           p.format,
            'description',      p.description,
            'banner_path',      p.banner_path,
            'banner_aspect',    p.banner_aspect,
            'status',           p.status,
            'slug',             p.slug,
            'team_mode',        p.team_mode,
            'signup_locked',    p.signup_locked,
            'teams_public',     p.teams_public,
            'registration_mode', p.registration_mode,
            'address_override',  p.address_override,
            -- NEW
            'player_cap',        p.player_cap
          ),
          'game', (
            select jsonb_build_object('id', g.id, 'name', g.name, 'slug', g.slug,
                                      'icon', g.icon, 'image', g.image)
            from games g where g.id = p.game_id
          ),
          'venue', (
            select jsonb_build_object('id', l.id, 'name', l.name, 'address', l.address,
                                      'kind', l.kind, 'icon', l.icon)
            from locations l where l.id = p.location_id
          ),
          'host', (
            select jsonb_build_object('id', h.id, 'name', h.name, 'icon', h.icon)
            from locations h where h.id = p.host_location_id
          ),
          'creator', (
            select jsonb_build_object('name', coalesce(nullif(up.username, ''), nullif(up.handle, '')))
            from user_profiles up where up.id = p.owner_id
          ),
          'categories', coalesce((
            select jsonb_agg(jsonb_build_object(
              'pack_id',      c.pack_id,
              'category_key', c.category_key,
              'hidden',       c.hidden,
              'sort_order',   c.sort_order,
              'content',      c.content
            ))
            from battlepack_categories c where c.pack_id = p.id
          ), '[]'::jsonb),
          -- NEW: going counts only the people who are going; waiting is the rest.
          'going', (
            select count(*) from battlepack_participants pt where pt.pack_id = p.id and not pt.waitlisted
          ),
          'waiting', (
            select count(*) from battlepack_participants pt where pt.pack_id = p.id and pt.waitlisted
          ),
          'teams', public.battlepack_teams_json(p.id, p.teams_public),
          'factions', coalesce((
            select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name)
                             order by f.sort_order, f.name)
            from game_factions f where f.game_id = p.game_id
          ), '[]'::jsonb),
          'segments', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id',        sg.id,
              'pack_id',   sg.pack_id,
              'ordinal',   sg.ordinal,
              'starts_on', sg.starts_on,
              'ends_on',   sg.ends_on,
              'starts_at', sg.starts_at,
              'ends_at',   sg.ends_at,
              'label',     sg.label,
              'kind',      sg.kind
            ) order by sg.ordinal)
            from battlepack_schedule_segments sg where sg.pack_id = p.id
          ), '[]'::jsonb),
          'schedule', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id',               i.id,
              'pack_id',          i.pack_id,
              'segment_id',       i.segment_id,
              'ordinal',          i.ordinal,
              'kind',             i.kind,
              'label',            i.label,
              'duration_minutes', i.duration_minutes
            ) order by i.ordinal)
            from battlepack_schedule_items i where i.pack_id = p.id
          ), '[]'::jsonb)
        )
      end
      from battlepack_slugs s
      left join battlepacks p on p.id = s.pack_id
      where s.slug = lower(trim(lookup))
    ),
    jsonb_build_object('state', 'unknown')
  );
$$;
