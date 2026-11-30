-- 20261130010000_battlepack_event_admins.sql
--
-- A pack can name people who may edit it, one pack at a time.
--
-- Until now every edit right on a pack was DERIVED FROM AN ORGANISATION: the
-- venue's admins, the venue's nominated organisers, or the hosting club's.
-- `can_edit_battlepack` carries a comment saying the owner clause is missing
-- deliberately — "the store decides, so an organiser who leaves loses the pack
-- and their colleagues keep it." That property is worth keeping where a venue
-- is running the event, and it is kept: this adds a branch, it removes none.
--
-- What it does not cover is the event the shape was never drawn for: an
-- individual running something, in collaboration with a club, with no venue.
-- Nobody's organisation owns it, so nobody but a platform admin can edit it.
--
-- ── Following the organisers precedent, and its trap ─────────────────────────
--
-- 20260814050000 solved the close cousin of this — letting someone run events
-- at a shop they do not own — and three things it decided carry over:
--
--   * MODEL A PERSON, NOT AN ORGANISATION. An earlier draft of that one made it
--     a permission between a venue and a club, with its own table, and was
--     rejected as the wrong shape. This is a person and a pack.
--   * ONE LIST. One place to add someone, one place to take them away.
--   * NARROW THE OLD PREDICATE IN THE SAME MIGRATION. That is the trap. There,
--     `is_location_staff` had to be pinned to `role = 'staff'` at the same
--     moment, or every organiser would silently have gained the venue's booking
--     list.
--
-- Here the equivalent trap is that `can_edit_battlepack` is NOT the only gate.
-- UPDATE and DELETE on `battlepacks` both call it, so they follow along — but
-- SELECT has its own policy that INLINES the same four tests rather than
-- calling the function. Teaching only the function would give an event admin
-- the right to edit a pack they cannot see, which fails as a blank editor
-- rather than as a permission error. Both are changed below.
--
-- ── An event admin may add other event admins ────────────────────────────────
--
-- Deliberate. The problem being solved is a pack with a single point of
-- failure; a list only its creator may extend is the same problem one step
-- further on. They may also remove each other — the blast radius is this one
-- pack's collaborator list, every row of it re-addable in seconds, and a venue
-- or club's own rights do not live in this table at all, so they cannot be
-- revoked through it.
--
-- ── Handles, not ids ─────────────────────────────────────────────────────────
--
-- The client never looks a person up: `battlepack_add_admin` takes a username
-- and resolves it in a SECURITY DEFINER function, the same narrow door
-- `send_friend_request` is, so the app needs no read over `user_profiles` and a
-- caller cannot enumerate it.
--
-- Idempotent: safe to re-run.

CREATE TABLE IF NOT EXISTS public.battlepack_admins (
    pack_id    uuid NOT NULL REFERENCES public.battlepacks (id) ON DELETE CASCADE,
    user_id    uuid NOT NULL REFERENCES auth.users (id)         ON DELETE CASCADE,

    -- Who added them, for a list that can say where a name came from. SET NULL
    -- rather than CASCADE: the person who did the adding leaving the platform
    -- must not quietly revoke everyone they ever added.
    added_by   uuid REFERENCES auth.users (id) ON DELETE SET NULL,
    added_at   timestamptz NOT NULL DEFAULT now(),

    PRIMARY KEY (pack_id, user_id)
);

COMMENT ON TABLE public.battlepack_admins IS
  'People who may edit one specific pack, named by its organiser. ADDITIVE to the organisation-derived rights in can_edit_battlepack, never a replacement: a venue''s admins and a hosting club''s keep theirs whatever is in here. No acceptance step — a row IS the grant.';

-- The list is read per pack; the reverse lookup answers "which packs am I an
-- admin of", which is how a pack with no venue reaches its organiser's list.
CREATE INDEX IF NOT EXISTS battlepack_admins_user_idx
    ON public.battlepack_admins (user_id);

ALTER TABLE public.battlepack_admins ENABLE ROW LEVEL SECURITY;

-- ── The gate ─────────────────────────────────────────────────────────────────
--
-- Rewritten whole rather than altered, because there is no ALTER for a function
-- body. Everything above the new branch is 20260814080000's definition
-- unchanged — diff the two if you are checking.

CREATE OR REPLACE FUNCTION public.can_edit_battlepack(pack uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    select exists (
        select 1
        from public.battlepacks p
        where p.id = pack
          and (
              exists (
                  select 1 from public.user_profiles up
                  where up.id = auth.uid() and up.role = 'admin'
              )
              -- Deliberately no owner_id clause. The store decides, so an
              -- organiser who leaves loses the pack and their colleagues keep it.
              or exists (
                  select 1 from public.locations l
                  where l.id = p.location_id
                    and l.admins @> array[auth.uid()]
              )
              -- Nominated to run events at the venue this pack is at.
              or public.is_location_organiser(p.location_id)
              -- The club hosting it: its admins, and the organisers it has
              -- nominated.
              or (
                  p.host_location_id is not null
                  and (
                      public.administers_location(p.host_location_id)
                      or public.is_location_organiser(p.host_location_id)
                  )
              )
              -- NEW: named on this pack specifically. The only branch that is
              -- about a person rather than an organisation, and the only one
              -- that works for a pack with no venue and no club.
              or exists (
                  select 1 from public.battlepack_admins a
                  where a.pack_id = p.id and a.user_id = auth.uid()
              )
          )
    );
$function$;

-- ── Reading the pack ─────────────────────────────────────────────────────────
--
-- The half that is easy to miss: this policy inlines the same tests instead of
-- calling the function above, so it needs the branch too. Without it an event
-- admin passes every write check and cannot read the row they are writing.

DROP POLICY IF EXISTS "Store admins, staff, organisers and hosts read their packs"
    ON public.battlepacks;

CREATE POLICY "Store admins, staff, organisers, hosts and event admins read their packs"
    ON public.battlepacks
    FOR SELECT
    USING (
        exists (
            select 1 from public.user_profiles up
            where up.id = auth.uid() and up.role = 'admin'
        )
        or exists (
            select 1 from public.locations l
            where l.id = battlepacks.location_id
              and l.admins @> array[auth.uid()]
        )
        or public.is_location_staff(location_id)
        or public.is_location_organiser(location_id)
        or (
            host_location_id is not null
            and (
                public.administers_location(host_location_id)
                or public.is_location_organiser(host_location_id)
            )
        )
        or exists (
            select 1 from public.battlepack_admins a
            where a.pack_id = battlepacks.id and a.user_id = auth.uid()
        )
    );

-- ── Who may read and change the list ─────────────────────────────────────────
--
-- All three answer the same question — can you edit this pack — which means an
-- event admin can extend and prune the list they are on. See the header.
--
-- No recursion: can_edit_battlepack is SECURITY DEFINER, so its own read of
-- battlepack_admins does not re-enter these policies.

DROP POLICY IF EXISTS "Pack editors read the admin list" ON public.battlepack_admins;
CREATE POLICY "Pack editors read the admin list"
    ON public.battlepack_admins FOR SELECT
    USING (public.can_edit_battlepack(pack_id));

DROP POLICY IF EXISTS "Pack editors add admins" ON public.battlepack_admins;
CREATE POLICY "Pack editors add admins"
    ON public.battlepack_admins FOR INSERT
    WITH CHECK (public.can_edit_battlepack(pack_id));

DROP POLICY IF EXISTS "Pack editors remove admins" ON public.battlepack_admins;
CREATE POLICY "Pack editors remove admins"
    ON public.battlepack_admins FOR DELETE
    USING (public.can_edit_battlepack(pack_id));

GRANT SELECT, INSERT, DELETE ON public.battlepack_admins TO authenticated;

-- ── Adding someone by username ───────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.battlepack_add_admin(pack uuid, target_handle text)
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

  -- Checked HERE rather than left to the INSERT policy, so that "you cannot
  -- edit this pack" and "no such user" are different messages. A SECURITY
  -- DEFINER function bypasses RLS, so this is the only thing standing between
  -- a caller and any pack's admin list.
  if not public.can_edit_battlepack(pack) then
    raise exception 'You cannot edit this event.' using errcode = '42501';
  end if;

  select id into target
  from public.user_profiles
  where lower(handle) = lower(trim(leading '@' from trim(target_handle)));

  if target is null then
    raise exception 'No user with that username.' using errcode = 'P0002';
  end if;

  -- Not an error. Someone already able to edit the pack through their venue or
  -- club can still be named here — it is how they keep the pack if they later
  -- leave that organisation, which is the whole point of naming a person.
  insert into public.battlepack_admins (pack_id, user_id, added_by)
  values (pack, target, me)
  on conflict (pack_id, user_id) do nothing;

  return target;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_add_admin(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_add_admin(uuid, text) TO authenticated;

-- ── Reading the list with names on it ────────────────────────────────────────
--
-- The table holds ids; a list needs handles and avatars. Those live in
-- `user_profiles`, which the app has no read over, so the join happens here.
-- Returns nothing at all unless the caller can edit the pack.

CREATE OR REPLACE FUNCTION public.battlepack_admin_list(pack uuid)
RETURNS TABLE (user_id uuid, handle text, avatar_path text, added_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
    select a.user_id, up.handle, up.avatar_path, a.added_at
    from public.battlepack_admins a
    join public.user_profiles up on up.id = a.user_id
    where a.pack_id = pack
      and public.can_edit_battlepack(pack)
    order by a.added_at;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_admin_list(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_admin_list(uuid) TO authenticated;

-- ------------------------------------------------------------
-- WHAT IS DELIBERATELY NOT HERE
--
-- An acceptance step. Chris's call: a row IS the grant, the way a venue adds
-- staff rather than inviting them. The cost is that somebody can be made
-- responsible for an event without opting in; the benefit is that there is no
-- pending state for an organiser to chase before their collaborator can work.
--
-- A role column. Every event admin can do everything the pack's other editors
-- can, publishing and deleting included. A narrower "can edit, cannot publish"
-- tier is a real thing to want — publishing and unpublishing both email
-- everyone holding a calendar entry — but it is a second decision, and one
-- nobody has asked for yet.
--
-- Anything about `owner_id`. It stays what it is: the creator, granting
-- nothing. Rights come from the four organisation branches and now this table.
-- ------------------------------------------------------------
