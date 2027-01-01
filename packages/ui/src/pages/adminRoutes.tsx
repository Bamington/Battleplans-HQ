/**
 * adminRoutes — the Admin Tools every app carries.
 *
 * One Supabase database sits behind all of them, so a tool that edits it is as
 * relevant in one app as another. Every app mounts this once, inside its
 * protected routes, and gets the hub and the shared tools. Add a shared tool
 * here and to ADMIN_TOOLS (AdminToolsPage) and it is in every app.
 *
 * A tool built on one app's own code (paint packs, card games) stays in that
 * app. It is still listed everywhere: ADMIN_TOOLS names its app and the hub
 * takes the admin across.
 *
 *   {adminRoutes(<BattlePackLogo />)}
 *
 * Called as a function, not rendered: <Routes> only reads <Route>s and
 * fragments out of its children.
 */

import { Route } from 'react-router-dom';
import AdminRoute from '../components/AdminRoute';
import AdminToolsPage from './AdminToolsPage';
import BookableGamesPage from './BookableGamesPage';
import GameFactionsPage from './GameFactionsPage';
import GameScoringPage from './GameScoringPage';
import GameSystemsPage from './GameSystemsPage';
import ManageLocationsPage from './ManageLocationsPage';
import ManageUpdatesPage from './ManageUpdatesPage';
import ManageUsersPage from './ManageUsersPage';
import ReviewGamesPage from './ReviewGamesPage';

export function adminRoutes(logo?: React.ReactNode) {
  return (
    <>
      <Route path="/app/admin"                element={<AdminRoute><AdminToolsPage logo={logo} /></AdminRoute>} />
      <Route path="/app/admin/users"          element={<AdminRoute><ManageUsersPage logo={logo} /></AdminRoute>} />
      <Route path="/app/admin/locations"      element={<AdminRoute><ManageLocationsPage logo={logo} /></AdminRoute>} />
      <Route path="/app/admin/game-systems"   element={<AdminRoute><GameSystemsPage logo={logo} /></AdminRoute>} />
      <Route path="/app/admin/review-games"   element={<AdminRoute><ReviewGamesPage logo={logo} /></AdminRoute>} />
      <Route path="/app/admin/bookable-games" element={<AdminRoute><BookableGamesPage logo={logo} /></AdminRoute>} />
      <Route path="/app/admin/game-factions"  element={<AdminRoute><GameFactionsPage logo={logo} /></AdminRoute>} />
      <Route path="/app/admin/game-scoring"   element={<AdminRoute><GameScoringPage logo={logo} /></AdminRoute>} />
      <Route path="/app/admin/updates"        element={<AdminRoute><ManageUpdatesPage logo={logo} /></AdminRoute>} />
    </>
  );
}
