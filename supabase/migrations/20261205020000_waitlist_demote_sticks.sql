-- ── An organiser's move down sticks ────────────────────────────────────────
--
-- 20261205010000 promotes the waitlist after an organiser moves somebody
-- down, so the next person waiting takes the freed place. With nobody else
-- waiting and a place now free, that promotion put the SAME person straight
-- back — the organiser's move undone by the rule it triggered. The promotion
-- now skips whoever was just moved; they stay down until a place opens by
-- some other route, or the organiser moves them up by hand.

CREATE OR REPLACE FUNCTION public.battlepack_promote_waitlist(pack uuid, skip uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  cap   integer;
  going integer;
begin
  select p.player_cap into cap from public.battlepacks p where p.id = pack for update;
  if not found then
    return;
  end if;

  select count(*) into going
  from public.battlepack_participants pt
  where pt.pack_id = pack and not pt.waitlisted;

  update public.battlepack_participants pt
  set waitlisted = false, waitlisted_at = null
  where pt.pack_id = pack
    and pt.waitlisted
    and pt.user_id in (
      select w.user_id
      from public.battlepack_participants w
      where w.pack_id = pack and w.waitlisted
        and w.user_id is distinct from skip
      order by w.waitlisted_at nulls first, w.joined_at
      limit case when cap is null then null else greatest(cap - going, 0) end
    );
end;
$function$;

-- The one-argument shape is gone; the triggers call with one argument and
-- resolve to the default.
DROP FUNCTION IF EXISTS public.battlepack_promote_waitlist(uuid);

REVOKE ALL ON FUNCTION public.battlepack_promote_waitlist(uuid, uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.battlepack_set_waitlisted(pack uuid, target uuid, waiting boolean)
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

  update public.battlepack_participants pt
  set waitlisted    = waiting,
      waitlisted_at = case when waiting then now() else null end
  where pt.pack_id = pack and pt.user_id = target and pt.waitlisted <> waiting;

  if not found then
    return;
  end if;

  -- NEW: the person just moved down is skipped, so the move holds.
  if waiting then
    perform public.battlepack_promote_waitlist(pack, target);
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION public.battlepack_set_waitlisted(uuid, uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.battlepack_set_waitlisted(uuid, uuid, boolean) TO authenticated;
