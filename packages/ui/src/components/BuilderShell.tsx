/**
 * BuilderShell.tsx — Outer 3-column layout for every builder page.
 *
 * Shared chrome for the editor pages that put a list on the left, a document or
 * viewport in the middle, and a form on the right — BattleCards' card builders
 * and BattlePack's pack editor:
 *   - Full-height column wrapper with the gray-950 page background.
 *   - Slot for the Navbar (always rendered).
 *   - Slot for an optional sub-bar directly below the navbar (EditSubnav,
 *     PlaySubnav, etc.).
 *   - A flex-row body containing optional left/right `<aside>` panels and a
 *     centre `<main>`-like region. The asides apply the responsive
 *     show/hide + ordering classes that all the current builders use.
 *   - At lg+ the RIGHT aside can be dragged wider by its left edge (the
 *     handle; double-click puts it back, arrow keys nudge it) and the width
 *     is kept in localStorage, so every editor on an origin shares one
 *     choice. The left aside stays its fixed width: a list gains nothing from
 *     being wider, a form does. `rightPanelResizable={false}` pins it.
 *   - Slot at the end for modal portals.
 *
 * The shell is intentionally a slot-based component — page-specific concerns
 * (Navbar children, which subnav to render, what's in each panel, which
 * modals are mounted) stay with the page. The shell only owns the layout.
 *
 * The centre is a plain slot rather than a component, because the two consumers
 * share nothing there: BattleCards mounts its own <CenterViewport> (a logo strip
 * over a card carousel), BattlePack mounts a scrolling document.
 *
 * USAGE:
 *   <BuilderShell
 *     navbar={<AppNavbar>{...}</AppNavbar>}
 *     topBar={<EditSubnav className="lg:hidden" {...} />}
 *     leftPanel={<ListPanel {...}>{listBody}</ListPanel>}
 *     leftPanelOpen={listOpen}
 *     center={<CenterViewport logo={<img .../>} {...}>{carousel}</CenterViewport>}
 *     rightPanel={<EditorPanel title="Edit Card">{editorBody}</EditorPanel>}
 *     rightPanelOpen={editorOpen}
 *     modals={<>{photoModal}{deleteConfirmModal}{...}</>}
 *   />
 */

import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';

/** How the right aside may be resized at lg+. */
export interface PanelResize {
  /** localStorage key the chosen width is kept under. Storage is per origin, so one per app. */
  storageKey?: string;
  /** Narrowest the panel goes, px. The default is the fixed width every form was designed for. */
  min?: number;
  /** Widest the panel goes, px — also capped so the centre keeps CENTRE_MIN. */
  max?: number;
  /** Width before anyone has dragged, and what a double-click returns to. */
  initial?: number;
}

const RESIZE_DEFAULTS: Required<PanelResize> = {
  storageKey: 'builder:right-panel-width',
  min: 256,
  max: 640,
  initial: 256,
};
/** The left aside's fixed width (lg:w-64) and the least the centre keeps. */
const LEFT_WIDTH = 256;
const CENTRE_MIN = 360;

const readStoredWidth = (r: Required<PanelResize>) => {
  try {
    const raw = window.localStorage.getItem(r.storageKey);
    const n = raw == null ? NaN : Number(raw);
    return Number.isFinite(n) ? n : r.initial;
  } catch {
    return r.initial;
  }
};

/** Within the panel's own limits AND what the viewport has room for. */
const clampWidth = (w: number, r: Required<PanelResize>) => {
  const room = typeof window === 'undefined' ? r.max : window.innerWidth - LEFT_WIDTH - CENTRE_MIN;
  return Math.round(Math.max(r.min, Math.min(r.max, room, w)));
};

export interface BuilderShellProps {
  /** Top navbar — always rendered. Pass an already-configured <AppNavbar> element. */
  navbar: ReactNode;
  /** Optional sub-bar below the navbar (EditSubnav, PlaySubnav, etc.). */
  topBar?: ReactNode;

  /** Content of the left aside (typically a <ListPanel>). Omit to hide. */
  leftPanel?: ReactNode;
  /** Mobile slide-in state for the left aside. Ignored at lg+ where the aside is always visible. */
  leftPanelOpen?: boolean;

  /** Centre region content (e.g. BattleCards' <CenterViewport>, BattlePack's document). */
  center: ReactNode;

  /** Content of the right aside (typically an <EditorPanel>). Omit to hide. */
  rightPanel?: ReactNode;
  /** Mobile slide-in state for the right aside. Ignored at lg+ where the aside is always visible. */
  rightPanelOpen?: boolean;
  /** Whether the right aside can be dragged wider at lg+. On by default; pass
   *  `false` to pin it at the fixed width, or a PanelResize to change the
   *  limits or the storage key (the gallery does, so playing there does not
   *  move the real editor). */
  rightPanelResizable?: boolean | PanelResize;

  /** Fires when the responsive drawer backdrop is tapped. Should close both
   *  panels. Ignored at lg+ where the panels are always-visible columns. */
  onClosePanels?: () => void;

  /** Modal portals — rendered as the last child of the page wrapper. */
  modals?: ReactNode;
  /**
   * Inline style for everything below the navbar and top bar — the panels and
   * the centre. BattlePack sets an event's `--color-primary-*` scale here, so
   * the builder takes the event's colour while the app's navbar keeps its own.
   */
  bodyStyle?: CSSProperties;
}

// Below lg the aside is a bottom drawer: fixed to the viewport bottom, sliding
// up over the content and scrolling internally. Its height snaps between "half"
// (50dvh, the default) and "full" (up to the header) and it can be dragged
// closed — see DrawerAside. At lg+ it reverts to the always-visible in-flow
// side column (`lg:static` makes the drawer offsets / max-height inert, and the
// inline drag styles are only applied below lg).
// The drawer's height (`--drawer-h`) and vertical offset (`--drawer-y`) are fed
// in as CSS custom properties from the drag/snap state. They're consumed via
// arbitrary `[max-height:…]` / `[transform:…]` utilities below lg only — at lg+
// the `lg:` utilities set `max-height`/`transform` to their column values
// directly, so the inline custom properties are simply never read. This keeps
// the desktop layout immune to the inline drag styles (which would otherwise
// win over `lg:` classes by specificity).
const DRAWER_BASE =
  'fixed inset-x-0 bottom-0 z-50 flex flex-col ' +
  'bg-gray-900 rounded-t-2xl shadow-2xl overflow-hidden ' +
  '[max-height:var(--drawer-h)] [transform:translateY(var(--drawer-y))] ' +
  'lg:z-auto lg:[width:var(--aside-w,16rem)] lg:shrink-0 lg:max-h-none lg:[transform:none] ' +
  'lg:rounded-none lg:shadow-none lg:transition-none';

// The width at lg+ is `--aside-w`, 16rem unless the aside sets it — only the
// resizable right one does. The right aside is `lg:relative` rather than
// static so its resize handle can sit on its edge.
const LEFT_DRAWER  = `${DRAWER_BASE} lg:static lg:order-1 lg:border-r lg:border-gray-700`;
const RIGHT_DRAWER = `${DRAWER_BASE} lg:relative lg:order-3 lg:border-l lg:border-gray-700`;

type DrawerSnap = 'half' | 'full';
interface DragState { maxH: number; translate: number }

/**
 * DrawerAside — one builder side panel. Below lg it's a draggable bottom sheet
 * with three rest positions — full (up to the header), half (the default), and
 * closed. On release it snaps to whichever the handle was let go nearest to, so
 * e.g. from full a downward drag lands on half or dismisses depending on how
 * far it was pulled. At lg+ it's the plain in-flow side column (drag
 * styles/handlers are inert).
 */
const DrawerAside = ({
  className,
  open,
  onClose,
  resize = null,
  children,
}: {
  className: string;
  open: boolean;
  onClose: () => void;
  /** Set on the right aside when it may be dragged wider (lg+ only). */
  resize?: Required<PanelResize> | null;
  children: ReactNode;
}) => {
  const asideRef = useRef<HTMLElement>(null);
  const [snap, setSnap] = useState<DrawerSnap>('half');
  const [drag, setDrag] = useState<DragState | null>(null);
  const metrics   = useRef({ avail: 0, half: 0 });
  const dragStart = useRef<{ y: number; base: number } | null>(null);

  // ── Width at lg+ ──────────────────────────────────────────────────────────
  // Dragging the left edge sets the width live; letting go stores it. The
  // stored number is re-clamped on every read, so a width chosen on a wide
  // screen never pushes the centre off a narrow one.
  const [width, setWidth] = useState(() => (resize ? clampWidth(readStoredWidth(resize), resize) : 0));
  const [resizing, setResizing] = useState(false);
  const resizeStart = useRef<{ x: number; w: number } | null>(null);

  const commitWidth = (w: number) => {
    if (!resize) return;
    const next = clampWidth(w, resize);
    setWidth(next);
    try { window.localStorage.setItem(resize.storageKey, String(next)); } catch { /* private mode: lasts the session */ }
  };

  useEffect(() => {
    if (!resize) return;
    const onWindowResize = () => setWidth(w => clampWidth(w, resize));
    window.addEventListener('resize', onWindowResize);
    return () => window.removeEventListener('resize', onWindowResize);
  }, [resize]);

  // While dragging, the whole page shows the resize cursor and selects nothing,
  // or a fast drag across the document highlights half of it.
  useEffect(() => {
    if (!resizing) return;
    const prev = { cursor: document.body.style.cursor, userSelect: document.body.style.userSelect };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    return () => { document.body.style.cursor = prev.cursor; document.body.style.userSelect = prev.userSelect; };
  }, [resizing]);

  const onResizeDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!resize || e.button !== 0) return;
    resizeStart.current = { x: e.clientX, w: width };
    setResizing(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  };
  // The edge moves with the pointer: left grows the panel, right shrinks it.
  const widthAt = (clientX: number) => resizeStart.current!.w + (resizeStart.current!.x - clientX);
  const onResizeMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!resizeStart.current || !resize) return;
    setWidth(clampWidth(widthAt(e.clientX), resize));
  };
  const onResizeUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!resizeStart.current) return;
    const final = widthAt(e.clientX);
    resizeStart.current = null;
    setResizing(false);
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    commitWidth(final);
  };
  const onResizeKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!resize) return;
    const step = e.shiftKey ? 64 : 16;
    if      (e.key === 'ArrowLeft')  commitWidth(width + step);
    else if (e.key === 'ArrowRight') commitWidth(width - step);
    else if (e.key === 'Home')       commitWidth(resize.min);
    else if (e.key === 'End')        commitWidth(resize.max);
    else return;
    e.preventDefault();
  };

  // Every fresh open (or close) resets the sheet back to the half snap.
  useEffect(() => { setSnap('half'); setDrag(null); }, [open]);

  // Measure the space between the header (this aside's in-flow parent, which
  // starts below the navbar/subnav) and the viewport bottom → the "full" height.
  const measure = () => {
    const parentTop = asideRef.current?.parentElement?.getBoundingClientRect().top ?? 0;
    const avail = Math.max(0, window.innerHeight - parentTop);
    const half  = Math.min(avail, Math.round(window.innerHeight * 0.5));
    metrics.current = { avail, half };
    return metrics.current;
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    // The handle is `lg:hidden`, so this can only fire below lg (drawer mode).
    if (!open) return;
    const { avail, half } = measure();
    const base = snap === 'full' ? avail : half;
    dragStart.current = { y: e.clientY, base };
    setDrag({ maxH: base, translate: 0 });
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    if (!dragStart.current) return;
    const dy = e.clientY - dragStart.current.y;
    const { avail } = metrics.current;
    const base = dragStart.current.base;
    // Drag up grows the sheet toward the header; drag down slides it toward close.
    if (dy <= 0) setDrag({ maxH: Math.min(avail, base - dy), translate: 0 });
    else         setDrag({ maxH: base, translate: Math.min(dy, base) });
  };

  const onPointerUp = (e: ReactPointerEvent) => {
    if (!dragStart.current) return;
    const dy = e.clientY - dragStart.current.y;
    const { avail, half } = metrics.current;
    const base = dragStart.current.base;
    dragStart.current = null;
    setDrag(null);
    e.currentTarget.releasePointerCapture?.(e.pointerId);

    // Snap to whichever rest height the handle was released nearest to. The
    // released height is the same whether the drag grew the sheet (up) or slid
    // it down: base − dy, clamped to [0, full].
    const releasedH = Math.max(0, Math.min(avail, base - dy));
    if (releasedH >= (half + avail) / 2) {
      setSnap('full');                     // nearest to full → expand to header
    } else if (releasedH >= half / 2) {
      setSnap('half');                     // nearest to half → original size
    } else {
      onClose();                           // nearest to closed → dismiss
      setSnap('half');                     // reset so the next open starts at half
    }
  };

  // Feed the drawer geometry in as CSS custom properties (see DRAWER_BASE).
  // These are always safe to set: at lg+ the `lg:` utilities override
  // max-height/transform directly, so the vars are never read there.
  const drawerY = drag ? `${drag.translate}px` : open ? '0px' : '100%';
  const drawerH = drag
    ? `${drag.maxH}px`
    : open && snap === 'full' && metrics.current.avail
      ? `${metrics.current.avail}px`
      : '50dvh';
  const style = {
    '--drawer-y': drawerY,
    '--drawer-h': drawerH,
    ...(resize ? { '--aside-w': `${width}px` } : {}),
  } as CSSProperties;

  // Follow the finger instantly while dragging; animate the snap on release.
  const transition = drag
    ? 'transition-none'
    : 'transition-[transform,max-height] duration-300 ease-out lg:transition-none';

  return (
    <aside ref={asideRef} className={`${className} ${transition}`} style={style}>
      {/* Resize handle on the left edge (lg+ only): an 8px strip over the
          panel's own padding, lit while hovered, focused or dragged. */}
      {resize && (
        <div
          className={`hidden lg:block absolute inset-y-0 left-0 z-10 w-2 cursor-col-resize touch-none outline-none hover:bg-primary-500/30 focus-visible:bg-primary-500/40 ${
            resizing ? 'bg-primary-500/50' : ''
          }`}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize panel"
          aria-valuemin={resize.min}
          aria-valuemax={resize.max}
          aria-valuenow={width}
          tabIndex={0}
          title="Drag to resize. Double-click to reset."
          onPointerDown={onResizeDown}
          onPointerMove={onResizeMove}
          onPointerUp={onResizeUp}
          onPointerCancel={onResizeUp}
          onDoubleClick={() => commitWidth(resize.initial)}
          onKeyDown={onResizeKey}
        />
      )}
      {/* Grab handle — drag up to expand, down to dismiss (< lg only). */}
      <div
        className="lg:hidden shrink-0 flex justify-center pt-4 pb-2 touch-none cursor-grab active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="separator"
        aria-label="Drag to resize or dismiss panel"
      >
        <div className="h-1 w-10 rounded-full bg-gray-600" />
      </div>
      {children}
    </aside>
  );
};

const BuilderShell = ({
  navbar,
  topBar,
  leftPanel,
  leftPanelOpen = false,
  center,
  rightPanel,
  rightPanelOpen = false,
  rightPanelResizable = true,
  onClosePanels,
  modals,
  bodyStyle,
}: BuilderShellProps) => {
  const anyPanelOpen = leftPanelOpen || rightPanelOpen;
  const closePanels = onClosePanels ?? (() => {});
  const rightResize: Required<PanelResize> | null =
    rightPanelResizable === false
      ? null
      : { ...RESIZE_DEFAULTS, ...(typeof rightPanelResizable === 'object' ? rightPanelResizable : {}) };

  return (
    <div className="flex flex-col h-dvh bg-gray-950 overflow-hidden">
      {navbar}
      {topBar}

      <div className="flex flex-col md:flex-row flex-1 overflow-hidden" style={bodyStyle}>
        {leftPanel != null && (
          <DrawerAside className={LEFT_DRAWER} open={leftPanelOpen} onClose={closePanels}>
            {leftPanel}
          </DrawerAside>
        )}

        {center}

        {rightPanel != null && (
          <DrawerAside className={RIGHT_DRAWER} open={rightPanelOpen} onClose={closePanels} resize={rightResize}>
            {rightPanel}
          </DrawerAside>
        )}
      </div>

      {/* Tap-outside-to-close backdrop — drawer overlay only exists below lg. */}
      {anyPanelOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={onClosePanels}
          aria-hidden="true"
        />
      )}

      {modals}
    </div>
  );
};

export default BuilderShell;
