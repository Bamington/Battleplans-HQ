/**
 * ScoringForm.tsx — the right panel for the Scoring category.
 *
 * POINTS PER PLAYER PER ROUND, and that is the whole unit — see
 * 20261205030000 for why it is the smallest one and how pairings will later
 * write into it rather than replace it.
 *
 * The panel is narrow and an event may have six rounds, so this is NOT a
 * grid: pick a round from the strip, then every player who is going gets one
 * number for it. The document in the centre is the grid — the full standings
 * table, every round across — so the organiser reads there and types here,
 * the way the Schedule form shows one day while the document shows them all.
 *
 * Two kinds of number sit in the same box:
 *
 *   confirmed  the organiser's, and what every total is made of.
 *   reported   the player's own, from the event page, counting for nothing.
 *              Shown in amber with a Confirm button; typing over it, or
 *              confirming it, makes it the organiser's.
 *
 * Writes go through `battlepack_set_score`, which confirms as it saves, and
 * then `reload` so the document's table catches up. Blank deletes.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Avatar, Button, Callout, Checkbox, Input, PanelSection, avatarUrl,
} from '@battleplans/ui';
import type { CategoryFormProps } from '../../registry/categories';
import { CATEGORY_BY_KEY } from '../../registry/categories';
import { listParticipants, listScores, scoringRounds, setScore } from '../../lib/packs';
import type { Participant, Score } from '../../lib/packs';

/** The reads and the one write, injectable so the gallery can drive it from memory. */
export interface ScoreOps {
  roster: (packId: string) => Promise<Participant[]>;
  scores: (packId: string) => Promise<Score[]>;
  set:    (packId: string, userId: string, roundId: string, points: number | null) => Promise<void>;
}

export const LIVE_SCORE_OPS: ScoreOps = { roster: listParticipants, scores: listScores, set: setScore };

/** Which round a score row is for, whichever table it points at. */
const roundOf = (s: Score) => s.segment_id ?? s.item_id ?? '';

/** Points as typed into a box: blank for nothing. */
const show = (n: number | null | undefined) => (n == null ? '' : String(n));

export default function ScoringForm({
  pack, segments, schedule, onChange, reload, ops = LIVE_SCORE_OPS,
}: CategoryFormProps & { ops?: ScoreOps }) {
  const definition = CATEGORY_BY_KEY['scoring'];
  const rounds = useMemo(() => scoringRounds(pack, segments, schedule), [pack, segments, schedule]);

  const [roster,  setRoster]  = useState<Participant[]>([]);
  const [scores,  setScores]  = useState<Score[]>([]);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [busy,    setBusy]    = useState(false);
  const [error,   setError]   = useState<string | null>(null);
  /** What is in each box right now, keyed user:round. Committed on blur. */
  const [drafts,  setDrafts]  = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const [r, s] = await Promise.all([ops.roster(pack.id), ops.scores(pack.id)]);
    setRoster(r);
    setScores(s);
  }, [ops, pack.id]);

  useEffect(() => {
    void load().catch(e => setError(e instanceof Error ? e.message : 'Could not load the scores.'));
  }, [load]);

  // Keep a round selected while there is one to select; follow deletions.
  useEffect(() => {
    if (rounds.length === 0) { setRoundId(null); return; }
    if (!roundId || !rounds.some(r => r.id === roundId)) setRoundId(rounds[0].id);
  }, [rounds, roundId]);

  const going = useMemo(
    () => roster.filter(p => !p.waitlisted).sort((a, b) => a.handle.localeCompare(b.handle)),
    [roster],
  );

  const scoreFor = (userId: string, round: string) =>
    scores.find(s => s.user_id === userId && roundOf(s) === round) ?? null;

  const reported     = scores.filter(s => s.status === 'reported');
  const reportedHere = roundId ? reported.filter(s => roundOf(s) === roundId) : [];

  const dropDraft = (key: string) => setDrafts(d => { const { [key]: _, ...rest } = d; return rest; });

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
      await load();
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the score.');
    } finally {
      setBusy(false);
    }
  }

  /** Commit one box: blank deletes, a number confirms. Nothing if unchanged. */
  const commit = (userId: string) => {
    if (!roundId) return;
    const key = `${userId}:${roundId}`;
    const raw = drafts[key];
    if (raw === undefined) return;
    const current = scoreFor(userId, roundId);
    const next = raw.trim() === '' ? null : Number(raw);
    if (next != null && !Number.isFinite(next)) { dropDraft(key); return; }
    // The same number, already confirmed: nothing to write. A reported score
    // retyped as itself IS a write — that is how it becomes confirmed.
    if (current && current.status === 'confirmed' && current.points === next) { dropDraft(key); return; }
    if (!current && next == null) { dropDraft(key); return; }
    void run(async () => {
      await ops.set(pack.id, userId, roundId, next);
      dropDraft(key);
    });
  };

  const confirm = (s: Score) => run(() => ops.set(pack.id, s.user_id, roundOf(s), s.points));

  const confirmAll = (list: Score[]) => run(async () => {
    for (const s of list) await ops.set(pack.id, s.user_id, roundOf(s), s.points);
  });

  return (
    <div className="flex flex-col gap-4">
      <PanelSection title="Scoring" action={busy ? 'Saving…' : ''}>
        {definition?.formHint && (
          <p className="font-body text-xs text-gray-400">{definition.formHint}</p>
        )}

        {error && <Callout flavour="bad" onDismiss={() => setError(null)}>{error}</Callout>}

        <Checkbox
          label="Show standings on the event page"
          helperText="Readers see the table with everyone's confirmed points. Off, only you see it — and each player sees their own."
          checked={pack.scores_public}
          onChange={e => onChange({ scores_public: e.target.checked })}
        />

        {rounds.length === 0 ? (
          <Callout flavour="warning">
            Scores are entered per round, and the schedule has none yet. Add rounds in Schedule first.
          </Callout>
        ) : (
          <>
            {/* The strip. One round still gets a label, so the boxes below
                are never a list of numbers with no heading over them. */}
            <div className="flex flex-col gap-1.5">
              <span className="block font-body text-sm font-medium text-white">Round</span>
              {rounds.length > 1 ? (
                <div className="flex flex-wrap gap-1.5">
                  {rounds.map(r => {
                    const pendingCount = reported.filter(s => roundOf(s) === r.id).length;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        disabled={busy}
                        aria-pressed={r.id === roundId}
                        onClick={() => setRoundId(r.id)}
                        className={[
                          'px-3 py-1.5 rounded-lg font-body text-sm font-medium transition-colors',
                          r.id === roundId
                            ? 'bg-primary-900 text-primary-200 border border-primary-700'
                            : 'bg-gray-800 text-gray-400 border border-gray-700 hover:text-white',
                        ].join(' ')}
                      >
                        {r.label}
                        {pendingCount > 0 && (
                          <span className="ml-1.5 text-amber-400" aria-label={`${pendingCount} to confirm`}>•</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <span className="font-body text-sm text-gray-300">{rounds[0].label}</span>
              )}
            </div>

            {/* What players have said and nobody has signed off, for THIS
                round. The whole-event picture is the dots on the strip. */}
            {reportedHere.length > 0 && (
              <Callout flavour="warning" leadingIcon={false}>
                {/* Callout's body is a <p>, so no block elements inside it. */}
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {reportedHere.length === 1
                      ? '1 score reported by a player is waiting for you.'
                      : `${reportedHere.length} scores reported by players are waiting for you.`}
                  </span>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => void confirmAll(reportedHere)}>
                    Confirm all
                  </Button>
                </span>
              </Callout>
            )}

            {going.length === 0 ? (
              <p className="font-body text-sm text-gray-500">
                Nobody is going yet. Scores belong to people on the roster.
              </p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {going.map(p => {
                  const current = roundId ? scoreFor(p.user_id, roundId) : null;
                  const key = `${p.user_id}:${roundId}`;
                  const value = drafts[key] ?? show(current?.points);
                  const isReported = current?.status === 'reported' && drafts[key] === undefined;
                  return (
                    <div
                      key={p.user_id}
                      className="flex items-center gap-2 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2"
                    >
                      <Avatar
                        src={avatarUrl(p.avatar_path) ?? undefined}
                        alt={p.handle}
                        initials={p.handle.slice(0, 2).toUpperCase()}
                        size="sm"
                      />
                      <span className="flex-1 min-w-0 font-body text-sm text-gray-200 truncate">@{p.handle}</span>
                      {isReported && current && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          aria-label={`Confirm ${current.points} for @${p.handle}`}
                          onClick={() => void confirm(current)}
                        >
                          Confirm
                        </Button>
                      )}
                      {/* Input's wrapper is full-width; the box is boxed so
                          the handle keeps the room. */}
                      <div className="w-20 shrink-0">
                      <Input
                        id={`score-${p.user_id}-${roundId}`}
                        aria-label={`Points for @${p.handle}`}
                        size="sm"
                        type="number"
                        inputMode="decimal"
                        step="any"
                        placeholder="–"
                        disabled={busy || !roundId}
                        className={isReported ? 'text-amber-300' : ''}
                        value={value}
                        onChange={e => setDrafts(d => ({ ...d, [key]: e.target.value }))}
                        onBlur={() => commit(p.user_id)}
                        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                      />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="font-body text-xs text-gray-500">
              Amber is a player's own report. Confirm it, or type over it. Blank removes a score.
            </p>
          </>
        )}
      </PanelSection>
    </div>
  );
}
