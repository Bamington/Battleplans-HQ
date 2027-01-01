/**
 * ImportQuestionCard.tsx — One question about a list being imported, asked of
 * a whole group at once: "These 42 look like Warhammer 40,000. Is that right?"
 *
 * The items it covers are listed and ticked. Unticking some splits the group:
 * the answer applies to the ticked ones and the rest are asked about again.
 * When nobody knows the game, there's no one answer to tick for, so each item
 * is a row that opens to pick its own (GameRows).
 * Mount it with `key={question.key}` so each question starts fresh.
 */

import { useState } from 'react';
import { Button, Checkbox, Input } from '@battleplans/ui';
import { GamePicker } from './GamePicker';
import { Chip } from './filterControls';
import { ImportPhoto } from './ImportRow';
import { ChevronIcon } from './paintPickerBits';
import { MODEL_STATUSES } from '../lib/modelStatuses';
import type { ImportAnswer, ImportItem, ImportQuestion } from '../lib/collectionImport';

type PhotoOf = (item: ImportItem) => string | undefined;
interface Picked { id: string; name: string }

function wording(q: ImportQuestion, photos: boolean): { title: string; help: string } {
  const n = q.items.length;
  const these = n === 1 ? 'this' : `these ${n}`;
  switch (q.kind) {
    case 'shorthand': return {
      title: `Does “${q.written}” mean ${q.guess}?`,
      help: n === 1 ? 'We’re not certain, so check this one.' : `We’re not certain, and it’s on ${n} lines of your list.`,
    };
    case 'repeat': return {
      title: `Is this the same ${q.items[0].kind === 'box' ? 'box' : 'model'}?`,
      help: `${q.items[0].name} is in ${q.items.length} of your photos.`,
    };
    case 'owned': return {
      title: n === 1 ? 'You already have this one' : `You already have ${n} of these`,
      help: 'Leave them out, or add them as well if you’ve bought more. Anything you untick will be added.',
    };
    case 'game-guess': return {
      title: n === 1 ? `Is this for ${q.guess}?` : `Are these ${n} for ${q.guess}?`,
      help: `${photos ? 'We couldn’t read it in your photos' : 'Your list doesn’t say'}, so this is our guess.${n > 1 ? ' Untick any that aren’t.' : ''}`,
    };
    case 'game': return q.written ? {
      title: `Which game is “${q.written}”?`,
      help: `We don’t have a game by that name. Pick the right one, or add it as a new game, for ${these}.`,
    } : {
      title: n === 1 ? 'Which game is this for?' : `Which game are these ${n} for?`,
      help: n === 1 ? `We couldn’t tell from your ${photos ? 'photo' : 'list'}.`
        : `${q.group ? `They’re all in “${q.group}”. ` : ''}Pick a game for each, or one for them all. Leave any you’re not sure of.`,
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

/** A row that opens to pick a game, like the rows on the Check step. */
function GameRow({ name, source, photo, picked, open, recentGameIds, onToggle, onPick }: {
  name: string;
  source?: string;
  photo?: string;
  picked?: Picked;
  open: boolean;
  recentGameIds: string[];
  onToggle: () => void;
  onPick: (game: Picked) => void;
}) {
  return (
    <div className="rounded-lg border border-neutral-700 bg-neutral-900 flex flex-col">
      <button type="button" onClick={onToggle} aria-expanded={open} className="w-full px-3 py-2.5 text-left flex items-start gap-3">
        {photo && <ImportPhoto src={photo} />}
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="font-body text-sm text-white">{name}</span>
          <span className={`font-body text-xs leading-5 ${picked ? 'text-primary-400' : 'text-neutral-400'}`}>{picked?.name ?? 'No game'}</span>
          {source && <span className="font-body text-xs text-neutral-500 truncate">From your list: {source}</span>}
        </span>
        <ChevronIcon className={`w-4 h-4 mt-0.5 shrink-0 text-neutral-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="px-3 pb-3">
          <GamePicker inline value={picked?.id ?? null} recentIds={recentGameIds} onChange={(_id, g) => { if (g) onPick(g); }} />
        </div>
      )}
    </div>
  );
}

/** A game for each item, or one for the lot. */
function GameRows({ question: q, lines, photoOf, recentGameIds, onAnswer }: {
  question: ImportQuestion; lines: string[]; photoOf?: PhotoOf; recentGameIds: string[]; onAnswer: (answer: ImportAnswer) => void;
}) {
  const [picks, setPicks] = useState<Record<string, Picked>>({});
  /** The open row: an item's id, or "all". */
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (id: string) => setOpen(o => (o === id ? null : id));

  const chosen = q.items.map(i => picks[i.id]).filter(Boolean);
  const same = chosen.length === q.items.length && chosen.every(g => g.id === chosen[0].id) ? chosen[0] : undefined;
  // What they've just picked is the likeliest answer for the next one.
  const recent = [...new Set([...chosen.map(g => g.id).reverse(), ...recentGameIds])];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="border-b border-neutral-800 pb-3 mb-1">
          <GameRow name={`All ${q.items.length}`} picked={same ?? (chosen.length ? { id: '', name: `${chosen.length} of ${q.items.length} picked` } : undefined)}
            open={open === 'all'} recentGameIds={recent} onToggle={() => toggle('all')}
            onPick={g => { setPicks(Object.fromEntries(q.items.map(i => [i.id, g]))); setOpen(null); }} />
        </div>
        {q.items.map(i => (
          <GameRow key={i.id} name={itemName(i)} source={photoOf ? undefined : itemSource(i, lines)} photo={photoOf?.(i)} picked={picks[i.id]}
            open={open === i.id} recentGameIds={recent} onToggle={() => toggle(i.id)}
            onPick={g => { setPicks(prev => ({ ...prev, [i.id]: g })); setOpen(null); }} />
        ))}
      </div>
      <div className="flex flex-col gap-2">
        <Button color="primary" className="w-full justify-center" disabled={!chosen.length} onClick={() => onAnswer({ kind: 'games', games: picks })}>Save</Button>
        <Button variant="ghost" color="secondary" className="w-full justify-center" onClick={() => onAnswer({ kind: 'skip' })}>Skip</Button>
      </div>
    </div>
  );
}

const itemName = (i: ImportItem) => (i.count > 1 ? `${i.name} ×${i.count}` : i.name);
/** Its line of the list, when that says something the name doesn't. */
const itemSource = (i: ImportItem, lines: string[]) => {
  const line = lines[i.line - 1] ?? '';
  return line.toLowerCase() === i.name.toLowerCase() ? undefined : line;
};

export function ImportQuestionCard({ question: q, lines, photoOf, recentGameIds = [], onAnswer }: {
  question: ImportQuestion;
  /** The list as it was given, to show what each item came from. */
  lines: string[];
  /** For an import of photos: an item's photo, shown instead of its line. */
  photoOf?: PhotoOf;
  recentGameIds?: string[];
  onAnswer: (answer: ImportAnswer) => void;
}) {
  const [ticked, setTicked] = useState<Set<string>>(() => new Set(q.items.map(i => i.id)));
  const [game, setGame] = useState<Picked | null>(null);
  /** Saying no to a guess swaps the yes/no for a way to put it right. */
  const [changing, setChanging] = useState(false);
  const [text, setText] = useState(q.guess ?? '');

  const { title, help } = wording(q, !!photoOf);
  const ids = q.items.filter(i => ticked.has(i.id)).map(i => i.id);
  const all = ids.length === q.items.length;
  const eachGame = q.kind === 'game' && !q.written && q.items.length > 1;
  const canTick = q.kind !== 'shorthand' && q.kind !== 'repeat' && q.items.length > 1;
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

      {eachGame ? <GameRows question={q} lines={lines} photoOf={photoOf} recentGameIds={recentGameIds} onAnswer={onAnswer} /> : <>
      <div className="flex flex-col gap-2">
        {canTick && (
          <div className="border-b border-neutral-800 pb-2">
            <Checkbox label={`${ids.length} of ${q.items.length} ticked`} checked={all} indeterminate={!all && ids.length > 0}
              onChange={() => setTicked(new Set(all ? [] : q.items.map(i => i.id)))} />
          </div>
        )}
        <ul className="flex flex-col gap-2 max-h-80 overflow-y-auto pr-3">
          {q.items.map(i => {
            const name = itemName(i);
            const source = photoOf ? undefined : itemSource(i, lines);
            const photo = photoOf?.(i);
            return (
              <li key={i.id} className={photo ? 'flex items-center gap-3' : undefined}>
                {photo && <ImportPhoto src={photo} />}
                {canTick
                  ? <Checkbox id={`ask-${i.id}`} label={name} helperText={source} checked={ticked.has(i.id)} onChange={() => toggle(i.id)} />
                  : (
                    <div>
                      <p className="font-body text-sm text-white">{name}</p>
                      {source && <p className="font-body text-xs text-neutral-500">{source}</p>}
                    </div>
                  )}
              </li>
            );
          })}
        </ul>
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

        {q.kind === 'repeat' && (
          <>
            <Button color="primary" className={wide} onClick={() => onAnswer({ kind: 'repeat', same: true })}>Yes, Add It Once</Button>
            <Button variant="outline" color="primary" className={wide} onClick={() => onAnswer({ kind: 'repeat', same: false })}>No, I Have More Than One</Button>
          </>
        )}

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
      </>}
    </section>
  );
}
