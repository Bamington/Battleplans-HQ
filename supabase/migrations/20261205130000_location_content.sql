-- ============================================================
-- Location content: news posts now, pages next
-- ============================================================
-- A store or club writes things for its profile: news posts today, and
-- free-standing pages (hobby standards, downloads…) when the Page Manager
-- lands. Both are a title, a markdown body, an optional cover and a
-- draft/published switch owned by one location, so they are ONE table with a
-- `kind`. A post is dated and listed newest-first under News; a page will be
-- reached by its own name. Nothing here is specific to posts except the
-- default.
--
-- location_content
--   slug          made from the title when the row is created and NEVER
--                 changed afterwards: it is the address people shared.
--                 Unique per (location, kind).
--   body          markdown, up to 50,000 characters. The editor counts words.
--   published     false = a draft only the location's admins can see.
--   published_at  stamped the first time it is published; an admin may set
--                 it (a post written up after the event).
--
-- Reads follow the profile: anyone who can see the location's page
-- (location_profile_viewable) can read its PUBLISHED content, through
-- get_location_posts / get_location_post. The table itself is readable only
-- by the location's admins, for the manager's list. There are no write
-- policies at all — save_location_content and delete_location_content are the
-- only way in, so the slug and the limits are enforced in one place.
--
-- Every `raise exception` below is user-facing copy (friendlyError passes it
-- through), so each is a sentence to a person.
--
-- Additive: one new table and five new functions.
-- ============================================================

create table if not exists public.location_content (
  id           uuid primary key default gen_random_uuid(),
  location_id  uuid not null references public.locations(id) on delete cascade,
  kind         text not null default 'post',
  slug         text not null,
  title        text not null,
  body         text not null default '',
  cover_url    text,
  cover_aspect real,
  published    boolean not null default false,
  published_at timestamptz,
  author_id    uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint location_content_kind_known check (kind in ('post', 'page')),
  constraint location_content_title_len check (char_length(btrim(title)) between 1 and 120),
  constraint location_content_body_len check (char_length(body) <= 50000),
  constraint location_content_slug_shape check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  constraint location_content_cover_aspect_sane check (cover_aspect is null or (cover_aspect >= 1.4 and cover_aspect <= 20)),
  constraint location_content_slug_key unique (location_id, kind, slug)
);

comment on table public.location_content is
  'What a store or club writes for its profile: news posts (kind = post) and pages (kind = page). Written only through save_location_content / delete_location_content.';

-- The public list: a location's published content of one kind, newest first.
create index if not exists location_content_listing_idx
  on public.location_content (location_id, kind, published_at desc)
  where published;

alter table public.location_content enable row level security;

drop policy if exists "Location admins read their content" on public.location_content;
create policy "Location admins read their content"
    on public.location_content for select
    to authenticated
    using (public.administers_location(location_id) or public.is_platform_admin());

grant select on public.location_content to authenticated;

-- ── save_location_content ────────────────────────────────────────────────────
-- Creates (p_id null) or updates. p_content keys: title, body, cover_url,
-- cover_aspect, published, published_at, and — on create only — kind.
-- Returns { id, slug, kind, published }.
create or replace function public.save_location_content(
  p_location uuid,
  p_id       uuid,
  p_content  jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  l         public.locations;
  rec       public.location_content;
  v_title   text := btrim(coalesce(p_content->>'title', ''));
  v_body    text := coalesce(p_content->>'body', '');
  v_kind    text := coalesce(nullif(p_content->>'kind', ''), 'post');
  v_cover   text := nullif(btrim(coalesce(p_content->>'cover_url', '')), '');
  v_publish boolean := coalesce((p_content->>'published')::boolean, false);
  v_when    timestamptz := nullif(p_content->>'published_at', '')::timestamptz;
  v_base    text;
  v_slug    text;
  n         int := 1;
begin
  select * into l from public.locations where id = p_location;
  if not found or l.kind = 'space' then
    raise exception 'We couldn''t find that store or club.' using errcode = 'P0002';
  end if;

  if not (public.administers_location(p_location) or public.is_platform_admin()) then
    raise exception 'Only this location''s admins can write for its page.' using errcode = '42501';
  end if;

  if v_title = '' then
    raise exception 'Please give it a title.' using errcode = '23514';
  end if;
  if char_length(v_title) > 120 then
    raise exception 'That title is too long. Please keep it to 120 characters or fewer.' using errcode = '23514';
  end if;
  if public.word_count(v_body) > 5000 then
    raise exception 'That''s too long. Please keep it to 5,000 words or fewer.' using errcode = '23514';
  end if;
  if v_publish and public.word_count(v_body) = 0 then
    raise exception 'Write something before publishing.' using errcode = '23514';
  end if;
  if v_cover is not null and v_cover !~* '^https://' then
    raise exception 'The cover image couldn''t be used. Please upload it again.' using errcode = '23514';
  end if;

  if p_id is null then
    if v_kind not in ('post', 'page') then
      raise exception 'That isn''t something we can save here.' using errcode = '23514';
    end if;

    -- The address, from the title. Fixed from here on.
    v_base := btrim(regexp_replace(lower(v_title), '[^a-z0-9]+', '-', 'g'), '-');
    v_base := btrim(left(coalesce(nullif(v_base, ''), v_kind), 60), '-');
    v_slug := v_base;
    while exists (select 1 from public.location_content c
                   where c.location_id = p_location and c.kind = v_kind and c.slug = v_slug) loop
      n := n + 1;
      v_slug := v_base || '-' || n;
    end loop;

    insert into public.location_content
      (location_id, kind, slug, title, body, cover_url, cover_aspect, published, published_at, author_id)
    values
      (p_location, v_kind, v_slug, v_title, v_body, v_cover,
       case when v_cover is null then null else (p_content->>'cover_aspect')::real end,
       v_publish,
       case when v_publish then coalesce(v_when, now()) else v_when end,
       auth.uid())
    returning * into rec;
  else
    update public.location_content c set
      title        = v_title,
      body         = v_body,
      cover_url    = v_cover,
      cover_aspect = case when v_cover is null then null else (p_content->>'cover_aspect')::real end,
      published    = v_publish,
      -- Keep the first publication date unless the admin set one; stamp it
      -- the first time a draft goes out.
      published_at = case when v_when is not null then v_when
                          when v_publish and c.published_at is null then now()
                          else c.published_at end,
      updated_at   = now()
    where c.id = p_id and c.location_id = p_location
    returning * into rec;

    if not found then
      raise exception 'We couldn''t find that to save. It may have been deleted.' using errcode = 'P0002';
    end if;
  end if;

  return jsonb_build_object('id', rec.id, 'slug', rec.slug, 'kind', rec.kind, 'published', rec.published);
end;
$$;

revoke all on function public.save_location_content(uuid, uuid, jsonb) from public;
grant execute on function public.save_location_content(uuid, uuid, jsonb) to authenticated;

-- ── delete_location_content ──────────────────────────────────────────────────
create or replace function public.delete_location_content(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  loc uuid;
begin
  select location_id into loc from public.location_content where id = p_id;
  if not found then
    return;  -- already gone: the outcome the caller wanted
  end if;
  if not (public.administers_location(loc) or public.is_platform_admin()) then
    raise exception 'Only this location''s admins can delete that.' using errcode = '42501';
  end if;
  delete from public.location_content where id = p_id;
end;
$$;

revoke all on function public.delete_location_content(uuid) from public;
grant execute on function public.delete_location_content(uuid) to authenticated;

-- ── One item, as a list shows it ─────────────────────────────────────────────
-- The body goes along cut short: the client turns it into a plain excerpt.
create or replace function public.location_content_summary(c public.location_content)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'id', c.id, 'slug', c.slug, 'kind', c.kind, 'title', c.title,
    'excerpt', left(c.body, 600),
    'cover_url', c.cover_url, 'cover_aspect', c.cover_aspect,
    'published', c.published, 'published_at', c.published_at);
$$;

revoke all on function public.location_content_summary(public.location_content) from public, anon, authenticated;

-- ── get_location_posts ───────────────────────────────────────────────────────
-- A location's PUBLISHED content of one kind, newest first, with a total so
-- the caller knows whether there is more, and enough of the location to head
-- a page of them. Null when the profile isn't visible
-- to the caller (the same answer as an unknown name).
create or replace function public.get_location_posts(
  p_handle text,
  p_kind   text default 'post',
  p_limit  int  default 20,
  p_offset int  default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  l public.locations;
begin
  select * into l
    from public.locations
   where lower(slug) = lower(btrim(ltrim(p_handle, '@')))
   limit 1;

  if not found or not public.location_profile_viewable(l) then
    return null;
  end if;

  return jsonb_build_object(
    'location', jsonb_build_object('id', l.id, 'slug', l.slug, 'name', l.name, 'kind', l.kind, 'icon', l.icon),
    'total', (select count(*) from public.location_content c
               where c.location_id = l.id and c.kind = p_kind and c.published),
    'items', coalesce((
        select jsonb_agg(public.location_content_summary(x) order by x.published_at desc, x.created_at desc)
          from (select c.*
                  from public.location_content c
                 where c.location_id = l.id and c.kind = p_kind and c.published
                 order by c.published_at desc, c.created_at desc
                 limit least(greatest(coalesce(p_limit, 20), 1), 100)
                offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb));
end;
$$;

revoke all on function public.get_location_posts(text, text, int, int) from public;
grant execute on function public.get_location_posts(text, text, int, int) to anon, authenticated;

-- ── get_location_post ────────────────────────────────────────────────────────
-- One item in full, with enough of its location to head the page. A draft is
-- returned only to the location's admins, so they can preview it at its real
-- address before publishing.
create or replace function public.get_location_post(
  p_handle text,
  p_slug   text,
  p_kind   text default 'post'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  l          public.locations;
  c          public.location_content;
  can_manage boolean := false;
begin
  select * into l
    from public.locations
   where lower(slug) = lower(btrim(ltrim(p_handle, '@')))
   limit 1;

  if not found or not public.location_profile_viewable(l) then
    return null;
  end if;

  can_manage := auth.uid() is not null
                and (public.administers_location(l.id) or public.is_platform_admin());

  select * into c
    from public.location_content x
   where x.location_id = l.id and x.kind = p_kind and x.slug = lower(btrim(p_slug));

  if not found or (not c.published and not can_manage) then
    return null;
  end if;

  return jsonb_build_object(
    'location', jsonb_build_object('id', l.id, 'slug', l.slug, 'name', l.name, 'kind', l.kind, 'icon', l.icon),
    'viewer', jsonb_build_object('can_manage', can_manage),
    'post', public.location_content_summary(c) || jsonb_build_object('body', c.body, 'updated_at', c.updated_at));
end;
$$;

revoke all on function public.get_location_post(text, text, text) from public;
grant execute on function public.get_location_post(text, text, text) to anon, authenticated;
