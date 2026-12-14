/**
 * Login.tsx — Pre-login screen
 *
 * Landing page for unauthenticated users. Presents three paths:
 *   1. Sign in with an email address and password
 *   2. Create a new account with email and password
 *   3. Continue with Google (OAuth)
 *
 * Matches the Figma "App (Pre-Login)" frame (node 170:1730).
 *
 * Route: /login
 */

import { useState, useEffect } from 'react';
import AppNavbar from '../components/AppNavbar';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase, authRedirectTo, useAuthDestination } from '@battleplans/ui';
import { Input } from '@battleplans/ui';
import { Button } from '@battleplans/ui';
import { friendlyError, passwordResetError } from '@battleplans/ui';

// ── Inline icons ──────────────────────────────────────────────────────────────

const EmailIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="2" y="3.333" width="12" height="9.334" rx="1.333" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M2 5.333 8 9.333l6-4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const LockIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="3" y="7.333" width="10" height="7.334" rx="1.333" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M5.333 7.333V5.333a2.667 2.667 0 0 1 5.334 0v2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const GoogleIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05" />
    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
  </svg>
);

// ── Post-sign-in destination ─────────────────────────────────────────────────

/**
 * Where to send the user once they're signed in. Normally /app, but someone who
 * arrived from a shared deck link should land back on that deck rather than on
 * a home screen that has no idea why they came.
 *
 * Only same-site absolute paths are honoured. Anything else — a full URL, a
 * protocol-relative `//evil.example` — falls back to /app, so the parameter
 * can't be used to bounce a freshly signed-in user off-site.
 */
function safeNext(raw: string | null): string {
  if (!raw) return '/app';
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/app';
  return raw;
}

// ── Page ──────────────────────────────────────────────────────────────────────

type Mode = 'signin' | 'signup';

export default function Login() {
  const navigate = useNavigate();
  // ALREADY SIGNED IN? THEN THIS IS NOT THE PAGE. A bookmark, a home-screen
  // icon saved from here, or the landing page's own Log in button all arrive
  // with a perfectly good session in storage, and the form used to be shown
  // regardless — so people signed in again, and again. Straight through to
  // the app instead. Waits while the server is unreachable rather than
  // showing the form: the session is still there, the network is not.
  const destination = useAuthDestination('/app', '/login');
  useEffect(() => {
    if (destination === '/app') navigate('/app', { replace: true });
  }, [destination, navigate]);

  const [searchParams] = useSearchParams();
  const next = safeNext(searchParams.get('next'));

  // ── Form state ──────────────────────────────────────────────────────────────
  const [mode,            setMode]            = useState<Mode>('signin');
  const [email,           setEmail]           = useState('');
  const [password,        setPassword]        = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading,         setLoading]         = useState(false);
  const [error,           setError]           = useState<string | null>(null);
  const [success,         setSuccess]         = useState<string | null>(null);

  // ── Mode switching ───────────────────────────────────────────────────────────

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setSuccess(null);
    setPassword('');
    setConfirmPassword('');
  }

  // ── Handlers ─────────────────────────────────────────────────────────────────

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    if (mode === 'signin') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setError(friendlyError(error));
        setLoading(false);
      } else {
        navigate(next);
      }
    } else {
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        setLoading(false);
        return;
      }
      const { error } = await supabase.auth.signUp({
        email,
        password,
        // Without this the confirmation link uses the project's single Site
        // URL, so signing up here would mail you a link into a different app.
        options: { emailRedirectTo: authRedirectTo() },
      });
      setLoading(false);
      if (error) {
        setError(friendlyError(error));
      } else {
        setSuccess('Account created! Check your email to confirm before signing in.');
      }
    }
  }

  async function handleGoogleSignIn() {
    setLoading(true);
    setError(null);
    // The destination rides along on the callback URL so a Google sign-in
    // returns to the same place a password sign-in would.
    const callback = next === '/app'
      ? authRedirectTo()
      : `${authRedirectTo()}?next=${encodeURIComponent(next)}`;

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: callback },
    });
    // signInWithOAuth triggers a browser redirect — if we reach this point it failed.
    if (error) {
      setError(friendlyError(error));
      setLoading(false);
    }
  }

  async function handleForgotPassword(e: React.MouseEvent) {
    e.preventDefault();
    if (!email) {
      setError('Enter your email address above, then click "Lost password?".');
      return;
    }
    setLoading(true);
    setError(null);

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: authRedirectTo('/auth/reset-password'),
    });

    setLoading(false);
    if (error) {
      setError(passwordResetError(error));
    } else {
      setError('Password reset email sent — check your inbox.');
    }
  }

  // ── Render ───────────────────────────────────────────────────────────────────

  const isSignIn = mode === 'signin';

  return (
    <div className="min-h-screen flex flex-col bg-gray-950">

      {/* ── Navbar ────────────────────────────────────────────────────── */}
      <AppNavbar />

      {/* ── Body ──────────────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col items-center justify-center gap-2.5 p-3">

        <div className="flex-1 flex items-center justify-center w-full">

          {/* ── Login card ──────────────────────────────────────────────── */}
          <div className="bg-gray-800 border border-gray-700 rounded-lg shadow-md flex flex-col md:flex-row overflow-hidden w-full md:w-auto">

            {/* ── Left column: Auth form ── */}
            {success ? (

              /* ── Success state (shown after email sign-up) ── */
              <div className="w-full md:w-[450px] p-5 flex flex-col gap-4 justify-center">
                <h1 className="font-heading text-white text-[19.8px] leading-7 tracking-[-0.5px]">
                  Check your email
                </h1>
                <p className="font-body text-base text-gray-300 leading-6">
                  {success}
                </p>
                <Button
                  className="w-full"
                  variant="outline"
                  color="secondary"
                  type="button"
                  onClick={() => switchMode('signin')}
                >
                  Back to sign in
                </Button>
              </div>

            ) : (

              <form
                className="w-full md:w-[450px] p-5 flex flex-col gap-4"
                onSubmit={handleSubmit}
              >

                <h1 className="font-heading text-white text-[19.8px] leading-7 tracking-[-0.5px]">
                  {isSignIn ? 'Sign in to BattleCards' : 'Create your account'}
                </h1>

                <Input
                  label="Email"
                  type="email"
                  placeholder="name@battlecards.app"
                  leftIcon={<EmailIcon />}
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  state={error ? 'error' : 'default'}
                  required
                />

                <Input
                  label="Password"
                  type="password"
                  placeholder="••••••••"
                  leftIcon={<LockIcon />}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  state={error ? 'error' : 'default'}
                  helperText={isSignIn && error ? error : undefined}
                  required
                />

                {!isSignIn && (
                  <Input
                    label="Confirm password"
                    type="password"
                    placeholder="••••••••"
                    leftIcon={<LockIcon />}
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    state={error ? 'error' : 'default'}
                    helperText={error ?? undefined}
                    required
                  />
                )}

                {/* Lost password — sign in only */}
                {/* No "Remember me": the session is ALWAYS kept on this
                    device, so a switch for it would be a promise about
                    behaviour that does not change. The one that was here was
                    wired to nothing and defaulted to off. */}
                {isSignIn && (
                  <div className="flex items-center justify-end w-full">
                    <a
                      href="#"
                      className="font-body font-medium text-base text-blue-400 underline"
                      onClick={handleForgotPassword}
                    >
                      Lost password?
                    </a>
                  </div>
                )}

                <Button className="w-full" type="submit" disabled={loading}>
                  {loading
                    ? (isSignIn ? 'Signing in…' : 'Creating account…')
                    : (isSignIn ? 'Sign in'    : 'Create account')}
                </Button>

                <Button
                  className="w-full"
                  variant="outline"
                  color="secondary"
                  type="button"
                  leftIcon={<GoogleIcon />}
                  disabled={loading}
                  onClick={handleGoogleSignIn}
                >
                  Continue with Google
                </Button>

                <p className="font-body text-sm text-center text-[#d1d5dc]">
                  {isSignIn ? (
                    <>
                      No account?{' '}
                      <a
                        href="#"
                        className="font-medium text-[#51a2ff] underline"
                        onClick={e => { e.preventDefault(); switchMode('signup'); }}
                      >
                        Create one
                      </a>
                    </>
                  ) : (
                    <>
                      Already have an account?{' '}
                      <a
                        href="#"
                        className="font-medium text-[#51a2ff] underline"
                        onClick={e => { e.preventDefault(); switchMode('signin'); }}
                      >
                        Sign in
                      </a>
                    </>
                  )}
                </p>

              </form>

            )}

          </div>
        </div>

        {/* ── Version footer ──────────────────────────────────────────── */}
        <div className="shrink-0 flex items-center gap-3 font-body font-bold text-xs text-gray-800 tracking-[1.2px] uppercase">
          <div className="flex items-center gap-1">
            <span>BattleCards version</span>
            <span>{__APP_VERSION__}</span>
          </div>
          <span>-</span>
          <div className="flex items-center gap-1">
            <span>Build date</span>
            <span>{__APP_BUILD_DATE__}</span>
          </div>
        </div>

      </div>
    </div>
  );
}
