/**
 * useAnchoredPanel.ts — where to put a floating panel under (or over) a trigger.
 *
 * For the pickers whose panel is portaled to document.body so that no overflow
 * ancestor — a modal body, a scrolling column — can clip it. The geometry is in
 * viewport coordinates, for a position:fixed panel: anchored to the trigger's
 * left edge and width, opening downward, flipping above when there is not room
 * below, and taking whatever height is going so a tall viewport shows a long
 * list rather than a squashed one. Re-placed on scroll (captured, so a modal
 * body's own scroll counts) and on resize.
 *
 * Returns null while closed. Shared by SearchSelect and MultiSelectDropdown
 * (2026-12-14, when the Edit User modal was found cropping the latter's list);
 * Dropdown carries an older sibling of this for a menu that is not the
 * trigger's width.
 */

import { useLayoutEffect, useState } from 'react';
import type { CSSProperties, RefObject } from 'react';

/** Panel geometry, in viewport coordinates (the panel is position:fixed). */
export interface PanelPos {
  left:      number;
  width:     number;
  maxHeight: number;
  top?:      number;
  bottom?:   number;
}

/** Never squeeze the panel below this; flip it above the trigger instead. */
const MIN_PANEL_H = 180;
const GAP         = 4;   // breathing room between trigger and panel
const EDGE        = 8;   // keep the panel off the viewport edge

export function useAnchoredPanel(
  open: boolean,
  triggerRef: RefObject<HTMLElement | null>,
): PanelPos | null {
  const [pos, setPos] = useState<PanelPos | null>(null);

  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }

    const place = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const r = trigger.getBoundingClientRect();

      const below = window.innerHeight - r.bottom - GAP - EDGE;
      const above = r.top - GAP - EDGE;
      const flip  = below < MIN_PANEL_H && above > below;

      setPos({
        left:      r.left,
        width:     r.width,
        maxHeight: Math.max(MIN_PANEL_H, flip ? above : below),
        ...(flip
          ? { bottom: window.innerHeight - r.top + GAP }
          : { top: r.bottom + GAP }),
      });
    };

    place();
    // `true` so this also fires for scrolls inside a modal body, not just the page.
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, triggerRef]);

  return pos;
}

/** The inline style a fixed panel needs from its PanelPos. */
export function panelStyle(pos: PanelPos): CSSProperties {
  return {
    left:      pos.left,
    width:     pos.width,
    maxHeight: pos.maxHeight,
    ...(pos.top    !== undefined ? { top: pos.top }       : {}),
    ...(pos.bottom !== undefined ? { bottom: pos.bottom } : {}),
  };
}
