-- 20261205030000_scoring.sql
--
-- Layer three of teams-and-scoring: POINTS. On top of the roster
-- (20261201000000) and factions-and-teams (20261204000000).
--
-- ── What a score is ──────────────────────────────────────────────────────────
--
-- One number for one PARTICIPANT in one ROUND. That is the whole unit, and it
-- is deliberately the smallest one: it serves a shop tournament ("round two,
-- 14 points") and a league ("week three, a win") alike, and it is what both a
-- standings table and a team total are made of. Nothing here knows who played
-- whom. Pairings, and an organiser-defined scheme that turns a result into
-- points ("a win is 3"), are the NEXT layer, and this table is shaped so that
-- layer can WRITE into it rather than replace it: a match, when there are
-- matches, will produce two of these rows.
--
-- ── A round is one of two things ─────────────────────────────────────────────
--
-- A league's rounds are its SEGMENTS (kind 'round'); a tournament's rounds are
-- its timetable ITEMS (kind 'round'). Both already exist, with dates, labels
-- and an order, so a third table of "rounds" would be a copy that drifts. A
-- score points at one or the other — exactly one — and goes with it when it
-- is deleted.
--
-- ── Players report, the organiser confirms ──────────────────────────────────
--
-- Chris's call. A participant may enter their own score for a round from the
-- public page; it sits as `reported` and COUNTS FOR NOTHING until an organiser
-- confirms it. The organiser may also enter or change any score directly,
-- which is confirmed on the spot. A player cannot touch a confirmed score —
-- the number the organiser signed off is the number — and a withdrawn report
-- is a DELETE, so there is no third state.
--
-- ── Who sees the standings ──────────────────────────────────────────────────
--
-- The organiser, always, in the editor. Readers only once `scores_public` is
-- on — off by default, like `teams_public`, and for the same reason: a page
-- that lists real people by name is a thing somebody chose. A participant
-- always sees THEIR OWN scores, confirmed or not, because they wrote them.
--
-- Idempotent: safe to re-run.

-- ── The switch ───────────────────────────────────────────────────────────────

ALTER TABLE public.battlepacks
    ADD COLUMN IF NOT EXISTS scores_public boolean NOT NULL DEFAULT false;

-- ── The scores ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.battlepack_scores (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    pack_id      uuid NOT NULL REFERENCES public.battlepacks (id) ON DELETE CASCADE,
    user_id      uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,

    -- Exactly one of these. A league round or a timetable round.
    segment_id   uuid REFERENCES public.battlepack_schedule_segments (id) ON DELETE CASCADE,
    item_id      uuid REFERENCES public.battlepack_schedule_items (id) ON DELETE CASCADE,

    -- numeric, not integer: a draw worth half a point is ordinary in a league,
    -- and the scheme layer will want to write fractions.
    points       numeric(10,2) NOT NULL,

    -- reported: the player said so; confirmed: the organiser signed it off.
    status       text NOT NULL CHECK (status IN ('reported', 'confirmed')),
    reported_by  uuid REFERENCES auth.users (id) ON DELETE SET NULL,
    confirmed_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
    confirmed_at timestamptz,

    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),

    -- A score belongs to a PARTICIPANT, not merely to a user: leaving the
    -- event takes the scores with it, and nobody who never signed up can
    -- have one.
    CONSTRAINT battlepack_scores_participant_fkey
        FOREIGN KEY (pack_id, user_id)
        REFERENCES public.battlepack_participants (pack_id, user_id) ON DELETE CASCADE,
    CONSTRAINT battlepack_scores_one_round_check
        CHECK ((segment_id IS NULL) <> (item_id IS NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS battlepack_scores_segment_key
    ON public.battlepack_scores (pack_id, user_id, segment_id) WHERE segment_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS battlepack_scores_item_key
    ON public.battlepack_scores (pack_id, user_id, item_id) WHERE item_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS battlepack_scores_pack_idx
    ON public.battlepack_scores (pack_id);

-- The round must belong to the pack the score is on. A foreign key cannot
-- say that, so a trigger does — and it runs for the functions below too, so
-- no door can be talked into scoring somebody in another event's round.
CREATE OR REPLACE FUNCTION public.battlepack_scores_check_round()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if new.segment_id is not null then
    if not exists (
      select 1 from public.battlepack_schedule_segments sg
      where sg.id = new.segment_id and sg.pack_id = new.pack_id and sg.kind = 'round'
    ) then
      raise exception 'That round is not part of this event.' using errcode = '23503';
    end if;
  else
    if not exists (
      select 1 from public.battlepack_schedule_items i
      where i.id = new.item_id and i.pack_id = new.pack_id and i.kind = 'round'
    ) then
      raise exception 'That round is not part of this event.' using errcode = '23503';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

DROP TRIGGER IF EXISTS battlepack_scores_check_round ON public.battlepack_scores;
CREATE TRIGGER battlepack_scores_check_round
    BEFORE INSERT OR UPDATE ON public.battlepack_scores
    FOR EACH ROW EXECUTE FUNCTION public.battlepack_scores_check_round();

-- ── Reading ──────────────────────────────────────────────────────────────────
--
-- Editors read every score on their pack; a participant reads their own. No
-- INSERT, UPDATE or DELETE policy at all: every write goes through one of the
-- two functions below, which is where "reported until confirmed" lives.

ALTER TABLE public.battlepack_scores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Editors and the player read scores" ON public.battlepack_scores;
CREATE POLICY "Editors and the player read scores"
    ON public.battlepack_scores FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.can_edit_battlepack(pack_id));

GRANT SELECT ON public.battlepack_scores TO authenticated;

-- ── Which round is this id? ──────────────────────────────────────────────────
--
-- Callers send a ROUND ID and nothing else; a league round and a timetable
-- round are both uuids, and a client should not have to say which table it
-- meant. Returns (segment_id, item_id) with exactly one set, or raises.

CREATE OR REPLACE FUNCTION public.battlepack_resolve_round(pack uuid, round uuid, OUT seg uuid, OUT itm uuid)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  select sg.id into seg from public.battlepack_schedule_segments sg
  where sg.id = round and sg.pack_id = pack and sg.kind = 'round';
  if seg is not null then
    itm := null;
    return;
  end if;
  select i.id into itm from public.battlepack_schedule_items i
  where i.id = round and i.pack_id = pack and i.kind = 'round';
  if itm is null then
    raise exception 'That round is not part of this event.' using errcode = '23503';
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_resolve_round(uuid, uuid) FROM public, anon, authenticated;

-- ── The player's door ────────────────────────────────────────────────────────
--
-- By SLUG, like battlepack_join: a published pack only, and the caller must
-- be a participant who is GOING. Null points withdraws an unconfirmed report.
-- A confirmed score is the organiser's and raises. Returns false signed out.

CREATE OR REPLACE FUNCTION public.battlepack_report_score(lookup text, round uuid, pts numeric)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  uid      uuid := auth.uid();
  pack     uuid;
  r        record;
  existing public.battlepack_scores%rowtype;
begin
  if uid is null then
    return false;
  end if;

  select p.id into pack
  from public.battlepack_slugs s
  join public.battlepacks p on p.id = s.pack_id
  where s.slug = lower(trim(lookup)) and p.status = 'published';
  if pack is null then
    raise exception 'This event is not taking scores.' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.battlepack_participants pt
    where pt.pack_id = pack and pt.user_id = uid and not pt.waitlisted
  ) then
    raise exception 'Only people who are going can report a score.' using errcode = '42501';
  end if;

  select * into r from public.battlepack_resolve_round(pack, round);

  select * into existing from public.battlepack_scores sc
  where sc.pack_id = pack and sc.user_id = uid
    and sc.segment_id is not distinct from r.seg
    and sc.item_id    is not distinct from r.itm
  for update;

  if found and existing.status = 'confirmed' then
    raise exception 'The organiser has confirmed this score. Ask them to change it.' using errcode = '42501';
  end if;

  if pts is null then
    delete from public.battlepack_scores sc where sc.id = existing.id;
    return true;
  end if;

  if found then
    update public.battlepack_scores sc
    set points = pts, reported_by = uid
    where sc.id = existing.id;
  else
    insert into public.battlepack_scores (pack_id, user_id, segment_id, item_id, points, status, reported_by)
    values (pack, uid, r.seg, r.itm, pts, 'reported', uid);
  end if;
  return true;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_report_score(text, uuid, numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_report_score(text, uuid, numeric) TO authenticated;

-- ── The organiser's door ─────────────────────────────────────────────────────
--
-- Sets a score and confirms it in the same write. Confirming a player's
-- report is this function called with the reported number; changing it is
-- this function with a different one. Null points deletes the row outright.
-- Works for a draft too — a TO entering last week's scores before publishing
-- is fine — and for anyone on the roster, waitlisted or not: the organiser is
-- never refused.

CREATE OR REPLACE FUNCTION public.battlepack_set_score(pack uuid, target uuid, round uuid, pts numeric)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  uid uuid := auth.uid();
  r   record;
begin
  if uid is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.can_edit_battlepack(pack) then
    raise exception 'You cannot edit this event.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.battlepack_participants pt where pt.pack_id = pack and pt.user_id = target
  ) then
    raise exception 'That person is not on the roster.' using errcode = '23503';
  end if;

  select * into r from public.battlepack_resolve_round(pack, round);

  if pts is null then
    delete from public.battlepack_scores sc
    where sc.pack_id = pack and sc.user_id = target
      and sc.segment_id is not distinct from r.seg
      and sc.item_id    is not distinct from r.itm;
    return;
  end if;

  -- One upsert per round shape; the partial unique indexes are the targets.
  if r.seg is not null then
    insert into public.battlepack_scores (pack_id, user_id, segment_id, points, status, confirmed_by, confirmed_at)
    values (pack, target, r.seg, pts, 'confirmed', uid, now())
    on conflict (pack_id, user_id, segment_id) where segment_id is not null
    do update set points = excluded.points, status = 'confirmed',
                  confirmed_by = excluded.confirmed_by, confirmed_at = excluded.confirmed_at;
  else
    insert into public.battlepack_scores (pack_id, user_id, item_id, points, status, confirmed_by, confirmed_at)
    values (pack, target, r.itm, pts, 'confirmed', uid, now())
    on conflict (pack_id, user_id, item_id) where item_id is not null
    do update set points = excluded.points, status = 'confirmed',
                  confirmed_by = excluded.confirmed_by, confirmed_at = excluded.confirmed_at;
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_set_score(uuid, uuid, uuid, numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_set_score(uuid, uuid, uuid, numeric) TO authenticated;

-- ── What a reader gets ───────────────────────────────────────────────────────
--
-- Confirmed scores only, by handle, with the team for a team total. Internal:
-- battlepack_by_slug calls it, and only when scores_public is on. The standings
-- themselves — order, totals — are worked out by the client from these rows,
-- in the one function both the editor and the public page render with.

CREATE OR REPLACE FUNCTION public.battlepack_scores_json(pack uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'handle',   up.handle,
    'team_id',  pt.team_id,
    'round_id', coalesce(sc.segment_id, sc.item_id),
    'points',   sc.points,
    'status',   sc.status
  )), '[]'::jsonb)
  from public.battlepack_scores sc
  join public.battlepack_participants pt on pt.pack_id = sc.pack_id and pt.user_id = sc.user_id
  join public.user_profiles up on up.id = sc.user_id
  where sc.pack_id = pack and sc.status = 'confirmed' and not pt.waitlisted;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_scores_json(uuid) FROM public, anon, authenticated;

-- ── The public read: scores_public and the confirmed scores ─────────────────
--
-- Identical to 20261205010000 except the two NEW lines.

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
            'player_cap',        p.player_cap,
            -- NEW: whether standings are published; see 20261205030000.
            'scores_public',     p.scores_public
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
          -- going counts only the people who are going; waiting is the rest.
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
          ), '[]'::jsonb),
          -- NEW: confirmed scores, only once the organiser has switched the
          -- standings on. Handles, never ids. Empty otherwise.
          'scores', case when p.scores_public then public.battlepack_scores_json(p.id) else '[]'::jsonb end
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
-- Pairings. Who played whom is the next layer; when it exists, a match will
-- write two rows here rather than replacing this table.
--
-- A scoring scheme — what a win is worth. Same layer as pairings; until
-- then the organiser enters points and the number means what they say.
--
-- Any notification. "Your score for round two was confirmed" wants the
-- messaging every other note in this app is still waiting for.
-- ------------------------------------------------------------
