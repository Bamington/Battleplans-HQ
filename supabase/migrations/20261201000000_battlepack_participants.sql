-- 20261201000000_battlepack_participants.sql
--
-- A pack can have people in it.
--
-- BattlePack has never had a participant. A pack is a document: it is written,
-- published, and read. The only person ever attached to one is a row in
-- `battlepack_calendar_adds`, which is a deliberately silent record that
-- somebody saved the date — no UI, nothing reading it back.
--
-- This is the first layer of the three that teams-and-scoring needs, and the
-- only one that stands alone: a roster is useful for a tournament with no teams
-- and no scoring at all, and it is the first list of people an organiser can
-- actually address.
--
-- ── Signing up is NOT the same as saving the date ────────────────────────────
--
-- Two tables rather than one, and the difference is intent. A calendar add is
-- private, invisible to the organiser, and says only "this is in my diary". A
-- participant is a public commitment to turn up, which the organiser can see,
-- count and — later — put in a faction. Someone may do either, both, or
-- neither, and collapsing them would mean either exposing a record that was
-- promised to be silent, or making a sign-up invisible to the person running
-- the event.
--
-- ── The public page has no table grants ──────────────────────────────────────
--
-- An anonymous reader reaches a pack only through `battlepack_by_slug`, and the
-- battlepack tables have no grants for `anon` at all (20260727000100). A signed
-- in reader is on that same page. So joining goes through a SECURITY DEFINER
-- function taking the SLUG, the same narrow door
-- `battlepack_remember_calendar_add` is: the caller cannot name a pack id it
-- guessed, and cannot join a draft.
--
-- ── What a reader may know about who else is coming ──────────────────────────
--
-- The COUNT, and nothing else. `battlepack_by_slug` gains a number; the names
-- are visible to the people who can edit the pack and to nobody else. An
-- attendee list on a public page is a list of real people's movements, and
-- publishing one because it would be convenient is not a trade this should make
-- quietly. If it is ever wanted, it wants asking for.
--
-- Idempotent: safe to re-run.

CREATE TABLE IF NOT EXISTS public.battlepack_participants (
    pack_id   uuid NOT NULL REFERENCES public.battlepacks (id) ON DELETE CASCADE,
    user_id   uuid NOT NULL REFERENCES auth.users (id)         ON DELETE CASCADE,
    joined_at timestamptz NOT NULL DEFAULT now(),

    -- Who put them there. NULL when they signed themselves up, set when an
    -- organiser added someone who turned up in person or asked in the shop.
    added_by  uuid REFERENCES auth.users (id) ON DELETE SET NULL,

    PRIMARY KEY (pack_id, user_id)
);

COMMENT ON TABLE public.battlepack_participants IS
  'People who have said they are coming to an event. DISTINCT from battlepack_calendar_adds, which is a private record that somebody saved the date: this one is a commitment the organiser can see and count. Names are visible only to people who can edit the pack; a reader sees a count.';

-- "Which events am I in" is the reverse lookup, for a future home-screen list.
CREATE INDEX IF NOT EXISTS battlepack_participants_user_idx
    ON public.battlepack_participants (user_id);

ALTER TABLE public.battlepack_participants ENABLE ROW LEVEL SECURITY;

-- ── Who may see the list ─────────────────────────────────────────────────────
--
-- The people who can edit the pack, and each participant their own row — the
-- latter so a reader's own "you are going" state can be read back without a
-- function call, and without learning anything about anybody else.

DROP POLICY IF EXISTS "Pack editors read the roster" ON public.battlepack_participants;
CREATE POLICY "Pack editors read the roster"
    ON public.battlepack_participants FOR SELECT
    USING (public.can_edit_battlepack(pack_id) OR user_id = auth.uid());

-- Leaving is a DELETE of your own row, and needs no function: there is nothing
-- to resolve and nothing to check beyond it being yours. An organiser removing
-- somebody goes through the same policy by way of can_edit_battlepack.
DROP POLICY IF EXISTS "Leave, or be removed by a pack editor" ON public.battlepack_participants;
CREATE POLICY "Leave, or be removed by a pack editor"
    ON public.battlepack_participants FOR DELETE
    USING (user_id = auth.uid() OR public.can_edit_battlepack(pack_id));

-- Deliberately no INSERT policy. Joining happens through the function below,
-- which resolves the slug itself; an organiser adding somebody is a separate
-- RPC. Both are SECURITY DEFINER, so neither needs one.

GRANT SELECT, DELETE ON public.battlepack_participants TO authenticated;

-- ── Joining, from the public page ────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.battlepack_join(lookup text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    target public.battlepacks%ROWTYPE;
BEGIN
    -- Signed out is the ordinary case on a public page, not an error. The UI
    -- offers a sign-in rather than reporting a failure.
    IF auth.uid() IS NULL THEN
        RETURN false;
    END IF;

    SELECT p.* INTO target
    FROM public.battlepack_slugs s
    JOIN public.battlepacks p ON p.id = s.pack_id
    WHERE s.slug = lower(trim(lookup))
      AND p.status = 'published';

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    -- Joining twice is not an error; it is the same answer as joining once.
    INSERT INTO public.battlepack_participants (pack_id, user_id)
    VALUES (target.id, auth.uid())
    ON CONFLICT (pack_id, user_id) DO NOTHING;

    RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_join(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_join(text) TO authenticated;

-- ── The roster, with names on it ─────────────────────────────────────────────
--
-- Ids alone are no use to an organiser. Handles live in `user_profiles`, which
-- the app has no read over, so the join happens here — and answers nothing at
-- all to anyone who cannot edit the pack.

CREATE OR REPLACE FUNCTION public.battlepack_roster(pack uuid)
RETURNS TABLE (user_id uuid, handle text, avatar_path text, joined_at timestamptz, added_by uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
    select pt.user_id, up.handle, up.avatar_path, pt.joined_at, pt.added_by
    from public.battlepack_participants pt
    join public.user_profiles up on up.id = pt.user_id
    where pt.pack_id = pack
      and public.can_edit_battlepack(pack)
    order by pt.joined_at;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_roster(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_roster(uuid) TO authenticated;

-- ── An organiser signing somebody up ─────────────────────────────────────────
--
-- For the person who said yes in the shop. By username, the same narrow door
-- `battlepack_add_admin` uses, so the app still needs no read over
-- `user_profiles`.

CREATE OR REPLACE FUNCTION public.battlepack_add_participant(pack uuid, target_handle text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me     uuid := auth.uid();
  target uuid;
begin
  if me is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.can_edit_battlepack(pack) then
    raise exception 'You cannot edit this event.' using errcode = '42501';
  end if;

  select id into target
  from public.user_profiles
  where lower(handle) = lower(trim(leading '@' from trim(target_handle)));

  if target is null then
    raise exception 'No user with that username.' using errcode = 'P0002';
  end if;

  insert into public.battlepack_participants (pack_id, user_id, added_by)
  values (pack, target, me)
  on conflict (pack_id, user_id) do nothing;

  return target;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_add_participant(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_add_participant(uuid, text) TO authenticated;

-- ------------------------------------------------------------
-- WHAT IS DELIBERATELY NOT HERE
--
-- A capacity. "Twelve places, four left" is a real thing to want and a
-- different feature: it needs a limit on the pack, a race-free claim, and an
-- answer for what happens at the cap — a waitlist, or a closed door. None of
-- that is decided.
--
-- A status. No going / interested / maybe. One table, one meaning: you said
-- you are coming. A second axis invites "interested" to become the default
-- answer and the count to stop meaning anything.
--
-- Any notification. Participants are the first list of people BattlePack could
-- write to, but every path that sends mail in this app asks the organiser
-- first and names a number, and that machinery is built around calendar adds.
-- Pointing it at a second audience is its own change.
--
-- Anything about groups or scoring. This is layer one.
-- ------------------------------------------------------------
