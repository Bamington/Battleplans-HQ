-- 20261207120000_battlepack_saves.sql
--
-- Two things for the personal view of BattlePack's home screen.
--
-- 1. SAVING AN EVENT. "I'm going" is a commitment the organiser can count;
--    Add to Calendar is private and silent. Neither is "I want to keep an eye
--    on this" — the event you might go to, the league a friend is in. A save
--    is that: a row that puts the event on YOUR list and tells the organiser
--    nothing. Like the calendar table it is written only through a function
--    that resolves the slug, so only a published pack can be saved.
--
-- 2. MY BATTLEPACKS. The home screen listed what RLS let you read — your
--    venue's packs — which is the store view. A reader who is merely going to
--    an event, or has saved one, cannot read its battlepacks row at all (the
--    public page goes through battlepack_by_slug). my_battlepacks() is the
--    personal list: every pack you are organising, are an admin of, are
--    going to or waiting for, or have saved — one row each, with the strongest
--    relation named, so the screen can say why it is there and where a tap
--    goes (the editor for the first two, the public page for the rest).
--
-- Purely additive. Idempotent.

-- ── The table ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.battlepack_saves (
    user_id  uuid NOT NULL REFERENCES auth.users (id)         ON DELETE CASCADE,
    pack_id  uuid NOT NULL REFERENCES public.battlepacks (id) ON DELETE CASCADE,
    saved_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, pack_id)
);

COMMENT ON TABLE public.battlepack_saves IS
    'A published pack somebody wants on their own My Battlepacks list without signing up. Private to them; the organiser is told nothing. Written only by battlepack_save(), removed by battlepack_unsave().';

CREATE INDEX IF NOT EXISTS battlepack_saves_pack_idx
    ON public.battlepack_saves (pack_id);

ALTER TABLE public.battlepack_saves ENABLE ROW LEVEL SECURITY;

-- Yours alone to read. No INSERT policy: writing goes through battlepack_save,
-- which resolves the pack from its public address. No DELETE policy either —
-- battlepack_unsave is the one door out, so both halves read the same way.
DROP POLICY IF EXISTS "Own saves are readable" ON public.battlepack_saves;
CREATE POLICY "Own saves are readable"
    ON public.battlepack_saves FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

REVOKE ALL ON public.battlepack_saves FROM anon;

-- ── Save / unsave ────────────────────────────────────────────────────────────
--
-- Both take the slug, like battlepack_join: the public page knows an address,
-- and the function decides what it points at. Both return a boolean rather
-- than raising: false means "signed out", which on a public page is a prompt
-- to sign in, not an error.
CREATE OR REPLACE FUNCTION public.battlepack_save(lookup text)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    target_id uuid;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN false;
    END IF;

    SELECT p.id INTO target_id
    FROM public.battlepack_slugs s
    JOIN public.battlepacks p ON p.id = s.pack_id
    WHERE s.slug = lower(trim(lookup))
      AND p.status = 'published';

    IF target_id IS NULL THEN
        RAISE EXCEPTION 'This event is not available to save.';
    END IF;

    INSERT INTO public.battlepack_saves (user_id, pack_id)
    VALUES (auth.uid(), target_id)
    ON CONFLICT DO NOTHING;

    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.battlepack_save(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_save(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.battlepack_unsave(lookup text)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN false;
    END IF;

    -- Any status: a save of a pack that has since been withdrawn can still be
    -- taken off the list.
    DELETE FROM public.battlepack_saves sv
    USING public.battlepack_slugs s
    WHERE s.slug = lower(trim(lookup))
      AND sv.pack_id = s.pack_id
      AND sv.user_id = auth.uid();

    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.battlepack_unsave(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_unsave(text) TO authenticated;

-- ── The personal list ────────────────────────────────────────────────────────
--
-- One object per pack:
--   pack       — the battlepacks row, whole, as listPacks() reads it
--   game_name / game_slug / game_icon — as the home screen shows beside it
--   relation   — organising | admin | going | waitlisted | saved, the
--                strongest that applies, in that order
--
-- The pack you own or administer comes back whatever its status: it is your
-- draft. The pack you are going to or have saved comes back only while it is
-- published — a withdrawn event on a reader's list would be a dead link with
-- a name on it. A dropped-out player is not listed by that row (they may
-- still have saved it).
--
-- SECURITY DEFINER because the whole point is to read battlepacks rows the
-- caller's RLS cannot see. Everything here is keyed on auth.uid(); a signed-out
-- caller gets an empty list.
CREATE OR REPLACE FUNCTION public.my_battlepacks()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH mine AS (
    SELECT p.id AS pack_id, 'organising' AS relation, 1 AS rank
    FROM public.battlepacks p
    WHERE p.owner_id = auth.uid()
    UNION ALL
    SELECT a.pack_id, 'admin', 2
    FROM public.battlepack_admins a
    WHERE a.user_id = auth.uid()
    UNION ALL
    SELECT pt.pack_id,
           CASE WHEN pt.waitlisted THEN 'waitlisted' ELSE 'going' END,
           CASE WHEN pt.waitlisted THEN 4 ELSE 3 END
    FROM public.battlepack_participants pt
    JOIN public.battlepacks p ON p.id = pt.pack_id
    WHERE pt.user_id = auth.uid()
      AND pt.dropped_at IS NULL
      AND p.status = 'published'
    UNION ALL
    SELECT sv.pack_id, 'saved', 5
    FROM public.battlepack_saves sv
    JOIN public.battlepacks p ON p.id = sv.pack_id
    WHERE sv.user_id = auth.uid()
      AND p.status = 'published'
  ),
  best AS (
    SELECT DISTINCT ON (pack_id) pack_id, relation
    FROM mine
    ORDER BY pack_id, rank
  )
  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'pack',      to_jsonb(p),
      'game_name', g.name,
      'game_slug', g.slug,
      'game_icon', g.icon,
      'relation',  b.relation
    )
    ORDER BY p.starts_on ASC NULLS LAST, p.created_at DESC
  ), '[]'::jsonb)
  FROM best b
  JOIN public.battlepacks p ON p.id = b.pack_id
  LEFT JOIN public.games g ON g.id = p.game_id
  WHERE auth.uid() IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.my_battlepacks() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.my_battlepacks() TO authenticated;

COMMENT ON FUNCTION public.my_battlepacks() IS
  'The caller''s personal My Battlepacks list: packs they own, administer, are going to or waiting for, or have saved — one each, with the strongest relation. Reads past battlepacks RLS on purpose; keyed on auth.uid() throughout.';
