-- 20261205090000_arranged_matches.sql
--
-- Phase three of the pairings plan, first piece: PLAYER-ARRANGED MATCHES, for
-- leagues. A league is "we played on Tuesday", not a seating plan, so when the
-- organiser switches it on, anyone who is going can put a match against
-- somebody else on the roster onto a round from the event page, then report
-- it exactly as a paired match is reported. The organiser confirms it, and
-- only the organiser removes it (battlepack_delete_match, unchanged).
--
-- Nothing new on the match row: created_by, there since 20261205040000, is
-- the player who arranged it. The one-table-per-round trigger already
-- refuses a second match for either player in the same round.
--
-- Idempotent; backward-compatible (one defaulted column, same signatures).

-- ── The switch ──────────────────────────────────────────────────────────────

ALTER TABLE public.battlepacks
    ADD COLUMN IF NOT EXISTS matches_arranged boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.battlepacks.matches_arranged IS
    'Players who are going may add their own matches from the event page. Matches mode only; off by default.';

-- ── Who a player may play ───────────────────────────────────────────────────
--
-- The going roster minus the caller, for a going participant on a published
-- pack that has the switch on. Handles only: this is a picker, not the roster.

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
      and pt.user_id <> auth.uid()
      and exists (
        select 1 from public.battlepack_participants me
        where me.pack_id = p.id and me.user_id = auth.uid() and not me.waitlisted
      )
    order by up.handle;
$function$;
REVOKE ALL ON FUNCTION public.battlepack_opponents(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_opponents(text) TO authenticated;

-- ── Putting a match on the board ────────────────────────────────────────────
--
-- By slug, like battlepack_report_match. The caller is player A, the opponent
-- player B, no table, pending; the result comes through report_match. Returns
-- the match id.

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
    where pt.pack_id = pack and pt.user_id = uid and not pt.waitlisted
  ) then
    raise exception 'Only people who are going can arrange a match.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.battlepack_participants pt
    where pt.pack_id = pack and pt.user_id = opponent and not pt.waitlisted
  ) then
    raise exception 'That person is not going to this event.' using errcode = '23503';
  end if;

  select * into r from public.battlepack_resolve_round(pack, round);

  -- battlepack_matches_check refuses this if either player already has a
  -- match in the round.
  insert into public.battlepack_matches (pack_id, segment_id, item_id, player_a, player_b, status, created_by)
  values (pack, r.seg, r.itm, uid, opponent, 'pending', uid)
  returning id into id_out;
  return id_out;
end;
$function$;
REVOKE ALL ON FUNCTION public.battlepack_arrange_match(text, uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_arrange_match(text, uuid, uuid) TO authenticated;

-- ── The public read carries the switch ──────────────────────────────────────
--
-- Identical to 20261205040000 except the one NEW line.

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
                        'scoring_scheme',    p.scoring_scheme,
            -- NEW: whether players put their own matches on the board.
            'matches_arranged',  p.matches_arranged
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
