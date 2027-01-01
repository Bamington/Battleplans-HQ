/**
 * useOpponents.ts — the signed-in user's list of people, shared by every app.
 *
 * Battleplan calls them opponents; BattleBench credits them as painters. Either
 * way it's one `opponents` table, so a friend who battles you and paints for
 * you is one entry.
 *
 * The list also offers your Friends. A friend you haven't picked before has no
 * opponents row yet: they appear as an id-less option carrying their user id,
 * and resolveOpponentIds() creates (or links) the row on save.
 */

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { findProfileByHandle, listFriends } from '../lib/friends';
import { disambiguatedName, escapeLike, sameName } from '../lib/opponentNames';

/** A person in the user's list. `id` is null for a friend not yet picked. */
export interface Opponent {
  id:            string | null;
  name:          string;
  /** The real account this person is, when known. */
  linkedUserId?: string | null;
  /** Their @username, without the "@", when linked to an account. */
  handle?:       string | null;
  /** True when they're currently one of your Friends. */
  isFriend?:     boolean;
  /** The last day you logged a battle against them (YYYY-MM-DD). */
  lastPlayed?:   string | null;
}

/** A picked person: an existing one (has id) or a name/account to create on save. */
export interface SelectedOpponent {
  id:            string | null;
  name:          string;
  /** Set when the pick is a real account, so the row is linked to it. */
  linkedUserId?: string | null;
  /** That account's @username, without the "@". */
  handle?:       string | null;
}

/** What typing an @username in the picker turned up. */
export type HandleLookup = { kind: 'found'; userId: string; handle: string } | { kind: 'self' } | { kind: 'none' };

/** Find the account behind a typed @username. Public identity only. */
export async function lookupOpponentHandle(handle: string): Promise<HandleLookup> {
  const [profile, { data: { session } }] = await Promise.all([
    findProfileByHandle(handle),
    supabase.auth.getSession(),
  ]);
  if (!profile) return { kind: 'none' };
  if (profile.id === session?.user?.id) return { kind: 'self' };
  return { kind: 'found', userId: profile.id, handle: profile.handle };
}

/** A friend's display name: their private name if set, else @handle. */
const friendName = (f: { username: string | null; handle: string }) => f.username?.trim() || `@${f.handle}`;

interface RosterRow {
  id: string;
  name: string;
  linked_user_id: string | null;
  battle_opponents: { battle: { date_played: string } | null }[] | null;
}

const lastPlayed = (r: RosterRow) =>
  (r.battle_opponents ?? []).map(b => b.battle?.date_played ?? '').sort().pop() || null;

/**
 * The signed-in user's people, by name, with Friends folded in: a friend
 * already linked to a row marks that row as a friend; any other friend is
 * added as an id-less option.
 */
export function useOpponents(userId: string | null) {
  const [opponents, setOpponents] = useState<Opponent[]>([]);
  const [loading, setLoading] = useState(true);

  const refetch = useCallback(async () => {
    if (!userId) { setOpponents([]); setLoading(false); return; }
    setLoading(true);
    const [{ data }, friends] = await Promise.all([
      supabase.from('opponents')
        .select('id, name, linked_user_id, battle_opponents(battle:battles(date_played))')
        .eq('user_id', userId).order('name'),
      listFriends().catch(() => []),
    ]);
    const rows = (data ?? []) as unknown as RosterRow[];
    const friendIds = new Set(friends.map(f => f.id));
    const linked = new Set(rows.map(r => r.linked_user_id).filter((id): id is string => !!id));

    // Someone linked who isn't a Friend: their @username comes from their
    // public profile, since the friends list doesn't carry them.
    const handles = new Map(friends.map(f => [f.id, f.handle]));
    const missing = [...linked].filter(id => !handles.has(id));
    if (missing.length) {
      const { data: profiles } = await supabase.from('public_profiles').select('id, handle').in('id', missing);
      for (const p of (profiles ?? []) as { id: string; handle: string }[]) handles.set(p.id, p.handle);
    }

    const list: Opponent[] = [
      ...rows.map(r => ({
        id: r.id, name: r.name, linkedUserId: r.linked_user_id,
        handle:     r.linked_user_id ? handles.get(r.linked_user_id) ?? null : null,
        isFriend:   !!r.linked_user_id && friendIds.has(r.linked_user_id),
        lastPlayed: lastPlayed(r),
      })),
      ...friends.filter(f => !linked.has(f.id)).map(f => ({
        id: null, name: friendName(f), linkedUserId: f.id, handle: f.handle, isFriend: true,
      })),
    ];
    list.sort((a, b) => a.name.localeCompare(b.name));
    setOpponents(list);
    setLoading(false);
  }, [userId]);

  useEffect(() => { refetch(); }, [refetch]);

  return { opponents, loading, refetch };
}

interface OpponentRow { id: string; linked_user_id: string | null }

/** The row in the user's list with this name, as the unique index sees it. */
async function findByName(userId: string, name: string): Promise<OpponentRow | null> {
  const { data } = await supabase
    .from('opponents').select('id, name, linked_user_id').eq('user_id', userId).ilike('name', escapeLike(name));
  return ((data ?? []) as (OpponentRow & { name: string })[]).find(r => sameName(r.name, name)) ?? null;
}

async function createOpponent(userId: string, name: string, linkedUserId: string | null): Promise<string | null> {
  const { data } = await supabase
    .from('opponents').insert({ user_id: userId, name, linked_user_id: linkedUserId }).select('id').single();
  return (data as { id: string } | null)?.id ?? null;
}

/** An account's row: by link, else by claiming an unlinked namesake, else new. */
async function resolveAccount(userId: string, name: string, linkedUserId: string, handle?: string | null): Promise<string | null> {
  const { data: byLink } = await supabase
    .from('opponents').select('id').eq('user_id', userId).eq('linked_user_id', linkedUserId).limit(1);
  if (byLink?.[0]) return byLink[0].id as string;

  const match = await findByName(userId, name);
  if (!match) return createOpponent(userId, name, linkedUserId);
  if (!match.linked_user_id) {
    await supabase.from('opponents').update({ linked_user_id: linkedUserId }).eq('id', match.id);
    return match.id;
  }

  // The name belongs to somebody else's account. Taking that row would credit
  // the wrong person, so this one is filed as "Dave (@dave)".
  let username = handle;
  if (!username) {
    const { data } = await supabase.from('public_profiles').select('handle').eq('id', linkedUserId).maybeSingle();
    username = (data as { handle: string } | null)?.handle;
  }
  return createOpponent(userId, disambiguatedName(name, username ?? 'unknown'), linkedUserId);
}

/**
 * Turn picked people into opponent ids, creating any new ones.
 *
 * Someone with an account is found by that account first; failing that, an
 * unlinked row with the same name is taken to be them and gets linked; a row
 * with their name but linked to ANOTHER account is left alone. A plain new name
 * is matched case-insensitively against the existing list (find-or-create), so
 * we never duplicate a person the unique index would reject anyway.
 */
export async function resolveOpponentIds(userId: string, selected: SelectedOpponent[]): Promise<string[]> {
  const ids: string[] = [];
  for (const s of selected) {
    if (s.id) { ids.push(s.id); continue; }
    const name = s.name.trim();
    if (!name) continue;
    const id = s.linkedUserId
      ? await resolveAccount(userId, name, s.linkedUserId, s.handle)
      : (await findByName(userId, name))?.id ?? await createOpponent(userId, name, null);
    if (id) ids.push(id);
  }
  return [...new Set(ids)];
}
