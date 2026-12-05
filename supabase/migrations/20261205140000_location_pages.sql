-- ============================================================
-- Location pages: the second kind of location content
-- ============================================================
-- A store or club's free-standing pages — hobby standards, how to find us,
-- downloads — are location_content rows with kind = 'page'. The table, the
-- save and the reads already take a kind (20261205130000); this adds the three
-- things a page needs that a post doesn't:
--
--   1. An ORDER the admin chooses. A post is dated and listed newest-first; a
--      page is a link on the profile, and which comes first is a decision.
--      `sort_order`, set to "last" when a row is created and changed only by
--      move_location_content. get_location_posts lists pages by it.
--
--   2. A SHORT address. A post lives at /@name/news/<slug>; a page lives at
--      /@name/<slug>, so its slug shares a namespace with everything else we
--      put under a profile. save_location_content treats the words we use (or
--      are likely to) as already taken, so a page titled "News" becomes
--      /@name/news-2 instead of hiding the news index.
--
--   3. No date. Nothing to do here: published_at is still stamped, and the
--      page simply doesn't show it.
--
-- Additive: one new column with a default, one new function, and two
-- functions replaced with the same signatures and the same answers for posts.
-- ============================================================

alter table public.location_content
  add column if not exists sort_order int not null default 0;

comment on column public.location_content.sort_order is
  'Where a page sits among its location''s pages, lowest first. Set on insert, changed only by move_location_content. Unused for posts.';

-- ── save_location_content ────────────────────────────────────────────────────
-- As before, plus: a new row goes last, and a page's slug avoids the words
-- that already mean something after /@name/.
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
      (location_id, kind, slug, title, body, cover_url, cover_aspect, published, published_at, author_id, sort_order)
    values
      (p_location, v_kind, v_slug, v_title, v_body, v_cover,
       case when v_cover is null then null else (p_content->>'cover_aspect')::real end,
       v_publish,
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

-- ── move_location_content ────────────────────────────────────────────────────
-- One place up or down among the location's content of the same kind, drafts
-- included (the admin's list shows them, so the order must account for them).
-- At the end already: nothing happens.
create or replace function public.move_location_content(p_id uuid, p_up boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  rec   public.location_content;
  pos   int;
  delta int := case when p_up then -1 else 1 end;
  other uuid;
begin
  select * into rec from public.location_content where id = p_id;
  if not found then
    raise exception 'We couldn''t find that to move. It may have been deleted.' using errcode = 'P0002';
  end if;
  if not (public.administers_location(rec.location_id) or public.is_platform_admin()) then
    raise exception 'Only this location''s admins can reorder its pages.' using errcode = '42501';
  end if;

  -- Give every row its own place first: 1, 2, 3… in the order shown.
  with ordered as (
    select c.id, row_number() over (order by c.sort_order, c.created_at) as place
      from public.location_content c
     where c.location_id = rec.location_id and c.kind = rec.kind
  )
  update public.location_content x
     set sort_order = o.place
    from ordered o
   where x.id = o.id and x.sort_order is distinct from o.place;

  select c.sort_order into pos from public.location_content c where c.id = p_id;
  select c.id into other
    from public.location_content c
   where c.location_id = rec.location_id and c.kind = rec.kind and c.sort_order = pos + delta;
  if other is null then
    return;
  end if;

  update public.location_content set sort_order = pos         where id = other;
  update public.location_content set sort_order = pos + delta where id = p_id;
end;
$$;

revoke all on function public.move_location_content(uuid, boolean) from public;
grant execute on function public.move_location_content(uuid, boolean) to authenticated;

-- ── get_location_posts ───────────────────────────────────────────────────────
-- As before for posts (newest first). Pages come in the admin's order.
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
        select jsonb_agg(public.location_content_summary(x.item) order by x.place)
          from (select c as item,
                       row_number() over (
                         order by (case when c.kind = 'page' then c.sort_order end) nulls last,
                                  c.published_at desc, c.created_at desc) as place
                  from public.location_content c
                 where c.location_id = l.id and c.kind = p_kind and c.published
                 order by place
                 limit least(greatest(coalesce(p_limit, 20), 1), 100)
                offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb));
end;
$$;

revoke all on function public.get_location_posts(text, text, int, int) from public;
grant execute on function public.get_location_posts(text, text, int, int) to anon, authenticated;
