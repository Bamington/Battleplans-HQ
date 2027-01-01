/**
 * test-account — signs an admin in to their own dummy account, creating it the
 * first time.
 *
 * Contract — POST, `Authorization: Bearer <caller's access token>`:
 *   → 200 { token_hash }   redeem with
 *                          supabase.auth.verifyOtp({ token_hash, type: 'magiclink' })
 *   → 401 / 403 { error }  not signed in / not an admin
 *
 * This hands out a session for an account that isn't the caller's, so what it
 * will NOT do matters most:
 *   - It takes no account id, email or any other choice from the caller. The
 *     only account it can open is the one test_accounts has against them.
 *   - It only records an account it has just created itself. One that already
 *     exists is never adopted, whatever its address.
 *   - It refuses if that account has somehow become an admin.
 *
 * The account has no password, and its address is on a subdomain with no
 * mailbox, so this is the only way in. `app_metadata.test_account` marks it
 * for the app's banner; a user can't edit their own app_metadata.
 *
 * Env: provided by the Supabase runtime, as in auth-handoff.
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ── CORS (as in auth-handoff) ────────────────────────────────────────────────

const ALLOWED_HOSTS = [
  'battleplan.app',
  'battlecards.app',
  'battlebench.app',
  'battlepack.app',
];

/** True for our own apps, any of their Vercel deployments, and localhost dev. */
function isAllowedOrigin(origin: string): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.protocol === 'https:') {
    if (ALLOWED_HOSTS.includes(url.hostname.replace(/^www\./, ''))) return true;
    if (/^[a-z0-9-]+\.vercel\.app$/.test(url.hostname)) return true;
  }
  if (url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')) {
    return true;
  }
  return false;
}

function corsHeaders(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin && isAllowedOrigin(origin) ? origin : 'null',
    // supabase-js adds apikey and x-client-info to every functions.invoke(). Leave
    // one out and the browser refuses the preflight, so the call never arrives
    // and the switcher silently does without a hand-off.
    'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info, x-supabase-api-version',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

// ── Handler ───────────────────────────────────────────────────────────────────

serve(async (req: Request) => {
  const origin = req.headers.get('Origin');
  const cors = corsHeaders(origin);

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });

  if (req.method !== 'POST') {
    return json(405, { error: 'Use POST.' });
  }

  // A browser always sends one, and nothing else has business here.
  if (!origin || !isAllowedOrigin(origin)) {
    return json(403, { error: 'Test accounts can’t be used from here.' });
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return json(401, { error: 'Sign in to use a test account.' });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceKey) {
    console.error('test-account: missing Supabase environment variables');
    return json(500, { error: 'Test accounts are unavailable right now.' });
  }

  // Identify the caller from their own access token. Using the anon key here
  // (not the service role) means an expired or forged token simply fails.
  const asCaller = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // The token has to be passed to getUser() explicitly. Bare getUser() resolves
  // the caller from the client's own stored session, which is always empty in a
  // function — it fails identically for a valid and a forged token, so the
  // mistake is invisible without a real one to test against.
  const token = authHeader.slice('bearer '.length).trim();
  const { data: { user }, error: userError } = await asCaller.auth.getUser(token);
  if (userError || !user) {
    console.error('test-account: caller not authenticated', userError);
    return json(401, { error: 'Sign in to use a test account.' });
  }

  const asAdmin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const unavailable = (what: string, detail: unknown) => {
    console.error(`test-account: ${what}`, detail);
    return json(500, { error: 'Couldn’t open your test account. Please try again.' });
  };
  const roleOf = async (id: string) => {
    const { data, error } = await asAdmin.from('user_profiles').select('role').eq('id', id).maybeSingle();
    return { role: (data?.role as string | undefined) ?? null, error };
  };

  // The stored role, never one the caller claims.
  const caller = await roleOf(user.id);
  if (caller.error) return unavailable('caller role', caller.error);
  if (caller.role !== 'admin') return json(403, { error: 'Only admins can use a test account.' });

  const { data: row, error: rowError } = await asAdmin.from('test_accounts')
    .select('user_id').eq('owner_id', user.id).maybeSingle();
  if (rowError) return unavailable('lookup', rowError);

  let email: string | undefined;
  if (row) {
    const { data, error } = await asAdmin.auth.admin.getUserById(row.user_id);
    if (error || !data.user?.email) return unavailable('load account', error);
    const target = await roleOf(row.user_id);
    if (target.error) return unavailable('account role', target.error);
    if (target.role === 'admin') return json(403, { error: 'Your test account has been made an admin, so it can’t be opened this way.' });
    email = data.user.email;
  } else {
    const { data, error } = await asAdmin.auth.admin.createUser({
      email: `test-${crypto.randomUUID().slice(0, 8)}@test.battleplan.app`,
      email_confirm: true,
      app_metadata: { test_account: true },
    });
    if (error || !data.user?.email) return unavailable('create account', error);
    const id = data.user.id;

    // Named so anyone who meets it knows what it is, and a beta tester so it
    // can open every app.
    const { error: profileError } = await asAdmin.from('user_profiles')
      .update({ username: 'Test Account', role: 'beta_tester' }).eq('id', id);
    const { error: insertError } = profileError
      ? { error: profileError }
      : await asAdmin.from('test_accounts').insert({ user_id: id, owner_id: user.id });
    if (insertError) {
      // Just made, and nobody has used it: don't leave it lying around.
      await asAdmin.auth.admin.deleteUser(id);
      return unavailable('record account', insertError);
    }
    email = data.user.email;
  }

  // Generates the link without sending it.
  const { data: link, error: linkError } = await asAdmin.auth.admin.generateLink({ type: 'magiclink', email });
  const tokenHash = link?.properties?.hashed_token;
  if (linkError || !tokenHash) return unavailable('generateLink', linkError);

  console.log(`test-account: ${user.id} opened their test account`);
  return json(200, { token_hash: tokenHash });
});
