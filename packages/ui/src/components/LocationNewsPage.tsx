/**
 * LocationNewsPage.tsx — a store or club's news, one post of it, or one page.
 *
 * Three addresses, one component, because they share a shell and a lookup:
 *
 *   /@name/news          every published post, newest first
 *   /@name/news/<slug>   one post in full
 *   /@name/<slug>        one page in full (kind="page")
 *
 * A page reads like a post with two differences: it shows no date, and its
 * way back is the profile, since pages have no index of their own.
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

import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import Button from './Button';
import Badge from './Badge';
import MarkdownBody from './MarkdownBody';
import { LocationPostCard } from './LocationProfileView';
import ArrowLeft from '../icons/ArrowLeft';
import MapPin from '../icons/MapPin';
import UsersGroupRounded from '../icons/UsersGroupRounded';
import { friendlyError } from '../lib/errors';
import { profilePath } from './FriendProfileModal';
import {
  formatContentDate, getLocationPost, listLocationPosts, locationNewsPath, locationPostPath, useBareLocation,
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
  data?: { list?: LocationPostsPayload | null; post?: LocationPostPayload | null };
}

const PAGE_SIZE = 20;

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
      <header className="h-14 px-4 border-b border-neutral-800 flex items-center justify-between gap-3">
        <Link to="/" className="font-heading text-white text-base tracking-wide shrink-0">{appName}</Link>
        {location && (
          <Link to={profilePath(location.slug)} className="flex items-center gap-2 min-w-0 font-body text-sm text-neutral-300 hover:text-white">
            <LocationMark location={location} />
            <span className="truncate">{location.name}</span>
          </Link>
        )}
      </header>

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
          <article className="flex flex-col gap-6">
            <Link to={isPage ? profilePath(post.location.slug) : locationNewsPath(post.location.slug)} className="inline-flex items-center gap-1.5 self-start font-body text-sm text-neutral-400 hover:text-white">
              <ArrowLeft className="w-4 h-4" /> {isPage ? post.location.name : 'All news'}
            </Link>

            {post.post.cover_url && (
              <div className="w-full rounded-xl overflow-hidden bg-neutral-800" style={{ aspectRatio: String(post.post.cover_aspect ?? 16 / 9) }}>
                <img src={post.post.cover_url} alt="" className="w-full h-full object-cover" />
              </div>
            )}

            <div className="flex flex-col gap-3">
              <h1 className="font-heading text-white text-4xl leading-10 break-words">{post.post.title}</h1>
              <div className="flex flex-wrap items-center gap-2 font-body text-sm text-neutral-400">
                <Link to={profilePath(post.location.slug)} className="flex items-center gap-2 text-neutral-200 hover:text-white">
                  <LocationMark location={post.location} />
                  {post.location.name}
                </Link>
                {!isPage && post.post.published_at && <span>· {formatContentDate(post.post.published_at)}</span>}
                {!post.post.published && <Badge variant="outline" color="warning">Draft — only your admins can see this</Badge>}
              </div>
            </div>

            <MarkdownBody className="text-base leading-7 text-neutral-200 [&_a]:text-primary-400">{post.post.body}</MarkdownBody>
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
  );
}
