/** loadEvents (packages/ui): which events reach the report, and whose results. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ tables: {} as Record<string, unknown[]>, mine: [] as unknown[], pages: {} as Record<string, unknown> }));

vi.mock('../../../../packages/ui/src/lib/supabase', () => {
  /** Answers with whatever the table holds; only the test-venue read filters. */
  const query = (table: string) => {
    const result = { data: db.tables[table] ?? [], error: null };
    const chain: Record<string, unknown> = { then: (done: (r: unknown) => unknown) => Promise.resolve(result).then(done) };
    for (const method of ['select', 'in', 'order', 'range']) chain[method] = () => chain;
    chain.eq = (column: string, value: unknown) => {
      result.data = result.data.filter(row => (row as Record<string, unknown>)[column] === value);
      return chain;
    };
    return chain;
  };
  return {
    supabase: {
      from: query,
      rpc: async (name: string, args?: { lookup: string }) => ({ data: name === 'my_battlepacks' ? db.mine : db.pages[args!.lookup] ?? { state: 'unknown' }, error: null }),
      storage: { from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://x/${path}` } }) }) },
    },
  };
});

const { loadEvents } = await import('../../../../packages/ui/src/wrapped/loadEvents');

const pack = (id: string, over: object = {}, relation = 'going') => ({
  relation, game_name: 'Alpha', game_slug: 'alpha',
  pack: {
    id, name: id, slug: id, status: 'published', game_id: 'a', location_id: 'shop', host_location_id: null, starts_on: '2026-03-01',
    ends_on: null, until_date: null, banner_path: null, scores_public: true, cut_round: null, ...over,
  },
});
const plays = (pack_id: string, user_id = 'me') => ({ pack_id, user_id, waitlisted: false });
const page = { state: 'published', pack: { scoring_scheme: null }, scores: ['one', 'handle', 'three', 'four'].map((handle, i) => ({ handle, team_id: null, round_id: 'r', points: 9 - i, status: 'confirmed' })) };
const ids = async () => (await loadEvents('me', 'handle', 2026)).map(e => e.id);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 28), toFake: ['Date'] });
  db.tables = { locations: [{ id: 'shop', is_test: false }, { id: 'pretend', is_test: true }] };
  db.mine = []; db.pages = {};
});

describe('loadEvents', () => {
  it('leaves out drafts, other years, events still to come, saved ones and test venues', async () => {
    db.mine = [
      pack('yes'), pack('draft', { status: 'draft' }, 'organising'), pack('old', { starts_on: '2025-03-01' }, 'organising'),
      pack('soon', { starts_on: '2026-12-30' }), pack('saved', {}, 'saved'), pack('test', { location_id: 'pretend' }, 'organising'),
      pack('test host', { host_location_id: 'pretend' }, 'organising'),
    ];
    db.tables.battlepack_participants = [plays('yes'), plays('soon')];
    expect(await ids()).toEqual(['yes']);
  });
  it('knows when somebody plays in an event they run, and who else signed up', async () => {
    db.mine = [pack('both', {}, 'organising'), pack('ran', {}, 'admin')];
    db.tables.battlepack_participants = [plays('both'), plays('both', 'sam'), plays('ran', 'sam')];
    expect(await loadEvents('me', 'handle', 2026)).toMatchObject([
      { id: 'both', entered: true, hosted: true, players: ['me', 'sam'] }, { id: 'ran', entered: false, hosted: true, players: ['sam'] },
    ]);
  });
  it('reads a finish only from an event that is over, public and not a knockout', async () => {
    const packs = { over: {}, running: { ends_on: '2027-01-03' }, secret: { scores_public: false }, knockout: { cut_round: 'r' } };
    db.mine = Object.entries(packs).map(([id, over]) => pack(id, over));
    db.tables.battlepack_participants = Object.keys(packs).map(id => plays(id));
    db.pages = Object.fromEntries(Object.keys(packs).map(id => [id, page]));
    const got = await loadEvents('me', 'handle', 2026);
    expect(got.map(e => [e.id, e.finish?.place ?? null])).toEqual([['over', 2], ['running', null], ['secret', null], ['knockout', null]]);
    expect(got[0].finish).toEqual({ place: 2, field: 4, record: null });
  });
  it('has nothing before BattlePack opened', async () => {
    db.mine = [pack('old', { starts_on: '2025-03-01' }, 'organising')];
    expect(await loadEvents('me', 'handle', 2025)).toEqual([]);
  });
});
