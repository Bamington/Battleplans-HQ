-- ── battlepack_delete_match: the parameter shadowed the column ───────────────
--
-- 20261205040000 named the parameter `match_id` and then wrote
-- `sc.match_id = match_id`, which plpgsql refuses as ambiguous between the
-- battlepack_scores column and the parameter — so every delete from the form
-- failed with "Could not save that." Qualified with the function name, as
-- battlepack_set_match already does for `table_label`.

CREATE OR REPLACE FUNCTION public.battlepack_delete_match(pack uuid, match_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if auth.uid() is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.can_edit_battlepack(pack) then
    raise exception 'You cannot edit this event.' using errcode = '42501';
  end if;
  delete from public.battlepack_scores sc
  where sc.match_id = battlepack_delete_match.match_id and sc.pack_id = pack;
  delete from public.battlepack_matches m
  where m.id = battlepack_delete_match.match_id and m.pack_id = pack;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_delete_match(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_delete_match(uuid, uuid) TO authenticated;
