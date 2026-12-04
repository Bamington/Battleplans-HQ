/**
 * PairingsForm.tsx — the Matches half of the Scoring panel.
 *
 * Shown by ScoringForm when the pack has a SCHEME (pack.scoring_scheme), which
 * is what "this event scores matches" means. Two sections:
 *
 *   Scheme    what a result is worth. An ordered list of outcomes — Win 3,
 *             Draw 1, Loss 0; or Major win 4 … Major loss 0 — each saying
 *             what the OTHER player gets, plus what a bye scores and whether
 *             game points (VP) are recorded. Presets fill it in; every number
 *             and label stays editable. Writes go to the pack row through
 *             `onChange`, and the database re-derives every match's score
 *             when the scheme changes (20261205040000).
 *
 *   Pairings  one round at a time, as the Scoring form does: who plays whom
 *             at which table, the result from player A's side, the game
 *             points. BY HAND in this phase — pick two people, Add. Clicking
 *             an outcome confirms the match and writes its scores; a player's
 *             report sits in amber with Confirm until the organiser does.
 *
 * Writes go through `battlepack_set_match` / `battlepack_delete_match`, then
 * `reload` so the document's standings catch up.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Avatar, Button, Callout, Checkbox, Input, PanelSection, Select, TrashBinMinimalistic, avatarUrl,
} from '@battleplans/ui';
import type { CategoryFormProps } from '../../registry/categories';
import {
  SCHEME_PRESETS, deleteMatch, listMatches, listParticipants, outcomeLabel, scoringRounds, setMatch,
} from '../../lib/packs';
import type { Match, MatchInput, Participant, Scheme, SchemeOutcome, ScoringRound } from '../../lib/packs';

/** The reads and writes, injectable so the gallery can drive it from memory. */
export interface MatchOps {
  roster:  (packId: string) => Promise<Participant[]>;
  matches: (packId: string) => Promise<Match[]>;
  set:     (packId: string, input: MatchInput) => Promise<string>;
  remove:  (packId: string, matchId: string) => Promise<void>;
}

export const LIVE_MATCH_OPS: MatchOps = {
  roster: listParticipants, matches: listMatches, set: setMatch, remove: deleteMatch,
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

export default function PairingsForm({
  pack, segments, schedule, onChange, reload, ops = LIVE_MATCH_OPS,
}: CategoryFormProps & { ops?: MatchOps }) {
  const scheme = pack.scoring_scheme;
  const rounds = useMemo(() => scoringRounds(pack, segments, schedule), [pack, segments, schedule]);

  const [roster,  setRoster]  = useState<Participant[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [busy,    setBusy]    = useState(false);
  const [error,   setError]   = useState<string | null>(null);
  /** Game-point and table boxes, keyed match:field. Committed on blur. */
  const [drafts,  setDrafts]  = useState<Record<string, string>>({});
  /** The two seats of the match being added. */
  const [seatA,   setSeatA]   = useState('');
  const [seatB,   setSeatB]   = useState('');

  const load = useCallback(async () => {
    const [r, m] = await Promise.all([ops.roster(pack.id), ops.matches(pack.id)]);
    setRoster(r);
    setMatches(m);
  }, [ops, pack.id]);

  useEffect(() => {
    void load().catch(e => setError(e instanceof Error ? e.message : 'Could not load the matches.'));
  }, [load]);

  useEffect(() => {
    if (rounds.length === 0) { setRoundId(null); return; }
    if (!roundId || !rounds.some(r => r.id === roundId)) setRoundId(rounds[0].id);
  }, [rounds, roundId]);

  const going = useMemo(
    () => roster.filter(p => !p.waitlisted).sort((a, b) => a.handle.localeCompare(b.handle)),
    [roster],
  );
  const byUser = useMemo(() => new Map(roster.map(p => [p.user_id, p])), [roster]);
  const handle = (id: string | null) => (id ? byUser.get(id)?.handle ?? '?' : null);

  const here     = useMemo(() => matches.filter(m => roundOfMatch(m) === roundId), [matches, roundId]);
  const reported = matches.filter(m => m.status === 'reported');
  const reportedHere = here.filter(m => m.status === 'reported');
  const seated   = new Set(here.flatMap(m => [m.player_a, m.player_b].filter((x): x is string => !!x)));
  const free     = going.filter(p => !seated.has(p.user_id));

  const dropDraft = (key: string) => setDrafts(d => { const { [key]: _, ...rest } = d; return rest; });

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
      await load();
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that.');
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
  const remove = (m: Match) => run(() => ops.remove(pack.id, m.id));

  const add = () => {
    if (!roundId || !seatA) return;
    void run(async () => {
      await ops.set(pack.id, { roundId, a: seatA, b: seatB === 'bye' || !seatB ? null : seatB });
      setSeatA(''); setSeatB('');
    });
  };

  if (!scheme) return null;
  const vp = scheme.game_points === 'vp';

  return (
    <>
      <PanelSection title="Scheme">
        <p className="font-body text-xs text-gray-400">
          What a result is worth. Start from a preset, then change any label or number.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {SCHEME_PRESETS.map(p => (
            <button
              key={p.id}
              type="button"
              title={p.hint}
              onClick={() => putScheme({ ...p.scheme, game_points: scheme.game_points })}
              className="px-3 py-1.5 rounded-lg font-body text-xs font-medium bg-gray-800 text-gray-400 border border-gray-700 hover:text-white transition-colors"
            >
              {p.label}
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
                <Button
                  size="sm"
                  variant="ghost"
                  color="danger"
                  aria-label={`Remove ${o.label}`}
                  disabled={scheme.outcomes.length <= 2 || referenced(o)}
                  title={referenced(o) ? 'Another outcome names this as what the other player gets.' : undefined}
                  onClick={() => removeOutcome(o)}
                >
                  <TrashBinMinimalistic className="w-4 h-4" />
                </Button>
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
          helperText="Victory points, goals, kills — the game's own score. Breaks ties after strength of schedule."
          checked={vp}
          onChange={e => putScheme({ ...scheme, game_points: e.target.checked ? 'vp' : 'none' })}
        />
      </PanelSection>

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
                  const tone = m.disputed ? 'text-red-400' : isReported ? 'text-amber-400' : m.status === 'confirmed' ? 'text-emerald-400' : 'text-gray-600';
                  const status = m.disputed ? `Disputed — @${handle(m.reported_by)} reported last`
                    : isReported ? `Reported by @${handle(m.reported_by)}`
                    : m.status === 'confirmed' ? 'Confirmed' : 'Not played yet';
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
                          <span className="truncate">@{a?.handle ?? '?'}</span>
                          <span className="text-gray-500 shrink-0">vs</span>
                          {b ? (
                            <>
                              <Avatar src={avatarUrl(b.avatar_path) ?? undefined} alt={b.handle} initials={b.handle.slice(0, 2).toUpperCase()} size="sm" />
                              <span className="truncate">@{b.handle}</span>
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
                          onClick={() => void remove(m)}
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
                              title={`@${a?.handle}: ${o.label}; @${b.handle}: ${outcomeLabel(scheme, o.opposite)}`}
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
                        {vp && (
                          <span className="ml-auto flex items-center gap-1">
                            <div className="w-14">
                              <Input
                                id={`match-${m.id}-gpa`}
                                aria-label={`Game points for @${a?.handle}`}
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
                                    aria-label={`Game points for @${b.handle}`}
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
                      options={[{ value: '', label: 'Player…' }, ...free.map(p => ({ value: p.user_id, label: `@${p.handle}` }))]}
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
                        ...free.filter(p => p.user_id !== seatA).map(p => ({ value: p.user_id, label: `@${p.handle}` })),
                        { value: 'bye', label: 'Bye' },
                      ]}
                    />
                  </div>
                  <Button size="sm" disabled={busy || !seatA || !seatB} onClick={add}>Add</Button>
                </div>
                <p className="font-body text-xs text-gray-500">
                  {free.length === 1
                    ? `@${free[0].handle} is not at a table yet.`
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
    </>
  );
}
