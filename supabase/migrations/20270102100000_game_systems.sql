-- 20270102100000_game_systems.sql
--
-- Game Systems: the admin screen where a game's name and art are changed, a
-- game is added, and an old one is deleted.
--
-- Until now a supported game could not be edited or removed from any screen,
-- and nobody, admins included, could add one outside an app's own picker.
-- `games` still has no INSERT or DELETE policy. These functions are the way in,
-- and each asks is_platform_admin() first.
--
-- Additive: new functions only. Idempotent: safe to re-run.

-- ── What may be said about a name, once ──────────────────────────────────────

CREATE OR REPLACE FUNCTION public.clean_game_name(raw text, except_game uuid DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  clean text := nullif(btrim(regexp_replace(coalesce(raw, ''), '\s+', ' ', 'g')), '');
BEGIN
  IF clean IS NULL THEN
    RAISE EXCEPTION 'Give the game a name.' USING ERRCODE = '22023';
  END IF;
  IF length(clean) > 80 THEN
    RAISE EXCEPTION 'Keep the name to 80 characters or fewer.' USING ERRCODE = '22001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.games g
             WHERE lower(g.name) = lower(clean) AND g.id IS DISTINCT FROM except_game) THEN
    RAISE EXCEPTION 'Another game already has that name.' USING ERRCODE = '23505';
  END IF;
  RETURN clean;
END;
$function$;

-- Only the functions below call it, as their owner.
REVOKE ALL ON FUNCTION public.clean_game_name(text, uuid) FROM public, anon, authenticated;

-- ── The list ─────────────────────────────────────────────────────────────────
--
-- Every game and what points at it. The counts cross users, so RLS would hide
-- them from a plain read. `has_cards` is BattleCards content, which is written
-- for one game and blocks deleting it.

CREATE OR REPLACE FUNCTION public.admin_list_games()
RETURNS TABLE (
  id                 uuid,
  name               text,
  slug               text,
  icon               text,
  image              text,
  supported          boolean,
  enabled_battleplan boolean,
  packs              integer,
  battles            integer,
  bookings           integer,
  models             integer,
  boxes              integer,
  box_contents       integer,
  factions           integer,
  has_cards          boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT g.id, g.name, g.slug, g.icon, g.image, g.supported, g.enabled_battleplan,
         (SELECT count(*)::integer FROM public.battlepacks   x WHERE x.game_id = g.id),
         (SELECT count(*)::integer FROM public.battles       x WHERE x.game_id = g.id),
         (SELECT count(*)::integer FROM public.bookings      x WHERE x.game_id = g.id),
         (SELECT count(*)::integer FROM public.models        x WHERE x.game_id = g.id),
         (SELECT count(*)::integer FROM public.boxes         x WHERE x.game_id = g.id),
         (SELECT count(*)::integer FROM public.box_contents  x WHERE x.game_id = g.id),
         (SELECT count(*)::integer FROM public.game_factions x WHERE x.game_id = g.id),
         EXISTS (SELECT 1 FROM public.cards             x WHERE x.game_id = g.id)
      OR EXISTS (SELECT 1 FROM public.decks             x WHERE x.game_id = g.id)
      OR EXISTS (SELECT 1 FROM public.packs             x WHERE x.game_id = g.id)
      OR EXISTS (SELECT 1 FROM public.addons            x WHERE x.game_id = g.id)
      OR EXISTS (SELECT 1 FROM public.addon_types       x WHERE x.game_id = g.id)
      OR EXISTS (SELECT 1 FROM public.rules             x WHERE x.game_id = g.id)
      OR EXISTS (SELECT 1 FROM public.keywords          x WHERE x.game_id = g.id)
      OR EXISTS (SELECT 1 FROM public.token_definitions x WHERE x.game_id = g.id)
      OR EXISTS (SELECT 1 FROM public.game_constraints  x WHERE x.game_id = g.id)
  FROM public.games g
  WHERE public.is_platform_admin()
  ORDER BY lower(g.name);
$function$;

REVOKE ALL ON FUNCTION public.admin_list_games() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_games() TO authenticated;

-- ── Adding ───────────────────────────────────────────────────────────────────
--
-- Lands unsupported, like every new game. The screen uploads the art against
-- the new id and then calls promote_game, so the rule about what a supported
-- game needs stays in one place. Unlike battlepack_add_game, a name already in
-- use is refused rather than answered with the existing game: the admin asked
-- for a new one and should be told there isn't one.

CREATE OR REPLACE FUNCTION public.admin_add_game(game_name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  clean    text;
  as_slug  text;
  taken_by text;
  new_id   uuid;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Only platform admins can add a game here.' USING ERRCODE = '42501';
  END IF;

  clean   := public.clean_game_name(game_name);
  as_slug := btrim(regexp_replace(lower(clean), '[^a-z0-9]+', '-', 'g'), '-');
  IF as_slug = '' THEN
    RAISE EXCEPTION 'That name needs at least one letter or number.' USING ERRCODE = '22023';
  END IF;

  SELECT g.name INTO taken_by FROM public.games g WHERE g.slug = as_slug;
  IF taken_by IS NOT NULL THEN
    RAISE EXCEPTION 'That is too close to %, which is already here.', taken_by USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.games (name, slug, supported, created_by)
  VALUES (clean, as_slug, false, auth.uid())
  RETURNING id INTO new_id;
  RETURN new_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_add_game(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_add_game(text) TO authenticated;

-- ── Changing ─────────────────────────────────────────────────────────────────
--
-- Name and both pieces of art in one write, so a save is never half done. Null
-- art means "use what is bundled with the apps", which only the screen can
-- know about. The slug is not an argument: it never changes.

CREATE OR REPLACE FUNCTION public.admin_update_game(game uuid, new_name text, new_icon text, new_image text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  clean text;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Only platform admins can change a game.' USING ERRCODE = '42501';
  END IF;

  clean := public.clean_game_name(new_name, game);
  UPDATE public.games SET name = clean, icon = new_icon, image = new_image WHERE id = game;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That game is no longer here.' USING ERRCODE = 'P0002';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_update_game(uuid, text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_game(uuid, text, text, text) TO authenticated;

-- ── Deleting ─────────────────────────────────────────────────────────────────
--
-- Left to the foreign keys, deleting a game would be refused by a battle and
-- would silently blank the game on everybody's bookings, models and boxes. So
-- a game in use is only deleted together with a decision about where those go:
-- `move_to` takes them all. With nothing using it, no decision is needed.
--
-- Unlike merge_game this accepts a SUPPORTED game, because here the admin chose
-- it by name rather than being offered it as a duplicate. The BattleCards
-- refusal is the same one, for the same reason.
--
-- The game's own factions, theme links and testers go with it, so a player in
-- a moved event loses the faction they picked. The screen says so.
--
-- 'other' is what "no particular game" is stored as, and several screens look
-- for it by slug.

CREATE OR REPLACE FUNCTION public.admin_delete_game(game uuid, move_to uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  target public.games%ROWTYPE;
  t      text;
  hit    boolean;
  n      integer;
  moved  jsonb := '{}'::jsonb;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Only platform admins can delete a game.' USING ERRCODE = '42501';
  END IF;

  -- The lock also holds off anything new being pointed at this game meanwhile.
  SELECT * INTO target FROM public.games WHERE id = game FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That game is no longer here.' USING ERRCODE = 'P0002';
  END IF;
  IF target.slug = 'other' THEN
    RAISE EXCEPTION 'The apps rely on this one, so it can’t be deleted.' USING ERRCODE = '23514';
  END IF;

  IF move_to IS NOT NULL THEN
    IF move_to = game THEN
      RAISE EXCEPTION 'Choose a different game to move things to.' USING ERRCODE = '22023';
    END IF;
    PERFORM 1 FROM public.games WHERE id = move_to AND supported FOR KEY SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose a supported game to move things to.' USING ERRCODE = '23514';
    END IF;
  END IF;

  FOREACH t IN ARRAY ARRAY['cards', 'decks', 'packs', 'addons', 'addon_types', 'rules',
                           'keywords', 'token_definitions', 'game_constraints'] LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I WHERE game_id = $1)', t) INTO hit USING game;
    IF hit THEN
      RAISE EXCEPTION 'This game has BattleCards content, so it can’t be deleted.' USING ERRCODE = '23514';
    END IF;
  END LOOP;

  FOREACH t IN ARRAY ARRAY['battlepacks', 'battles', 'bookings', 'models', 'boxes', 'box_contents'] LOOP
    IF move_to IS NULL THEN
      EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I WHERE game_id = $1)', t) INTO hit USING game;
      IF hit THEN
        RAISE EXCEPTION 'This game is still in use. Choose a game to move everything to.' USING ERRCODE = '23514';
      END IF;
    ELSE
      EXECUTE format('UPDATE public.%I SET game_id = $1 WHERE game_id = $2', t) USING move_to, game;
      GET DIAGNOSTICS n = ROW_COUNT;
      moved := moved || jsonb_build_object(t, n);
    END IF;
  END LOOP;

  DELETE FROM public.games WHERE id = game;
  RETURN moved;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_delete_game(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_game(uuid, uuid) TO authenticated;
