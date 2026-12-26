import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStatus, hasStoredSession } from '../hooks/useAuthStatus';
import { usePlatformApps } from '../hooks/usePlatformApps';

interface Props {
  /**
   * The app's public landing page. Leave it out for an app that has none, and
   * signed-out visitors go to /login instead.
   */
  landing?: React.ReactElement;
}

/**
 * What every app serves at "/".
 *
 * Signed in goes straight to the app; signed out gets the landing page, or the
 * login form where there isn't one. The landing page used to be served to
 * everybody, which showed signed-in people a "Sign in" button and convinced
 * them they had been logged out.
 *
 * Somebody signed in with no access to THIS app keeps the landing page too: it
 * says more about the app than "isn't available yet" does.
 *
 * The other signed-in visitor who does see the landing page is one who clicked
 * through to it from another marketing page: they asked for it. Those links
 * carry `fromMarketing` in their router state (MarketingLink, in
 * packages/marketing).
 */
export default function RootRoute({ landing }: Props) {
  const status = useAuthStatus();
  const { state } = useLocation();
  const { hasAccess } = usePlatformApps();

  if (landing) {
    if ((state as { fromMarketing?: boolean } | null)?.fromMarketing) return landing;
    // Nothing stored means nobody is signed in, and that is known at once: a
    // first-time visitor never waits on the auth client to see the page.
    if (status === 'signed-out' || (status === 'checking' && !hasStoredSession())) return landing;
  }

  if (landing && status === 'signed-in' && hasAccess === false) return landing;

  if (status === 'checking' || (landing && status === 'signed-in' && hasAccess === null)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-950">
        <p className="font-body text-sm text-gray-400">Loading…</p>
      </div>
    );
  }

  // 'unreachable' goes to the app too: there IS a session, and ProtectedRoute
  // is what says "Reconnecting…" and carries on when the network is back.
  return <Navigate to={status === 'signed-out' ? '/login' : '/app'} replace />;
}
