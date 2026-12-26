import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useImpersonatedRole } from '../lib/impersonation';

/**
 * May this user create a BattlePack event? null until known.
 *
 * Not the same as being able to open BattlePack: everybody can, to see the
 * events they are going to. Creating is for the people who run events, and
 * can_create_battlepacks() (20261227100000) is the one rule for who they are.
 *
 * If the question can't be answered this says yes. It only decides whether a
 * button shows; the database asks again on save, and taking an organiser's
 * button away over a dropped request is the worse mistake.
 */
export function useCanCreatePacks(): boolean | null {
  const [can, setCan] = useState<boolean | null>(null);
  const impersonated = useImpersonatedRole();

  useEffect(() => {
    let cancelled = false;
    supabase.rpc('can_create_battlepacks', { as_role: impersonated }).then(({ data, error }) => {
      if (!cancelled) setCan(error ? true : data === true);
    });
    return () => { cancelled = true; };
  }, [impersonated]);

  return can;
}
