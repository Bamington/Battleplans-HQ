/**
 * payments-checkout — a player paying for their place.
 *
 * Contract — POST, signed in:
 *   { action: 'start', slug, faction_id?, team_id? }
 *       → { url }             Stripe's page; send the browser there
 *       → { status: 'paid' }  they had already paid, and are now on the roster
 *   { action: 'check', order_id }
 *       → { status }          'paid' | 'open' | 'expired' | 'refunded'
 *                             For the return page, so a slow webhook isn't
 *                             something the player has to wait out.
 *   { action: 'cancel', order_id }
 *       → { status }          lets go of the held place, unless they paid
 *
 * The price, the currency and the account are never in the request. They are
 * read from the database, by battlepack_begin_order, under the event's lock.
 */

import Stripe from 'npm:stripe@23.4.0';
import {
  asService, browserFunction, createSession, optionalUuid, readOrder, reconcile, Refusal,
  returnSite, rpc, stripeFor, uuid,
} from '../_shared/payments.ts';

interface Begun { order_id: string; slug: string; checkout_session_id: string | null }

Deno.serve(browserFunction(
  'payments-checkout',
  'Couldn’t open the payment page. You haven’t been charged. Please try again.',
  async (body, caller, req) => {
    const db = asService();

    if (body.action === 'check' || body.action === 'cancel') {
      const order = await readOrder(db, uuid(body.order_id));
      // The same answer for somebody else's order as for none at all.
      if (!order || order.user_id !== caller.id || order.source !== 'stripe') {
        throw new Refusal('We couldn’t find that payment.', 404);
      }
      return { status: await reconcile(db, order, body.action === 'cancel') };
    }

    if (body.action !== 'start' || typeof body.slug !== 'string') throw new Refusal('That request didn’t make sense.');
    const choice = {
      p_lookup: body.slug, p_user: caller.id,
      p_faction: optionalUuid(body.faction_id), p_team: optionalUuid(body.team_id),
    };

    // Twice at most: once to find an old checkout has lapsed, once to start anew.
    for (let attempt = 0; attempt < 2; attempt++) {
      const begun = await rpc<Begun>(db, 'battlepack_begin_order', choice);
      const order = await readOrder(db, begun.order_id);
      if (!order) throw new Error(`order ${begun.order_id} vanished`);

      if (order.checkout_session_id) {
        const status = await reconcile(db, order);
        if (status === 'paid') return { status };
        if (status === 'open') {
          const open = await stripeFor(order.livemode).checkout.sessions.retrieve(
            order.checkout_session_id, {}, { stripeAccount: order.stripe_account_id },
          );
          if (open.url) return { url: open.url };
        }
        continue;
      }

      let session: Stripe.Checkout.Session;
      try {
        session = await createSession(order, begun.slug, caller.email, returnSite(req, order.livemode));
      } catch (e) {
        // Refused outright, so no session exists and nothing can be paid. Let the
        // place go. Anything vaguer keeps the hold: there may be a session.
        if (e instanceof Stripe.errors.StripeInvalidRequestError && e.statusCode === 400) {
          await rpc(db, 'battlepack_expire_order', { p_order: order.id });
          // An order left over from a failed try is too old for Stripe's
          // 30-minute minimum. Not the player's problem: start a fresh one.
          if (Date.now() - Date.parse(order.created_at) > 4 * 60_000) continue;
        }
        throw e;
      }

      const attached = await rpc<boolean>(db, 'battlepack_attach_session', {
        p_order: order.id, p_session: session.id, p_expires: new Date(session.expires_at * 1000).toISOString(),
      });
      if (!attached) {
        // The order was closed while Stripe was answering. Nobody may pay it now.
        const now = await readOrder(db, order.id);
        if (now?.status === 'paid') return { status: 'paid' };
        await stripeFor(order.livemode).checkout.sessions.expire(session.id, {}, { stripeAccount: order.stripe_account_id });
        continue;
      }
      if (!session.url) throw new Error(`session ${session.id} has no address`);
      return { url: session.url };
    }
    throw new Error('could not start a checkout');
  },
));
