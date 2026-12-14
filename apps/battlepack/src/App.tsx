import { BrowserRouter, Routes, Route, Outlet, useParams, useSearchParams } from 'react-router-dom';
import { useGameArtCatalogue, ProfilePage, LocationNewsPage, ProtectedRoute, AppAccessRoute, WelcomeModal, PROFILE_ONBOARDING_FLOW, AuthCallback, ResetPassword } from '@battleplans/ui';
import Login from './pages/Login.tsx';
import HomePage from './pages/HomePage.tsx';
import PackEditor from './pages/PackEditor.tsx';
import ComponentGallery from './pages/ComponentGallery.tsx';
import LandingPage from './marketing/pages/LandingPage.tsx';
import StoresPage from './marketing/pages/StoresPage.tsx';
import PublicPack from './pages/PublicPack.tsx';
import PackBoard from './pages/PackBoard.tsx';
import AdminPage from './pages/admin/AdminPage.tsx';
import ManageUsers from './pages/admin/ManageUsers.tsx';
import ReviewGames from './pages/admin/ReviewGames.tsx';
import GameFactions from './pages/admin/GameFactions.tsx';
import GameScoring from './pages/admin/GameScoring.tsx';
import ManageUpdates from './pages/admin/ManageUpdates.tsx';

/** The root is shared: "/@handle" is someone's profile, anything else a pack.
 *  A slug can never start with "@", so the two can't collide. */
/**
 * Sign-in normally ends at /app, but a reader who started from an event page
 * carries a `next` through the OAuth round-trip so they come back to the
 * event they were joining — see safeNext in Login.tsx for why that matters.
 * Only same-site absolute paths are honoured.
 */
function AuthCallbackRoute() {
  const [searchParams] = useSearchParams();
  const next = searchParams.get('next');
  const safe = next && next.startsWith('/') && !next.startsWith('//') ? next : '/app';
  return <AuthCallback redirectTo={safe} />;
}

function SlugRoute() {
  const { slug = '' } = useParams();
  return slug.startsWith('@') ? <ProfilePage appName="BattlePack" param="slug" /> : <PublicPack />;
}
/**
 * `/<slug>/board` is the pack on the wall; `/@name/board` is still a store or
 * club's page called "board". Same branch as SlugRoute, one segment down.
 */
function BoardRoute() {
  const { slug = '' } = useParams();
  return slug.startsWith('@') ? <LocationNewsPage appName="BattlePack" param="slug" kind="page" /> : <PackBoard />;
}


/**
 * The app's own screens, as a route subtree.
 *
 * Exported so the native BattlePlan HQ shell can mount it alongside the other
 * apps' subtrees. HQ shows one app at a time, so these paths don't need
 * prefixing — `/app` means whichever app is currently mounted. Public routes
 * (/login, /auth/*) stay out: HQ owns one copy for all the apps.
 *
 * The pack editor will live at /app/<packId>/edit — keyed by the row id rather
 * than the slug, so it is stable, works for drafts that have no slug yet, and
 * never breaks when the slug is set on publish. The public page for a published
 * pack is a separate, later thing: battlepack.app/<slug>, at the root. That
 * namespace is shared with the app's own routes, so anything added here is
 * permanently reserved against slugs — currently app, login, auth, gallery
 * and stores.
 */
export function appRoutes() {
  return (
    <Route element={
      <ProtectedRoute>
        <AppAccessRoute appName="BattlePack">
          <WelcomeModal appName="BattlePack" flow={PROFILE_ONBOARDING_FLOW} />
          <Outlet />
        </AppAccessRoute>
      </ProtectedRoute>
    }>
      <Route path="/app" element={<HomePage />} />
      <Route path="/app/:packId/edit" element={<PackEditor />} />
      <Route path="/app/admin" element={<AdminPage />} />
      <Route path="/app/admin/users" element={<ManageUsers />} />
      <Route path="/app/admin/review-games" element={<ReviewGames />} />
      <Route path="/app/admin/game-factions" element={<GameFactions />} />
      <Route path="/app/admin/game-scoring" element={<GameScoring />} />
      <Route path="/app/admin/updates" element={<ManageUpdates />} />
    </Route>
  );
}

/**
 * Signed in goes to the app, signed out to the login. Decided by
 * useAuthDestination rather than one getSession() call, because getSession()
 * answers null for a stored session it cannot refresh — and that null used to
 * send signed-in people to the login form whenever the server was unreachable.
 */
export default function App() {
  // Uploaded artwork for reviewed games, into the same maps the bundle fills.
  useGameArtCatalogue();
  return (
    <BrowserRouter>
      <Routes>
        {/*
          ── Public routes ──

          The root used to bounce straight to /app or /login. It now serves the
          marketing page to everyone, signed in or not — the app itself lives at
          /app, and a signed-in organiser landing on battlepack.app should be
          able to read the page they'd send to their shop rather than being
          redirected past it. Reverting means restoring RootRedirect here.

          /stores is the second marketing page, and adding it PERMANENTLY
          RESERVED the word "stores" against pack slugs. Three other places had
          to learn about it and all four have to agree: battlepack_reserved_slugs(),
          the rewrite in vercel.json that must not send this path to the
          social-preview function, and CLAUDE.md where the rule is written down.
        */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/stores" element={<StoresPage />} />
        <Route path="/login" element={<Login />} />
        <Route path="/auth/callback" element={<AuthCallbackRoute />} />
        <Route path="/auth/reset-password" element={<ResetPassword className="bg-gray-950" />} />

        {/* Component gallery — dev tool, not a user-facing screen */}
        <Route path="/gallery/:page?" element={<ComponentGallery />} />

        {/* ── Protected routes — redirect unauthenticated users to /login,
               then gate on the user's platform access level ── */}
        {appRoutes()}

        {/* ── A published pack, at the root ──
            LAST, and deliberately. This is a catch-all: every path above is
            permanently reserved against slugs, and React Router matches the
            more specific route first, so `app`, `login`, `auth`, `gallery`
            and `stores` keep working. Adding a new top-level route silently makes that word
            unusable as a slug — the DB trigger rejects the reserved list, so
            add it there too or an organiser can claim a URL that will never
            resolve. */}
        <Route path="/:slug" element={<SlugRoute />} />
        {/* A store or club's news. Only "@name" has any; LocationNewsPage sends
            anything else home, and no pack slug can contain a slash. */}
        <Route path="/:slug/news" element={<LocationNewsPage appName="BattlePack" param="slug" />} />
        <Route path="/:slug/news/:post" element={<LocationNewsPage appName="BattlePack" param="slug" />} />
        {/* The pack on a projector. BEFORE /:slug/:page, which would otherwise
            take it for a club page; BoardRoute hands "@name/board" back. */}
        <Route path="/:slug/board" element={<BoardRoute />} />
        {/* One of a store or club's pages: /@name/<page>. */}
        <Route path="/:slug/:page" element={<LocationNewsPage appName="BattlePack" param="slug" kind="page" />} />
      </Routes>
    </BrowserRouter>
  );
}
