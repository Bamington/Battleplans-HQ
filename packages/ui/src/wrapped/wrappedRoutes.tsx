/**
 * wrappedRoutes — the After Action Report's one screen (yours, or a store's), for an app to mount
 * inside its protected routes. WrappedCard is what links to it.
 *
 * Called as a function, not rendered: see adminRoutes.
 */

import { Route } from 'react-router-dom';
import WrappedPage from './WrappedPage';
import { REPORT_PATH } from './reportYear';

export const wrappedRoutes = () => (
  <>
    <Route path={`${REPORT_PATH}/:year`} element={<WrappedPage />} />
    <Route path={`${REPORT_PATH}/:year/:locationId`} element={<WrappedPage />} />
  </>
);
