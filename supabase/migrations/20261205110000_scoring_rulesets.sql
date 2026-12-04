-- 20261205110000_scoring_rulesets.sql
--
-- SCORING RULESETS ARE OBJECTS, AND A GAME HAS A DEFAULT ONE.
--
-- Until now the three ways of scoring a match — Win 3/Draw 1/Loss 0, the
-- plain win–loss record, Age of Sigmar's major and minor wins — were a
-- constant in the client (`SCHEME_PRESETS` in packs.ts): chips an organiser
-- clicked to fill the scheme in, nothing more. Chris's call, 2026-12-04: make
-- them rows, so a ruleset can be named, described and pointed at from a game.
-- Marvel: Crisis Protocol uses the standard Swiss scheme by default; Age of
-- Sigmar uses major/minor; Warhammer 40,000 ranks on record. The pack editor
-- reads the game's default first, and switching an event to Matches starts
-- from it rather than from whatever happened to be first in a list.
--
-- A ruleset is a fact about how a game is scored, like a faction list is a
-- fact about who plays it — so it is platform-wide, and the default lives on
-- `games`, set from the Game Scoring admin page (packages/ui, every app's
-- Admin Tools). The rows themselves are edited by SQL for now; an editor can
-- come when the three stop being enough. `scoring_scheme` on a pack is still
-- a COPY of the scheme — a ruleset changing later does not re-score an event
-- that already ran under the old numbers.
--
-- Backward-compatible: a new table, a nullable column with no default, one
-- new RPC, one column appended to the `game_catalogue` view. Idempotent.

-- ── The table ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.scoring_rulesets (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Stable, URL-safe, never reused; the client's bundled fallback keys on it.
  slug       text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name       text        NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  -- One line for the picker: which games use it, what the numbers mean.
  summary    text        NOT NULL DEFAULT '',
  -- The same shape as battlepacks.scoring_scheme, checked the same way.
  scheme     jsonb       NOT NULL CHECK (public.battlepack_scheme_valid(scheme)),
  sort_order integer     NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.scoring_rulesets IS
  'Named match-scoring schemes (outcomes, points, bye, game points) an organiser starts from. Platform-wide; a game names one as its default via games.default_ruleset_id. Edited by SQL for now.';

ALTER TABLE public.scoring_rulesets ENABLE ROW LEVEL SECURITY;

-- Anyone signed in reads them; nobody writes from the client yet.
DROP POLICY IF EXISTS scoring_rulesets_select ON public.scoring_rulesets;
CREATE POLICY scoring_rulesets_select ON public.scoring_rulesets
  FOR SELECT TO authenticated USING (true);

REVOKE ALL ON public.scoring_rulesets FROM public, anon, authenticated;
GRANT SELECT ON public.scoring_rulesets TO authenticated;

-- ── The three that were presets ─────────────────────────────────────────────
--
-- Copied from SCHEME_PRESETS as of BattlePack 0.32.0, slugs included, so a
-- pack whose chips were pressed before this migration reads the same thing
-- after it. ON CONFLICT so a re-run changes nothing an admin has since edited.

INSERT INTO public.scoring_rulesets (slug, name, summary, scheme, sort_order) VALUES
  (
    'standard',
    'Win 3 · Draw 1 · Loss 0',
    'Marvel: Crisis Protocol, Kill Team and most Swiss events.',
    '{"outcomes":[{"key":"win","label":"Win","points":3,"opposite":"loss"},{"key":"draw","label":"Draw","points":1,"opposite":"draw"},{"key":"loss","label":"Loss","points":0,"opposite":"win"}],"bye":{"outcome":"win","game_points":null},"game_points":"vp"}'::jsonb,
    10
  ),
  (
    'record',
    'Win 1 · Draw ½ · Loss 0',
    'A plain win–loss record, as 40k events rank; game points break ties.',
    '{"outcomes":[{"key":"win","label":"Win","points":1,"opposite":"loss"},{"key":"draw","label":"Draw","points":0.5,"opposite":"draw"},{"key":"loss","label":"Loss","points":0,"opposite":"win"}],"bye":{"outcome":"win","game_points":null},"game_points":"vp"}'::jsonb,
    20
  ),
  (
    'major-minor',
    'Major & minor wins',
    'Age of Sigmar: Major win 4 (won by 5 or more VP), Minor win 3, Draw 2, Minor loss 1, Major loss 0.',
    '{"outcomes":[{"key":"major-win","label":"Major win","points":4,"opposite":"major-loss","min_margin":5},{"key":"minor-win","label":"Minor win","points":3,"opposite":"minor-loss"},{"key":"draw","label":"Draw","points":2,"opposite":"draw"},{"key":"minor-loss","label":"Minor loss","points":1,"opposite":"minor-win"},{"key":"major-loss","label":"Major loss","points":0,"opposite":"major-win"}],"bye":{"outcome":"major-win","game_points":null},"game_points":"vp"}'::jsonb,
    30
  )
ON CONFLICT (slug) DO NOTHING;

-- ── A game's default ────────────────────────────────────────────────────────

ALTER TABLE public.games
    ADD COLUMN IF NOT EXISTS default_ruleset_id uuid REFERENCES public.scoring_rulesets(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.games.default_ruleset_id IS
  'The scoring ruleset the pack editor offers first for events in this game, and starts from when an event switches to Matches. Null: no opinion. Set from the Game Scoring admin page (set_game_default_ruleset).';

-- Seed the defaults Chris named, only where nothing has been set by hand.
UPDATE public.games g
   SET default_ruleset_id = r.id
  FROM public.scoring_rulesets r
 WHERE g.default_ruleset_id IS NULL
   AND (
        (r.slug = 'standard'    AND g.slug IN ('marvel-crisis-protocol', 'kill-team', 'star-wars-shatterpoint', 'star-wars-x-wing', 'star-wars-legion'))
     OR (r.slug = 'record'      AND g.slug = 'warhammer-40-000')
     OR (r.slug = 'major-minor' AND g.slug = 'age-of-sigmar')
   );

-- `games` has no client UPDATE path and should not grow one for a single
-- column, so the admin page writes through this. Null clears the default.
CREATE OR REPLACE FUNCTION public.set_game_default_ruleset(game uuid, ruleset uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF ruleset IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.scoring_rulesets WHERE id = ruleset) THEN
    RAISE EXCEPTION 'No such ruleset.' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.games SET default_ruleset_id = ruleset WHERE id = game;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No such game.' USING ERRCODE = 'P0002';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_game_default_ruleset(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_game_default_ruleset(uuid, uuid) TO authenticated;

-- ── The catalogue view carries the default ──────────────────────────────────
--
-- OR REPLACE rather than drop-and-create: the column is appended, which is
-- the one change Postgres allows in place, and the grants and the postgres
-- ownership from 20260725010000 are untouched.

CREATE OR REPLACE VIEW public.game_catalogue
WITH (security_invoker = false) AS
  SELECT
    id,
    name,
    slug,
    icon,
    image,
    supported,
    enabled_battleplan,
    created_by,
    default_ruleset_id
  FROM public.games;
