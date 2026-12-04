-- 20261205040000_pairings.sql
--
-- Layer four of teams-and-scoring: MATCHES. On top of scores (20261205030000).
-- Phase one of the pairings plan (apps/battlepack/docs/pairings-plan.md):
-- matches built BY HAND, results reported by either player and confirmed by
-- the organiser, points following a scheme the organiser writes. Generating
-- the pairings (Swiss) is phase two and adds nothing to this schema.
--
-- ── The scheme: what a win is worth ──────────────────────────────────────────
--
-- One jsonb on the pack, null until the organiser chooses Matches:
--
--   { "outcomes": [ { "key": "win",  "label": "Win",  "points": 3, "opposite": "loss" },
--                   { "key": "draw", "label": "Draw", "points": 1, "opposite": "draw" },
--                   { "key": "loss", "label": "Loss", "points": 0, "opposite": "win"  } ],
--     "bye":         { "outcome": "win", "game_points": 14 },
--     "game_points": "vp" }
--
-- An ORDERED LIST of outcomes rather than three fixed numbers, because Age of
-- Sigmar ranks major and minor victories and every other game is win / draw /
-- loss: the list carries both. `opposite` is what the other player gets when
-- this is yours — win ↔ loss, draw ↔ draw, major win ↔ major loss — so one
-- result names both sides. `game_points` says whether a per-player game score
-- (VP) is recorded alongside the result. Null scheme = "points only", which is
-- exactly 0.25.0, so nothing shipped changes meaning.
--
-- ── A match writes two score rows ────────────────────────────────────────────
--
-- battlepack_scores is UNCHANGED in meaning. Confirming a match upserts one
-- confirmed score per player in that round, stamped with the match, points
-- from the scheme. Standings, team totals, the public table and the switch
-- all read confirmed score rows and nothing else, so they keep working
-- without knowing matches exist. Changing the scheme re-derives every
-- match-made score, so the numbers always agree with the current scheme.
--
-- ── Who reports ─────────────────────────────────────────────────────────────
--
-- Either player, from the event page, from THEIR side ("I won 14–9"); it is
-- stored from player A's side. A second report that disagrees flags the match
-- `disputed` for the organiser, whose confirmation is the only thing that
-- scores. Byes have nothing to report.
--
-- Idempotent: safe to re-run.

-- ── The scheme ───────────────────────────────────────────────────────────────

ALTER TABLE public.battlepacks
    ADD COLUMN IF NOT EXISTS scoring_scheme jsonb;

-- Null, or an object of the shape above. Immutable so a CHECK may call it.
CREATE OR REPLACE FUNCTION public.battlepack_scheme_valid(s jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'pg_temp'
AS $function$
declare
  o    jsonb;
  keys text[] := '{}';
  k    text;
begin
  if s is null then
    return true;
  end if;
  if jsonb_typeof(s) <> 'object' or jsonb_typeof(s->'outcomes') <> 'array'
     or jsonb_array_length(s->'outcomes') < 2 then
    return false;
  end if;
  if coalesce(s->>'game_points', 'none') not in ('none', 'vp') then
    return false;
  end if;
  for o in select * from jsonb_array_elements(s->'outcomes') loop
    k := o->>'key';
    if jsonb_typeof(o) <> 'object' or coalesce(k, '') = '' or coalesce(o->>'label', '') = ''
       or jsonb_typeof(o->'points') <> 'number' or coalesce(o->>'opposite', '') = '' then
      return false;
    end if;
    if k = any(keys) then
      return false;
    end if;
    keys := keys || k;
  end loop;
  for o in select * from jsonb_array_elements(s->'outcomes') loop
    if not ((o->>'opposite') = any(keys)) then
      return false;
    end if;
  end loop;
  if s ? 'bye' then
    if jsonb_typeof(s->'bye') <> 'object' then
      return false;
    end if;
    if s->'bye'->>'outcome' is not null and not ((s->'bye'->>'outcome') = any(keys)) then
      return false;
    end if;
    if s->'bye' ? 'game_points' and jsonb_typeof(s->'bye'->'game_points') not in ('number', 'null') then
      return false;
    end if;
  end if;
  return true;
end;
$function$;

ALTER TABLE public.battlepacks DROP CONSTRAINT IF EXISTS battlepacks_scoring_scheme_check;
ALTER TABLE public.battlepacks
    ADD CONSTRAINT battlepacks_scoring_scheme_check CHECK (public.battlepack_scheme_valid(scoring_scheme));

-- The two look-ups every write below needs. Null when the key is not in the scheme.
CREATE OR REPLACE FUNCTION public.battlepack_outcome_points(s jsonb, k text)
RETURNS numeric
LANGUAGE sql
IMMUTABLE
SET search_path TO 'pg_temp'
AS $function$
  select (o->>'points')::numeric from jsonb_array_elements(s->'outcomes') o where o->>'key' = k limit 1;
$function$;

CREATE OR REPLACE FUNCTION public.battlepack_outcome_opposite(s jsonb, k text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'pg_temp'
AS $function$
  select o->>'opposite' from jsonb_array_elements(s->'outcomes') o where o->>'key' = k limit 1;
$function$;

-- ── The matches ──────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.battlepack_matches (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    pack_id       uuid NOT NULL REFERENCES public.battlepacks (id) ON DELETE CASCADE,

    -- Exactly one of these: a league round or a timetable round, as scores do.
    segment_id    uuid REFERENCES public.battlepack_schedule_segments (id) ON DELETE CASCADE,
    item_id       uuid REFERENCES public.battlepack_schedule_items (id) ON DELETE CASCADE,

    -- "Table 4", "Top table"; whatever the room calls it. Free text.
    table_label   text,

    player_a      uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
    -- Null is a BYE for player_a.
    player_b      uuid REFERENCES auth.users (id) ON DELETE CASCADE,

    -- Keys from the pack's scheme. outcome_a is the result from A's side;
    -- outcome_b is its opposite, stored so standings never re-derive it.
    outcome_a     text,
    outcome_b     text,
    game_points_a numeric(10,2),
    game_points_b numeric(10,2),

    -- pending: paired, nothing said. reported: a player said so; counts for
    -- nothing. confirmed: the organiser signed it off and the scores exist.
    status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reported', 'confirmed')),
    -- Two players reported different things. Cleared by confirmation.
    disputed      boolean NOT NULL DEFAULT false,
    reported_by   uuid REFERENCES auth.users (id) ON DELETE SET NULL,
    confirmed_by  uuid REFERENCES auth.users (id) ON DELETE SET NULL,
    confirmed_at  timestamptz,
    created_by    uuid REFERENCES auth.users (id) ON DELETE SET NULL,

    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),

    -- Both seats belong to PARTICIPANTS: leaving the event takes the match.
    CONSTRAINT battlepack_matches_a_participant_fkey
        FOREIGN KEY (pack_id, player_a)
        REFERENCES public.battlepack_participants (pack_id, user_id) ON DELETE CASCADE,
    CONSTRAINT battlepack_matches_b_participant_fkey
        FOREIGN KEY (pack_id, player_b)
        REFERENCES public.battlepack_participants (pack_id, user_id) ON DELETE CASCADE,
    CONSTRAINT battlepack_matches_one_round_check
        CHECK ((segment_id IS NULL) <> (item_id IS NULL)),
    CONSTRAINT battlepack_matches_two_people_check
        CHECK (player_b IS NULL OR player_a <> player_b),
    -- Pending means no result, and a result means not pending.
    CONSTRAINT battlepack_matches_result_check
        CHECK ((status = 'pending') = (outcome_a IS NULL))
);

CREATE INDEX IF NOT EXISTS battlepack_matches_pack_idx
    ON public.battlepack_matches (pack_id);

-- The round must be the pack's, and a player sits at ONE table per round,
-- whichever seat. Two unique indexes could not see across seats; this can.
CREATE OR REPLACE FUNCTION public.battlepack_matches_check()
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

  if exists (
    select 1 from public.battlepack_matches m
    where m.pack_id = new.pack_id and m.id <> new.id
      and m.segment_id is not distinct from new.segment_id
      and m.item_id    is not distinct from new.item_id
      and (m.player_a in (new.player_a, new.player_b) or m.player_b in (new.player_a, new.player_b))
  ) then
    raise exception 'Somebody in this match is already playing this round.' using errcode = '23505';
  end if;

  -- A bye has one side.
  if new.player_b is null then
    new.outcome_b     := null;
    new.game_points_b := null;
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

DROP TRIGGER IF EXISTS battlepack_matches_check ON public.battlepack_matches;
CREATE TRIGGER battlepack_matches_check
    BEFORE INSERT OR UPDATE ON public.battlepack_matches
    FOR EACH ROW EXECUTE FUNCTION public.battlepack_matches_check();

-- Editors read every match; a participant reads every match on their event —
-- who plays whom is pinned to the wall at every tournament. No write policy:
-- the functions below are the only doors.
ALTER TABLE public.battlepack_matches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Editors and participants read matches" ON public.battlepack_matches;
CREATE POLICY "Editors and participants read matches"
    ON public.battlepack_matches FOR SELECT TO authenticated
    USING (
      public.can_edit_battlepack(pack_id)
      or exists (
        select 1 from public.battlepack_participants pt
        where pt.pack_id = battlepack_matches.pack_id and pt.user_id = auth.uid()
      )
    );

GRANT SELECT ON public.battlepack_matches TO authenticated;

-- ── A score may come from a match ────────────────────────────────────────────

ALTER TABLE public.battlepack_scores
    ADD COLUMN IF NOT EXISTS match_id uuid REFERENCES public.battlepack_matches (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS battlepack_scores_match_idx
    ON public.battlepack_scores (match_id) WHERE match_id IS NOT NULL;

-- Write the (one or two) confirmed scores a confirmed match stands for.
-- Points come from the scheme AS IT IS NOW, which is why a scheme change
-- re-runs this for every match. Internal.
CREATE OR REPLACE FUNCTION public.battlepack_apply_match(m public.battlepack_matches)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  scheme jsonb;
  pts_a  numeric;
  pts_b  numeric;
begin
  if m.status <> 'confirmed' then
    return;
  end if;
  select p.scoring_scheme into scheme from public.battlepacks p where p.id = m.pack_id;
  if scheme is null then
    raise exception 'This event has no scoring scheme.' using errcode = '23514';
  end if;
  pts_a := public.battlepack_outcome_points(scheme, m.outcome_a);
  if pts_a is null then
    raise exception 'The scheme has no outcome "%".', m.outcome_a using errcode = '23514';
  end if;
  if m.player_b is not null then
    pts_b := public.battlepack_outcome_points(scheme, m.outcome_b);
    if pts_b is null then
      raise exception 'The scheme has no outcome "%".', m.outcome_b using errcode = '23514';
    end if;
  end if;

  -- Whatever this match wrote before goes first: the players may have changed.
  delete from public.battlepack_scores sc where sc.match_id = m.id;

  if m.segment_id is not null then
    insert into public.battlepack_scores (pack_id, user_id, segment_id, points, status, confirmed_by, confirmed_at, match_id)
    values (m.pack_id, m.player_a, m.segment_id, pts_a, 'confirmed', m.confirmed_by, m.confirmed_at, m.id)
    on conflict (pack_id, user_id, segment_id) where segment_id is not null
    do update set points = excluded.points, status = 'confirmed', match_id = excluded.match_id,
                  confirmed_by = excluded.confirmed_by, confirmed_at = excluded.confirmed_at;
    if m.player_b is not null then
      insert into public.battlepack_scores (pack_id, user_id, segment_id, points, status, confirmed_by, confirmed_at, match_id)
      values (m.pack_id, m.player_b, m.segment_id, pts_b, 'confirmed', m.confirmed_by, m.confirmed_at, m.id)
      on conflict (pack_id, user_id, segment_id) where segment_id is not null
      do update set points = excluded.points, status = 'confirmed', match_id = excluded.match_id,
                    confirmed_by = excluded.confirmed_by, confirmed_at = excluded.confirmed_at;
    end if;
  else
    insert into public.battlepack_scores (pack_id, user_id, item_id, points, status, confirmed_by, confirmed_at, match_id)
    values (m.pack_id, m.player_a, m.item_id, pts_a, 'confirmed', m.confirmed_by, m.confirmed_at, m.id)
    on conflict (pack_id, user_id, item_id) where item_id is not null
    do update set points = excluded.points, status = 'confirmed', match_id = excluded.match_id,
                  confirmed_by = excluded.confirmed_by, confirmed_at = excluded.confirmed_at;
    if m.player_b is not null then
      insert into public.battlepack_scores (pack_id, user_id, item_id, points, status, confirmed_by, confirmed_at, match_id)
      values (m.pack_id, m.player_b, m.item_id, pts_b, 'confirmed', m.confirmed_by, m.confirmed_at, m.id)
      on conflict (pack_id, user_id, item_id) where item_id is not null
      do update set points = excluded.points, status = 'confirmed', match_id = excluded.match_id,
                    confirmed_by = excluded.confirmed_by, confirmed_at = excluded.confirmed_at;
    end if;
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_apply_match(public.battlepack_matches) FROM public, anon, authenticated;

-- ── The scheme follows the matches, and the matches follow the scheme ────────
--
-- Switching back to "points only" with matches on the board would leave
-- scores nothing could explain; refused. Any other change to the scheme
-- re-derives every match-made score so the table never shows last week's
-- numbers against this week's rules. Dropping an outcome a match still uses
-- is refused by battlepack_apply_match, with the key in the message.

CREATE OR REPLACE FUNCTION public.battlepack_scheme_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  m public.battlepack_matches%rowtype;
begin
  if new.scoring_scheme is not distinct from old.scoring_scheme then
    return new;
  end if;
  if new.scoring_scheme is null and exists (select 1 from public.battlepack_matches x where x.pack_id = new.id) then
    raise exception 'Delete the matches before switching scoring back to points per player.' using errcode = '23514';
  end if;
  for m in select * from public.battlepack_matches x where x.pack_id = new.id and x.status = 'confirmed' loop
    perform public.battlepack_apply_match(m);
  end loop;
  return new;
end;
$function$;

DROP TRIGGER IF EXISTS battlepack_scheme_changed ON public.battlepacks;
CREATE TRIGGER battlepack_scheme_changed
    AFTER UPDATE OF scoring_scheme ON public.battlepacks
    FOR EACH ROW EXECUTE FUNCTION public.battlepack_scheme_changed();

-- ── The organiser's door ─────────────────────────────────────────────────────
--
-- One function makes, edits and confirms a match. No `match`: a new one.
-- With `outcome`: confirmed on the spot and the scores written. Without: a
-- pairing with nothing decided, and any scores it had written are removed.
-- Confirming a player's report is this with the reported result. A bye is
-- `b` null; its outcome defaults to the scheme's bye outcome and its game
-- points to the scheme's bye game points. Returns the match id.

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

  select * into r from public.battlepack_resolve_round(pack, round);

  if b is null then
    -- A bye: the scheme says what it is worth unless the organiser says otherwise.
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
        disputed     = false,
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

-- Deleting a match takes the scores it wrote with it: the match is where the
-- points came from, so there is nothing left for them to mean.
CREATE OR REPLACE FUNCTION public.battlepack_delete_match(pack uuid, match_id uuid)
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
  delete from public.battlepack_scores sc where sc.match_id = match_id and sc.pack_id = pack;
  delete from public.battlepack_matches m where m.id = match_id and m.pack_id = pack;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_delete_match(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_delete_match(uuid, uuid) TO authenticated;

-- ── The player's door ────────────────────────────────────────────────────────
--
-- By slug, published only, and the caller must be one of the two players and
-- GOING. `outcome` and the game points are from the CALLER's side and stored
-- from A's. Null outcome withdraws a report. A confirmed match raises; a bye
-- raises. A second, different report flags the match disputed.

CREATE OR REPLACE FUNCTION public.battlepack_report_match(
  lookup text, match_id uuid, outcome text, gp_mine numeric DEFAULT NULL, gp_theirs numeric DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  uid     uuid := auth.uid();
  pack    uuid;
  scheme  jsonb;
  m       public.battlepack_matches%rowtype;
  oa      text;
  ob      text;
  ga      numeric;
  gb      numeric;
  differs boolean;
begin
  if uid is null then
    return false;
  end if;

  select p.id, p.scoring_scheme into pack, scheme
  from public.battlepack_slugs s
  join public.battlepacks p on p.id = s.pack_id
  where s.slug = lower(trim(lookup)) and p.status = 'published';
  if pack is null then
    raise exception 'This event is not taking results.' using errcode = '42501';
  end if;

  select * into m from public.battlepack_matches x where x.id = match_id and x.pack_id = pack for update;
  if not found then
    raise exception 'That match is not part of this event.' using errcode = '23503';
  end if;
  if uid <> m.player_a and uid is distinct from m.player_b then
    raise exception 'Only the two players can report this match.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.battlepack_participants pt
    where pt.pack_id = pack and pt.user_id = uid and not pt.waitlisted
  ) then
    raise exception 'Only people who are going can report a result.' using errcode = '42501';
  end if;
  if m.player_b is null then
    raise exception 'A bye has nothing to report.' using errcode = '23514';
  end if;
  if m.status = 'confirmed' then
    raise exception 'The organiser has confirmed this result. Ask them to change it.' using errcode = '42501';
  end if;

  if outcome is null then
    update public.battlepack_matches x
    set outcome_a = null, outcome_b = null, game_points_a = null, game_points_b = null,
        status = 'pending', reported_by = null, disputed = false
    where x.id = m.id;
    return true;
  end if;

  if public.battlepack_outcome_points(scheme, outcome) is null then
    raise exception 'The scheme has no outcome "%".', outcome using errcode = '23514';
  end if;

  if uid = m.player_a then
    oa := outcome; ob := public.battlepack_outcome_opposite(scheme, outcome); ga := gp_mine; gb := gp_theirs;
  else
    ob := outcome; oa := public.battlepack_outcome_opposite(scheme, outcome); gb := gp_mine; ga := gp_theirs;
  end if;

  differs := m.status = 'reported' and m.reported_by is distinct from uid
             and (m.outcome_a is distinct from oa
                  or m.game_points_a is distinct from ga
                  or m.game_points_b is distinct from gb);

  update public.battlepack_matches x
  set outcome_a = oa, outcome_b = ob, game_points_a = ga, game_points_b = gb,
      status = 'reported', reported_by = uid, disputed = differs
  where x.id = m.id;
  return true;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_report_match(text, uuid, text, numeric, numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_report_match(text, uuid, text, numeric, numeric) TO authenticated;

-- ── What a reader gets ───────────────────────────────────────────────────────
--
-- Every match, by handle, so the page can say who is on which table. Results
-- only once CONFIRMED: a player's report is between them and the organiser.
-- Internal; battlepack_by_slug calls it, and only when scores_public is on.

CREATE OR REPLACE FUNCTION public.battlepack_matches_json(pack uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',            m.id,
    'round_id',      coalesce(m.segment_id, m.item_id),
    'table_label',   m.table_label,
    'a',             ua.handle,
    'b',             ub.handle,
    'outcome_a',     case when m.status = 'confirmed' then m.outcome_a end,
    'outcome_b',     case when m.status = 'confirmed' then m.outcome_b end,
    'game_points_a', case when m.status = 'confirmed' then m.game_points_a end,
    'game_points_b', case when m.status = 'confirmed' then m.game_points_b end,
    'status',        case when m.status = 'confirmed' then 'confirmed' else 'pending' end
  ) order by m.created_at), '[]'::jsonb)
  from public.battlepack_matches m
  join public.user_profiles ua on ua.id = m.player_a
  left join public.user_profiles ub on ub.id = m.player_b
  where m.pack_id = pack;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_matches_json(uuid) FROM public, anon, authenticated;

-- ── The public read: the scheme and the matches ─────────────────────────────
--
-- Identical to 20261205030000 except the two NEW lines.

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
            'scores_public',     p.scores_public,
            -- NEW: how matches are scored, or null for points per player.
            'scoring_scheme',    p.scoring_scheme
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
          'scores', case when p.scores_public then public.battlepack_scores_json(p.id) else '[]'::jsonb end,
          -- NEW: the pairings, behind the same switch as the standings.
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

-- ------------------------------------------------------------
-- WHAT IS DELIBERATELY NOT HERE
--
-- Generating pairings. Swiss, byes-to-the-lowest, floats and tables are
-- phase two, a pure function on the client and one write through
-- battlepack_set_match per pairing. This schema needs nothing more for it.
--
-- Tiebreakers. Strength of schedule and game points are worked out by the
-- client from the matches; the ORDER the organiser wants them in is phase two.
--
-- Hand adjustments in a round that has a match (a painting bonus). A player
-- has one score per round and the match owns it; a separate adjustment is a
-- later layer.
-- ------------------------------------------------------------
