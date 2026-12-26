-- 20261227100000_battlepack_open_to_all.sql
--
-- BattlePack opens to everyone. CREATING an event does not.
--
-- A player who signs in sees the events they are going to, waiting for, or
-- have saved (my_battlepacks). Chris, 2026-12-27: anybody may sign in, and only
-- the people who run events may create them.
--
-- ── Why this is not just the grant ───────────────────────────────────────────
--
-- Until now "can open BattlePack" and "can create an event" were one question,
-- and the database asked the first to answer the second: the INSERT policy let
-- anybody with the app create an organiser-run event, and battlepack_add_game
-- let anybody with the app add a game. Granting the app to 'user' alone would
-- have handed both to every account on the platform. So the old question gets a
-- name of its own, can_create_battlepacks(), both places ask that, and only
-- then is the app opened.
--
-- can_create_battlepacks() is exactly who could open BattlePack yesterday:
-- platform admins, people named for it in Manage Users, and the admins and
-- organisers of a venue or club it is switched on for. Nobody gains or loses
-- the ability to create.
--
-- ── Applying it ──────────────────────────────────────────────────────────────
--
-- AFTER the apps are deployed. It is safe before (a build that predates it
-- shows players a New Battlepack button that is refused), but it opens the app
-- the moment it lands, and the new build is the one that hides the button.
--
-- To close BattlePack again, delete the two platform_app_roles rows at the end.
--
-- Idempotent: safe to re-run.

-- ── Who may create ───────────────────────────────────────────────────────────
--
-- `as_role` is the admin "view as" lens, honoured the way my_platform_apps()
-- honours it: only for a real admin, and never reaching the by-name or venue
-- branches, which are about who you are. The policy below never passes it.
--
-- Deliberately does NOT read platform_app_roles for profile roles: those rows
-- now say who may OPEN the app, which is everybody.
CREATE OR REPLACE FUNCTION public.can_create_battlepacks(as_role text DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT auth.uid() IS NOT NULL AND (
        (
            EXISTS (
                SELECT 1 FROM public.user_profiles up
                WHERE up.id = auth.uid() AND up.role = 'admin'
            )
            AND COALESCE(as_role, 'admin') NOT IN ('user', 'beta_tester')
        )
        OR EXISTS (
            SELECT 1 FROM public.platform_app_testers t
            WHERE t.app_slug = 'battlepack' AND t.user_id = auth.uid()
        )
        OR EXISTS (
            SELECT 1
            FROM public.locations l
            JOIN public.location_apps la
              ON la.location_id = l.id AND la.app_slug = 'battlepack'
            WHERE l.admins @> ARRAY[auth.uid()]
        )
        OR EXISTS (
            SELECT 1
            FROM public.location_staff s
            JOIN public.location_apps la
              ON la.location_id = s.location_id AND la.app_slug = 'battlepack'
            WHERE s.user_id = auth.uid() AND s.role = 'organiser'
        )
    );
$$;

COMMENT ON FUNCTION public.can_create_battlepacks(text) IS
  'May the caller create a BattlePack event? Platform admins, people named for BattlePack in platform_app_testers, and admins or organisers of a location with BattlePack in location_apps. NOT the same as being able to open the app, which is everybody.';

REVOKE ALL ON FUNCTION public.can_create_battlepacks(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_create_battlepacks(text) TO authenticated;

-- ── Creating an event ────────────────────────────────────────────────────────
--
-- 20261130030000's policy with the question moved to the front. It covers every
-- shape, not only the organiser-run one: an admin of a shop BattlePack is NOT
-- switched on for always passed the venue branch, and only the closed app kept
-- them out.
DROP POLICY IF EXISTS "Store admins, organisers, host clubs and organisers create packs" ON public.battlepacks;
DROP POLICY IF EXISTS "People who may create events create packs" ON public.battlepacks;

CREATE POLICY "People who may create events create packs"
    ON public.battlepacks
    FOR INSERT
    TO authenticated
    WITH CHECK (
        owner_id = auth.uid()
        AND public.can_create_battlepacks()
        AND (
            exists (
                select 1 from public.user_profiles up
                where up.id = auth.uid() and up.role = 'admin'
            )
            or exists (
                select 1 from public.locations l
                where l.id = battlepacks.location_id
                  and l.admins @> array[auth.uid()]
            )
            or public.is_location_organiser(location_id)
            or (
                host_location_id is not null
                and (
                    public.administers_location(host_location_id)
                    or public.is_location_organiser(host_location_id)
                )
            )
            -- Organiser-run: no venue and no club to answer for it.
            or (location_id is null and host_location_id is null)
        )
    );

-- ── Adding a game ────────────────────────────────────────────────────────────
--
-- 20261130050000 unchanged but for the gate.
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

  if not public.can_create_battlepacks() then
    raise exception 'Only people who run events can add a game.' using errcode = '42501';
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

REVOKE ALL ON FUNCTION public.battlepack_add_game(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_add_game(text) TO authenticated;

-- ── Open the app ─────────────────────────────────────────────────────────────
--
-- Last, so nothing above is ever missing while it is open. Both roles: a grant
-- matches one profile role exactly, so 'user' alone would leave beta testers out.
INSERT INTO public.platform_app_roles (app_slug, role)
VALUES ('battlepack', 'user'), ('battlepack', 'beta_tester')
ON CONFLICT DO NOTHING;
