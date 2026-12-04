import { describe, expect, it } from 'vitest';
import { bracketOrder, bracketRound, impliedOutcome, mulberry32, naturalOrder, pairRound, roundRobin, suggestedRounds } from './pairings';
import type { BracketMatch, Entrant, Pairing, PriorMatch } from './pairings';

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

describe('roundRobin', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
  const key = (a: string, b: string) => [a, b].sort().join('|');
  /** Every round well formed, and no pair met twice across history and rounds. */
  const check = (n: number, history: PriorMatch[], r: ReturnType<typeof roundRobin>) => {
    const e = field(n);
    const seen = new Map<string, number>();
    for (const m of history) if (m.b) seen.set(key(m.a, m.b), 1);
    for (const round of r.rounds) {
      wellFormed(round, e);
      for (const p of round) if (p.b) seen.set(key(p.a, p.b), (seen.get(key(p.a, p.b)) ?? 0) + 1);
    }
    const repeats = [...seen.values()].reduce((s, v) => s + (v - 1), 0);
    expect(repeats).toBe(r.rematches);
    expect(r.complete).toBe(seen.size === (n * (n - 1)) / 2);
    return seen;
  };

  it('has an even field meet everyone once in n−1 rounds, no byes', () => {
    const r = roundRobin(ids(6), [], 5, { seed: 1 });
    expect(r.rounds.length).toBe(5);
    expect(r.complete).toBe(true);
    expect(r.rematches).toBe(0);
    const seen = check(6, [], r);
    expect(seen.size).toBe(15);
    expect(r.rounds.flat().some(p => p.b == null)).toBe(false);
  });

  it('gives an odd field n rounds and everyone exactly one bye', () => {
    const r = roundRobin(ids(5), [], 5, { seed: 2 });
    expect(r.rounds.length).toBe(5);
    expect(r.complete).toBe(true);
    check(5, [], r);
    const byes = r.rounds.map(round => round[round.length - 1]);
    for (const b of byes) expect(b.b).toBeNull();
    expect(new Set(byes.map(b => b.a)).size).toBe(5);
  });

  it('fills only the rounds it is given, and says the robin is not complete', () => {
    const r = roundRobin(ids(8), [], 3, { seed: 3 });
    expect(r.rounds.length).toBe(3);
    expect(r.complete).toBe(false);
    check(8, [], r);
  });

  it('stops when everyone has met, leaving spare rounds empty', () => {
    const r = roundRobin(ids(4), [], 6, { seed: 4 });
    expect(r.rounds.length).toBe(3);
    expect(r.complete).toBe(true);
  });

  it('labels tables from the venue and numbers the rest, bye last with none', () => {
    const r = roundRobin(ids(5), [], 1, { seed: 5, tables: ['Window'] });
    expect(r.rounds[0].map(p => p.table)).toEqual(['Window', '2', null]);
  });

  it('is a function of the seed', () => {
    expect(roundRobin(ids(7), [], 7, { seed: 9 })).toEqual(roundRobin(ids(7), [], 7, { seed: 9 }));
    const seen = new Set<string>();
    for (let seed = 0; seed < 10; seed += 1) seen.add(JSON.stringify(roundRobin(ids(7), [], 1, { seed }).rounds));
    expect(seen.size).toBeGreaterThan(1);
  });

  it('schedules around a round already played, without a rematch', () => {
    const played: PriorMatch[] = [{ a: 'p1', b: 'p2' }, { a: 'p3', b: 'p4' }, { a: 'p5', b: 'p6' }];
    const r = roundRobin(ids(6), played, 4, { seed: 6 });
    expect(r.rounds.length).toBe(4);
    expect(r.rematches).toBe(0);
    expect(r.complete).toBe(true);
    expect(check(6, played, r).size).toBe(15);
  });

  it('does not give the bye to someone who has already had one', () => {
    const played: PriorMatch[] = [{ a: 'p1', b: 'p2' }, { a: 'p3', b: 'p4' }, { a: 'p5', b: null }];
    const r = roundRobin(ids(5), played, 4, { seed: 7 });
    expect(r.rematches).toBe(0);
    expect(r.complete).toBe(true);
    const byes = r.rounds.map(round => round[round.length - 1].a);
    expect([...byes].sort()).toEqual(['p1', 'p2', 'p3', 'p4']);
  });

  it('backtracks across rounds where greedy would corner itself', () => {
    // Six players, three rounds played such that the pairs left are two
    // triangles: no perfect matching remains, so a rematch is forced — but
    // only one per round, and the result is still well formed.
    const played: PriorMatch[] = [
      { a: 'p1', b: 'p4' }, { a: 'p2', b: 'p5' }, { a: 'p3', b: 'p6' },
      { a: 'p1', b: 'p5' }, { a: 'p2', b: 'p6' }, { a: 'p3', b: 'p4' },
      { a: 'p1', b: 'p6' }, { a: 'p2', b: 'p4' }, { a: 'p3', b: 'p5' },
    ];
    const r = roundRobin(ids(6), played, 2, { seed: 8 });
    expect(r.rounds.length).toBe(2);
    expect(r.rematches).toBeGreaterThan(0);
    check(6, played, r);
  });

  it('ignores history about people no longer in the field', () => {
    const r = roundRobin(ids(4), [{ a: 'p1', b: 'gone' }, { a: 'gone', b: null }], 3, { seed: 10 });
    expect(r.rounds.length).toBe(3);
    expect(r.complete).toBe(true);
    expect(r.rematches).toBe(0);
  });

  it('copes with a field of one, and of none', () => {
    expect(roundRobin([], [], 3, { seed: 1 })).toEqual({ rounds: [], complete: true, rematches: 0 });
    expect(roundRobin(['p1'], [], 3, { seed: 1 })).toEqual({ rounds: [], complete: true, rematches: 0 });
    expect(roundRobin(ids(2), [], 3, { seed: 1 }).rounds).toEqual([[{ a: expect.any(String), b: expect.any(String), table: '1' }]]);
  });

  it('stays fast on a large clean field, and on a large one with a round played', () => {
    const big = roundRobin(ids(32), [], 31, { seed: 11 });
    expect(big.rounds.length).toBe(31);
    expect(big.complete).toBe(true);
    const first = roundRobin(ids(16), [], 1, { seed: 12 }).rounds[0].map(p => ({ a: p.a, b: p.b }));
    const rest = roundRobin(ids(16), first, 14, { seed: 13 });
    expect(rest.rounds.length).toBe(14);
    check(16, first, rest);
  });
});

describe('bracketOrder', () => {
  it('seats the field so that the top seeds cannot meet until the end', () => {
    expect(bracketOrder(1)).toEqual([1]);
    expect(bracketOrder(2)).toEqual([1, 2]);
    expect(bracketOrder(4)).toEqual([1, 4, 2, 3]);
    expect(bracketOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
    expect(bracketOrder(16).slice(0, 4)).toEqual([1, 16, 8, 9]);
  });
});

describe('bracketRound', () => {
  const seeds = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'];
  const won = (a: string, b: string, winner: string | null = a): BracketMatch => ({ a, b, decided: true, winner });

  it('pairs the first round 1–8, 4–5, 2–7, 3–6, higher seed as A, on the venue tables', () => {
    const r = bracketRound(seeds, [], { tables: ['Top table'] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.pairings).toEqual([
      { a: 's1', b: 's8', table: 'Top table' },
      { a: 's4', b: 's5', table: '2' },
      { a: 's2', b: 's7', table: '3' },
      { a: 's3', b: 's6', table: '4' },
    ]);
    expect(r.onSeeding).toEqual([]);
  });

  it('plays the winners of adjacent matches against each other, whichever way round they were written', () => {
    const qf = [won('s8', 's1', 's8'), won('s5', 's4'), won('s2', 's7'), won('s6', 's3')];
    const r = bracketRound(seeds, [qf]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.pairings.map(p => [p.a, p.b])).toEqual([['s8', 's5'], ['s2', 's6']]);
  });

  it('sends the higher seed through on a draw, and says so', () => {
    const qf = [won('s1', 's8', null), won('s4', 's5'), won('s2', 's7'), won('s3', 's6', null)];
    const r = bracketRound(seeds, [qf]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.pairings.map(p => [p.a, p.b])).toEqual([['s1', 's4'], ['s2', 's3']]);
    expect(r.onSeeding).toEqual(['s1', 's3']);
  });

  it('will not go on until the round before is all confirmed', () => {
    const qf = [won('s1', 's8'), { a: 's4', b: 's5', decided: false, winner: null }, won('s2', 's7'), won('s3', 's6')];
    expect(bracketRound(seeds, [qf])).toEqual({ ok: false, reason: 'unplayed', champion: null });
  });

  it('refuses a round that does not follow the bracket', () => {
    const qf = [won('s1', 's5'), won('s4', 's8'), won('s2', 's7'), won('s3', 's6')];
    expect(bracketRound(seeds, [qf])).toEqual({ ok: false, reason: 'mismatch', champion: null });
  });

  it('names the champion once the final is played', () => {
    const qf = [won('s1', 's8'), won('s4', 's5'), won('s2', 's7'), won('s3', 's6')];
    const sf = [won('s1', 's4'), won('s2', 's3')];
    const fin = [won('s1', 's2', 's2')];
    expect(bracketRound(seeds, [qf, sf, fin])).toEqual({ ok: false, reason: 'decided', champion: 's2' });
  });

  it('caps the field to the largest power of two the seeds allow', () => {
    const r = bracketRound(seeds.slice(0, 6), []);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.pairings.map(p => [p.a, p.b])).toEqual([['s1', 's4'], ['s2', 's3']]);
  });

  it('has nothing to pair for fewer than two seeds', () => {
    expect(bracketRound([], [])).toEqual({ ok: false, reason: 'decided', champion: null });
    expect(bracketRound(['s1'], [])).toEqual({ ok: false, reason: 'decided', champion: 's1' });
  });
});

describe('impliedOutcome', () => {
  const wdl = [
    { key: 'win', points: 3, opposite: 'loss' }, { key: 'draw', points: 1, opposite: 'draw' }, { key: 'loss', points: 0, opposite: 'win' },
  ];
  const aos = [
    { key: 'major-win',  points: 4, opposite: 'major-loss', min_margin: 5 },
    { key: 'minor-win',  points: 3, opposite: 'minor-loss' },
    { key: 'draw',       points: 2, opposite: 'draw' },
    { key: 'minor-loss', points: 1, opposite: 'minor-win' },
    { key: 'major-loss', points: 0, opposite: 'major-win' },
  ];

  it('reads win, draw and loss off a plain scheme', () => {
    expect(impliedOutcome(wdl, 14, 9)).toBe('win');
    expect(impliedOutcome(wdl, 9, 14)).toBe('loss');
    expect(impliedOutcome(wdl, 11, 11)).toBe('draw');
  });

  it('picks the tier the margin reaches, from either side', () => {
    expect(impliedOutcome(aos, 20, 14)).toBe('major-win');
    expect(impliedOutcome(aos, 20, 15)).toBe('major-win');
    expect(impliedOutcome(aos, 20, 16)).toBe('minor-win');
    expect(impliedOutcome(aos, 14, 20)).toBe('major-loss');
    expect(impliedOutcome(aos, 16, 20)).toBe('minor-loss');
    expect(impliedOutcome(aos, 10, 10)).toBe('draw');
  });

  it('says nothing when the scheme has no answer', () => {
    const noDraw = wdl.filter(o => o.key !== 'draw');
    expect(impliedOutcome(noDraw, 5, 5)).toBeNull();
    expect(impliedOutcome([{ key: 'played', points: 1, opposite: 'played' }], 5, 3)).toBeNull();
    // Only tiered wins, none reached: the scheme cannot name a narrow win.
    expect(impliedOutcome(aos.filter(o => o.key !== 'minor-win' && o.key !== 'minor-loss'), 12, 10)).toBeNull();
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
