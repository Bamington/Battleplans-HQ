-- ── The first report stands ─────────────────────────────────────────────────
--
-- Chris's call, 2026-12-04: disputes are settled away from the platform.
-- Whichever player reports a match first, that report is what the organiser
-- sees; neither player can change or withdraw it afterwards, and the other
-- player cannot report over it. Only the organiser edits a reported result
-- (`battlepack_set_match`), and only their confirmation scores it.
--
-- `disputed` is therefore never set again. The column stays, always false,
-- until a later migration drops it once no deployed build reads it.
--
-- Backward-compatible: same signature, stricter behaviour. Idempotent.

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
  if m.status = 'reported' then
    raise exception 'A result is already in for this match. If it is wrong, tell the organiser.' using errcode = '42501';
  end if;

  if outcome is null then
    -- Nothing is on the board, so there is nothing to take back.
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

  update public.battlepack_matches x
  set outcome_a = oa, outcome_b = ob, game_points_a = ga, game_points_b = gb,
      status = 'reported', reported_by = uid, disputed = false
  where x.id = m.id;
  return true;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_report_match(text, uuid, text, numeric, numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_report_match(text, uuid, text, numeric, numeric) TO authenticated;

-- Nothing on the board may carry the old flag.
UPDATE public.battlepack_matches SET disputed = false WHERE disputed;
