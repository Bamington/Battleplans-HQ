/**
 * OpponentPicker.tsx — Chip picker for people from the user's list.
 *
 * Search your existing people and add them as chips; typing a name that
 * doesn't exist yet offers "Create …", which adds it as a new (id-less) chip to
 * be created on save. Typing a whole @username finds that account and adds them
 * linked to it. Anyone with an account reads "Nathan Haig (@natehaig)".
 *
 * On focus it lists everyone: Friends first, then the rest by who you played
 * last. About six show at a time and the others scroll.
 *
 * Battleplan uses it multi-select for a battle's opponents. With `single`, it
 * holds at most one person (BattleBench's painter): the input hides once
 * someone is picked.
 */

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import CloseCircle from '../icons/CloseCircle';
import UserRounded from '../icons/UserRounded';
import { lookupOpponentHandle, type HandleLookup, type Opponent, type SelectedOpponent } from '../hooks/useOpponents';
import { personLabel, sameName, typedHandle } from '../lib/opponentNames';

const pick = (o: Opponent): SelectedOpponent =>
  ({ id: o.id, name: o.name, linkedUserId: o.linkedUserId ?? null, handle: o.handle ?? null });

const byRecency = (a: Opponent, b: Opponent) => (b.lastPlayed ?? '').localeCompare(a.lastPlayed ?? '');

const ROW = 'w-full flex items-center gap-2 px-3 py-2 text-sm font-body text-white hover:bg-neutral-700 text-left';

export function OpponentPicker({
  value, onChange, options, label = 'Opponents', placeholder = 'Name or @username…', helperText,
  single = false, lookup = lookupOpponentHandle,
}: {
  value:        SelectedOpponent[];
  onChange:     (v: SelectedOpponent[]) => void;
  options:      Opponent[];
  label?:       string;
  placeholder?: string;
  helperText?:  string;
  /** Hold at most one person. */
  single?:      boolean;
  /** Finds the account behind a typed @username. The gallery passes a fake. */
  lookup?:      (handle: string) => Promise<HandleLookup>;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const isChosen = (o: { name: string; linkedUserId?: string | null }) =>
    value.some(v => sameName(v.name, o.name) || (!!o.linkedUserId && v.linkedUserId === o.linkedUserId));

  const q       = query.trim().toLowerCase();
  const free    = options.filter(o => !isChosen(o));
  const found   = q ? free.filter(o => personLabel(o).toLowerCase().includes(q)) : free;
  const others  = found.filter(o => !o.isFriend);
  const matches = [
    ...found.filter(o => o.isFriend),
    ...(q ? others : [...others].sort(byRecency)),
  ];
  const exact   = options.find(o => sameName(o.name, query) || (!!o.handle && `@${o.handle.toLowerCase()}` === q));
  // An "@" always means an account, so it's never offered as a plain name.
  const canCreate = q.length > 0 && !q.startsWith('@') && !exact && !isChosen({ name: query });
  const full = single && value.length > 0;

  // A whole @username that isn't already in the list is looked up, after a pause.
  const handle = exact ? null : typedHandle(query);
  const [looked, setLooked] = useState<{ handle: string; result: HandleLookup | 'failed' } | null>(null);
  useEffect(() => {
    if (!handle) return;
    let cancelled = false;
    const t = setTimeout(() => {
      lookup(handle)
        .then(result => { if (!cancelled) setLooked({ handle, result }); })
        .catch(() => { if (!cancelled) setLooked({ handle, result: 'failed' }); });
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [handle, lookup]);

  const answer = handle && looked?.handle === handle ? looked.result : null;
  const account: SelectedOpponent | null = answer && answer !== 'failed' && answer.kind === 'found'
    ? { id: null, name: `@${answer.handle}`, linkedUserId: answer.userId, handle: answer.handle }
    : null;
  const lookupNote =
    !handle                  ? null :
    answer === null          ? 'Looking…' :
    answer === 'failed'      ? 'Couldn’t look that username up. Try again.' :
    answer.kind === 'self'   ? 'That’s you.' :
    answer.kind === 'none'   ? `No one goes by @${handle}.` :
    account && isChosen(account) ? 'Already added.' : null;

  const add = (item: SelectedOpponent) => {
    if (!isChosen(item)) onChange(single ? [item] : [...value, item]);
    setQuery('');
    setOpen(false);
    if (!single) inputRef.current?.focus();
  };
  const removeAt = (i: number) => onChange(value.filter((_, idx) => idx !== i));

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && query.trim()) {
      e.preventDefault();
      if (exact) add(pick(exact));
      else if (account) add(account);
      else if (canCreate) add({ id: null, name: query.trim() });
    } else if (e.key === 'Backspace' && !query && value.length) {
      removeAt(value.length - 1);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <label className="block text-sm font-medium font-body text-white">{label}</label>

      <div className="relative">
      <div
        className="flex flex-wrap gap-1.5 items-center w-full px-2.5 py-2 rounded-lg bg-neutral-700 border border-neutral-600 focus-within:border-primary-500 cursor-text"
        onClick={() => inputRef.current?.focus()}
      >
        {value.map((v, i) => (
          <span
            key={`${v.id ?? 'new'}-${v.name}-${i}`}
            className={`inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full text-sm font-body ${v.id || v.linkedUserId ? 'bg-neutral-600 text-white' : 'bg-primary-600/30 text-primary-200 border border-primary-500/50'}`}
          >
            {personLabel(v)}
            {!v.id && !v.linkedUserId && <span className="text-[10px] uppercase tracking-wide opacity-70">new</span>}
            <button type="button" aria-label={`Remove ${v.name}`} onClick={e => { e.stopPropagation(); removeAt(i); }} className="text-neutral-300 hover:text-white">
              <CloseCircle className="w-4 h-4" />
            </button>
          </span>
        ))}
        {!full && <input
          ref={inputRef}
          type="text"
          aria-label={label}
          autoCapitalize="words"
          value={query}
          onChange={e => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
          placeholder={value.length ? '' : placeholder}
          className="flex-1 min-w-[8rem] bg-transparent outline-none font-body text-sm text-white placeholder-neutral-400 py-0.5"
        />}
      </div>

      {open && !full && (matches.length > 0 || canCreate || handle) && (
        // Pressing the list, its scrollbar included, mustn't blur the input: that closes it.
        <div onMouseDown={e => e.preventDefault()} className="absolute top-full left-0 right-0 mt-1 z-20 rounded-lg bg-neutral-800 border border-neutral-700 shadow-xl overflow-hidden max-h-56 overflow-y-auto">
          {matches.map(o => (
            <button
              key={o.id ?? `friend-${o.linkedUserId}`}
              type="button"
              onMouseDown={e => { e.preventDefault(); add(pick(o)); }}
              className={ROW}
            >
              <UserRounded className="w-4 h-4 shrink-0 text-neutral-400" />
              <span className="truncate">{personLabel(o)}</span>
              {o.isFriend && <span className="ml-auto text-[10px] uppercase tracking-wide text-primary-300">Friend</span>}
            </button>
          ))}
          {account && !isChosen(account) && (
            <button type="button" onMouseDown={e => { e.preventDefault(); add(account); }} className={ROW}>
              <UserRounded className="w-4 h-4 shrink-0 text-neutral-400" /> {account.name}
            </button>
          )}
          {lookupNote && <p className="px-3 py-2 text-sm font-body text-neutral-400">{lookupNote}</p>}
          {canCreate && (
            <button
              type="button"
              onMouseDown={e => { e.preventDefault(); add({ id: null, name: query.trim() }); }}
              className="w-full flex items-center gap-2 px-3 py-2 text-sm font-body text-primary-300 hover:bg-neutral-700 text-left border-t border-neutral-700"
            >
              Create “{query.trim()}”
            </button>
          )}
        </div>
      )}
      </div>

      {/* Typed but never added: offer it, or the name is lost when the form saves. */}
      {!open && !full && canCreate && (
        <button
          type="button"
          onClick={() => add({ id: null, name: query.trim() })}
          className="self-start font-body text-sm text-primary-300 hover:text-primary-200"
        >
          Add “{query.trim()}”
        </button>
      )}

      {helperText && <p className="font-body text-sm text-neutral-400">{helperText}</p>}
    </div>
  );
}
