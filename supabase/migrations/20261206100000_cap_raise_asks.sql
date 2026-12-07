-- ── A raised cap asks; it no longer moves the waitlist up by itself ─────────
--
-- 20261205010000 promoted the waitlist from a trigger whenever player_cap
-- changed, so adding places filled them at once. In the room that is the
-- wrong moment to decide for the organiser: the places were often added for
-- somebody who walked in, not for whoever is waiting. The editor now asks
-- ("Move @x up from the waitlist?") when the cap rises with anybody waiting,
-- and moves them through battlepack_set_waitlisted only on a yes.
--
-- A drop-out still promotes by itself: that trigger stays.

DROP TRIGGER IF EXISTS battlepacks_promote_after_cap_change ON public.battlepacks;
DROP FUNCTION IF EXISTS public.battlepacks_promote_after_cap_change();
