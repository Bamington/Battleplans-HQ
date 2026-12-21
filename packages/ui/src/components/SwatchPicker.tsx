/**
 * SwatchPicker.tsx — pick one colour from a row of swatches.
 *
 * Round swatches that wrap, with the chosen one ringed and its name written
 * underneath. Built for BattlePack's event colours, where the choice is LIVE:
 * the page takes the colour the moment a swatch is pressed, so there is no
 * Save — `onChange` fires on every press and the caller applies and stores it.
 *
 * A radio group, like a row of PickerTiles: one choice, arrow keys move it.
 *
 * USAGE:
 *   <SwatchPicker
 *     label="Colour"
 *     options={[{ key: 'green', name: 'Battlepack Green', color: '#22c55e' }, …]}
 *     value={pack.theme_color ?? 'green'}
 *     onChange={key => save({ theme_color: key })}
 *   />
 */

import { useRef, type KeyboardEvent } from 'react';

export interface SwatchOption {
  key: string;
  /** Written under the row when chosen, and the swatch's accessible name. */
  name: string;
  /** Any CSS colour. */
  color: string;
}

export interface SwatchPickerProps {
  options: readonly SwatchOption[];
  value: string;
  onChange: (key: string) => void;
  /** The group's accessible name — and a visible label above it, unless `hideLabel`. */
  label: string;
  hideLabel?: boolean;
  disabled?: boolean;
  className?: string;
}

const SwatchPicker = ({
  options,
  value,
  onChange,
  label,
  hideLabel = false,
  disabled = false,
  className = '',
}: SwatchPickerProps) => {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const chosen = options.find(o => o.key === value);
  const chosenIndex = Math.max(0, options.findIndex(o => o.key === value));

  // Arrow keys move the choice, as in any radio group — and here that means
  // the page re-colours as you go, which is the point of a live picker.
  const onKeyDown = (e: KeyboardEvent, i: number) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + options.length) % options.length;
    refs.current[next]?.focus();
    onChange(options[next].key);
  };

  return (
    <div className={['flex flex-col gap-2', className].filter(Boolean).join(' ')}>
      {!hideLabel && (
        <span className="font-body text-sm font-medium text-gray-300">{label}</span>
      )}

      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2.5">
        {options.map((o, i) => {
          const selected = o.key === value;
          return (
            <button
              key={o.key}
              ref={el => { refs.current[i] = el; }}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={o.name}
              title={o.name}
              disabled={disabled}
              tabIndex={i === chosenIndex ? 0 : -1}
              onClick={() => onChange(o.key)}
              onKeyDown={e => onKeyDown(e, i)}
              className={[
                'w-9 h-9 rounded-full border border-black/30 transition-shadow',
                'ring-offset-2 ring-offset-gray-900 outline-none',
                selected ? 'ring-2 ring-white' : 'hover:ring-2 hover:ring-gray-500 focus-visible:ring-2 focus-visible:ring-gray-400',
                disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer',
              ].join(' ')}
              style={{ backgroundColor: o.color }}
            />
          );
        })}
      </div>

      <span className="font-body text-xs text-gray-400" aria-live="polite">
        {chosen?.name ?? '\u00a0'}
      </span>
    </div>
  );
};

export default SwatchPicker;
