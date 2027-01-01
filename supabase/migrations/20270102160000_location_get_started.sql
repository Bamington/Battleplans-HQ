-- 20270102160000_location_get_started.sql
--
-- Get Started: BattlePack's checklist for a store or club running events on it
-- for the first time.
--
-- Nearly every step is READ OFF what the location has done: a step ticks
-- itself, for every admin of the location, and can never disagree with the
-- truth. Two things leave no trace anywhere else, and those are what the
-- table holds:
--
--   shared  - somebody copied an event's link to send it out
--   hidden  - an admin put the checklist away before finishing it
--
-- No policies on the table: the two functions are the only way in or out.
--
-- Additive. The client treats a missing function as "no checklist", so this
-- may go in before or after the deploy. Idempotent: safe to re-run.

CREATE TABLE IF NOT EXISTS public.location_get_started (
    location_id uuid        NOT NULL REFERENCES public.locations (id) ON DELETE CASCADE,
    mark        text        NOT NULL CHECK (mark IN ('shared', 'hidden')),
    marked_by   uuid        REFERENCES auth.users (id) ON DELETE SET NULL,
    marked_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (location_id, mark)
);

COMMENT ON TABLE public.location_get_started IS
  'The parts of the BattlePack Get Started checklist that cannot be read off other data. Through get_started_progress and mark_get_started only.';

ALTER TABLE public.location_get_started ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.location_get_started FROM anon, authenticated;

-- ── Where a location is up to ────────────────────────────────────────────────
--
-- Null when there is no checklist to show: the caller does not administer the
-- location, or BattlePack is not switched on for it.
CREATE OR REPLACE FUNCTION public.get_started_progress(p_location uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
    WITH packs AS (
        SELECT p.id, p.status, p.slug, p.starts_on, p.registration_mode
        FROM public.battlepacks p
        WHERE p.location_id = p_location OR p.host_location_id = p_location
    )
    SELECT jsonb_build_object(
        -- A logo and an About are what make it a page rather than a name. A
        -- club's must also be public, or nobody else can open it.
        'page', coalesce(btrim(l.icon), '') <> ''
                AND coalesce(btrim(lp.about), '') <> ''
                AND (l.kind <> 'club' OR coalesce(lp.is_public, false)),
        'created',   EXISTS (SELECT 1 FROM packs),
        -- The slug is set by the first publish and never cleared, so taking an
        -- event down again does not untick this.
        'published', EXISTS (SELECT 1 FROM packs WHERE slug IS NOT NULL),
        -- Or an event has been and gone: nobody who has run one needs telling,
        -- and nothing recorded a copied link before this migration.
        'shared',    EXISTS (SELECT 1 FROM public.location_get_started g
                             WHERE g.location_id = l.id AND g.mark = 'shared')
                     OR EXISTS (SELECT 1 FROM packs
                                WHERE status = 'published' AND starts_on < current_date),
        -- Anybody on a list, or an event whose sign-ups happen somewhere we
        -- cannot count them.
        'signups',   EXISTS (SELECT 1 FROM public.battlepack_participants pt
                             JOIN packs ON packs.id = pt.pack_id)
                     OR EXISTS (SELECT 1 FROM packs
                                WHERE status = 'published' AND registration_mode = 'link'),
        -- The day after, so the event-day guide is still there on the day.
        'ran',       EXISTS (SELECT 1 FROM packs
                             WHERE status = 'published' AND starts_on < current_date),
        'hidden',    EXISTS (SELECT 1 FROM public.location_get_started g
                             WHERE g.location_id = l.id AND g.mark = 'hidden')
    )
    FROM public.locations l
    LEFT JOIN public.location_profiles lp ON lp.location_id = l.id
    WHERE l.id = p_location
      AND l.admins @> ARRAY[auth.uid()]
      AND EXISTS (
          SELECT 1 FROM public.location_apps la
          WHERE la.location_id = l.id AND la.app_slug = 'battlepack'
      );
$$;

COMMENT ON FUNCTION public.get_started_progress(uuid) IS
  'The BattlePack Get Started checklist for one location, for its admins. Null when there is none to show.';

REVOKE ALL ON FUNCTION public.get_started_progress(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_started_progress(uuid) TO authenticated;

-- ── The two marks ────────────────────────────────────────────────────────────
--
-- Answers false, rather than raising, for somebody who is not an admin of the
-- location: copying a link marks the event's venue AND its club, and an
-- organiser is often only one of those.
CREATE OR REPLACE FUNCTION public.mark_get_started(p_location uuid, p_mark text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
    IF p_mark NOT IN ('shared', 'hidden') OR p_mark IS NULL THEN
        RAISE EXCEPTION 'That is not a step that can be marked.' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.locations l
        WHERE l.id = p_location AND l.admins @> ARRAY[auth.uid()]
    ) THEN
        RETURN false;
    END IF;
    INSERT INTO public.location_get_started (location_id, mark, marked_by)
    VALUES (p_location, p_mark, auth.uid())
    ON CONFLICT DO NOTHING;
    RETURN true;
END;
$$;

COMMENT ON FUNCTION public.mark_get_started(uuid, text) IS
  'Record that a location shared an event, or hid its Get Started checklist. Admins of the location only; false for anybody else.';

REVOKE ALL ON FUNCTION public.mark_get_started(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.mark_get_started(uuid, text) TO authenticated;
