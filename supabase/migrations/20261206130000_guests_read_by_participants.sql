-- A participant reads every match on their event (20261205040000), so they
-- may read the names of the walk-ins seated in them: the public page's
-- "Your matches" box names an opponent from a match row's id, and a walk-in's
-- id is not in public_profiles. Same shape as the matches policy.

DROP POLICY IF EXISTS "Pack editors read walk-ins" ON public.battlepack_guests;
DROP POLICY IF EXISTS "Editors and participants read walk-ins" ON public.battlepack_guests;
CREATE POLICY "Editors and participants read walk-ins"
    ON public.battlepack_guests FOR SELECT TO authenticated
    USING (
      public.can_edit_battlepack(pack_id)
      or exists (
        select 1 from public.battlepack_participants pt
        where pt.pack_id = battlepack_guests.pack_id and pt.user_id = auth.uid()
      )
    );
