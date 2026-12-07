-- ── The waitlist is a switch ───────────────────────────────────────────────
--
-- A cap has always come with a waitlist behind it: the first person past the
-- cap waits, and moves up by themselves when a place opens. Some events do
-- not want that — a one-table demo night with four seats is full at four,
-- and a list of people who might get in is a promise nobody can keep.
--
-- `waitlist_open` (default true, so every existing pack behaves as before)
-- says whether sign-ups past the cap wait or are refused. Only the READER's
-- own sign-up is affected: the organiser's add still goes straight to going,
-- and the organiser may still move somebody onto the waitlist by hand — the
-- switch is about what the event page offers, not what the roster can hold.
--
-- Additive: one column with a default, two functions re-stated with one more
-- line each.

ALTER TABLE public.battlepacks
    ADD COLUMN IF NOT EXISTS waitlist_open boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.battlepacks.waitlist_open IS
  'Whether a reader signing up past the cap joins the waitlist (true) or is refused as full (false). The organiser''s own adds and moves ignore it.';

-- ── Joining ──────────────────────────────────────────────────────────────────
--
-- As 20261206110000, plus: full, with the waitlist closed, is refused.

CREATE OR REPLACE FUNCTION public.battlepack_join(
    lookup text, faction uuid DEFAULT NULL, team uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    me      uuid := auth.uid();
    target  public.battlepacks%ROWTYPE;
    going   integer;
    waiting boolean := false;
BEGIN
    IF me IS NULL THEN
        RETURN false;
    END IF;

    SELECT p.* INTO target
    FROM public.battlepack_slugs s
    JOIN public.battlepacks p ON p.id = s.pack_id
    WHERE s.slug = lower(trim(lookup))
      AND p.status = 'published'
    FOR UPDATE OF p;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF target.registration_mode <> 'battlepack' THEN
        RAISE EXCEPTION 'This event does not take sign-ups on BattlePack.'
            USING ERRCODE = '42501';
    END IF;

    IF (faction IS NOT NULL OR team IS NOT NULL) AND target.signup_locked THEN
        RAISE EXCEPTION 'The organiser has locked choices for this event; you can still sign up and they will place you.'
            USING ERRCODE = '42501';
    END IF;

    -- Dropping out is not undone by signing up again.
    IF EXISTS (SELECT 1 FROM public.battlepack_participants pt
               WHERE pt.pack_id = target.id AND pt.user_id = me AND pt.dropped_at IS NOT NULL) THEN
        RAISE EXCEPTION 'You dropped out of this event. Ask the organiser to put you back in.'
            USING ERRCODE = '42501';
    END IF;

    IF EXISTS (SELECT 1 FROM public.battlepack_participants pt
               WHERE pt.pack_id = target.id AND pt.user_id = me) THEN
        RETURN true;
    END IF;

    IF target.player_cap IS NOT NULL THEN
        SELECT count(*) INTO going
        FROM public.battlepack_participants pt
        WHERE pt.pack_id = target.id AND NOT pt.waitlisted AND pt.dropped_at IS NULL;
        waiting := going >= target.player_cap;
        -- NEW: no waitlist means full is full.
        IF waiting AND NOT target.waitlist_open THEN
            RAISE EXCEPTION 'This event is full.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    PERFORM public.battlepack_check_choice(target.id, me, faction, team, NOT waiting);

    INSERT INTO public.battlepack_participants (pack_id, user_id, faction_id, team_id, waitlisted, waitlisted_at)
    VALUES (target.id, me, faction, team, waiting, CASE WHEN waiting THEN now() END);

    RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_join(text, uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_join(text, uuid, uuid) TO authenticated;

-- ── The public read ─────────────────────────────────────────────────────────
--
-- As 20261206120000, plus `waitlist_open` on the pack, so the event page can
-- say "Full" instead of offering a waitlist that does not exist.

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
            'waitlist_open',     p.waitlist_open,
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
