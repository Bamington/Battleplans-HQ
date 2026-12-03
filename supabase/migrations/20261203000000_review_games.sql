-- 20261203000000_review_games.sql
--
-- A game an organiser added can be REVIEWED and made supported — or merged
-- into the game it already was.
--
-- 20261130050000 let an organiser add a game the catalogue did not have. It
-- lands `supported = false`, and it said plainly that promoting one was an
-- admin judgement with no home. This is the home, and it is built so that the
-- judgement cannot be made carelessly.
--
-- ── What "supported" has always meant, read off the 75 that are ─────────────
--
-- Every supported game has a square icon and a wide banner, a name somebody
-- chose rather than typed, and a decision about whether it is bookable at a
-- venue's tables (`enabled_battleplan`). None of that is written down anywhere;
-- it is just true of all 75. This migration makes it a RULE: a game cannot
-- become supported without the artwork, and the function that promotes one
-- takes the name and the tables decision as arguments, so neither can be
-- skipped.
--
-- The 41 unsupported games already in the catalogue are NOT near-duplicates,
-- whatever 20261130050000 said. They are board games — Dixit, Wyrmspan, Clank!
-- — imported from the old BattlePlan, where people logged whatever they
-- played. They are somebody's data and they stay; the review list simply
-- shows them, newest first, so an organiser's addition is at the top.
--
-- ── Artwork lives in storage from here on ────────────────────────────────────
--
-- Every supported game's art is bundled into the build, keyed by slug, and
-- `games.icon` / `games.image` are null on all 116 rows. A prerequisite that
-- can only be met by a code change is not a prerequisite an admin can meet in
-- a review screen, so a reviewed game's art is uploaded to `game-art` and its
-- PUBLIC URL written to those two columns. The columns hold URLs, not object
-- keys, because three readers already treat them as URLs — the public pack
-- page, the social preview function, and the catalogue view — and a key would
-- break all three quietly. Bundled art still wins when both exist.
--
-- ── A duplicate is merged, not promoted ──────────────────────────────────────
--
-- "warhammer 40000" typed into the create flow is not a new game; it is
-- Warhammer 40,000 misspelt. The review screen shows likely matches, and if
-- the admin says it is the same game, `merge_game` repoints everything that
-- names the duplicate and deletes it. It refuses to merge away anything with
-- BattleCards content behind it — cards, decks, rules — because those are
-- authored against a specific game and cannot be re-pointed by fiat. An
-- organiser-added game never has any, so the refusal only ever protects.
--
-- Idempotent: safe to re-run.

-- ── Storage ──────────────────────────────────────────────────────────────────

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'game-art', 'game-art', true,
  5242880, -- 5 MB
  ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Anyone can read game art" ON storage.objects;
CREATE POLICY "Anyone can read game art"
  ON storage.objects FOR SELECT
  TO authenticated, anon
  USING (bucket_id = 'game-art');

-- Platform admins only. The path is `<game id>/<icon|banner>-<stamp>.jpg`, and
-- nothing about the policy depends on that — an admin may tidy anything here.
DROP POLICY IF EXISTS "Platform admins manage game art" ON storage.objects;
CREATE POLICY "Platform admins manage game art"
  ON storage.objects FOR ALL
  TO authenticated
  USING      (bucket_id = 'game-art' AND public.is_platform_admin())
  WITH CHECK (bucket_id = 'game-art' AND public.is_platform_admin());

-- ── The rule: supported needs art ────────────────────────────────────────────
--
-- Enforced at the row, not only in the function below, because the games
-- UPDATE policy lets an admin flip `supported` from any client. The 75 that
-- are already supported are untouched: the check only fires on the transition.

CREATE OR REPLACE FUNCTION public.games_supported_needs_art()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.supported AND NOT OLD.supported
     AND (NEW.icon IS NULL OR NEW.image IS NULL) THEN
    RAISE EXCEPTION 'A supported game needs an icon and a banner first.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS games_supported_needs_art ON public.games;
CREATE TRIGGER games_supported_needs_art
  BEFORE UPDATE OF supported ON public.games
  FOR EACH ROW EXECUTE FUNCTION public.games_supported_needs_art();

-- ── The review list ──────────────────────────────────────────────────────────
--
-- Every unsupported game, who added it, and what already points at it — the
-- counts are what make "merge" an informed choice rather than a guess. Answers
-- nothing to anyone but a platform admin. LANGUAGE sql rather than plpgsql so
-- the output names do not shadow the table's columns.

CREATE OR REPLACE FUNCTION public.games_awaiting_review()
RETURNS TABLE (
  id                 uuid,
  name               text,
  slug               text,
  icon               text,
  image              text,
  enabled_battleplan boolean,
  created_at         timestamptz,
  added_by           uuid,
  added_by_handle    text,
  packs              integer,
  battles            integer,
  bookings           integer,
  models             integer,
  boxes              integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT g.id, g.name, g.slug, g.icon, g.image, g.enabled_battleplan, g.created_at,
         g.created_by, up.handle,
         (SELECT count(*)::integer FROM public.battlepacks p WHERE p.game_id = g.id),
         (SELECT count(*)::integer FROM public.battles     b WHERE b.game_id = g.id),
         (SELECT count(*)::integer FROM public.bookings    b WHERE b.game_id = g.id),
         (SELECT count(*)::integer FROM public.models      m WHERE m.game_id = g.id),
         (SELECT count(*)::integer FROM public.boxes       b WHERE b.game_id = g.id)
  FROM public.games g
  LEFT JOIN public.user_profiles up ON up.id = g.created_by
  WHERE NOT g.supported
    AND public.is_platform_admin()
  ORDER BY g.created_at DESC;
$function$;

REVOKE ALL ON FUNCTION public.games_awaiting_review() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.games_awaiting_review() TO authenticated;

-- ── Promoting ────────────────────────────────────────────────────────────────
--
-- Takes the name and the tables decision as ARGUMENTS. A function that only
-- flipped the flag would let the review screen forget to ask; this one cannot
-- be called without both answers in hand.

CREATE OR REPLACE FUNCTION public.promote_game(game uuid, new_name text, playable_at_tables boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  clean  text := nullif(btrim(regexp_replace(coalesce(new_name, ''), '\s+', ' ', 'g')), '');
  target public.games%ROWTYPE;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO target FROM public.games WHERE id = game FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No such game.' USING ERRCODE = 'P0002';
  END IF;

  IF clean IS NULL THEN
    RAISE EXCEPTION 'Give the game a name.' USING ERRCODE = '22023';
  END IF;
  IF length(clean) > 80 THEN
    RAISE EXCEPTION 'That name is too long.' USING ERRCODE = '22001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.games WHERE lower(name) = lower(clean) AND id <> game) THEN
    RAISE EXCEPTION 'Another game already has that name — merge into it instead.' USING ERRCODE = '23505';
  END IF;

  -- The trigger would catch this too; saying it here gives the screen a
  -- message instead of a constraint name.
  IF target.icon IS NULL OR target.image IS NULL THEN
    RAISE EXCEPTION 'A supported game needs an icon and a banner first.' USING ERRCODE = '23514';
  END IF;

  UPDATE public.games
  SET name               = clean,
      enabled_battleplan = playable_at_tables,
      supported          = true
  WHERE id = game;
END;
$function$;

REVOKE ALL ON FUNCTION public.promote_game(uuid, text, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.promote_game(uuid, text, boolean) TO authenticated;

-- ── Merging a duplicate away ─────────────────────────────────────────────────
--
-- Only an UNSUPPORTED game can be merged away, into a supported one: the
-- operation exists to clean up what organisers type, never to fold two real
-- games together by accident. Returns how many rows moved per table, so the
-- screen can say what it did.
--
-- Deliberately does not touch storage. The screen deletes the duplicate's two
-- art objects itself, by the exact paths it knows — never by prefix.

CREATE OR REPLACE FUNCTION public.merge_game(duplicate uuid, keep uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  dup     public.games%ROWTYPE;
  tgt     public.games%ROWTYPE;
  t       text;
  hit     boolean;
  n       integer;
  moved   jsonb := '{}'::jsonb;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF duplicate = keep THEN
    RAISE EXCEPTION 'A game cannot be merged into itself.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO dup FROM public.games WHERE id = duplicate FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No such game to merge.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO tgt FROM public.games WHERE id = keep;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No such game to merge into.' USING ERRCODE = 'P0002';
  END IF;

  IF dup.supported THEN
    RAISE EXCEPTION 'Only an unsupported game can be merged away.' USING ERRCODE = '23514';
  END IF;
  IF NOT tgt.supported THEN
    RAISE EXCEPTION 'Merge into a supported game — review that one first.' USING ERRCODE = '23514';
  END IF;

  -- BattleCards content is authored against a specific game. Refuse rather
  -- than re-point it.
  FOREACH t IN ARRAY ARRAY['cards', 'decks', 'packs', 'addons', 'addon_types', 'rules',
                           'keywords', 'token_definitions', 'game_constraints', 'game_testers'] LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I WHERE game_id = $1)', t)
      INTO hit USING duplicate;
    IF hit THEN
      RAISE EXCEPTION 'This game has BattleCards content (%) and cannot be merged away.', t
        USING ERRCODE = '23514';
    END IF;
  END LOOP;

  -- What people have logged, booked, built or organised simply follows.
  FOREACH t IN ARRAY ARRAY['battlepacks', 'battles', 'bookings', 'models', 'boxes', 'box_contents'] LOOP
    BEGIN
      EXECUTE format('UPDATE public.%I SET game_id = $1 WHERE game_id = $2', t)
        USING keep, duplicate;
      GET DIAGNOSTICS n = ROW_COUNT;
      moved := moved || jsonb_build_object(t, n);
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'Merging would leave duplicate rows in % — fix those first.', t
        USING ERRCODE = '23505';
    END;
  END LOOP;

  DELETE FROM public.games WHERE id = duplicate;
  RETURN moved;
END;
$function$;

REVOKE ALL ON FUNCTION public.merge_game(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.merge_game(uuid, uuid) TO authenticated;

-- ------------------------------------------------------------
-- WHAT IS DELIBERATELY NOT HERE
--
-- A change to the slug. The slug is what keys the bundled artwork and what
-- `battlepack_add_game` de-duplicates on; a reviewed game keeps the slug it
-- arrived with even when its name is corrected, exactly as 'ryg' is "Repent
-- Ye Foolish Gods".
--
-- Merging two SUPPORTED games. That is a different, rarer operation with
-- BattleCards content in the way, and it has not been asked for.
--
-- Any notion of "rejected". A game that is not a game — a typo nobody wants —
-- is merged if it matches something and otherwise left unsupported, where it
-- is visible only to the person who added it and in their own events.
-- ------------------------------------------------------------
