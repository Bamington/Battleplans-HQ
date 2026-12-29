/**
 * wrappedSamples.ts — made-up years for the gallery, put through the real
 * buildWrapped so a sample can only show what a real person could get. Photos
 * are bundled game banners.
 */

import { GAME_BANNERS } from '../lib/gameArt';
import { buildStoreWrapped, type StoreBooking, type StoreWrappedInput } from '../wrapped/buildStoreWrapped';
import { buildWrapped, type WrappedBattle, type WrappedEvent, type WrappedInput, type WrappedModel, type WrappedStory } from '../wrapped/buildWrapped';

const YEAR = 2026;
const PHOTOS = Object.values(GAME_BANNERS);
const photo = (n: number) => PHOTOS[(n * 7) % PHOTOS.length];
const person = { handle: 'yourname', avatarUrl: null };

const game = (name: string, slug: string) => ({ id: slug, name, slug, supported: true });
const GAMES = [
  game('Blood Bowl', 'blood-bowl'), game('Kill Team', 'kill-team'), game('Bolt Action', 'bolt-action'),
  game('Frostgrave', 'frostgrave'), game('Infinity', 'infinity'), game('Halo Flashpoint', 'halo-flashpoint'),
];
const PEOPLE = ['Sam', 'Alex', 'Robin'].map((name, i) => ({ id: name, name: `${name} Example`, handle: i === 1 ? null : name.toLowerCase(), avatarUrl: null }));
const PLACES = ['Dice & Dragons', 'The Back Room', 'Corner Hobbies', 'Town Hall'];

const date = (year: number, i: number, of: number) => {
  const month = Math.floor((i / of) * 12), day = 1 + ((i * 11) % 28);
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};
/** Lands on the low numbers most, so the first of a list comes out on top. */
const lean = (i: number, length: number) => Math.min((i * 5) % 9 % length, (i * 7) % 11 % length);

const battles = (year: number, n: number): WrappedBattle[] => Array.from({ length: n }, (_, i) => ({
  id: year * 1000 + i, date_played: date(year, i, n),
  result: i % 9 === 4 ? 'drew' : (i * 3) % 7 < 4 ? 'won' : 'lost',
  game: GAMES[lean(i, GAMES.length)], opponents: [PEOPLE[lean(i, PEOPLE.length)]],
  location_name: i % 6 === 5 ? null : PLACES[lean(i, PLACES.length)], locationLogo: null,
  photos: i % 3 === 0 ? [photo(i), photo(i + 1)] : [],
}));

const models = (year: number, rows: number, extra: Partial<WrappedModel> = {}): WrappedModel[] => Array.from({ length: rows }, (_, i) => ({
  name: ['Blitzer', 'Intercessor Squad', 'Tank Commander', 'Battle Sister'][i % 4], count: 1 + ((i * 5) % 6), painted: true, paintedDate: date(year, i, rows), purchaseDate: i % 4 ? date(year, i, rows) : null,
  paintedByMe: true, paintedForSomeoneElse: false, favourite: i % 5 === 0,
  game: GAMES[lean(i, GAMES.length)], photo: i % 2 ? null : photo(i + 3), ...extra,
}));

const EVENTS = ['Winter Skirmish', 'Autumn Muster', 'Bowl Cup', 'New Recruits Day', 'The Long Table', 'Paint and Pizza Night'];

/** `signUps` false is somebody whose events took names somewhere else. */
const events = (n: number, { runs, signUps = true, enters = true }: { runs: number; signUps?: boolean; enters?: boolean }): WrappedEvent[] => Array.from({ length: n }, (_, i) => {
  const hosted = i % n < runs, entered = enters && (!hosted || i % 3 === 0);
  return {
    id: `event-${i}`, name: EVENTS[i % EVENTS.length], date: date(YEAR, i, n), game: GAMES[lean(i, GAMES.length)],
    banner: i % 5 === 4 ? null : photo(i + 5), entered, hosted,
    players: hosted && signUps ? Array.from({ length: 9 + ((i * 7) % 17) }, (_, p) => `player-${(p * 3 + i * 5) % 48}`) : [],
    finish: entered ? { place: 3 + ((i * 5) % 9), field: 24, record: { won: 3, lost: 1, drew: i % 2 } } : null,
  };
});

const LONG = 'Bartholomew Featherstonehaugh-Cholmondeley the Third of Sussex';
const LONG_GAME = { id: 'long', name: 'Conquest: The Last Argument of Kings', slug: 'no-such-game', supported: true };

const story = (input: Partial<WrappedInput>): WrappedStory =>
  buildWrapped({ year: YEAR, person, battles: [], events: [], models: [], undated: 0, ...input })!;

/** Thursdays and weekends are busiest, and a few people do most of the booking. */
const bookings = (year: number, n: number, players: number, over: Partial<StoreBooking> = {}): StoreBooking[] => Array.from({ length: n }, (_, i) => {
  const day = [3, 3, 5, 6, 3, 2, 5, 6, 4][i % 9];
  const start = Date.UTC(year, 0, 1 + Math.floor((i / n) * 51) * 7);
  const date = new Date(start + ((day - ((new Date(start).getUTCDay() + 6) % 7) + 7) % 7) * 864e5).toISOString().slice(0, 10);
  return {
    date, userId: `player-${i % 3 ? Math.min((i * 7) % players, (i * 11) % players) : i % 6}`, name: 'Sam Example',
    game: i % 9 === 8 ? null : GAMES[lean(i, GAMES.length)], timeslot: ['Evening', 'Afternoon', 'Evening', 'Morning'][i % 4], ...over,
  };
});
const REGULARS = ['sam', 'alex', 'robin', 'jo', 'casey', 'morgan', 'riley', 'drew'];
const store = (input: Partial<StoreWrappedInput>): WrappedStory => buildStoreWrapped({
  year: YEAR, store: { name: 'Dice & Dragons', logo: null, kind: 'venue' }, bookings: [], events: [], staff: new Set(),
  accounts: new Map(REGULARS.map((handle, i) => [`player-${i}`, { handle, avatarUrl: null }])), artOf: slug => GAME_BANNERS[slug] ?? null, ...input,
})!;

export const WRAPPED_SAMPLES: Record<string, WrappedStory> = {
  'Battles, events and painting': story({
    battles: [...battles(2023, 18), ...battles(2024, 31), ...battles(2025, 39), ...battles(YEAR, 47)],
    events: events(9, { runs: 4 }),
    models: [...models(2023, 20), ...models(2024, 38), ...models(2025, 30), ...models(YEAR, 41)],
    undated: 7,
  }),
  'Battles only': story({ battles: battles(YEAR, 24) }),
  'Painting only': story({ models: models(YEAR, 6) }),
  'Playing in events only': story({ events: events(5, { runs: 0 }) }),
  'Running events only': story({ events: events(17, { runs: 17, signUps: false, enters: false }) }),
  'Battles and events': story({ battles: battles(YEAR, 24), events: events(3, { runs: 0 }) }),
  'Just enough': story({
    events: events(1, { runs: 0 }).map(e => ({ ...e, banner: null, finish: null })),
    battles: battles(YEAR, 3).map(b => ({ ...b, result: 'lost', photos: [], game: GAMES[0] })),
    models: [{ ...models(YEAR, 1)[0], count: 3, photo: null }],
  }),
  'Long names, big numbers': story({
    person: { handle: 'a_very_long_username_24c', avatarUrl: null },
    battles: [
      ...battles(2024, 260),
      ...battles(YEAR, 214).map((b, i) => (i % 2 ? b : {
        ...b, game: LONG_GAME, location_name: 'The Worshipful Company of Wargamers and Model Makers, Ballarat', opponents: [{ id: 'x', name: LONG, handle: 'the_longest_username_24c', avatarUrl: null }],
      })),
    ],
    events: events(40, { runs: 30 }).map((e, i) => ({
      ...e, name: 'The Worshipful Company of Wargamers’ Grand Winter Championship, Heat Two', game: i % 2 ? LONG_GAME : e.game,
      players: e.players.length ? Array.from({ length: 128 + i }, (_, p) => `p${p * i}`) : [], finish: e.finish && { place: 113, field: 1248, record: { won: 12, lost: 11, drew: 10 } },
    })),
    models: [
      ...models(2025, 90, { count: 13 }),
      ...models(YEAR, 120, { count: 9 }).map((m, i) => (i % 2 ? m : { ...m, game: LONG_GAME, name: LONG })),
      ...models(YEAR, 100, { count: 14, painted: false, paintedDate: null, purchaseDate: `${YEAR}-02-01` }),
    ],
    undated: 1,
  }),
  'Store: a busy one': store({ bookings: [...bookings(YEAR - 1, 410, 48), ...bookings(YEAR, 533, 61)], events: events(9, { runs: 9, enters: false }) }),
  'Store: its first months': store({ bookings: bookings(YEAR, 67, 32).filter(b => b.date > `${YEAR}-08-20`), events: [] }),
  'Store: long names, big numbers': store({
    store: { name: 'The Worshipful Company of Wargamers and Model Makers, Ballarat', logo: null, kind: 'venue' },
    bookings: [...bookings(YEAR - 1, 2900, 300).filter(b => b.date > `${YEAR - 1}-08-15`), ...bookings(YEAR, 4120, 412).map((b, i) => (i % 2 ? b : { ...b, game: LONG_GAME, timeslot: 'Extra Long Weekday Evening Session' }))],
    events: events(30, { runs: 30, enters: false }),
    accounts: new Map(Array.from({ length: 412 }, (_, i) => [`player-${i}`, { handle: 'the_longest_username_24c', avatarUrl: null }])),
  }),
  'Club: events only': store({ store: { name: 'The Back Room Wargamers', logo: null, kind: 'club' }, events: events(17, { runs: 17, signUps: false, enters: false }) }),
};
