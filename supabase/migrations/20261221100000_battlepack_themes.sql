-- Event themes: a colour and, optionally, a look (a background texture) per pack.
--
-- Both nullable and additive, so this is safe ahead of the deploy that reads
-- them. NULL means the default: Battlepack Green, and the plain Battlepack
-- theme with no texture.
--
-- theme_color is a closed list, like event_style: the app's THEME_COLORS in
-- apps/battlepack/src/lib/themes.ts and this CHECK must agree, and the CHECK
-- learns a new colour first. Red is left out on purpose for now — it reads as
-- the danger colour (Chris, 2026-12-21).
--
-- theme is NOT a closed list. Stock themes are bundled with the app, so adding
-- one needs no migration; a name the app does not know falls back to the plain
-- Battlepack theme. The CHECK only keeps it slug-shaped.

alter table public.battlepacks
  add column if not exists theme_color text,
  add column if not exists theme text;

alter table public.battlepacks
  drop constraint if exists battlepacks_theme_color_check,
  add constraint battlepacks_theme_color_check
    check (theme_color is null or theme_color in
      ('green', 'orange', 'yellow', 'sky', 'blue', 'violet', 'pink'));

alter table public.battlepacks
  drop constraint if exists battlepacks_theme_check,
  add constraint battlepacks_theme_check
    check (theme is null or theme ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(theme) <= 40);

-- battlepack_by_slug: the live definition (read from production 2026-12-21),
-- with theme_color and theme added to the pack's explicit column list.
CREATE OR REPLACE FUNCTION public.battlepack_by_slug(lookup text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
            'theme_color',       p.theme_color,
            'theme',             p.theme,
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
            'dropped_public',    p.dropped_public,
            -- PAYMENTS
            'payment_mode',      p.payment_mode,
            'entry_price_cents', case when p.payment_mode <> 'free' then p.entry_price_cents end,
            'entry_currency',    case when p.payment_mode <> 'free' then p.entry_currency end,
            'payment_url',       case when p.payment_mode = 'link' then p.payment_url end
          ),
          -- PAYMENTS: places held at the checkout, and whether it is open.
          'held', public.battlepack_held_places(p.id),
          'payments_ready', p.payment_mode = 'native'
            and p.entry_price_cents is not null
            and exists (
              select 1 from public.battlepack_seller_account(p.id) a where a.currency = p.entry_currency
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
$function$
;
