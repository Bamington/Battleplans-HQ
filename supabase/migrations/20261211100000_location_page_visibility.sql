-- ============================================================
-- Location pages: Draft, Hidden, Public
-- ============================================================
-- A page had two states: a draft only its admins see, and published, which
-- both made its address work and linked it from the profile. Those are two
-- different decisions. A club may want a page that anyone holding the link
-- can read (hobby standards an event points at, a pack for one night's
-- players) without it sitting on the profile for everybody.
--
--   Draft   published = false               admins only, as before
--   Hidden  published = true, listed = false  the address works; the profile
--                                             doesn't link it
--   Public  published = true, listed = true   as "published" was
--
-- `listed` is a second switch rather than a third value of a status column
-- because every reader of `published` (the single-page read, the link
-- preview, an event's linked pages) already means "may this be read", and
-- that answer doesn't change. Only the LIST learns the new column.
--
-- Additive and safe ahead of a deploy: the column defaults to true, so every
-- existing page stays Public; a save that doesn't mention `listed` (the
-- deployed build) leaves it as it was.
-- ============================================================

alter table public.location_content
  add column if not exists listed boolean not null default true;

comment on column public.location_content.listed is
  'Whether a published item is linked from its location''s profile. False with published = true is "Hidden": the address works, nothing points at it. Means nothing on a draft.';

-- ── location_content_summary ─────────────────────────────────────────────────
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
    'published', c.published, 'listed', c.listed, 'published_at', c.published_at);
$$;

-- ── save_location_content ────────────────────────────────────────────────────
-- As 20261205140000, plus `listed`.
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
  -- Addresses under /@name/ that are, or may become, something else.
  reserved  constant text[] := array[
    'news', 'events', 'photos', 'gallery', 'calendar', 'members', 'series',
    'pages', 'edit', 'manage', 'admin', 'settings', 'book', 'bookings'];
  l         public.locations;
  rec       public.location_content;
  v_title   text := btrim(coalesce(p_content->>'title', ''));
  v_body    text := coalesce(p_content->>'body', '');
  v_kind    text := coalesce(nullif(p_content->>'kind', ''), 'post');
  v_cover   text := nullif(btrim(coalesce(p_content->>'cover_url', '')), '');
  v_publish boolean := coalesce((p_content->>'published')::boolean, false);
  v_when    timestamptz := nullif(p_content->>'published_at', '')::timestamptz;
  -- Null when the caller didn't say: a new row is then listed, an existing one keeps its answer.
  v_listed  boolean := (p_content->>'listed')::boolean;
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
    while (v_kind = 'page' and v_slug = any(reserved))
       or exists (select 1 from public.location_content c
                   where c.location_id = p_location and c.kind = v_kind and c.slug = v_slug) loop
      n := n + 1;
      v_slug := v_base || '-' || n;
    end loop;

    insert into public.location_content
      (location_id, kind, slug, title, body, cover_url, cover_aspect, published, listed, published_at, author_id, sort_order)
    values
      (p_location, v_kind, v_slug, v_title, v_body, v_cover,
       case when v_cover is null then null else (p_content->>'cover_aspect')::real end,
       v_publish,
       coalesce(v_listed, true),
       case when v_publish then coalesce(v_when, now()) else v_when end,
       auth.uid(),
       -- Last among its own kind.
       (select coalesce(max(c.sort_order), 0) + 1 from public.location_content c
         where c.location_id = p_location and c.kind = v_kind))
    returning * into rec;
  else
    update public.location_content c set
      title        = v_title,
      body         = v_body,
      cover_url    = v_cover,
      cover_aspect = case when v_cover is null then null else (p_content->>'cover_aspect')::real end,
      published    = v_publish,
      listed       = coalesce(v_listed, c.listed),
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

  return jsonb_build_object('id', rec.id, 'slug', rec.slug, 'kind', rec.kind, 'published', rec.published, 'listed', rec.listed);
end;
$$;

revoke all on function public.save_location_content(uuid, uuid, jsonb) from public;
grant execute on function public.save_location_content(uuid, uuid, jsonb) to authenticated;

revoke all on function public.save_location_content(uuid, uuid, jsonb) from public;
grant execute on function public.save_location_content(uuid, uuid, jsonb) to authenticated;

-- ── get_location_posts ───────────────────────────────────────────────────────
-- The list is what a profile links to, so it leaves hidden items out. The
-- single read (get_location_post) is unchanged: a hidden page answers there.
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
               where c.location_id = l.id and c.kind = p_kind and c.published and c.listed),
    'items', coalesce((
        select jsonb_agg(public.location_content_summary(x.item) order by x.place)
          from (select c as item,
                       row_number() over (
                         order by (case when c.kind = 'page' then c.sort_order end) nulls last,
                                  c.published_at desc, c.created_at desc) as place
                  from public.location_content c
                 where c.location_id = l.id and c.kind = p_kind and c.published and c.listed
                 order by place
                 limit least(greatest(coalesce(p_limit, 20), 1), 100)
                offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb));
end;
$$;

revoke all on function public.get_location_posts(text, text, int, int) from public;
grant execute on function public.get_location_posts(text, text, int, int) to anon, authenticated;
