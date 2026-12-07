-- ── Walk-ins ─────────────────────────────────────────────────────────────────
--
-- A BattlePack event has players who are not users: somebody who turned up
-- on the day unregistered, a TO or a ringer filling the odd seat. The
-- organiser needs them on the roster, in the pairings and on the standings,
-- with a faction and a side and a result, exactly as everyone else — and when
-- one of them later signs up, needs to point the walk-in at that username so
-- the results become theirs.
--
-- A GUEST is a participant whose key is not a user's id. That sentence is the
-- whole design. `battlepack_scores` and `battlepack_matches` already reference
-- the participant pair `(pack_id, user_id)`, not `auth.users`, so one
-- participant row per guest makes every pairing, standing, tiebreaker, cap
-- count and drop-out rule hold without a change. What has to move:
--
--   1. `battlepack_participants.user_id` (and the two tables' copies of it)
--      lose their foreign key to `auth.users` and gain a check that the id is
--      a user OR a guest of the same pack. The column keeps its name —
--      renaming it is a breaking change under prod and every preview.
--   2. What those keys used to do (cascade a deleted account off every
--      roster) is done by a trigger on `user_profiles`, which `auth.users`
--      cascades to. And the reverse: deleting a guest's participant row
--      deletes the guest, so removing a walk-in is the one DELETE the policy
--      already allows.
--   3. Three editor-only functions: add, rename, and assign to a username —
--      which MOVES the guest's rows onto the user when they are not on the
--      roster, and MERGES when they are (played round one as a walk-in,
--      signed up at lunch), refusing only when the two rows clash in a round.
--   4. The six readers that join `user_profiles` for a handle coalesce to the
--      guest's name instead, with a `guest` flag where the client acts on it,
--      and `battlepack_by_slug` lists the names that are guests so the public
--      page and the board can draw them without the `@`.
--
-- A guest's name is unique per event ignoring case, and may not equal an
-- existing handle: the client keys standings by the label, and `@dave` and
-- `dave` would be one row. Beyond that the name is the TO's business.
--
-- Backward compatible: a new table, dropped foreign keys the deployed build
-- never relied on (every write goes through functions that check the roster
-- themselves), widened reads. See apps/battlepack/docs/guests-plan.md.

-- ── The table ────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.battlepack_guests (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    pack_id    uuid NOT NULL REFERENCES public.battlepacks (id) ON DELETE CASCADE,
    name       text NOT NULL,
    created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT battlepack_guests_name_len CHECK (char_length(name) BETWEEN 1 AND 40 AND name = btrim(name))
);

COMMENT ON TABLE public.battlepack_guests IS
  'A walk-in: a player in ONE event who has no account, named by the organiser. Their id is their key in battlepack_participants, so they are paired and scored like anyone. Deleting their participant row deletes them. Linking to a username (battlepack_assign_guest) moves their rows onto the user and deletes the guest.';

CREATE UNIQUE INDEX IF NOT EXISTS battlepack_guests_pack_name_key
    ON public.battlepack_guests (pack_id, lower(name));

ALTER TABLE public.battlepack_guests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Pack editors read walk-ins" ON public.battlepack_guests;
CREATE POLICY "Pack editors read walk-ins"
    ON public.battlepack_guests FOR SELECT TO authenticated
    USING (public.can_edit_battlepack(pack_id));

-- No write policy: the functions below are the only doors.
GRANT SELECT ON public.battlepack_guests TO authenticated;

-- ── The key is a user or a guest ─────────────────────────────────────────────
--
-- Four foreign keys to auth.users go: the participant key and the three
-- columns that copy it. The participant-pair foreign keys on scores and
-- matches stay, so a score or a seat still has to belong to somebody on the
-- roster; this trigger is what says who may be on it.

ALTER TABLE public.battlepack_participants DROP CONSTRAINT IF EXISTS battlepack_participants_user_id_fkey;
ALTER TABLE public.battlepack_scores       DROP CONSTRAINT IF EXISTS battlepack_scores_user_id_fkey;
ALTER TABLE public.battlepack_matches      DROP CONSTRAINT IF EXISTS battlepack_matches_player_a_fkey;
ALTER TABLE public.battlepack_matches      DROP CONSTRAINT IF EXISTS battlepack_matches_player_b_fkey;

COMMENT ON COLUMN public.battlepack_participants.user_id IS
  'The participant''s key: a user''s id (auth.users) or a walk-in''s id (battlepack_guests, same pack). Scores and matches reference this pair, so a guest is scored and paired like anyone. Checked by battlepack_participants_check_key.';

CREATE OR REPLACE FUNCTION public.battlepack_participants_check_key()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if exists (select 1 from auth.users u where u.id = new.user_id) then
    return new;
  end if;
  if exists (select 1 from public.battlepack_guests g where g.id = new.user_id and g.pack_id = new.pack_id) then
    return new;
  end if;
  raise exception 'That person is neither a user nor a walk-in of this event.' using errcode = '23503';
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_participants_check_key() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS battlepack_participants_check_key ON public.battlepack_participants;
CREATE TRIGGER battlepack_participants_check_key
    BEFORE INSERT OR UPDATE OF user_id, pack_id ON public.battlepack_participants
    FOR EACH ROW EXECUTE FUNCTION public.battlepack_participants_check_key();

-- What the foreign key used to do: a deleted account leaves every roster.
-- user_profiles cascades from auth.users, so this fires for a deleted user.

CREATE OR REPLACE FUNCTION public.user_profiles_leave_battlepacks()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  delete from public.battlepack_participants pt where pt.user_id = old.id;
  return old;
end;
$function$;

REVOKE ALL ON FUNCTION public.user_profiles_leave_battlepacks() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS user_profiles_leave_battlepacks ON public.user_profiles;
CREATE TRIGGER user_profiles_leave_battlepacks
    AFTER DELETE ON public.user_profiles
    FOR EACH ROW EXECUTE FUNCTION public.user_profiles_leave_battlepacks();

-- And the reverse: a walk-in off the roster is a walk-in gone. Removing one
-- stays the single DELETE the policy allows, and linking one to a username
-- ends by deleting the guest's participant row, which takes the guest.

CREATE OR REPLACE FUNCTION public.battlepack_participants_drop_guest()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  delete from public.battlepack_guests g where g.id = old.user_id and g.pack_id = old.pack_id;
  return old;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_participants_drop_guest() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS battlepack_participants_drop_guest ON public.battlepack_participants;
CREATE TRIGGER battlepack_participants_drop_guest
    AFTER DELETE ON public.battlepack_participants
    FOR EACH ROW EXECUTE FUNCTION public.battlepack_participants_drop_guest();

-- ── Naming a walk-in ─────────────────────────────────────────────────────────
--
-- Trimmed, 1–40 characters, unique in the event ignoring case, and not a
-- username. Internal: add and rename call it.

CREATE OR REPLACE FUNCTION public.battlepack_guest_name_ok(pack uuid, proposed text, self uuid DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  n text := btrim(coalesce(proposed, ''));
begin
  if n like '@%' then
    n := btrim(substr(n, 2));
  end if;
  if char_length(n) < 1 then
    raise exception 'Give the walk-in a name.' using errcode = '23514';
  end if;
  if char_length(n) > 40 then
    raise exception 'A walk-in''s name can be at most 40 characters.' using errcode = '23514';
  end if;
  if exists (select 1 from public.user_profiles up where lower(up.handle) = lower(n)) then
    raise exception 'That is somebody''s username. Add them by username instead.' using errcode = '23505';
  end if;
  if exists (
    select 1 from public.battlepack_guests g
    where g.pack_id = pack and lower(g.name) = lower(n) and g.id is distinct from self
  ) then
    raise exception 'There is already a walk-in called "%" in this event.', n using errcode = '23505';
  end if;
  return n;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_guest_name_ok(uuid, text, uuid) FROM public, anon, authenticated;

-- ── Adding one ───────────────────────────────────────────────────────────────
--
-- Editor only. Straight in, never waitlisted: somebody the organiser adds by
-- hand is somebody the organiser has decided is playing, the rule
-- battlepack_add_participant already follows. Returns the key.

CREATE OR REPLACE FUNCTION public.battlepack_add_guest(pack uuid, name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me  uuid := auth.uid();
  n   text;
  gid uuid;
begin
  if me is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.can_edit_battlepack(pack) then
    raise exception 'You cannot edit this event.' using errcode = '42501';
  end if;

  n := public.battlepack_guest_name_ok(pack, name);

  insert into public.battlepack_guests (pack_id, name, created_by)
  values (pack, n, me)
  returning id into gid;

  insert into public.battlepack_participants (pack_id, user_id, added_by)
  values (pack, gid, me);

  return gid;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_add_guest(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_add_guest(uuid, text) TO authenticated;

-- ── Renaming one ─────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.battlepack_rename_guest(pack uuid, guest uuid, name text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  n text;
begin
  if auth.uid() is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.can_edit_battlepack(pack) then
    raise exception 'You cannot edit this event.' using errcode = '42501';
  end if;

  n := public.battlepack_guest_name_ok(pack, name, guest);

  update public.battlepack_guests g
  set name = n
  where g.id = guest and g.pack_id = pack;

  if not found then
    raise exception 'That walk-in is not part of this event.' using errcode = 'P0002';
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_rename_guest(uuid, uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_rename_guest(uuid, uuid, text) TO authenticated;

-- ── Linking one to a username ────────────────────────────────────────────────
--
-- Two cases, one transaction, and the standings are the same before and
-- after except for the label.
--
-- The user is NOT on the roster: their participant row is made from the
-- guest's (joined_at, added_by, faction, team, waitlist, drop), every score
-- and both match seats are re-pointed, and the guest's row is deleted —
-- which deletes the guest.
--
-- The user IS on the roster (the realistic case: played round one as a
-- walk-in, signed up at lunch, pressed "I'm going"): MERGE. Refused if the
-- two rows ever played each other, or both have a score or a match in the
-- same round — a player cannot be in two matches in one round, and which of
-- the two results is real is the organiser's call, not this function's.
-- Otherwise the guest's scores and matches move onto the user's row, the
-- user keeps their faction and team where set and takes the guest's where
-- not, the earlier joined_at stands, the guest's place is kept if the user
-- was only waitlisted, and the guest is deleted.
--
-- The matches trigger's one-match-per-round rule fires on every re-pointed
-- seat, so even a case this function has not thought of cannot leave a
-- player twice in a round.

CREATE OR REPLACE FUNCTION public.battlepack_assign_guest(pack uuid, guest uuid, target_handle text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me     uuid := auth.uid();
  g      public.battlepack_participants%rowtype;
  gname  text;
  target uuid;
  thandle text;
  t      public.battlepack_participants%rowtype;
begin
  if me is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.can_edit_battlepack(pack) then
    raise exception 'You cannot edit this event.' using errcode = '42501';
  end if;

  select gu.name into gname from public.battlepack_guests gu where gu.id = guest and gu.pack_id = pack;
  if gname is null then
    raise exception 'That walk-in is not part of this event.' using errcode = 'P0002';
  end if;

  select * into g from public.battlepack_participants pt
  where pt.pack_id = pack and pt.user_id = guest
  for update;
  if not found then
    raise exception 'That walk-in is not on the roster.' using errcode = 'P0002';
  end if;

  select up.id, up.handle into target, thandle
  from public.user_profiles up
  where lower(up.handle) = lower(trim(leading '@' from trim(target_handle)));
  if target is null then
    raise exception 'No user with that username.' using errcode = 'P0002';
  end if;

  -- Lock the pack row so two organisers cannot link into the same seat at once.
  perform 1 from public.battlepacks p where p.id = pack for update;

  select * into t from public.battlepack_participants pt
  where pt.pack_id = pack and pt.user_id = target
  for update;

  if not found then
    -- MOVE.
    insert into public.battlepack_participants
      (pack_id, user_id, joined_at, added_by, faction_id, team_id, waitlisted, waitlisted_at, dropped_at)
    values
      (pack, target, g.joined_at, coalesce(g.added_by, me), g.faction_id, g.team_id, g.waitlisted, g.waitlisted_at, g.dropped_at);
  else
    -- MERGE. Refuse a clash first, with a sentence saying what clashed.
    if exists (
      select 1 from public.battlepack_matches m
      where m.pack_id = pack
        and ((m.player_a = guest and m.player_b = target) or (m.player_a = target and m.player_b = guest))
    ) then
      raise exception '@% and % played each other in this event, so they cannot be the same person. Remove that match first.', thandle, gname
        using errcode = '23505';
    end if;
    if exists (
      select 1
      from public.battlepack_matches mg
      join public.battlepack_matches mt
        on mt.pack_id = mg.pack_id
       and mt.segment_id is not distinct from mg.segment_id
       and mt.item_id    is not distinct from mg.item_id
      where mg.pack_id = pack
        and (mg.player_a = guest or mg.player_b = guest)
        and (mt.player_a = target or mt.player_b = target)
    ) or exists (
      select 1
      from public.battlepack_scores sg
      join public.battlepack_scores st
        on st.pack_id = sg.pack_id
       and st.segment_id is not distinct from sg.segment_id
       and st.item_id    is not distinct from sg.item_id
      where sg.pack_id = pack and sg.user_id = guest and st.user_id = target
    ) then
      raise exception '@% and % both have a match or a score in the same round. Remove one of them first.', thandle, gname
        using errcode = '23505';
    end if;

    update public.battlepack_participants pt
    set joined_at     = least(t.joined_at, g.joined_at),
        faction_id    = coalesce(t.faction_id, g.faction_id),
        team_id       = coalesce(t.team_id, g.team_id),
        -- The walk-in held a place; the person keeps it.
        waitlisted    = t.waitlisted and g.waitlisted,
        waitlisted_at = case when t.waitlisted and g.waitlisted then least(t.waitlisted_at, g.waitlisted_at) end,
        dropped_at    = case when t.waitlisted and g.waitlisted then null else t.dropped_at end
    where pt.pack_id = pack and pt.user_id = target;
  end if;

  -- The guest's results become the user's. The participant-pair foreign keys
  -- are satisfied because the target row now exists; the triggers re-check
  -- the round and the one-match rule on every row.
  update public.battlepack_scores sc set user_id = target
  where sc.pack_id = pack and sc.user_id = guest;
  update public.battlepack_matches m set player_a = target
  where m.pack_id = pack and m.player_a = guest;
  update public.battlepack_matches m set player_b = target
  where m.pack_id = pack and m.player_b = guest;

  -- Gone: the AFTER DELETE trigger deletes the guest row. Nothing cascades
  -- from this delete any more, because nothing points at the guest's key.
  delete from public.battlepack_participants pt
  where pt.pack_id = pack and pt.user_id = guest;

  return target;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_assign_guest(uuid, uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_assign_guest(uuid, uuid, text) TO authenticated;

-- ── The readers: a handle, or a walk-in's name ───────────────────────────────
--
-- Every join to user_profiles for a label becomes a LEFT JOIN each way and a
-- coalesce. The roster and the opponent list add a `guest` flag, because
-- the client acts on it there (tag, menu, no avatar, no `@`). RETURNS TABLE
-- changes shape, so those two are dropped and recreated.

DROP FUNCTION IF EXISTS public.battlepack_roster(uuid);

CREATE OR REPLACE FUNCTION public.battlepack_roster(pack uuid)
RETURNS TABLE (
    user_id uuid, handle text, avatar_path text, joined_at timestamptz, added_by uuid,
    faction_id uuid, faction_name text, team_id uuid,
    waitlisted boolean, waitlisted_at timestamptz,
    dropped_at timestamptz,
    guest boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
    select pt.user_id, coalesce(up.handle, g.name), up.avatar_path, pt.joined_at, pt.added_by,
           pt.faction_id, f.name, pt.team_id,
           pt.waitlisted, pt.waitlisted_at,
           pt.dropped_at,
           (g.id is not null)
    from public.battlepack_participants pt
    left join public.user_profiles up on up.id = pt.user_id
    left join public.battlepack_guests g on g.id = pt.user_id and g.pack_id = pt.pack_id
    left join public.game_factions f on f.id = pt.faction_id
    where pt.pack_id = pack
      and public.can_edit_battlepack(pack)
    order by pt.waitlisted, (pt.dropped_at is not null), pt.waitlisted_at nulls first, pt.joined_at;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_roster(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_roster(uuid) TO authenticated;

-- A player may arrange a league match against a walk-in (Chris, 2026-12-06):
-- the walk-in is on the roster, and the organiser confirms every result.

DROP FUNCTION IF EXISTS public.battlepack_opponents(text);

CREATE OR REPLACE FUNCTION public.battlepack_opponents(lookup text)
RETURNS TABLE (user_id uuid, handle text, guest boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
    select pt.user_id, coalesce(up.handle, g.name), (g.id is not null)
    from public.battlepack_slugs s
    join public.battlepacks p on p.id = s.pack_id
    join public.battlepack_participants pt on pt.pack_id = p.id
    left join public.user_profiles up on up.id = pt.user_id
    left join public.battlepack_guests g on g.id = pt.user_id and g.pack_id = pt.pack_id
    where s.slug = lower(trim(lookup))
      and p.status = 'published'
      and p.matches_arranged
      and p.scoring_scheme is not null
      and not pt.waitlisted
      and pt.dropped_at is null
      and pt.user_id <> auth.uid()
      and exists (
        select 1 from public.battlepack_participants me
        where me.pack_id = p.id and me.user_id = auth.uid() and not me.waitlisted and me.dropped_at is null
      )
    order by 2;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_opponents(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_opponents(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.battlepack_matches_json(pack uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',            m.id,
    'round_id',      coalesce(m.segment_id, m.item_id),
    'table_label',   m.table_label,
    'a',             coalesce(ua.handle, ga.name),
    'b',             coalesce(ub.handle, gb.name),
    'outcome_a',     case when m.status = 'confirmed' then m.outcome_a end,
    'outcome_b',     case when m.status = 'confirmed' then m.outcome_b end,
    'game_points_a', case when m.status = 'confirmed' then m.game_points_a end,
    'game_points_b', case when m.status = 'confirmed' then m.game_points_b end,
    'status',        case when m.status = 'confirmed' then 'confirmed' else 'pending' end
  ) order by m.created_at), '[]'::jsonb)
  from public.battlepack_matches m
  left join public.user_profiles ua on ua.id = m.player_a
  left join public.battlepack_guests ga on ga.id = m.player_a and ga.pack_id = m.pack_id
  left join public.user_profiles ub on ub.id = m.player_b
  left join public.battlepack_guests gb on gb.id = m.player_b and gb.pack_id = m.pack_id
  where m.pack_id = pack;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_matches_json(uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.battlepack_scores_json(pack uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'handle',   coalesce(up.handle, g.name),
    'team_id',  pt.team_id,
    'round_id', coalesce(sc.segment_id, sc.item_id),
    'points',   sc.points,
    'status',   sc.status
  )), '[]'::jsonb)
  from public.battlepack_scores sc
  join public.battlepack_participants pt on pt.pack_id = sc.pack_id and pt.user_id = sc.user_id
  left join public.user_profiles up on up.id = sc.user_id
  left join public.battlepack_guests g on g.id = sc.user_id and g.pack_id = sc.pack_id
  where sc.pack_id = pack and sc.status = 'confirmed' and not pt.waitlisted;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_scores_json(uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.battlepack_teams_json(pack uuid, with_members boolean)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
    select coalesce(jsonb_agg(jsonb_build_object(
        'id',         t.id,
        'name',       t.name,
        'sort_order', t.sort_order,
        'capacity',   t.capacity,
        'count',      (select count(*) from public.battlepack_participants pt
                       where pt.team_id = t.id and not pt.waitlisted and pt.dropped_at is null),
        'members',    case when with_members then (
            select coalesce(jsonb_agg(jsonb_build_object('handle', coalesce(up.handle, g.name), 'faction', f.name)
                                      order by pt.joined_at), '[]'::jsonb)
            from public.battlepack_participants pt
            left join public.user_profiles up on up.id = pt.user_id
            left join public.battlepack_guests g on g.id = pt.user_id and g.pack_id = pt.pack_id
            left join public.game_factions f on f.id = pt.faction_id
            where pt.team_id = t.id and not pt.waitlisted
        ) else null end
    ) order by t.sort_order, t.name), '[]'::jsonb)
    from public.battlepack_teams t
    where t.pack_id = pack;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_teams_json(uuid, boolean) FROM public, anon, authenticated;

-- ── The public read: dropped by label, and which labels are walk-ins ────────
--
-- Identical to 20261206110000 except the NEW lines. `guests` is the list of
-- labels that are names rather than handles, behind the same switches as
-- the places those labels appear (matches, scores, dropped: scores_public;
-- team members: teams_public).

create or replace function public.battlepack_by_slug(lookup text)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(
    (
      select case
        when s.pack_id is null then
          jsonb_build_object('state', 'gone', 'display_slug', s.display_slug)

        when p.status <> 'published' then
          jsonb_build_object('state', 'withdrawn', 'display_slug', s.display_slug)

        else jsonb_build_object(
          'state',        'published',
          'display_slug', s.display_slug,
          'pack', jsonb_build_object(
            'id',               p.id,
            'name',             p.name,
            'game_id',          p.game_id,
            'location_id',      p.location_id,
            'host_location_id', p.host_location_id,
            'starts_on',        p.starts_on,
            'ends_on',          p.ends_on,
            'starts_at',        p.starts_at,
            'timeline',         p.timeline,
            'schedule_shape',   p.schedule_shape,
            'recurrence',       p.recurrence,
            'interval_weeks',   p.interval_weeks,
            'days_of_week',     p.days_of_week,
            'week_of_month',    p.week_of_month,
            'until_date',       p.until_date,
            'round_length_weeks', p.round_length_weeks,
            'format',           p.format,
            'event_style',       p.event_style,
            'description',      p.description,
            'banner_path',      p.banner_path,
            'banner_aspect',    p.banner_aspect,
            'status',           p.status,
            'slug',             p.slug,
            'team_mode',        p.team_mode,
            'signup_locked',    p.signup_locked,
            'teams_public',     p.teams_public,
            'registration_mode', p.registration_mode,
            'address_override',  p.address_override,
            'player_cap',        p.player_cap,
            'scores_public',     p.scores_public,
            'scoring_scheme',    p.scoring_scheme,
            'matches_arranged',  p.matches_arranged,
            'cut_round',         p.cut_round,
            'cut_top',           p.cut_top,
            'dropped_public',    p.dropped_public
          ),
          'game', (
            select jsonb_build_object('id', g.id, 'name', g.name, 'slug', g.slug,
                                      'icon', g.icon, 'image', g.image)
            from games g where g.id = p.game_id
          ),
          'venue', (
            select jsonb_build_object('id', l.id, 'name', l.name, 'address', l.address,
                                      'kind', l.kind, 'icon', l.icon)
            from locations l where l.id = p.location_id
          ),
          'host', (
            select jsonb_build_object('id', h.id, 'name', h.name, 'icon', h.icon)
            from locations h where h.id = p.host_location_id
          ),
          'creator', (
            select jsonb_build_object('name', coalesce(nullif(up.username, ''), nullif(up.handle, '')))
            from user_profiles up where up.id = p.owner_id
          ),
          'categories', coalesce((
            select jsonb_agg(jsonb_build_object(
              'pack_id',      c.pack_id,
              'category_key', c.category_key,
              'hidden',       c.hidden,
              'sort_order',   c.sort_order,
              'content',      c.content
            ))
            from battlepack_categories c where c.pack_id = p.id
          ), '[]'::jsonb),
          'going', (
            select count(*) from battlepack_participants pt
            where pt.pack_id = p.id and not pt.waitlisted and pt.dropped_at is null
          ),
          'waiting', (
            select count(*) from battlepack_participants pt where pt.pack_id = p.id and pt.waitlisted
          ),
          -- NEW: a walk-in's name where a handle would be.
          'dropped', case when p.scores_public then coalesce((
            select jsonb_agg(coalesce(up.handle, g.name) order by pt.dropped_at)
            from battlepack_participants pt
            left join user_profiles up on up.id = pt.user_id
            left join battlepack_guests g on g.id = pt.user_id and g.pack_id = pt.pack_id
            where pt.pack_id = p.id and pt.dropped_at is not null
          ), '[]'::jsonb) else '[]'::jsonb end,
          -- NEW: which labels are walk-ins, so readers draw them without the @.
          'guests', case when p.scores_public or p.teams_public then coalesce((
            select jsonb_agg(g.name order by g.name)
            from battlepack_guests g
            where g.pack_id = p.id
          ), '[]'::jsonb) else '[]'::jsonb end,
          'teams', public.battlepack_teams_json(p.id, p.teams_public),
          'factions', coalesce((
            select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name)
                             order by f.sort_order, f.name)
            from game_factions f where f.game_id = p.game_id
          ), '[]'::jsonb),
          'segments', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id',        sg.id,
              'pack_id',   sg.pack_id,
              'ordinal',   sg.ordinal,
              'starts_on', sg.starts_on,
              'ends_on',   sg.ends_on,
              'starts_at', sg.starts_at,
              'ends_at',   sg.ends_at,
              'label',     sg.label,
              'kind',      sg.kind
            ) order by sg.ordinal)
            from battlepack_schedule_segments sg where sg.pack_id = p.id
          ), '[]'::jsonb),
          'schedule', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id',               i.id,
              'pack_id',          i.pack_id,
              'segment_id',       i.segment_id,
              'ordinal',          i.ordinal,
              'kind',             i.kind,
              'label',            i.label,
              'duration_minutes', i.duration_minutes
            ) order by i.ordinal)
            from battlepack_schedule_items i where i.pack_id = p.id
          ), '[]'::jsonb),
          'scores', case when p.scores_public then public.battlepack_scores_json(p.id) else '[]'::jsonb end,
          'matches', case when p.scores_public then public.battlepack_matches_json(p.id) else '[]'::jsonb end
        )
      end
      from battlepack_slugs s
      left join battlepacks p on p.id = s.pack_id
      where s.slug = lower(trim(lookup))
    ),
    jsonb_build_object('state', 'unknown')
  );
$$;
