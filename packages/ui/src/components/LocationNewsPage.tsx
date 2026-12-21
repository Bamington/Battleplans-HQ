/**
 * LocationNewsPage.tsx — a store or club's news, one post of it, or one page.
 *
 * Three addresses, one component, because they share a shell and a lookup:
 *
 *   /@name/news          every published post, newest first
 *   /@name/news/<slug>   one post in full
 *   /@name/<slug>        one page in full (kind="page")
 *
 * A page reads like a post with three differences: it shows no date, its way
 * back is the profile (pages have no index of their own), and when it is
 * written under headings it gets a table of contents. See PageContents below.
 *
 * A HIDDEN page (published, not listed) reads here exactly as a public one
 * does: hiding only takes it off the profile. Its admins are told so.
 *
 * Open to anyone who can see the location's profile; the database answers
 * null otherwise, and that reads here exactly like a post that doesn't exist.
 * An admin opening one of their own drafts sees it, marked as a draft — that
 * is the preview.
 *
 * Mounted by every app beside ProfilePage (`/:profile/news`,
 * `/:profile/news/:post` and `/:profile/:page`), so a link works wherever it
 * is opened. Each app's vercel.json sends all three to api/profile-og.ts for
 * the link preview.
 *
 * `data` replaces the lookups: the gallery passes it to show the page without
 * a database.
 */

import { useEffect, useRef, useState, type RefObject } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import Button from './Button';
import LocationProfileNav from './LocationProfileNav';
import EditLocationProfileModal from './EditLocationProfileModal';
import { PortalStyleContext } from '../lib/portalStyle';
import { TEXTURE_CLASS, textureLayerStyle, themeColorVars } from '../lib/themes';
import { useThemeCatalogue } from '../lib/themeCatalogue';
import ExternalLink from '../icons/ExternalLink';
import { supabase } from '../lib/supabase';
import Badge from './Badge';
import MarkdownBody from './MarkdownBody';
import { LocationPostCard } from './LocationProfileView';
import ArrowLeft from '../icons/ArrowLeft';
import MapPin from '../icons/MapPin';
import UsersGroupRounded from '../icons/UsersGroupRounded';
import { friendlyError } from '../lib/errors';
import { profilePath } from './FriendProfileModal';
import {
  formatContentDate, getLocationPost, listLocationPosts, locationNewsPath, locationPagePath, locationPostPath, useBareLocation,
  type LocationContentKind, type LocationPostPayload, type LocationPostsPayload,
} from '../lib/locationContent';

export interface LocationNewsPageProps {
  /** The app's name, for the header and the tab title. */
  appName: string;
  /** The route param holding "@name". BattlePack's catch-all calls it `slug`. */
  param?: string;
  /** 'post' (the default) for the news addresses; 'page' for /@name/<slug>. */
  kind?: LocationContentKind;
  /** Supply the content instead of fetching it — for the gallery. */
  data?: {
    list?: LocationPostsPayload | null;
    post?: LocationPostPayload | null;
    /** For a page: the location's public pages, for its navigation. */
    pages?: { slug: string; title: string }[];
    tagline?: string | null;
  };
}

const PAGE_SIZE = 20;

/** One heading of a page's body, as the table of contents lists it. */
interface PageHeading { id: string; text: string; level: 1 | 2 | 3 }

/** Fewer headings than this and a table of contents is just the page again. */
const MIN_HEADINGS = 2;

/**
 * The h1, h2 and h3 of a rendered body, each given an id to scroll to.
 *
 * Read from the DOM rather than from the markdown, so the list is exactly the
 * headings the reader can see, with whatever the renderer made of them. The id
 * is the heading's words (so a link to a section reads sensibly and survives
 * edits elsewhere on the page), numbered when two headings share them.
 */
function usePageHeadings(body: RefObject<HTMLDivElement | null>, source: string | undefined, on: boolean): PageHeading[] {
  const [headings, setHeadings] = useState<PageHeading[]>([]);
  useEffect(() => {
    const root = body.current;
    if (!on || !root) { setHeadings([]); return; }
    const used = new Map<string, number>();
    const found: PageHeading[] = [];
    root.querySelectorAll<HTMLHeadingElement>('h1, h2, h3').forEach(h => {
      const text = (h.textContent ?? '').trim();
      if (!text) return;
      const base = text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'section';
      const n = (used.get(base) ?? 0) + 1;
      used.set(base, n);
      h.id = n === 1 ? base : `${base}-${n}`;
      found.push({ id: h.id, text, level: Number(h.tagName[1]) as 1 | 2 | 3 });
    });
    setHeadings(found);
    // An address that arrived with #section: the ids exist only now.
    const wanted = decodeURIComponent(window.location.hash.slice(1));
    if (wanted) document.getElementById(wanted)?.scrollIntoView();
  }, [body, source, on]);
  return headings;
}

/** The bottom of whatever is stuck to the top of the window: the location's navigation, or nothing. */
const stuckBottom = () => Math.max(0, document.querySelector('[data-profile-nav]')?.getBoundingClientRect().bottom ?? 0);

/** The heading the reader is under: the last one above the top of the window. */
function useCurrentHeading(headings: PageHeading[]): string | null {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    if (headings.length === 0) { setCurrent(null); return; }
    const read = () => {
      let at: string | null = headings[0].id;
      for (const h of headings) {
        const el = document.getElementById(h.id);
        if (el && el.getBoundingClientRect().top <= stuckBottom() + 32) at = h.id;
      }
      setCurrent(at);
    };
    read();
    window.addEventListener('scroll', read, { passive: true });
    window.addEventListener('resize', read);
    return () => { window.removeEventListener('scroll', read); window.removeEventListener('resize', read); };
  }, [headings]);
  return current;
}

/**
 * A page's table of contents: every h1, h2 and h3, indented by depth relative
 * to the shallowest one used (a page written entirely in h2 and h3 is not
 * pushed in a step for the h1 it hasn't got). Pressing one scrolls to it and
 * puts it in the address, so a section can be linked to.
 */
function PageContents({ headings, current, className = '' }: { headings: PageHeading[]; current: string | null; className?: string }) {
  const top = Math.min(...headings.map(h => h.level));
  function go(e: React.MouseEvent, id: string) {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.history.replaceState(null, '', `#${id}`);
  }
  return (
    <nav aria-label="On this page" className={`flex flex-col gap-2 ${className}`}>
      <p className="font-body text-xs font-medium uppercase tracking-wide text-neutral-500">On this page</p>
      <ul className="flex flex-col gap-0.5">
        {headings.map(h => (
          <li key={h.id} style={{ paddingLeft: (h.level - top) * 14 }}>
            <a
              href={`#${h.id}`}
              onClick={e => go(e, h.id)}
              aria-current={current === h.id ? 'location' : undefined}
              className={`block py-1 font-body text-sm leading-5 break-words ${current === h.id ? 'text-white' : 'text-neutral-400 hover:text-white'}`}
            >
              {h.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function LocationMark({ location }: { location: { name: string; kind: 'venue' | 'club'; icon: string | null } }) {
  return (
    <span className="w-8 h-8 rounded-md overflow-hidden bg-neutral-700 flex items-center justify-center shrink-0">
      {location.icon?.startsWith('http')
        ? <img src={location.icon} alt="" className="w-full h-full object-cover" />
        : location.icon
          ? <span className="text-base leading-none">{location.icon}</span>
          : location.kind === 'club'
            ? <UsersGroupRounded className="w-4 h-4 text-neutral-400" />
            : <MapPin className="w-4 h-4 text-neutral-400" />}
    </span>
  );
}

export default function LocationNewsPage({ appName, param = 'profile', kind = 'post', data }: LocationNewsPageProps) {
  const isPage = kind === 'page';
  const noun = isPage ? 'page' : 'post';
  const params = useParams();
  const navigate = useNavigate();
  const segment = params[param] ?? '';
  // With `data` there may be no route at all (the gallery): the content says
  // which of the two pages this is, and whose.
  const postSlug = params.post ?? params.page ?? data?.post?.post.slug ?? null;
  const isProfile = !!data || (segment.startsWith('@') && segment.length > 1);
  const handle = data ? (data.post?.location.slug ?? data.list?.location.slug ?? '') : segment.slice(1);
  // "/mini-myths/news": the same address without the "@". See useBareLocation.
  const bare = useBareLocation(isProfile ? null : segment);

  // undefined = loading, null = nothing there (or not visible)
  const [list, setList] = useState<LocationPostsPayload | null | undefined>(data ? data.list ?? null : undefined);
  const [post, setPost] = useState<LocationPostPayload | null | undefined>(data ? data.post ?? null : undefined);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    if (data || !isProfile) return;
    let cancelled = false;
    setError(null);
    if (postSlug) {
      setPost(undefined);
      getLocationPost(handle, postSlug, kind)
        .then(p => { if (!cancelled) setPost(p); })
        .catch(e => { if (!cancelled) { setPost(null); setError(friendlyError(e, `Couldn’t load that ${noun}. Please try again.`)); } });
    } else {
      setList(undefined);
      listLocationPosts(handle, { limit: PAGE_SIZE })
        .then(l => { if (!cancelled) setList(l); })
        .catch(e => { if (!cancelled) { setList(null); setError(friendlyError(e, 'Couldn’t load the news. Please try again.')); } });
    }
    return () => { cancelled = true; };
  }, [data, isProfile, handle, postSlug, kind, noun]);

  const location = postSlug ? post?.location : list?.location;

  // A page carries its location's navigation: the other public pages, and
  // the tagline and main link for the bar. Fetched beside the page and never
  // waited for; without them the navigation is Home alone.
  // The profile editor, opened from the header by the location's admins.
  const [managing, setManaging] = useState(false);
  const [navKey, setNavKey] = useState(0);
  const [nav, setNav] = useState<{ pages: { slug: string; title: string }[]; tagline: string | null; link: { label?: string; url: string } | null; theme: string | null; theme_color: string | null }>(
    { pages: data?.pages ?? [], tagline: data?.tagline ?? null, link: null, theme: null, theme_color: null });
  useEffect(() => {
    // News and pages alike wear the profile's theme; only a page has the bar.
    if (data || !isProfile) return;
    let cancelled = false;
    if (isPage) listLocationPosts(handle, { kind: 'page', limit: 50 })
      .then(l => { if (!cancelled && l) setNav(n => ({ ...n, pages: l.items })); })
      .catch(() => { /* Home alone */ });
    supabase.rpc('get_location_profile', { p_handle: handle })
      .then(({ data: p }) => {
        if (cancelled || !p) return;
        const prof = p as { location: { kind: string }; profile?: { tagline?: string | null; links?: { label?: string; url: string }[]; theme?: string | null; theme_color?: string | null } | null; hours?: unknown[] | null };
        // The same rule as the profile: with no table to book, the first link is the main action.
        const bookable = prof.location.kind === 'venue' && (prof.hours?.length ?? 0) > 0;
        setNav(n => ({ ...n, tagline: prof.profile?.tagline ?? null, link: bookable ? null : prof.profile?.links?.[0] ?? null,
          theme: prof.profile?.theme ?? null, theme_color: prof.profile?.theme_color ?? null }));
      }, () => { /* a bar with no tagline */ });
    return () => { cancelled = true; };
  }, [data, isProfile, isPage, handle, navKey]);

  const bodyRef = useRef<HTMLDivElement>(null);
  const allHeadings = usePageHeadings(bodyRef, post?.post.body, isPage && !!post);
  const headings = allHeadings.length >= MIN_HEADINGS ? allHeadings : [];
  const currentHeading = useCurrentHeading(headings);

  useEffect(() => {
    // Supplied content means this is a demo, not the page the tab is on.
    if (data) return;
    document.title = postSlug && post ? `${post.post.title} — ${post.location.name}`
      : location ? `News — ${location.name}`
      : appName;
    return () => { document.title = appName; };
  }, [data, postSlug, post, location, appName]);

  async function loadMore() {
    if (!list) return;
    setLoadingMore(true); setError(null);
    try {
      const more = await listLocationPosts(handle, { limit: PAGE_SIZE, offset: list.items.length });
      if (more) setList({ ...more, items: [...list.items, ...more.items] });
    } catch (e) {
      setError(friendlyError(e, 'Couldn’t load more. Please try again.'));
    } finally {
      setLoadingMore(false);
    }
  }

  useThemeCatalogue();
  const lookVars = themeColorVars(nav.theme_color, { explicit: true });
  const lookTexture = textureLayerStyle(nav.theme);

  if (!isProfile) {
    if (bare === undefined) return <div className="min-h-dvh bg-neutral-950" />;
    if (!bare) return <Navigate to="/" replace />;
    // Whatever followed the name follows it still: /news, /news/<post>, /<page>.
    const rest = params.post ? `/news/${params.post}` : params.page ? `/${params.page}` : '/news';
    return <Navigate to={`${profilePath(bare)}${rest}`} replace />;
  }

  const loading = postSlug ? post === undefined : list === undefined;
  const missing = postSlug ? post === null : list === null;

  return (
    <div className="min-h-dvh bg-neutral-950 flex flex-col">
      <header className={`h-14 shrink-0 px-4 bg-neutral-950 border-b border-neutral-800 flex items-center justify-between gap-3 ${isPage ? 'md:sticky md:top-0 md:z-40' : ''}`}>
        <Link to="/" className="font-heading text-white text-base tracking-wide shrink-0">{appName}</Link>
        {isPage && post?.viewer.can_manage && !data && (
          <Button size="xs" variant="outline" color="secondary" onClick={() => setManaging(true)}>
            Manage {post.location.kind === 'club' ? 'club' : 'store'}
          </Button>
        )}
        {location && !isPage && (
          <Link to={profilePath(location.slug)} className="flex items-center gap-2 min-w-0 font-body text-sm text-neutral-300 hover:text-white">
            <LocationMark location={location} />
            <span className="truncate">{location.name}</span>
          </Link>
        )}
      </header>

      {isPage && post?.viewer.can_manage && !data && (
        <EditLocationProfileModal
          open={managing}
          // Pages may have been added, renamed or hidden: read them, and this one, again.
          onClose={() => {
            setManaging(false);
            setNavKey(k => k + 1);
            getLocationPost(handle, post.post.slug, kind).then(p => { if (p) setPost(p); }).catch(() => { /* keep it */ });
          }}
          location={{ id: post.location.id, name: post.location.name, icon: post.location.icon, slug: post.location.slug, kind: post.location.kind }}
          onSaved={updated => { if (updated.slug && updated.slug !== handle) navigate(locationPagePath(updated.slug, post.post.slug), { replace: true }); }}
          theme={{ theme: nav.theme, theme_color: nav.theme_color }}
          onThemeChange={look => setNav(n => ({ ...n, ...look }))}
        />
      )}

      <PortalStyleContext.Provider value={lookVars}>
      <div style={lookVars} className="relative isolate flex-1 flex flex-col">
      {lookTexture && <div aria-hidden="true" className={`${TEXTURE_CLASS} pointer-events-none absolute inset-0 -z-10`} style={lookTexture} />}
      {isPage && post && (
        <LocationProfileNav
          location={post.location}
          tagline={nav.tagline}
          pages={nav.pages}
          active={nav.pages.some(p => p.slug === post.post.slug) ? post.post.slug : null}
          homeHref={profilePath(post.location.slug)}
          pageHref={slug => locationPagePath(post.location.slug, slug)}
          pinned
          actions={nav.link && (
            <Button href={nav.link.url} external color="primary" rightIcon={<ExternalLink className="w-4 h-4" />}>
              {nav.link.label || nav.link.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
            </Button>
          )}
        />
      )}

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-8 flex flex-col gap-6">
        {loading ? (
          <p className="py-16 text-center font-body text-sm text-neutral-400">Loading…</p>
        ) : missing ? (
          <div className="py-16 text-center flex flex-col items-center gap-3">
            <h1 className="font-heading text-2xl text-white">{postSlug ? `We couldn’t find that ${noun}` : 'Nothing here'}</h1>
            <p className="font-body text-sm text-neutral-400 max-w-sm">
              {error ?? (postSlug ? 'It may have been removed, or the link has a typo.' : 'This page may be private, or the link has a typo.')}
            </p>
            <Button size="sm" variant="outline" color="secondary" href={postSlug && !isPage ? locationNewsPath(handle) : profilePath(handle)}>
              {postSlug && !isPage ? 'All news' : 'Back to the profile'}
            </Button>
          </div>
        ) : postSlug && post ? (
          <article className="relative flex flex-col gap-6">
            {/* A page's way back is Home, in the navigation above it. */}
            {!isPage && (
              <Link to={locationNewsPath(post.location.slug)} className="inline-flex items-center gap-1.5 self-start font-body text-sm text-neutral-400 hover:text-white">
                <ArrowLeft className="w-4 h-4" /> All news
              </Link>
            )}

            {post.post.cover_url && (
              <div className="w-full rounded-xl overflow-hidden bg-neutral-800" style={{ aspectRatio: String(post.post.cover_aspect ?? 16 / 9) }}>
                <img src={post.post.cover_url} alt="" className="w-full h-full object-cover" />
              </div>
            )}

            <div className="flex flex-col gap-3">
              <h1 className="font-heading text-white text-4xl leading-10 break-words">{post.post.title}</h1>
              <div className="flex flex-wrap items-center gap-2 font-body text-sm text-neutral-400">
                {!isPage && (
                  <Link to={profilePath(post.location.slug)} className="flex items-center gap-2 text-neutral-200 hover:text-white">
                    <LocationMark location={post.location} />
                    {post.location.name}
                  </Link>
                )}
                {!isPage && post.post.published_at && <span>· {formatContentDate(post.post.published_at)}</span>}
                {!post.post.published && <Badge variant="outline" color="warning">Draft — only your admins can see this</Badge>}
                {post.post.published && post.post.listed === false && post.viewer.can_manage && (
                  <Badge variant="outline" color="warning">Hidden — not linked from your profile</Badge>
                )}
              </div>
            </div>

            {headings.length > 0 && (
              <>
                {/* Beside the text where there is room for it, following the reader down. */}
                <div className="hidden xl:block absolute left-full top-0 bottom-0 ml-10 w-56">
                  <PageContents headings={headings} current={currentHeading} className="sticky top-[13.5rem] max-h-[calc(100dvh-15rem)] overflow-y-auto" />
                </div>
                {/* Otherwise above it, once. */}
                <PageContents headings={headings} current={null} className="xl:hidden bg-neutral-900 border border-neutral-800 rounded-lg px-4 py-3" />
              </>
            )}

            <div ref={bodyRef}>
              <MarkdownBody className={`text-base leading-7 text-neutral-200 [&_a]:text-primary-400 ${isPage ? '[&_h1]:!text-2xl [&_h1]:!leading-8 [&_h1]:pt-4 [&_h2]:!text-xl [&_h2]:pt-2 [&_h3]:!text-lg [&_h1]:text-white [&_h2]:text-white [&_h3]:text-white [&_h1]:scroll-mt-32 [&_h2]:scroll-mt-32 [&_h3]:scroll-mt-32 md:[&_h1]:scroll-mt-52 md:[&_h2]:scroll-mt-52 md:[&_h3]:scroll-mt-52' : ''}`}>{post.post.body}</MarkdownBody>
            </div>
          </article>
        ) : list ? (
          <>
            <div className="flex flex-col gap-1">
              <h1 className="font-heading text-white text-4xl leading-10">News</h1>
              <p className="font-body text-base text-neutral-400">
                From <Link to={profilePath(list.location.slug)} className="text-neutral-200 hover:text-white">{list.location.name}</Link>
              </p>
            </div>

            {list.items.length === 0 ? (
              <p className="font-body text-sm text-neutral-500 bg-neutral-900 border border-neutral-800 rounded-lg px-4 py-3">
                No news yet.
              </p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {list.items.map(p => <LocationPostCard key={p.id} post={p} href={locationPostPath(list.location.slug, p.slug)} />)}
              </div>
            )}

            {error && <p className="font-body text-sm text-red-400">{error}</p>}

            {list.items.length < list.total && (
              <Button size="sm" variant="outline" color="secondary" className="self-start" loading={loadingMore} onClick={loadMore}>
                Show more
              </Button>
            )}
          </>
        ) : null}
      </main>
      </div>
      </PortalStyleContext.Provider>
    </div>
  );
}
