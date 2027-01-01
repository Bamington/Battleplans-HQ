-- ============================================================
-- BattleBench users can add a game too
--
-- battlepack_add_game stays the one way a client inserts a game, and a new
-- game still lands unsupported, waiting in Review Games. What changes is who
-- may call it: event creators, as before, and now anyone who can open
-- BattleBench, so a model for a game we don't have can still be recorded.
--
-- Replaces the function with the same signature; its grants are kept.
-- ============================================================

CREATE OR REPLACE FUNCTION public.battlepack_add_game(game_name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me        uuid := auth.uid();
  clean     text := nullif(btrim(regexp_replace(game_name, '\s+', ' ', 'g')), '');
  as_slug   text;
  existing  uuid;
  new_id    uuid;
begin
  if me is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;

  if not (
    public.can_create_battlepacks()
    or exists (select 1 from public.my_platform_apps() a where a.slug = 'battlebox')
  ) then
    raise exception 'Your account can’t add a game.' using errcode = '42501';
  end if;

  if clean is null then
    raise exception 'Give the game a name.' using errcode = '22023';
  end if;
  if length(clean) > 80 then
    raise exception 'That name is too long.' using errcode = '22001';
  end if;

  as_slug := btrim(regexp_replace(lower(clean), '[^a-z0-9]+', '-', 'g'), '-');
  if as_slug = '' then
    raise exception 'That name needs at least one letter or number.' using errcode = '22023';
  end if;

  -- On the SLUG, so near-identical spellings collide. An existing game is
  -- RETURNED rather than refused: it is the one they wanted.
  select id into existing from public.games where slug = as_slug;
  if existing is not null then
    return existing;
  end if;

  insert into public.games (name, slug, supported, created_by)
  values (clean, as_slug, false, me)
  returning id into new_id;

  return new_id;
end;
$function$;
