/**
 * wrappedSamples.ts — made-up years for the gallery, put through the real
 * buildWrapped so a sample can only show what a real person could get. Photos
 * are bundled game banners.
 */

import { GAME_BANNERS } from '../lib/gameArt';
import { buildWrapped, type WrappedBattle, type WrappedInput, type WrappedModel, type WrappedStory } from '../wrapped/buildWrapped';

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

const LONG = 'Bartholomew Featherstonehaugh-Cholmondeley the Third of Sussex';
const LONG_GAME = { id: 'long', name: 'Conquest: The Last Argument of Kings', slug: 'no-such-game', supported: true };

const story = (input: Partial<WrappedInput>): WrappedStory =>
  buildWrapped({ year: YEAR, person, battles: [], models: [], undated: 0, ...input })!;

export const WRAPPED_SAMPLES: Record<string, WrappedStory> = {
  'Battles and painting': story({
    battles: [...battles(2023, 18), ...battles(2024, 31), ...battles(2025, 39), ...battles(YEAR, 47)],
    models: [...models(2023, 20), ...models(2024, 38), ...models(2025, 30), ...models(YEAR, 41)],
    undated: 7,
  }),
  'Battles only': story({ battles: battles(YEAR, 24) }),
  'Painting only': story({ models: models(YEAR, 6) }),
  'Just enough': story({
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
    models: [
      ...models(2025, 90, { count: 13 }),
      ...models(YEAR, 120, { count: 9 }).map((m, i) => (i % 2 ? m : { ...m, game: LONG_GAME, name: LONG })),
      ...models(YEAR, 100, { count: 14, painted: false, paintedDate: null, purchaseDate: `${YEAR}-02-01` }),
    ],
    undated: 1,
  }),
};
