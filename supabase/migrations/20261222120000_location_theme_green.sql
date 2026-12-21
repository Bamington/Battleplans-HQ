-- A club or store page keeps 'green' as written.
--
-- On an event, null and 'green' mean the same (BattlePack's own accent IS
-- green). A profile page is shown in every app, each with its own accent, so
-- there null means "the app's accent" and 'green' means green.
-- 20261222110000 folded green to null; this stops it.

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
  values (p_location, p_theme, p_color)
  on conflict (location_id) do update
     set theme = excluded.theme, theme_color = excluded.theme_color, updated_at = now();
end;
$$;
revoke all on function public.set_location_theme(uuid, text, text) from public;
grant execute on function public.set_location_theme(uuid, text, text) to authenticated;
