/**
 * SuggestContentsModal.tsx — "Suggest contents" for a box: looks the box up on
 * the web (lib/boxContents) and offers the models that come in it, ticked
 * ready to add. Each suggestion can be renamed, recounted or unticked first; a
 * suggestion that matches a model the user already has (same game, same name)
 * links that one instead of making a duplicate, unless they choose otherwise.
 *
 * Given several boxes it does them together: each has its own section, and one
 * button adds the lot.
 *
 * "Add N Models" creates the new ones in one insert — the box's game and
 * purchase date, unpainted — and files everything into the box.
 */

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@battleplans/ui';
import { ProgressBar } from './ProgressBar';
import { CheckIcon, CloseIcon, PlusIcon, TrashIcon } from './paintPickerBits';
import { addModelsToBox, createModels, fetchBoxEdit, fetchModelsForGame } from '../hooks/useCollection';
import { lookupBoxContents, normaliseModelName } from '../lib/boxContents';
import type { BoxSource } from '../lib/boxContents';

export interface Suggestion {
  key: string;
  name: string;
  count: number;
  selected: boolean;
  /** A model the user already owns that matches this suggestion. */
  existing: { id: string; name: string; count?: number } | null;
  /** With a match: link the existing model (true) or create a new one. */
  useExisting: boolean;
}

let nextKey = 0;
const newKey = () => `s${++nextKey}`;

/** One suggested model: tick, editable name and count, and — when the user
 *  already owns a match — a choice between linking theirs or making a new one. */
export function SuggestionRow({ suggestion: s, onChange, onRemove }: {
  suggestion: Suggestion;
  onChange: (next: Suggestion) => void;
  /** Only for rows the user added by hand. */
  onRemove?: () => void;
}) {
  const linking = s.existing && s.useExisting;
  return (
    <div className={`flex flex-col gap-1.5 px-3 py-2.5 rounded-lg border transition-colors ${
      s.selected ? 'border-primary-500 bg-primary-950' : 'border-neutral-700'}`}>
      <div className="flex items-center gap-2.5">
        <button type="button" onClick={() => onChange({ ...s, selected: !s.selected })}
          aria-pressed={s.selected} aria-label={s.selected ? `Don’t add ${s.name || 'this model'}` : `Add ${s.name || 'this model'}`}
          className={`shrink-0 w-5 h-5 rounded-full border flex items-center justify-center ${
            s.selected ? 'bg-primary-600 border-primary-600 text-white' : 'border-neutral-500'}`}>
          {s.selected && <CheckIcon className="w-2.5 h-2.5" />}
        </button>
        {linking ? (
          <span className="flex-1 min-w-0 font-body text-sm text-white truncate">{s.existing!.name}</span>
        ) : (
          <input
            value={s.name} placeholder="Model name" aria-label="Model name"
            onChange={e => onChange({ ...s, name: e.target.value, selected: true })}
            className="flex-1 min-w-0 bg-transparent border-b border-transparent hover:border-neutral-600 focus:border-primary-500 focus:outline-none font-body text-sm text-white placeholder:text-neutral-500 py-0.5"
          />
        )}
        {!linking && (
          <label className="shrink-0 flex items-center gap-1 font-body text-xs text-neutral-400">
            ×
            <input
              type="number" min={1} max={999} inputMode="numeric" aria-label="How many"
              value={s.count}
              onChange={e => onChange({ ...s, count: Math.max(1, Math.min(999, Number(e.target.value) || 1)) })}
              className="w-12 bg-neutral-800 border border-neutral-700 rounded-md px-1.5 py-0.5 font-body text-sm text-white text-center [color-scheme:dark] focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </label>
        )}
        {onRemove && (
          <button type="button" onClick={onRemove} aria-label="Remove" className="shrink-0 p-1 text-neutral-500 hover:text-red-400">
            <TrashIcon />
          </button>
        )}
      </div>
      {s.existing && (
        <p className="pl-[30px] font-body text-xs text-neutral-400">
          {s.useExisting ? 'You already have this — your model will be added. ' : 'You already have one — a new model will be made. '}
          <button type="button" className="text-primary-400 hover:text-primary-300 underline-offset-2 hover:underline"
            onClick={() => onChange({ ...s, useExisting: !s.useExisting, selected: true })}>
            {s.useExisting ? 'Make a new one instead' : 'Use mine instead'}
          </button>
        </p>
      )}
    </div>
  );
}

const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };

/** A box being looked up, and what was found for it. */
interface BoxEntry {
  id: string;
  name: string;
  game_id: string | null;
  purchase_date: string | null;
  /** The import that made the box. Its models are tagged with it too, so
   *  undoing the import takes them as well. */
  import_id: string | null;
  rows: Suggestion[];
  sources: BoxSource[];
  loading: boolean;
  error: string | null;
  notFound: boolean;
}

/** Boxes looked up at once. */
const PARALLEL = 3;

export function SuggestContentsModal({ boxId, userId, onClose, onAdded, onPickExisting, dismissLabel = 'Skip for now' }: {
  /** The box to fill, or several to do together; null keeps the modal closed. */
  boxId: string | string[] | null;
  userId: string | null;
  onClose: () => void;
  /** Fired once models have been added, with the boxes they went in. */
  onAdded: (boxIds: string[]) => void;
  /** Switch to picking from the user's own models instead. */
  onPickExisting?: () => void;
  dismissLabel?: string;
}) {
  const [boxes, setBoxes] = useState<BoxEntry[]>([]);
  const [manual, setManual] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ids = boxId === null ? '' : [boxId].flat().join();
  const many = ids.includes(',');
  const patch = (id: string, fn: (b: BoxEntry) => Partial<BoxEntry>) =>
    setBoxes(prev => prev.map(b => (b.id === id ? { ...b, ...fn(b) } : b)));

  useEffect(() => {
    if (!ids || !userId) return;
    const all = ids.split(',');
    setBoxes(all.map(id => ({ id, name: '', game_id: null, purchase_date: null, import_id: null, rows: [], sources: [], loading: true, error: null, notFound: false })));
    setManual(new Set()); setError(null);
    let cancelled = false;
    /** Two of the same box are one lookup. */
    const lookups = new Map<string, ReturnType<typeof lookupBoxContents>>();
    /** Models already offered to a box: one model can't fill two. */
    const claimed = new Set<string>();

    const fill = async (id: string) => {
      const b = await fetchBoxEdit(id);
      if (cancelled) return;
      if (!b) { patch(id, () => ({ loading: false, error: 'Couldn’t load this box.' })); return; }
      patch(id, () => ({ name: b.name, game_id: b.game_id, purchase_date: b.purchase_date, import_id: b.import_id }));
      const key = `${b.name.toLowerCase()}|${b.game_id}`;
      if (!lookups.has(key)) lookups.set(key, lookupBoxContents(b.name, b.game_id));
      const [{ result, error: err }, owned] = await Promise.all([lookups.get(key)!, fetchModelsForGame(userId, b.game_id)]);
      if (cancelled) return;
      if (err || !result) { patch(id, () => ({ loading: false, error: err ?? 'Couldn’t look this box up.' })); return; }
      if (!result.found || result.items.length === 0) { patch(id, () => ({ loading: false, notFound: true })); return; }
      const rows = result.items.map((it): Suggestion => {
        const match = owned.find(m => !claimed.has(m.id) && normaliseModelName(m.name) === normaliseModelName(it.name));
        if (match) claimed.add(match.id);
        return {
          key: newKey(), name: it.name, count: it.count, selected: true,
          existing: match ? { id: match.id, name: match.name, count: match.count } : null,
          useExisting: !!match,
        };
      });
      patch(id, () => ({ loading: false, rows, sources: result.sources }));
    };

    const waiting = [...all];
    for (let n = 0; n < PARALLEL; n++) {
      void (async () => { for (let id = waiting.shift(); id && !cancelled; id = waiting.shift()) await fill(id); })();
    }
    return () => { cancelled = true; };
  }, [ids, userId]);

  if (!ids) return null;

  const update = (id: string, next: Suggestion) => patch(id, b => ({ rows: b.rows.map(r => (r.key === next.key ? next : r)) }));
  const remove = (id: string, key: string) => patch(id, b => ({ rows: b.rows.filter(r => r.key !== key) }));
  const addRow = (id: string) => {
    const key = newKey();
    setManual(prev => new Set(prev).add(key));
    patch(id, b => ({ rows: [...b.rows, { key, name: '', count: 1, selected: true, existing: null, useExisting: false }] }));
  };

  const linked = (r: Suggestion) => !!r.existing && r.useExisting;
  const chosenIn = (b: BoxEntry) => b.rows.filter(r => r.selected && (linked(r) || r.name.trim()));
  /** Miniatures, not rows: a squad of ten is ten models. */
  const total = boxes.flatMap(chosenIn).reduce((n, r) => n + (linked(r) ? r.existing!.count ?? 1 : r.count), 0);
  const lookedUp = boxes.filter(b => !b.loading).length;
  const loading = lookedUp < boxes.length;

  const save = async () => {
    if (!userId || !total || saving) return;
    setSaving(true); setError(null);
    const filled: string[] = [];
    let problem: string | null = null;
    for (const b of boxes) {
      const chosen = chosenIn(b);
      if (!chosen.length) continue;
      const { ids: made, error: createErr } = await createModels(userId, chosen.filter(r => !linked(r)).map(r => ({
        name: r.name.trim(),
        game_id: b.game_id,
        count: r.count,
        status: 'None' as const,
        purchase_date: b.purchase_date,
        painted_date: null,
        ...(b.import_id ? { import_id: b.import_id } : {}),
      })));
      if (createErr) { problem = many ? `Could not add the models for ${b.name}. Please try again.` : 'Could not add the models. Please try again.'; break; }
      // They exist now, so trying again mustn't make them twice.
      filled.push(b.id);
      const { error: linkErr } = await addModelsToBox(b.id, [...made, ...chosen.filter(linked).map(r => r.existing!.id)]);
      if (linkErr) { problem = `The models were added, but not all could be put in ${many ? b.name : 'this box'}.`; break; }
    }
    setSaving(false);
    if (filled.length) onAdded(filled);
    if (!problem) { onClose(); return; }
    setError(problem);
    setBoxes(prev => prev.filter(b => !filled.includes(b.id)));
  };

  const contents = (b: BoxEntry) => (
    <>
      {b.notFound && b.rows.length === 0 && (
        <p className={`${many ? 'py-1' : 'py-4 text-center'} font-body text-sm text-neutral-400`}>
          We couldn’t find a reliable list of what’s in this box. You can add its models yourself below.
        </p>
      )}
      {b.rows.map(r => (
        <SuggestionRow key={r.key} suggestion={r} onChange={next => update(b.id, next)}
          onRemove={manual.has(r.key) ? () => remove(b.id, r.key) : undefined} />
      ))}
      <button type="button" onClick={() => addRow(b.id)}
        className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-neutral-600 text-neutral-400 hover:text-white hover:border-neutral-400 font-body text-sm transition-colors">
        <PlusIcon className="w-4 h-4" /> Add another model
      </button>
      {b.sources.length > 0 && (
        <p className="font-body text-[11px] text-neutral-500 pt-1">
          Found on{' '}
          {b.sources.map((s, i) => (
            <span key={s.url}>
              {i > 0 && ', '}
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-neutral-300">{hostOf(s.url)}</a>
            </span>
          ))}
          . Suggestions can be wrong — check before adding.
        </p>
      )}
    </>
  );
  const untick = <p className="font-body text-xs text-neutral-400 pb-1">Untick anything you don’t have, and fix any names before adding.</p>;
  const one = boxes[0];

  const overlay = (
    <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4" role="dialog" aria-modal="true" onClick={saving || many ? undefined : onClose}>
      <div className="w-full max-w-md bg-neutral-900 border border-neutral-700 rounded-xl shadow-xl max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2 px-5 pt-4 pb-1 shrink-0">
          <div className="flex flex-col gap-0.5 min-w-0">
            <h2 className="font-heading text-xl text-white">{many ? 'What’s in These Boxes?' : 'What’s in the Box?'}</h2>
            {!many && one?.name && <p className="font-body text-sm text-neutral-400 truncate">{one.name}</p>}
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="text-neutral-400 hover:text-white shrink-0"><CloseIcon /></button>
        </div>

        {/* List — the only scrolling region, so the header and CTA stay put. */}
        <div className="px-5 pt-3 flex-1 min-h-0 overflow-y-auto flex flex-col gap-1.5">
          {many ? (
            <>
              {loading && <div className="pb-2"><ProgressBar value={lookedUp} total={boxes.length} label="Boxes Looked Up" busy /></div>}
              {untick}
              {boxes.map(b => (
                <section key={b.id} aria-label={b.name} className="flex flex-col gap-1.5 pb-4">
                  <h3 className="font-heading text-base text-white">{b.name || 'Loading…'}</h3>
                  {b.loading
                    ? <p className="font-body text-sm text-neutral-500">Looking this one up…</p>
                    : b.error ? <p className="font-body text-sm text-red-400">{b.error}</p> : contents(b)}
                </section>
              ))}
            </>
          ) : !one || one.loading ? (
            <div role="status" className="py-8 flex flex-col items-center gap-3 text-center">
              <span aria-hidden="true" className="w-7 h-7 rounded-full border-2 border-neutral-700 border-t-primary-400 animate-spin" />
              <p className="font-body text-sm text-neutral-300">Looking up what comes in this box…</p>
              <p className="font-body text-xs text-neutral-500">This usually takes around 5–10 seconds.</p>
            </div>
          ) : one.error ? (
            <p className="py-6 text-center font-body text-sm text-red-400">{one.error}</p>
          ) : (
            <>
              {!one.notFound && one.rows.length > 0 && untick}
              {contents(one)}
            </>
          )}
        </div>

        <div className="px-5 pt-3 pb-4 shrink-0 flex flex-col gap-2">
          {error && <p className="font-body text-sm text-red-400">{error}</p>}
          <Button
            color="primary" className="w-full justify-center"
            disabled={!total || saving || loading} loading={saving} onClick={save}
          >
            Add{total ? ` ${total.toLocaleString()}` : ''} {total === 1 ? 'Model' : 'Models'}
          </Button>
          {onPickExisting && (
            <Button variant="outline" color="primary" className="w-full justify-center" disabled={saving} onClick={onPickExisting}>
              Pick from My Models Instead
            </Button>
          )}
          <Button variant="ghost" color="secondary" className="w-full justify-center" disabled={saving} onClick={onClose}>
            {dismissLabel}
          </Button>
        </div>
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}
