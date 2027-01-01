-- ============================================================
-- Photos in a collection import (BattleBench)
--
-- An import can now be read from photos, and a photo can be the cover of what
-- it shows. add_collection_import takes an optional `photo` on each box and
-- model: the object's key in the model-images bucket. Covers are added in the
-- same transaction as the rows, so an import is still all or nothing.
--
-- Same signature, and a call without photos does exactly what it did, so the
-- deployed app is unaffected.
-- ============================================================

-- p_boxes:  [{ key, name, type, game_id, purchase_date, photo? }]
-- p_models: [{ name, game_id, count, status, purchase_date, painted_date,
--              box_key | box_id, photo? }]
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

    -- A photo is an object in the caller's own folder of model-images.
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(p_boxes, '[]'::jsonb) || coalesce(p_models, '[]'::jsonb)) r
                WHERE r->>'photo' IS NOT NULL AND NOT starts_with(r->>'photo', v_user::text || '/')) THEN
        RAISE EXCEPTION 'We couldn’t use one of those photos. Turn it off as a cover and try again.';
    END IF;

    FOR v_row IN SELECT * FROM jsonb_array_elements(coalesce(p_boxes, '[]'::jsonb)) LOOP
        INSERT INTO boxes (user_id, name, type, game_id, purchase_date, import_id)
        VALUES (v_user, v_row->>'name', v_row->>'type', (v_row->>'game_id')::uuid,
                (v_row->>'purchase_date')::date, p_import)
        RETURNING id INTO v_id;
        v_boxes := v_boxes || jsonb_build_object(v_row->>'key', v_id);
        IF v_row->>'photo' IS NOT NULL THEN
            INSERT INTO box_images (box_id, image_path, user_id, is_primary, source)
            VALUES (v_id, v_row->>'photo', v_user, true, 'upload');
        END IF;
    END LOOP;

    FOR v_row IN SELECT * FROM jsonb_array_elements(coalesce(p_models, '[]'::jsonb)) LOOP
        INSERT INTO models (user_id, name, game_id, count, status, purchase_date, painted_date, import_id)
        VALUES (v_user, v_row->>'name', (v_row->>'game_id')::uuid, (v_row->>'count')::integer,
                v_row->>'status', (v_row->>'purchase_date')::date, (v_row->>'painted_date')::date, p_import)
        RETURNING id INTO v_id;
        v_models := v_models + 1;
        IF v_row->>'photo' IS NOT NULL THEN
            INSERT INTO model_images (model_id, image_path, user_id, is_primary, source)
            VALUES (v_id, v_row->>'photo', v_user, true, 'upload');
        END IF;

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
