/**
 * buildWrapped lives in packages/ui, which has no test runner of its own, so
 * its tests live here (see errors.test.ts).
 */
import { describe, expect, it } from 'vitest';
import {
  buildWrapped, ordinal, publicName, showsSomeoneElse,
  type WrappedBattle, type WrappedEvent, type WrappedInput, type WrappedModel, type WrappedSlideData,
} from '../../../../packages/ui/src/wrapped/buildWrapped';
import { losingKeys, placeOf, standings, type Scheme } from '../../../../packages/ui/src/packs/standings';
import { isReportSeason, reportYear } from '../../../../packages/ui/src/wrapped/reportYear';

describe('when a report is offered', () => {
  it.each([
    [2026, 11, 25, 2025, false],
    [2026, 11, 26, 2026, true],
    [2026, 11, 31, 2026, true],
    [2027, 0, 1, 2026, true],
    [2027, 1, 28, 2026, true],
    [2028, 1, 29, 2027, true],
    [2027, 2, 1, 2026, false],
    [2027, 6, 1, 2026, false],
  ])('%i, month %i, day %i: the %i report, on the home screen %s', (y, m, d, year, season) => {
    expect(reportYear(new Date(y, m, d))).toBe(year);
    expect(isReportSeason(new Date(y, m, d))).toBe(season);
  });
});

const GAMES = { a: { id: 'a', name: 'Alpha', slug: 'alpha', supported: true }, b: { id: 'b', name: 'Beta', slug: 'beta', supported: true } };
const sam = { id: 's', name: 'Sam Sample', handle: 'sam', avatarUrl: 'sam.jpg' };
const kim = { id: 'k', name: 'Kim Example', handle: null, avatarUrl: null };

let id = 0;
const battle = (date: string, over: Partial<WrappedBattle> = {}): WrappedBattle => ({
  id: ++id, date_played: date, result: 'won', location_name: null, locationLogo: null,
  game: GAMES.a, opponents: [], photos: [], ...over,
});
const model = (paintedDate: string | null, over: Partial<WrappedModel> = {}): WrappedModel => ({
  name: 'Mini', count: 1, painted: !!paintedDate, paintedDate, purchaseDate: null, paintedByMe: true,
  paintedForSomeoneElse: false, favourite: false, game: GAMES.a, photo: null, ...over,
});
const event = (date: string, over: Partial<WrappedEvent> = {}): WrappedEvent => ({
  id: `e${++id}`, name: 'Cup', date, game: GAMES.a, banner: null, entered: true, hosted: false, players: [], finish: null, ...over,
});
const build = (over: Partial<WrappedInput>) =>
  buildWrapped({ year: 2026, person: { handle: 'me', avatarUrl: null }, battles: [], events: [], models: [], undated: 0, ...over });
const kinds = (over: Partial<WrappedInput>) => build(over)?.slides.map(s => s.kind);
function slide<K extends WrappedSlideData['kind']>(over: Partial<WrappedInput>, kind: K) {
  return build(over)?.slides.find(s => s.kind === kind) as Extract<WrappedSlideData, { kind: K }> | undefined;
}
const times = <T,>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i));

describe('which slides appear', () => {
  it('gives nothing below both thresholds', () => {
    expect(build({ battles: times(2, () => battle('2026-03-01')), models: [model('2026-03-01', { count: 2 })] })).toBeNull();
  });
  it('gives a bare battles story at exactly three', () => {
    expect(kinds({ battles: times(3, () => battle('2026-03-01')) })).toEqual(['cover', 'battles', 'record', 'type', 'summary']);
  });
  it('gives a bare painting story at exactly three minis in one row', () => {
    expect(kinds({ models: [model('2026-03-01', { count: 3 })] })).toEqual(['cover', 'painted', 'type', 'summary']);
  });
  it('gives both chapters in order when everything is there', () => {
    const battles = times(4, i => battle('2026-03-01', { game: i ? GAMES.a : GAMES.b, location_name: 'Shop', opponents: [sam], photos: [`${i}.jpg`] }));
    const models = times(3, i => model('2026-04-01', { game: i ? GAMES.a : GAMES.b, photo: `m${i}.jpg`, purchaseDate: '2026-01-01' }));
    expect(kinds({ battles: [...battles, battle('2025-01-01')], models: [...models, model('2024-01-01')] })).toEqual([
      'cover', 'battles', 'top-games', 'home-ground', 'rival', 'record', 'battle-photos', 'compared',
      'painted', 'painted-by-game', 'finished-minis', 'pile', 'bought-by-game', 'compared', 'type', 'summary',
    ]);
  });
});

describe('the year', () => {
  it('counts 31 December and leaves out 1 January next to it', () => {
    const got = slide({ battles: ['2025-12-31', '2026-01-01', '2026-06-01', '2026-12-31', '2027-01-01'].map(d => battle(d)) }, 'battles')!;
    expect(got.total).toBe(3);
    expect(got.byMonth).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1]);
  });
});

describe('battles', () => {
  const three = (over: Partial<WrappedBattle>) => times(3, () => battle('2026-03-01', over));

  it('measures the home ground against battles that name a location', () => {
    const got = slide({ battles: [...three({ location_name: 'Shop ' }), battle('2026-04-01')] }, 'home-ground')!;
    expect(got).toMatchObject({ name: 'Shop', count: 3, located: 3, everyBattleLocated: false });
  });
  it('takes the logo from whichever battle there has one', () => {
    const got = slide({ battles: [...three({ location_name: 'Shop' }), battle('2026-04-01', { location_name: 'Shop', locationLogo: 'l.png' })] }, 'home-ground')!;
    expect(got.logo).toBe('l.png');
  });
  it('takes rivals from one-on-one battles only', () => {
    const team = three({ opponents: [sam, kim] });
    expect(slide({ battles: team }, 'rival')).toBeUndefined();
    const got = slide({ battles: [...team, ...three({ opponents: [kim], result: 'lost' })] }, 'rival')!;
    expect(got).toMatchObject({ name: 'Kim E.', won: 0, lost: 3, results: ['lost', 'lost', 'lost'] });
  });
  it('puts the rival’s results in date order', () => {
    const got = slide({ battles: [
      battle('2026-05-01', { opponents: [sam], result: 'drew' }),
      battle('2026-01-01', { opponents: [sam], result: 'lost' }),
      battle('2026-03-01', { opponents: [sam] }),
    ] }, 'rival')!;
    expect(got.results).toEqual(['lost', 'won', 'drew']);
  });
  it('dates the best run, and ignores a run of one', () => {
    const at = (d: string, result: 'won' | 'lost') => battle(d, { result });
    expect(slide({ battles: [at('2026-01-01', 'won'), at('2026-02-01', 'lost'), at('2026-08-01', 'won'), at('2026-09-01', 'won')] }, 'record')!.run)
      .toEqual({ length: 2, fromMonth: 7, toMonth: 8 });
    expect(slide({ battles: [at('2026-01-01', 'won'), at('2026-02-01', 'lost'), at('2026-08-01', 'lost')] }, 'record')!.run).toBeNull();
  });
  it('says when the top games are tied', () => {
    const battles = [...times(2, () => battle('2026-01-01')), ...times(2, () => battle('2026-01-01', { game: GAMES.b }))];
    expect(slide({ battles }, 'top-games')!.tied).toBe(true);
  });
  it('uses one photo per battle, newest first, before a second from any', () => {
    const got = slide({ battles: [battle('2026-01-01', { photos: ['old1', 'old2'] }), battle('2026-02-01', { photos: ['new1'] }), battle('2026-03-01')] }, 'battle-photos')!;
    expect(got).toMatchObject({ total: 3, battles: 2 });
    expect(got.photos.map(p => p.url)).toEqual(['new1', 'old1', 'old2']);
  });
  it('says who each photographed battle was against and how it went', () => {
    const battles = [
      battle('2026-03-01', { photos: ['a'], result: 'lost', opponents: [{ id: 's', name: 'Sam Example', handle: null, avatarUrl: null }] }),
      battle('2026-02-01', { photos: ['b'], result: 'won' }), battle('2026-01-01', { photos: ['c'], result: 'drew' }),
    ];
    const got = slide({ battles }, 'battle-photos')!;
    expect(got.photos).toEqual([
      { url: 'a', result: 'lost', opponents: ['Sam E.'] }, { url: 'b', result: 'won', opponents: [] }, { url: 'c', result: 'drew', opponents: [] },
    ]);
    expect(showsSomeoneElse(got)).toBe(true);
  });
  it('compares with the last year that had battles, and greens only a better win rate', () => {
    const battles = [...three({}), battle('2024-01-01', { result: 'lost' }), battle('2024-02-01')];
    const got = slide({ battles }, 'compared')!;
    expect(got).toMatchObject({ against: 2024, diff: 1, years: [{ year: 2024, count: 2 }, { year: 2025, count: 0 }, { year: 2026, count: 3 }] });
    expect(got.rows[0]).toEqual({ label: 'Win rate', before: '50%', now: '100%', better: true });
    expect(got.rows.map(r => r.label)).not.toContain('Locations');
  });
});

describe('painting', () => {
  it('counts what you painted, for anyone, and not what others painted for you', () => {
    const models = [
      model('2026-01-01', { count: 3 }),
      model('2026-01-01', { count: 2, paintedForSomeoneElse: true }),
      model('2026-01-01', { count: 7, paintedByMe: false }),
    ];
    expect(slide({ models }, 'painted')!.total).toBe(5);
  });
  it('counts only your own minis in the pile, whoever painted them', () => {
    const models = [
      model('2026-01-01', { count: 3, purchaseDate: '2026-01-01' }),
      model('2026-01-01', { count: 2, paintedForSomeoneElse: true, purchaseDate: '2026-01-01' }),
      model('2026-01-01', { count: 7, paintedByMe: false, purchaseDate: '2025-01-01' }),
      model(null, { count: 10, purchaseDate: '2026-02-01' }),
    ];
    expect(slide({ models }, 'pile')).toMatchObject({ bought: 13, painted: 10 });
  });
  it('counts a row with no count as one mini, and gives game-less minis to everything else', () => {
    const models = [model('2026-01-01', { count: 0 }), model('2026-01-01', { game: GAMES.b }), model('2026-01-01', { game: null })];
    expect(slide({ models }, 'painted-by-game')).toMatchObject({ total: 3, other: 1 });
  });
  it('leads the photos with favourites, then the newest, without repeats', () => {
    const models = [
      model('2026-01-01', { photo: 'old' }), model('2026-03-01', { photo: 'new' }), model('2026-03-01', { photo: 'new' }),
      model('2026-02-01', { photo: 'fave', favourite: true }),
    ];
    expect(slide({ models }, 'finished-minis')!.photos).toEqual([{ url: 'fave', date: '2026-02-01' }, { url: 'new', date: '2026-03-01' }, { url: 'old', date: '2026-01-01' }]);
  });
  it('gives every mini its set’s photo, with the ones that have none last', () => {
    const models = [
      model('2026-01-01', { count: 2 }), model('2026-01-01', { count: 2, photo: 'a' }),
      model('2026-01-01', { game: GAMES.b, photo: 'b' }), model('2026-01-01', { game: null, photo: 'c' }),
    ];
    const got = slide({ models }, 'painted-by-game')!;
    expect(got.games.map(g => g.photos)).toEqual([['a', 'a', null, null], ['b']]);
    expect(got.otherPhotos).toEqual(['c']);
  });
  it('picks the first and last finished, preferring one with a photo on a shared day', () => {
    const models = [
      model('2026-05-01', { name: 'Middle' }), model('2026-02-01', { name: 'Plain' }), model('2026-02-01', { name: 'First', photo: 'f' }),
      model('2026-09-01', { name: 'Last' }), model('2025-01-01', { name: 'Last year' }),
    ];
    const got = slide({ models }, 'first-last')!;
    expect([got.first.name, got.last.name]).toEqual(['First', 'Last']);
    expect(slide({ models: times(3, () => model('2026-02-01')) }, 'first-last')).toBeUndefined();
  });
  it('lists what you bought for yourself by game, biggest first', () => {
    const models = [
      model('2026-01-01', { count: 3 }), model(null, { count: 2, purchaseDate: '2026-01-01' }), model(null, { count: 5, purchaseDate: '2026-01-01', game: GAMES.b }),
      model(null, { count: 9, purchaseDate: '2026-01-01', paintedForSomeoneElse: true }), model(null, { purchaseDate: '2026-01-01', game: null }),
    ];
    expect(slide({ models }, 'bought-by-game')).toMatchObject({ total: 8, other: 1, games: [{ name: 'Beta', count: 5 }, { name: 'Alpha', count: 2 }] });
  });
  it('leaves the pile out of the comparison without purchase dates in both years', () => {
    const models = [model('2026-01-01', { count: 3, purchaseDate: '2026-01-01' }), model('2025-01-01')];
    expect(slide({ models }, 'compared')!.rows.map(r => r.label)).toEqual(['Best month', 'Games painted for']);
  });
});

describe('the ending', () => {
  it('names a type for each shape of year', () => {
    const type = (over: Partial<WrappedInput>) => slide(over, 'type')!.name;
    const battles = times(3, () => battle('2026-01-01'));
    const models = [model('2026-01-01', { count: 3 })];
    expect(type({ battles, models })).toBe('The Veteran');
    expect(type({ battles })).toBe('The Loyalist');
    expect(type({ models })).toBe('The Specialist');
  });
  it('never puts a full name on a slide', () => {
    expect(publicName({ name: 'Sam Sample', handle: 'sam' })).toBe('@sam');
    expect(publicName({ name: ' Kim  van example ', handle: null })).toBe('Kim E.');
    expect(publicName({ name: 'Kim', handle: null })).toBe('Kim');
  });
  it('sums up the rival with their results', () => {
    const got = slide({ battles: times(3, () => battle('2026-01-01', { opponents: [sam] })) }, 'summary')!;
    expect(got.plan!.find(s => s.rival)).toMatchObject({ value: '@sam', wide: true, rival: { won: 3, lost: 0, drew: 0 } });
  });
  it('names the month most was painted in, and how many', () => {
    const models = [model('2026-01-01', { count: 3 }), model('2026-10-01', { count: 57 })];
    expect(slide({ models }, 'summary')!.bench![1]).toEqual({ value: 'October', label: 'most painted (57)' });
  });
  it('leaves out stats that only repeat the total', () => {
    expect(slide({ models: [model('2026-01-01', { count: 3 })] }, 'type')!.bands.map(b => b.label)).toEqual(['minis painted']);
  });
  it('knows which slides show somebody else', () => {
    const shown = (over: Partial<WrappedInput>) => build(over)!.slides.filter(showsSomeoneElse).map(s => s.kind);
    expect(shown({ battles: times(3, () => battle('2026-01-01', { opponents: [sam] })) })).toEqual(['rival', 'summary']);
    expect(shown({ battles: times(3, () => battle('2026-01-01')) })).toEqual([]);
  });
});

describe('events', () => {
  const finish = (place: number, field: number) => ({ place, field, record: null });

  it('takes two events to make a report, and one beside another chapter', () => {
    expect(build({ events: [event('2026-01-01')] })).toBeNull();
    expect(kinds({ events: times(2, () => event('2026-01-01')) })).toEqual(['cover', 'events', 'type', 'summary']);
    expect(kinds({ events: [event('2026-01-01')], models: [model('2026-01-01', { count: 3 })] })).toEqual(['cover', 'events', 'painted', 'type', 'summary']);
  });
  it('goes between the other two chapters', () => {
    const story = build({ battles: times(3, () => battle('2026-01-01')), events: [event('2026-01-01')], models: [model('2026-01-01', { count: 3 })] })!;
    expect([...new Set(story.slides.map(s => s.chapter))]).toEqual(['Opening', 'BattlePlan', 'BattlePack', 'BattleBench', 'Summary']);
  });
  it('picks the highest place, then the bigger field, and ignores a tiny one', () => {
    const at = (name: string, place: number, field: number) => event('2026-01-01', { name, finish: finish(place, field) });
    expect(slide({ events: [at('small', 2, 8), at('big', 2, 30), at('tiny', 1, 3), at('fourth', 4, 90)] }, 'best-finish')).toMatchObject({ name: 'big', place: 2, field: 30 });
    expect(slide({ events: [at('tiny', 1, 3), at('tiny', 1, 3)] }, 'best-finish')).toBeUndefined();
  });
  it('counts every seat, and each person once', () => {
    const events = [event('2026-01-01', { entered: false, hosted: true, players: ['a', 'b'] }), event('2026-02-01', { entered: false, hosted: true, players: ['b', 'c', 'd'] })];
    expect(slide({ events }, 'hosted')).toMatchObject({ total: 2, seats: 5, people: 4, fullest: [{ players: 3 }, { players: 2 }] });
    expect(slide({ events }, 'events')).toBeUndefined();
  });
  it('makes one poster for events that share a banner', () => {
    const events = ['x', 'x', 'y', 'z'].map((banner, i) => event(`2026-0${i + 1}-01`, { hosted: true, banner }));
    expect(slide({ events }, 'posters')!.photos).toEqual(['x', 'y', 'z']);
    expect(slide({ events: events.slice(0, 3) }, 'posters')).toBeUndefined();
  });
  it('names a type for people who run events, and for people who only enter them', () => {
    const run = event('2026-01-01', { hosted: true });
    const battles = times(3, () => battle('2026-01-01')), models = [model('2026-01-01', { count: 3 })];
    expect(slide({ events: [run], battles, models }, 'type')!.name).toBe('The Warlord');
    expect(slide({ events: [run], battles }, 'type')!.name).toBe('The Organiser');
    expect(slide({ events: [event('2026-01-01')], battles, models }, 'type')!.name).toBe('The Veteran');
    expect(slide({ events: times(2, () => event('2026-01-01')) }, 'type')!.name).toBe('The Contender');
  });
  it('starts the summary with a number whether they entered or ran', () => {
    const lead = (over: Partial<WrappedEvent>) => slide({ events: times(2, () => event('2026-01-01', over)) }, 'summary')!.pack![0];
    expect(lead({})).toEqual({ value: '2', label: 'events entered' });
    expect(lead({ entered: false, hosted: true })).toEqual({ value: '2', label: 'events run' });
  });
  it('writes places the way people say them', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 102, 111, 113].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '102nd', '111th', '113th']);
  });
});

describe('a place in the standings', () => {
  const scores = (points: Record<string, number>) => Object.entries(points).map(([handle, p]) => ({ handle, team_id: null, round_id: 'r', points: p, status: 'confirmed' as const }));
  it('is shared by players who are level, whatever their names', () => {
    const table = standings(scores({ zed: 5, amy: 5, top: 9, low: 1 }));
    expect(['top', 'amy', 'zed', 'low', 'nobody'].map(h => placeOf(table, h))).toEqual([1, 2, 2, 4, null]);
  });
  it('knows which results are losses, in a scheme with tiers', () => {
    const scheme: Scheme = {
      outcomes: [
        { key: 'major', label: 'Major win', points: 3, opposite: 'loss' }, { key: 'draw', label: 'Draw', points: 1, opposite: 'draw' },
        { key: 'loss', label: 'Loss', points: 0, opposite: 'major' },
      ],
      bye: { outcome: null, game_points: null }, game_points: 'none',
    };
    expect(losingKeys(scheme)).toEqual(['loss']);
  });
});
