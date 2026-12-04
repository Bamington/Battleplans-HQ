import { describe, expect, it } from 'vitest';
import { mulberry32, naturalOrder, pairRound, suggestedRounds } from './pairings';
import type { Entrant, Pairing, PriorMatch } from './pairings';

/** n players, all level, ranked in id order. */
const field = (n: number, points: (i: number) => number = () => 0): Entrant[] =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, points: points(i), rank: i }));

/** Every seat taken exactly once, nobody paired with themselves, at most one bye. */
const seats = (pairings: Pairing[]) => pairings.flatMap(p => (p.b ? [p.a, p.b] : [p.a]));
const wellFormed = (pairings: Pairing[], entrants: Entrant[]) => {
  const s = seats(pairings);
  expect(new Set(s).size).toBe(s.length);
  expect([...s].sort()).toEqual(entrants.map(e => e.id).sort());
  expect(pairings.filter(p => p.b == null).length).toBe(entrants.length % 2);
  for (const p of pairings) expect(p.a).not.toBe(p.b);
};

describe('mulberry32', () => {
  it('is deterministic and in [0, 1)', () => {
    const a = mulberry32(7); const b = mulberry32(7);
    for (let i = 0; i < 100; i += 1) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe('pairRound: round one', () => {
  it('pairs an even field with numbered tables and no bye', () => {
    const e = field(8);
    const r = pairRound(e, [], { seed: 1 });
    wellFormed(r.pairings, e);
    expect(r.bye).toBeNull();
    expect(r.pairings.map(p => p.table)).toEqual(['1', '2', '3', '4']);
    expect(r.floats).toEqual([]);
    expect(r.rematches).toBe(0);
  });

  it('gives an odd field one bye, last, with no table', () => {
    const e = field(7);
    const r = pairRound(e, [], { seed: 3 });
    wellFormed(r.pairings, e);
    const last = r.pairings[r.pairings.length - 1];
    expect(last.b).toBeNull();
    expect(last.table).toBeNull();
    expect(last.a).toBe(r.bye);
  });

  it('is random: different seeds give different pairings, the same seed the same', () => {
    const e = field(10);
    const a = pairRound(e, [], { seed: 11 });
    const b = pairRound(e, [], { seed: 11 });
    expect(b).toEqual(a);
    const seen = new Set<string>();
    for (let seed = 0; seed < 20; seed += 1) seen.add(JSON.stringify(pairRound(e, [], { seed }).pairings));
    expect(seen.size).toBeGreaterThan(1);
  });

  it('uses the venue tables it is given and numbers the rest', () => {
    const r = pairRound(field(6), [], { seed: 2, tables: ['Window', 'Back room'] });
    expect(r.pairings.map(p => p.table)).toEqual(['Window', 'Back room', '3']);
  });

  it('copes with a field of one, and of none', () => {
    expect(pairRound([], [], { seed: 1 }).pairings).toEqual([]);
    const r = pairRound(field(1), [], { seed: 1 });
    expect(r.pairings).toEqual([{ a: 'p1', b: null, table: null }]);
    expect(r.bye).toBe('p1');
  });
});

describe('pairRound: later rounds', () => {
  // After round 1 of eight: p1–p4 won (3), p5–p8 lost (0). Rank follows.
  const after1: Entrant[] = [
    { id: 'p1', points: 3, rank: 0 }, { id: 'p2', points: 3, rank: 1 },
    { id: 'p3', points: 3, rank: 2 }, { id: 'p4', points: 3, rank: 3 },
    { id: 'p5', points: 0, rank: 4 }, { id: 'p6', points: 0, rank: 5 },
    { id: 'p7', points: 0, rank: 6 }, { id: 'p8', points: 0, rank: 7 },
  ];
  const round1: PriorMatch[] = [
    { a: 'p1', b: 'p5' }, { a: 'p2', b: 'p6' }, { a: 'p3', b: 'p7' }, { a: 'p4', b: 'p8' },
  ];

  it('pairs within score groups and never repeats an opponent', () => {
    for (let seed = 0; seed < 30; seed += 1) {
      const r = pairRound(after1, round1, { seed });
      wellFormed(r.pairings, after1);
      expect(r.floats).toEqual([]);
      expect(r.rematches).toBe(0);
      const pts = new Map(after1.map(e => [e.id, e.points]));
      for (const p of r.pairings) {
        expect(pts.get(p.a)).toBe(pts.get(p.b!));
        expect(round1.some(m => (m.a === p.a && m.b === p.b) || (m.a === p.b && m.b === p.a))).toBe(false);
      }
    }
  });

  it('puts the top group on the top tables', () => {
    const r = pairRound(after1, round1, { seed: 5 });
    const top = r.pairings.filter(p => p.table === '1' || p.table === '2').flatMap(p => [p.a, p.b]);
    expect([...top].sort()).toEqual(['p1', 'p2', 'p3', 'p4']);
  });

  it('floats the lowest-ranked player of an odd group down', () => {
    // Three on 3 points, three on 0: p3 (worst rank on 3) should play down.
    const e: Entrant[] = [
      { id: 'p1', points: 3, rank: 0 }, { id: 'p2', points: 3, rank: 1 }, { id: 'p3', points: 3, rank: 2 },
      { id: 'p4', points: 0, rank: 3 }, { id: 'p5', points: 0, rank: 4 }, { id: 'p6', points: 0, rank: 5 },
    ];
    const prior: PriorMatch[] = [{ a: 'p1', b: 'p4' }, { a: 'p2', b: 'p5' }, { a: 'p3', b: 'p6' }];
    for (let seed = 0; seed < 20; seed += 1) {
      const r = pairRound(e, prior, { seed });
      wellFormed(r.pairings, e);
      expect(r.rematches).toBe(0);
      expect(r.floats).toEqual(['p3']);
      const down = r.pairings.find(p => p.a === 'p3' || p.b === 'p3')!;
      expect(['p4', 'p5']).toContain(down.a === 'p3' ? down.b : down.a); // not p6, already played
    }
  });

  it('gives the bye to the lowest-ranked player who has not had one', () => {
    const e: Entrant[] = [
      { id: 'p1', points: 3, rank: 0 }, { id: 'p2', points: 3, rank: 1 },
      { id: 'p3', points: 0, rank: 2 }, { id: 'p4', points: 0, rank: 3 }, { id: 'p5', points: 0, rank: 4 },
    ];
    // p5 had the round-1 bye, so p4 is the lowest-ranked without one.
    const prior: PriorMatch[] = [{ a: 'p1', b: 'p3' }, { a: 'p2', b: 'p4' }, { a: 'p5', b: null }];
    for (let seed = 0; seed < 10; seed += 1) {
      const r = pairRound(e, prior, { seed });
      wellFormed(r.pairings, e);
      expect(r.bye).toBe('p4');
    }
  });

  it('widens to the next group rather than repeat an opponent', () => {
    // p1 and p2 lead and have already played each other: one must play down.
    const e: Entrant[] = [
      { id: 'p1', points: 6, rank: 0 }, { id: 'p2', points: 6, rank: 1 },
      { id: 'p3', points: 3, rank: 2 }, { id: 'p4', points: 3, rank: 3 },
    ];
    const prior: PriorMatch[] = [{ a: 'p1', b: 'p2' }, { a: 'p3', b: 'p4' }];
    const r = pairRound(e, prior, { seed: 1 });
    wellFormed(r.pairings, e);
    expect(r.rematches).toBe(0);
    expect(r.floats.length).toBe(2);
    for (const p of r.pairings) expect(prior.some(m => (m.a === p.a && m.b === p.b) || (m.a === p.b && m.b === p.a))).toBe(false);
  });

  it('allows a rematch only when nothing else is possible, and counts it', () => {
    const e = field(2);
    const r = pairRound(e, [{ a: 'p1', b: 'p2' }], { seed: 1 });
    wellFormed(r.pairings, e);
    expect(r.rematches).toBe(1);
  });

  it('plays a full round robin of four without a rematch', () => {
    const e = field(4);
    const history: PriorMatch[] = [];
    for (let round = 1; round <= 3; round += 1) {
      const r = pairRound(e, history, { seed: round });
      wellFormed(r.pairings, e);
      expect(r.rematches).toBe(0);
      history.push(...r.pairings.map(p => ({ a: p.a, b: p.b })));
    }
    expect(new Set(history.map(m => [m.a, m.b].sort().join('|'))).size).toBe(6);
  });

  it('does not re-bye someone until everyone has sat out', () => {
    const e = field(3);
    const history: PriorMatch[] = [];
    const byes: string[] = [];
    for (let round = 1; round <= 3; round += 1) {
      const r = pairRound(e, history, { seed: round * 7 });
      byes.push(r.bye!);
      history.push(...r.pairings.map(p => ({ a: p.a, b: p.b })));
    }
    expect(new Set(byes).size).toBe(3);
  });

  it('stays fast on a large field with a long history', () => {
    const e = field(128, i => Math.floor((127 - i) / 16) * 3);
    const history: PriorMatch[] = [];
    for (let round = 1; round <= 7; round += 1) {
      const r = pairRound(e, history, { seed: round });
      wellFormed(r.pairings, e);
      expect(r.rematches).toBe(0);
      history.push(...r.pairings.map(p => ({ a: p.a, b: p.b })));
    }
  });
});

describe('suggestedRounds', () => {
  it('follows the MCP table, capped at the round robin', () => {
    expect(suggestedRounds(0)).toBe(0);
    expect(suggestedRounds(1)).toBe(0);
    expect(suggestedRounds(2)).toBe(1);
    expect(suggestedRounds(3)).toBe(2);
    expect(suggestedRounds(4)).toBe(3);
    expect(suggestedRounds(5)).toBe(4);
    expect(suggestedRounds(16)).toBe(4);
    expect(suggestedRounds(17)).toBe(5);
    expect(suggestedRounds(32)).toBe(5);
    expect(suggestedRounds(33)).toBe(6);
    expect(suggestedRounds(64)).toBe(6);
    expect(suggestedRounds(65)).toBe(7);
    expect(suggestedRounds(128)).toBe(7);
    expect(suggestedRounds(129)).toBe(8);
  });
});

describe('naturalOrder', () => {
  it('sorts numbered tables as a person would', () => {
    expect(['Table 10', 'Table 2', 'table 1', 'Window'].sort(naturalOrder)).toEqual(['table 1', 'Table 2', 'Table 10', 'Window']);
  });
});
