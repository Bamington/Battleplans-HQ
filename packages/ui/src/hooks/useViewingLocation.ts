/**
 * useViewingLocation — the store or club picked in the navbar's Viewing
 * selector, for the apps whose home screen has one.
 *
 * Kept per app in localStorage. '' means Your Profile, a real choice worth
 * keeping; nothing stored means nothing has ever been chosen, and opens on the
 * first store. A stored store they no longer administer falls back to the
 * first without overwriting the choice.
 *
 * BattlePlan has its own (useSelectedVenue), because its list includes the
 * places you only work at and three of its screens share the choice.
 */

import { useState } from 'react';
import { useAdminLocations } from './useAdminLocations';
import type { AdminLocation } from './useAdminLocations';
import type { AppSlug } from '../lib/currentApp';

export interface ViewingLocation {
  /** Everything they administer: the selector's options. Empty, no selector. */
  locations:  AdminLocation[];
  loading:    boolean;
  /** '' is Your Profile. */
  selectedId: string;
  selected:   AdminLocation | null;
  select:     (id: string) => void;
  /** Read the list again, after a profile is edited. */
  refetch:    () => void;
}

export function useViewingLocation(app: AppSlug, userId: string | null): ViewingLocation {
  const key = `${app}:selected-venue`;
  const { locations, loading, refetch } = useAdminLocations(userId);
  const [stored, setStored] = useState<string | null>(() => {
    try { return localStorage.getItem(key); } catch { return null; }
  });

  const selected = stored === '' ? null : locations.find(l => l.id === stored) ?? locations[0] ?? null;
  return {
    locations, loading, refetch, selected,
    selectedId: selected?.id ?? '',
    select: id => {
      setStored(id);
      try { localStorage.setItem(key, id); } catch { /* private mode / quota */ }
    },
  };
}
