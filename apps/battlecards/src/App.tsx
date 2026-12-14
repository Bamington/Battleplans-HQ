/**
 * App.tsx — Root component and router
 *
 * This is the top-level component that React renders first.
 * It defines all the routes (URLs) in the app and maps each
 * one to the appropriate page component.
 *
 * Current routes:
 * - /                              → Auth-aware redirect (→ /login or /app)
 * - /login                         → Pre-login screen (sign in / sign up / Google)
 * - /gallery                       → Component gallery (dev tool — not a user-facing screen)
 * - /d/:token                      → Read-only view of a deck shared by link (public)
 * - /app                           → App home
 * - /app/admin                      → Admin Tools hub (admin only)
 * - /app/admin/games               → Manage Games (admin only)
 * - /app/admin/packs               → Manage Packs (admin only)
 * - /app/packs                     → Manage packs (placeholder until built)
 * - /app/packs/new                 → Create pack (placeholder; in-app flow uses a modal)
 * - /app/packs/:packId/edit        → Pack editor
 * - /app/deck/:slug                → Open a deck (custom builder or generic List Builder)
 * - /app/builder/blood-bowl        → Blood Bowl card builder
 * - /app/builder/halo-flashpoint   → Halo Flashpoint card builder
 * - /app/builder/kill-team         → Kill Team card builder
 * - /app/builder/starcraft         → StarCraft card builder (scaffolding)
 * - /app/print                     → Print deck preview
 *
 * As new pages are designed and built, import them here and add a
 * corresponding <Route> inside the <Routes> block.
 */

import { BrowserRouter, Routes, Route, Navigate, Outlet, useSearchParams } from 'react-router-dom';
import { useAuthDestination, useGameArtCatalogue } from '@battleplans/ui';
import ComponentGallery from './pages/ComponentGallery';
import CardBuilderBloodBowl from './pages/CardBuilderBloodBowl';
import CardBuilderHaloFlashpoint from './pages/CardBuilderHaloFlashpoint';
import CardBuilderKillTeam from './pages/CardBuilderKillTeam';
import CardBuilderStarcraft from './pages/CardBuilderStarcraft';
import CardBuilderRyg from './pages/CardBuilderRyg';
import CardBuilderSept from './pages/CardBuilderSept';
import CardBuilderGod from './pages/CardBuilderGod';
import PrintDeck from './pages/PrintDeck';
import DeckPage from './pages/DeckPage';
import Login from './pages/Login';
import AppHome from './pages/AppHome';
import PacksPlaceholder from './pages/PacksPlaceholder';
import SharedDeck from './pages/SharedDeck';
import PackEditor from './pages/PackEditor';
import AdminTools from './pages/AdminTools';
import ManageUsers from './pages/ManageUsers';
import ReviewGames from './pages/ReviewGames';
import ManageGames from './pages/ManageGames';
import ManageGameTracking from './pages/ManageGameTracking';
import ManagePacks from './pages/ManagePacks';
import ManageUpdates from './pages/ManageUpdates';
import { AdminRoute, ProfilePage, ProtectedRoute, AppAccessRoute, WelcomeModal, PROFILE_ONBOARDING_FLOW, AuthCallback, ResetPassword, LocationNewsPage } from '@battleplans/ui';

// ── Root redirect ─────────────────────────────────────────────────────────
// Checks auth state and sends the user to /login or /app accordingly.

/**
 * Signed in goes to the app, signed out to the login. Decided by
 * useAuthDestination rather than one getSession() call, because getSession()
 * answers null for a stored session it cannot refresh — and that null used to
 * send signed-in people to the login form whenever the server was unreachable.
 */
function RootRedirect() {
  const target = useAuthDestination();
  if (!target) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-950">
        <p className="font-body text-sm text-gray-400">Loading…</p>
      </div>
    );
  }
  return <Navigate to={target} replace />;
}

// ── OAuth callback ──────────────────────────────────────────────────────────
//
// Sign-in normally ends at /app, but someone who started from a shared deck
// link carries a `next` through the OAuth round-trip so they come back to the
// deck they were looking at. Only same-site absolute paths are honoured, so
// the parameter can't bounce a freshly signed-in user off-site.

function AuthCallbackRoute() {
  const [searchParams] = useSearchParams();
  const next = searchParams.get('next');
  const safe = next && next.startsWith('/') && !next.startsWith('//') ? next : '/app';

  return <AuthCallback redirectTo={safe} />;
}

function App() {
  // Uploaded artwork for reviewed games, into the same maps the bundle fills.
  useGameArtCatalogue();
  return (
    <BrowserRouter>
      <Routes>

        {/* ── Public routes ─────────────────────────────────────────────── */}

        {/* ── Root — redirect based on auth state ── */}
        <Route path="/" element={<RootRedirect />} />

        {/* ── Login ── */}
        <Route path="/login" element={<Login />} />

        {/* ── OAuth callback — handles Google redirect ── */}
        <Route path="/auth/callback" element={<AuthCallbackRoute />} />

        {/* ── Password reset — where the "lost password" email lands ── */}
        <Route path="/auth/reset-password" element={<ResetPassword className="bg-gray-950" />} />

        {/* ── Component Gallery (dev tool) ── */}
        <Route path="/gallery/:page?" element={<ComponentGallery />} />

        {/* ── Shared deck — read-only view of a deck someone sent a link to.
             Public on purpose: the recipient often won't have an account yet,
             and only copying the deck requires one. ── */}
        <Route path="/d/:token" element={<SharedDeck />} />

        {/* ── Protected routes — require a signed-in user ─────────────────
             The first guard redirects unauthenticated users to /login; the
             second checks their platform access level covers this app. Every
             /app route lives inside them. ── */}
        {appRoutes()}

        {/* ── Someone's profile, at /@username (public, like every app's). ── */}
        <Route path="/:profile" element={<ProfilePage appName="BattleCards" />} />
        {/* A store or club's news: the index, and one post. */}
        <Route path="/:profile/news" element={<LocationNewsPage appName="BattleCards" />} />
        <Route path="/:profile/news/:post" element={<LocationNewsPage appName="BattleCards" />} />
        {/* One of its pages. Anything that isn't "@name" is sent home. */}
        <Route path="/:profile/:page" element={<LocationNewsPage appName="BattleCards" kind="page" />} />

      </Routes>
    </BrowserRouter>
  );
}

/**
 * The app's own screens, as a route subtree.
 *
 * Exported so the native BattlePlan HQ shell can mount it alongside the other
 * apps' subtrees. HQ shows one app at a time, so these paths don't need
 * prefixing — `/app` means whichever app is currently mounted. Public routes
 * (/login, /auth/*, /gallery) stay out: HQ owns one copy for all three apps.
 */
export function appRoutes() {
  return (
        <Route element={
          <ProtectedRoute>
            <AppAccessRoute appName="BattleCards">
              <WelcomeModal appName="BattleCards" flow={PROFILE_ONBOARDING_FLOW} />
              <Outlet />
            </AppAccessRoute>
          </ProtectedRoute>
        }>

          {/* ── App home ── */}
          <Route path="/app" element={<AppHome />} />

          {/* ── Admin (guard: redirects non-admins to /app) ── */}
          <Route path="/app/admin"        element={<AdminRoute><AdminTools /></AdminRoute>} />
          <Route path="/app/admin/users"  element={<AdminRoute><ManageUsers /></AdminRoute>} />
          <Route path="/app/admin/games"  element={<AdminRoute><ManageGames /></AdminRoute>} />
          <Route path="/app/admin/review-games" element={<AdminRoute><ReviewGames /></AdminRoute>} />
          <Route path="/app/admin/games/:gameId/tracking" element={<AdminRoute><ManageGameTracking /></AdminRoute>} />
          <Route path="/app/admin/packs"  element={<AdminRoute><ManagePacks /></AdminRoute>} />
          <Route path="/app/admin/updates" element={<AdminRoute><ManageUpdates /></AdminRoute>} />

          {/* ── Packs — manage + create remain placeholders; edit is the real editor ── */}
          <Route path="/app/packs"               element={<PacksPlaceholder mode="manage" />} />
          <Route path="/app/packs/new"           element={<PacksPlaceholder mode="create" />} />
          <Route path="/app/packs/:packId/edit"  element={<PackEditor />} />

        {/* ── Deck — custom builder if the game has one, else generic List Builder ── */}
        <Route path="/app/deck/:slug" element={<DeckPage />} />

          {/* ── Card Builder — Blood Bowl ── */}
          <Route path="/app/builder/blood-bowl" element={<CardBuilderBloodBowl />} />

          {/* ── Card Builder — Halo Flashpoint ── */}
          <Route path="/app/builder/halo-flashpoint" element={<CardBuilderHaloFlashpoint />} />

          {/* ── Card Builder — Kill Team ── */}
          <Route path="/app/builder/kill-team" element={<CardBuilderKillTeam />} />

          {/* ── Card Builder — StarCraft ── */}
          <Route path="/app/builder/starcraft" element={<CardBuilderStarcraft />} />

          {/* ── Card Builder — Repent Ye Foolish Gods ── */}
          <Route path="/app/builder/ryg"      element={<CardBuilderRyg />} />
          <Route path="/app/builder/ryg-sept" element={<CardBuilderSept />} />
          <Route path="/app/builder/ryg-god"  element={<CardBuilderGod />} />

          {/* ── Print Deck ── */}
          <Route path="/app/print" element={<PrintDeck />} />

        </Route>
  );
}

export default App;
