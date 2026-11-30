-- 20261130030000_battlepack_organiser_run.sql
--
-- An event can be run by a person, with no venue and no club behind it.
--
-- 20261130020000 made the venue optional but required a club in its place,
-- because edit rights come from an organisation and a pack naming neither
-- would be editable by nobody. That migration said the missing piece was a
-- decision: whether a creator owns their own pack.
--
-- Chris's answer: for an organiser-run event, the creator IS the admin. Which
-- is not quite the same as owning it, and the difference is the whole design
-- below.
--
-- ── The creator is NAMED, not special ───────────────────────────────────────
--
-- `can_edit_battlepack` still has no `owner_id` clause, and does not gain one.
-- Instead the trigger below writes the creator into `battlepack_admins`, the
-- table 20261130010000 added — so an organiser-run pack is editable for
-- exactly the same reason a collaborator can edit any pack: they are named on
-- it. Three consequences, all of them wanted:
--
--   * the creator appears in "Who can edit this", so the pack can say who is
--     responsible for it instead of that being implicit in a column nothing
--     displays;
--   * they can hand it over — name a second person, remove themselves — which
--     an owner_id branch would not allow without more machinery;
--   * one rule explains every editor of every pack, rather than one rule for
--     organisation-run packs and a second for this shape.
--
-- ── Why the pair constraint goes, and what replaces it ───────────────────────
--
-- `battlepacks_has_an_organisation` cannot express this: the thing that makes
-- an organiser-run pack editable is a row in ANOTHER table, written after the
-- pack exists, which a CHECK cannot see. So it is dropped and the guarantee
-- moves into the trigger, which holds for all three shapes:
--
--   venue-run      editable by the venue's admins and organisers
--   club-run       editable by the club's admins and organisers
--   organiser-run  editable by the creator, because they are named
--
-- The trigger fires on UPDATE as well as INSERT, which is the case the CHECK
-- was really guarding: Event Basics lets the venue and the club be cleared, and
-- a pack that becomes organisation-less mid-life needs its creator named at
-- that moment, not at the one it was created.
--
-- ── Creating one ────────────────────────────────────────────────────────────
--
-- The INSERT policy's branches all resolve through a venue or a club, so an
-- organiser-run pack would be refused. The new branch asks the only question
-- that makes sense for a pack with neither: does this person have BattlePack
-- at all. That is `my_platform_apps`, the same gate the app switcher uses —
-- which in practice means someone who administers or organises at a venue that
-- has been given the app, they simply are not attaching this event to it.
--
-- Idempotent: safe to re-run.

ALTER TABLE public.battlepacks
    DROP CONSTRAINT IF EXISTS battlepacks_has_an_organisation;

COMMENT ON COLUMN public.battlepacks.location_id IS
  'The venue this event is held at, or NULL. NULL with a host club is a club-run event; NULL with neither is organiser-run, and its creator is named in battlepack_admins by battlepacks_name_creator so that somebody can edit it.';

-- ── Somebody can always edit it ─────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.battlepack_name_creator()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    -- Only when no organisation stands behind it. A venue-run or club-run pack
    -- deliberately does NOT name its creator: the store decides, and an
    -- organiser who leaves loses the pack — see can_edit_battlepack.
    IF new.location_id IS NULL AND new.host_location_id IS NULL AND new.owner_id IS NOT NULL THEN
        INSERT INTO public.battlepack_admins (pack_id, user_id, added_by)
        VALUES (new.id, new.owner_id, new.owner_id)
        ON CONFLICT (pack_id, user_id) DO NOTHING;
    END IF;
    RETURN NULL;
END;
$$;

COMMENT ON FUNCTION public.battlepack_name_creator() IS
  'Names a pack''s creator in battlepack_admins when the pack has no venue and no club, so that an organiser-run event is editable by someone. Fires on UPDATE too: a pack whose venue and club are both cleared becomes organiser-run at that moment.';

DROP TRIGGER IF EXISTS battlepacks_name_creator ON public.battlepacks;
CREATE TRIGGER battlepacks_name_creator
    AFTER INSERT OR UPDATE OF location_id, host_location_id
    ON public.battlepacks
    FOR EACH ROW
    EXECUTE FUNCTION public.battlepack_name_creator();

-- ── Creating one ─────────────────────────────────────────────────────────────
--
-- Everything except the final branch is 20261130020000's policy unchanged.

DROP POLICY IF EXISTS "Store admins, organisers and host clubs create packs" ON public.battlepacks;

CREATE POLICY "Store admins, organisers, host clubs and organisers create packs"
    ON public.battlepacks
    FOR INSERT
    WITH CHECK (
        owner_id = auth.uid()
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
            -- NEW: organiser-run. No venue, no club, so the only sensible
            -- question is whether this person has BattlePack at all.
            or (
                location_id is null
                and host_location_id is null
                and exists (
                    select 1 from public.my_platform_apps() a where a.slug = 'battlepack'
                )
            )
        )
    );

-- ------------------------------------------------------------
-- WHAT IS DELIBERATELY NOT HERE
--
-- An `owner_id` branch in `can_edit_battlepack`. It would be shorter, and it
-- would mean an organiser-run pack could never be handed to anybody else — the
-- creator would be its permanent editor and no UI could change that. Naming
-- them in `battlepack_admins` costs a trigger and buys a pack that can change
-- hands.
--
-- Any backfill. Every one of the 95 existing packs has a venue, so none is
-- organiser-run and none needs its creator named. The trigger only ever fires
-- for packs created or emptied from here on.
-- ------------------------------------------------------------
