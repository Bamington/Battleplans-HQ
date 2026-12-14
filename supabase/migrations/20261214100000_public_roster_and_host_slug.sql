-- 20261214100000_public_roster_and_host_slug.sql
--
-- Two things a reader of a public event page asked for (Chris, 2026-12-14).
--
-- ── Who is going, by username ────────────────────────────────────────────────
--
-- Until now a reader saw the COUNT and nothing else: `battlepack_roster`
-- answers nobody who cannot edit the pack, and the note on it said an attendee
-- list on a public page "wants asking for". It has been asked for. Chris's
-- call: the list is public, by USERNAME — a handle is the public identity a
-- person chose, and is already how the pairings and standings name people.
--
-- `battlepack_public_roster(lookup)` is the narrow door, shaped like
-- `battlepack_by_slug`: by slug, published packs only, and only those taking
-- sign-ups here. It returns the people GOING — not the waitlist, and not
-- anybody who dropped out — with what they are bringing and, when the organiser
-- has made the teams public, which side they are on. A walk-in is their name
-- with `guest` true, as everywhere else. Nothing else about a participant
-- leaves: no id, no join time, no who-added-them.
--
-- ── The host's slug ──────────────────────────────────────────────────────────
--
-- `battlepack_by_slug` names the host club with id, name and icon — a credit
-- line. The club's name in the hero is now a link to its profile page, which
-- needs the club's @slug. One more field in that object; everything else in
-- the function is 20261208120000's text unchanged.
--
-- Additive: a new function and a new key in a JSON object. Idempotent.

-- ── Who is going ─────────────────────────────────────────────────────────────

create or replace function public.battlepack_public_roster(lookup text)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce((
    select jsonb_agg(jsonb_build_object(
             'handle',  coalesce(up.handle, g.name),
             'guest',   (g.id is not null),
             'faction', f.name,
             -- The side only once the organiser has made the teams public:
             -- the same switch that reveals the team lists.
             'team',    case when p.teams_public then t.name end
           ) order by pt.joined_at)
    from battlepack_slugs s
    join battlepacks p on p.id = s.pack_id
    join battlepack_participants pt on pt.pack_id = p.id
    left join user_profiles up on up.id = pt.user_id
    left join battlepack_guests g on g.id = pt.user_id and g.pack_id = pt.pack_id
    left join game_factions f on f.id = pt.faction_id
    left join battlepack_teams t on t.id = pt.team_id
    where s.slug = lower(trim(lookup))
      and p.status = 'published'
      and p.registration_mode = 'battlepack'
      and not pt.waitlisted
      and pt.dropped_at is null
  ), '[]'::jsonb);
$$;

comment on function public.battlepack_public_roster(text) is
  'Who is going to a published event that takes sign-ups on BattlePack, by handle (a walk-in by name), with faction and — when teams are public — team. The waitlist and drop-outs are not listed. Anyone may call it: the list is public by design (2026-12-14).';

revoke all on function public.battlepack_public_roster(text) from public;
grant execute on function public.battlepack_public_roster(text) to anon, authenticated;

-- ── The host's slug ──────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.battlepack_by_slug(lookup text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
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
            'waitlist_open',     p.waitlist_open,
            'scores_public',     p.scores_public,
            'scoring_scheme',    p.scoring_scheme,
            'matches_arranged',  p.matches_arranged,
            'cut_round',         p.cut_round,
            'cut_top',           p.cut_top,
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
            select jsonb_build_object('id', h.id, 'name', h.name, 'icon', h.icon, 'slug', h.slug)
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
            select count(*) from battlepack_participants pt
            where pt.pack_id = p.id and not pt.waitlisted and pt.dropped_at is null
          ),
          'waiting', (
            select count(*) from battlepack_participants pt where pt.pack_id = p.id and pt.waitlisted
          ),
          -- NEW: a walk-in's name where a handle would be.
          'dropped', case when p.scores_public then coalesce((
            select jsonb_agg(coalesce(up.handle, g.name) order by pt.dropped_at)
            from battlepack_participants pt
            left join user_profiles up on up.id = pt.user_id
            left join battlepack_guests g on g.id = pt.user_id and g.pack_id = pt.pack_id
            where pt.pack_id = p.id and pt.dropped_at is not null
          ), '[]'::jsonb) else '[]'::jsonb end,
          -- NEW: which labels are walk-ins, so readers draw them without the @.
          'guests', case when p.scores_public or p.teams_public then coalesce((
            select jsonb_agg(g.name order by g.name)
            from battlepack_guests g
            where g.pack_id = p.id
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
          -- NEW: the club's or store's pages this event points at.
          'pages', public.battlepack_pages_json(p.id),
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
