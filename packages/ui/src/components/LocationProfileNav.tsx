/**
 * LocationProfileNav.tsx — a store or club's own navigation: Home and its pages.
 *
 * Sits straight under the app's header on a profile (/@name) and on each of
 * its pages (/@name/<slug>), and stays at the top of the window as the reader
 * scrolls. Two rows:
 *
 *   The IDENTITY BAR — logo, name, tagline, and the profile's main actions.
 *     On the profile it is closed to begin with, because the profile's own
 *     card says all of that; once that card has scrolled away underneath
 *     (`anchor`), the bar opens in its place, so the club's name never leaves
 *     the screen. On a page there is no card, so it is simply always there
 *     (`pinned`).
 *
 *   The LINKS — "Home", then every public page in its admin's order, as ghost
 *     buttons with the current one marked. Below `md` there is no room for a
 *     row of them, so the same list is one dropdown in the same place.
 *
 * The bar opens DOWNWARD over the content rather than pushing it: the sticky
 * block takes a negative bottom margin equal to the bar's height as it opens,
 * so what the reader is looking at doesn't jump by the height of the bar.
 *
 * A location with no public pages has no links to show: on its profile this
 * renders nothing at all. On a page (a hidden one, say) it still renders, with
 * Home alone, since that is the way back.
 *
 * USAGE:
 *   <LocationProfileNav
 *     location={loc}
 *     tagline={content?.tagline}
 *     pages={pages}
 *     active="home"                  // or a page's slug
 *     homeHref={`/@${loc.slug}`}
 *     pageHref={slug => `/@${loc.slug}/${slug}`}
 *     anchor={nameRef}               // or `pinned` on a page
 *     actions={<Button>Join our Discord</Button>}
 *   />
 */

import { useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from './Button';
import Select from './Select';
import MapPin from '../icons/MapPin';
import UsersGroupRounded from '../icons/UsersGroupRounded';

type LocationKind = 'venue' | 'club' | 'space';

/**
 * A location's logo at any size. An uploaded one is drawn as it is: no backing
 * square, nothing cropped, so a transparent one sits straight on whatever is
 * behind it. Without one, an emoji or the kind's icon on a grey tile.
 */
export function LocationLogo({ icon, kind, size = 160, className = '' }: { icon: string | null; kind: LocationKind; size?: number; className?: string }) {
  if (icon?.startsWith('http')) {
    return <img src={icon} alt="" className={`rounded-lg object-contain shrink-0 ${className}`} style={{ width: size, height: size }} />;
  }
  return (
    <div
      className={`rounded-lg overflow-hidden bg-neutral-700 flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      {icon
        ? <span className="leading-none" style={{ fontSize: size * 0.45 }}>{icon}</span>
        : kind === 'club'
          ? <UsersGroupRounded className="w-[35%] h-[35%] text-neutral-400" />
          : <MapPin className="w-[35%] h-[35%] text-neutral-400" />}
    </div>
  );
}

export interface LocationProfileNavProps {
  location: { slug: string; name: string; kind: LocationKind; icon: string | null };
  tagline?: string | null;
  /** The location's public pages, in its admin's order. */
  pages: { slug: string; title: string }[];
  /** 'home', a page's slug, or null when the reader is on neither (a hidden page). */
  active: 'home' | (string & {}) | null;
  homeHref: string;
  pageHref: (slug: string) => string;
  /** The identity bar is always open. For a page, which has no profile card. */
  pinned?: boolean;
  /**
   * The profile card's name. The identity bar opens once this has scrolled
   * under the links, and closes when it comes back.
   */
  anchor?: RefObject<HTMLElement | null>;
  /** The profile's main actions, shown at the right of the identity bar from `md` up. */
  actions?: ReactNode;
  /**
   * Where the block sticks, as classes. The default sits under a header that
   * is itself sticky from `md` up (h-14) and scrolls away below that.
   */
  stickyClassName?: string;
}

/** Whether `anchor` has scrolled up past the bottom of the links row. */
function useScrolledUnder(anchor: RefObject<HTMLElement | null> | undefined, block: RefObject<HTMLElement | null>, links: RefObject<HTMLElement | null>): boolean {
  const [under, setUnder] = useState(false);
  useEffect(() => {
    if (!anchor) { setUnder(false); return; }
    const read = () => {
      const a = anchor.current, b = block.current, l = links.current;
      if (!a || !b || !l) return;
      // Measured from the block's top plus the links' height, NOT the block's
      // bottom: the bar opening must not move the line it opened at, or it
      // would flicker open and shut around it.
      const line = b.getBoundingClientRect().top + l.offsetHeight;
      setUnder(a.getBoundingClientRect().bottom <= line);
    };
    read();
    window.addEventListener('scroll', read, { passive: true });
    window.addEventListener('resize', read);
    return () => { window.removeEventListener('scroll', read); window.removeEventListener('resize', read); };
  }, [anchor, block, links]);
  return under;
}

export default function LocationProfileNav({
  location, tagline, pages, active, homeHref, pageHref, pinned = false, anchor, actions,
  stickyClassName = 'top-0 md:top-14',
}: LocationProfileNavProps) {
  const navigate = useNavigate();
  const blockRef = useRef<HTMLDivElement>(null);
  const linksRef = useRef<HTMLElement>(null);
  const scrolled = useScrolledUnder(pinned ? undefined : anchor, blockRef, linksRef);
  const open = pinned || scrolled;

  if (!pinned && pages.length === 0) return null;

  const items = [{ key: 'home', label: 'Home', href: homeHref }, ...pages.map(p => ({ key: p.slug, label: p.title, href: pageHref(p.slug) }))];

  /** An in-app address is a route change, not a page load. Anything else (a #hash in a demo) is left to the link. */
  const go = (href: string) => { if (href.startsWith('/')) navigate(href); else window.location.href = href; };
  const onLink = (href: string) => (e: MouseEvent) => {
    if (!href.startsWith('/') || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(href);
  };

  // The pieces of the bar arrive one after another as it opens. Pinned, there
  // is nothing to arrive from.
  const arrive = (hidden: string, delay: string) => pinned ? '' :
    `transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${delay} ${open ? 'opacity-100 translate-x-0 translate-y-0 scale-100' : `opacity-0 ${hidden}`}`;

  return (
    <div
      ref={blockRef}
      data-profile-nav
      className={[
        'sticky z-30 w-full', stickyClassName,
        // Opening covers the content beneath instead of pushing it down.
        pinned ? '' : 'transition-[margin] duration-300 ease-out motion-reduce:transition-none',
        !pinned && open ? '-mb-[52px] md:-mb-[76px]' : '',
      ].filter(Boolean).join(' ')}
    >
      <div
        aria-hidden={!open}
        className={[
          'bg-neutral-900 overflow-hidden',
          pinned ? '' : 'transition-[height] duration-300 ease-out motion-reduce:transition-none',
          open ? 'h-[52px] md:h-[76px]' : 'h-0',
        ].filter(Boolean).join(' ')}
      >
        <div className="h-[52px] md:h-[76px] px-3 flex items-center gap-3 md:gap-4">
          <a
            href={homeHref}
            onClick={onLink(homeHref)}
            tabIndex={open ? undefined : -1}
            className="flex items-center gap-3 md:gap-4 min-w-0 flex-1"
          >
            <span className={`shrink-0 origin-bottom-left ${arrive('translate-y-6 scale-150', '')}`}>
              <LocationLogo icon={location.icon} kind={location.kind} size={64} className="!rounded hidden md:block" />
              <LocationLogo icon={location.icon} kind={location.kind} size={40} className="!rounded md:hidden" />
            </span>
            <span className={`flex flex-col min-w-0 ${arrive('translate-y-4', 'delay-75')}`}>
              <span className="font-heading text-neutral-50 text-xl leading-6 md:text-4xl md:leading-[44px] truncate">{location.name}</span>
              {tagline && <span className="font-body text-xs leading-4 md:text-base md:leading-6 text-neutral-200 truncate">{tagline}</span>}
            </span>
          </a>
          {actions && (
            <div className={`hidden md:flex items-center gap-2 shrink-0 ${arrive('translate-x-4', 'delay-150')}`} {...(open ? {} : ({ inert: true } as object))}>
              {actions}
            </div>
          )}
        </div>
      </div>

      <nav
        ref={linksRef}
        aria-label={`${location.name} pages`}
        className={`bg-neutral-950 border-b px-3 py-1.5 transition-colors duration-300 ${open ? 'border-neutral-700' : 'border-transparent'}`}
      >
        {/* From md up: a row, centred, that scrolls sideways if a club has more pages than fit. */}
        <div className="hidden md:block overflow-x-auto">
          <ul className="flex items-center gap-2 w-max mx-auto">
            {items.map(item => (
              <li key={item.key}>
                <Button variant="ghost" color="primary" href={item.href} onClick={onLink(item.href)} active={active === item.key}>
                  {item.label}
                </Button>
              </li>
            ))}
          </ul>
        </div>
        {/* Below md: the same list as one dropdown, in the same place. */}
        <div className="md:hidden">
          <Select
            size="sm"
            aria-label={`${location.name} pages`}
            value={active ?? ''}
            onChange={e => { const item = items.find(i => i.key === e.target.value); if (item) go(item.href); }}
          >
            {active === null && <option value="" disabled>Go to…</option>}
            {items.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
          </Select>
        </div>
      </nav>
    </div>
  );
}
