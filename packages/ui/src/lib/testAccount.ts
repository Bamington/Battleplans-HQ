/**
 * testAccount.ts — an admin's own dummy account, for trying things out.
 *
 * Unlike "view as" (impersonation.ts), which changes only what an admin is
 * shown, this is a real sign-in to a different account with its own data. The
 * test-account Edge Function decides who may and which account; there is one
 * per admin, and it can't open anybody else's.
 *
 * The admin's own session is set aside in localStorage, where the live one
 * already sits, and put back by leaveTestAccount(). Nothing else uses it in the
 * meantime, so its refresh token is still good however long that takes.
 */

import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { friendlyError } from './errors';
import { setImpersonatedRole } from './impersonation';

const OWN_SESSION_KEY = 'bp_own_session';

/** Load the app afresh: everything on screen belongs to the last account. */
const restart = (path: string) => window.location.assign(path);

/** Forget the session set aside. Called on logout, so it can't outlive it. */
export function forgetOwnSession(): void {
  try { window.localStorage.removeItem(OWN_SESSION_KEY); } catch { /* storage off: nothing was kept */ }
}

/** Sign in to the test account. Resolves with a message only if it failed. */
export async function enterTestAccount(): Promise<string | null> {
  const failed = 'Couldn’t open your test account. Please try again.';
  try {
    const { data, error } = await supabase.functions.invoke<{ token_hash: string }>('test-account');
    if (error || !data?.token_hash) {
      // The function's own message is in the response body, not on the error.
      const body = await (error as { context?: Response } | null)?.context?.json?.().catch(() => null);
      return friendlyError(body?.error ?? error, failed);
    }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return failed;
    window.localStorage.setItem(OWN_SESSION_KEY, JSON.stringify({
      access_token: session.access_token, refresh_token: session.refresh_token,
    }));
    const { error: signInError } = await supabase.auth.verifyOtp({ token_hash: data.token_hash, type: 'magiclink' });
    if (signInError) { forgetOwnSession(); return friendlyError(signInError, failed); }
  } catch (e) {
    return friendlyError(e, failed);
  }
  setImpersonatedRole(null);
  restart('/app');
  return null;
}

/** Back to the admin's own account, or to the login page if their session
 *  isn't here (the test account was carried over from another app). */
export async function leaveTestAccount(): Promise<void> {
  let own: { access_token: string; refresh_token: string } | null = null;
  try { own = JSON.parse(window.localStorage.getItem(OWN_SESSION_KEY) ?? 'null'); } catch { /* unreadable: log in again */ }
  forgetOwnSession();
  await supabase.auth.signOut({ scope: 'local' });
  const { error } = own ? await supabase.auth.setSession(own) : { error: true };
  restart(error ? '/login' : '/app');
}

/** Whether the signed-in account is a test account. */
export function useIsTestAccount(): boolean {
  const [isTest, setIsTest] = useState(false);
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsTest(session?.user.app_metadata?.test_account === true);
    });
    return () => subscription.unsubscribe();
  }, []);
  return isTest;
}
