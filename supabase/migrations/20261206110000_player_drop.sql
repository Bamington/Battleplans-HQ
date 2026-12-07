-- ── A player drops out ───────────────────────────────────────────────────────
--
-- Until now the only ways off a roster were LEAVE (delete the row) and the
-- waitlist. Both are wrong for somebody who has played: the scores and both
-- seats of every match reference the participant row ON DELETE CASCADE, so a
-- delete rewrites their opponents' records, and a waitlisted person is
-- filtered out of the public standings while their matches stay on the board.
--
-- So: one nullable column. `dropped_at` set means was going, has left, their
-- results stand, they are not paired again, and they hold no place. The row
-- stays. The packs (AMG, GW) keep a dropped player's results for exactly this
-- reason — their opponents' tiebreakers still count the games that were
-- played — and list them last.
--
-- What a drop does to the board: the dropped player's matches in rounds
-- nobody has PLAYED yet come off (a round is under way once any two-person
-- match in it has a result, reported or confirmed). A pending match in a round
-- under way stays, and the organiser decides what it was. Confirmed and
-- reported matches are never touched.
--
-- Who: a player drops themselves (from the event page) or an editor drops
-- them. Only an editor reinstates. A waitlisted person never played and simply
-- leaves, as before — the check constraint says so.
--
-- Public: `battlepacks.dropped_public` (default on) says whether readers see
-- the dropped rows at the bottom of the standings. The editor always does.
--
-- Backward compatible: additive columns with defaults, one new function,
-- widened reads. See apps/battlepack/docs/player-drop-plan.md.

ALTER TABLE public.battlepack_participants
    ADD COLUMN IF NOT EXISTS dropped_at timestamptz;

COMMENT ON COLUMN public.battlepack_participants.dropped_at IS
  'Set when a going player drops out of the event: their results stand, they are not paired again and hold no place. Null is the normal state. Written only by battlepack_set_dropped.';

ALTER TABLE public.battlepack_participants
    DROP CONSTRAINT IF EXISTS battlepack_participants_dropped_not_waiting_check;
ALTER TABLE public.battlepack_participants
    ADD CONSTRAINT battlepack_participants_dropped_not_waiting_check
    CHECK (NOT (waitlisted AND dropped_at IS NOT NULL));

ALTER TABLE public.battlepacks
    ADD COLUMN IF NOT EXISTS dropped_public boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.battlepacks.dropped_public IS
  'Readers see players who dropped out, greyed at the bottom of the standings. Off, the public table omits them; the editor always shows them.';

-- ── Dropping and reinstating ────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.battlepack_set_dropped(pack uuid, target uuid, dropped boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  uid    uuid := auth.uid();
  editor boolean;
  pt     public.battlepack_participants%rowtype;
  mid    uuid;
begin
  if uid is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  editor := public.can_edit_battlepack(pack);
  if not editor and uid <> target then
    raise exception 'You cannot edit this event.' using errcode = '42501';
  end if;
  if not dropped and not editor then
    raise exception 'Only the organiser can put you back into this event.' using errcode = '42501';
  end if;

  select * into pt
  from public.battlepack_participants x
  where x.pack_id = pack and x.user_id = target
  for update;
  if not found then
    raise exception 'That person is not on the roster.' using errcode = '23503';
  end if;
  if pt.waitlisted then
    raise exception 'Somebody on the waitlist leaves rather than drops out.' using errcode = '23514';
  end if;

  if dropped then
    if pt.dropped_at is not null then
      return;
    end if;

    update public.battlepack_participants x
    set dropped_at = now()
    where x.pack_id = pack and x.user_id = target;

    -- Their matches in rounds nobody has played yet, the bye's scores with
    -- them — the same shape as battlepack_delete_match. A round is under way
    -- once any two-person match in it has a result; a bye alone does not
    -- count, or a later round's auto-confirmed bye would pin itself.
    for mid in
      select m.id
      from public.battlepack_matches m
      where m.pack_id = pack
        and (m.player_a = target or m.player_b = target)
        and not exists (
          select 1 from public.battlepack_matches x
          where x.pack_id = pack
            and x.segment_id is not distinct from m.segment_id
            and x.item_id    is not distinct from m.item_id
            and x.player_b is not null
            and x.status <> 'pending'
        )
    loop
      delete from public.battlepack_scores sc where sc.match_id = mid and sc.pack_id = pack;
      delete from public.battlepack_matches m where m.id = mid;
    end loop;
  else
    update public.battlepack_participants x
    set dropped_at = null
    where x.pack_id = pack and x.user_id = target and x.dropped_at is not null;
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_set_dropped(uuid, uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_set_dropped(uuid, uuid, boolean) TO authenticated;

-- ── The roster says who dropped ─────────────────────────────────────────────
--
-- RETURNS TABLE changes shape, so drop and recreate. Going first, then the
-- dropped, then the waitlist in ITS order.

DROP FUNCTION IF EXISTS public.battlepack_roster(uuid);

CREATE OR REPLACE FUNCTION public.battlepack_roster(pack uuid)
RETURNS TABLE (
    user_id uuid, handle text, avatar_path text, joined_at timestamptz, added_by uuid,
    faction_id uuid, faction_name text, team_id uuid,
    waitlisted boolean, waitlisted_at timestamptz,
    dropped_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
    select pt.user_id, up.handle, up.avatar_path, pt.joined_at, pt.added_by,
           pt.faction_id, f.name, pt.team_id,
           pt.waitlisted, pt.waitlisted_at,
           pt.dropped_at
    from public.battlepack_participants pt
    join public.user_profiles up on up.id = pt.user_id
    left join public.game_factions f on f.id = pt.faction_id
    where pt.pack_id = pack
      and public.can_edit_battlepack(pack)
    order by pt.waitlisted, (pt.dropped_at is not null), pt.waitlisted_at nulls first, pt.joined_at;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_roster(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_roster(uuid) TO authenticated;

-- ── A dropped player holds no place ─────────────────────────────────────────
--
-- Every count of "going" for places now reads `not waitlisted and dropped_at
-- is null`: the team headcount, the team-capacity check, the cap check on
-- joining, the waitlist promotion, and the public going count. Identical to
-- their previous definitions except those lines.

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
                       where pt.team_id = t.id and not pt.waitlisted and pt.dropped_at is null),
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
      select count(*) into taken
      from public.battlepack_participants pt
      where pt.team_id = team and pt.user_id <> who and not pt.waitlisted and pt.dropped_at is null;
      if taken >= t.capacity then
        raise exception 'That team is full.' using errcode = 'P0001';
      end if;
    end if;
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_check_choice(uuid, uuid, uuid, uuid, boolean) FROM public, anon, authenticated;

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

    -- NEW: dropping out is not undone by signing up again.
    IF EXISTS (SELECT 1 FROM public.battlepack_participants pt
               WHERE pt.pack_id = target.id AND pt.user_id = me AND pt.dropped_at IS NOT NULL) THEN
        RAISE EXCEPTION 'You dropped out of this event. Ask the organiser to put you back in.'
            USING ERRCODE = '42501';
    END IF;

    IF EXISTS (SELECT 1 FROM public.battlepack_participants pt
               WHERE pt.pack_id = target.id AND pt.user_id = me) THEN
        RETURN true;
    END IF;

    IF target.player_cap IS NOT NULL THEN
        SELECT count(*) INTO going
        FROM public.battlepack_participants pt
        WHERE pt.pack_id = target.id AND NOT pt.waitlisted AND pt.dropped_at IS NULL;
        waiting := going >= target.player_cap;
    END IF;

    PERFORM public.battlepack_check_choice(target.id, me, faction, team, NOT waiting);

    INSERT INTO public.battlepack_participants (pack_id, user_id, faction_id, team_id, waitlisted, waitlisted_at)
    VALUES (target.id, me, faction, team, waiting, CASE WHEN waiting THEN now() END);

    RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_join(text, uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_join(text, uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.battlepack_promote_waitlist(pack uuid, skip uuid DEFAULT NULL)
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
  where pt.pack_id = pack and not pt.waitlisted and pt.dropped_at is null;

  update public.battlepack_participants pt
  set waitlisted = false, waitlisted_at = null
  where pt.pack_id = pack
    and pt.waitlisted
    and pt.user_id in (
      select w.user_id
      from public.battlepack_participants w
      where w.pack_id = pack and w.waitlisted
        and w.user_id is distinct from skip
      order by w.waitlisted_at nulls first, w.joined_at
      limit case when cap is null then null else greatest(cap - going, 0) end
    );
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_promote_waitlist(uuid, uuid) FROM public, anon, authenticated;

-- ── A dropped player is not paired again ────────────────────────────────────
--
-- The client keeps them out of the generator; these are the backstop. A NEW
-- match may not seat a dropped player (battlepack_set_pairings goes through
-- here, so it is covered). Changing an EXISTING match may — that is the
-- organiser confirming what a dropped player's last pending match was.
-- Identical to 20261205080000 except the NEW block.

CREATE OR REPLACE FUNCTION public.battlepack_set_match(
  pack uuid, round uuid, a uuid, b uuid,
  outcome text DEFAULT NULL, gp_a numeric DEFAULT NULL, gp_b numeric DEFAULT NULL,
  table_label text DEFAULT NULL, match_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  uid    uuid := auth.uid();
  r      record;
  scheme jsonb;
  oa     text := outcome;
  ob     text;
  ga     numeric := gp_a;
  gb     numeric := gp_b;
  id_out uuid;
  row_m  public.battlepack_matches%rowtype;
begin
  if uid is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.can_edit_battlepack(pack) then
    raise exception 'You cannot edit this event.' using errcode = '42501';
  end if;
  select p.scoring_scheme into scheme from public.battlepacks p where p.id = pack;
  if scheme is null then
    raise exception 'Choose how matches are scored first.' using errcode = '23514';
  end if;
  if not exists (select 1 from public.battlepack_participants pt where pt.pack_id = pack and pt.user_id = a)
     or (b is not null and not exists (select 1 from public.battlepack_participants pt where pt.pack_id = pack and pt.user_id = b)) then
    raise exception 'That person is not on the roster.' using errcode = '23503';
  end if;
  -- NEW
  if match_id is null and exists (
    select 1 from public.battlepack_participants pt
    where pt.pack_id = pack and pt.user_id in (a, b) and pt.dropped_at is not null
  ) then
    raise exception 'That person has dropped out of this event.' using errcode = '23514';
  end if;

  select * into r from public.battlepack_resolve_round(pack, round);

  if b is null then
    oa := coalesce(oa, scheme->'bye'->>'outcome');
    ga := coalesce(ga, (scheme->'bye'->>'game_points')::numeric);
    gb := null;
  end if;
  if oa is not null then
    if public.battlepack_outcome_points(scheme, oa) is null then
      raise exception 'The scheme has no outcome "%".', oa using errcode = '23514';
    end if;
    ob := case when b is null then null else public.battlepack_outcome_opposite(scheme, oa) end;
  end if;

  if match_id is null then
    insert into public.battlepack_matches
      (pack_id, segment_id, item_id, table_label, player_a, player_b, outcome_a, outcome_b,
       game_points_a, game_points_b, status, confirmed_by, confirmed_at, created_by)
    values
      (pack, r.seg, r.itm, nullif(trim(battlepack_set_match.table_label), ''), a, b, oa, ob,
       case when oa is null then null else ga end, case when oa is null then null else gb end,
       case when oa is null then 'pending' else 'confirmed' end,
       case when oa is null then null else uid end, case when oa is null then null else now() end, uid)
    returning id into id_out;
  else
    update public.battlepack_matches m
    set segment_id = r.seg, item_id = r.itm, table_label = nullif(trim(battlepack_set_match.table_label), ''),
        player_a = a, player_b = b, outcome_a = oa, outcome_b = ob,
        game_points_a = case when oa is null then null else ga end,
        game_points_b = case when oa is null then null else gb end,
        status       = case when oa is null then 'pending' else 'confirmed' end,
        reported_by  = case when oa is null then null else m.reported_by end,
        confirmed_by = case when oa is null then null else uid end,
        confirmed_at = case when oa is null then null else now() end
    where m.id = match_id and m.pack_id = pack
    returning m.id into id_out;
    if id_out is null then
      raise exception 'That match is not part of this event.' using errcode = '23503';
    end if;
  end if;

  select * into row_m from public.battlepack_matches m where m.id = id_out;
  if row_m.status = 'confirmed' then
    perform public.battlepack_apply_match(row_m);
  else
    delete from public.battlepack_scores sc where sc.match_id = id_out;
  end if;
  return id_out;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_set_match(uuid, uuid, uuid, uuid, text, numeric, numeric, text, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_set_match(uuid, uuid, uuid, uuid, text, numeric, numeric, text, uuid) TO authenticated;

-- Players arranging their own: neither side may have dropped, and the
-- opponent list leaves the dropped out. Identical to 20261205090000 except
-- the `dropped_at is null` lines.

CREATE OR REPLACE FUNCTION public.battlepack_opponents(lookup text)
RETURNS TABLE (user_id uuid, handle text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
    select pt.user_id, up.handle
    from public.battlepack_slugs s
    join public.battlepacks p on p.id = s.pack_id
    join public.battlepack_participants pt on pt.pack_id = p.id
    join public.user_profiles up on up.id = pt.user_id
    where s.slug = lower(trim(lookup))
      and p.status = 'published'
      and p.matches_arranged
      and p.scoring_scheme is not null
      and not pt.waitlisted
      and pt.dropped_at is null
      and pt.user_id <> auth.uid()
      and exists (
        select 1 from public.battlepack_participants me
        where me.pack_id = p.id and me.user_id = auth.uid() and not me.waitlisted and me.dropped_at is null
      )
    order by up.handle;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_opponents(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_opponents(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.battlepack_arrange_match(lookup text, round uuid, opponent uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  uid      uuid := auth.uid();
  pack     uuid;
  arranged boolean;
  scheme   jsonb;
  r        record;
  id_out   uuid;
begin
  if uid is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;

  select p.id, p.matches_arranged, p.scoring_scheme into pack, arranged, scheme
  from public.battlepack_slugs s
  join public.battlepacks p on p.id = s.pack_id
  where s.slug = lower(trim(lookup)) and p.status = 'published';
  if pack is null then
    raise exception 'This event is not taking matches.' using errcode = '42501';
  end if;
  if scheme is null or not arranged then
    raise exception 'The organiser makes the matches for this event.' using errcode = '42501';
  end if;
  if opponent is null or opponent = uid then
    raise exception 'Pick somebody else to play.' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.battlepack_participants pt
    where pt.pack_id = pack and pt.user_id = uid and not pt.waitlisted and pt.dropped_at is null
  ) then
    raise exception 'Only people who are going can arrange a match.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.battlepack_participants pt
    where pt.pack_id = pack and pt.user_id = opponent and not pt.waitlisted and pt.dropped_at is null
  ) then
    raise exception 'That person is not going to this event.' using errcode = '23503';
  end if;

  select * into r from public.battlepack_resolve_round(pack, round);

  insert into public.battlepack_matches (pack_id, segment_id, item_id, player_a, player_b, status, created_by)
  values (pack, r.seg, r.itm, uid, opponent, 'pending', uid)
  returning id into id_out;
  return id_out;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_arrange_match(text, uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_arrange_match(text, uuid, uuid) TO authenticated;

-- ── The public read: going excludes the dropped; who dropped; the switch ────
--
-- Identical to 20261205120000 except the NEW lines.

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
            'event_style',       p.event_style,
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
            'player_cap',        p.player_cap,
            'scores_public',     p.scores_public,
            'scoring_scheme',    p.scoring_scheme,
            'matches_arranged',  p.matches_arranged,
            'cut_round',         p.cut_round,
            'cut_top',           p.cut_top,
            -- NEW
            'dropped_public',    p.dropped_public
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
          -- NEW: a dropped player holds no place.
          'going', (
            select count(*) from battlepack_participants pt
            where pt.pack_id = p.id and not pt.waitlisted and pt.dropped_at is null
          ),
          'waiting', (
            select count(*) from battlepack_participants pt where pt.pack_id = p.id and pt.waitlisted
          ),
          -- NEW: who dropped, by handle, behind the same switch as the
          -- standings they are greyed in.
          'dropped', case when p.scores_public then coalesce((
            select jsonb_agg(up.handle order by pt.dropped_at)
            from battlepack_participants pt
            join user_profiles up on up.id = pt.user_id
            where pt.pack_id = p.id and pt.dropped_at is not null
          ), '[]'::jsonb) else '[]'::jsonb end,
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
          ), '[]'::jsonb),
          'scores', case when p.scores_public then public.battlepack_scores_json(p.id) else '[]'::jsonb end,
          'matches', case when p.scores_public then public.battlepack_matches_json(p.id) else '[]'::jsonb end
        )
      end
      from battlepack_slugs s
      left join battlepacks p on p.id = s.pack_id
      where s.slug = lower(trim(lookup))
    ),
    jsonb_build_object('state', 'unknown')
  );
$$;
