-- 20261207110000_platform_app_testers.sql
--
-- Beta testers PER APP.
--
-- Until now "beta tester" was one profile role, and what it unlocked was one
-- set of apps for everybody holding it (platform_app_roles). That cannot say
-- "these three people are trying BattleCards, those two BattlePack": every
-- tester got every beta app, or nobody did.
--
-- This adds a second, per-person axis: platform_app_testers names a USER and
-- an APP. my_platform_apps() treats a row as one more way in, beside the
-- profile role's grants and the venue grants. Nothing already granted goes
-- away — the beta_tester role still means what platform_app_roles says it
-- means, and a tester row is additive to it. A plain 'user' with a tester row
-- for BattlePack opens BattlePack and nothing else new.
--
-- Written only by admins, from Manage Users, through admin_set_user_test_apps.
--
-- Purely additive: one table, one new function, two re-stated functions whose
-- existing callers see the same shape plus one column. Safe to apply ahead of
-- the deploy. Idempotent.

-- ── The table ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.platform_app_testers (
    app_slug text NOT NULL REFERENCES public.platform_apps (slug) ON DELETE CASCADE,
    user_id  uuid NOT NULL REFERENCES auth.users (id)            ON DELETE CASCADE,
    added_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
    added_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (app_slug, user_id)
);

COMMENT ON TABLE public.platform_app_testers IS
    'One person let into one app ahead of its launch. ADDITIVE to platform_app_roles: a row opens that app for that user whatever their profile role grants. Written only by admin_set_user_test_apps from Manage Users.';

-- my_platform_apps asks "which apps may THIS user open", so the lookup is by
-- user; the primary key leads with the app.
CREATE INDEX IF NOT EXISTS platform_app_testers_user_idx
    ON public.platform_app_testers (user_id);

ALTER TABLE public.platform_app_testers ENABLE ROW LEVEL SECURITY;

-- Admins read and manage the list. Nobody else needs to see it: the person
-- themselves learns what they can open from my_platform_apps(), which is
-- SECURITY DEFINER and reads past this policy.
DROP POLICY IF EXISTS "Admins manage app testers" ON public.platform_app_testers;
CREATE POLICY "Admins manage app testers"
    ON public.platform_app_testers
    TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE user_profiles.id = auth.uid() AND user_profiles.role = 'admin'
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE user_profiles.id = auth.uid() AND user_profiles.role = 'admin'
    ));

REVOKE ALL ON public.platform_app_testers FROM anon;

-- ── Setting a user's apps ────────────────────────────────────────────────────
--
-- Replaces the whole set in one call, which is how the Manage Users modal
-- thinks about it (a multi-select, saved). A slug that is not an app is
-- refused by the foreign key, with a sentence here first.
CREATE OR REPLACE FUNCTION public.admin_set_user_test_apps(target_user_id uuid, app_slugs text[])
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    unknown_slug text;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE id = auth.uid() AND role = 'admin'
    ) THEN
        RAISE EXCEPTION 'Only an admin can change who is testing an app.' USING ERRCODE = '42501';
    END IF;

    SELECT s INTO unknown_slug
    FROM unnest(coalesce(app_slugs, '{}'::text[])) AS s
    WHERE NOT EXISTS (SELECT 1 FROM public.platform_apps a WHERE a.slug = s)
    LIMIT 1;
    IF unknown_slug IS NOT NULL THEN
        RAISE EXCEPTION 'There is no app called "%".', unknown_slug;
    END IF;

    DELETE FROM public.platform_app_testers t
    WHERE t.user_id = target_user_id
      AND NOT (t.app_slug = ANY (coalesce(app_slugs, '{}'::text[])));

    INSERT INTO public.platform_app_testers (app_slug, user_id, added_by)
    SELECT DISTINCT s, target_user_id, auth.uid()
    FROM unnest(coalesce(app_slugs, '{}'::text[])) AS s
    ON CONFLICT DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_user_test_apps(uuid, text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_test_apps(uuid, text[]) TO authenticated;

-- ── Manage Users reads the list back ─────────────────────────────────────────
--
-- As 20260724000000, plus test_apps: the slugs this user has been let into.
-- Dropped and re-created because the return type changes.
DROP FUNCTION IF EXISTS public.admin_list_users();

CREATE FUNCTION public.admin_list_users()
RETURNS TABLE (
  id         uuid,
  email      text,
  role       text,
  handle     text,
  username   text,
  created_at timestamptz,
  test_apps  text[]
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    u.id,
    u.email,
    p.role,
    p.handle,
    p.username,
    p.created_at,
    coalesce(
      (SELECT array_agg(t.app_slug ORDER BY t.app_slug)
       FROM public.platform_app_testers t
       WHERE t.user_id = u.id),
      '{}'::text[]
    ) AS test_apps
  FROM auth.users u
  JOIN public.user_profiles p ON p.id = u.id
  WHERE EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND role = 'admin'
  )
  ORDER BY p.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.admin_list_users() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated;

-- ── The gate ─────────────────────────────────────────────────────────────────
--
-- As 20260814090000, plus the tester branch. Still THE ONLY VERSION: one
-- function, one arg. The tester row is checked against the REAL caller, not
-- the impersonated role — like the venue branches, it is about who you are,
-- not what you are acting as; and an admin viewing as a 'user' has no tester
-- rows of their own, so the lens still shows the plain experience.
CREATE OR REPLACE FUNCTION public.my_platform_apps(as_role text DEFAULT NULL)
RETURNS TABLE (
    slug          text,
    name          text,
    description   text,
    url           text,
    display_order integer,
    is_launched   boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    WITH me AS (
        SELECT COALESCE(
            (SELECT up.role FROM public.user_profiles up WHERE up.id = auth.uid()),
            'user'
        ) AS real_role
        WHERE auth.uid() IS NOT NULL
    ),
    effective AS (
        SELECT CASE
            WHEN me.real_role = 'admin' AND as_role IN ('user', 'beta_tester', 'admin')
                THEN as_role
            ELSE me.real_role
        END AS role
        FROM me
    )
    SELECT a.slug, a.name, a.description, a.url, a.display_order, a.is_launched
    FROM public.platform_apps a, effective e
    WHERE
        -- Admins see everything, including unlaunched apps.
        e.role = 'admin'
        -- A grant to the profile role they are acting as.
        OR EXISTS (
            SELECT 1 FROM public.platform_app_roles r
            WHERE r.app_slug = a.slug AND r.role = e.role
        )
        -- Let in by name, to test this app.
        OR EXISTS (
            SELECT 1 FROM public.platform_app_testers t
            WHERE t.app_slug = a.slug AND t.user_id = auth.uid()
        )
        -- The store_admin PSEUDO-ROLE, venue by venue. Resolved against
        -- locations and location_staff rather than the profile, which is why
        -- impersonation does not reach it: viewing as a 'user' does not stop
        -- you administering your shop.
        OR EXISTS (
            SELECT 1 FROM public.platform_app_roles r
            WHERE r.app_slug = a.slug
              AND r.role = 'store_admin'
              AND (
                  EXISTS (
                      SELECT 1
                      FROM public.locations l
                      JOIN public.location_apps la
                        ON la.location_id = l.id
                       AND la.app_slug    = a.slug
                      WHERE l.admins @> ARRAY[auth.uid()]
                  )
                  OR EXISTS (
                      SELECT 1
                      FROM public.location_staff s
                      JOIN public.location_apps la
                        ON la.location_id = s.location_id
                       AND la.app_slug    = a.slug
                      WHERE s.user_id = auth.uid()
                        AND s.role    = 'organiser'
                  )
              )
        )
    ORDER BY a.display_order, a.name;
$$;

COMMENT ON FUNCTION public.my_platform_apps(text) IS
  'The apps the caller may open. THE ONLY VERSION. Platform admins get everything; a profile role gets what platform_app_roles grants it; a named tester (platform_app_testers) gets that app; a venue admin or a nominated organiser gets an app where location_apps has switched it on for their venue.';
