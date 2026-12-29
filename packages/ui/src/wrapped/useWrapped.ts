/**
 * useWrapped.ts — load the signed-in user's battles, events and minis, and build their
 * story. Everything read here is already theirs to read, so no database change
 * was needed. Computed on every visit and never stored: a battle logged late is
 * in the story next time it opens.
 */

import { useCallback, useEffect, useState } from 'react';
import { modelCarouselImages, type ModelImageRow } from '../bench/types';
import { avatarUrl } from '../lib/avatars';
import { friendlyError } from '../lib/errors';
import { listFriends } from '../lib/friends';
import { supabase } from '../lib/supabase';
import { everyRow } from './everyRow';
import { loadEvents } from './loadEvents';
import { loadStoreWrapped } from './loadStore';
import { COMPARE_YEARS, buildWrapped, type WrappedBattle, type WrappedModel, type WrappedStory } from './buildWrapped';

interface GameRow { id: string; name: string; slug: string; supported: boolean }

interface BattleRow {
  id: number; result: WrappedBattle['result']; date_played: string;
  location_name: string | null; location_id: string | null;
  game: GameRow | null;
  battle_images: { image_path: string; is_primary: boolean; display_order: number | null }[] | null;
  battle_opponents: { opponent: { id: string; name: string; linked_user_id: string | null } | null }[] | null;
}

interface ModelRow {
  name: string;
  count: number; status: string; purchase_date: string | null; painted_date: string | null;
  painted_by_me: boolean; painted_for_id: string | null; is_favourite: boolean; image_path: string | null;
  game: GameRow | null;
  model_images: ModelImageRow[] | null;
}

const unique = (ids: (string | null | undefined)[]) => [...new Set(ids.filter((id): id is string => !!id))];

async function loadBattles(userId: string, from: string, to: string): Promise<WrappedBattle[]> {
  const rows = await everyRow<BattleRow>((a, b) => supabase.from('battles')
    // game_catalogue, not `games`: that table hides games BattleCards hasn't published.
    .select('id, result, date_played, location_name, location_id, game:game_catalogue(id, name, slug, supported), '
      + 'battle_images(image_path, is_primary, display_order), battle_opponents(opponent:opponents(id, name, linked_user_id))')
    .eq('user_id', userId).gte('date_played', from).lte('date_played', to)
    .order('id').range(a, b));

  const locationIds = unique(rows.map(r => r.location_id));
  const friendIds = unique(rows.flatMap(r => (r.battle_opponents ?? []).map(o => o.opponent?.linked_user_id)));
  const [locations, linked, friends] = await Promise.all([
    locationIds.length ? supabase.from('locations').select('id, icon').in('id', locationIds) : null,
    friendIds.length ? supabase.from('public_profiles').select('id, handle, avatar_path').in('id', friendIds) : null,
    listFriends().catch(() => []),
  ]);
  // Logos, usernames and faces are extras: without them the story still stands.
  const logos = new Map((locations?.data ?? []).map(l => [l.id as string, l.icon as string | null]));
  const accounts = new Map((linked?.data ?? []).map(p => [p.id as string, { handle: p.handle as string | null, avatarUrl: avatarUrl(p.avatar_path as string | null) }]));
  // An opponent typed in by hand is a friend when the names match, which is
  // also how one gets linked (resolveOpponentIds).
  const named = new Map(friends.map(f => [f.username?.trim().toLowerCase(), f]));
  const account = (o: { name: string; linked_user_id: string | null }) =>
    (o.linked_user_id ? accounts.get(o.linked_user_id) : named.get(o.name.trim().toLowerCase())) ?? null;

  return rows.map(r => {
    const logo = r.location_id ? logos.get(r.location_id) : null;
    return {
      id: r.id, result: r.result, date_played: r.date_played, location_name: r.location_name, game: r.game,
      // An icon can also be an emoji, which is no use at this size.
      locationLogo: logo?.startsWith('http') ? logo : null,
      opponents: (r.battle_opponents ?? []).flatMap(({ opponent: o }) =>
        o ? [{ id: o.id, name: o.name, handle: account(o)?.handle ?? null, avatarUrl: account(o)?.avatarUrl ?? null }] : []),
      photos: [...(r.battle_images ?? [])]
        .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || (a.display_order ?? 0) - (b.display_order ?? 0))
        .map(i => supabase.storage.from('battle-images').getPublicUrl(i.image_path).data.publicUrl),
    };
  });
}

async function loadModels(userId: string, from: string, to: string): Promise<WrappedModel[]> {
  const between = (column: string) => `and(${column}.gte.${from},${column}.lte.${to})`;
  const rows = await everyRow<ModelRow>((a, b) => supabase.from('models')
    .select('name, count, status, purchase_date, painted_date, painted_by_me, painted_for_id, is_favourite, image_path, '
      + 'game:game_catalogue(id, name, slug, supported), model_images(image_path, is_primary, display_order, is_progress)')
    .eq('user_id', userId).or(`${between('painted_date')},${between('purchase_date')}`)
    .order('id').range(a, b));

  return rows.map(r => ({
    name: r.name, count: r.count, painted: r.status === 'Painted', paintedDate: r.painted_date, purchaseDate: r.purchase_date,
    paintedByMe: r.painted_by_me, paintedForSomeoneElse: !!r.painted_for_id, favourite: r.is_favourite, game: r.game,
    // Finished photos only: a half-painted one isn't what this slide is for.
    photo: modelCarouselImages((r.model_images ?? []).filter(i => !i.is_progress), r.image_path)[0] ?? null,
  }));
}

export async function loadWrapped(year: number): Promise<WrappedStory | null> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in to see your year.');
  const userId = session.user.id;
  const from = `${year - COMPARE_YEARS}-01-01`, to = `${year}-12-31`;

  const profile = supabase.from('user_profiles').select('handle, avatar_path').eq('id', userId).maybeSingle().then(r => r.data);
  const [me, battles, events, models, undated] = await Promise.all([
    profile,
    loadBattles(userId, from, to),
    // By username, which is how a public results table lists its players.
    profile.then(p => loadEvents(userId, p?.handle ?? null, year)),
    loadModels(userId, from, to),
    supabase.from('models').select('id', { count: 'exact', head: true })
      .eq('user_id', userId).eq('status', 'Painted').eq('painted_by_me', true).is('painted_date', null),
  ]);

  return buildWrapped({
    year, battles, events, models, undated: undated.count ?? 0,
    person: { handle: me?.handle ?? null, avatarUrl: avatarUrl(me?.avatar_path) },
  });
}

/** `story` is null once loaded when there isn't enough in the year for one. With a `locationId` it is that store's or club's. */
export function useWrapped(year: number, locationId?: string) {
  const [state, setState] = useState<{ story: WrappedStory | null; loading: boolean; error: string | null }>({ story: null, loading: true, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState({ story: null, loading: true, error: null });
    (locationId ? loadStoreWrapped(locationId, year) : loadWrapped(year)).then(
      story => { if (!cancelled) setState({ story, loading: false, error: null }); },
      e => { if (!cancelled) setState({ story: null, loading: false, error: friendlyError(e, locationId ? 'Couldn’t load this report.' : 'Couldn’t load your year.') }); },
    );
    return () => { cancelled = true; };
  }, [year, locationId, attempt]);

  return { ...state, retry: useCallback(() => setAttempt(n => n + 1), []) };
}
