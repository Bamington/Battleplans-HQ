-- Event themes as rows: what the Theme Editor (BattlePack, /app/admin/themes)
-- writes, and what every themed page reads.
--
-- Until now the themes were bundled with the app (apps/battlepack/src/lib/
-- themes.ts). This moves them here so a platform admin can make and change
-- them without a deploy. A pack still names its theme by KEY in
-- battlepacks.theme, exactly as before — nothing about a pack changes — and a
-- key with no row here shows the plain Battlepack theme, which is never a row:
-- it is the app's fallback, not something to edit or delete.
--
-- Additive only: two new tables, a bucket, a helper. Safe ahead of the deploy
-- that reads them; the build in production keeps its bundled copies.
--
-- ── Draft and Public ─────────────────────────────────────────────────────────
--
-- Public themes are offered to every organiser. A draft is offered only to
-- platform admins, so they can try it on a test event first. Switching a theme
-- back to draft does NOT take it off events already using it (Chris's call,
-- 2026-12-21): those keep their look. So a draft is readable by anyone once an
-- event names it — the picker is what hides it, not the read.
--
-- ── Scale and rotation ───────────────────────────────────────────────────────
--
-- texture_scale multiplies the 400px tile (0.25–4). texture_rotation turns the
-- whole tiled layer, in degrees. Both are the theme's, not the event's.

-- ── Tables ───────────────────────────────────────────────────────────────────

create table if not exists public.event_themes (
  key              text primary key
                   check (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(key) <= 40 and key <> 'battlepack'),
  name             text not null check (length(btrim(name)) between 1 and 40),
  description      text not null default '' check (length(description) <= 120),
  -- A PUBLIC URL in the theme-textures bucket, like games.icon / games.image.
  texture_url      text,
  texture_scale    numeric(4,2) not null default 1 check (texture_scale between 0.25 and 4),
  texture_rotation smallint not null default 0 check (texture_rotation between 0 and 359),
  -- The colour picking the theme switches the event to. Same closed list as
  -- battlepacks.theme_color.
  default_color    text not null default 'green'
                   check (default_color in ('green', 'orange', 'yellow', 'sky', 'blue', 'violet', 'pink')),
  status           text not null default 'draft' check (status in ('draft', 'public')),
  sort_order       integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  updated_by       uuid references auth.users(id) on delete set null
);

-- The games a theme is made for. The picker lists these first, and a NEW event
-- in one of them starts in the theme (the lowest sort_order wins if two claim
-- the same game).
create table if not exists public.event_theme_games (
  theme_key text not null references public.event_themes(key) on update cascade on delete cascade,
  game_id   uuid not null references public.games(id) on delete cascade,
  primary key (theme_key, game_id)
);
create index if not exists event_theme_games_game_idx on public.event_theme_games (game_id);

-- Whether any event names this theme. SECURITY DEFINER because the caller may
-- not be able to see the event (an anonymous reader of its public page).
create or replace function public.event_theme_in_use(lookup text)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select exists (select 1 from battlepacks where theme = lookup);
$$;
grant execute on function public.event_theme_in_use(text) to anon, authenticated;

-- How many events use each theme, for the editor's delete confirmation.
create or replace function public.event_theme_usage()
returns table (theme_key text, events bigint)
language plpgsql
stable security definer
set search_path to 'public'
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform admins can see this.';
  end if;
  return query
    select b.theme, count(*) from battlepacks b where b.theme is not null group by b.theme;
end;
$$;
grant execute on function public.event_theme_usage() to authenticated;

-- ── Policies ─────────────────────────────────────────────────────────────────

alter table public.event_themes enable row level security;
alter table public.event_theme_games enable row level security;

drop policy if exists "Read public or in-use themes" on public.event_themes;
create policy "Read public or in-use themes"
  on public.event_themes for select
  to anon, authenticated
  using (status = 'public' or public.is_platform_admin() or public.event_theme_in_use(key));

drop policy if exists "Platform admins manage themes" on public.event_themes;
create policy "Platform admins manage themes"
  on public.event_themes for all
  to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

drop policy if exists "Read the games of readable themes" on public.event_theme_games;
create policy "Read the games of readable themes"
  on public.event_theme_games for select
  to anon, authenticated
  using (exists (select 1 from public.event_themes t where t.key = theme_key));

drop policy if exists "Platform admins manage theme games" on public.event_theme_games;
create policy "Platform admins manage theme games"
  on public.event_theme_games for all
  to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

-- ── Storage ──────────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('theme-textures', 'theme-textures', true, 5242880, array['image/jpeg', 'image/jpg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "Anyone can read theme textures" on storage.objects;
create policy "Anyone can read theme textures"
  on storage.objects for select
  to authenticated, anon
  using (bucket_id = 'theme-textures');

-- Path is `<theme key>/<stamp>.jpg`. A texture is never overwritten: an event
-- page may be cached with the old address.
drop policy if exists "Platform admins manage theme textures" on storage.objects;
create policy "Platform admins manage theme textures"
  on storage.objects for all
  to authenticated
  using      (bucket_id = 'theme-textures' and public.is_platform_admin())
  with check (bucket_id = 'theme-textures' and public.is_platform_admin());

-- ── The six bundled themes, as rows ──────────────────────────────────────────
--
-- Their textures were uploaded to `<key>/seed.jpg` alongside this migration.
-- Inserted only if absent, so an admin's later edits survive a re-run.

insert into public.event_themes (key, name, description, texture_url, default_color, status, sort_order) values
  ('grimdark-future', 'Grimdark Future', 'Gothic war among the stars.',
   'https://dezjjuumsrpfioyfhyzg.supabase.co/storage/v1/object/public/theme-textures/grimdark-future/seed.jpg', 'yellow', 'public', 10),
  ('grimdark-past', 'Grimdark Past', 'Rough timber and endless battle.',
   'https://dezjjuumsrpfioyfhyzg.supabase.co/storage/v1/object/public/theme-textures/grimdark-past/seed.jpg', 'orange', 'public', 20),
  ('sportsball', 'Sportsball', 'Fantasy football, with casualties.',
   'https://dezjjuumsrpfioyfhyzg.supabase.co/storage/v1/object/public/theme-textures/sportsball/seed.jpg', 'green', 'public', 30),
  ('galaxy-at-war', 'Galaxy at War', 'Blasters and starfighters across the stars.',
   'https://dezjjuumsrpfioyfhyzg.supabase.co/storage/v1/object/public/theme-textures/galaxy-at-war/seed.jpg', 'sky', 'public', 40),
  ('steel-giants', 'Steel Giants', 'Towering war machines, toe to toe.',
   'https://dezjjuumsrpfioyfhyzg.supabase.co/storage/v1/object/public/theme-textures/steel-giants/seed.jpg', 'orange', 'public', 50),
  ('capes-and-cowls', 'Capes & Cowls', 'Super-powered brawls on city streets.',
   'https://dezjjuumsrpfioyfhyzg.supabase.co/storage/v1/object/public/theme-textures/capes-and-cowls/seed.jpg', 'blue', 'public', 60)
on conflict (key) do nothing;

insert into public.event_theme_games (theme_key, game_id)
select v.theme_key, g.id
from (values
  ('grimdark-future', array['warhammer-40-000', 'kill-team', 'horus-heresy', 'necromunda', 'halo-flashpoint', 'starcraft']),
  ('grimdark-past',   array['age-of-sigmar', 'warcry', 'warhammer-old-world', 'warhammer-underworlds', 'warcrow', 'warcrow-adventures', 'bolt-action']),
  ('sportsball',      array['blood-bowl']),
  ('galaxy-at-war',   array['star-wars-legion', 'star-wars-shatterpoint', 'star-wars-x-wing', 'star-wars-unlimited', 'star-wars-the-deck-building-game']),
  ('steel-giants',    array['battletech', 'gundam-assemble', 'gundam-tcg', 'titanicus']),
  ('capes-and-cowls', array['marvel-crisis-protocol', 'marvel-united', 'marvel-champions', 'marvel-dice-throne', 'marvel-splendour'])
) as v(theme_key, slugs)
join public.games g on g.slug = any (v.slugs)
on conflict do nothing;
