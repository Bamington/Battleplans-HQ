-- 20261204000000_factions_and_teams.sql
--
-- A participant can carry two labels: a FACTION and a TEAM.
--
-- Layer two of teams-and-scoring, on top of the roster from 20261201000000.
-- Both labels are columns on `battlepack_participants`, nullable, and
-- everything else here is the lookup tables around them and the doors through
-- which they are set.
--
-- ── Two different things that look alike ────────────────────────────────────
--
-- A FACTION belongs to a GAME. "Space Marines" is a fact about Warhammer
-- 40,000, not about any event; it is what the player is bringing. Lists live in
-- `game_factions`, platform-wide, seeded by admins and extendable by anyone
-- signed in (an organiser whose game's list is missing an entry adds it, and it
-- is then there for everybody). There is nothing to configure per event: if the
-- pack's game has a list, sign-up asks; an "Any game" pack has no game and asks
-- nothing.
--
-- A TEAM belongs to a PACK. "Forces of Good" means nothing outside the event
-- that invented it. Teams live in `battlepack_teams`, and the pack says how
-- people get onto one (`team_mode`):
--
--   none      — no teams. The default, and what every existing pack is.
--   organiser — the organiser sorts people in. A player who signs up has no
--               team until they are placed.
--   player    — the player picks at sign-up. The organiser can still move them.
--
-- The two modes store the SAME column, which is what lets an organiser switch
-- mode without losing anything, and what lets scoring (layer three) total by
-- `team_id` without caring how anybody got there.
--
-- ── Who may change a choice, and until when ─────────────────────────────────
--
-- A player may change their own faction and team until the organiser throws
-- `signup_locked`. After that only an organiser may, through
-- `battlepack_set_participant`, which ignores the lock and the capacity — the
-- organiser is the person the lock exists for.
--
-- ── Capacity ────────────────────────────────────────────────────────────────
--
-- A team may carry an optional `capacity`. It is enforced only on a PLAYER'S
-- choice: the team row is locked and the count taken inside the same
-- transaction, so two people cannot both take the last place. An organiser
-- placing somebody may overfill a team on purpose.
--
-- ── What a reader sees ──────────────────────────────────────────────────────
--
-- Team names and a headcount each, always. The MEMBERS of each team only when
-- the organiser has set `teams_public` — a campaign where you are meant to find
-- your opponents wants the roster out; a shop tournament does not. That switch
-- is the one place this changes the rule from 20261201000000 that names are
-- for editors only, and it is the organiser's to throw.
--
-- Idempotent: safe to re-run.

-- ── Game factions ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.game_factions (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    game_id    uuid NOT NULL REFERENCES public.games (id) ON DELETE CASCADE,
    name       text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
    sort_order integer NOT NULL DEFAULT 0,
    -- NULL for a seeded or admin-entered faction; set when somebody added it
    -- from an event. Kept so an admin tidying a list can see where a name
    -- came from.
    created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.game_factions IS
  'The factions, armies or affiliations a game''s players pick from. Platform-wide, keyed to a game, nothing to do with any event. Seeded by admins; anyone signed in may add one through add_game_faction.';

-- One "Space Marines" per game, however it is capitalised.
CREATE UNIQUE INDEX IF NOT EXISTS game_factions_one_name_per_game
    ON public.game_factions (game_id, lower(trim(name)));

CREATE INDEX IF NOT EXISTS game_factions_game_idx
    ON public.game_factions (game_id, sort_order, name);

ALTER TABLE public.game_factions ENABLE ROW LEVEL SECURITY;

-- A faction list is not a secret: it is the list on the side of the box.
DROP POLICY IF EXISTS "Anyone signed in reads faction lists" ON public.game_factions;
CREATE POLICY "Anyone signed in reads faction lists"
    ON public.game_factions FOR SELECT
    TO authenticated
    USING (true);

-- Tidying — renaming, reordering, removing — is an admin's. Adding is not,
-- but goes through the function below rather than a policy, so a name is
-- trimmed and de-duplicated on the way in.
DROP POLICY IF EXISTS "Platform admins tidy faction lists" ON public.game_factions;
CREATE POLICY "Platform admins tidy faction lists"
    ON public.game_factions FOR UPDATE
    TO authenticated
    USING (public.is_platform_admin())
    WITH CHECK (public.is_platform_admin());

DROP POLICY IF EXISTS "Platform admins remove factions" ON public.game_factions;
CREATE POLICY "Platform admins remove factions"
    ON public.game_factions FOR DELETE
    TO authenticated
    USING (public.is_platform_admin());

GRANT SELECT, UPDATE, DELETE ON public.game_factions TO authenticated;

/**
 * Add a faction to a game's list, or return the one already there.
 *
 * Open to anyone signed in, because the organiser whose game is missing an
 * entry is the person who knows it is missing, and sending them to ask an
 * admin is how lists stay wrong. An existing name wins over a new row with
 * the same letters, so "space marines" typed twice is one faction.
 */
CREATE OR REPLACE FUNCTION public.add_game_faction(game uuid, faction_name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me       uuid := auth.uid();
  cleaned  text := regexp_replace(trim(coalesce(faction_name, '')), '\s+', ' ', 'g');
  existing uuid;
  created  uuid;
begin
  if me is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if cleaned = '' then
    raise exception 'A faction needs a name.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.games g where g.id = game) then
    raise exception 'No such game.' using errcode = 'P0002';
  end if;

  select f.id into existing
  from public.game_factions f
  where f.game_id = game and lower(trim(f.name)) = lower(cleaned);
  if existing is not null then
    return existing;
  end if;

  insert into public.game_factions (game_id, name, sort_order, created_by)
  values (
    game, cleaned,
    -- After everything already there, so an organiser's addition does not
    -- jump to the top of a curated list.
    coalesce((select max(sort_order) from public.game_factions where game_id = game), 0) + 1,
    me
  )
  returning id into created;
  return created;
end;
$function$;

REVOKE ALL ON FUNCTION public.add_game_faction(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.add_game_faction(uuid, text) TO authenticated;

-- ── Teams ────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.battlepack_teams (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    pack_id    uuid NOT NULL REFERENCES public.battlepacks (id) ON DELETE CASCADE,
    name       text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
    sort_order integer NOT NULL DEFAULT 0,
    -- NULL means no limit. Enforced on a player's own choice only.
    capacity   integer CHECK (capacity IS NULL OR capacity > 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.battlepack_teams IS
  'The sides of one event — "Blue Team", "Forces of Good". Belong to the pack and mean nothing outside it. How people get onto one is battlepacks.team_mode.';

CREATE INDEX IF NOT EXISTS battlepack_teams_pack_idx
    ON public.battlepack_teams (pack_id, sort_order);

ALTER TABLE public.battlepack_teams ENABLE ROW LEVEL SECURITY;

-- The people who can edit the pack manage its teams. A reader gets them
-- through battlepack_by_slug, which needs no grant.
DROP POLICY IF EXISTS "Pack editors manage teams" ON public.battlepack_teams;
CREATE POLICY "Pack editors manage teams"
    ON public.battlepack_teams FOR ALL
    TO authenticated
    USING (public.can_edit_battlepack(pack_id))
    WITH CHECK (public.can_edit_battlepack(pack_id));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.battlepack_teams TO authenticated;

-- ── How a pack does teams ────────────────────────────────────────────────────

ALTER TABLE public.battlepacks
    ADD COLUMN IF NOT EXISTS team_mode text NOT NULL DEFAULT 'none'
        CHECK (team_mode IN ('none', 'organiser', 'player')),
    -- Players may no longer change their own faction or team. Organisers may.
    ADD COLUMN IF NOT EXISTS signup_locked boolean NOT NULL DEFAULT false,
    -- Readers see who is on each team, not just how many.
    ADD COLUMN IF NOT EXISTS teams_public boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.battlepacks.team_mode IS
  'none: no teams. organiser: the organiser sorts people in. player: the player picks at sign-up. Both modes store battlepack_participants.team_id, so switching loses nothing.';

-- ── The two labels on a participant ─────────────────────────────────────────

ALTER TABLE public.battlepack_participants
    ADD COLUMN IF NOT EXISTS faction_id uuid REFERENCES public.game_factions (id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS team_id    uuid REFERENCES public.battlepack_teams (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS battlepack_participants_team_idx
    ON public.battlepack_participants (team_id);

-- Deliberately still no UPDATE policy on the table. Every change to these two
-- columns goes through a function below, because each has something to check
-- that a row-level policy cannot say: the team belongs to this pack, the
-- faction belongs to this game, the team has room.

-- ── Checking a choice ────────────────────────────────────────────────────────

/**
 * Refuse a faction or team that does not fit, with a message a person can act
 * on. `strict` is true for a player's own choice and false for an organiser's
 * placement: the organiser may put somebody on a team in organiser mode, and
 * may overfill one on purpose.
 *
 * Takes the team's row lock when it is counting places, so two players taking
 * the last place at once serialise and the second is told the team is full.
 *
 * Internal. Not callable by any app role.
 */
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

    -- FOR UPDATE: the count below has to be true for the whole transaction.
    select * into t from public.battlepack_teams where id = team for update;
    if not found or t.pack_id <> pack then
      raise exception 'That team is not part of this event.' using errcode = '22023';
    end if;

    if strict and t.capacity is not null then
      select count(*) into taken
      from public.battlepack_participants pt
      where pt.team_id = team and pt.user_id <> who;
      if taken >= t.capacity then
        raise exception 'That team is full.' using errcode = 'P0001';
      end if;
    end if;
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_check_choice(uuid, uuid, uuid, uuid, boolean) FROM public, anon, authenticated;

-- ── Joining, now with a choice ───────────────────────────────────────────────

-- The old one-argument shape is replaced rather than overloaded: PostgREST
-- resolves an RPC by its named arguments, and two functions that both accept
-- {lookup} would be ambiguous.
DROP FUNCTION IF EXISTS public.battlepack_join(text);

/**
 * Say you are coming, from the public page — and, if there is something to
 * say, what you are bringing and which side you are on.
 *
 * Returns false when signed out, which on a public page is a prompt rather
 * than an error. Joining twice is one join: the choices passed the second
 * time are IGNORED, because changing a choice is battlepack_set_choice and
 * is subject to the lock, which a re-join must not be a way round.
 *
 * A locked event still takes new sign-ups; it refuses a choice with them,
 * because "locked" means the organiser is placing people now.
 */
CREATE OR REPLACE FUNCTION public.battlepack_join(
    lookup text, faction uuid DEFAULT NULL, team uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    me     uuid := auth.uid();
    target public.battlepacks%ROWTYPE;
BEGIN
    IF me IS NULL THEN
        RETURN false;
    END IF;

    SELECT p.* INTO target
    FROM public.battlepack_slugs s
    JOIN public.battlepacks p ON p.id = s.pack_id
    WHERE s.slug = lower(trim(lookup))
      AND p.status = 'published';

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF (faction IS NOT NULL OR team IS NOT NULL) AND target.signup_locked THEN
        RAISE EXCEPTION 'The organiser has locked choices for this event; you can still sign up and they will place you.'
            USING ERRCODE = '42501';
    END IF;

    PERFORM public.battlepack_check_choice(target.id, me, faction, team, true);

    INSERT INTO public.battlepack_participants (pack_id, user_id, faction_id, team_id)
    VALUES (target.id, me, faction, team)
    ON CONFLICT (pack_id, user_id) DO NOTHING;

    RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_join(text, uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_join(text, uuid, uuid) TO authenticated;

-- ── Changing your own choice ─────────────────────────────────────────────────

/**
 * Change what you are bringing or which side you are on, from the public page.
 *
 * Both values are SET, not merged: null clears. The page sends the whole
 * choice every time, so there is no "leave this one alone" to express.
 * Returns false when you are not a participant, which the page treats as
 * "sign up first".
 */
CREATE OR REPLACE FUNCTION public.battlepack_set_choice(lookup text, faction uuid, team uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    me     uuid := auth.uid();
    target public.battlepacks%ROWTYPE;
BEGIN
    IF me IS NULL THEN
        RETURN false;
    END IF;

    SELECT p.* INTO target
    FROM public.battlepack_slugs s
    JOIN public.battlepacks p ON p.id = s.pack_id
    WHERE s.slug = lower(trim(lookup))
      AND p.status = 'published';

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.battlepack_participants pt
        WHERE pt.pack_id = target.id AND pt.user_id = me
    ) THEN
        RETURN false;
    END IF;

    IF target.signup_locked THEN
        RAISE EXCEPTION 'The organiser has locked choices for this event. Ask them to move you.'
            USING ERRCODE = '42501';
    END IF;

    PERFORM public.battlepack_check_choice(target.id, me, faction, team, true);

    UPDATE public.battlepack_participants
    SET faction_id = faction, team_id = team
    WHERE pack_id = target.id AND user_id = me;

    RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_set_choice(text, uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_set_choice(text, uuid, uuid) TO authenticated;

-- ── An organiser placing somebody ───────────────────────────────────────────

/**
 * Set a participant's faction and team as an organiser. Ignores the lock and
 * the capacity — the organiser is who the lock is for, and may overfill a team
 * on purpose — but not the shape: the team must be this pack's and the
 * faction this game's.
 */
CREATE OR REPLACE FUNCTION public.battlepack_set_participant(
    pack uuid, target uuid, faction uuid, team uuid
)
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

  perform public.battlepack_check_choice(pack, target, faction, team, false);

  update public.battlepack_participants
  set faction_id = faction, team_id = team
  where pack_id = pack and user_id = target;

  if not found then
    raise exception 'That person is not on the list.' using errcode = 'P0002';
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_set_participant(uuid, uuid, uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_set_participant(uuid, uuid, uuid, uuid) TO authenticated;

-- ── The roster, with both labels on it ──────────────────────────────────────

-- The return type changes, which CREATE OR REPLACE cannot do.
DROP FUNCTION IF EXISTS public.battlepack_roster(uuid);

CREATE OR REPLACE FUNCTION public.battlepack_roster(pack uuid)
RETURNS TABLE (
    user_id uuid, handle text, avatar_path text, joined_at timestamptz, added_by uuid,
    faction_id uuid, faction_name text, team_id uuid
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
    select pt.user_id, up.handle, up.avatar_path, pt.joined_at, pt.added_by,
           pt.faction_id, f.name, pt.team_id
    from public.battlepack_participants pt
    join public.user_profiles up on up.id = pt.user_id
    left join public.game_factions f on f.id = pt.faction_id
    where pt.pack_id = pack
      and public.can_edit_battlepack(pack)
    order by pt.joined_at;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_roster(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_roster(uuid) TO authenticated;

-- ── Teams as a document reads them ──────────────────────────────────────────

/**
 * The pack's teams with a headcount each and, when asked, who is on them.
 *
 * One shape for the editor and the public page, so the Teams section renders
 * identically on both — the public page passes `teams_public` as
 * `with_members`, the editor passes true. Internal; the two callers below
 * decide who may ask.
 */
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
        'count',      (select count(*) from public.battlepack_participants pt where pt.team_id = t.id),
        'members',    case when with_members then (
            select coalesce(jsonb_agg(jsonb_build_object('handle', up.handle, 'faction', f.name)
                                      order by pt.joined_at), '[]'::jsonb)
            from public.battlepack_participants pt
            join public.user_profiles up on up.id = pt.user_id
            left join public.game_factions f on f.id = pt.faction_id
            where pt.team_id = t.id
        ) else null end
    ) order by t.sort_order, t.name), '[]'::jsonb)
    from public.battlepack_teams t
    where t.pack_id = pack;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_teams_json(uuid, boolean) FROM public, anon, authenticated;

/** The editor's view: always with members. Empty for anyone who cannot edit. */
CREATE OR REPLACE FUNCTION public.battlepack_teams_for_editor(pack uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
    select case when public.can_edit_battlepack(pack)
                then public.battlepack_teams_json(pack, true)
                else '[]'::jsonb end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_teams_for_editor(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_teams_for_editor(uuid) TO authenticated;

-- ── The public read ──────────────────────────────────────────────────────────
--
-- Same function as 20261201010000 with three things added: the pack's team
-- settings, its teams (members only when teams_public), and the game's faction
-- list so the sign-up sheet can ask without a second call.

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
            -- NEW: how this event does teams.
            'team_mode',        p.team_mode,
            'signup_locked',    p.signup_locked,
            'teams_public',     p.teams_public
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
          'going', (
            select count(*) from battlepack_participants pt where pt.pack_id = p.id
          ),
          -- NEW: the sides, with a headcount each. Members only when the
          -- organiser has said so.
          'teams', public.battlepack_teams_json(p.id, p.teams_public),
          -- NEW: what a player may say they are bringing. Empty for an
          -- "Any game" pack, which has no game to list.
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

-- ------------------------------------------------------------
-- WHAT IS DELIBERATELY NOT HERE
--
-- Scoring. A team is a label that CAN carry points; nothing here adds any.
-- That is layer three, and it totals by team_id.
--
-- Team colours, banners or blurbs. A name and a number of places. Dressing a
-- team is a real want and a separate change.
--
-- Teammates seeing each other when the roster is NOT public. The switch is all
-- or nothing: the organiser, or everybody. A third audience ("people on the
-- same team") is a policy with its own edge cases, and nobody has asked.
--
-- Any notification when somebody is placed. There is no way to message a
-- participant at all yet; when there is, "you are on Blue Team" is one of the
-- first things it should say.
-- ------------------------------------------------------------
