-- Club and store pages get event themes (BattlePack 0.50.0).
--
-- A location's profile names a theme from event_themes and one of the seven
-- colours, exactly as a battlepack does (20261221100000): null theme is plain
-- Battlepack, null colour is Battlepack Green. Shown on /@name, its news and
-- its pages. Written only by set_location_theme, live from the profile
-- editor's Theme tab. Additive: no column the deployed build reads changes.

alter table public.location_profiles
  add column if not exists theme       text,
  add column if not exists theme_color text;

alter table public.location_profiles
  drop constraint if exists location_profiles_theme_color_check;
alter table public.location_profiles
  add constraint location_profiles_theme_color_check
  check (theme_color is null or theme_color in ('green','orange','yellow','sky','blue','violet','pink'));

-- A draft theme stays readable wherever it is used: on an event OR a profile.
create or replace function public.event_theme_in_use(lookup text)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select exists (select 1 from battlepacks where theme = lookup)
      or exists (select 1 from location_profiles where theme = lookup);
$$;
grant execute on function public.event_theme_in_use(text) to anon, authenticated;

-- How many club and store pages use each theme, for the editor's delete
-- confirmation beside event_theme_usage(). Admins only.
create or replace function public.event_theme_location_usage()
returns table (theme_key text, locations bigint)
language sql
stable security definer
set search_path to 'public'
as $$
  select theme, count(*) from location_profiles
   where theme is not null and public.is_platform_admin()
   group by theme;
$$;
revoke all on function public.event_theme_location_usage() from public;
grant execute on function public.event_theme_location_usage() to authenticated;

-- The one writer. A location's admins (or a platform admin) only. A key with
-- no row is refused; a draft is allowed only to platform admins, or when the
-- location already has it (re-saving the colour must not fail).
create or replace function public.set_location_theme(p_location uuid, p_theme text, p_color text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  st text;
  cur text;
begin
  if not exists (select 1 from locations
                  where id = p_location
                    and (auth.uid() = any (admins) or public.is_platform_admin())) then
    raise exception 'Only this club or store''s admins can change its theme.';
  end if;

  if p_theme is not null then
    select status into st from event_themes where key = p_theme;
    if st is null then
      raise exception 'That theme no longer exists. Pick another.';
    end if;
    select theme into cur from location_profiles where location_id = p_location;
    if st = 'draft' and not public.is_platform_admin() and cur is distinct from p_theme then
      raise exception 'That theme isn''t available yet. Pick another.';
    end if;
  end if;

  insert into location_profiles (location_id, theme, theme_color)
  values (p_location, p_theme, nullif(p_color, 'green'))
  on conflict (location_id) do update
     set theme = excluded.theme, theme_color = excluded.theme_color, updated_at = now();
end;
$$;
revoke all on function public.set_location_theme(uuid, text, text) from public;
grant execute on function public.set_location_theme(uuid, text, text) to authenticated;

-- get_location_profile, as live, with the theme on the profile object.
CREATE OR REPLACE FUNCTION public.get_location_profile(p_handle text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  l          public.locations;
  lp         public.location_profiles;
  uid        uuid := auth.uid();
  can_manage boolean := false;
  is_member  boolean := false;
  is_people  boolean := false;
  is_public  boolean := false;
  show_stats boolean := false;
  n_bookings int := 0;
  -- A day of slack: venues span time zones, and an event finishing "today"
  -- somewhere must not drop off while it is still on.
  today      date := current_date - 1;
begin
  select * into l
    from public.locations
   where lower(slug) = lower(btrim(ltrim(p_handle, '@')))
   limit 1;

  if not found or l.kind = 'space' then
    return null;
  end if;

  select * into lp from public.location_profiles where location_id = l.id;

  if uid is not null then
    can_manage := uid = any (l.admins);
    is_member  := public.is_location_member(l.id);
    is_people  := can_manage or is_member
               or public.is_location_staff(l.id)
               or public.is_platform_admin()
               or public.is_location_organiser(l.id)
               or public.administers_location_owner(l.id);
  end if;

  -- Public: real venues, and clubs that opted in. Everything else only to its
  -- own people.
  is_public := not l.is_test
               and (l.kind = 'venue' or (l.kind = 'club' and coalesce(lp.is_public, false)));
  if not is_public and not is_people then
    return null;
  end if;

  show_stats := coalesce(lp.show_stats, false);

  if show_stats then
    select count(*) into n_bookings
      from public.bookings b
     where b.location_id = l.id
       and b.date > current_date - 365
       and b.date <= current_date;
  end if;

  return jsonb_build_object(
    'location', jsonb_build_object(
        'id', l.id, 'slug', l.slug, 'name', l.name, 'kind', l.kind,
        'icon', l.icon, 'address', l.address, 'country', l.country,
        'is_test', l.is_test),
    'viewer', jsonb_build_object('can_manage', can_manage, 'is_member', is_member),
    'settings', case when can_manage then jsonb_build_object(
        'show_stats', show_stats,
        'is_public', coalesce(lp.is_public, false)) else null end,
    'profile', jsonb_build_object(
        'about', lp.about,
        'cover_url', lp.cover_url,
        'cover_aspect', lp.cover_aspect,
        'founded_year', lp.founded_year,
        'tagline', lp.tagline,
        'theme', lp.theme,
        'theme_color', lp.theme_color,
        'links', coalesce(lp.links, '[]'::jsonb),
        'rules', lp.rules,
        'rules_url', lp.rules_url),
    -- Kept for clients from before Opening Hours replaced the Tables section.
    'tables', coalesce((
        select jsonb_agg(jsonb_build_object('label', t.label, 'count', t.n) order by t.n desc, t.label nulls last)
          from (select nullif(btrim(label), '') as label, count(*)::int as n
                  from public.store_tables
                 where location_id = l.id and enabled
                 group by 1) t), '[]'::jsonb),
    -- Opening hours: every timeslot a customer could actually book, meaning at
    -- least one enabled table is offered in it. A venue's members-only nights
    -- aren't opening hours; a club's nights are all it has.
    'hours', coalesce((
        select jsonb_agg(jsonb_build_object(
                   'day', d.day,
                   'start', to_char(s.start_time, 'HH24:MI'),
                   'end', to_char(s.end_time, 'HH24:MI'),
                   'name', s.name,
                   'interval_weeks', coalesce(s.interval_weeks, 1),
                   'anchor_date', s.anchor_date,
                   'audience', coalesce(s.audience, 'anyone'))
                 order by dn.n, s.start_time)
          from public.timeslots s
          cross join lateral unnest(s.availability) as d(day)
          join (values ('Monday', 1), ('Tuesday', 2), ('Wednesday', 3), ('Thursday', 4),
                       ('Friday', 5), ('Saturday', 6), ('Sunday', 7)) as dn(day, n)
            on dn.day = d.day
         where s.location_id = l.id
           and (l.kind = 'club' or coalesce(s.audience, 'anyone') = 'anyone')
           and exists (select 1
                         from public.store_table_timeslots sts
                         join public.store_tables t on t.id = sts.table_id
                        where sts.timeslot_id = s.id and t.enabled)), '[]'::jsonb),
    -- Store Stats: opt-in, the last twelve months, ten or more bookings.
    'stats', case when show_stats and n_bookings >= 10 then jsonb_build_object(
        'bookings', n_bookings,
        'games', coalesce((
            select jsonb_agg(jsonb_build_object('name', x.name, 'slug', x.slug, 'count', x.n) order by x.n desc, x.name)
              from (select g.name, g.slug, count(*)::int as n
                      from public.bookings b
                      join public.games g on g.id = b.game_id
                     where b.location_id = l.id
                       and g.slug is distinct from 'other'
                       and b.date > current_date - 365
                       and b.date <= current_date
                     group by g.name, g.slug
                     order by n desc, g.name
                     limit 5) x), '[]'::jsonb),
        'days', coalesce((
            select jsonb_agg(jsonb_build_object('dow', x.dow, 'count', x.n) order by x.dow)
              from (select extract(isodow from b.date)::int as dow, count(*)::int as n
                      from public.bookings b
                     where b.location_id = l.id
                       and b.date > current_date - 365
                       and b.date <= current_date
                     group by 1) x), '[]'::jsonb))
      else null end,
    -- A club's venues: exactly the ones it lists in its profile's Venues tab.
    -- (Until 20261211110000 anywhere it had run a published event joined
    -- them; a club now decides its own list.) Test venues only on a test
    -- club's page.
    'venues', case when l.kind = 'club' then coalesce((
        select jsonb_agg(jsonb_build_object(
                   'id', v.id, 'slug', v.slug, 'name', v.name, 'icon', v.icon,
                   'address', v.address, 'home', x.home)
                 order by x.home desc, v.name)
          from (select cv.venue_id, cv.is_home as home
                  from public.club_venues cv
                 where cv.club_id = l.id) x
          join public.locations v on v.id = x.venue_id
         where v.kind = 'venue' and v.id <> l.id
           and (not v.is_test or l.is_test)), '[]'::jsonb)
      else '[]'::jsonb end,
    -- A venue's clubs: public clubs that list it or have run events here.
    'clubs', case when l.kind = 'venue' then coalesce((
        select jsonb_agg(jsonb_build_object(
                   'id', c.id, 'slug', c.slug, 'name', c.name, 'icon', c.icon,
                   'home', x.home)
                 order by x.home desc, c.name)
          from (select club_id, bool_or(home) as home
                  from (select cv.club_id, cv.is_home as home
                          from public.club_venues cv
                         where cv.venue_id = l.id
                        union all
                        select p.host_location_id, false
                          from public.battlepacks p
                         where p.location_id = l.id
                           and p.status = 'published'
                           and p.host_location_id is not null) u
                 group by club_id) x
          join public.locations c on c.id = x.club_id
          join public.location_profiles cp on cp.location_id = c.id and cp.is_public
         where c.kind = 'club' and not c.is_test), '[]'::jsonb)
      else '[]'::jsonb end,
    'events', coalesce((
        select jsonb_agg(public.location_profile_event(p, l.id)
                 order by p.starts_on nulls last, p.name)
          from public.battlepacks p
         where p.status = 'published'
           and (p.location_id = l.id or p.host_location_id = l.id)
           and coalesce(p.ends_on, p.starts_on, today) >= today), '[]'::jsonb),
    'past_events', coalesce((
        select jsonb_agg(public.location_profile_event(x, l.id)
                 order by coalesce(x.ends_on, x.starts_on) desc, x.name)
          from public.battlepacks x
         where x.id in (select p.id
                          from public.battlepacks p
                         where p.status = 'published'
                           and (p.location_id = l.id or p.host_location_id = l.id)
                           and coalesce(p.ends_on, p.starts_on) < today
                         order by coalesce(p.ends_on, p.starts_on) desc, p.name
                         limit 20)), '[]'::jsonb)
  );
end;
$function$;
