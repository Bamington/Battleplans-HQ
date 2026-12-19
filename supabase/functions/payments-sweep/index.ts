/**
 * payments-sweep — asks Stripe about orders that have been quiet too long.
 *
 * Normally has nothing to do. It exists for the webhook that never came, and the
 * function that died between taking money and dealing with it: without it, an
 * abandoned checkout could hold a place in an event for ever.
 *
 * Called every ten minutes by battlepack_sweep_orders() (pg_cron), and only when
 * there is something to look at. Never by a browser: the shared secret is the
 * one the other trigger-called functions use.
 */

import { asService, type Order, reconcile } from '../_shared/payments.ts';

/** Past the 35 minutes a checkout lasts, with room for Stripe's own message. */
const QUIET_MINUTES = 45;
const BATCH = 50;

Deno.serve(async (req) => {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  const secret = Deno.env.get('PACK_WEBHOOK_SECRET') ?? Deno.env.get('BOOKING_WEBHOOK_SECRET');
  if (!secret) {
    console.error('payments-sweep: no shared secret is configured');
    return json(500, { error: 'Not configured' });
  }
  if (req.headers.get('x-booking-secret') !== secret) return json(401, { error: 'Unauthorized' });

  const db = asService();
  const before = new Date(Date.now() - QUIET_MINUTES * 60_000).toISOString();
  const [quiet, owed] = await Promise.all([
    db.from('battlepack_orders').select('*').eq('status', 'pending').lt('created_at', before).order('created_at').limit(BATCH),
    db.from('battlepack_orders').select('*').eq('needs_refund', true).order('created_at').limit(BATCH),
  ]);
  if (quiet.error || owed.error) {
    console.error('payments-sweep: could not read orders', quiet.error ?? owed.error);
    return json(500, { error: 'Could not read orders' });
  }

  const orders = new Map([...owed.data, ...quiet.data].map(o => [o.id, o as Order]));
  const tally: Record<string, number> = {};
  for (const order of orders.values()) {
    let result: string;
    try {
      result = await reconcile(db, order);
    } catch (e) {
      // One club's trouble must not stop the rest.
      console.error(`payments-sweep: order ${order.id}`, e);
      result = 'failed';
    }
    tally[result] = (tally[result] ?? 0) + 1;
  }
  return json(200, tally);
});
