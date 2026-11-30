-- 20261130020000_battlepack_venue_optional.sql
--
-- An event need not happen at a venue.
--
-- Some events have no address. The one that prompted this is a narrative
-- campaign played across its players' own tables, in different cities, over
-- three months — there is no venue to name, and naming one would advertise an
-- address nobody is going to and push the event into that venue's listings.
--
-- `location_id` has been NOT NULL since the table was made, so this is the
-- schema change the app change needs, not just a relaxed form.
--
-- ── Every pack still belongs to an organisation ──────────────────────────────
--
-- That is the invariant this migration is careful not to lose. `location_id`
-- going null would otherwise be the end of a pack: `can_edit_battlepack`
-- deliberately has no owner clause — "the store decides, so an organiser who
-- leaves loses the pack and their colleagues keep it" — so a pack with no
-- venue AND no host club is editable by nobody but a platform admin. Not
-- hypothetically: Event Basics already lets the venue be cleared, so without
-- the CHECK below a pack could be orphaned by one keystroke, silently.
--
-- So the venue becomes optional and the pair becomes required: a pack names a
-- venue, or a club, or both. The club path already works everywhere that
-- matters — `can_edit_battlepack` has granted a hosting club's admins and
-- organisers edit rights since 20260818020000, independently of the venue —
-- which is why this is a small change rather than a new permission model.
--
-- The constraint is satisfied by every one of the 95 existing packs: all have a
-- venue today, and 90 of them a club as well.
--
-- A pack with NEITHER — a lone individual, no club — is deliberately still
-- refused. 20261130010000 made that representable (its creator could be named
-- in `battlepack_admins`), but a pack is created before anyone can be named on
-- it, so the row would be unreachable in the window between. Making it work
-- means deciding whether a creator is automatically an admin of their own
-- pack, which reverses the "no owner clause" decision rather than extending it.
-- Not today.
--
-- ── The INSERT policy knows only about venues ────────────────────────────────
--
-- It checks that you administer or organise at `location_id`. With a null
-- venue every branch fails, so a club admin could not create the pack at all —
-- the same shape of trap as 20261130010000's SELECT policy, which inlined the
-- tests rather than calling the function. Rewritten below to accept the club.
--
-- Idempotent: safe to re-run.

ALTER TABLE public.battlepacks
    ALTER COLUMN location_id DROP NOT NULL;

COMMENT ON COLUMN public.battlepacks.location_id IS
  'The venue this event is held at, or NULL for an event with no address — a campaign played across its players'' own tables, a club night that moves around. A pack with no venue must name a host club instead: see battlepacks_has_an_organisation.';

-- The invariant, stated where it cannot be forgotten. Without it, clearing the
-- venue on a club-less pack orphans the row — nobody can edit it, and nothing
-- says so.
ALTER TABLE public.battlepacks
    DROP CONSTRAINT IF EXISTS battlepacks_has_an_organisation;
ALTER TABLE public.battlepacks
    ADD CONSTRAINT battlepacks_has_an_organisation
    CHECK (location_id IS NOT NULL OR host_location_id IS NOT NULL);

-- ── Creating one ─────────────────────────────────────────────────────────────
--
-- Everything except the final branch is the previous policy unchanged.

DROP POLICY IF EXISTS "Store admins and organisers create packs" ON public.battlepacks;

CREATE POLICY "Store admins, organisers and host clubs create packs"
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
            -- NEW: the club running it, which is the only way to create a pack
            -- that names no venue. Same two roles the edit gate accepts.
            or (
                host_location_id is not null
                and (
                    public.administers_location(host_location_id)
                    or public.is_location_organiser(host_location_id)
                )
            )
        )
    );

-- ------------------------------------------------------------
-- WHAT IS DELIBERATELY NOT HERE
--
-- Anything about table holds. `syncPackBlocks` already returns early when a
-- pack has no `location_id`, so a venue-less pack holds no tables — which is
-- correct, not a gap: there are no tables to hold.
--
-- Anything about BattlePlan's Upcoming Events column. It joins packs to a
-- venue, so a venue-less pack simply does not appear in one. Also correct.
--
-- A default venue, or a "no venue" sentinel row in `locations`. Both would put
-- a fake address into Key Info and into every venue picker on the platform,
-- which is the thing this migration exists to stop.
-- ------------------------------------------------------------
