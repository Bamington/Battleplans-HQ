/**
 * useGlidingHighlight — slides a segmented control's highlight to the new choice.
 *
 * The highlight is an ordinary element INSIDE the active button, positioned by
 * CSS alone. Nothing is measured while the control is at rest, so there is
 * nothing to go stale when labels, fonts or widths change. Only on a change of
 * choice are the two buttons compared, and the highlight animated from the old
 * one's box to its own.
 *
 * USAGE:
 *   const { itemRef, highlightRef } = useGlidingHighlight(activeId);
 *   <div className="isolate">                       // keeps -z-10 inside the control
 *     <button ref={itemRef('a')} className="relative">
 *       {activeId === 'a' && <span ref={highlightRef} className="absolute inset-0 -z-10 …" />}
 *       Label
 *     </button>
 *   </div>
 *
 * The buttons must be `relative` with no z-index of their own, or the highlight
 * is trapped in one button's layer and passes over its neighbours' labels.
 */

import { useCallback, useLayoutEffect, useRef } from 'react';

const GLIDE_MS = 220;

export function useGlidingHighlight(activeId: string) {
  const items        = useRef(new Map<string, HTMLElement>());
  const highlightRef = useRef<HTMLSpanElement>(null);
  const previousId   = useRef(activeId);

  const itemRef = useCallback((id: string) => (el: HTMLElement | null) => {
    if (el) items.current.set(id, el);
    else    items.current.delete(id);
  }, []);

  useLayoutEffect(() => {
    const from = items.current.get(previousId.current);
    const to   = items.current.get(activeId);
    previousId.current = activeId;

    const highlight = highlightRef.current;
    if (!from || !to || from === to || !highlight) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    // Hidden (a tab bar swapped for a dropdown on a phone): no box to slide from.
    if (from.offsetWidth === 0 || to.offsetWidth === 0) return;

    const dx = from.offsetLeft - to.offsetLeft;
    const dy = from.offsetTop  - to.offsetTop;   // tab rows can wrap
    const animation = highlight.animate?.(
      [
        { transform: `translate(${dx}px, ${dy}px)`, width: `${from.offsetWidth}px` },
        { transform: 'none',                        width: `${to.offsetWidth}px` },
      ],
      { duration: GLIDE_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
    return () => animation?.cancel();
  }, [activeId]);

  return { itemRef, highlightRef };
}
