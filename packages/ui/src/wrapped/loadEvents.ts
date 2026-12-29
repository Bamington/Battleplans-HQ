/**
 * loadEvents.ts — the BattlePack events one person entered or ran in a year,
 * for the After Action Report. Everything read is already theirs to read:
 *   - my_battlepacks() for the events themselves,
 *   - their own rows on the player lists, because somebody who runs an event
 *     AND plays in it is only "organising" in that function,
 *   - the player lists of events they run,
 *   - the public event page for a finish, so a result the organiser hasn't
 *     made public is never in a report.
 *
 * Left out: drafts, events that haven't started, and anything at a test venue.
 */

import { supabase } from '../lib/supabase';
import { losingKeys, placeOf, standings, winningKeys, type MatchLike, type Scheme, type ScoreStatus } from '../packs/standings';
import type { WrappedEvent } from './buildWrapped';
import { everyRow } from './everyRow';

/** BattlePack opened in 2026. Earlier events were added afterwards, as an archive. */
export const FIRST_YEAR = 2026;

interface PackRow {
  id: string; name: string; slug: string | null; status: string; game_id: string | null;
  location_id: string | null; host_location_id: string | null;
  starts_on: string | null; ends_on: string | null; until_date: string | null;
  banner_path: string | null; scores_public: boolean; cut_round: string | null;
}

interface MyPackRow { pack: PackRow; game_name: string | null; game_slug: string | null; relation: string }

/** "2026-12-28" where the user is. */
export const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function listEvents(userId: string, year: number) {
  if (year < FIRST_YEAR) return [];
  const [mine, playing] = await Promise.all([
    supabase.rpc('my_battlepacks'),
    supabase.from('battlepack_participants').select('pack_id').eq('user_id', userId).eq('waitlisted', false),
  ]);
  if (mine.error) throw mine.error;
  if (playing.error) throw playing.error;

  const today = localDate(new Date());
  const entered = new Set((playing.data ?? []).map(p => p.pack_id as string));
  const events = ((mine.data ?? []) as MyPackRow[])
    .filter(({ pack: p }) => p.status === 'published' && p.starts_on?.startsWith(`${year}-`) && p.starts_on <= today)
    .map(r => ({ ...r, entered: entered.has(r.pack.id), hosted: r.relation === 'organising' || r.relation === 'admin' }))
    .filter(r => r.entered || r.hosted);

  // Only the people attached to a test venue can see that it is one.
  const places = [...new Set(events.flatMap(r => [r.pack.location_id, r.pack.host_location_id]).filter((id): id is string => !!id))];
  if (!places.length) return events;
  const tests = await supabase.from('locations').select('id').in('id', places).eq('is_test', true);
  if (tests.error) throw tests.error;
  const isTest = new Set((tests.data ?? []).map(l => l.id as string));
  return events.filter(r => !isTest.has(r.pack.location_id ?? '') && !isTest.has(r.pack.host_location_id ?? ''));
}

/** How many events there are to report on, without loading their results. */
export const countEvents = async (userId: string, year: number) => (await listEvents(userId, year)).length;

interface PublicEvent {
  state: string;
  pack?: { scoring_scheme: Scheme | null };
  scores?: { handle: string; team_id: string | null; round_id: string; points: number; status: ScoreStatus }[];
  matches?: MatchLike[];
}

/**
 * Where they came, or null when there is no public result to go by. An event
 * that ended in a knockout is skipped: its table doesn't say who won.
 */
async function finishOf(pack: PackRow, handle: string): Promise<WrappedEvent['finish']> {
  const over = (pack.until_date ?? pack.ends_on ?? pack.starts_on!) < localDate(new Date());
  if (!pack.slug || !pack.scores_public || pack.cut_round || !over) return null;
  const { data, error } = await supabase.rpc('battlepack_by_slug', { lookup: pack.slug });
  const event = data as PublicEvent | null;
  // One slide's worth: without it the rest of the report still stands.
  if (error || event?.state !== 'published' || !event.scores?.length) return null;

  const scheme = event.pack?.scoring_scheme ?? null;
  const table = standings(event.scores, scheme ? event.matches ?? [] : undefined, scheme);
  const place = placeOf(table, handle, scheme);
  if (!place) return null;
  const record = table.find(r => r.handle === handle)!.record;
  const count = (keys: string[]) => keys.reduce((n, k) => n + (record?.[k] ?? 0), 0);
  const won = scheme ? count(winningKeys(scheme)) : 0, lost = scheme ? count(losingKeys(scheme)) : 0;
  const played = Object.values(record ?? {}).reduce((n, k) => n + k, 0);
  return { place, field: table.length, record: played ? { won, lost, drew: played - won - lost } : null };
}

export async function loadEvents(userId: string, handle: string | null, year: number): Promise<WrappedEvent[]> {
  const events = await listEvents(userId, year);
  const hosted = events.filter(r => r.hosted).map(r => r.pack.id);
  const [seats, finishes] = await Promise.all([
    hosted.length
      ? everyRow<{ pack_id: string; user_id: string }>((a, b) => supabase.from('battlepack_participants')
        .select('pack_id, user_id').in('pack_id', hosted).eq('waitlisted', false)
        .order('pack_id').order('user_id').range(a, b))
      : [],
    Promise.all(events.map(r => (r.entered && handle ? finishOf(r.pack, handle) : null))),
  ]);

  return events.map((r, i) => ({
    id: r.pack.id, name: r.pack.name, date: r.pack.starts_on!, entered: r.entered, hosted: r.hosted,
    game: r.pack.game_id && r.game_name ? { id: r.pack.game_id, name: r.game_name, slug: r.game_slug ?? '' } : null,
    banner: r.pack.banner_path ? supabase.storage.from('pack-banners').getPublicUrl(r.pack.banner_path).data.publicUrl : null,
    players: seats.filter(s => s.pack_id === r.pack.id).map(s => s.user_id),
    finish: finishes[i],
  }));
}
