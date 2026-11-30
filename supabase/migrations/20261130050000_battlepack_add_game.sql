-- 20261130050000_battlepack_add_game.sql
--
-- An organiser can add a game that is not in the catalogue.
--
-- 20261130000000 let a pack name no game at all, for events that are genuinely
-- system-agnostic. It also warned that without a way to ADD one, "Any game
-- system" quietly becomes the workaround for a missing catalogue entry — an
-- organiser saying "my event has no system" when they mean "mine is not on
-- your list". WARSURGE, the system the campaign that prompted all this
-- suggests, is one of those: not among the 116.
--
-- ── Nobody could add a game, including admins ────────────────────────────────
--
-- Worth stating because it is surprising: `games` has RLS enabled with SELECT
-- and UPDATE policies and NO INSERT policy at all. There is no RPC and no admin
-- screen. The 62 of 116 rows carrying `created_by` are a fossil of the old
-- BattlePlan, where users could add games; they arrived through the import.
--
-- So this is a new capability, not a permission being widened, and it is
-- deliberately narrow: one function, one app's gate, one shape of row.
--
-- ── A new game is UNSUPPORTED, which is what that flag already means ─────────
--
-- `supported` marks a game the platform actually knows something about. A name
-- typed by an organiser is not that, so it arrives false and `created_by` says
-- who typed it. Both columns already exist and already mean this; nothing new
-- is invented to carry it.
--
-- That matters because the last time games could be added freely it got messy:
-- 41 of the 62 imported user-created games are unsupported, and the catalogue
-- carries near-duplicates as a result. The duplicate check below is the lesson
-- from that, and the admin screen that promotes a real one to supported is the
-- other half — not in this migration.
--
-- ── Why a function rather than an INSERT policy ──────────────────────────────
--
-- A policy would let a caller write any column: `supported = true`, a
-- BattleCards status, a stat schema. The function writes exactly two values it
-- is given and lets every other column take its default, so there is no shape
-- of row a caller can ask for that this does not produce.
--
-- Idempotent: safe to re-run.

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

  -- The same gate the app switcher uses. Not "do you administer a venue":
  -- an organiser-run pack has no venue, and its creator still needs this.
  if not exists (select 1 from public.my_platform_apps() a where a.slug = 'battlepack') then
    raise exception 'You do not have BattlePack.' using errcode = '42501';
  end if;

  if clean is null then
    raise exception 'Give the game a name.' using errcode = '22023';
  end if;
  if length(clean) > 80 then
    raise exception 'That name is too long.' using errcode = '22001';
  end if;

  -- Lowercase, non-alphanumerics to hyphens, collapsed and trimmed. The same
  -- shape the catalogue's existing slugs have.
  as_slug := btrim(regexp_replace(lower(clean), '[^a-z0-9]+', '-', 'g'), '-');
  if as_slug = '' then
    raise exception 'That name needs at least one letter or number.' using errcode = '22023';
  end if;

  -- ── The duplicate check ───────────────────────────────────────────────────
  --
  -- On the SLUG, not the name, so "Warhammer 40,000" and "warhammer 40000"
  -- collide — which is the failure mode the imported catalogue already shows.
  -- An exact existing game is RETURNED rather than refused: the organiser
  -- wanted that game, and they have now found it.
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

COMMENT ON FUNCTION public.battlepack_add_game(text) IS
  'Add a game an organiser names, for a BattlePack event whose system is not in the catalogue. Lands unsupported with created_by set, which is what those columns already mean; an existing game with the same slug is returned rather than duplicated. The only way to insert into `games` from a client — the table has no INSERT policy.';

REVOKE ALL ON FUNCTION public.battlepack_add_game(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_add_game(text) TO authenticated;

-- ------------------------------------------------------------
-- WHAT IS DELIBERATELY NOT HERE
--
-- An INSERT policy on `games`. See above: a policy cannot constrain WHICH
-- columns a caller sets, and the whole point is that an organiser-added game
-- arrives unsupported and unflagged for BattleCards.
--
-- Anything that promotes a game to `supported`. That is an admin judgement —
-- is this a real system, is it already here under another name — and it has a
-- natural home in BattleCards' ManageGames screen, which already edits games
-- and has an admin-only UPDATE policy behind it.
--
-- Any cleanup of the 41 unsupported imports. They are someone else's data and
-- deleting a game would orphan whatever references it.
-- ------------------------------------------------------------
