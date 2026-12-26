/**
 * wrappedRoutes — Wrapped's one screen, for an app to mount inside its
 * protected routes. Admins only until launch, and nothing links to it yet.
 * Launching is taking AdminRoute off and adding the home screen card.
 *
 * Called as a function, not rendered: see adminRoutes.
 */

import { Route } from 'react-router-dom';
import AdminRoute from '../components/AdminRoute';
import WrappedPage from './WrappedPage';

export const wrappedRoutes = () => (
  <Route path="/app/wrapped/:year" element={<AdminRoute><WrappedPage /></AdminRoute>} />
);
