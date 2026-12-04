/**
 * pairings.ts — the pairing generators. PURE: no imports, no I/O, no clock.
 *
 * Three of them. `pairRound` is Swiss, phase two of docs/pairings-plan.md:
 * given who is going, where they stand and who has already played whom,
 * produce the NEXT round's pairings the way the packs we read describe it
 * (the MCP Challenger packet, GW's tournament packs, FIDE's Swiss rules for
 * the idea). `roundRobin`, phase three, fills EVERY unplayed round at once
 * so that everyone plays everyone; `bracketRound`, also phase three, is the
 * knockout after a progression cut. Each is documented where it is defined.
 *
 * Swiss:
 *
 *   - Round 1 is random, the bye included.
 *   - Later rounds pair WITHIN score groups (equal tournament points), at
 *     random within the group. An odd group floats its lowest-ranked player
 *     down to the next group.
 *   - Nobody plays the same opponent twice. When a group cannot be paired
 *     without a rematch the search widens to the next group, and only when
 *     the whole field cannot be paired without one is a rematch allowed —
 *     and counted, so the form can say so.
 *   - An odd field gives one bye: random in round 1, afterwards the
 *     lowest-ranked player who has not had one.
 *   - Tables run from the top pairing down, named after the venue's tables
 *     when it has them and numbered otherwise.
 *
 * Randomness comes from a seeded generator, so the same seed always gives the
 * same pairings: that is what makes the tests possible and a "Re-pair" that
 * the organiser did not like reproducible. The caller picks the seed.
 *
 * Writing the result is one RPC, `battlepack_set_pairings`, which the form
 * calls with what this returns. Nothing here knows about the database, the
 * roster or handles — ids in, ids out.
 */

/** One player as the generator sees them. */
export interface Entrant {
  id: string;
  /** Tournament points so far. Equal points is the same score group. */
  points: number;
  /**
   * Position in the standings after every tiebreaker, 0 at the top. Decides
   * who floats out of an odd group and who gets a later bye. Ties are fine;
   * they are broken at random.
   */
  rank: number;
}

/** A pairing already on the event, any round, any status. `b` null is a bye. */
export interface PriorMatch {
  a: string;
  b: string | null;
}

/** One pairing to write. `b` null is a bye, which has no table. */
export interface Pairing {
  a: string;
  b: string | null;
  table: string | null;
}

export interface PairRoundOptions {
  /** Any integer. The same seed over the same inputs gives the same pairings. */
  seed: number;
  /** The venue's table names, top table first. Past the end, tables are numbered. */
  tables?: string[];
}

export interface PairRoundResult {
  /** Top table first; the bye, if any, last. */
  pairings: Pairing[];
  /** Who sat out. */
  bye: string | null;
  /** Players paired below their own score group, top first. */
  floats: string[];
  /** Pairings that repeat an earlier one, allowed only because nothing else was possible. */
  rematches: number;
}

/**
 * mulberry32: a small, well-distributed 32-bit generator. Returns numbers in
 * [0, 1). Chosen over Math.random for one reason — it takes a seed.
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A copy of the list in random order (Fisher–Yates). */
function shuffle<T>(list: T[], rng: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const pick = <T>(list: T[], rng: () => number): T => list[Math.floor(rng() * list.length)];

/** One key for a pair whichever way round it is written. */
const pairKey = (x: string, y: string) => (x < y ? `${x}|${y}` : `${y}|${x}`);

/** How many recursive steps the no-rematch search may take before giving up. */
const SEARCH_BUDGET = 50_000;

/**
 * Pair the next round.
 *
 * `history` is EVERY match already on the event except the round being
 * paired — a rematch is a rematch whether or not the first game has been
 * confirmed, and a round being re-paired must not count against itself.
 */
export function pairRound(entrants: Entrant[], history: PriorMatch[], options: PairRoundOptions): PairRoundResult {
  const rng = mulberry32(options.seed);
  const firstRound = history.length === 0;

  const played = new Set<string>();
  const hadBye = new Set<string>();
  for (const m of history) {
    if (m.b == null) hadBye.add(m.a);
    else played.add(pairKey(m.a, m.b));
  }
  const rematch = (x: string, y: string) => played.has(pairKey(x, y));

  // ── The bye ───────────────────────────────────────────────────────────────
  let pool = [...entrants];
  let bye: string | null = null;
  if (pool.length % 2 === 1) {
    if (firstRound) {
      bye = pick(pool, rng).id;
    } else {
      // The lowest-ranked player who has not had one: lowest score group
      // first, then the worst rank within it, then chance.
      let cands = pool.filter(e => !hadBye.has(e.id));
      if (cands.length === 0) cands = pool;
      const low = Math.min(...cands.map(e => e.points));
      cands = cands.filter(e => e.points === low);
      const worst = Math.max(...cands.map(e => e.rank));
      cands = cands.filter(e => e.rank === worst);
      bye = pick(cands, rng).id;
    }
    pool = pool.filter(e => e.id !== bye);
  }

  // ── The order ─────────────────────────────────────────────────────────────
  //
  // Score groups from the top down, random within each. After round 1 the
  // lowest-ranked player of a group goes last, so that when the group is odd
  // they are the one left over to float down.
  const groups = new Map<number, Entrant[]>();
  for (const e of pool) groups.set(e.points, [...(groups.get(e.points) ?? []), e]);
  const order: Entrant[] = [];
  for (const pts of [...groups.keys()].sort((x, y) => y - x)) {
    const g = shuffle(groups.get(pts)!, rng);
    if (!firstRound && g.length > 1) {
      const worst = Math.max(...g.map(e => e.rank));
      const i = g.findIndex(e => e.rank === worst);
      g.push(...g.splice(i, 1));
    }
    order.push(...g);
  }
  const ids = order.map(e => e.id);
  const pointsOf = new Map(entrants.map(e => [e.id, e.points]));

  // ── The matching ──────────────────────────────────────────────────────────
  //
  // Take the first player still unpaired and try each later player in order
  // — the rest of their group first, then the group below — backtracking
  // when the remainder cannot be finished without a rematch. Fields of a
  // hundred with a few forbidden pairs finish in a handful of steps; the
  // budget is for the pathological end of an event where almost everyone
  // has played almost everyone.
  let steps = 0;
  const search = (rest: string[]): [string, string][] | null => {
    if (rest.length === 0) return [];
    if (++steps > SEARCH_BUDGET) return null;
    const [p, ...others] = rest;
    for (let i = 0; i < others.length; i += 1) {
      const q = others[i];
      if (rematch(p, q)) continue;
      const sub = search([...others.slice(0, i), ...others.slice(i + 1)]);
      if (sub) return [[p, q], ...sub];
    }
    return null;
  };

  let pairs = search(ids);
  let rematches = 0;
  if (!pairs) {
    // Rematches it is. Each player takes the first fresh opponent below
    // them, and the nearest opponent when there is none.
    pairs = [];
    const rest = [...ids];
    while (rest.length > 0) {
      const p = rest.shift()!;
      let i = rest.findIndex(q => !rematch(p, q));
      if (i < 0) { i = 0; rematches += 1; }
      pairs.push([p, rest.splice(i, 1)[0]]);
    }
  }

  const floats = pairs
    .filter(([a, b]) => pointsOf.get(a) !== pointsOf.get(b))
    .map(([a, b]) => ((pointsOf.get(a) ?? 0) >= (pointsOf.get(b) ?? 0) ? a : b));

  const pairings: Pairing[] = pairs.map(([a, b], i) => ({ a, b, table: options.tables?.[i] ?? String(i + 1) }));
  if (bye) pairings.push({ a: bye, b: null, table: null });

  return { pairings, bye, floats, rematches };
}


// ── Round robin ─────────────────────────────────────────────────────────────

export interface RoundRobinResult {
  /**
   * One list per round filled, in the order the rounds were given; within a
   * round, top table first and the bye, if any, last. Fewer lists than rounds
   * asked for when everyone has met before the rounds run out.
   */
  rounds: Pairing[][];
  /** True when, these rounds and the history together, every pair has met. */
  complete: boolean;
  /** Pairings that repeat an earlier one, allowed only because nothing else was possible. */
  rematches: number;
}

/**
 * Everyone plays everyone: fill up to `rounds` rounds at once.
 *
 * Phase three of docs/pairings-plan.md, for the small fields (eight or fewer)
 * where Swiss degenerates into a round robin anyway, and for club leagues
 * that want the whole fixture list on day one.
 *
 *   - Nothing played yet: the circle method. Seat the field at random (an
 *     odd field gets an empty chair), fix one seat and turn the rest a place
 *     a round. Every pair meets exactly once in n−1 rounds (n for an odd
 *     field, each player sitting out once) — guaranteed, whatever the size.
 *   - Rounds already played: those pairings stand, so the schedule must be
 *     found around them. A search over the remaining rounds together — a
 *     perfect matching of fresh pairs for each, backtracking into the round
 *     before when a later one cannot be finished — because round by round
 *     greedily can paint itself into a corner (six players, three rounds
 *     down, the pairs left forming two triangles). The bye goes to whoever
 *     has had fewest. Small fields finish in a blink; a large one with a long
 *     history may exhaust the budget, and then, as for Swiss, rematches are
 *     allowed, kept to a minimum and counted.
 *
 * Filling stops as soon as every pair has met, so a schedule longer than the
 * robin needs leaves its last rounds empty for the organiser. Writing is one
 * `battlepack_set_pairings` per round; the form does that.
 */
export function roundRobin(ids: string[], history: PriorMatch[], rounds: number, options: PairRoundOptions): RoundRobinResult {
  const rng = mulberry32(options.seed);
  const n = ids.length;
  const inField = new Set(ids);
  const allPairs = (n * (n - 1)) / 2;
  const label = (pairs: [string, string][], bye: string | null): Pairing[] => {
    const out: Pairing[] = pairs.map(([a, b], i) => ({ a, b, table: options.tables?.[i] ?? String(i + 1) }));
    if (bye) out.push({ a: bye, b: null, table: null });
    return out;
  };

  if (n < 2 || rounds < 1) return { rounds: [], complete: n < 2, rematches: 0 };

  // What the history already settled, among these players only.
  const met = new Set<string>();
  const byes = new Map<string, number>(ids.map(id => [id, 0]));
  for (const m of history) {
    if (!inField.has(m.a)) continue;
    if (m.b == null) byes.set(m.a, (byes.get(m.a) ?? 0) + 1);
    else if (inField.has(m.b)) met.add(pairKey(m.a, m.b));
  }

  // ── Clean slate: the circle method ────────────────────────────────────────
  if (met.size === 0) {
    const seats: (string | null)[] = shuffle(ids, rng);
    if (seats.length % 2 === 1) seats.push(null);
    const m = seats.length;
    const out: Pairing[][] = [];
    let arr = seats;
    for (let r = 0; r < Math.min(rounds, m - 1); r += 1) {
      const pairs: [string, string][] = [];
      let bye: string | null = null;
      for (let i = 0; i < m / 2; i += 1) {
        const x = arr[i];
        const y = arr[m - 1 - i];
        if (x == null) bye = y;
        else if (y == null) bye = x;
        else pairs.push([x, y]);
      }
      out.push(label(pairs, bye));
      arr = [arr[0], arr[m - 1], ...arr.slice(1, m - 1)];
    }
    return { rounds: out, complete: out.length === m - 1, rematches: 0 };
  }

  // ── Around what has been played: search the rounds together ───────────────
  const fewestByes = (pool: string[]): string[] => {
    const low = Math.min(...pool.map(id => byes.get(id) ?? 0));
    return shuffle(pool.filter(id => (byes.get(id) ?? 0) === low), rng);
  };
  // Each round's candidate order is fixed up front so the search is a
  // function of the seed alone, however it backtracks.
  const orders = Array.from({ length: rounds }, () => shuffle(ids, rng));
  const byeOrders = Array.from({ length: rounds }, () => (n % 2 === 1 ? fewestByes(ids) : [null]));

  const found: Pairing[][] = [];
  let steps = 0;
  class Budget extends Error {}

  const fill = (k: number): boolean => {
    if (k === rounds || met.size === allPairs) return true;
    for (const bye of byeOrders[k]) {
      const rest = orders[k].filter(id => id !== bye);
      if (bye) byes.set(bye, (byes.get(bye) ?? 0) + 1);
      if (match(k, rest, [], bye)) return true;
      if (bye) byes.set(bye, (byes.get(bye) ?? 0) - 1);
    }
    return false;
  };
  const match = (k: number, rest: string[], pairs: [string, string][], bye: string | null): boolean => {
    if (++steps > SEARCH_BUDGET) throw new Budget();
    if (rest.length === 0) {
      for (const [a, b] of pairs) met.add(pairKey(a, b));
      found.push(label(pairs, bye));
      if (fill(k + 1)) return true;
      found.pop();
      for (const [a, b] of pairs) met.delete(pairKey(a, b));
      return false;
    }
    const [p, ...others] = rest;
    for (let i = 0; i < others.length; i += 1) {
      const q = others[i];
      if (met.has(pairKey(p, q))) continue;
      if (match(k, [...others.slice(0, i), ...others.slice(i + 1)], [...pairs, [p, q]], bye)) return true;
    }
    return false;
  };

  try {
    if (fill(0)) return { rounds: found, complete: met.size === allPairs, rematches: 0 };
  } catch (e) {
    if (!(e instanceof Budget)) throw e;
  }

  // ── Rematches it is ───────────────────────────────────────────────────────
  //
  // Round by round, each player takes the first fresh opponent and the
  // nearest one when there is none, the way Swiss falls back. Start again
  // from the history alone: the search may have left half a schedule behind.
  met.clear();
  for (const id of ids) byes.set(id, 0);
  for (const m of history) {
    if (!inField.has(m.a)) continue;
    if (m.b == null) byes.set(m.a, (byes.get(m.a) ?? 0) + 1);
    else if (inField.has(m.b)) met.add(pairKey(m.a, m.b));
  }
  const out: Pairing[][] = [];
  let rematches = 0;
  for (let k = 0; k < rounds && met.size < allPairs; k += 1) {
    const bye = n % 2 === 1 ? fewestByes(ids)[0] : null;
    if (bye) byes.set(bye, (byes.get(bye) ?? 0) + 1);
    const rest = shuffle(ids.filter(id => id !== bye), rng);
    const pairs: [string, string][] = [];
    while (rest.length > 0) {
      const p = rest.shift()!;
      let i = rest.findIndex(q => !met.has(pairKey(p, q)));
      if (i < 0) { i = 0; rematches += 1; }
      const q = rest.splice(i, 1)[0];
      met.add(pairKey(p, q));
      pairs.push([p, q]);
    }
    out.push(label(pairs, bye));
  }
  return { rounds: out, complete: met.size === allPairs, rematches };
}

// ── Knockout bracket ────────────────────────────────────────────────────────

/** A bracket match already on the board, for working out who goes through. */
export interface BracketMatch {
  a: string;
  b: string;
  /** Confirmed with an outcome. Until then nobody has gone through. */
  decided: boolean;
  /** Who took it, or null for a draw — the higher seed goes through then. */
  winner: string | null;
}

export type BracketOutcome =
  | { ok: true; pairings: Pairing[]; /** Players through on seeding after a draw. */ onSeeding: string[] }
  | {
      ok: false;
      /** unplayed: the round before is not all confirmed. mismatch: it does not follow the bracket. decided: nobody left to pair. */
      reason: 'unplayed' | 'mismatch' | 'decided';
      /** When decided, who won the whole thing (null for an empty field). */
      champion: string | null;
    };

/**
 * Seeds in bracket order for a field of `size` (a power of two), 1-based:
 * [1, 8, 4, 5, 2, 7, 3, 6] for eight. Adjacent entries play each other, the
 * winners of adjacent pairs play each other, and so on — so 1 meets 8, then
 * the winner of 4–5, and cannot meet 2 before the final. Built the usual
 * way: each seed in the order for half the size is followed by its mirror.
 */
export function bracketOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap(s => [s, n + 1 - s]);
  }
  return order;
}

/**
 * The next round of a knockout.
 *
 * Phase three of docs/pairings-plan.md, the progression cut: MCP's "top 8
 * after Swiss". `seeds` is the standing going INTO the cut, best first; the
 * field is the largest power of two that fits in it (a top 8 with seven
 * entrants is a top 4), seated in `bracketOrder`. `played` is every bracket
 * round already on the board, oldest first. Each is read against the slots
 * it should hold: the match between the two players in each adjacent pair
 * must be there and decided, and its winner — the higher seed on a draw —
 * takes the slot forward. The pairings returned are the slots left, two by
 * two, higher seed as player A, top of the bracket on the top table. A
 * fixed bracket rather than re-seeding, because that is the one people
 * draw on the wall.
 */
export function bracketRound(seeds: string[], played: BracketMatch[][], options: { tables?: string[] } = {}): BracketOutcome {
  const size = seeds.length < 2 ? 0 : 2 ** Math.floor(Math.log2(seeds.length));
  if (size < 2) return { ok: false, reason: 'decided', champion: seeds[0] ?? null };
  const seedOf = new Map(seeds.map((id, i) => [id, i]));
  let slots = bracketOrder(size).map(s => seeds[s - 1]);
  const onSeeding: string[] = [];

  for (const round of played) {
    const next: string[] = [];
    for (let i = 0; i < slots.length; i += 2) {
      const [x, y] = [slots[i], slots[i + 1]];
      const m = round.find(k => (k.a === x && k.b === y) || (k.a === y && k.b === x));
      if (!m) return { ok: false, reason: 'mismatch', champion: null };
      if (!m.decided) return { ok: false, reason: 'unplayed', champion: null };
      let through = m.winner;
      if (through !== x && through !== y) {
        through = (seedOf.get(x) ?? 0) <= (seedOf.get(y) ?? 0) ? x : y;
        onSeeding.push(through);
      }
      next.push(through);
    }
    slots = next;
    if (slots.length < 2) return { ok: false, reason: 'decided', champion: slots[0] ?? null };
  }

  const pairings: Pairing[] = [];
  for (let i = 0; i < slots.length; i += 2) {
    pairings.push({ a: slots[i], b: slots[i + 1], table: options.tables?.[i / 2] ?? String(i / 2 + 1) });
  }
  return { ok: true, pairings, onSeeding };
}

// ── The result the game points imply ────────────────────────────────────────

/** The slice of a scheme outcome this needs. `min_margin` is a tiered win's threshold. */
export interface OutcomeLike {
  key: string;
  points: number;
  opposite: string;
  min_margin?: number | null;
}

/**
 * The outcome that `mine` and `theirs` game points imply, from the first
 * player's side, or null when the scheme cannot say.
 *
 * Equal points are the draw — the outcome that is its own opposite. Otherwise
 * the winner takes the best winning outcome whose `min_margin` the margin
 * meets (Age of Sigmar's major victory at five or more), or the plainest win
 * when no tier applies (the minor), and the loser takes its opposite. A
 * winning outcome is one worth more than its opposite. Tiered-win presets
 * exist so that players can type two numbers and not have to know which
 * tier they are in; this is the function that knows.
 */
export function impliedOutcome(outcomes: OutcomeLike[], mine: number, theirs: number): string | null {
  const pointsOf = (key: string) => outcomes.find(o => o.key === key)?.points;
  if (mine === theirs) return outcomes.find(o => o.opposite === o.key)?.key ?? null;
  const wins = outcomes.filter(o => (pointsOf(o.opposite) ?? o.points) < o.points);
  const margin = Math.abs(mine - theirs);
  const tiered = wins.filter(o => o.min_margin != null && margin >= o.min_margin).sort((x, y) => y.points - x.points);
  const plain = wins.filter(o => o.min_margin == null).sort((x, y) => x.points - y.points);
  const win = tiered[0] ?? plain[0];
  if (!win) return null;
  return mine > theirs ? win.key : win.opposite;
}

/**
 * How many Swiss rounds a field of this size wants, from the MCP Challenger
 * packet's table (4–16 players: 4 rounds; to 32: 5; to 64: 6; to 128: 7;
 * beyond: 8), capped at the round robin — a field of three has three rounds
 * in it and no more without a rematch.
 */
export function suggestedRounds(players: number): number {
  if (players < 2) return 0;
  const swiss = players <= 16 ? 4 : players <= 32 ? 5 : players <= 64 ? 6 : players <= 128 ? 7 : 8;
  return Math.min(players - 1, swiss);
}

/** "Table 2" before "Table 10": the order a venue means when it numbers its tables. */
export const naturalOrder = (x: string, y: string) => x.localeCompare(y, undefined, { numeric: true, sensitivity: 'base' });
