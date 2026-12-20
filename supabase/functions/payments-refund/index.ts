/**
 * payments-refund — an organiser giving somebody's money back, in full.
 *
 * Contract — POST, signed in as somebody who can edit the event, or an admin of
 * the store or club that was paid:
 *   { order_id, remove }   → { status: 'refunded', removed }
 *
 * `remove` also takes them off the roster. Two separate facts, because an
 * organiser may refund somebody who is still playing. The caller has asked first.
 *
 * The refund comes out of the club's Stripe balance. Stripe keeps its fee.
 */

import Stripe from 'npm:stripe@23.4.0';
import { asService, browserFunction, readOrder, refundInFull, Refusal, rpc, uuid } from '../_shared/payments.ts';

Deno.serve(browserFunction(
  'payments-refund',
  'Couldn’t refund that payment. Please check it in your Stripe dashboard before trying again.',
  async (body, caller) => {
    const db = asService();
    const order = await readOrder(db, uuid(body.order_id));
    const allowed = order && (
      (order.pack_id && await rpc<boolean>(caller.db, 'can_edit_battlepack', { pack: order.pack_id }))
      || (order.location_id && await rpc<boolean>(caller.db, 'administers_location', { target: order.location_id }))
    );
    if (!order || !allowed) throw new Refusal('We couldn’t find that payment.', 404);
    if (order.source !== 'stripe') throw new Refusal('That was paid in person, so there is nothing to refund here.');
    if (order.status !== 'paid' && order.status !== 'refunded') throw new Refusal('That payment never went through.');

    let status: string | null = order.status;
    if (status === 'paid') {
      try {
        status = await refundInFull(db, order);
      } catch (e) {
        if (!(e instanceof Stripe.errors.StripeError)) throw e;
        console.error(`payments-refund: order ${order.id}`, e.code, e.message);
        if (e.code === 'insufficient_funds' || e.code === 'balance_insufficient') {
          throw new Refusal('There isn’t enough in the Stripe account to cover this refund yet.');
        }
        if (e.code === 'charge_disputed') {
          throw new Refusal('The player’s bank is disputing this payment. Answer the dispute in your Stripe dashboard.');
        }
        throw e;
      }
    }
    if (status !== 'refunded') throw new Error(`order ${order.id} is ${status} after a refund`);

    // Only once the money is on its way back, and as the caller, so the
    // database checks their right to do it.
    const removed = body.remove === true && order.pack_id != null;
    if (removed) await rpc(caller.db, 'battlepack_remove_paid', { p_pack: order.pack_id, p_user: order.user_id });
    return { status, removed };
  },
));
