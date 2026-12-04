-- ── Drop battlepack_matches.disputed ────────────────────────────────────────
--
-- Dead since 20261205070000 (the first report stands; disputes are settled
-- offline). BattlePack 0.28.0, which no longer selects the column, is live in
-- production, so nothing deployed reads it. The two functions that still
-- assigned it are redefined first, unchanged otherwise. Idempotent.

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
      status = 'reported', reported_by = uid
  where x.id = m.id;
  return true;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_report_match(text, uuid, text, numeric, numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_report_match(text, uuid, text, numeric, numeric) TO authenticated;

ALTER TABLE public.battlepack_matches DROP COLUMN IF EXISTS disputed;
