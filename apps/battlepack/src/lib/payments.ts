/**
 * payments.ts — entry fees, as the app sees them.
 *
 * The app asks; it never decides. The price, whether there is a place and
 * whether somebody has paid are all answered by the database or by Stripe, via
 * the payments-* Edge Functions. See docs/payments-plan.md.
 *
 * AN ORDER IS NOT A PARTICIPANT. Being on the roster and having paid are two
 * facts, and somebody can have either without the other.
 */

import { friendlyError, supabase } from '@battleplans/ui';
import type { Pack } from './packs';

/**
 *   free    nothing to pay
 *   native  Stripe checkout into the host's own account; the place follows the payment
 *   link    the organiser's own payment page; we never see the money
 */
export type PaymentMode = 'free' | 'native' | 'link';

export const CURRENCIES = ['aud', 'nzd', 'gbp', 'eur', 'usd', 'cad'] as const;

/** What the database allows, in cents. */
export const MIN_PRICE_CENTS = 100;
export const MAX_PRICE_CENTS = 200_000;

/** Who an event's money goes to, and how far along their set-up is. */
export interface PaymentSetup {
  seller_id: string | null;
  seller_name: string | null;
  /** Switched on for this store or club by a platform admin. */
  enabled: boolean;
  /** They have a Stripe account with us, finished or not. */
  connected: boolean;
  /** It can take money right now. */
  ready: boolean;
  currency: string | null;
  /** Whether THIS user may connect it: the location's admins only. */
  can_connect: boolean;
}

export interface Order {
  id: string;
  user_id: string;
  source: 'stripe' | 'manual';
  status: 'pending' | 'paid' | 'refunded' | 'expired' | 'voided';
  amount_cents: number | null;
  currency: string | null;
  refunded_cents: number;
  dispute_status: 'open' | 'won' | 'lost' | null;
  created_at: string;
}

export type PaymentOutcome = 'paid' | 'open' | 'expired' | 'refunded';

// ── Pure ─────────────────────────────────────────────────────────────────────

export function formatPrice(cents: number, currency: string, locale?: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);
}

/** The event's price as text, or null when there is none to show. */
export function packPrice(pack: Pick<Pack, 'payment_mode' | 'entry_price_cents' | 'entry_currency'>): string | null {
  if (!pack.payment_mode || pack.payment_mode === 'free') return null;
  return pack.entry_price_cents != null && pack.entry_currency
    ? formatPrice(pack.entry_price_cents, pack.entry_currency)
    : null;
}

/** "40", "$40.50", "1,200" → cents. Blank is null; anything unusable is 'invalid'. */
export function parsePrice(text: string): number | null | 'invalid' {
  const t = text.trim().replace(/^[$£€]\s*/, '').replace(/,(?=\d{3}(\D|$))/g, '');
  if (!t) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return 'invalid';
  const cents = Math.round(Number(t) * 100);
  return cents >= MIN_PRICE_CENTS && cents <= MAX_PRICE_CENTS ? cents : 'invalid';
}

/** A typed link made usable: https assumed when left off. Null is blank. */
export function parsePaymentUrl(text: string): string | null | 'invalid' {
  const t = text.trim();
  if (!t) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`);
    return url.protocol === 'https:' && url.hostname.includes('.') && url.href.length <= 2000 ? url.href : 'invalid';
  } catch {
    return 'invalid';
  }
}

/**
 * The one order that says where each person stands. A live one beats a
 * refunded one, and abandoned or taken-back ones say nothing at all.
 */
export function orderByPerson(orders: Order[]): Map<string, Order> {
  const rank = { paid: 3, pending: 2, refunded: 1, expired: 0, voided: 0 };
  const out = new Map<string, Order>();
  for (const o of [...orders].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    if (rank[o.status] === 0) continue;
    const held = out.get(o.user_id);
    if (!held || rank[o.status] >= rank[held.status]) out.set(o.user_id, o);
  }
  return out;
}

/** A refund from us is due, or possible, only for money that came through us. */
export const paidOnline = (o: Order | undefined | null): o is Order =>
  o?.source === 'stripe' && o.status === 'paid';

export interface PaidLabel { text: string; color: 'success' | 'warning' | 'danger' | 'gray' }

/** What the roster says beside a name. Null when there is nothing to say. */
export function paidLabel(order: Order | undefined, mode: PaymentMode): PaidLabel | null {
  if (order?.dispute_status === 'open') return { text: 'Disputed', color: 'danger' };
  if (order?.dispute_status === 'lost') return { text: 'Dispute lost', color: 'danger' };
  if (order?.status === 'paid') {
    // On a separate link we never see the money: it is the organiser's word.
    if (order.source === 'manual') return { text: mode === 'link' ? 'Paid' : 'Paid in person', color: 'success' };
    return order.refunded_cents > 0
      ? { text: 'Part refunded', color: 'warning' }
      : { text: 'Paid', color: 'success' };
  }
  if (order?.status === 'refunded') return { text: 'Refunded', color: 'gray' };
  if (order?.status === 'pending') return { text: 'Paying now', color: 'warning' };
  return mode !== 'free' ? { text: 'Not paid', color: 'warning' } : null;
}

/**
 * Whether a native event can actually take money. `setup` is undefined until it
 * is known, and not knowing is not the same as not ready.
 */
export function canTakePayment(
  pack: Pick<Pack, 'payment_mode' | 'entry_price_cents' | 'entry_currency'>,
  setup: PaymentSetup | null | undefined,
): boolean {
  if (pack.entry_price_cents == null) return false;
  return !setup || (setup.ready && setup.currency === pack.entry_currency);
}

// ── Reads ────────────────────────────────────────────────────────────────────

/** Null for anybody who cannot edit the event. */
export async function getPaymentSetup(packId: string): Promise<PaymentSetup | null> {
  const { data, error } = await supabase.rpc('battlepack_payment_setup', { p_pack: packId });
  if (error) throw error;
  return (data as PaymentSetup | null) ?? null;
}

const ORDER_COLUMNS = 'id, user_id, source, status, amount_cents, currency, refunded_cents, dispute_status, created_at';

/** Every order on an event. For its organisers; anyone else gets only their own. */
export async function listOrders(packId: string): Promise<Order[]> {
  const { data, error } = await supabase
    .from('battlepack_orders').select(ORDER_COLUMNS).eq('pack_id', packId).order('created_at');
  if (error) throw error;
  return (data ?? []) as Order[];
}

/** Where the signed-in reader stands, or null. */
export async function myOrder(packId: string): Promise<Order | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from('battlepack_orders').select(ORDER_COLUMNS).eq('pack_id', packId).eq('user_id', user.id).order('created_at');
  if (error) throw error;
  return orderByPerson((data ?? []) as Order[]).get(user.id) ?? null;
}

/** Usernames for people who paid and are no longer on the roster. */
export async function handlesFor(ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const { data, error } = await supabase.from('public_profiles').select('id, handle').in('id', ids);
  if (error) throw error;
  return Object.fromEntries((data ?? []).map(r => [r.id as string, (r.handle as string | null) ?? '?']));
}

// ── Writes ───────────────────────────────────────────────────────────────────

/** Money that changed hands some other way: at the till, or on their own link. */
export async function markPaid(packId: string, userId: string, paid: boolean): Promise<void> {
  const { error } = await supabase.rpc('battlepack_mark_paid', { p_pack: packId, p_user: userId, p_paid: paid });
  if (error) throw error;
}

/** Take somebody who has paid off the roster, keeping their money. Ask first. */
export async function removePaid(packId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('battlepack_remove_paid', { p_pack: packId, p_user: userId });
  if (error) throw error;
}

/**
 * Call a payments function. supabase-js reports any refusal as "non-2xx status
 * code" and leaves the sentence we wrote in the response, so it is read out.
 */
async function call<T>(name: string, body: Record<string, unknown>, fallback: string): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error) return data as T;
  const context = (error as { context?: unknown }).context;
  const said = context instanceof Response ? await context.json().catch(() => null) as { error?: string } | null : null;
  throw new Error(said?.error ? friendlyError(said.error, fallback) : fallback);
}

const OFFLINE_PAYMENT = 'Couldn’t reach the payment page. You haven’t been charged. Please try again.';

/** Hold a place and get the page to pay on. `status` instead when they already had paid. */
export function startCheckout(
  slug: string, choice: { faction_id: string | null; team_id: string | null },
): Promise<{ url?: string; status?: PaymentOutcome }> {
  return call('payments-checkout', { action: 'start', slug, ...choice }, OFFLINE_PAYMENT);
}

/** Ask Stripe how a payment went, rather than wait to be told. */
export async function checkPayment(orderId: string): Promise<PaymentOutcome> {
  return (await call<{ status: PaymentOutcome }>(
    'payments-checkout', { action: 'check', order_id: orderId }, 'Couldn’t check your payment.',
  )).status;
}

/** Let go of a held place. If they managed to pay first, the payment wins. */
export async function cancelPayment(orderId: string): Promise<PaymentOutcome> {
  return (await call<{ status: PaymentOutcome }>(
    'payments-checkout', { action: 'cancel', order_id: orderId }, 'Couldn’t cancel that payment.',
  )).status;
}

export async function refundOrder(orderId: string, remove: boolean): Promise<void> {
  await call('payments-refund', { order_id: orderId, remove },
    'Couldn’t confirm that refund. Please check it in your Stripe dashboard before trying again.');
}

/** Start, or carry on, setting up a store's or club's Stripe account. */
export function connectPayments(locationId: string, returnPath: string): Promise<{ url?: string; ready?: boolean }> {
  return call('payments-connect', { action: 'start', location_id: locationId, return_path: returnPath },
    'Couldn’t reach Stripe. Please try again in a moment.');
}

/** Back from Stripe: ask it how things stand. */
export function refreshConnection(locationId: string): Promise<{ ready: boolean; submitted: boolean }> {
  return call('payments-connect', { action: 'refresh', location_id: locationId },
    'Couldn’t reach Stripe. Please try again in a moment.');
}
