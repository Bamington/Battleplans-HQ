/**
 * scrollLock.ts — stops the page scrolling behind an overlay.
 *
 * Counted across every kind of overlay (Modal, Sheet, Lightbox), so closing a
 * dialog that was opened over a sheet doesn't free the page while the sheet is
 * still up. The last one out restores scrolling.
 */

let locks = 0;

/** Lock the page's scrolling. Returns the function that releases it. */
export function lockScroll(): () => void {
  locks += 1;
  document.body.style.overflow = 'hidden';
  let released = false;
  return () => {
    if (released) return;
    released = true;
    locks -= 1;
    if (locks === 0) document.body.style.overflow = '';
  };
}
