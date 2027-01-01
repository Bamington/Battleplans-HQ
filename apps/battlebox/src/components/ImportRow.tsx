/**
 * ImportRow.tsx — One item on the importer's Review step. Closed, it reads as
 * what will be added and where it came from, with our guesses marked; open, it
 * can all be changed. Anything changed by hand is no longer a guess.
 */

import { useState } from 'react';
import { Badge, Checkbox, Input } from '@battleplans/ui';
import { GamePicker } from './GamePicker';
import { Chip } from './filterControls';
import { Switch } from './Switch';
import { ChevronIcon } from './paintPickerBits';
import { MODEL_STATUSES, statusLabel } from '../lib/modelStatuses';
import type { ImportItem } from '../lib/collectionImport';

const Guess = () => <Badge color="warning" className="ml-1.5">Guess</Badge>;

/** The photo an item came from, small. Also used by ImportQuestionCard. */
export const ImportPhoto = ({ src, className = '' }: { src: string; className?: string }) => (
  <img src={src} alt="" loading="lazy" decoding="async" className={`w-14 h-14 shrink-0 rounded object-cover bg-neutral-800 ${className}`} />
);

export function ImportRow({ item: i, source, photo, recentGameIds = [], onChange }: {
  item: ImportItem;
  /** The line of their list it came from. */
  source: string;
  /** The photo it came from, in place of a line. */
  photo?: string;
  recentGameIds?: string[];
  onChange: (next: ImportItem) => void;
}) {
  const [open, setOpen] = useState(false);
  const model = i.kind === 'model';

  return (
    <li className={`rounded-lg border px-3 py-2.5 flex flex-col gap-3 ${i.include ? 'border-neutral-700 bg-neutral-900' : 'border-neutral-800'}`}>
      <div className="flex items-start gap-3">
        <Checkbox aria-label={`Add ${i.name}`} checked={i.include} onChange={() => onChange({ ...i, include: !i.include })} />
        <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
          className="flex-1 min-w-0 text-left flex items-start gap-3">
          {photo && <ImportPhoto src={photo} className={i.include ? '' : 'opacity-50'} />}
          <span className={`flex-1 min-w-0 flex flex-col gap-0.5 ${i.include ? '' : 'opacity-50'}`}>
          <span className="font-body text-sm text-white">
            {i.name || 'No name'}{i.nameGuessed && <Guess />}{i.count > 1 && ` ×${i.count}`}{i.countGuessed && <Guess />}
            {!model && <Badge color="primary" className="ml-1.5">Box</Badge>}
          </span>
          <span className="font-body text-xs text-neutral-400 leading-5">
            {i.gameId ? i.gameName : 'No game'}{i.gameBasis === 'guessed' && <Guess />}
            {i.collection && <> · {i.collection}{i.collectionBasis === 'guessed' && <Guess />}</>}
            {model && <> · {statusLabel(i.status)}</>}
          </span>
          {photo
            ? i.cover && i.include && <span className="font-body text-xs text-neutral-500">This photo will be its cover</span>
            : <span className="font-body text-xs text-neutral-500 truncate">From your list: {source}</span>}
          </span>
          <ChevronIcon className={`w-4 h-4 mt-0.5 shrink-0 text-neutral-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {open && (
        <div className="flex flex-col gap-3 border-t border-neutral-800 pt-3">
          {photo && (
            <>
              <img src={photo} alt={`Your photo of ${i.name}`} className="w-full max-h-72 rounded-lg object-contain bg-neutral-950" />
              <Switch label="Use this photo as its cover" checked={!!i.cover} onChange={cover => onChange({ ...i, cover })} />
            </>
          )}
          <div className="flex gap-2">
            <Chip label="Model" selected={model} onClick={() => onChange({ ...i, kind: 'model' })} />
            <Chip label="Box" selected={!model} onClick={() => onChange({ ...i, kind: 'box' })} />
          </div>
          <Input label="Name" required value={i.name} onChange={e => onChange({ ...i, name: e.target.value, nameGuessed: false })} />
          <Input label={model ? 'Model Count' : 'How Many Boxes'} type="number" min={1} max={999} value={String(i.count)}
            onChange={e => onChange({ ...i, countGuessed: false, count: Math.max(1, Math.min(999, parseInt(e.target.value, 10) || 1)) })} />
          <div className="flex flex-col gap-1.5">
            <span className="font-body text-sm font-medium text-white">Game</span>
            <GamePicker value={i.gameId} recentIds={recentGameIds} suggestion={i.gameId ? undefined : i.gameName ?? undefined} onChange={(_id, game) => {
              if (game) onChange({ ...i, gameId: game.id, gameName: game.name, gameBasis: 'confirmed' });
            }} />
          </div>
          {model && (
            <>
              <Input label="Collection" placeholder="None" value={i.collection ?? ''}
                onChange={e => onChange({ ...i, collection: e.target.value || null, collectionBasis: e.target.value ? 'confirmed' : 'unknown', collectionIsProduct: false })} />
              <div className="flex flex-col gap-1.5">
                <span className="font-body text-sm font-medium text-white">Status</span>
                <div className="flex flex-wrap gap-2">
                  {MODEL_STATUSES.map(s => (
                    <Chip key={s.value} label={s.label} selected={i.status === s.value} onClick={() => onChange({ ...i, status: s.value })} />
                  ))}
                </div>
              </div>
            </>
          )}
          <div className="flex gap-3">
            <Input label="Purchase Date" type="date" className="[color-scheme:dark]" value={i.purchaseDate ?? ''}
              onChange={e => onChange({ ...i, purchaseDate: e.target.value || null })} />
            {model && i.status === 'Painted' && (
              <Input label="Painted Date" type="date" className="[color-scheme:dark]" value={i.paintedDate ?? ''}
                onChange={e => onChange({ ...i, paintedDate: e.target.value || null })} />
            )}
          </div>
        </div>
      )}
    </li>
  );
}
