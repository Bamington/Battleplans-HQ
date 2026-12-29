/** buildStoreWrapped (packages/ui): what a store's After Action Report counts. */
import { describe, expect, it } from 'vitest';
import { buildStoreWrapped, weekdayOf, type StoreBooking, type StoreWrappedInput } from '../../../../packages/ui/src/wrapped/buildStoreWrapped';
import { showsSomeoneElse, type WrappedEvent, type WrappedSlideData } from '../../../../packages/ui/src/wrapped/buildWrapped';

const ALPHA = { id: 'a', name: 'Alpha', slug: 'alpha' }, BETA = { id: 'b', name: 'Beta', slug: 'beta' }, OTHER = { id: 'o', name: 'Other', slug: 'other' };
const book = (date: string, over: Partial<StoreBooking> = {}): StoreBooking => ({ date, userId: 'p1', name: 'Pat Player', game: ALPHA, timeslot: 'Evening', ...over });
const days = (n: number, month: string, over: Partial<StoreBooking> = {}) => Array.from({ length: n }, (_, i) => book(`${month}-${String(i + 1).padStart(2, '0')}`, over));
const event = (id: string, over: Partial<WrappedEvent> = {}): WrappedEvent => ({ id, name: 'Cup', date: '2026-03-01', game: ALPHA, banner: null, entered: false, hosted: true, players: [], finish: null, ...over });
const build = (over: Partial<StoreWrappedInput>) => buildStoreWrapped({
  year: 2026, store: { name: 'Shop', logo: null, kind: 'venue' }, bookings: [], events: [], staff: new Set(), accounts: new Map(), artOf: () => null, ...over,
});
function slide<K extends WrappedSlideData['kind']>(over: Partial<StoreWrappedInput>, kind: K) {
  return build(over)?.slides.find(s => s.kind === kind) as Extract<WrappedSlideData, { kind: K }> | undefined;
}

describe('when a store has a report', () => {
  it('needs ten bookings this year, or two events', () => {
    expect(build({ bookings: [...days(9, '2026-03'), ...days(20, '2025-03')] })).toBeNull();
    expect(build({ bookings: days(10, '2026-03') })).not.toBeNull();
    expect(build({ events: [event('1')] })).toBeNull();
    expect(build({ events: [event('1'), event('2')] })?.slides.map(s => s.kind)).toEqual(['cover', 'hosted', 'type', 'summary']);
  });
});

describe('when it was busy', () => {
  it('knows the day of the week', () => {
    expect(weekdayOf('2026-12-28')).toBe(0);
    expect(weekdayOf('2026-12-27')).toBe(6);
  });
  it('puts each booking on its own day, New Year included', () => {
    const { days: grid, open } = slide({ bookings: [...days(10, '2026-01'), book('2026-12-31'), book('2026-12-31')] }, 'store-bookings')!;
    expect(grid[0][0]).toBe(1);
    expect(grid[11][30]).toBe(2);
    expect(open).toBe(11);
  });
  it('finds the biggest day and what was on the tables', () => {
    const bookings = [...days(8, '2026-03'), ...['x', 'y', 'z'].map(userId => book('2026-05-02', { userId, game: BETA })), book('2026-05-02'), book('2026-05-02', { game: null })];
    expect(slide({ bookings }, 'store-biggest-day')).toMatchObject({ date: '2026-05-02', tables: 5, games: ['beta', 'beta', 'beta', 'alpha'], ties: 0 });
    expect(slide({ bookings: days(10, '2026-03') }, 'store-biggest-day')).toBeUndefined();
  });
});

describe('games', () => {
  it('ignores "Other" and tables without one', () => {
    const bookings = [...days(4, '2026-03'), ...days(3, '2026-04', { game: BETA }), ...days(9, '2026-05', { game: OTHER }), ...days(9, '2026-06', { game: null })];
    expect(slide({ bookings }, 'store-games')).toMatchObject({ different: 2, games: [{ name: 'Alpha', count: 4 }, { name: 'Beta', count: 3 }] });
  });
});

describe('players', () => {
  const crowd = ['p2', 'p3', 'p4', 'p5'].map(userId => book('2026-07-01', { userId }));
  it('leaves out staff everywhere', () => {
    const bookings = [...days(20, '2026-03', { userId: 'till' }), ...days(5, '2026-04'), ...days(4, '2026-05', { userId: 'p2' }), ...crowd];
    const input = { bookings, staff: new Set(['till']) };
    expect(slide(input, 'store-players')).toMatchObject({ total: 5, returned: 2 });
    expect(slide(input, 'store-regulars')!.people.map(p => p.days)).toEqual([5, 5]);
  });
  it('ranks by days, not tables', () => {
    const bulk = Array.from({ length: 12 }, (_, i) => book(`2026-08-0${1 + (i % 3)}`, { userId: 'bulk', name: 'Club' }));
    expect(slide({ bookings: [...bulk, ...days(4, '2026-04')] }, 'store-regulars')!.people).toEqual([
      { name: 'Pat P.', avatarUrl: null, days: 4 }, { name: 'Club', avatarUrl: null, days: 3 },
    ]);
  });
  it('uses usernames, and says the slide names people', () => {
    const accounts = new Map([['p1', { handle: 'pat', avatarUrl: 'pat.jpg' }]]);
    const s = slide({ bookings: [...days(6, '2026-04'), ...days(4, '2026-05', { userId: 'p2' })], accounts }, 'store-regulars')!;
    expect(s.people[0]).toEqual({ name: '@pat', avatarUrl: 'pat.jpg', days: 6 });
    expect(showsSomeoneElse(s)).toBe(true);
  });
  it('only counts newcomers when there is an earlier year', () => {
    const now = [...days(10, '2026-04'), ...crowd];
    expect(slide({ bookings: now }, 'store-players')!.newcomers).toBeNull();
    expect(slide({ bookings: [...now, ...days(10, '2025-04')] }, 'store-players')!.newcomers).toBe(4);
  });
});

describe('compared with last year', () => {
  const both = [...days(12, '2026-01'), ...days(15, '2026-10'), ...days(11, '2025-10')];
  it('uses only the full months the store was open in both', () => {
    expect(slide({ bookings: [...both, book('2025-08-15')] }, 'store-compared'))
      .toMatchObject({ against: 2025, months: 'September to December', before: 11, now: 15, diff: 4 });
  });
  it('uses the whole year once it has one', () => {
    expect(slide({ bookings: [...both, book('2024-08-15')] }, 'store-compared')).toMatchObject({ months: null, before: 11, now: 27 });
  });
  it('is left out in a first year', () => {
    expect(slide({ bookings: days(20, '2026-03') }, 'store-compared')).toBeUndefined();
  });
});

describe('events', () => {
  it('says hosted for a venue and run for a club', () => {
    const events = [event('1', { players: ['a', 'b'] }), event('2')];
    expect(slide({ events }, 'hosted')).toMatchObject({ chapter: 'Events', atVenue: true, seats: 2 });
    expect(slide({ events, store: { name: 'Club', logo: null, kind: 'club' } }, 'hosted')).toMatchObject({ atVenue: false });
  });
});
