-- Pages a BattlePack event points at.
--
-- A club writes its hobby standards once, as a page on its profile
-- (location_content, kind = page). An event that plays by them should point at
-- that page rather than carry a copy that goes stale. So the organiser picks
-- pages in the Resources category and the event lists them, by reference.
--
-- WHERE THE CHOICE IS KEPT: on the Resources row the pack already has —
-- battlepack_categories.content gains a "pages" array of page ids beside
-- "items". No new table and no new write path: the row is written by whoever
-- may edit the pack, as it always was.
--
-- THE IDS ARE NOT TRUSTED. Whatever is in that array, a page is only ever
-- answered when it is PUBLISHED, belongs to the event's own host club or venue,
-- and that location's profile is one the reader may see. An id typed in by hand
-- therefore reveals nothing, a page taken back to draft drops off the event,
-- and changing the host drops the old host's pages without anybody tidying up.
--
--   battlepack_page_options(pack)  what the organiser may pick from. Editors only.
--   battlepack_pages_json(pack)    what the event shows. Internal: called by
--                                  battlepack_by_slug, which gains a "pages" key.
--
-- Additive only; the deployed build ignores the new key.

create or replace function public.battlepack_page_options(p_pack uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when public.can_edit_battlepack(p_pack) then coalesce((
    select jsonb_agg(jsonb_build_object(
             'id',            c.id,
             'title',         c.title,
             'slug',          c.slug,
             'location_slug', l.slug,
             'location_name', l.name)
           order by (l.id = p.host_location_id) desc, c.sort_order, c.title)
      from public.battlepacks p
      join public.locations l on l.id in (p.host_location_id, p.location_id)
      join public.location_content c on c.location_id = l.id
     where p.id = p_pack
       and c.kind = 'page'
       and c.published
       and l.slug is not null
  ), '[]'::jsonb) else '[]'::jsonb end;
$$;

revoke all on function public.battlepack_page_options(uuid) from public, anon;
grant execute on function public.battlepack_page_options(uuid) to authenticated;

create or replace function public.battlepack_pages_json(p_pack uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select jsonb_agg(jsonb_build_object(
             'id',            c.id,
             'title',         c.title,
             'slug',          c.slug,
             'location_slug', l.slug,
             'location_name', l.name)
           order by picked.ord)
      from public.battlepacks p
      join public.battlepack_categories r
        on r.pack_id = p.id and r.category_key = 'resources' and not r.hidden
      cross join lateral jsonb_array_elements_text(
        case when jsonb_typeof(r.content -> 'pages') = 'array'
             then r.content -> 'pages' else '[]'::jsonb end
      ) with ordinality as picked(id, ord)
      join public.location_content c on c.id::text = picked.id
      join public.locations l on l.id = c.location_id
     where p.id = p_pack
       and c.kind = 'page'
       and c.published
       and l.id in (p.host_location_id, p.location_id)
       and l.slug is not null
       and public.location_profile_viewable(l)
  ), '[]'::jsonb);
$$;

revoke all on function public.battlepack_pages_json(uuid) from public, anon, authenticated;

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
