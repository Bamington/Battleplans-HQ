-- ── Swiss pairings: phase two of docs/pairings-plan.md ───────────────────────
--
-- The generator itself is a pure function on the client
-- (apps/battlepack/src/lib/pairings.ts); the database learns two things.
--
-- 1. The scheme may name its TIEBREAKERS: an ordered list of
--    sos | buchholz | game_points | game_points_diff | wins. Absent means the
--    order 0.26.0 used (sos → game_points → game_points_diff), so every
--    existing scheme stays valid and means what it did. The database never
--    reads the list — standings are computed on the client — but the CHECK
--    keeps it to known words so a typo cannot become a column.
--
-- 2. `battlepack_set_pairings` writes a whole round in one transaction:
--    delete the round's PENDING matches, insert the new ones through
--    battlepack_set_match so every rule there (roster, round, one table per
--    player) applies, and refuse outright when the round has a reported or
--    confirmed match between two people — a result on the board is a thing
--    that happened, and pairing over it would make it a thing that didn't. A
--    BYE is not a result: battlepack_set_match confirms one the moment it is
--    made, at what the scheme says a bye scores, so a round holding only
--    pairings and a bye is still unplayed and may be re-paired. Nine pairings
--    landing or none is the point: a form writing them one by one could be
--    left half-done by a dropped connection.
--
-- Backward-compatible: a new optional key and a new function. Nothing the
-- deployed build reads changes shape.

-- ── 1. tiebreakers on the scheme ─────────────────────────────────────────────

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
  seen text[] := '{}';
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
  -- Tiebreakers: known words, each at most once. Absent is the default order.
  if s ? 'tiebreakers' then
    if jsonb_typeof(s->'tiebreakers') <> 'array' then
      return false;
    end if;
    for o in select * from jsonb_array_elements(s->'tiebreakers') loop
      if jsonb_typeof(o) <> 'string' then
        return false;
      end if;
      k := o #>> '{}';
      if k not in ('sos', 'buchholz', 'game_points', 'game_points_diff', 'wins') or k = any(seen) then
        return false;
      end if;
      seen := seen || k;
    end loop;
  end if;
  return true;
end;
$function$;

-- ── 2. a round's pairings, as one write ──────────────────────────────────────
--
-- `pairs` is a json array of {a, b, table}: a and b participant user ids, b
-- null for a bye, table the label or null. Returns how many were written.

CREATE OR REPLACE FUNCTION public.battlepack_set_pairings(pack uuid, round uuid, pairs jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  r      record;
  p      jsonb;
  n      integer := 0;
  pid    uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.can_edit_battlepack(pack) then
    raise exception 'You cannot edit this event.' using errcode = '42501';
  end if;
  if (select scoring_scheme from public.battlepacks where id = pack) is null then
    raise exception 'Choose how matches are scored first.' using errcode = '23514';
  end if;
  if pairs is null or jsonb_typeof(pairs) <> 'array' then
    raise exception 'Pairings must be a list.' using errcode = '22023';
  end if;

  select * into r from public.battlepack_resolve_round(pack, round);

  if exists (
    select 1 from public.battlepack_matches m
    where m.pack_id = pack
      and m.segment_id is not distinct from r.seg
      and m.item_id    is not distinct from r.itm
      and m.status <> 'pending'
      and m.player_b is not null
  ) then
    raise exception 'This round has results on the board. Remove them before pairing it again.' using errcode = '23514';
  end if;

  -- Out with the old pairings, the bye's scores with it — the same shape as
  -- battlepack_delete_match.
  for pid in
    select m.id from public.battlepack_matches m
    where m.pack_id = pack
      and m.segment_id is not distinct from r.seg
      and m.item_id    is not distinct from r.itm
  loop
    delete from public.battlepack_scores sc where sc.match_id = pid and sc.pack_id = pack;
    delete from public.battlepack_matches m where m.id = pid;
  end loop;

  for p in select * from jsonb_array_elements(pairs) loop
    if jsonb_typeof(p) <> 'object' or (p->>'a') is null then
      raise exception 'Each pairing needs a first player.' using errcode = '22023';
    end if;
    perform public.battlepack_set_match(
      pack, round, (p->>'a')::uuid, (p->>'b')::uuid,
      null, null, null, p->>'table', null
    );
    n := n + 1;
  end loop;
  return n;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_set_pairings(uuid, uuid, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_set_pairings(uuid, uuid, jsonb) TO authenticated;

-- ── WHAT IS DELIBERATELY NOT HERE ────────────────────────────────────────────
--
-- The pairing algorithm. It is a pure function with tests on the client, and
-- this function will take pairings from anywhere — a generator, a hand-typed
-- list, an import — without caring how they were arrived at. Nor any store
-- of the random seed used: a round once written is just matches, and
-- "Re-pair" is a fresh roll by design.
