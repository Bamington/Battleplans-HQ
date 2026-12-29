/**
 * loadStore.ts — a store's or club's bookings and events, for its After Action
 * Report. Its admins can already read all of it, so no database change was
 * needed.
 *
 * It must be asked for by an admin: anybody can read their OWN bookings at a
 * store, and a regular's would otherwise come out as a report on the place.
 */

import { avatarUrl } from '../lib/avatars';
import { GAME_BANNERS } from '../lib/gameArt';
import { supabase } from '../lib/supabase';
import { STORE_MIN, buildStoreWrapped, type StoreBooking } from './buildStoreWrapped';
import { MIN, type WrappedEvent, type WrappedStory } from './buildWrapped';
import { everyRow } from './everyRow';
import { FIRST_YEAR, localDate } from './loadEvents';

interface BookingRow {
  date: string; user_id: string | null; user_name: string | null; timeslot_name: string | null;
  game: StoreBooking['game']; timeslot: { name: string } | null;
}
interface PackRow { id: string; name: string; starts_on: string; game_id: string | null; banner_path: string | null }

/** Held there, or run by them somewhere else. Drafts and events still to come are out. */
const packsOf = (locationId: string, year: number, columns: string) => supabase.from('battlepacks').select(columns)
  .or(`location_id.eq.${locationId},host_location_id.eq.${locationId}`).eq('status', 'published')
  .gte('starts_on', `${Math.max(year, FIRST_YEAR)}-01-01`).lte('starts_on', [`${year}-12-31`, localDate(new Date())].sort()[0]);

async function loadEvents(locationId: string, year: number): Promise<WrappedEvent[]> {
  const { data, error } = await packsOf(locationId, year, 'id, name, starts_on, game_id, banner_path').order('starts_on');
  if (error) throw error;
  const packs = data as unknown as PackRow[];
  if (!packs.length) return [];

  const gameIds = [...new Set(packs.flatMap(p => p.game_id ?? []))];
  const [seats, games] = await Promise.all([
    everyRow<{ pack_id: string; user_id: string }>((a, b) => supabase.from('battlepack_participants')
      .select('pack_id, user_id').in('pack_id', packs.map(p => p.id)).eq('waitlisted', false)
      .order('pack_id').order('user_id').range(a, b)),
    gameIds.length ? supabase.from('game_catalogue').select('id, name, slug').in('id', gameIds) : null,
  ]);
  if (games?.error) throw games.error;
  const byId = new Map((games?.data ?? []).map(g => [g.id as string, g as { id: string; name: string; slug: string }]));
  return packs.map(p => ({
    id: p.id, name: p.name, date: p.starts_on, entered: false, hosted: true, finish: null,
    game: (p.game_id && byId.get(p.game_id)) || null,
    banner: p.banner_path ? supabase.storage.from('pack-banners').getPublicUrl(p.banner_path).data.publicUrl : null,
    players: seats.filter(s => s.pack_id === p.id).map(s => s.user_id),
  }));
}

export async function loadStoreWrapped(locationId: string, year: number): Promise<WrappedStory | null> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in to see this report.');
  const place = await supabase.from('locations').select('name, icon, kind, admins').eq('id', locationId).maybeSingle();
  if (place.error) throw place.error;
  const admins = (place.data?.admins ?? []) as string[];
  if (!place.data || !(admins.includes(session.user.id) || (await supabase.rpc('is_platform_admin')).data)) {
    throw new Error('Only a store’s or club’s admins can open its report.');
  }

  const [rows, events, team] = await Promise.all([
    everyRow<BookingRow>((a, b) => supabase.from('bookings')
      .select('date, user_id, user_name, timeslot_name, game:game_catalogue(id, name, slug), timeslot:timeslots(name)')
      .eq('location_id', locationId).lte('date', `${year}-12-31`)
      .order('date').order('id').range(a, b)),
    loadEvents(locationId, year),
    // Organisers are in this table too, but they are players who run events.
    supabase.from('location_staff').select('user_id').eq('location_id', locationId).eq('role', 'staff'),
  ]);
  if (team.error) throw team.error;

  const ids = [...new Set(rows.filter(r => r.date.startsWith(`${year}-`)).flatMap(r => r.user_id ?? []))];
  const profiles: { id: string; handle: string | null; avatar_path: string | null }[] = [];
  // A big store has more customers than one address can carry.
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from('public_profiles').select('id, handle, avatar_path').in('id', ids.slice(i, i + 100));
    if (error) throw error;
    profiles.push(...(data as typeof profiles));
  }

  return buildStoreWrapped({
    year, events,
    // An icon can also be an emoji, which is no use at this size.
    store: { name: place.data.name, kind: place.data.kind, logo: place.data.icon?.startsWith('http') ? place.data.icon : null },
    bookings: rows.map(r => ({ date: r.date, userId: r.user_id, name: r.user_name, game: r.game, timeslot: r.timeslot_name ?? r.timeslot?.name ?? null })),
    staff: new Set([...admins, ...(team.data ?? []).map(s => s.user_id as string)]),
    accounts: new Map(profiles.map(p => [p.id, { handle: p.handle, avatarUrl: avatarUrl(p.avatar_path) }])),
    artOf: slug => GAME_BANNERS[slug] ?? null,
  });
}

/** Whether the year has enough for a report, without loading the whole of it. */
export async function hasStoreReport(locationId: string, year: number): Promise<boolean> {
  const [bookings, packs] = await Promise.all([
    supabase.from('bookings').select('id').eq('location_id', locationId)
      .gte('date', `${year}-01-01`).lte('date', `${year}-12-31`).limit(STORE_MIN.bookings),
    packsOf(locationId, year, 'id').limit(MIN.eventsAlone),
  ]);
  return (bookings.data?.length ?? 0) >= STORE_MIN.bookings || (packs.data?.length ?? 0) >= MIN.eventsAlone;
}
