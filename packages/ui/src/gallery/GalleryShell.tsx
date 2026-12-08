/**
 * GalleryShell.tsx — Shared chrome for every app's component gallery
 *
 * Each app mounts its own /gallery route, but they all share this shell so the
 * four galleries look and navigate the same. An app supplies its PAGES — each
 * a slug, a label and the sections that belong on it — and the sections
 * themselves as children; the shell supplies the sidebar, the header, the
 * routing between pages and the layout.
 *
 * The gallery is split into pages because one page of everything stopped
 * being reviewable (Chris, 2026-12-08). A page is a sub-route —
 * /gallery/controls, /gallery/forms — and the sidebar lists the pages with
 * the open page's sections beneath it as anchor links. The app's own pages
 * come first, then the shared ones.
 *
 * Typical use:
 *
 *   <Route path="/gallery/:page?" element={<ComponentGallery />} />
 *
 *   <GalleryShell appName="BattlePlan" pages={[...LOCAL_PAGES, ...SHARED_GALLERY_PAGES]}>
 *     <SharedGallerySections />
 *     <GallerySection id="nav-my-thing" title="My Thing">…</GallerySection>
 *   </GalleryShell>
 *
 * Every section is still rendered as one tree; the shell shows only the
 * sections whose id is in the open page's nav and hides the rest. So A
 * SECTION MUST BE IN SOME PAGE'S NAV TO APPEAR AT ALL — a section with an id
 * nobody lists is invisible, where before it merely had no sidebar link. A
 * variant group under a listed section ("Button / Outlined" under Buttons)
 * is a SUB-SECTION: its id is the parent's plus "--<something>"
 * (nav-buttons--outlined), it shows with its parent and needs no nav entry.
 * A section with no id at all is shown on every page.
 *
 * These pages are a development tool only — not a screen users will see.
 */

import React, { createContext, useContext, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Sidebar, { SidebarItem } from '../components/Sidebar';
import HR from '../components/HR';
import ListCheck from '../icons/ListCheck';
import Folder from '../icons/Folder';

// ── Which sections the open page shows ───────────────────────────────────────

/** Section ids (without the '#') on the open page; null means show everything. */
const GalleryPageContext = createContext<Set<string> | null>(null);

// ── GallerySection ────────────────────────────────────────────────────────────

/**
 * GallerySection — Wrapper for each component group
 *
 * Renders a labelled section with a divider, keeping the gallery
 * organised as the number of components grows. Inside a <GalleryShell> it
 * renders nothing when its id (or, for a sub-section, the id before the
 * "--") is not on the open page.
 *
 * Props:
 * - title:    Section heading (e.g. "Buttons", "Unit Cards")
 * - id:       Anchor target, so a sidebar item can link to it — and the key
 *             that puts it on a page
 * - children: Component previews to display inside the section
 */
export const GallerySection = ({
  title,
  id,
  children,
}: {
  title: string;
  id?: string;
  children: React.ReactNode;
}) => {
  const visible = useContext(GalleryPageContext);
  if (visible && id && !visible.has(id) && !visible.has(id.split('--')[0])) return null;

  return (
    <section id={id} className="mb-14">

      {/* Section title + divider */}
      <div className="flex items-center gap-4 mb-6">
        <h2 className="font-body text-xs font-semibold uppercase tracking-widest text-gray-400 dark:text-gray-500 whitespace-nowrap">
          {title}
        </h2>
        <div className="h-px bg-gray-200 dark:bg-gray-800 flex-1" />
      </div>

      {/* Component previews */}
      <div className="flex flex-wrap gap-4">
        {children}
      </div>

    </section>
  );
};

// ── GalleryNote ───────────────────────────────────────────────────────────────

/**
 * A caption inside a section — used for the "this demo is stubbed because…"
 * asides that most of the data-driven components need. Full width so it always
 * sits on its own line inside the section's flex-wrap row.
 */
export const GalleryNote = ({ children }: { children: React.ReactNode }) => (
  <p className="font-body text-xs text-gray-400 dark:text-gray-500 w-full">
    {children}
  </p>
);

// ── GalleryShell ──────────────────────────────────────────────────────────────

export interface GalleryNavItem {
  /** Anchor href, e.g. '#nav-buttons' — matches a GallerySection id */
  href: string;
  label: string;
  icon?: React.ReactNode;
}

/** One page of the gallery: a sub-route holding a group of sections. */
export interface GalleryPage {
  /** The URL segment, e.g. 'controls' → /gallery/controls. Unique across the app's pages. */
  slug: string;
  label: string;
  /** Shown in the sidebar beside the label. A generic one is used when omitted. */
  icon?: React.ReactNode;
  /** The sections on this page, in render order. Their hrefs name the GallerySection ids shown. */
  nav: GalleryNavItem[];
}

export interface GalleryShellProps {
  /** Shown in the subtitle, e.g. "BattleCards" */
  appName: string;
  /** The pages, in sidebar order. The first is the one /gallery opens on. */
  pages: GalleryPage[];
  /** Where "← Back to app" points. Defaults to '/'. */
  backTo?: string;
  /** The route the pages hang off. Defaults to '/gallery'. */
  basePath?: string;
  children: React.ReactNode;
}

const GalleryShell = ({ appName, pages, backTo = '/', basePath = '/gallery', children }: GalleryShellProps) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();
  // The route is /gallery/:page? — an unknown or missing page opens the first.
  const { page: slug } = useParams<{ page?: string }>();
  const current = pages.find(p => p.slug === slug) ?? pages[0];
  const visible = new Set(current.nav.map(item => item.href.replace(/^#/, '')));
  const hrefOf = (p: GalleryPage) => `${basePath}/${p.slug}`;

  return (
    // The gallery uses Tailwind's light/dark bg so components are previewed
    // against the correct background colour in both modes.
    <div className="min-h-screen bg-white dark:bg-gray-950">

      {/* ── Gallery navigation sidebar ──────────────────────────────────
          One row per page; the open page lists its sections beneath it as
          anchor links. On desktop it is always visible; on mobile it slides
          in when sidebarOpen=true (toggled by the hamburger button below).
      ────────────────────────────────────────────────────────────────── */}
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} title={appName}>
        {pages.map(p => {
          const open = p.slug === current.slug;
          return (
            <React.Fragment key={p.slug}>
              <SidebarItem
                href={hrefOf(p)}
                icon={p.icon ?? <Folder className="w-5 h-5" />}
                label={p.label}
                active={open}
                onClick={e => {
                  // A router navigation, not a page load — the demos keep their state.
                  e.preventDefault();
                  navigate(hrefOf(p));
                  setSidebarOpen(false);
                  window.scrollTo({ top: 0 });
                }}
              />
              {open && (
                <div className="ml-5 pl-2 mb-2 border-l border-gray-200 dark:border-gray-800">
                  {p.nav.map(item => (
                    <a
                      key={item.href}
                      href={item.href}
                      onClick={() => setSidebarOpen(false)}
                      className="flex items-center gap-2 px-2 py-1.5 rounded-lg font-body text-xs
                                 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
                    >
                      <span className="shrink-0 [&>svg]:w-4 [&>svg]:h-4">{item.icon}</span>
                      <span className="truncate">{item.label}</span>
                    </a>
                  ))}
                </div>
              )}
            </React.Fragment>
          );
        })}
      </Sidebar>

      {/* ── Main content — offset on desktop to clear the sidebar ──────── */}
      <div className="sm:ml-64 px-10 py-12">

        {/* ── Page header ────────────────────────────────────────────── */}
        <div className="mb-2 flex items-center gap-3">

          {/* Hamburger — mobile only */}
          <button
            className="sm:hidden shrink-0 p-1.5 rounded-lg
                       text-gray-500 dark:text-gray-400
                       hover:bg-gray-100 dark:hover:bg-gray-800"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation"
          >
            <ListCheck className="w-5 h-5" />
          </button>

          <div>
            <h1 className="font-heading text-3xl font-bold text-gray-900 dark:text-white">
              {current.label}
            </h1>
            <p className="font-body text-sm text-gray-500 dark:text-gray-400 mt-1">
              Component Gallery — a reference for every UI component used in {appName}.
            </p>
          </div>

        </div>
        <Link to={backTo} className="font-body text-xs text-blue-500 hover:underline">
          ← Back to app
        </Link>

        <HR variant="default" />

        <GalleryPageContext.Provider value={visible}>
          {children}
        </GalleryPageContext.Provider>

      </div>
    </div>
  );
};

export default GalleryShell;
