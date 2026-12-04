-- ============================================================
-- Event styles, and events done properly on profile pages
-- ============================================================
-- battlepacks.event_style — what KIND of event it is, for the reader deciding
--   whether it is for them: competitive, casual, learn_to_play, campaign,
--   hobby, hobby_competition. Nullable: an organiser who doesn't say gets no
--   tag. It is not the schedule's shape (schedule_shape: days / league) and
--   not `format` (free text, "2000 Points, Matched Play") — a league can be
--   casual and a one-day event can be a painting competition.
--   The labels live in packages/ui/src/lib/eventStyles.ts.
--
-- location_profile_event — each event on a profile now carries `format` and
--   `event_style`. get_location_profile calls it, so upcoming and past rows
--   both gain them with no change there.
--
-- get_location_past_events(handle) — a location's whole archive, newest
--   first (capped at 500). The profile itself still carries only the 20 most
--   recent; this is what "Show all" loads. Visible exactly when the profile is:
--   location_profile_viewable() is the same rule get_location_profile applies.
--
-- battlepack_by_slug — the public pack page's read, as 20261205100000 left
--   it, plus event_style in the pack object (its column list is explicit).
--
-- Backfill: the Mini Myths archive export recorded one for 53 of its 89
--   events. Matched on slug + host club, and only where none is set.
--
-- Additive: one nullable column, one new function, three replaced with the
-- same signatures and extra keys.
-- ============================================================

alter table public.battlepacks
  add column if not exists event_style text;

alter table public.battlepacks drop constraint if exists battlepacks_event_style_known;
alter table public.battlepacks add constraint battlepacks_event_style_known
  check (event_style is null or event_style in
    ('competitive', 'casual', 'learn_to_play', 'campaign', 'hobby', 'hobby_competition'));

comment on column public.battlepacks.event_style is
  'What kind of event this is for the reader: competitive, casual, learn_to_play, campaign, hobby, hobby_competition. NULL = not said. Distinct from schedule_shape (structure) and format (free text).';

-- ── One event, as a profile page shows it ────────────────────────────────────
create or replace function public.location_profile_event(p public.battlepacks, self uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'slug', p.slug,
    'starts_on', p.starts_on, 'ends_on', p.ends_on,
    'format', p.format,
    'event_style', p.event_style,
    'hosted', p.host_location_id = self and p.location_id is distinct from self,
    'game', (select jsonb_build_object('name', g.name, 'slug', g.slug)
               from public.games g where g.id = p.game_id),
    'venue', (select jsonb_build_object('name', v.name, 'slug', v.slug)
                from public.locations v
               where v.id = p.location_id and v.id <> self),
    'host', (select jsonb_build_object(
                      'name', h.name,
                      'slug', case when exists (select 1 from public.location_profiles hp
                                                 where hp.location_id = h.id and hp.is_public)
                                        and not h.is_test
                                   then h.slug end)
               from public.locations h
              where h.id = p.host_location_id and h.id <> self));
$$;

revoke all on function public.location_profile_event(public.battlepacks, uuid) from public, anon, authenticated;

-- ── Who may see a location's profile ─────────────────────────────────────────
-- The rule get_location_profile applies, on its own so the archive can share
-- it: real venues and clubs that opted in are public; anything else is for its
-- own people. Spaces have no profile.
create or replace function public.location_profile_viewable(l public.locations)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if l.id is null or l.kind = 'space' then
    return false;
  end if;

  if not l.is_test and (
       l.kind = 'venue'
       or (l.kind = 'club' and exists (select 1 from public.location_profiles lp
                                        where lp.location_id = l.id and lp.is_public))) then
    return true;
  end if;

  return uid is not null and (
       uid = any (l.admins)
    or public.is_location_member(l.id)
    or public.is_location_staff(l.id)
    or public.is_platform_admin()
    or public.is_location_organiser(l.id)
    or public.administers_location_owner(l.id));
end;
$$;

revoke all on function public.location_profile_viewable(public.locations) from public, anon, authenticated;

-- ── get_location_past_events ─────────────────────────────────────────────────
create or replace function public.get_location_past_events(p_handle text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  l     public.locations;
  -- The same day of slack as get_location_profile, so an event is never in
  -- both lists or neither.
  today date := current_date - 1;
begin
  select * into l
    from public.locations
   where lower(slug) = lower(btrim(ltrim(p_handle, '@')))
   limit 1;

  if not found or not public.location_profile_viewable(l) then
    return null;
  end if;

  return coalesce((
    select jsonb_agg(public.location_profile_event(x, l.id)
             order by coalesce(x.ends_on, x.starts_on) desc, x.name)
      from public.battlepacks x
     where x.id in (select p.id
                      from public.battlepacks p
                     where p.status = 'published'
                       and (p.location_id = l.id or p.host_location_id = l.id)
                       and coalesce(p.ends_on, p.starts_on) < today
                     order by coalesce(p.ends_on, p.starts_on) desc, p.name
                     limit 500)), '[]'::jsonb);
end;
$$;

revoke all on function public.get_location_past_events(text) from public;
grant execute on function public.get_location_past_events(text) to anon, authenticated;

-- ── battlepack_by_slug: + event_style ─────────────────────────────────────────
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

-- ── Mini Myths archive: the styles its export recorded ────────────────────────
update public.battlepacks b
   set event_style = v.event_style
  from (values
    ('unnatural-resources', 'competitive'),
    ('multiversal-mayhem', 'competitive'),
    ('clash-of-kings', 'casual'),
    ('ghur-awakens', 'competitive'),
    ('winter-is-coming', 'casual'),
    ('battleforce-skirmish', 'competitive'),
    ('mutant-mayhem', 'casual'),
    ('dynamic-exit', 'casual'),
    ('heroes-league', 'competitive'),
    ('valentines-day-dakka', 'competitive'),
    ('armoured-warfare', 'competitive'),
    ('purple-palette', 'hobby'),
    ('purple-palette-fluoro', 'hobby'),
    ('purple-palette-fantasy', 'hobby'),
    ('war-for-werribee-2024', 'competitive'),
    ('pariah-nexus-dust-off', 'casual'),
    ('mayhem-on-mustafar', 'casual'),
    ('operation-march-minimythmas', 'casual'),
    ('quarmaggedon', 'casual'),
    ('assault-on-the-brass-citadel', 'casual'),
    ('assault-on-alderaan', 'competitive'),
    ('april-casual-casualties', 'casual'),
    ('arcpoint-2025', 'competitive'),
    ('defense-of-mandalore', 'competitive'),
    ('melee-at-mygeeto', 'competitive'),
    ('chaos-nights', 'campaign'),
    ('minimyths-fumble-rumble-i', 'campaign'),
    ('duel-of-the-fates-2025', 'competitive'),
    ('operation-frostbite-face-off', 'casual'),
    ('jump-to-jakku', 'casual'),
    ('quarmaggedon-ii', 'casual'),
    ('casual-casulaties-the-incursion-diversion', 'casual'),
    ('strike-on-scarif', 'competitive'),
    ('games-discovery-day', 'learn_to_play'),
    ('war-for-werribee-2025', 'competitive'),
    ('nullification-of-narkina', 'competitive'),
    ('orl-2025-finale', 'competitive'),
    ('stumble-rumble-i', 'campaign'),
    ('on-the-march', 'casual'),
    ('clash-of-rhyfles-painting-competition', 'hobby'),
    ('flashpoint-fiesta', 'learn_to_play'),
    ('arcpoint-2026', 'competitive'),
    ('nemesis-hunt', 'casual'),
    ('flashpoint-winter-warfare', 'casual'),
    ('duel-of-the-fates-2026', 'competitive'),
    ('fumble-rumble-ii', 'campaign'),
    ('quarmageddon-iii', 'casual'),
    ('friday-night-hobby', 'hobby'),
    ('time-for-armageddon', 'learn_to_play'),
    ('top-table-trails', 'casual'),
    ('battle-for-the-amethyst-city', 'casual'),
    ('purple-palette-5-hes-just-a-little-guy', 'hobby'),
    ('purple-palette-6-monster-madness', 'hobby')
  ) as v(slug, event_style)
 where b.slug = v.slug
   and b.host_location_id = '53809c67-b6a5-4ebc-8941-9c14da626d5a'
   and b.event_style is null;

-- ── Rules: room for a real Code of Conduct ───────────────────────────────────
-- 10,000 characters turned out to be shorter than a club's actual Code of
-- Conduct, and the limit only surfaced as a raw constraint error on Save. The
-- editor now counts words (3,000) and the page collapses long rules; this is
-- the backstop behind that, with headroom for markdown.
alter table public.location_profiles drop constraint if exists location_profiles_rules_len;
alter table public.location_profiles add constraint location_profiles_rules_len
  check (rules is null or char_length(rules) <= 25000);
