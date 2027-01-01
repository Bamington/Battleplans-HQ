-- ============================================================
-- collection_imports: bring in a whole collection at once (BattleBench)
--
-- Someone pastes a list or drops a spreadsheet; the collection-import Edge
-- Function has Claude read it into draft items; they answer questions about
-- what's missing, check the list, and add it.
--
--   collection_imports        — one row per import. `draft` holds the items
--                               while they're being checked (so a big import
--                               can be finished later) and is kept afterwards.
--                               Shape: ImportDraft in
--                               apps/battlebox/src/lib/collectionImport.ts.
--   collection_imports_usage  — lines read per user per day, for the daily
--                               cap. Counted in lines, because that is what
--                               a read costs.
--   models / boxes .import_id — which import made a row, so the whole import
--                               can be undone.
--
-- Adding and undoing are one function each, so a failure part way through
-- leaves nothing half-added. Both run as the caller: the owner policies on
-- models, boxes and model_boxes are the gate.
--
-- Purely additive.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.collection_imports (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE CASCADE,
    -- The file's name, or the first line of what was pasted.
    title      text NOT NULL DEFAULT 'Pasted list',
    status     text NOT NULL DEFAULT 'draft',
    draft      jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    added_at   timestamptz,
    CONSTRAINT collection_imports_status_check CHECK (status IN ('draft', 'added', 'undone')),
    CONSTRAINT collection_imports_title_len CHECK (char_length(title) <= 200)
);

CREATE INDEX IF NOT EXISTS collection_imports_user_idx
    ON public.collection_imports (user_id, status, updated_at DESC);

DROP TRIGGER IF EXISTS collection_imports_set_updated_at ON public.collection_imports;
CREATE TRIGGER collection_imports_set_updated_at
    BEFORE UPDATE ON public.collection_imports
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.collection_imports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners manage their imports"
    ON public.collection_imports
    FOR ALL TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_imports TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_imports TO service_role;

ALTER TABLE public.models
    ADD COLUMN IF NOT EXISTS import_id uuid REFERENCES public.collection_imports (id) ON DELETE SET NULL;
ALTER TABLE public.boxes
    ADD COLUMN IF NOT EXISTS import_id uuid REFERENCES public.collection_imports (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS models_import_id_idx ON public.models (import_id) WHERE import_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS boxes_import_id_idx  ON public.boxes  (import_id) WHERE import_id IS NOT NULL;

-- ── Daily cap ────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.collection_imports_usage (
    user_id uuid    NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
    day     date    NOT NULL,
    lines   integer NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, day)
);

ALTER TABLE public.collection_imports_usage ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_imports_usage TO service_role;

-- Take some lines from a user's allowance for today, atomically; false when
-- they don't have that many left. Same idea as box_contents_take.
CREATE OR REPLACE FUNCTION public.collection_import_take(p_user uuid, p_lines integer, p_limit integer)
RETURNS boolean
LANGUAGE sql
AS $$
    WITH taken AS (
        INSERT INTO public.collection_imports_usage AS u (user_id, day, lines)
        SELECT p_user, (now() AT TIME ZONE 'utc')::date, p_lines
         WHERE p_lines > 0 AND p_lines <= p_limit
        ON CONFLICT (user_id, day) DO UPDATE
            SET lines = u.lines + EXCLUDED.lines
            WHERE u.lines + EXCLUDED.lines <= p_limit
        RETURNING 1
    )
    SELECT EXISTS (SELECT 1 FROM taken);
$$;

REVOKE ALL ON FUNCTION public.collection_import_take(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.collection_import_take(uuid, integer, integer) TO service_role;

-- ── Add ──────────────────────────────────────────────────────────────────────

-- p_boxes:  [{ key, name, type, game_id, purchase_date }] — boxes to create.
-- p_models: [{ name, game_id, count, status, purchase_date, painted_date,
--              box_key | box_id }] — box_key names one of p_boxes, box_id one
--              the user already had.
-- Returns { models, boxes: [{ id, key }] }.
CREATE OR REPLACE FUNCTION public.add_collection_import(p_import uuid, p_boxes jsonb, p_models jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public
AS $$
DECLARE
    v_user   uuid := auth.uid();
    v_status text;
    v_row    jsonb;
    v_id     uuid;
    v_box    uuid;
    v_boxes  jsonb := '{}'::jsonb;
    v_models integer := 0;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Sign in to add your collection.';
    END IF;

    -- Locked, so a double tap can't add everything twice.
    SELECT status INTO v_status FROM collection_imports
     WHERE id = p_import AND user_id = v_user FOR UPDATE;
    IF v_status IS NULL THEN
        RAISE EXCEPTION 'We couldn’t find that import.';
    ELSIF v_status <> 'draft' THEN
        RAISE EXCEPTION 'This import has already been added.';
    END IF;

    FOR v_row IN SELECT * FROM jsonb_array_elements(coalesce(p_boxes, '[]'::jsonb)) LOOP
        INSERT INTO boxes (user_id, name, type, game_id, purchase_date, import_id)
        VALUES (v_user, v_row->>'name', v_row->>'type', (v_row->>'game_id')::uuid,
                (v_row->>'purchase_date')::date, p_import)
        RETURNING id INTO v_id;
        v_boxes := v_boxes || jsonb_build_object(v_row->>'key', v_id);
    END LOOP;

    FOR v_row IN SELECT * FROM jsonb_array_elements(coalesce(p_models, '[]'::jsonb)) LOOP
        INSERT INTO models (user_id, name, game_id, count, status, purchase_date, painted_date, import_id)
        VALUES (v_user, v_row->>'name', (v_row->>'game_id')::uuid, (v_row->>'count')::integer,
                v_row->>'status', (v_row->>'purchase_date')::date, (v_row->>'painted_date')::date, p_import)
        RETURNING id INTO v_id;
        v_models := v_models + 1;

        v_box := coalesce((v_boxes->>(v_row->>'box_key'))::uuid, (v_row->>'box_id')::uuid);
        -- A box deleted since the draft was made is skipped; the model still lands.
        IF v_box IS NOT NULL AND EXISTS (SELECT 1 FROM boxes b WHERE b.id = v_box AND b.user_id = v_user) THEN
            INSERT INTO model_boxes (model_id, box_id) VALUES (v_id, v_box);
        END IF;
    END LOOP;

    UPDATE collection_imports SET status = 'added', added_at = now() WHERE id = p_import;

    RETURN jsonb_build_object(
        'models', v_models,
        'boxes', (SELECT coalesce(jsonb_agg(jsonb_build_object('key', key, 'id', value)), '[]'::jsonb)
                    FROM jsonb_each_text(v_boxes)));
END;
$$;

REVOKE ALL ON FUNCTION public.add_collection_import(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_collection_import(uuid, jsonb, jsonb) TO authenticated;

-- ── Undo ─────────────────────────────────────────────────────────────────────

-- Deletes every model and box the import made that is still there. Models that
-- were filed into one of its boxes from elsewhere are left alone.
CREATE OR REPLACE FUNCTION public.undo_collection_import(p_import uuid)
RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public
AS $$
DECLARE
    v_user   uuid := auth.uid();
    v_status text;
BEGIN
    SELECT status INTO v_status FROM collection_imports
     WHERE id = p_import AND user_id = v_user FOR UPDATE;
    IF v_status IS NULL THEN
        RAISE EXCEPTION 'We couldn’t find that import.';
    ELSIF v_status <> 'added' THEN
        RAISE EXCEPTION 'There’s nothing to undo for this import.';
    END IF;

    DELETE FROM models WHERE import_id = p_import AND user_id = v_user;
    DELETE FROM boxes  WHERE import_id = p_import AND user_id = v_user;
    UPDATE collection_imports SET status = 'undone' WHERE id = p_import;
END;
$$;

REVOKE ALL ON FUNCTION public.undo_collection_import(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.undo_collection_import(uuid) TO authenticated;
