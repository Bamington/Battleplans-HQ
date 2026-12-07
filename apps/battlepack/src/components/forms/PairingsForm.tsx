/**
 * PairingsForm.tsx — the Matches half of the Scoring panel.
 *
 * Shown by ScoringForm when the pack has a SCHEME (pack.scoring_scheme), which
 * is what "this event scores matches" means. Two sections:
 *
 *   Scheme    what a result is worth. An ordered list of outcomes — Win 3,
 *             Draw 1, Loss 0; or Major win 4 … Major loss 0 — each saying
 *             what the OTHER player gets, plus what a bye scores and whether
 *             game points (VP) are recorded. A tiered win carries the margin
 *             it needs ("won by at least 5"), so that two game scores imply
 *             a result: the match cards and the public page offer "From the
 *             scores" once both are typed. Presets fill it in; every number
 *             and label stays editable. Writes go to the pack row through
 *             `onChange`, and the database re-derives every match's score
 *             when the scheme changes (20261205040000).
 *
 *   Pairings  one round at a time, as the Scoring form does: who plays whom
 *             at which table, the result from player A's side, the game
 *             points. "Pair this round" runs the Swiss generator
 *             (lib/pairings.ts — round one random, then by standing, nobody
 *             twice, the lowest-ranked bye) and writes the whole round in one
 *             RPC; "Re-pair" rolls again while nothing has been played.
 *             "Round robin" fills every round that has no results at once,
 *             so everyone plays everyone (lib/pairings.ts again). A cut —
 *             "Top 8 from here" on a round — turns that round and the ones
 *             after into a knockout: "Pair the bracket" seats the top N by
 *             standing in bracket order, then the winners of the round
 *             before (bracketRound, same file). A
 *             match can still be added or removed by hand. Clicking an
 *             outcome confirms the match and writes its scores; a player's
 *             report sits in amber with Confirm until the organiser does.
 *
 * Writes go through `battlepack_set_match` / `battlepack_delete_match` /
 * `battlepack_set_pairings`, then `reload` so the document's standings
 * catch up. The tiebreaker list under the scheme is the order `standings()`
 * sorts by and the columns the document shows.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AltArrowDown, AltArrowUp, Avatar, Button, Callout, Checkbox, Input, PanelSection, Select, Sheet, TrashBinMinimalistic,
  avatarUrl,
} from '@battleplans/ui';
import type { CategoryFormProps } from '../../registry/categories';
import {
  TIEBREAKERS, bracketLabel, bracketStage, byTable, defaultRuleset, deleteMatch, listMatches, listParticipants, outcomeLabel,
  playerLabel, schemeOutcome, schemeTiebreakers, scoringRounds, setMatch, setPairings, standings, winningKeys,
} from '../../lib/packs';
import type {
  Match, MatchInput, MatchLike, Participant, Scheme, SchemeOutcome, ScoringRound, Tiebreaker,
} from '../../lib/packs';
import { bracketRound, impliedOutcome, naturalOrder, pairRound, roundRobin, suggestedRounds } from '../../lib/pairings';
import type { BracketOutcome, Entrant, Pairing, PriorMatch } from '../../lib/pairings';
import { listStoreTables } from '../../lib/tableBlocks';
import { friendlyError } from '@battleplans/ui';

/** The reads and writes, injectable so the gallery can drive it from memory. */
export interface MatchOps {
  roster:  (packId: string) => Promise<Participant[]>;
  matches: (packId: string) => Promise<Match[]>;
  set:     (packId: string, input: MatchInput) => Promise<string>;
  remove:  (packId: string, matchId: string) => Promise<void>;
  /** Write a round's pairings at once, replacing what it had. */
  pair:    (packId: string, roundId: string, pairs: Pairing[]) => Promise<number>;
  /** The venue's table names, top table first; none when there is no venue. */
  tables:  (locationId: string | null) => Promise<string[]>;
}

export const LIVE_MATCH_OPS: MatchOps = {
  roster: listParticipants, matches: listMatches, set: setMatch, remove: deleteMatch, pair: setPairings,
  tables: async locationId => (await listStoreTables(locationId)).map(x => x.name).sort(naturalOrder),
};

/** Which round a match is in, whichever table it points at. */
export const roundOfMatch = (m: { segment_id: string | null; item_id: string | null }) => m.segment_id ?? m.item_id ?? '';

/** Points as typed into a box: blank for nothing. */
const show = (n: number | null | undefined) => (n == null ? '' : String(n));

/** A number from a box, or null for blank; undefined when it is not a number. */
const parse = (raw: string): number | null | undefined => {
  if (raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
};

/** A new outcome's key: from its label, made unique against the list. */
const keyFor = (label: string, taken: string[]) => {
  const base = label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'outcome';
  let key = base;
  for (let i = 2; taken.includes(key); i += 1) key = `${base}-${i}`;
  return key;
};

/**
 * The strip of rounds. Shared with ScoringForm, which shows it over the
 * per-player boxes; here it sits over the matches. `pending` marks rounds
 * with something waiting for the organiser.
 */
export function RoundStrip({ rounds, roundId, pending, disabled, onPick }: {
  rounds: ScoringRound[];
  roundId: string | null;
  pending: (roundId: string) => number;
  disabled?: boolean;
  onPick: (id: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="block font-body text-sm font-medium text-white">Round</span>
      {rounds.length > 1 ? (
        <div className="flex flex-wrap gap-1.5">
          {rounds.map(r => {
            const n = pending(r.id);
            return (
              <button
                key={r.id}
                type="button"
                disabled={disabled}
                aria-pressed={r.id === roundId}
                onClick={() => onPick(r.id)}
                className={[
                  'px-3 py-1.5 rounded-lg font-body text-sm font-medium transition-colors',
                  r.id === roundId
                    ? 'bg-primary-900 text-primary-200 border border-primary-700'
                    : 'bg-gray-800 text-gray-400 border border-gray-700 hover:text-white',
                ].join(' ')}
              >
                {r.label}
                {n > 0 && <span className="ml-1.5 text-amber-400" aria-label={`${n} to confirm`}>•</span>}
              </button>
            );
          })}
        </div>
      ) : (
        <span className="font-body text-sm text-gray-300">{rounds[0]?.label}</span>
      )}
    </div>
  );
}

/**
 * Which half to draw. The Scheme lives in the Scoring category's form and
 * the Pairings in the Pairings category's (0.39.0); the gallery shows both.
 */
export type PairingsPart = 'scheme' | 'pairings' | 'both';

export default function PairingsForm({
  pack, segments, schedule, games, rulesets, onChange, reload, ops = LIVE_MATCH_OPS, part = 'both',
}: CategoryFormProps & { ops?: MatchOps; part?: PairingsPart }) {
  const scheme = pack.scoring_scheme;
  const rounds = useMemo(() => scoringRounds(pack, segments, schedule), [pack, segments, schedule]);

  /** The game's default ruleset leads the chips; the rest keep the admin's order. */
  const fallback = useMemo(() => defaultRuleset(pack, games, rulesets), [pack, games, rulesets]);
  const presets  = useMemo(
    () => (fallback ? [fallback, ...rulesets.filter(r => r.id !== fallback.id)] : rulesets),
    [fallback, rulesets],
  );
  const gameName = games.find(g => g.id === pack.game_id)?.name ?? null;

  const [roster,  setRoster]  = useState<Participant[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  /** The venue's table names, for the generator to label tables with. */
  const [tables,  setTables]  = useState<string[]>([]);
  /** What the last roll had to do: rematches it could not avoid, floats. */
  const [rollNote, setRollNote] = useState<string | null>(null);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [busy,    setBusy]    = useState(false);
  const [error,   setError]   = useState<string | null>(null);
  /** Game-point and table boxes, keyed match:field. Committed on blur. */
  const [drafts,  setDrafts]  = useState<Record<string, string>>({});
  /** The match the bin was pressed on, awaiting a second press in the sheet. */
  const [removing, setRemoving] = useState<Match | null>(null);
  /** The two seats of the match being added. */
  const [seatA,   setSeatA]   = useState('');
  const [seatB,   setSeatB]   = useState('');

  const load = useCallback(async () => {
    const [r, m] = await Promise.all([ops.roster(pack.id), ops.matches(pack.id)]);
    setRoster(r);
    setMatches(m);
  }, [ops, pack.id]);

  useEffect(() => {
    void load().catch(e => setError(friendlyError(e, 'Could not load the matches.')));
  }, [load]);

  useEffect(() => {
    if (rounds.length === 0) { setRoundId(null); return; }
    if (!roundId || !rounds.some(r => r.id === roundId)) setRoundId(rounds[0].id);
  }, [rounds, roundId]);

  useEffect(() => {
    void ops.tables(pack.location_id).then(setTables).catch(() => setTables([]));
  }, [ops, pack.location_id]);

  const going = useMemo(
    () => roster.filter(p => !p.waitlisted && !p.dropped_at).sort((a, b) => a.handle.localeCompare(b.handle)),
    [roster],
  );
  const byUser = useMemo(() => new Map(roster.map(p => [p.user_id, p])), [roster]);
  /** Dropped out: their played matches stay on the board, they are not paired again. */
  const droppedN = roster.filter(p => p.dropped_at && !p.waitlisted).length;
  /** How a seat is written: `@handle`, or a walk-in's bare name. */
  const handle = (id: string | null) => (id ? playerLabel(byUser.get(id)) : null);

  const here     = useMemo(
    () => matches.filter(m => roundOfMatch(m) === roundId).sort(byTable),
    [matches, roundId],
  );
  const reported = matches.filter(m => m.status === 'reported');
  const reportedHere = here.filter(m => m.status === 'reported');
  const seated   = new Set(here.flatMap(m => [m.player_a, m.player_b].filter((x): x is string => !!x)));
  const free     = going.filter(p => !seated.has(p.user_id));
  /**
   * Results on the board this round — anything reported or confirmed between
   * two people. A bye is confirmed the moment it is made (the scheme says
   * what it scores), so it is not a result and does not pin the round.
   */
  const decidedHere = here.filter(m => m.status !== 'pending' && m.player_b != null);
  const priorRounds = matches.some(m => roundOfMatch(m) !== roundId);
  /** Rounds with no result on the board, schedule order. */
  const unplayed = rounds.filter(r => !matches.some(m => roundOfMatch(m) === r.id && m.status !== 'pending' && m.player_b != null));

  // ── The cut ───────────────────────────────────────────────────────────────
  //
  // One per event, on the pack: the round the knockout starts at and how
  // many go into it. Rounds before it are Swiss; from it on, each round is a
  // stage of the bracket and is paired from the one before.
  const cutIndex = pack.cut_round ? rounds.findIndex(r => r.id === pack.cut_round) : -1;
  const cutActive = cutIndex >= 0 && pack.cut_top != null;
  /** The cut names a round the schedule no longer has. */
  const cutDangling = !!pack.cut_round && pack.cut_top != null && cutIndex < 0;
  const stageOf = (id: string | null) => (id ? bracketStage(pack, rounds, id) : null);
  const stageHere = stageOf(roundId);
  /** What a round robin fills: the unplayed rounds that are not the knockout. */
  const fillable = unplayed.filter(r => stageOf(r.id) == null);
  const cutSizes = [2, 4, 8, 16, 32].filter(n => n <= going.length);
  const setCut = (value: string) => {
    if (!roundId) return;
    onChange(value === '' ? { cut_round: null, cut_top: null } : { cut_round: roundId, cut_top: Number(value) });
  };

  const want = suggestedRounds(going.length);
  const fieldHint = going.length < 2 ? null : [
    `${going.length} players`,
    want > 0 ? `packs suggest ${want} round${want === 1 ? '' : 's'}, the schedule has ${rounds.length}` : null,
    going.length % 2 === 1 ? 'one bye a round' : null,
    droppedN > 0 ? `${droppedN} dropped out` : null,
  ].filter(Boolean).join(' · ');

  const dropDraft = (key: string) => setDrafts(d => { const { [key]: _, ...rest } = d; return rest; });

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
      await load();
      await reload();
    } catch (e) {
      setError(friendlyError(e, 'Could not save that.'));
    } finally {
      setBusy(false);
    }
  }

  // ── Scheme edits ───────────────────────────────────────────────────────────
  //
  // Each change writes the whole scheme back through onChange. Labels and
  // points go on blur so a half-typed "Maj" is never saved; selects and the
  // checkbox go at once.

  const [schemeDrafts, setSchemeDrafts] = useState<Record<string, string>>({});
  const putScheme = (next: Scheme) => onChange({ scoring_scheme: next });

  const commitOutcome = (o: SchemeOutcome, field: 'label' | 'points') => {
    if (!scheme) return;
    const key = `${o.key}:${field}`;
    const raw = schemeDrafts[key];
    if (raw === undefined) return;
    const drop = () => setSchemeDrafts(d => { const { [key]: _, ...rest } = d; return rest; });
    let next: SchemeOutcome = o;
    if (field === 'label') {
      if (!raw.trim() || raw.trim() === o.label) { drop(); return; }
      next = { ...o, label: raw.trim() };
    } else {
      const n = parse(raw);
      if (n == null || n === o.points) { drop(); return; }
      next = { ...o, points: n };
    }
    putScheme({ ...scheme, outcomes: scheme.outcomes.map(x => (x.key === o.key ? next : x)) });
    drop();
  };

  const setOpposite = (o: SchemeOutcome, opposite: string) => {
    if (!scheme) return;
    putScheme({ ...scheme, outcomes: scheme.outcomes.map(x => (x.key === o.key ? { ...x, opposite } : x)) });
  };

  /** The margin box lost focus: a number sets the tier's threshold, blank takes it off. */
  const commitMargin = (o: SchemeOutcome) => {
    if (!scheme) return;
    const key = `${o.key}:margin`;
    const raw = schemeDrafts[key];
    const drop = () => setSchemeDrafts(d => { const { [key]: _, ...rest } = d; return rest; });
    if (raw === undefined) return;
    const n = raw.trim() === '' ? null : parse(raw);
    if (n === undefined || (n ?? null) === (o.min_margin ?? null)) { drop(); return; }
    const { min_margin: _m, ...bare } = o;
    const next: SchemeOutcome = n == null ? bare : { ...o, min_margin: n };
    putScheme({ ...scheme, outcomes: scheme.outcomes.map(x => (x.key === o.key ? next : x)) });
    drop();
  };

  const addOutcome = () => {
    if (!scheme) return;
    const key = keyFor('Outcome', scheme.outcomes.map(o => o.key));
    putScheme({ ...scheme, outcomes: [...scheme.outcomes, { key, label: 'New outcome', points: 0, opposite: key }] });
  };

  const removeOutcome = (o: SchemeOutcome) => {
    if (!scheme) return;
    const rest = scheme.outcomes.filter(x => x.key !== o.key);
    putScheme({
      ...scheme,
      outcomes: rest,
      bye: { ...scheme.bye, outcome: scheme.bye.outcome === o.key ? rest[0]?.key ?? null : scheme.bye.outcome },
    });
  };

  /** Another outcome names this one as its opposite; it cannot go yet. */
  const referenced = (o: SchemeOutcome) => !!scheme?.outcomes.some(x => x.key !== o.key && x.opposite === o.key);

  const commitByePoints = () => {
    if (!scheme) return;
    const raw = schemeDrafts['bye:gp'];
    if (raw === undefined) return;
    const n = parse(raw);
    setSchemeDrafts(d => { const { 'bye:gp': _, ...rest } = d; return rest; });
    if (n === undefined || n === scheme.bye.game_points) return;
    putScheme({ ...scheme, bye: { ...scheme.bye, game_points: n } });
  };

  /** The list as shown: the scheme's own or the default, less game-point ones when none are recorded. */
  const tiebreakers = schemeTiebreakers(scheme);
  const setTiebreakers = (list: Tiebreaker[]) => { if (scheme) putScheme({ ...scheme, tiebreakers: list }); };
  const moveTiebreaker = (i: number, by: -1 | 1) => {
    const next = [...tiebreakers];
    const j = i + by;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    setTiebreakers(next);
  };

  // ── Match edits ────────────────────────────────────────────────────────────

  const inputFor = (m: Match, over: Partial<MatchInput>): MatchInput => ({
    roundId: roundOfMatch(m), a: m.player_a, b: m.player_b,
    outcome: m.outcome_a, gpA: m.game_points_a, gpB: m.game_points_b,
    tableLabel: m.table_label, matchId: m.id, ...over,
  });

  /** A game-points draft for a match, or what the row holds. Undefined on a bad number. */
  const gpOf = (m: Match, side: 'a' | 'b') => {
    const raw = drafts[`${m.id}:gp${side}`];
    if (raw === undefined) return side === 'a' ? m.game_points_a : m.game_points_b;
    return parse(raw);
  };

  /** An outcome chip was pressed: confirm with it and whatever is in the boxes. */
  const decide = (m: Match, outcome: string) => {
    const gpA = gpOf(m, 'a');
    const gpB = gpOf(m, 'b');
    void run(async () => {
      await ops.set(pack.id, inputFor(m, {
        outcome, gpA: gpA === undefined ? null : gpA, gpB: gpB === undefined ? null : gpB,
      }));
      dropDraft(`${m.id}:gpa`); dropDraft(`${m.id}:gpb`);
    });
  };

  /** A box lost focus. Only a decided match is written; a pending one keeps the draft for the chip. */
  const commitBox = (m: Match, field: 'gpa' | 'gpb' | 'table') => {
    const key = `${m.id}:${field}`;
    const raw = drafts[key];
    if (raw === undefined) return;
    if (field === 'table') {
      const next = raw.trim() || null;
      if (next === (m.table_label ?? null)) { dropDraft(key); return; }
      void run(async () => { await ops.set(pack.id, inputFor(m, { tableLabel: next })); dropDraft(key); });
      return;
    }
    if (m.status !== 'confirmed') return;
    const n = parse(raw);
    if (n === undefined) { dropDraft(key); return; }
    const current = field === 'gpa' ? m.game_points_a : m.game_points_b;
    if (n === current) { dropDraft(key); return; }
    void run(async () => {
      await ops.set(pack.id, inputFor(m, field === 'gpa' ? { gpA: n } : { gpB: n }));
      dropDraft(key);
    });
  };

  const confirm = (m: Match) => run(() => ops.set(pack.id, inputFor(m, {})).then(() => undefined));
  const confirmAll = (list: Match[]) => run(async () => {
    for (const m of list) await ops.set(pack.id, inputFor(m, {}));
  });
  // Two presses, because one was too few: a match carries a reported or
  // confirmed result, and the bin sits beside fields a thumb is aiming for.
  const remove = (m: Match) => { setRemoving(null); return run(() => ops.remove(pack.id, m.id)); };

  const add = () => {
    if (!roundId || !seatA) return;
    void run(async () => {
      await ops.set(pack.id, { roundId, a: seatA, b: seatB === 'bye' || !seatB ? null : seatB });
      setSeatA(''); setSeatB('');
    });
  };

  /**
   * The field as the generator sees it: everyone going, with points and a
   * rank from confirmed matches, ranked exactly as the document's table ranks
   * them (same `standings()`, same scheme, same tiebreakers). Points come
   * from the matches rather than the score rows because the matches are
   * where the rows came from, and this form holds the matches.
   */
  const entrants = (s: Scheme, only: (roundId: string) => boolean = () => true): Entrant[] => {
    const handleOf = (id: string) => byUser.get(id)?.handle ?? id;
    const pool = matches.filter(m => only(roundOfMatch(m)));
    const scores = pool.flatMap(m => {
      if (m.status !== 'confirmed' || !m.outcome_a) return [];
      const rows = [{
        handle: handleOf(m.player_a), team_id: null, round_id: roundOfMatch(m),
        points: schemeOutcome(s, m.outcome_a)?.points ?? 0, status: 'confirmed' as const,
      }];
      if (m.player_b && m.outcome_b) {
        rows.push({
          handle: handleOf(m.player_b), team_id: null, round_id: roundOfMatch(m),
          points: schemeOutcome(s, m.outcome_b)?.points ?? 0, status: 'confirmed' as const,
        });
      }
      return rows;
    });
    const likes: MatchLike[] = pool.map(m => ({
      round_id: roundOfMatch(m), a: handleOf(m.player_a), b: m.player_b ? handleOf(m.player_b) : null,
      outcome_a: m.outcome_a, outcome_b: m.outcome_b, game_points_a: m.game_points_a, game_points_b: m.game_points_b,
      status: m.status,
    }));
    const ranked = standings(scores, likes, s);
    const rank = new Map(ranked.map((r, i) => [r.handle, i]));
    return going.map(g => ({
      id: g.user_id,
      points: ranked.find(r => r.handle === g.handle)?.total ?? 0,
      rank: rank.get(g.handle) ?? ranked.length,
    }));
  };

  /** Pair (or re-pair) the selected round. Every other round is the history; this one is being replaced. */
  const pair = () => {
    if (!scheme || !roundId) return;
    const history: PriorMatch[] = matches
      .filter(m => roundOfMatch(m) !== roundId)
      .map(m => ({ a: m.player_a, b: m.player_b }));
    const result = pairRound(entrants(scheme), history, { seed: Math.floor(Math.random() * 2 ** 32), tables });
    const notes: string[] = [];
    if (result.rematches > 0) notes.push(result.rematches === 1 ? 'One rematch could not be avoided.' : `${result.rematches} rematches could not be avoided.`);
    if (result.floats.length > 0) notes.push(result.floats.length === 1 ? `${handle(result.floats[0])} plays down a group.` : `${result.floats.length} players play down a group.`);
    void run(async () => {
      await ops.pair(pack.id, roundId, result.pairings);
      setRollNote(notes.length > 0 ? notes.join(' ') : null);
    });
  };

  /**
   * Everyone plays everyone: fill every unplayed round at once. The played
   * rounds are the history the schedule is built around; whatever pending
   * pairings the unplayed rounds hold are replaced, as Re-pair replaces
   * one round's. One write per round — each lands whole or not at all, and
   * an error part-way leaves the earlier rounds paired, which is the state
   * the organiser then sees.
   */
  const robin = () => {
    if (!scheme) return;
    const filling = new Set(fillable.map(r => r.id));
    const history: PriorMatch[] = matches
      .filter(m => !filling.has(roundOfMatch(m)))
      .map(m => ({ a: m.player_a, b: m.player_b }));
    const n = going.length;
    const result = roundRobin(going.map(g => g.user_id), history, fillable.length, { seed: Math.floor(Math.random() * 2 ** 32), tables });
    const notes: string[] = [];
    if (result.rematches > 0) notes.push(result.rematches === 1 ? 'One rematch could not be avoided.' : `${result.rematches} rematches could not be avoided.`);
    if (!result.complete) {
      const need = n % 2 === 0 ? n - 1 : n;
      notes.push(`Not everyone meets: a round robin of ${n} is ${need} rounds and the schedule had ${fillable.length} to fill. Add rounds in Schedule.`);
    } else if (result.rounds.length < fillable.length) {
      const spare = fillable.length - result.rounds.length;
      notes.push(`Everyone meets once in ${result.rounds.length} round${result.rounds.length === 1 ? '' : 's'}; the last ${spare === 1 ? 'round is' : `${spare} rounds are`} left for you.`);
    }
    void run(async () => {
      for (let i = 0; i < result.rounds.length; i += 1) await ops.pair(pack.id, fillable[i].id, result.rounds[i]);
      setRollNote(notes.length > 0 ? notes.join(' ') : null);
    });
  };

  /**
   * The knockout round to write, when the selected round is in the bracket.
   * Seeds are the standings as they stood going INTO the cut — Swiss rounds
   * only, ranked exactly as the table ranks them — and the field is the top
   * cut_top of them (bracketRound caps it to a power of two). Every bracket
   * round before this one is read for its winners; a draw goes to the
   * higher seed.
   */
  const bracketPlan = (s: Scheme): BracketOutcome | null => {
    if (!stageHere || !cutActive) return null;
    const swiss = new Set(rounds.slice(0, cutIndex).map(r => r.id));
    const ranked = entrants(s, id => swiss.has(id)).sort((x, y) => x.rank - y.rank).map(e => e.id);
    const seeds = ranked.slice(0, pack.cut_top ?? 0);
    const played = rounds.slice(cutIndex, cutIndex + stageHere.index).map(r =>
      matches.filter(m => roundOfMatch(m) === r.id && m.player_b != null).map(m => {
        const pa = m.outcome_a ? schemeOutcome(s, m.outcome_a)?.points ?? 0 : 0;
        const pb = m.outcome_b ? schemeOutcome(s, m.outcome_b)?.points ?? 0 : 0;
        return {
          a: m.player_a, b: m.player_b as string,
          decided: m.status === 'confirmed' && !!m.outcome_a,
          winner: pa > pb ? m.player_a : pb > pa ? m.player_b : null,
        };
      }));
    return bracketRound(seeds, played, { tables });
  };

  /** Write (or rewrite) the selected bracket round. Deterministic: Re-pair re-reads the standings and the round before. */
  const pairBracket = (plan: BracketOutcome) => {
    if (!roundId || !plan.ok) return;
    void run(async () => {
      await ops.pair(pack.id, roundId, plan.pairings);
      setRollNote(plan.onSeeding.length > 0
        ? `${plan.onSeeding.map(id => `${handle(id)}`).join(', ')} through on seeding after a draw.`
        : null);
    });
  };

  if (!scheme) return null;
  const vp = scheme.game_points === 'vp';
  const plan = stageHere && decidedHere.length === 0 ? bracketPlan(scheme) : null;
  const before = stageHere && stageHere.index > 0 ? rounds[cutIndex + stageHere.index - 1]?.label ?? 'the round before' : null;
  /** What the cut Select says beside itself. */
  const cutHint = (() => {
    if (cutDangling) return 'The cut named a round the schedule no longer has.';
    if (!cutActive || pack.cut_top == null) return 'Everyone plays every round. A cut makes a knockout from a round on.';
    const top = pack.cut_top;
    const need = Math.log2(top);
    const have = rounds.length - cutIndex;
    const stages = Array.from({ length: need }, (_, i) => bracketLabel(top / 2 ** i)).join(', ');
    const from = rounds[cutIndex]?.label ?? 'the cut';
    const short = have < need ? ` The schedule has ${have} from there; add ${need - have} in Schedule.` : '';
    if (roundId === pack.cut_round) return `Top ${top} from here: ${stages}.${short}`;
    if (stageHere) return `${bracketLabel(stageHere.size)} of the top ${top} that starts at ${from}.${short}`;
    return `Swiss until ${from}, then the top ${top}: ${stages}.${short}`;
  })();

  return (
    <>
      {part !== 'pairings' && (
      <PanelSection title="Scheme">
        <p className="font-body text-xs text-gray-400">
          What a result is worth. Start from a ruleset, then change any label or number.
          {fallback && gameName && <> {gameName} uses <span className="text-gray-300">{fallback.name}</span> by default.</>}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {presets.map(p => (
            <button
              key={p.id}
              type="button"
              title={p.summary}
              onClick={() => putScheme({ ...p.scheme, game_points: scheme.game_points })}
              className={`px-3 py-1.5 rounded-lg font-body text-xs font-medium bg-gray-800 border hover:text-white transition-colors ${
                p.id === fallback?.id ? 'text-gray-200 border-primary-500/60' : 'text-gray-400 border-gray-700'
              }`}
            >
              {p.name}
              {p.id === fallback?.id && <span className="ml-1.5 text-[10px] uppercase tracking-wide text-primary-400">Default</span>}
            </button>
          ))}
        </div>

        <ul className="flex flex-col gap-1.5">
          {scheme.outcomes.map(o => (
            <li key={o.key} className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <Input
                    id={`outcome-${o.key}-label`}
                    aria-label="Outcome"
                    size="sm"
                    value={schemeDrafts[`${o.key}:label`] ?? o.label}
                    onChange={e => setSchemeDrafts(d => ({ ...d, [`${o.key}:label`]: e.target.value }))}
                    onBlur={() => commitOutcome(o, 'label')}
                    onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                  />
                </div>
                <div className="w-16 shrink-0">
                  <Input
                    id={`outcome-${o.key}-points`}
                    aria-label={`Points for ${o.label}`}
                    size="sm"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={schemeDrafts[`${o.key}:points`] ?? show(o.points)}
                    onChange={e => setSchemeDrafts(d => ({ ...d, [`${o.key}:points`]: e.target.value }))}
                    onBlur={() => commitOutcome(o, 'points')}
                    onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                  />
                </div>
                <span title={referenced(o) ? 'Another outcome names this as what the other player gets.' : undefined}>
                  <Button
                    size="sm"
                    variant="ghost"
                    color="danger"
                    aria-label={`Remove ${o.label}`}
                    disabled={scheme.outcomes.length <= 2 || referenced(o)}
                    onClick={() => removeOutcome(o)}
                  >
                    <TrashBinMinimalistic className="w-4 h-4" />
                  </Button>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-body text-xs text-gray-500 shrink-0">Other player gets</span>
                <div className="flex-1 min-w-0">
                  <Select
                    size="sm"
                    aria-label={`What the other player gets when ${o.label}`}
                    value={o.opposite}
                    onChange={e => setOpposite(o, e.target.value)}
                    options={scheme.outcomes.map(x => ({ value: x.key, label: x.label }))}
                  />
                </div>
              </div>
              {/* A tiered win's threshold. Only a WIN can have one, and only
                  when there are game points to measure a margin by. */}
              {vp && winningKeys(scheme).includes(o.key) && (
                <div className="flex items-center gap-2">
                  <span className="font-body text-xs text-gray-500 shrink-0">Won by at least</span>
                  <div className="w-16 shrink-0">
                    <Input
                      id={`outcome-${o.key}-margin`}
                      aria-label={`Margin for ${o.label}`}
                      size="sm"
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min={0}
                      placeholder="any"
                      value={schemeDrafts[`${o.key}:margin`] ?? show(o.min_margin)}
                      onChange={e => setSchemeDrafts(d => ({ ...d, [`${o.key}:margin`]: e.target.value }))}
                      onBlur={() => commitMargin(o)}
                      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                    />
                  </div>
                  <span className="font-body text-xs text-gray-500">game points{o.min_margin == null ? ' — leave blank for any win' : ''}</span>
                </div>
              )}
            </li>
          ))}
        </ul>
        <div>
          <Button size="sm" variant="ghost" onClick={addOutcome}>Add an outcome</Button>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-body text-xs text-gray-500 shrink-0">A bye is a</span>
          <div className="flex-1 min-w-0">
            <Select
              size="sm"
              aria-label="What a bye scores"
              value={scheme.bye.outcome ?? ''}
              onChange={e => putScheme({ ...scheme, bye: { ...scheme.bye, outcome: e.target.value || null } })}
              options={scheme.outcomes.map(x => ({ value: x.key, label: x.label }))}
            />
          </div>
          {vp && (
            <div className="w-16 shrink-0">
              <Input
                id="bye-game-points"
                aria-label="Game points for a bye"
                size="sm"
                type="number"
                inputMode="decimal"
                step="any"
                placeholder="VP"
                value={schemeDrafts['bye:gp'] ?? show(scheme.bye.game_points)}
                onChange={e => setSchemeDrafts(d => ({ ...d, 'bye:gp': e.target.value }))}
                onBlur={commitByePoints}
                onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
              />
            </div>
          )}
        </div>

        <Checkbox
          label="Record game points with each result"
          helperText="Victory points, goals, kills — the game's own score. The game-point tiebreakers need it."
          checked={vp}
          onChange={e => putScheme({ ...scheme, game_points: e.target.checked ? 'vp' : 'none' })}
        />

        {/* Equal points, then what? The order here is the order standings()
            sorts in and the columns the document shows, so moving one moves
            the table. */}
        <div className="flex flex-col gap-1.5">
          <span className="block font-body text-sm font-medium text-white">Ties are broken by</span>
          {tiebreakers.length > 0 && (
            <ol className="flex flex-col gap-1">
              {tiebreakers.map((k, i) => {
                const def = TIEBREAKERS.find(x => x.key === k)!;
                return (
                  <li key={k} title={def.hint} className="bg-gray-800 border border-gray-700 rounded-lg pl-3 pr-1 py-0.5 flex items-center gap-1">
                    <span className="font-body text-xs text-gray-500 w-4 shrink-0">{i + 1}.</span>
                    <span className="flex-1 min-w-0 font-body text-sm text-gray-200 truncate">{def.label}</span>
                    <Button size="sm" variant="ghost" aria-label={`Move ${def.label} up`} disabled={i === 0} onClick={() => moveTiebreaker(i, -1)}>
                      <AltArrowUp className="w-4 h-4" />
                    </Button>
                    <Button size="sm" variant="ghost" aria-label={`Move ${def.label} down`} disabled={i === tiebreakers.length - 1} onClick={() => moveTiebreaker(i, 1)}>
                      <AltArrowDown className="w-4 h-4" />
                    </Button>
                    <Button size="sm" variant="ghost" color="danger" aria-label={`Remove ${def.label}`} onClick={() => setTiebreakers(tiebreakers.filter(x => x !== k))}>
                      <TrashBinMinimalistic className="w-4 h-4" />
                    </Button>
                  </li>
                );
              })}
            </ol>
          )}
          {TIEBREAKERS.some(x => !tiebreakers.includes(x.key) && (vp || !x.needsVp)) && (
            <Select
              size="sm"
              aria-label="Add a tiebreaker"
              value=""
              onChange={e => { if (e.target.value) setTiebreakers([...tiebreakers, e.target.value as Tiebreaker]); }}
              options={[
                { value: '', label: 'Add a tiebreaker…' },
                ...TIEBREAKERS.filter(x => !tiebreakers.includes(x.key) && (vp || !x.needsVp)).map(x => ({ value: x.key, label: x.label })),
              ]}
            />
          )}
          <p className="font-body text-xs text-gray-400">
            {tiebreakers.length === 0 ? 'Equal points stay level.' : TIEBREAKERS.find(x => x.key === tiebreakers[0])?.hint}
          </p>
        </div>
      </PanelSection>
      )}

      {part !== 'scheme' && (<>
      <PanelSection title="Pairings" action={busy ? 'Saving…' : ''}>
        {error && <Callout flavour="bad" onDismiss={() => setError(null)}>{error}</Callout>}

        {rounds.length === 0 ? (
          <Callout flavour="warning">
            Matches belong to a round, and the schedule has none yet. Add rounds in Schedule first.
          </Callout>
        ) : (
          <>
            <RoundStrip
              rounds={rounds}
              roundId={roundId}
              disabled={busy}
              pending={id => reported.filter(m => roundOfMatch(m) === id).length}
              onPick={setRoundId}
            />

            {/* The generator. Round one is random; after that it pairs by
                standing, nobody twice, the lowest-ranked bye. It replaces
                the round, so it is offered only while nothing has been
                played here. */}
            {going.length > 1 && (
              <div className="flex flex-col gap-1.5">
                {decidedHere.length > 0 ? (
                  <p className="font-body text-xs text-gray-500">Results are on the board, so this round keeps its pairings.</p>
                ) : stageHere ? (
                  // A knockout round: seated from the standings at the cut,
                  // then from the winners of the round before. Nothing to
                  // roll, so Re-pair simply reads them again.
                  plan?.ok ? (
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant={here.length === 0 ? 'filled' : 'outline'} disabled={busy} onClick={() => pairBracket(plan)}>
                        {here.length === 0 ? 'Pair the bracket' : 'Re-pair'}
                      </Button>
                      <span className="font-body text-xs text-gray-500">
                        {stageHere.index === 0
                          ? `${bracketLabel(plan.pairings.length * 2)}: the top ${plan.pairings.length * 2} by standing, 1 plays ${plan.pairings.length * 2}.`
                          : `${bracketLabel(plan.pairings.length * 2)}: the winners of ${before}. A draw goes to the higher seed.`}
                      </span>
                    </div>
                  ) : (
                    <p className="font-body text-xs text-gray-500">
                      {!plan || plan.reason === 'decided'
                        ? (plan?.champion ? `The bracket is decided — ${handle(plan.champion)} won it. Nobody is left to pair here.` : 'Nobody is in the bracket yet.')
                        : plan.reason === 'unplayed' ? `Confirm every match in ${before} first.`
                        : `${before} does not follow the bracket, so pair this round by hand.`}
                    </p>
                  )
                ) : (
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant={here.length === 0 ? 'filled' : 'outline'} disabled={busy} onClick={pair}>
                      {here.length === 0 ? 'Pair this round' : 'Re-pair'}
                    </Button>
                    <span className="font-body text-xs text-gray-500">
                      {here.length > 0 ? 'A fresh roll. Nothing here has been played.'
                        : priorRounds ? 'Swiss: by standing, nobody twice.' : 'Round one is random.'}
                    </span>
                  </div>
                )}
                {/* Everyone plays everyone, every unplayed round filled at
                    once. Two rounds to fill and three players is the
                    smallest field it means anything for. */}
                {fillable.length > 1 && going.length > 2 && !stageHere && (
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" disabled={busy} onClick={robin}>Round robin</Button>
                    <span className="font-body text-xs text-gray-500">
                      Everyone plays everyone: fills all {fillable.length} unplayed rounds at once, replacing any pairings in them.
                    </span>
                  </div>
                )}
                {/* The cut. Set on the round it starts at; any round after
                    it is a stage of the knockout. */}
                {(cutSizes.length > 0 || cutActive || cutDangling) && (
                  <div className="flex items-center gap-2">
                    <div className="w-44 shrink-0">
                      <Select
                        size="sm"
                        aria-label="Cut"
                        disabled={busy}
                        value={cutActive && roundId === pack.cut_round ? String(pack.cut_top) : ''}
                        onChange={e => setCut(e.target.value)}
                        options={[
                          { value: '', label: cutActive && roundId !== pack.cut_round ? 'No cut here' : 'No cut' },
                          ...cutSizes.map(n => ({ value: String(n), label: `Top ${n} from here` })),
                        ]}
                      />
                    </div>
                    <span className="font-body text-xs text-gray-500">{cutHint}</span>
                    {cutDangling && (
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => setCut('')}>Clear</Button>
                    )}
                  </div>
                )}
                {fieldHint && <p className="font-body text-xs text-gray-500">{fieldHint}</p>}
                {rollNote && (
                  <Callout flavour="warning" leadingIcon={false} onDismiss={() => setRollNote(null)}>{rollNote}</Callout>
                )}
              </div>
            )}

            {reportedHere.length > 0 && (
              <Callout flavour="warning" leadingIcon={false}>
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {reportedHere.length === 1
                      ? '1 result reported by a player is waiting for you.'
                      : `${reportedHere.length} results reported by players are waiting for you.`}
                  </span>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => void confirmAll(reportedHere)}>
                    Confirm all
                  </Button>
                </span>
              </Callout>
            )}

            {here.length > 0 && (
              <ul className="flex flex-col gap-1.5">
                {here.map(m => {
                  const a = byUser.get(m.player_a);
                  const b = m.player_b ? byUser.get(m.player_b) : null;
                  const isReported = m.status === 'reported';
                  const tone = isReported ? 'text-amber-400' : m.status === 'confirmed' ? 'text-emerald-400' : 'text-gray-600';
                  // What the game points in the boxes (or on the row) say the
                  // result is, when both are there and it is not already that.
                  const ga = gpOf(m, 'a');
                  const gb = gpOf(m, 'b');
                  const implied = vp && b && ga != null && gb != null ? impliedOutcome(scheme.outcomes, ga, gb) : null;
                  // A player put it on the board themselves: only possible when the
                  // pack allows it. Off, a match is the organiser's whichever seat they hold.
                  const arranged = pack.matches_arranged && m.created_by != null && (m.created_by === m.player_a || m.created_by === m.player_b);
                  const status = isReported ? `Reported by ${handle(m.reported_by)}`
                    : m.status === 'confirmed' ? 'Confirmed'
                    : arranged ? `Arranged by ${handle(m.created_by)} — not played yet`
                    : 'Not played yet';
                  return (
                    <li key={m.id} className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 flex flex-col gap-2">
                      <div className="flex items-center gap-2">
                        <div className="w-16 shrink-0">
                          <Input
                            id={`match-${m.id}-table`}
                            aria-label="Table"
                            size="sm"
                            placeholder="Table"
                            disabled={busy}
                            value={drafts[`${m.id}:table`] ?? (m.table_label ?? '')}
                            onChange={e => setDrafts(d => ({ ...d, [`${m.id}:table`]: e.target.value }))}
                            onBlur={() => commitBox(m, 'table')}
                            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                          />
                        </div>
                        <span className="flex-1 min-w-0 flex items-center gap-1.5 font-body text-sm text-gray-200">
                          <Avatar src={avatarUrl(a?.avatar_path ?? null) ?? undefined} alt={a?.handle ?? ''} initials={(a?.handle ?? '?').slice(0, 2).toUpperCase()} size="sm" />
                          <span className="truncate">{playerLabel(a)}</span>
                          {a?.dropped_at && <span className="text-xs text-gray-500 shrink-0">dropped</span>}
                          <span className="text-gray-500 shrink-0">vs</span>
                          {b ? (
                            <>
                              <Avatar src={avatarUrl(b.avatar_path) ?? undefined} alt={b.handle} initials={b.handle.slice(0, 2).toUpperCase()} size="sm" />
                              <span className="truncate">{playerLabel(b)}</span>
                              {b.dropped_at && <span className="text-xs text-gray-500 shrink-0">dropped</span>}
                            </>
                          ) : (
                            <span className="text-gray-400 italic">Bye</span>
                          )}
                        </span>
                        <Button
                          size="sm"
                          variant="ghost"
                          color="danger"
                          aria-label="Remove this match"
                          disabled={busy}
                          onClick={() => setRemoving(m)}
                        >
                          <TrashBinMinimalistic className="w-4 h-4" />
                        </Button>
                      </div>

                      {/* The result, from A's side. A bye's is the scheme's and
                          is shown, not chosen. */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {b ? scheme.outcomes.map(o => {
                          const on = m.outcome_a === o.key;
                          return (
                            <button
                              key={o.key}
                              type="button"
                              disabled={busy}
                              aria-pressed={on}
                              title={`${playerLabel(a)}: ${o.label}; ${playerLabel(b)}: ${outcomeLabel(scheme, o.opposite)}`}
                              onClick={() => decide(m, o.key)}
                              className={[
                                'px-2.5 py-1 rounded-md font-body text-xs font-medium border transition-colors',
                                on && m.status === 'confirmed' ? 'bg-primary-900 text-primary-200 border-primary-700'
                                : on ? 'bg-amber-950 text-amber-300 border-amber-700'
                                : 'bg-gray-900 text-gray-400 border-gray-700 hover:text-white',
                              ].join(' ')}
                            >
                              {o.label}
                            </button>
                          );
                        }) : (
                          <span className="font-body text-xs text-gray-400">
                            Scores a {outcomeLabel(scheme, m.outcome_a ?? scheme.bye.outcome).toLowerCase()}
                          </span>
                        )}
                        {implied && implied !== m.outcome_a && (
                          <Button size="sm" variant="ghost" disabled={busy} onClick={() => decide(m, implied)}>
                            From the scores: {outcomeLabel(scheme, implied)}
                          </Button>
                        )}
                        {vp && (
                          <span className="ml-auto flex items-center gap-1">
                            <div className="w-14">
                              <Input
                                id={`match-${m.id}-gpa`}
                                aria-label={`Game points for ${playerLabel(a)}`}
                                size="sm"
                                type="number"
                                inputMode="decimal"
                                step="any"
                                placeholder="–"
                                disabled={busy}
                                value={drafts[`${m.id}:gpa`] ?? show(m.game_points_a)}
                                onChange={e => setDrafts(d => ({ ...d, [`${m.id}:gpa`]: e.target.value }))}
                                onBlur={() => commitBox(m, 'gpa')}
                                onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                              />
                            </div>
                            {b && (
                              <>
                                <span className="font-body text-xs text-gray-500">–</span>
                                <div className="w-14">
                                  <Input
                                    id={`match-${m.id}-gpb`}
                                    aria-label={`Game points for ${playerLabel(b)}`}
                                    size="sm"
                                    type="number"
                                    inputMode="decimal"
                                    step="any"
                                    placeholder="–"
                                    disabled={busy}
                                    value={drafts[`${m.id}:gpb`] ?? show(m.game_points_b)}
                                    onChange={e => setDrafts(d => ({ ...d, [`${m.id}:gpb`]: e.target.value }))}
                                    onBlur={() => commitBox(m, 'gpb')}
                                    onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                                  />
                                </div>
                              </>
                            )}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-body text-xs ${tone}`}>{status}</span>
                        {isReported && (
                          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void confirm(m)}>
                            Confirm
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Adding a match: two seats from whoever is not yet at a table
                this round. The second may be a bye. */}
            {going.length === 0 ? (
              <p className="font-body text-sm text-gray-500">Nobody is going yet. Matches are between people on the roster.</p>
            ) : free.length === 0 ? (
              <p className="font-body text-xs text-gray-500">Everyone is paired this round.</p>
            ) : (
              <div className="flex flex-col gap-1.5">
                <span className="block font-body text-sm font-medium text-white">Add a match</span>
                <div className="flex items-center gap-1.5">
                  <div className="flex-1 min-w-0">
                    <Select
                      size="sm"
                      aria-label="First player"
                      value={seatA}
                      disabled={busy}
                      onChange={e => { setSeatA(e.target.value); if (e.target.value === seatB) setSeatB(''); }}
                      options={[{ value: '', label: 'Player…' }, ...free.map(p => ({ value: p.user_id, label: playerLabel(p) }))]}
                    />
                  </div>
                  <span className="font-body text-xs text-gray-500">vs</span>
                  <div className="flex-1 min-w-0">
                    <Select
                      size="sm"
                      aria-label="Second player"
                      value={seatB}
                      disabled={busy}
                      onChange={e => setSeatB(e.target.value)}
                      options={[
                        { value: '', label: 'Player…' },
                        ...free.filter(p => p.user_id !== seatA).map(p => ({ value: p.user_id, label: playerLabel(p) })),
                        { value: 'bye', label: 'Bye' },
                      ]}
                    />
                  </div>
                  <Button size="sm" disabled={busy || !seatA || !seatB} onClick={add}>Add</Button>
                </div>
                <p className="font-body text-xs text-gray-500">
                  {free.length === 1
                    ? `${playerLabel(free[0])} is not at a table yet.`
                    : `${free.length} of ${going.length} players are not at a table yet.`}
                </p>
              </div>
            )}

            <p className="font-body text-xs text-gray-500">
              Click a result to confirm it and write both players' points. Amber is a player's own report. Byes score as the scheme says.
            </p>
          </>
        )}
      </PanelSection>

      {/* ── Remove a match ──────────────────────────────────────────────
          Named, so the organiser knows which one: on a phone the bins
          are a column of identical icons. */}
      <Sheet open={removing != null} onClose={() => setRemoving(null)} className="max-w-md"
        footer={removing && (
          <div className="flex items-center gap-2">
            <Button variant="ghost" className="flex-1" disabled={busy} onClick={() => setRemoving(null)}>Keep it</Button>
            <Button color="danger" className="flex-1" disabled={busy} onClick={() => void remove(removing)}>Remove the match</Button>
          </div>
        )}
      >
        {removing && (
          <div className="flex flex-col gap-3 p-5">
            <h2 className="font-heading text-2xl leading-8 text-white">Remove this match?</h2>
            <p className="font-body text-sm text-gray-300">
              {rounds.find(r => r.id === roundOfMatch(removing))?.label ?? 'This round'}
              {removing.table_label ? ` · ${removing.table_label}` : ''}
              {' · '}<strong>{handle(removing.player_a)}</strong>
              {' vs '}{removing.player_b ? <strong>{handle(removing.player_b)}</strong> : <em>Bye</em>}
            </p>
            <p className="font-body text-sm text-gray-400">
              {removing.status === 'confirmed'
                ? 'Its confirmed result comes off the standings with it.'
                : removing.status === 'reported'
                  ? 'The result a player reported goes with it.'
                  : 'Both players go back to being unseated this round.'}
            </p>
          </div>
        )}
      </Sheet>
      </>)}
    </>
  );
}
