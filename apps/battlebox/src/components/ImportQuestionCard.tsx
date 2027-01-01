/**
 * ImportQuestionCard.tsx — One question about a list being imported, asked of
 * a whole group at once: "These 42 look like Warhammer 40,000. Is that right?"
 *
 * The items it covers are listed and ticked. Unticking some splits the group:
 * the answer applies to the ticked ones and the rest are asked about again.
 * Mount it with `key={question.key}` so each question starts fresh.
 */

import { useState } from 'react';
import { Button, Checkbox, Input } from '@battleplans/ui';
import { GamePicker } from './GamePicker';
import { Chip } from './filterControls';
import { MODEL_STATUSES } from '../lib/modelStatuses';
import type { ImportAnswer, ImportQuestion } from '../lib/collectionImport';

/** Items shown before "Show all". */
const PREVIEW = 6;

function wording(q: ImportQuestion): { title: string; help: string } {
  const n = q.items.length;
  const these = n === 1 ? 'this' : `these ${n}`;
  switch (q.kind) {
    case 'shorthand': return {
      title: `Does “${q.written}” mean ${q.guess}?`,
      help: n === 1 ? 'We’re not certain, so check this one.' : `We’re not certain, and it’s on ${n} lines of your list.`,
    };
    case 'owned': return {
      title: n === 1 ? 'You already have this one' : `You already have ${n} of these`,
      help: 'Leave them out, or add them as well if you’ve bought more. Anything you untick will be added.',
    };
    case 'game-guess': return {
      title: n === 1 ? `Is this for ${q.guess}?` : `Are these ${n} for ${q.guess}?`,
      help: 'Your list doesn’t say, so this is our guess. Untick any that aren’t.',
    };
    case 'game': return q.written ? {
      title: `Which game is “${q.written}”?`,
      help: `We don’t have a game by that name. Pick the right one, or add it as a new game, for ${these}.`,
    } : {
      title: n === 1 ? 'Which game is this for?' : `Which game are these ${n} for?`,
      help: n === 1 ? 'We couldn’t tell from your list.'
        : `${q.group ? `They’re all in “${q.group}”. ` : ''}If they’re for different games, tick one game’s at a time.`,
    };
    case 'collection-guess': return {
      title: n === 1 ? `Is this from ${q.guess}?` : `Are these ${n} from ${q.guess}?`,
      help: 'They look like they belong together, so we’ll keep them in that collection. Change the name if you call it something else.',
    };
    case 'status': return {
      title: n === 1 ? 'How painted is this?' : `How painted are these ${n}?`,
      help: 'Tick the ones at the same stage and pick it. Anything you skip is added as Unpainted.',
    };
  }
}

export function ImportQuestionCard({ question: q, lines, recentGameIds = [], onAnswer }: {
  question: ImportQuestion;
  /** The list as it was given, to show what each item came from. */
  lines: string[];
  recentGameIds?: string[];
  onAnswer: (answer: ImportAnswer) => void;
}) {
  const [ticked, setTicked] = useState<Set<string>>(() => new Set(q.items.map(i => i.id)));
  const [showAll, setShowAll] = useState(false);
  const [game, setGame] = useState<{ id: string; name: string } | null>(null);
  /** Saying no to a guess swaps the yes/no for a way to put it right. */
  const [changing, setChanging] = useState(false);
  const [text, setText] = useState(q.guess ?? '');

  const { title, help } = wording(q);
  const ids = q.items.filter(i => ticked.has(i.id)).map(i => i.id);
  const all = ids.length === q.items.length;
  const shown = showAll ? q.items : q.items.slice(0, PREVIEW);
  const canTick = q.kind !== 'shorthand' && q.items.length > 1;
  const count = all ? '' : ` ${ids.length}`;

  const toggle = (id: string) => setTicked(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const saveGame = () => {
    if (game) onAnswer({ kind: 'game', gameId: game.id, gameName: game.name, ids });
  };

  const wide = 'w-full justify-center';
  const skip = (label = 'Skip') => (
    <Button variant="ghost" color="secondary" className={wide} onClick={() => onAnswer({ kind: 'skip' })}>{label}</Button>
  );

  return (
    <section aria-label={title} className="w-full flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="font-heading text-xl text-white">{title}</h2>
        <p className="font-body text-sm text-neutral-400">{help}</p>
      </div>

      <div className="flex flex-col gap-2">
        {canTick && (
          <div className="border-b border-neutral-800 pb-2">
            <Checkbox label={`${ids.length} of ${q.items.length} ticked`} checked={all} indeterminate={!all && ids.length > 0}
              onChange={() => setTicked(new Set(all ? [] : q.items.map(i => i.id)))} />
          </div>
        )}
        {/* Only the full list scrolls: capped, the short one could overflow by
            a few pixels and grow a scrollbar with nowhere to go. */}
        <ul className={`flex flex-col gap-2 ${showAll ? 'max-h-80 overflow-y-auto pr-3' : ''}`}>
          {shown.map(i => {
            const name = i.count > 1 ? `${i.name} ×${i.count}` : i.name;
            const line = lines[i.line - 1] ?? '';
            // Only worth repeating when it says something the name doesn't.
            const source = line.toLowerCase() === i.name.toLowerCase() ? undefined : line;
            return (
              <li key={i.id}>
                {canTick
                  ? <Checkbox label={name} helperText={source} checked={ticked.has(i.id)} onChange={() => toggle(i.id)} />
                  : (
                    <>
                      <p className="font-body text-sm text-white">{name}</p>
                      {source && <p className="font-body text-xs text-neutral-500">{source}</p>}
                    </>
                  )}
              </li>
            );
          })}
        </ul>
        {q.items.length > PREVIEW && (
          <button type="button" onClick={() => setShowAll(s => !s)} className="self-start font-body text-sm text-primary-500 hover:text-primary-400">
            {showAll ? 'Show fewer' : `Show all ${q.items.length}`}
          </button>
        )}
      </div>

      <div className="flex flex-col gap-2">
        {q.kind === 'shorthand' && (changing ? (
          <>
            <Input label={`What does “${q.written}” mean?`} value={text} onChange={e => setText(e.target.value)} />
            <Button color="primary" className={wide} disabled={!text.trim()} onClick={() => onAnswer({ kind: 'shorthand', meaning: text })}>Save</Button>
          </>
        ) : (
          <>
            <Button color="primary" className={wide} onClick={() => onAnswer({ kind: 'shorthand', meaning: q.guess! })}>Yes</Button>
            <Button variant="outline" color="primary" className={wide} onClick={() => setChanging(true)}>No, It’s Something Else</Button>
          </>
        ))}

        {q.kind === 'owned' && (
          <>
            <Button color="primary" className={wide} disabled={!ids.length} onClick={() => onAnswer({ kind: 'owned', add: false, ids })}>Leave{count} Out</Button>
            <Button variant="outline" color="primary" className={wide}
              onClick={() => onAnswer({ kind: 'owned', add: true, ids: q.items.map(i => i.id) })}>
              {q.items.length === 1 ? 'Add It Anyway' : 'Add Them All Anyway'}
            </Button>
          </>
        )}

        {q.kind === 'game-guess' && !changing && (
          <>
            <Button color="primary" className={wide} disabled={!ids.length}
              onClick={() => onAnswer({ kind: 'game', gameId: q.guessId!, gameName: q.guess!, ids })}>
              {all ? 'Yes' : `Yes, These${count} Are`}
            </Button>
            <Button variant="outline" color="primary" className={wide} onClick={() => setChanging(true)}>No, Pick Another Game</Button>
            {skip()}
          </>
        )}
        {(q.kind === 'game' || (q.kind === 'game-guess' && changing)) && (
          <>
            <GamePicker value={game?.id ?? null} onChange={(_id, g) => setGame(g ?? null)} recentIds={recentGameIds}
              suggestion={q.kind === 'game' ? q.written : undefined} />
            <Button color="primary" className={wide} disabled={!game || !ids.length} onClick={saveGame}>Save{count && ` for${count}`}</Button>
            {skip()}
          </>
        )}

        {q.kind === 'collection-guess' && (
          <>
            <Input label="Collection" value={text} onChange={e => setText(e.target.value)} />
            <Button color="primary" className={wide} disabled={!ids.length || !text.trim()} onClick={() => onAnswer({ kind: 'collection', name: text, ids })}>
              {all ? 'Yes, Keep Them Together' : `Keep${count} Together`}
            </Button>
            <Button variant="outline" color="primary" className={wide} onClick={() => onAnswer({ kind: 'collection', name: '', ids: [] })}>No Collection</Button>
          </>
        )}

        {q.kind === 'status' && (
          <>
            <div className="flex flex-wrap gap-2">
              {MODEL_STATUSES.map(s => (
                <Chip key={s.value} label={s.label} selected={false} onClick={() => { if (ids.length) onAnswer({ kind: 'status', status: s.value, ids }); }} />
              ))}
            </div>
            {skip()}
          </>
        )}
      </div>
    </section>
  );
}
