import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { useAuthDestination, useGameArtCatalogue, ProtectedRoute, AppAccessRoute, WelcomeModal, PROFILE_ONBOARDING_FLOW, AuthCallback, ResetPassword, ProfilePage, LocationNewsPage } from '@battleplans/ui';
import { GAME_ICONS } from './components/gameIcons';
import Login from './pages/Login.tsx';
import HomePage from './pages/HomePage.tsx';
import CollectionStatsPage from './pages/CollectionStatsPage.tsx';
import AdminPage from './pages/admin/AdminPage.tsx';
import ManagePaintPacks from './pages/admin/ManagePaintPacks.tsx';
import ManageUsers from './pages/admin/ManageUsers.tsx';
import ReviewGames from './pages/admin/ReviewGames.tsx';
import PaintPackEditor from './pages/admin/PaintPackEditor.tsx';
import ManageBoxContents from './pages/admin/ManageBoxContents.tsx';
import ManageUpdates from './pages/admin/ManageUpdates.tsx';
import ComponentGallery from './pages/ComponentGallery.tsx';
import SharedItemPage from './pages/SharedItemPage.tsx';

/**
 * The app's own screens, as a route subtree.
 *
 * Exported so the native BattlePlan HQ shell can mount it alongside the other
 * apps' subtrees. HQ shows one app at a time, so these paths don't need
 * prefixing — `/app` means whichever app is currently mounted. Public routes
 * (/login, /auth/*) stay out: HQ owns one copy for all three apps.
 */
export function appRoutes() {
  return (
    <Route element={
      <ProtectedRoute>
        <AppAccessRoute appName="BattleBench">
          <WelcomeModal appName="BattleBench" flow={PROFILE_ONBOARDING_FLOW} />
          <Outlet />
        </AppAccessRoute>
      </ProtectedRoute>
    }>
      <Route path="/app" element={<HomePage />} />
      <Route path="/app/stats" element={<CollectionStatsPage />} />
      <Route path="/app/admin" element={<AdminPage />} />
      <Route path="/app/admin/users" element={<ManageUsers />} />
      <Route path="/app/admin/review-games" element={<ReviewGames />} />
      <Route path="/app/admin/paint-packs" element={<ManagePaintPacks />} />
      <Route path="/app/admin/paint-packs/:packId" element={<PaintPackEditor />} />
      <Route path="/app/admin/box-contents" element={<ManageBoxContents />} />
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

export default function App() {
  // Uploaded artwork for reviewed games, into the same maps the bundle fills.
  useGameArtCatalogue();
  return (
    <BrowserRouter>
      <Routes>
        {/* ── Public routes ── */}
        <Route path="/" element={<RootRedirect />} />
        <Route path="/login" element={<Login />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/auth/reset-password" element={<ResetPassword className="bg-gray-950" />} />

        {/* Share links — open to anyone, signed in or not; read-only. */}
        {/* /s/<username>/<code>; the original /s/<code> still works. */}
        <Route path="/s/:handle/:token" element={<SharedItemPage />} />
        <Route path="/s/:token" element={<SharedItemPage />} />

        {/* Component gallery — dev tool, not a user-facing screen */}
        <Route path="/gallery/:page?" element={<ComponentGallery />} />

        {/* Profiles — /@username, open to anyone. (Any other single segment
            is sent home by ProfilePage.) */}
        <Route path="/:profile" element={<ProfilePage appName="BattleBench" resolveGameIcon={slug => GAME_ICONS[slug]} />} />
        {/* A store or club's news: the index, and one post. */}
        <Route path="/:profile/news" element={<LocationNewsPage appName="BattleBench" />} />
        <Route path="/:profile/news/:post" element={<LocationNewsPage appName="BattleBench" />} />
        {/* One of its pages. Anything that isn't "@name" is sent home. */}
        <Route path="/:profile/:page" element={<LocationNewsPage appName="BattleBench" kind="page" />} />

        {/* ── Protected routes — redirect unauthenticated users to /login,
               then gate on the user's platform access level ── */}
        {appRoutes()}
      </Routes>
    </BrowserRouter>
  );
}
