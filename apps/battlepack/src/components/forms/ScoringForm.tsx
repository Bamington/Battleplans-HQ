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
 *
 * MATCHES (0.26.0). The panel opens with a choice: points per player, as
 * above, or matches — who played whom, a result, and a SCHEME saying what a
 * win is worth. Choosing Matches writes a default scheme to the pack; the
 * per-player boxes go, because a player's score in a round is then whatever
 * their match says, and the Scheme section (PairingsForm, part="scheme")
 * takes their place. The matches themselves are the PAIRINGS category, which
 * appears beside this one the moment the pack scores matches (0.39.0).
 *
 * THE CHOICE ASKS FIRST, AND LOCKS. Switching changes what every round IS,
 * so the dialog says what the organiser is about to get. Once a score or a
 * match is on the board the tiles are disabled: the database refuses
 * Matches → Points while matches exist, and Points → Matches would leave
 * typed numbers with no match to explain them.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Avatar, Button, ButtonPair, Callout, Checkbox, ExternalLink, Input, Modal, PanelSection, PickerTile, avatarUrl,
} from '@battleplans/ui';
import type { CategoryFormProps } from '../../registry/categories';
import { CATEGORY_BY_KEY } from '../../registry/categories';
import { BUNDLED_RULESETS, SITE, boardUrl, defaultRuleset, listParticipants, listScores, playerLabel, scoringRounds, setScore } from '../../lib/packs';
import type { Participant, Score } from '../../lib/packs';
import PairingsForm, { LIVE_MATCH_OPS, RoundStrip } from './PairingsForm';
import type { MatchOps } from './PairingsForm';
import { friendlyError } from '@battleplans/ui';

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
  pack, segments, schedule, games, rulesets, onChange, reload, ops = LIVE_SCORE_OPS, matchOps, ...rest
}: CategoryFormProps & { ops?: ScoreOps; matchOps?: MatchOps }) {
  const definition = CATEGORY_BY_KEY['scoring'];
  const matchesMode = pack.scoring_scheme != null;
  /** What Matches starts from: the game's default ruleset, else the first one there is. */
  const starting = defaultRuleset(pack, games, rulesets) ?? rulesets[0] ?? BUNDLED_RULESETS[0];
  const rounds = useMemo(() => scoringRounds(pack, segments, schedule), [pack, segments, schedule]);

  const [roster,  setRoster]  = useState<Participant[]>([]);
  const [scores,  setScores]  = useState<Score[]>([]);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [busy,    setBusy]    = useState(false);
  const [error,   setError]   = useState<string | null>(null);
  /** What is in each box right now, keyed user:round. Committed on blur. */
  const [drafts,  setDrafts]  = useState<Record<string, string>>({});
  /** How many matches are on the board, for the lock. Zero in Points mode. */
  const [matchCount,  setMatchCount]  = useState(0);
  /** The mode a tile asked for, waiting on the dialog. */
  const [pendingMode, setPendingMode] = useState<'points' | 'matches' | null>(null);

  const load = useCallback(async () => {
    const [r, s] = await Promise.all([ops.roster(pack.id), ops.scores(pack.id)]);
    setRoster(r);
    setScores(s);
  }, [ops, pack.id]);

  useEffect(() => {
    // Even in Matches mode, where the boxes below are not drawn: the scores
    // are half of what locks the choice.
    void load().catch(e => setError(friendlyError(e, 'Could not load the scores.')));
  }, [load, matchesMode]);

  useEffect(() => {
    if (!matchesMode) { setMatchCount(0); return; }
    void (matchOps ?? LIVE_MATCH_OPS).matches(pack.id).then(m => setMatchCount(m.length)).catch(() => {});
  }, [matchesMode, matchOps, pack.id]);

  /** Something is on the board, so how the event is scored is settled. */
  const locked = scores.length > 0 || matchCount > 0;
  const lockHint = matchCount > 0
    ? 'Matches are on the board, so this cannot change.'
    : 'Scores have been entered, so this cannot change.';

  const confirmMode = () => {
    const next = pendingMode;
    setPendingMode(null);
    if (next === 'matches') onChange({ scoring_scheme: starting.scheme });
    if (next === 'points')  onChange({ scoring_scheme: null });
  };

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
      setError(friendlyError(e, 'Could not save the score.'));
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

        <div className="flex flex-col gap-1.5">
          <span className="block font-body text-sm font-medium text-white">How this event is scored</span>
          {/* Stacked and left-aligned, like every mode picker in the editor.
              Disabled once anything is on the board — see the file note. */}
          <div role="radiogroup" aria-label="How this event is scored" className="flex flex-col gap-1.5">
            <PickerTile
              align="start"
              title="Points"
              description="One number per player per round, typed by you or reported by them."
              selected={!matchesMode}
              disabled={locked && matchesMode}
              disabledHint={lockHint}
              onSelect={() => { if (matchesMode) setPendingMode('points'); }}
            />
            <PickerTile
              align="start"
              title="Matches"
              description="Who played whom. A result is worth what your scheme says."
              selected={matchesMode}
              disabled={locked && !matchesMode}
              disabledHint={lockHint}
              onSelect={() => { if (!matchesMode) setPendingMode('matches'); }}
            />
          </div>
          {locked && <p className="font-body text-xs text-gray-500">{lockHint}</p>}
        </div>

        <Checkbox
          label={matchesMode ? 'Show pairings and standings on the event page' : 'Show standings on the event page'}
          helperText={matchesMode
            ? "Readers see who plays whom and the table of confirmed results. Off, only you see them — and each player sees their own matches."
            : "Readers see the table with everyone's confirmed points. Off, only you see it — and each player sees their own."}
          checked={pack.scores_public}
          onChange={e => onChange({ scores_public: e.target.checked })}
        />

        {pack.scores_public && (
          <Checkbox
            label="Show dropped players"
            helperText="Somebody who drops out keeps their results and sits, greyed, at the bottom of the table. Off, readers do not see them; you always do."
            checked={pack.dropped_public}
            onChange={e => onChange({ dropped_public: e.target.checked })}
          />
        )}

        {pack.scores_public && pack.status === 'published' && pack.slug && (
          <div className="flex flex-col gap-1">
            <span className="font-body text-sm font-medium text-white">On a projector</span>
            <div className="flex items-start gap-2">
              <p className="flex-1 min-w-0 font-body text-sm text-gray-400 break-all">
                {SITE}/<span className="text-white">{pack.slug}</span>/board
              </p>
              <a
                href={boardUrl(pack.slug)}
                target="_blank"
                rel="noopener noreferrer"
                title="Open the board in a new tab"
                aria-label="Open the board in a new tab"
                className="shrink-0 mt-0.5 text-gray-400 hover:text-primary-500 transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
            <p className="font-body text-xs text-gray-400">
              Big type for the TV in the room: this round's pairings and the standings, turning every 15 seconds and refreshing itself. Shows exactly what readers see here. Press F for full screen.
            </p>
          </div>
        )}

        {matchesMode && (
          <Checkbox
            label="Players can arrange their own matches"
            helperText="For leagues. Anyone who's going can put a match against someone else on the roster onto a round from the event page, then report it. You still confirm every result, and only you can remove a match."
            checked={pack.matches_arranged}
            onChange={e => onChange({ matches_arranged: e.target.checked })}
          />
        )}

        {matchesMode ? null : rounds.length === 0 ? (
          <Callout flavour="warning">
            Scores are entered per round, and the schedule has none yet. Add rounds in Schedule first.
          </Callout>
        ) : (
          <>
            {/* The strip. One round still gets a label, so the boxes below
                are never a list of numbers with no heading over them. */}
            <RoundStrip
              rounds={rounds}
              roundId={roundId}
              disabled={busy}
              pending={id => reported.filter(s => roundOf(s) === id).length}
              onPick={setRoundId}
            />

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
                      <span className="flex-1 min-w-0 font-body text-sm text-gray-200 truncate">{playerLabel(p)}</span>
                      {isReported && current && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          aria-label={`Confirm ${current.points} for ${playerLabel(p)}`}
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
                        aria-label={`Points for ${playerLabel(p)}`}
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

      {/* The scheme only. The matches are their own category now, Pairings,
          which the registry shows whenever the pack scores matches. */}
      {matchesMode && (
        <PairingsForm
          {...rest}
          pack={pack}
          segments={segments}
          schedule={schedule}
          games={games}
          rulesets={rulesets}
          onChange={onChange}
          reload={reload}
          ops={matchOps}
          part="scheme"
        />
      )}

      {/* The stop before the switch. What a round IS changes, so say so. */}
      <Modal open={pendingMode != null} onClose={() => setPendingMode(null)} className="max-w-sm">
        <div className="flex flex-col gap-4 p-5">
          <h2 className="font-heading text-xl text-white">
            {pendingMode === 'matches' ? 'Score matches instead of points?' : 'Score points instead of matches?'}
          </h2>
          <p className="font-body text-sm text-gray-300">
            {pendingMode === 'matches'
              ? `Each round becomes a list of matches: who played whom, at which table, and a result. A player's points in a round come from their match, by a scheme that starts from ${starting.name}. The number boxes go, and a Pairings category appears. You can come back to points only while no match has been made.`
              : 'The scheme goes, and each round is one number per player again, typed by you or reported by them. The Pairings category goes with it.'}
          </p>
          <ButtonPair>
            <Button onClick={confirmMode}>{pendingMode === 'matches' ? 'Score matches' : 'Score points'}</Button>
            <Button variant="outline" color="secondary" onClick={() => setPendingMode(null)}>Keep it as it is</Button>
          </ButtonPair>
        </div>
      </Modal>
    </div>
  );
}
