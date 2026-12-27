/**
 * standings.ts — who came where at a BattlePack event. Pure: scores and
 * matches in, a sorted table out. Shared so the event's own pages and the
 * After Action Report can't disagree. BattlePack reaches it through its
 * lib/packs.ts, which re-exports everything here.
 */

export type ScoreStatus = 'reported' | 'confirmed';

/** One row of a standings table: a player, their points per round, the sum. */
export interface Standing {
  handle: string;
  team_id: string | null;
  /** Round id → points. A round with no confirmed score is simply absent. */
  points: Record<string, number>;
  total: number;
  /**
   * Round id → points the PLAYER reported and nobody has confirmed. Counts
   * for nothing; the editor shows it so the organiser can see what to
   * confirm. A reader's rows never carry one.
   */
  reported: Record<string, number>;
  /**
   * Present only when the event scores MATCHES. Outcome key → how many times,
   * from confirmed matches; game points for and against; strength of schedule
   * (the mean of each opponent's points per round played, byes excluded); and
   * how many confirmed matches, byes included.
   */
  record?: Record<string, number>;
  game_points?: number;
  game_points_against?: number;
  sos?: number;
  /** Sum of every opponent's points (Buchholz). */
  buchholz?: number;
  /** Winning results — outcomes worth more than their opposite. */
  wins?: number;
  played?: number;
}

/** What standings() needs to know about a match, whichever side sent it. */
export interface MatchLike {
  round_id: string;
  table_label?: string | null;
  a: string;
  b: string | null;
  outcome_a: string | null;
  outcome_b: string | null;
  game_points_a: number | null;
  game_points_b: number | null;
  status: 'pending' | 'reported' | 'confirmed';
}

/** One way a match can end, from one player's side. */
export interface SchemeOutcome {
  /** Stable id; labels may be renamed, keys never change. */
  key: string;
  label: string;
  points: number;
  /** What the OTHER player gets when this is yours: win ↔ loss, draw ↔ draw. */
  opposite: string;
  /**
   * For a tiered win: it counts only when won by at least this many game
   * points (Age of Sigmar's major victory at five or more). A win without
   * one is the plain tier. Read by `impliedOutcome()`, which turns two game
   * scores into a result; nothing else, and not the database CHECK, looks at
   * it. Absent or null on every other outcome.
   */
  min_margin?: number | null;
}

/**
 * How matches turn into points. An ordered list of outcomes rather than three
 * fixed numbers, because Age of Sigmar ranks major and minor wins and every
 * other game is win / draw / loss — the list holds both. Null on the pack
 * means points are typed per player, as before 0.26.0.
 */
export interface Scheme {
  outcomes: SchemeOutcome[];
  /** What a bye scores: which outcome, and the game points written for it. */
  bye: { outcome: string | null; game_points: number | null };
  /** Whether a per-player game score (VP) is recorded with each result. */
  game_points: 'none' | 'vp';
  /**
   * What breaks a tie on points, in order. Absent means the order 0.26.0
   * used: strength of schedule, game points, game point difference.
   */
  tiebreakers?: Tiebreaker[];
}

export type Tiebreaker = 'sos' | 'buchholz' | 'game_points' | 'game_points_diff' | 'wins';

/**
 * Every tiebreaker on offer: the column heading it gets in the standings
 * table and the sentence the form shows for it. The game-point ones only mean
 * anything when game points are recorded, and `schemeTiebreakers` drops them
 * otherwise, so a column is never all zeros.
 */
export const TIEBREAKERS: { key: Tiebreaker; label: string; short: string; hint: string; needsVp: boolean }[] = [
  { key: 'sos',              label: 'Strength of schedule',  short: 'SoS', needsVp: false,
    hint: 'The mean of each opponent\u2019s points per round they played. A bye is not an opponent.' },
  { key: 'buchholz',         label: 'Opponents\u2019 points',  short: 'Opp', needsVp: false,
    hint: 'The sum of every opponent\u2019s points — Buchholz, as chess calls it.' },
  { key: 'game_points',      label: 'Game points',           short: 'GP',  needsVp: true,
    hint: 'Game points scored, in total.' },
  { key: 'game_points_diff', label: 'Game point difference', short: 'GP\u00b1', needsVp: true,
    hint: 'Game points scored minus game points conceded.' },
  { key: 'wins',             label: 'Wins',                  short: 'W',   needsVp: false,
    hint: 'Winning results: every outcome worth more than what the other player gets.' },
];

export const DEFAULT_TIEBREAKERS: Tiebreaker[] = ['sos', 'game_points', 'game_points_diff'];

/** The order a scheme breaks ties in — its own list or the default, less any game-point ones it cannot fill. */
export const schemeTiebreakers = (scheme: Scheme | null | undefined): Tiebreaker[] => {
  const list = scheme?.tiebreakers ?? DEFAULT_TIEBREAKERS;
  const vp = scheme?.game_points === 'vp';
  return list.filter(k => vp || !TIEBREAKERS.find(x => x.key === k)?.needsVp);
};

/** One row's figure for one tiebreaker, higher being better. */
export const tiebreakValue = (row: Standing, key: Tiebreaker): number => {
  switch (key) {
    case 'sos':              return row.sos ?? 0;
    case 'buchholz':         return row.buchholz ?? 0;
    case 'game_points':      return row.game_points ?? 0;
    case 'game_points_diff': return (row.game_points ?? 0) - (row.game_points_against ?? 0);
    case 'wins':             return row.wins ?? 0;
  }
};

/** The outcome for a key, or null. */
export const schemeOutcome = (scheme: Scheme, key: string | null | undefined): SchemeOutcome | null =>
  key ? scheme.outcomes.find(o => o.key === key) ?? null : null;

/**
 * Keys that mean "I won", for a record column: everything whose opposite is
 * worth less than itself. Draws are their own opposite and so excluded.
 */
export const winningKeys = (scheme: Scheme): string[] =>
  scheme.outcomes.filter(o => (schemeOutcome(scheme, o.opposite)?.points ?? o.points) < o.points).map(o => o.key);

/**
 * The standings, from whatever scores the caller has.
 *
 * ONE FUNCTION FOR BOTH READERS: the editor hands it every row on the pack
 * with the roster for handles; the public page hands it the confirmed rows
 * `battlepack_by_slug` chose to send. Only CONFIRMED points count — a
 * reported score is listed as pending and adds nothing — so a table and a
 * team total can never disagree about what a number means.
 *
 * Sorted by total, highest first; in matches mode then by the scheme's
 * tiebreakers in its order (`schemeTiebreakers`); then by handle so ties are
 * stable.
 */
export function standings(
  scores: { handle: string; team_id: string | null; round_id: string; points: number; status: ScoreStatus }[],
  matches?: MatchLike[],
  scheme?: Scheme | null,
): Standing[] {
  const byHandle = new Map<string, Standing>();
  for (const s of scores) {
    let row = byHandle.get(s.handle);
    if (!row) {
      row = { handle: s.handle, team_id: s.team_id, points: {}, total: 0, reported: {} };
      byHandle.set(s.handle, row);
    }
    if (s.status === 'confirmed') {
      row.points[s.round_id] = s.points;
      row.total += s.points;
    } else {
      row.reported[s.round_id] = s.points;
    }
  }
  if (!matches) {
    return [...byHandle.values()].sort((a, b) => b.total - a.total || a.handle.localeCompare(b.handle));
  }

  // Matches mode. Only CONFIRMED matches say anything, the same rule as
  // scores. A player with a pairing but no confirmed result still gets a
  // row, so the table lists everyone who has been paired.
  const row = (handle: string) => {
    let r = byHandle.get(handle);
    if (!r) {
      r = { handle, team_id: null, points: {}, total: 0, reported: {} };
      byHandle.set(handle, r);
    }
    r.record ??= {};
    r.game_points ??= 0;
    r.game_points_against ??= 0;
    r.played ??= 0;
    return r;
  };
  const opponents = new Map<string, string[]>();
  for (const m of matches) {
    const ra = row(m.a);
    const rb = m.b ? row(m.b) : null;
    if (m.status !== 'confirmed' || !m.outcome_a) continue;
    ra.played! += 1;
    ra.record![m.outcome_a] = (ra.record![m.outcome_a] ?? 0) + 1;
    ra.game_points! += m.game_points_a ?? 0;
    ra.game_points_against! += m.game_points_b ?? 0;
    if (rb && m.b) {
      rb.played! += 1;
      if (m.outcome_b) rb.record![m.outcome_b] = (rb.record![m.outcome_b] ?? 0) + 1;
      rb.game_points! += m.game_points_b ?? 0;
      rb.game_points_against! += m.game_points_a ?? 0;
      opponents.set(m.a, [...(opponents.get(m.a) ?? []), m.b]);
      opponents.set(m.b, [...(opponents.get(m.b) ?? []), m.a]);
    }
  }
  const winning = scheme ? winningKeys(scheme) : [];
  for (const r of byHandle.values()) {
    if (r.record === undefined) { r.record = {}; r.game_points = 0; r.game_points_against = 0; r.played = 0; }
    const opp = opponents.get(r.handle) ?? [];
    r.sos = opp.length === 0 ? 0
      : opp.reduce((sum, h) => {
          const o = byHandle.get(h);
          return sum + (o && o.played ? o.total / o.played : 0);
        }, 0) / opp.length;
    r.buchholz = opp.reduce((sum, h) => sum + (byHandle.get(h)?.total ?? 0), 0);
    r.wins = winning.reduce((sum, k) => sum + (r.record?.[k] ?? 0), 0);
  }
  const order = schemeTiebreakers(scheme);
  return [...byHandle.values()].sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    for (const tb of order) {
      const d = tiebreakValue(b, tb) - tiebreakValue(a, tb);
      if (d !== 0) return d;
    }
    return a.handle.localeCompare(b.handle);
  });
}

/** Losing results: outcomes worth less than what the other player gets. */
export const losingKeys = (scheme: Scheme): string[] =>
  scheme.outcomes.filter(o => (schemeOutcome(scheme, o.opposite)?.points ?? o.points) > o.points).map(o => o.key);

/**
 * A player's place, counting from 1, or null when they aren't in the table.
 * Players level on points and every tiebreaker share a place: the table lists
 * them by name, which is no reason for one to finish above the other.
 */
export function placeOf(rows: Standing[], handle: string, scheme?: Scheme | null): number | null {
  const mine = rows.find(r => r.handle === handle);
  if (!mine) return null;
  const keys = mine.record ? schemeTiebreakers(scheme) : [];
  const level = (r: Standing) => r.total === mine.total && keys.every(k => tiebreakValue(r, k) === tiebreakValue(mine, k));
  return rows.findIndex(level) + 1;
}
