-- ── How people register, and where the event actually is ────────────────────
--
-- REGISTRATION MODE. Until now every published pack collected sign-ups: the
-- "I'm going" button was on every event page whether the organiser wanted a
-- roster or not, and an event that registers people on Best Coast Pairings
-- had two doors. The organiser now says which of three it is:
--
--   none        no registration at all — a walk-up, a club night, an archive
--   link        the old shape: a Registration section with prose and a link out
--   battlepack  sign-ups taken here: the button, the roster, factions, teams
--
-- Only `battlepack` takes a self-service sign-up; `battlepack_join` refuses
-- the other two. The organiser's own add (battlepack_add_participant) is left
-- alone: putting down the people who said yes in the shop is useful whichever
-- way the public registers.
--
-- ADDRESS OVERRIDE. A pack at a venue shows the venue's address; one with no
-- venue shows nothing. Neither is always right — "the back hall, enter via
-- Smith St", or a club-run event in a park. The override is a line of text on
-- the pack that stands in for the venue's address on this event's page only.
-- It never writes to `locations`: the venue's own record belongs to BattlePlan
-- and every other event held there.

ALTER TABLE public.battlepacks
    ADD COLUMN IF NOT EXISTS registration_mode text NOT NULL DEFAULT 'none'
        CHECK (registration_mode IN ('none', 'link', 'battlepack')),
    ADD COLUMN IF NOT EXISTS address_override text;

COMMENT ON COLUMN public.battlepacks.registration_mode IS
  'none: no sign-up. link: a Registration section that sends people elsewhere. battlepack: sign-ups taken on the event page (the I''m going button, the roster, factions and teams).';
COMMENT ON COLUMN public.battlepacks.address_override IS
  'Shown in place of the venue''s address on this event''s page. Null means the venue''s own. Never written back to locations.';

-- ── Backfill ────────────────────────────────────────────────────────────────
--
-- Every published pack has been offering the button, so the only honest
-- answer for a pack somebody has already joined is `battlepack`: taking the
-- button away would strand the people on its roster. A pack whose organiser
-- had written a Registration section is doing it the old way. Everything
-- else — the 91 archive packs included — asked for nothing and gets `none`.
UPDATE public.battlepacks p
SET registration_mode = CASE
    WHEN EXISTS (SELECT 1 FROM public.battlepack_participants x WHERE x.pack_id = p.id)
        THEN 'battlepack'
    WHEN EXISTS (
        SELECT 1 FROM public.battlepack_categories c
        WHERE c.pack_id = p.id AND c.category_key = 'registration' AND NOT c.hidden
    )
        THEN 'link'
    ELSE 'none'
END;

-- ── Joining respects the mode ───────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.battlepack_join(
    lookup text, faction uuid DEFAULT NULL, team uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    me     uuid := auth.uid();
    target public.battlepacks%ROWTYPE;
BEGIN
    IF me IS NULL THEN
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

    -- NEW: the page only shows the button in this mode, so reaching here any
    -- other way is a stale tab or a hand-made call. Refused, not ignored.
    IF target.registration_mode <> 'battlepack' THEN
        RAISE EXCEPTION 'This event does not take sign-ups on BattlePack.'
            USING ERRCODE = '42501';
    END IF;

    IF (faction IS NOT NULL OR team IS NOT NULL) AND target.signup_locked THEN
        RAISE EXCEPTION 'The organiser has locked choices for this event; you can still sign up and they will place you.'
            USING ERRCODE = '42501';
    END IF;

    PERFORM public.battlepack_check_choice(target.id, me, faction, team, true);

    INSERT INTO public.battlepack_participants (pack_id, user_id, faction_id, team_id)
    VALUES (target.id, me, faction, team)
    ON CONFLICT (pack_id, user_id) DO NOTHING;

    RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_join(text, uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_join(text, uuid, uuid) TO authenticated;

-- ── The public read carries both ────────────────────────────────────────────
--
-- Recreated in full: the function is one `select`, so there is no adding a
-- key to it without restating the rest. Identical to 20261204000000 except
-- for the two NEW lines.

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
            'description',      p.description,
            'banner_path',      p.banner_path,
            'banner_aspect',    p.banner_aspect,
            'status',           p.status,
            'slug',             p.slug,
            'team_mode',        p.team_mode,
            'signup_locked',    p.signup_locked,
            'teams_public',     p.teams_public,
            -- NEW: whether the page takes sign-ups, and where it says it is.
            'registration_mode', p.registration_mode,
            'address_override',  p.address_override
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
            select count(*) from battlepack_participants pt where pt.pack_id = p.id
          ),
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
          ), '[]'::jsonb)
        )
      end
      from battlepack_slugs s
      left join battlepacks p on p.id = s.pack_id
      where s.slug = lower(trim(lookup))
    ),
    jsonb_build_object('state', 'unknown')
  );
$$;
