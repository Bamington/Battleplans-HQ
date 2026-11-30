-- 20261130040000_battlepack_name_actor_too.sql
--
-- Whoever makes a pack organiser-run keeps it.
--
-- 20261130030000's trigger names `owner_id` when a pack ends up with no venue
-- and no club. That is right at INSERT, where the owner is the person
-- creating it. It is wrong at UPDATE, and the gap is reachable:
--
--   a venue-run pack is created by A, an admin of that shop
--   B, another admin of the same shop, clears the venue
--   the trigger names A — and B, who just made the change, loses the pack
--
-- B had every right to edit it a moment earlier, through the venue. Clearing
-- the venue is what removed that right, and the person who did it is the one
-- most likely to be mid-task.
--
-- So both are named: the owner, and whoever is making the change. They are the
-- same person at INSERT, so this costs nothing there, and ON CONFLICT DO
-- NOTHING keeps a repeat harmless.
--
-- `auth.uid()` is null for a write that is not on behalf of a signed-in user —
-- a migration, an admin console session, a service-role job — so it is only
-- added when there is one. The owner is always named, which is what keeps a
-- pack reachable no matter who emptied it.
--
-- Idempotent: safe to re-run.

CREATE OR REPLACE FUNCTION public.battlepack_name_creator()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    -- Only when no organisation stands behind it. A venue-run or club-run pack
    -- deliberately does NOT name anybody: the store decides, and an organiser
    -- who leaves loses the pack — see can_edit_battlepack.
    IF new.location_id IS NULL AND new.host_location_id IS NULL THEN
        IF new.owner_id IS NOT NULL THEN
            INSERT INTO public.battlepack_admins (pack_id, user_id, added_by)
            VALUES (new.id, new.owner_id, new.owner_id)
            ON CONFLICT (pack_id, user_id) DO NOTHING;
        END IF;

        -- The person making the change, when there is one and they are not
        -- already the owner. At INSERT these are the same and this is a no-op.
        IF auth.uid() IS NOT NULL AND auth.uid() IS DISTINCT FROM new.owner_id THEN
            INSERT INTO public.battlepack_admins (pack_id, user_id, added_by)
            VALUES (new.id, auth.uid(), auth.uid())
            ON CONFLICT (pack_id, user_id) DO NOTHING;
        END IF;
    END IF;
    RETURN NULL;
END;
$$;

COMMENT ON FUNCTION public.battlepack_name_creator() IS
  'Names a pack''s owner AND whoever is making the change in battlepack_admins when the pack has no venue and no club, so an organiser-run event is editable by someone — including the person who just made it organiser-run, who would otherwise have removed their own access by clearing the venue.';
