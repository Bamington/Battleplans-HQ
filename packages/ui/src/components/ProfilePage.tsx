/**
 * ProfilePage.tsx — the full profile page at /@username, in every app.
 *
 * Open to anyone. Signed out, it shows the public profile (avatar, @username)
 * from get_public_profile with "Sign in to add as a friend". Signed in, it
 * works out the relationship like the modal does — so a friend sees their
 * name and Favourite Games, and anyone else gets the friend-request buttons.
 * The body is the modal's own ProfileView, so the two never drift apart.
 *
 * The same /@name can instead belong to a venue or club (locations.slug shares
 * the namespace with user handles), in which case the page shows
 * LocationProfileView. Both lookups run together; a user would win, though the
 * database never lets the two collide.
 *
 * Mounted on the route "/:profile": React Router can't match "/@:handle" (a
 * dynamic segment must be the whole segment), so a path that doesn't start
 * with @ is sent home rather than treated as a username.
 */

import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { supabase, appendSessionToUrl } from '../lib/supabase';
import { avatarUrl as toAvatarUrl } from '../lib/avatars';
import { useFriends } from '../hooks/useFriends';
import { useCurrentApp } from '../lib/currentApp';
import { ProfileView, profilePath, type FriendProfileState } from './FriendProfileModal';
import LocationProfileView, { type LocationProfile, type LocationProfileEvent } from './LocationProfileView';
import { listLocationPosts, useBareLocation, locationNewsPath, locationPagePath, locationPostPath, type LocationPostsPayload } from '../lib/locationContent';
import ProfileSections from '../bench/ProfileSections';
import EventPreviewModal, { type EventPreview } from './EventPreviewModal';
import Button from './Button';
import EditLocationProfileModal from './EditLocationProfileModal';
import { PortalStyleContext } from '../lib/portalStyle';
import { TEXTURE_CLASS, textureLayerStyle, themeColorVars } from '../lib/themes';
import { useThemeCatalogue } from '../lib/themeCatalogue';

/** Where the other apps live, for links out of one that isn't them. */
const BATTLEPLAN_URL = 'https://battleplan.app';
const BATTLEPACK_URL = 'https://battlepack.app';

interface PublicProfile { id: string; handle: string; avatar_path: string | null }

export interface ProfilePageProps {
  /** Shown in the header, e.g. "BattleBench". */
  appName: string;
  /** Resolve a game slug to an icon URL, for Favourite Games. */
  resolveGameIcon?: (slug: string) => string | undefined;
  /** The route param holding "@handle". Default "profile"; BattlePack shares
   *  its root with pack slugs, so it mounts this under "/:slug". */
  param?: string;
}

/** Signed in: the relationship, and the actions on it, from useFriends. */
function SignedInProfile({ profile, myId, resolveGameIcon }: { profile: PublicProfile; myId: string; resolveGameIcon?: ProfilePageProps['resolveGameIcon'] }) {
  const { friends, incoming, outgoing, busy, error, sendRequest, respond, remove } = useFriends();
  const state = useMemo<FriendProfileState>(() => {
    if (profile.id === myId) return { kind: 'self' };
    const f = friends.find(x => x.id === profile.id);
    if (f) return { kind: 'friends', friendshipId: f.friendshipId, username: f.username };
    const inc = incoming.find(x => x.id === profile.id);
    if (inc) return { kind: 'incoming', friendshipId: inc.friendshipId };
    const out = outgoing.find(x => x.id === profile.id);
    if (out) return { kind: 'outgoing', friendshipId: out.friendshipId };
    return { kind: 'none' };
  }, [profile.id, myId, friends, incoming, outgoing]);
  const friendshipId = 'friendshipId' in state ? state.friendshipId : null;

  return (
    <ProfileView
      size="page"
      userId={profile.id}
      handle={profile.handle}
      avatarUrl={toAvatarUrl(profile.avatar_path)}
      state={state}
      resolveGameIcon={resolveGameIcon}
      busy={busy}
      error={error}
      onSendRequest={() => sendRequest(profile.handle)}
      onRespond={accept => { if (friendshipId) respond(friendshipId, accept); }}
      onWithdraw={() => { if (friendshipId) remove(friendshipId); }}
    />
  );
}

export default function ProfilePage({ appName, resolveGameIcon, param = 'profile' }: ProfilePageProps) {
  const segment = useParams()[param] ?? '';
  const navigate = useNavigate();
  // React Router numbers its own history entries; idx 0 means this page was
  // the first thing opened in the tab.
  const closeProfile = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate('/app');
  };
  const isProfile = segment.startsWith('@') && segment.length > 1;
  const handle = segment.slice(1);
  // "/mini-myths": a store or club named without its "@". See useBareLocation.
  const bare = useBareLocation(isProfile ? null : segment);

  // undefined = loading, null = no such user / location
  const [profile, setProfile] = useState<PublicProfile | null | undefined>(undefined);
  const [place, setPlace] = useState<LocationProfile | null | undefined>(undefined);
  const [myId, setMyId] = useState<string | null | undefined>(undefined);
  // A location's latest news. Fetched beside the profile and never waited for:
  // the section simply appears, and a failure means no News rather than no page.
  const [posts, setPosts] = useState<LocationPostsPayload | null>(null);
  // Its pages, the same way: links that appear when they arrive.
  const [pages, setPages] = useState<LocationPostsPayload | null>(null);
  const app = useCurrentApp();
  // The profile editor, opened from the header by the location's admins.
  const [managing, setManaging] = useState(false);
  // An event from the lists, opened in place rather than leaving the page.
  const [viewingEvent, setViewingEvent] = useState<EventPreview | null>(null);
  // Back from connecting Stripe: payments-connect returns here, and the editor
  // reopens on Payments. The parameter goes once used, so a refresh won't.
  const [search, setSearch] = useSearchParams();
  const [backFromStripe, setBackFromStripe] = useState<'done' | 'again' | null>(null);
  const connect = search.get('connect');
  const canManage = !!myId && !profile && !!place?.viewer.can_manage;
  useEffect(() => {
    if (!canManage || (connect !== 'done' && connect !== 'again')) return;
    setBackFromStripe(connect);
    setManaging(true);
    setSearch(p => { p.delete('connect'); return p; }, { replace: true });
  }, [canManage, connect, setSearch]);

  useEffect(() => {
    if (!isProfile) return;
    let cancelled = false;
    setProfile(undefined);
    setPlace(undefined);
    setPosts(null);
    listLocationPosts(handle, { limit: 3 })
      .then(p => { if (!cancelled) setPosts(p); })
      .catch(() => { /* no News section */ });
    setPages(null);
    listLocationPosts(handle, { kind: 'page', limit: 50 })
      .then(p => { if (!cancelled) setPages(p); })
      .catch(() => { /* no page links */ });
    supabase.rpc('get_public_profile', { p_handle: handle })
      .then(({ data }) => { if (!cancelled) setProfile((data as PublicProfile | null) ?? null); });
    // An error (the function not deployed yet, say) reads as "no such place".
    supabase.rpc('get_location_profile', { p_handle: handle })
      .then(({ data }) => { if (!cancelled) setPlace((data as LocationProfile | null) ?? null); });
    supabase.auth.getSession()
      .then(({ data }) => { if (!cancelled) setMyId(data.session?.user?.id ?? null); });
    return () => { cancelled = true; };
  }, [isProfile, handle]);

  useEffect(() => {
    document.title = profile ? `@${profile.handle} — ${appName}`
      : place ? `${place.location.name} — ${appName}`
      : appName;
    return () => { document.title = appName; };
  }, [profile, place, appName]);

  // A changed-case address (/@Bam) settles on the stored spelling.
  useEffect(() => {
    if (profile && profile.handle !== handle) navigate(profilePath(profile.handle), { replace: true });
    else if (!profile && place && place.location.slug !== handle) navigate(profilePath(place.location.slug), { replace: true });
  }, [profile, place, handle, navigate]);

  /** A BattlePlan path: in-app when this is BattlePlan, otherwise across to it
   *  with a sign-in hand-off. Signed out, by way of its login page. */
  const openInBattleplan = async (path: string) => {
    const target = myId ? path : `/login?next=${encodeURIComponent(path)}`;
    if (app === 'battleplan') { navigate(target); return; }
    window.location.href = await appendSessionToUrl(`${BATTLEPLAN_URL}${target}`);
  };
  const eventHref = (slug: string) => app === 'battlepack' ? `/${slug}` : `${BATTLEPACK_URL}/${slug}`;

  /** After the editor closes: read the profile and its pages again, in place. */
  const refreshPlace = () => {
    supabase.rpc('get_location_profile', { p_handle: handle })
      .then(({ data }) => { if (data) setPlace(data as LocationProfile); });
    listLocationPosts(handle, { kind: 'page', limit: 50 })
      .then(p => setPages(p))
      .catch(() => { /* keep what's shown */ });
  };

  // A store or club's page wears its theme below the header, as an event does.
  useThemeCatalogue();
  const placeLook = !profile && place ? place.profile : null;
  const placeVars = placeLook ? themeColorVars(placeLook.theme_color, { explicit: true }) : undefined;
  const placeTexture = placeLook ? textureLayerStyle(placeLook.theme ?? null) : null;

  // Still settling which of the two this name is.
  const loading = profile === undefined || myId === undefined || (profile === null && place === undefined);

  if (!isProfile) {
    // Blank while asking: one round trip, and a spinner would only flash.
    if (bare === undefined) return <div className="min-h-dvh bg-neutral-950" />;
    return <Navigate to={bare ? profilePath(bare) : '/'} replace />;
  }

  return (
    <div className="min-h-dvh bg-neutral-950 flex flex-col">
      {/* From md up the header stays put, and a store or club's navigation
          sticks beneath it. On a phone it scrolls away and leaves the room. */}
      <header className="h-14 shrink-0 px-4 bg-neutral-950 border-b border-neutral-800 flex items-center justify-between md:sticky md:top-0 md:z-40">
        <Link to="/" className="font-heading text-white text-base tracking-wide">{appName}</Link>
        <div className="flex items-center gap-2">
        {myId && !profile && place?.viewer.can_manage && (
          <Button size="xs" variant="outline" color="secondary" onClick={() => setManaging(true)}>
            Manage {place.location.kind === 'club' ? 'club' : 'store'}
          </Button>
        )}
        {myId ? (
          // Signed in, a profile is somewhere you visited from the app (the user
          // menu, a booking, a friend), so close it back to where you were.
          // Arriving cold — a shared link, a refresh — there is nowhere to go
          // back to, so it closes to the app's home instead.
          <Button size="xs" variant="outline" color="secondary" onClick={closeProfile}>
            Close Profile
          </Button>
        ) : myId === null && (
          <Link to="/login" className="font-body text-sm text-primary-400 hover:text-primary-300">
            Sign in
          </Link>
        )}
        </div>
      </header>

      <EventPreviewModal event={viewingEvent} onClose={() => setViewingEvent(null)} fromLabel={place?.location.name} />

      {myId && !profile && place?.viewer.can_manage && (
        <EditLocationProfileModal
          open={managing}
          onClose={() => { setManaging(false); setBackFromStripe(null); refreshPlace(); }}
          backFromStripe={backFromStripe}
          location={{ id: place.location.id, name: place.location.name, icon: place.location.icon, slug: place.location.slug, kind: place.location.kind }}
          onSaved={updated => { if (updated.slug && updated.slug !== handle) navigate(profilePath(updated.slug), { replace: true }); }}
          theme={{ theme: place.profile?.theme ?? null, theme_color: place.profile?.theme_color ?? null }}
          // Live: the page behind the editor takes each pick as it is made.
          onThemeChange={look => setPlace(p => p && {
            ...p,
            profile: { ...(p.profile ?? { about: null, cover_url: null, cover_aspect: null, links: [], rules: null, rules_url: null }), ...look },
          })}
        />
      )}

      {/* A store or club's page runs its cover edge to edge and lays out its
          own column, so it gets the full width; everything else is the column. */}
      <PortalStyleContext.Provider value={placeVars}>
      <main style={placeVars} className={!loading && !profile && place ? 'relative isolate flex-1 w-full flex flex-col' : 'flex-1 w-full max-w-2xl mx-auto px-4 py-8 flex flex-col gap-8'}>
        {placeTexture && <div aria-hidden="true" className={`${TEXTURE_CLASS} pointer-events-none absolute inset-0 -z-10`} style={placeTexture} />}
        {loading ? (
          <p className="py-16 text-center font-body text-sm text-neutral-400">Loading…</p>
        ) : !profile && place ? (
          <LocationProfileView
            profile={place}
            eventHref={eventHref}
            onOpenEvent={e => setViewingEvent({
              id: e.id, name: e.name, slug: e.slug, status: 'published',
              banner_path: e.banner_path, game: e.game,
              heldAt: e.venue?.name ?? null,
              starts_on: e.starts_on, ends_on: e.ends_on,
            })}
            placeHref={slug => `/@${slug}`}
            posts={posts}
            postHref={slug => locationPostPath(place.location.slug, slug)}
            newsHref={locationNewsPath(place.location.slug)}
            pages={pages?.items}
            pageHref={slug => locationPagePath(place.location.slug, slug)}
            homeHref={profilePath(place.location.slug)}
            loadPastEvents={async () => {
              const { data, error } = await supabase.rpc('get_location_past_events', { p_handle: place.location.slug });
              if (error) throw error;
              return (data as LocationProfileEvent[] | null) ?? [];
            }}
            onBook={() => openInBattleplan(`/app?book=${place.location.id}`)}
            onBookDate={myId ? date => openInBattleplan(`/app?book=${place.location.id}&date=${date}`) : undefined}
          />
        ) : !profile ? (
          <div className="py-16 text-center flex flex-col items-center gap-3">
            <h1 className="font-heading text-2xl text-white">No one goes by @{handle}</h1>
            <p className="font-body text-sm text-neutral-400 max-w-sm">
              They may have changed their username, or the link has a typo.
            </p>
          </div>
        ) : (
          <>
          <article className="w-full max-w-md mx-auto bg-neutral-900 border border-neutral-700 rounded-xl shadow-xl overflow-hidden">
            {myId ? (
              <SignedInProfile profile={profile} myId={myId} resolveGameIcon={resolveGameIcon} />
            ) : (
              <ProfileView
                size="page"
                handle={profile.handle}
                avatarUrl={toAvatarUrl(profile.avatar_path)}
                state={{ kind: 'signedOut' }}
                onSignIn={() => navigate(`/login?next=${encodeURIComponent(profilePath(profile.handle))}`)}
              />
            )}
          </article>
          {/* Painting and gameplay sections — whichever this viewer may see. */}
          <ProfileSections userId={profile.id} />
          </>
        )}
      </main>
      </PortalStyleContext.Provider>
    </div>
  );
}
