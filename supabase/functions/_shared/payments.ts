/**
 * payments.ts — what the payments-* functions share.
 *
 * THE DATABASE DECIDES, STRIPE IS ASKED, THIS CARRIES MESSAGES. Whether there is
 * a place, what it costs and who may have it are all answered by the functions
 * in 20261219100000_battlepack_payments.sql. Nothing here trusts a price, an
 * account or an outcome that came from a browser.
 *
 * TEST OR LIVE COMES FROM THE LOCATION, never from which deployment is asking:
 * production and every preview share one database. An `is_test` location uses the
 * test key and everything else the live one, so Test Venue (Safe) can run the
 * whole flow from the production site without real money.
 *
 * Every Stripe call about a payment passes `stripeAccount`: these are direct
 * charges, so the payment lives in the club's or store's account and not ours.
 *
 * Env (`supabase secrets set`, never committed):
 *   STRIPE_TEST_SECRET_KEY,  STRIPE_LIVE_SECRET_KEY
 *   STRIPE_TEST_WEBHOOK_SECRET, STRIPE_LIVE_WEBHOOK_SECRET
 *   RESEND_API_KEY, FROM_EMAIL       shared with the other mail functions
 * Provided by the runtime:
 *   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
 */

import Stripe from 'npm:stripe@23.4.0';
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

/** Where a published event lives. Canonical, never a preview host. */
export const SITE = 'https://battlepack.app';

/**
 * How long a player has to pay. Stripe's minimum is 30 minutes from when the
 * session is made; the extra five mean a retry of a failed first attempt is
 * still asking for a legal time.
 */
const CHECKOUT_MINUTES = 35;

export function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** A message written for the person who will read it. Anything else is logged. */
export class Refusal extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

// ── Clients ───────────────────────────────────────────────────────────────────

const clients = new Map<boolean, Stripe>();

/** The API version is the SDK's own, so upgrading one upgrades both together. */
export function stripeFor(livemode: boolean): Stripe {
  let client = clients.get(livemode);
  if (!client) {
    const key = env(livemode ? 'STRIPE_LIVE_SECRET_KEY' : 'STRIPE_TEST_SECRET_KEY');
    // Swapped keys would charge real cards from a test venue. Refuse to start.
    if (!/^(sk|rk)_(test|live)_/.test(key) || key.includes('_live_') !== livemode) {
      throw new Error(`The ${livemode ? 'live' : 'test'} Stripe key is not a ${livemode ? 'live' : 'test'} key`);
    }
    client = new Stripe(key, { maxNetworkRetries: 2, timeout: 20_000 });
    clients.set(livemode, client);
  }
  return client;
}

export function asService(): SupabaseClient {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// ── Called from a browser ─────────────────────────────────────────────────────

const ALLOWED_HOSTS = ['battlepack.app', 'battleplan.app', 'battlecards.app', 'battlebench.app'];

function isOurOrigin(origin: string): boolean {
  let url: URL;
  try { url = new URL(origin); } catch { return false; }
  // Dev servers, and the Android app, whose pages are served from localhost.
  if (['localhost', '127.0.0.1'].includes(url.hostname)) return ['http:', 'https:'].includes(url.protocol);
  return url.protocol === 'https:'
    && (ALLOWED_HOSTS.includes(url.hostname.replace(/^www\./, '')) || /^[a-z0-9-]+\.vercel\.app$/.test(url.hostname));
}

/**
 * Where to send somebody back to. Real money always returns to the real site; a
 * test payment returns to wherever it is being tested.
 */
export function returnSite(req: Request, livemode: boolean): string {
  const origin = req.headers.get('Origin');
  return !livemode && origin && isOurOrigin(origin) ? origin : SITE;
}

/**
 * The same, for connecting a club, which can start in any of our apps. Their
 * sign-in belongs to the one they left, so a live club goes back there too,
 * as long as it is one of the real sites.
 */
export function returnApp(req: Request, livemode: boolean): string {
  const origin = req.headers.get('Origin');
  const real = !!origin && ALLOWED_HOSTS.some(h => origin === `https://${h}` || origin === `https://www.${h}`);
  return real ? origin : returnSite(req, livemode);
}

export interface Caller { id: string; email: string | null; db: SupabaseClient }

/**
 * A POST from one of our pages by somebody signed in. `handle` returns the body
 * to send; a Refusal becomes its own message, and anything else becomes
 * `fallback`, with the real reason in the log.
 */
export function browserFunction(
  name: string,
  fallback: string,
  handle: (body: Record<string, unknown>, caller: Caller, req: Request) => Promise<unknown>,
): (req: Request) => Promise<Response> {
  return async (req) => {
    const origin = req.headers.get('Origin');
    const ours = !origin || isOurOrigin(origin);
    const headers: Record<string, string> = {
      'Access-Control-Allow-Origin': origin && ours ? origin : 'null',
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Vary': 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });

    if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
    if (!ours) return json(403, { error: 'Origin not allowed' });

    try {
      const token = /^bearer\s+(.+)$/i.exec(req.headers.get('Authorization') ?? '')?.[1]?.trim();
      if (!token) throw new Refusal('Please sign in first.', 401);
      // The caller's own client: what it may read and do is what they may.
      const db = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
      const { data: { user }, error } = await db.auth.getUser(token);
      if (error || !user) throw new Refusal('Please sign in again.', 401);

      const body = await req.json().catch(() => null);
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Refusal('That request didn’t make sense.');
      return json(200, await handle(body as Record<string, unknown>, { id: user.id, email: user.email ?? null, db }, req));
    } catch (e) {
      if (e instanceof Refusal) return json(e.status, { error: e.message });
      console.error(`${name}:`, e);
      return json(500, { error: fallback });
    }
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function uuid(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new Refusal('That request didn’t make sense.');
  return value;
}

export function optionalUuid(value: unknown): string | null {
  return value == null ? null : uuid(value);
}

/** Call a database function, keeping the sentences it wrote for people. */
export async function rpc<T>(db: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) {
    // Ours are sentences. Postgres's own name a constraint, a relation or a key.
    const technical = /violates|duplicate key|permission denied|relation|column|function|syntax|schema cache/i;
    const ours = ['42501', 'P0001', 'P0002', '22023', '23503', '23505', '23514'].includes(error.code);
    if (ours && !technical.test(error.message)) throw new Refusal(error.message);
    throw new Error(`${fn}: ${error.code} ${error.message}`);
  }
  return data as T;
}

// ── Orders ────────────────────────────────────────────────────────────────────

export interface Order {
  id: string;
  pack_id: string | null;
  pack_name: string;
  user_id: string;
  location_id: string | null;
  source: 'stripe' | 'manual';
  status: 'pending' | 'paid' | 'refunded' | 'expired' | 'voided';
  amount_cents: number;
  currency: string;
  livemode: boolean;
  stripe_account_id: string;
  checkout_session_id: string | null;
  payment_intent_id: string | null;
  created_at: string;
  needs_refund: boolean;
  emailed_at: string | null;
}

export async function readOrder(db: SupabaseClient, id: string): Promise<Order | null> {
  const { data, error } = await db.from('battlepack_orders').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(`reading order ${id}: ${error.message}`);
  return data as Order | null;
}

const on = (order: Order) => ({ stripeAccount: order.stripe_account_id });

/** Make the page the player pays on. */
export function createSession(
  order: Order, slug: string, email: string | null, site: string,
): Promise<Stripe.Checkout.Session> {
  const about = { order_id: order.id, pack_id: order.pack_id ?? '' };
  const back = (result: string) => `${site}/${slug}?payment=${result}&order=${order.id}`;
  return stripeFor(order.livemode).checkout.sessions.create({
    mode: 'payment',
    // Cards, which brings Apple Pay and Google Pay. Bank debits take days to
    // confirm, and nobody's place can be a maybe for days.
    allowed_payment_method_types: ['card'],
    line_items: [{
      quantity: 1,
      price_data: {
        currency: order.currency,
        unit_amount: order.amount_cents,
        product_data: { name: `Entry: ${order.pack_name}`.slice(0, 250) },
      },
    }],
    // The price is the price. Converting it would also stop the amount matching.
    adaptive_pricing: { enabled: false },
    client_reference_id: order.id,
    metadata: about,
    payment_intent_data: {
      metadata: about,
      description: `Entry: ${order.pack_name}`.slice(0, 250),
      ...(email ? { receipt_email: email } : {}),
    },
    ...(email ? { customer_email: email } : {}),
    expires_at: Math.floor(Date.parse(order.created_at) / 1000) + CHECKOUT_MINUTES * 60,
    success_url: back('done'),
    cancel_url: back('cancelled'),
  }, {
    ...on(order),
    // One order, one session, however many times the button is pressed.
    idempotencyKey: `checkout-${order.id}`,
  });
}

/**
 * The session Stripe holds for an order, or null if there is none.
 *
 * An order with no session recorded may still have one: we could have died
 * between Stripe making it and our writing it down. So it is looked for, rather
 * than assumed not to exist.
 */
async function findSession(order: Order): Promise<Stripe.Checkout.Session | null> {
  const { sessions } = stripeFor(order.livemode).checkout;
  if (order.checkout_session_id) return await sessions.retrieve(order.checkout_session_id, {}, on(order));
  const made = Math.floor(Date.parse(order.created_at) / 1000);
  const recent = sessions.list({ created: { gte: made - 60, lte: made + 3600 }, limit: 100 }, on(order));
  for await (const s of recent) if (s.client_reference_id === order.id) return s;
  return null;
}

export type Outcome = 'paid' | 'open' | 'expired' | 'refunded';

/**
 * Make an order agree with Stripe. The one way a held place is let go, and the
 * safety net for a webhook that never came.
 *
 * `cancel` ends an open checkout first. If the player managed to pay in the
 * meantime Stripe refuses, and the payment wins.
 */
export async function reconcile(db: SupabaseClient, order: Order, cancel = false): Promise<Outcome> {
  if (order.needs_refund) return (await refundUnseatable(db, order), 'refunded');
  if (order.status !== 'pending') return order.status === 'paid' ? 'paid' : order.status === 'refunded' ? 'refunded' : 'expired';

  let session = await findSession(order);
  if (!session) {
    // Too young to be sure: somebody may be making it this moment.
    if (Date.now() - Date.parse(order.created_at) < 10 * 60_000) return 'open';
    await rpc(db, 'battlepack_expire_order', { p_order: order.id });
    return 'expired';
  }

  if (session.status === 'open' && cancel) {
    const { sessions } = stripeFor(order.livemode).checkout;
    try {
      session = await sessions.expire(session.id, {}, on(order));
    } catch (e) {
      if (!(e instanceof Stripe.errors.StripeInvalidRequestError)) throw e;
      session = await sessions.retrieve(session.id, {}, on(order));
    }
  }

  if (session.status === 'complete') return await settle(db, session, order.stripe_account_id);
  if (session.status === 'expired') {
    await rpc(db, 'battlepack_expire_order', { p_order: order.id });
    return 'expired';
  }
  return 'open';
}

/**
 * A finished checkout: give the place, or give the money back. Safe to repeat,
 * and repeated on purpose whenever an earlier attempt stopped halfway.
 */
export async function settle(
  db: SupabaseClient, session: Stripe.Checkout.Session, account: string,
): Promise<Outcome> {
  if (session.payment_status !== 'paid') return 'open';
  const orderId = session.metadata?.order_id ?? session.client_reference_id;
  if (!orderId || !UUID.test(orderId)) throw new Error(`session ${session.id} names no order`);
  const intent = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
  if (!intent) throw new Error(`session ${session.id} has no payment`);

  const answer = await rpc<'seated' | 'already' | 'unseatable'>(db, 'battlepack_complete_order', {
    p_order: orderId, p_session: session.id, p_intent: intent, p_account: account,
    p_amount: session.amount_total, p_currency: session.currency, p_livemode: session.livemode,
  });
  const order = await readOrder(db, orderId);
  if (!order) throw new Error(`order ${orderId} vanished`);

  if (answer === 'unseatable') {
    await refundUnseatable(db, order);
    return 'refunded';
  }
  if (order.status !== 'paid') return 'refunded';
  await confirmByEmail(db, order);
  return 'paid';
}

// ── Refunds ───────────────────────────────────────────────────────────────────

/** Copy what Stripe has refunded onto the order. Reads it fresh, so order of arrival doesn't matter. */
export async function syncRefund(
  db: SupabaseClient, livemode: boolean, account: string, intentId: string,
): Promise<string | null> {
  const intent = await stripeFor(livemode).paymentIntents.retrieve(
    intentId, { expand: ['latest_charge'] }, { stripeAccount: account },
  );
  const charge = intent.latest_charge as Stripe.Charge | null;
  if (!charge) return null;
  return await rpc<string | null>(db, 'battlepack_record_refund', {
    p_intent: intentId, p_account: account, p_refunded: charge.amount_refunded,
  });
}

/**
 * Refund all of what is left. With no amount Stripe refunds the remainder and
 * refuses a second go, so pressing twice cannot refund twice.
 */
export async function refundInFull(db: SupabaseClient, order: Order): Promise<string | null> {
  if (!order.payment_intent_id) throw new Error(`order ${order.id} has no payment to refund`);
  try {
    await stripeFor(order.livemode).refunds.create({
      payment_intent: order.payment_intent_id,
      metadata: { order_id: order.id },
    }, on(order));
  } catch (e) {
    if (!(e instanceof Stripe.errors.StripeInvalidRequestError && e.code === 'charge_already_refunded')) throw e;
  }
  return await syncRefund(db, order.livemode, order.stripe_account_id, order.payment_intent_id);
}

async function refundUnseatable(db: SupabaseClient, order: Order): Promise<void> {
  console.error(`order ${order.id}: paid with no place to give, refunding`);
  const status = await refundInFull(db, order);
  if (status !== 'refunded') throw new Error(`order ${order.id}: refund is not complete (${status})`);
  await sendMail(db, order, {
    subject: `Refunded: ${order.pack_name}`,
    heading: 'We couldn’t give you a place',
    accent: '#b91c1c',
    lines: [
      `Your payment for ${order.pack_name} went through, but there was no place left to give you by the time it arrived.`,
      `We have refunded all of it: ${money(order)}. It usually takes a few working days to reach your card.`,
    ],
  });
}

// ── Email ─────────────────────────────────────────────────────────────────────

export function money(order: Pick<Order, 'amount_cents' | 'currency'>): string {
  return `${order.currency.toUpperCase()} ${(order.amount_cents / 100).toFixed(2)}`;
}

/** Once per order. Claimed before sending, and given back if the send fails. */
async function confirmByEmail(db: SupabaseClient, order: Order): Promise<void> {
  if (order.emailed_at) return;
  const { data: claimed, error } = await db.from('battlepack_orders')
    .update({ emailed_at: new Date().toISOString() })
    .eq('id', order.id).is('emailed_at', null).select('id');
  if (error || !claimed?.length) {
    if (error) console.error(`order ${order.id}: could not claim the confirmation`, error.message);
    return;
  }
  const sent = await sendMail(db, order, {
    subject: `You’re in: ${order.pack_name}`,
    heading: 'You’re in',
    accent: '#059669',
    lines: [
      `Your entry to ${order.pack_name} is paid and your place is confirmed.`,
      `You paid ${money(order)}.`,
      'If you can’t make it, contact the organiser about a refund.',
    ],
  });
  if (!sent) await db.from('battlepack_orders').update({ emailed_at: null }).eq('id', order.id);
}

function esc(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Never throws. The money and the place are settled by now, and a mail problem
 * must not make Stripe think they weren't.
 */
async function sendMail(
  db: SupabaseClient, order: Order,
  mail: { subject: string; heading: string; accent: string; lines: string[] },
): Promise<boolean> {
  try {
    const { data: { user } } = await db.auth.admin.getUserById(order.user_id);
    if (!user?.email) return true; // Nobody to write to, which will not change.
    const [{ data: pack }, { data: seller }] = await Promise.all([
      db.from('battlepacks').select('slug').eq('id', order.pack_id ?? '00000000-0000-0000-0000-000000000000').maybeSingle(),
      db.from('locations').select('name').eq('id', order.location_id ?? '00000000-0000-0000-0000-000000000000').maybeSingle(),
    ]);
    const url = pack?.slug ? `${SITE}/${pack.slug}` : null;
    const soldBy = seller?.name ? `Sold by ${seller.name}, through BattlePack.` : 'Sold through BattlePack.';
    const test = order.livemode ? '' : 'This was a test payment. No money moved.';

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head>
<body style="font-family:Arial,sans-serif;line-height:1.6;color:#333;max-width:600px;margin:0 auto;padding:20px">
<h1 style="background:${mail.accent};color:#fff;padding:20px;border-radius:8px 8px 0 0;margin:0;font-size:22px">${esc(mail.heading)}</h1>
<div style="background:#f9fafb;padding:20px;border-radius:0 0 8px 8px">
${mail.lines.map(l => `<p>${esc(l)}</p>`).join('\n')}
${url ? `<p><a href="${esc(url)}" style="display:inline-block;background:${mail.accent};color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">View the event</a></p>` : ''}
<p style="font-size:12px;color:#6b7280">${esc([soldBy, test].filter(Boolean).join(' '))}</p>
</div></body></html>`;
    const text = [...mail.lines, url, soldBy, test].filter(Boolean).join('\n\n');

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env('FROM_EMAIL'), to: [user.email], subject: mail.subject, html, text }),
    });
    if (!res.ok) throw new Error(`Resend said ${res.status}: ${await res.text()}`);
    return true;
  } catch (e) {
    console.error(`order ${order.id}: email not sent`, e);
    return false;
  }
}
