-- An event on a store or club's profile now carries its banner.
--
-- Happening Now shows each event as a picture-led tile: the event's banner on
-- top, its game's icon and the usual lines of text underneath. The profile
-- only knew an event's name, dates, game and places, so the banner comes too:
--
--   banner_path    battlepacks.banner_path — a key in the public pack-banners
--                  bucket; the client turns it into an address
--   banner_aspect  width ÷ height, so the tile can hold the space
--
-- Both are already public: the event's own page shows the same banner to
-- anyone. Every caller of location_profile_event (get_location_profile and
-- get_location_past_events) picks the two keys up without changing.
--
-- Additive only: two more keys in a JSON object the deployed build ignores.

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
    'banner_path', p.banner_path,
    'banner_aspect', p.banner_aspect,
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
