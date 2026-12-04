-- 20261205100000_progression_cut.sql
--
-- Phase three of the pairings plan, third piece: the PROGRESSION CUT — MCP's
-- "top 8 after Swiss". One per event, two columns on the pack: the round the
-- knockout starts at and how many go into it. From that round on, the field
-- halves each round: the top N by standing as it stood going into the cut,
-- seated in bracket order (1 plays N, the winner meets the winner of 4–5…),
-- then the winners of the round before. The bracket itself is computed in
-- the client (bracketRound in lib/pairings.ts) and written through
-- battlepack_set_pairings like any other round; nothing here pairs anyone.
--
-- cut_round is a ScoringRound id — a segment in periods shape, a schedule
-- item in days shape — and has no foreign key, because it may be either. A
-- deleted round leaves the cut dangling; the form notices and offers to clear
-- it. Both columns are set or neither, and the size is a power of two,
-- because a knockout is.
--
-- Idempotent; backward-compatible (two nullable columns, same signatures).

ALTER TABLE public.battlepacks
    ADD COLUMN IF NOT EXISTS cut_round uuid,
    ADD COLUMN IF NOT EXISTS cut_top   integer;

COMMENT ON COLUMN public.battlepacks.cut_round IS
    'The round the knockout starts at (a segment id or a schedule item id, no FK). Null: no cut.';
COMMENT ON COLUMN public.battlepacks.cut_top IS
    'How many go into the knockout from the Swiss standings: 2, 4, 8, 16 or 32. Set with cut_round or not at all.';

ALTER TABLE public.battlepacks DROP CONSTRAINT IF EXISTS battlepacks_cut_check;
ALTER TABLE public.battlepacks ADD CONSTRAINT battlepacks_cut_check CHECK (
    (cut_round IS NULL) = (cut_top IS NULL)
    AND (cut_top IS NULL OR cut_top IN (2, 4, 8, 16, 32))
);

-- ── The public read carries the cut ─────────────────────────────────────────
--
-- Identical to 20261205090000 except the two NEW lines.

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
            'matches_arranged',  p.matches_arranged,
            -- NEW: the progression cut, so the page can name the knockout rounds.
            'cut_round',         p.cut_round,
            'cut_top',           p.cut_top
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
