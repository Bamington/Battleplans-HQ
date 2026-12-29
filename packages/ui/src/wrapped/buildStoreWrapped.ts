/**
 * buildStoreWrapped.ts — one store's (or club's) bookings and events in, its
 * After Action Report out. The store's side of buildWrapped.ts: no React, no
 * Supabase. Tests: apps/battlepack/src/lib/storeWrapped.test.ts.
 *
 * What is counted:
 *   - Tables BOOKED, like Store Stats. A cancelled booking no longer exists,
 *     and nothing records who didn't turn up.
 *   - Players are booking accounts. The store's own admins and staff aren't
 *     players: they book for walk-ins, so they'd top every list.
 *   - A regular is ranked by the DAYS they booked, not the tables. Someone who
 *     books five tables for a club night came in once.
 *   - "Other" isn't a game, and nor is a booking without one.
 *   - A first year that started part way through is only compared month for
 *     month, from its first full month.
 *   - Customers go by their username, as everyone does here (publicName).
 */

import {
  MIN, MONTHS, byMonth, monthOf, packChapter, plural, publicName, yearOf,
  type CompareRow, type SummaryStat, type Tally, type TypeBand, type WrappedEvent, type WrappedPerson, type WrappedSlideData, type WrappedStory,
} from './buildWrapped';

export interface StoreBooking {
  date: string;
  userId: string | null;
  /** Who it was booked for, as typed. */
  name: string | null;
  game: { id: string; name: string; slug: string } | null;
  timeslot: string | null;
}

export interface StoreWrappedInput {
  year: number;
  store: { name: string; logo: string | null; kind: string };
  /** Every booking up to the end of the year, earlier years included. */
  bookings: StoreBooking[];
  /** This year's, all marked `hosted`. */
  events: WrappedEvent[];
  /** Accounts that run the place. */
  staff: Set<string>;
  accounts: Map<string, { handle: string | null; avatarUrl: string | null }>;
  /** A game's banner, for slides with no photo of their own. */
  artOf: (slug: string) => string | null;
}

export interface Regular { name: string; avatarUrl: string | null; days: number }

export type StoreSlideData =
  | { kind: 'store-bookings'; chapter: 'Tables'; total: number; /** 12 months of 31 days. */ days: number[][]; open: number }
  | { kind: 'store-months'; chapter: 'Tables'; byMonth: number[]; /** The first month to show: the one it opened in. */ from: number }
  | { kind: 'store-weekdays'; chapter: 'Tables'; /** Monday first. */ days: number[]; timeslot: { name: string; count: number; of: number } | null }
  | { kind: 'store-biggest-day'; chapter: 'Tables'; date: string; tables: number; games: (string | null)[]; /** Other days as busy. */ ties: number }
  | { kind: 'store-games'; chapter: 'Tables'; games: Tally[]; different: number; tied: boolean }
  | { kind: 'store-compared'; chapter: 'Tables'; against: number; diff: number; /** "September to December", when it isn't the whole year. */ months: string | null;
      before: number; now: number; rows: CompareRow[] }
  | { kind: 'store-players'; chapter: 'Players'; total: number; returned: number; /** Null when there is no earlier year to go by. */ newcomers: number | null }
  | { kind: 'store-regulars'; chapter: 'Players'; people: Regular[] };

/** What a year needs before a slide, or the chapter, is worth showing. */
export const STORE_MIN = { bookings: 10, biggestDay: 4, games: 2, players: 5, regulars: 2, regularDays: 3 };

const MAX_REGULARS = 5;
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** 0 for Monday. Read as UTC both ways, so no time zone can move it. */
export const weekdayOf = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

const isGame = (b: StoreBooking) => !!b.game && b.game.slug !== 'other' && b.game.name !== 'Other';

function rank(keys: (string | null)[]): [key: string, count: number][] {
  const counts = new Map<string, number>();
  for (const key of keys) if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function gamesOf(bookings: StoreBooking[]): Tally[] {
  const played = bookings.filter(isGame);
  const byId = new Map(played.map(b => [b.game!.id, b.game!]));
  return rank(played.map(b => b.game!.id)).map(([id, count]) => ({ name: byId.get(id)!.name, slug: byId.get(id)!.slug, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

function tablesChapter(input: StoreWrappedInput) {
  const { year, staff } = input;
  const inYear = (y: number) => input.bookings.filter(b => yearOf(b.date) === y);
  const bookings = inYear(year);
  if (bookings.length < STORE_MIN.bookings) return null;

  const slides: StoreSlideData[] = [];
  const chapter = 'Tables' as const;
  const playersIn = (list: StoreBooking[]) => new Set(list.flatMap(b => (b.userId && !staff.has(b.userId) ? [b.userId] : [])));

  const perDay = rank(bookings.map(b => b.date));
  const days = Array.from({ length: 12 }, () => Array<number>(31).fill(0));
  for (const [date, count] of perDay) days[monthOf(date)][Number(date.slice(8, 10)) - 1] = count;
  slides.push({ kind: 'store-bookings', chapter, total: bookings.length, days, open: perDay.length });

  const months = byMonth(bookings, b => b.date, () => 1);
  if (months.filter(Boolean).length > 1) slides.push({ kind: 'store-months', chapter, byMonth: months, from: input.bookings.some(b => yearOf(b.date) < year) ? 0 : months.findIndex(Boolean) });

  const weekdays = Array<number>(7).fill(0);
  for (const b of bookings) weekdays[weekdayOf(b.date)] += 1;
  const slots = rank(bookings.map(b => b.timeslot));
  slides.push({
    kind: 'store-weekdays', chapter, days: weekdays,
    timeslot: slots.length > 1 && slots[0][1] > slots[1][1] ? { name: slots[0][0], count: slots[0][1], of: bookings.length } : null,
  });

  const [biggest, tables] = perDay[0];
  if (tables >= STORE_MIN.biggestDay) {
    slides.push({
      kind: 'store-biggest-day', chapter, date: biggest, tables, ties: perDay.filter(([, n]) => n === tables).length - 1,
      // The day's most booked game first, and tables without one last.
      games: gamesOf(bookings.filter(b => b.date === biggest)).flatMap(g => Array<string | null>(g.count).fill(g.slug ?? null)),
    });
  }

  const games = gamesOf(bookings);
  if (games.length >= STORE_MIN.games) {
    slides.push({ kind: 'store-games', chapter, games: games.slice(0, 5), different: games.length, tied: games[0].count === games[1].count });
  }

  const past = compare(input, inYear, playersIn);
  if (past) slides.push(past);

  // ── Who came ──
  const players = playersIn(bookings);
  const daysOf = new Map([...players].map(id => [id, new Set(bookings.filter(b => b.userId === id).map(b => b.date)).size]));
  const earlier = input.bookings.filter(b => yearOf(b.date) < year);
  if (players.size >= STORE_MIN.players) {
    const known = playersIn(earlier);
    slides.push({
      kind: 'store-players', chapter: 'Players', total: players.size,
      returned: [...daysOf.values()].filter(n => n > 1).length,
      newcomers: earlier.length >= STORE_MIN.bookings ? [...players].filter(id => !known.has(id)).length : null,
    });
  }
  const regulars = [...daysOf].filter(([, n]) => n >= STORE_MIN.regularDays)
    .map(([id, n]) => {
      const mine = bookings.filter(b => b.userId === id);
      const account = input.accounts.get(id);
      const typed = rank(mine.map(b => b.name?.trim() || null))[0]?.[0] ?? 'A regular';
      return { name: publicName({ name: typed, handle: account?.handle ?? null }), avatarUrl: account?.avatarUrl ?? null, days: n, tables: mine.length };
    })
    .sort((a, b) => b.days - a.days || b.tables - a.tables || a.name.localeCompare(b.name));
  if (regulars.length >= STORE_MIN.regulars) {
    slides.push({
      kind: 'store-regulars', chapter: 'Players',
      people: regulars.slice(0, MAX_REGULARS).map(({ name, avatarUrl, days: n }) => ({ name, avatarUrl, days: n })),
    });
  }

  return { slides, total: bookings.length, months, weekdays, games, players: players.size };
}

/** The year before, over the months the store was open in both. */
function compare(input: StoreWrappedInput, inYear: (y: number) => StoreBooking[], playersIn: (list: StoreBooking[]) => Set<string>): StoreSlideData | null {
  const against = input.year - 1;
  const first = input.bookings.map(b => b.date).sort()[0];
  // The month it opened is a part month, unless that was the first of it.
  const from = yearOf(first) < against ? 0 : yearOf(first) > against ? 12 : monthOf(first) + (first.endsWith('-01') ? 0 : 1);
  if (from > 11) return null;
  const inMonths = (y: number) => inYear(y).filter(b => monthOf(b.date) >= from);
  const before = inMonths(against), now = inMonths(input.year);
  if (before.length < STORE_MIN.bookings) return null;
  return {
    kind: 'store-compared', chapter: 'Tables', against, diff: now.length - before.length, before: before.length, now: now.length,
    months: from === 0 ? null : from === 11 ? 'December' : `${MONTHS[from]} to December`,
    rows: [
      { label: 'Players', before: String(playersIn(before).size), now: String(playersIn(now).size) },
      { label: 'Different games', before: String(gamesOf(before).length), now: String(gamesOf(now).length) },
    ],
  };
}

type Tables = NonNullable<ReturnType<typeof tablesChapter>>;
type Events = NonNullable<ReturnType<typeof packChapter>>;

/** The one at the top, or null when two share it. */
export function single(names: string[], counts: number[]): string | null {
  const best = Math.max(...counts);
  return best > 0 && counts.filter(n => n === best).length === 1 ? names[counts.indexOf(best)] : null;
}

function storeType(tables: Tables | null, events: Events | null): { name: string; line: string } {
  if (!tables) return { name: 'The Ringleader', line: `${events!.hosted} events in one year. Nobody can say there was nothing on.` };
  const { total, games } = tables;
  const played = games.reduce((n, g) => n + g.count, 0);
  if (total >= 300) return { name: 'The Headquarters', line: `${total.toLocaleString()} tables in one year. If there’s a game on, it’s probably at yours.` };
  if (events && events.hosted >= 12) return { name: 'The Arena', line: `${events.hosted} events in one year. People come to you to settle it.` };
  if (games[0] && games[0].count / played >= 0.6) return { name: 'The Stronghold', line: `Everyone knows where to go for a game of ${games[0].name}.` };
  if (games.length >= 8) return { name: 'The Open Table', line: `${games.length} different games in one year. Whatever it is, there’s room for it.` };
  return { name: 'The Local', line: 'A table, some terrain and a friendly face. That’s all anyone needs.' };
}

function tableStats({ total, months, weekdays, games, players }: Tables): SummaryStat[] {
  const day = single(WEEKDAYS, weekdays), month = single(MONTHS, months);
  const stats: (SummaryStat | false | null | undefined)[] = [
    { value: total.toLocaleString(), label: 'tables booked' },
    players > 0 && { value: `${players.toLocaleString()} ${plural(players, 'player', 'players')}`, label: 'through the door' },
    games[0] && { value: games[0].name, label: 'most booked', icon: games[0].slug, wide: true },
    !!day && { value: day, label: 'busiest day' },
    !!month && { value: month, label: 'busiest month' },
  ];
  return stats.filter((s): s is SummaryStat => !!s);
}

function eventStats({ hosted, seats, hostedGames }: Events, atVenue: boolean): SummaryStat[] {
  const stats: (SummaryStat | false)[] = [
    { value: String(hosted), label: `${plural(hosted, 'event', 'events')} ${atVenue ? 'hosted' : 'run'}` },
    seats > 0 && { value: `${seats.toLocaleString()} ${plural(seats, 'seat', 'seats')}`, label: 'filled' },
    !seats && hostedGames.length > 1 && { value: `${hostedGames.length} games`, label: 'on the bill' },
  ];
  return stats.filter((s): s is SummaryStat => !!s);
}

export function buildStoreWrapped(input: StoreWrappedInput): WrappedStory | null {
  const { year, store } = input;
  const atVenue = store.kind === 'venue';
  const person: WrappedPerson = { handle: null, avatarUrl: store.logo, name: store.name };
  const tables = tablesChapter(input);
  const all = packChapter({ year, person, battles: [], models: [], undated: 0, events: input.events });
  const events = all && (tables || all.hosted >= MIN.eventsAlone) ? all : null;
  if (!tables && !events) return null;

  const type = storeType(tables, events);
  const art = (tables?.games ?? events!.hostedGames).flatMap(g => (g.slug && input.artOf(g.slug)) || []);
  const bands: TypeBand[] = ([
    tables && { value: tables.total, label: 'tables booked', tone: 'plan', photo: art[0] ?? null },
    tables && { value: tables.players, label: plural(tables.players, 'player', 'players'), tone: 'planDark', photo: art[1] ?? null },
    events && { value: events.hosted, label: `${plural(events.hosted, 'event', 'events')} ${atVenue ? 'hosted' : 'run'}`, tone: 'pack', photo: events.photos[0] ?? art[2] ?? null },
    events && !tables && { value: events.seats, label: plural(events.seats, 'seat filled', 'seats filled'), tone: 'packLight', photo: events.photos[1] ?? null },
    !(tables && events) && { value: (tables?.games ?? events!.hostedGames).length, label: 'different games', tone: tables ? 'planLight' : 'packDark', photo: (tables ? art[2] : events!.photos[2]) ?? null },
  ] as (TypeBand | null | false)[]).filter((b): b is TypeBand => !!b && b.value > 0);
  const photos = [...new Set([...(events?.photos ?? []), ...art])].slice(0, 3);

  const slides: WrappedSlideData[] = [
    { kind: 'cover', chapter: 'Opening', person, painterOnly: false, line: atVenue ? 'Your year behind the counter' : 'Your year, all together' },
    ...(tables?.slides ?? []),
    ...(events?.slides ?? []).map(s => (s.kind === 'hosted' || s.kind === 'posters' ? { ...s, chapter: 'Events' as const, atVenue } : s)),
    { kind: 'type', chapter: 'Summary', person, ...type, bands },
    {
      kind: 'summary', chapter: 'Summary', person, type: type.name, bench: null,
      plan: tables && tableStats(tables), pack: events && eventStats(events, atVenue), photos: photos.length === 3 ? photos : [],
    },
  ];
  return { year, undated: 0, slides };
}
