/**
 * PairingsDemo.tsx — Swiss, round by round, with the standings beside it
 *
 * The third replica on this site and the one the "draw, scores, standings"
 * section was waiting for. A still picture of a pairings table is a picture of
 * a list of names; the whole claim is that the NEXT round depends on the last
 * one, which only a working thing can show.
 *
 * WHAT IT REPLICATES, and what it deliberately doesn't:
 *
 * The pairing rules are `lib/pairings.ts`'s rules, re-stated here rather than
 * imported — the same decision LeagueDemo makes, for the same reason: importing
 * the real module would drag the pack types, the entrant shape and eventually
 * the Supabase client onto a public marketing page. The seeded generator is
 * copied exactly (mulberry32), so this is the same arithmetic, not a lookalike.
 *
 *   - Round 1 is random, the bye included.
 *   - Later rounds pair WITHIN score groups, at random inside the group. The
 *     lowest-ranked player of an odd group goes last and floats down.
 *   - Nobody plays the same opponent twice: the search backtracks, widening
 *     past the group before it will allow a rematch.
 *   - An odd field gives one bye — random in round 1, afterwards the
 *     lowest-ranked player who has not had one.
 *   - Tables run from the top pairing down.
 *
 * What is NOT here: the rematch fallback (a seven-player field over three
 * rounds cannot reach it), the search budget, the round robin and the
 * progression cut. If the real rules change, this file changes with them — and
 * the real ones have tests, which is the right way round.
 *
 * The RESULTS are invented by the same seeded generator, because a demo needs
 * standings that move and nobody is here to play seven games of Warhammer. The
 * app does not roll dice for you: in the app a player reports their own result
 * from the event page and the organiser confirms it, which is what the copy
 * beside this section says and what the footer strip below repeats.
 *
 * Seven players, so the field is always odd and the bye rule is always on
 * screen. Every name is invented.
 */

import { useMemo, useState } from 'react';

/* ── The generator, copied from lib/pairings.ts ─────────────────────────────
 *
 * Exactly as it is there. A different PRNG would give different pairings for
 * the same seed, which would make this a lookalike rather than a replica.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(list: T[], rng: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const pairKey = (x: string, y: string) => (x < y ? `${x}|${y}` : `${y}|${x}`);

const PLAYERS = ['Priya', 'Tom', 'Ellie', 'Rob', 'Hannah', 'Sam', 'Dev'];

/** Win 3, draw 1, loss 0 — the shape of the "standard" scheme. */
const WIN = 3;
const DRAW = 1;
const ROUNDS = 3;

interface Match {
  a: string;
  /** null is the bye. */
  b: string | null;
  table: string | null;
  /** 'a' | 'b' | 'draw', or null for a bye. */
  winner: 'a' | 'b' | 'draw' | null;
  /** True when this player was paired below their own score group. */
  floated: boolean;
}

interface Standing {
  name: string;
  points: number;
  rank: number;
}

/** Points after the rounds played so far. A bye scores a win. */
function standingsAfter(rounds: Match[][]): Standing[] {
  const pts = new Map(PLAYERS.map(p => [p, 0]));
  for (const round of rounds) {
    for (const m of round) {
      if (m.b == null) { pts.set(m.a, pts.get(m.a)! + WIN); continue; }
      if (m.winner === 'draw') {
        pts.set(m.a, pts.get(m.a)! + DRAW);
        pts.set(m.b, pts.get(m.b)! + DRAW);
      } else if (m.winner === 'a') pts.set(m.a, pts.get(m.a)! + WIN);
      else if (m.winner === 'b') pts.set(m.b, pts.get(m.b)! + WIN);
    }
  }
  /* Sorted by points, then by name — the app breaks ties on real tiebreakers
     the organiser orders; a demo with no opponents' scores uses the one stable
     thing it has, so the table doesn't reshuffle on every render. */
  return [...PLAYERS]
    .map(name => ({ name, points: pts.get(name)!, rank: 0 }))
    .sort((x, y) => y.points - x.points || x.name.localeCompare(y.name))
    .map((s, i) => ({ ...s, rank: i }));
}

/** Pair the next round. lib/pairings.ts's rules, for a field this size. */
function pairRound(table: Standing[], history: Match[][], seed: number): Match[] {
  const rng = mulberry32(seed);
  const firstRound = history.length === 0;

  const played = new Set<string>();
  const hadBye = new Set<string>();
  for (const round of history) {
    for (const m of round) {
      if (m.b == null) hadBye.add(m.a);
      else played.add(pairKey(m.a, m.b));
    }
  }

  // ── The bye: random in round one, afterwards the lowest-ranked player who
  //    has not had one — lowest score group first, worst rank within it.
  let pool = [...table];
  let bye: string | null = null;
  if (pool.length % 2 === 1) {
    if (firstRound) {
      bye = pool[Math.floor(rng() * pool.length)].name;
    } else {
      let cands = pool.filter(e => !hadBye.has(e.name));
      if (cands.length === 0) cands = pool;
      const low = Math.min(...cands.map(e => e.points));
      cands = cands.filter(e => e.points === low);
      const worst = Math.max(...cands.map(e => e.rank));
      cands = cands.filter(e => e.rank === worst);
      bye = cands[Math.floor(rng() * cands.length)].name;
    }
    pool = pool.filter(e => e.name !== bye);
  }

  // ── The order: score groups from the top down, random within each. After
  //    round one the lowest-ranked of a group goes last, so an odd group
  //    leaves THEM over to float down.
  const groups = new Map<number, Standing[]>();
  for (const e of pool) groups.set(e.points, [...(groups.get(e.points) ?? []), e]);
  const order: Standing[] = [];
  for (const pts of [...groups.keys()].sort((x, y) => y - x)) {
    const g = shuffle(groups.get(pts)!, rng);
    if (!firstRound && g.length > 1) {
      const worst = Math.max(...g.map(e => e.rank));
      const i = g.findIndex(e => e.rank === worst);
      g.push(...g.splice(i, 1));
    }
    order.push(...g);
  }

  // ── The matching: first unpaired player tries each later player in turn,
  //    backtracking when the remainder can't be finished without a rematch.
  const names = order.map(e => e.name);
  const search = (rest: string[]): [string, string][] | null => {
    if (rest.length === 0) return [];
    const [p, ...others] = rest;
    for (let i = 0; i < others.length; i += 1) {
      const q = others[i];
      if (played.has(pairKey(p, q))) continue;
      const sub = search([...others.slice(0, i), ...others.slice(i + 1)]);
      if (sub) return [[p, q], ...sub];
    }
    return null;
  };
  const pairs = search(names) ?? [];

  const pointsOf = new Map(table.map(e => [e.name, e.points]));
  const matches: Match[] = pairs.map(([a, b], i) => ({
    a,
    b,
    table: `Table ${i + 1}`,
    /* Paired against somebody from a lower score group — the float. */
    floated: pointsOf.get(a) !== pointsOf.get(b),
    winner: null,
  }));

  /* Results, invented by the same seed. The app never does this: a player
     reports and the organiser confirms. */
  for (const m of matches) {
    const roll = rng();
    m.winner = roll < 0.12 ? 'draw' : roll < 0.56 ? 'a' : 'b';
  }
  if (bye) matches.push({ a: bye, b: null, table: null, winner: null, floated: false });
  return matches;
}

export function PairingsDemo() {
  const [rounds, setRounds] = useState<Match[][]>([]);

  /* Every round is derived from the ones before it, so the whole board is one
     fold over the history — the same property the app has, and the reason
     "Start again" is a single setState rather than an undo stack. */
  const table = useMemo(() => standingsAfter(rounds), [rounds]);
  const shown = rounds[rounds.length - 1] ?? null;
  const done = rounds.length >= ROUNDS;

  const next = () => {
    if (done) return;
    setRounds(rs => [...rs, pairRound(standingsAfter(rs), rs, 1337 + rs.length)]);
  };

  /* mk-frame-live: no hover scale, because scaling live text resamples it. */
  return (
    <div className="mk-frame mk-frame-live">
      <div className="mk-frame-inner">
        <div className="mk-demo" role="group" aria-label="Interactive demo of Swiss pairings and standings">
          <div className="mk-demo-panel mk-pair">
            <div className="mk-pair-head">
              <div>
                <h3 className="mk-demo-title">Autumn Open</h3>
                <p className="mk-pair-sub">
                  {rounds.length === 0
                    ? '7 players · Swiss · Win 3, draw 1'
                    : `Round ${rounds.length} of ${ROUNDS} · Win 3, draw 1`}
                </p>
              </div>
              <button
                type="button"
                className="mk-pair-action"
                onClick={done ? () => setRounds([]) : next}
              >
                {done ? 'Start again' : rounds.length === 0 ? 'Pair round 1' : `Pair round ${rounds.length + 1}`}
              </button>
            </div>

            <div className="mk-pair-body">
              <section className="mk-pair-col">
                <h4 className="mk-pair-label">
                  {shown ? `Round ${rounds.length} pairings` : 'Pairings'}
                </h4>
                {shown ? (
                  <ul className="mk-pair-list">
                    {shown.map(m => (
                      <li key={m.a + (m.b ?? 'bye')} className="mk-pair-row" data-bye={m.b == null}>
                        <span className="mk-pair-table">{m.table ?? 'Bye'}</span>
                        {m.b == null ? (
                          <span className="mk-pair-names"><strong>{m.a}</strong> sits out</span>
                        ) : (
                          <span className="mk-pair-names">
                            <strong>{m.a}</strong> <span className="mk-pair-v">v</span> <strong>{m.b}</strong>
                            {m.floated && <span className="mk-pair-float">floated down</span>}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mk-pair-empty">
                    Nobody&rsquo;s played yet. Pair the first round and the draw is random —
                    after that it follows the table.
                  </p>
                )}
              </section>

              <section className="mk-pair-col">
                <h4 className="mk-pair-label">Standings</h4>
                <ol className="mk-pair-standings">
                  {table.map((s, i) => (
                    <li key={s.name}>
                      <span className="mk-pair-pos">{i + 1}</span>
                      <span className="mk-pair-who">{s.name}</span>
                      <span className="mk-pair-pts">{s.points}</span>
                    </li>
                  ))}
                </ol>
              </section>
            </div>

            {/* The honest footnote. Present for the shape of the thing, and
                because a demo that invents results shouldn't imply the app
                does. */}
            <p className="mk-pair-foot">
              Results here are made up so the table moves. In BattlePack a player reports
              their own, and nothing counts until you confirm it.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
