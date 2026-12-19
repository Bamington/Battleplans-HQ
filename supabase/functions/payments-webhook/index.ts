/**
 * payments-webhook — Stripe telling us what happened.
 *
 * Two endpoints in Stripe point here, one test and one live, both listening to
 * CONNECTED ACCOUNTS, because that is where the payments are. Each has its own
 * signing secret. Subscribe them to:
 *
 *   checkout.session.completed      checkout.session.async_payment_succeeded
 *   checkout.session.expired        charge.refunded
 *   refund.updated                  refund.failed
 *   charge.dispute.created          charge.dispute.updated
 *   charge.dispute.closed           account.updated
 *   account.application.deauthorized
 *
 * THE SIGNATURE IS THE ONLY GATE, so the gateway's JWT check is off. It proves
 * Stripe sent the event; it does not prove the event is about one of our orders.
 * A club can make any session it likes in its own account, so what is stored on
 * our order is compared with what arrived before anything moves.
 *
 * ANSWERING. Anything but a 2xx makes Stripe send it again, for up to three days.
 * So a failure on our side says 500, and an event that is none of our business
 * says 200. Everything here can safely happen twice.
 */

import Stripe from 'npm:stripe@23.4.0';
import { asService, env, readOrder, rpc, settle, stripeFor, syncRefund } from '../_shared/payments.ts';

/** Check the signature against each secret we have. */
async function verify(payload: string, signature: string): Promise<Stripe.Event | null> {
  for (const livemode of [true, false]) {
    // Live may well not be set up yet; that must not stop test events.
    const secret = Deno.env.get(livemode ? 'STRIPE_LIVE_WEBHOOK_SECRET' : 'STRIPE_TEST_WEBHOOK_SECRET');
    if (!secret) continue;
    try {
      const event = await Stripe.webhooks.constructEventAsync(
        payload, signature, secret, undefined, Stripe.createSubtleCryptoProvider(),
      );
      // Stripe sends test events to live endpoints too. Never the reverse.
      return event.livemode && !livemode ? null : event;
    } catch (e) {
      if (!(e instanceof Stripe.errors.StripeSignatureVerificationError)) throw e;
    }
  }
  return null;
}

const idOf = (ref: string | { id: string } | null | undefined) => typeof ref === 'string' ? ref : ref?.id ?? null;

async function handle(event: Stripe.Event, account: string): Promise<void> {
  const db = asService();

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
    case 'checkout.session.expired': {
      const session = event.data.object as Stripe.Checkout.Session;
      const orderId = session.metadata?.order_id;
      const order = orderId && /^[0-9a-f-]{36}$/i.test(orderId) ? await readOrder(db, orderId) : null;
      // A sale the club made some other way, or one dressed up as ours.
      if (!order || order.stripe_account_id !== account || order.livemode !== event.livemode
          || (order.checkout_session_id && order.checkout_session_id !== session.id)) return;
      if (event.type !== 'checkout.session.expired') {
        await settle(db, session, account);
      } else {
        await rpc(db, 'battlepack_expire_order', { p_order: order.id });
      }
      return;
    }

    case 'charge.refunded':
    case 'refund.updated':
    case 'refund.failed': {
      const intent = idOf((event.data.object as Stripe.Charge | Stripe.Refund).payment_intent);
      if (intent && await isOurs(intent)) await syncRefund(db, event.livemode, account, intent);
      return;
    }

    case 'charge.dispute.created':
    case 'charge.dispute.updated':
    case 'charge.dispute.closed': {
      const sent = event.data.object as Stripe.Dispute;
      const intent = idOf(sent.payment_intent);
      if (!intent || !await isOurs(intent)) return;
      // Read again, because these can arrive out of order.
      const dispute = await stripeFor(event.livemode).disputes.retrieve(sent.id, {}, { stripeAccount: account });
      const status = dispute.status === 'won' || dispute.status === 'lost' ? dispute.status
        // A question from the bank that went no further.
        : dispute.status === 'warning_closed' || dispute.status === 'prevented' ? null
        : 'open';
      await rpc(db, 'battlepack_record_dispute', { p_intent: intent, p_account: account, p_status: status });
      return;
    }

    // Matched on mode as well. One account has a test side and a live side, and
    // the test one being ready says nothing about taking real money.
    case 'account.updated': {
      const { data: known, error } = await db.from('payment_accounts')
        .select('location_id').eq('stripe_account_id', account).eq('livemode', event.livemode).maybeSingle();
      if (error) throw error;
      if (!known) return;
      const now = await stripeFor(event.livemode).accounts.retrieve(account);
      const { error: saveError } = await db.from('payment_accounts').update({
        charges_enabled: now.charges_enabled, details_submitted: now.details_submitted,
        ...(now.default_currency ? { currency: now.default_currency } : {}),
        updated_at: new Date().toISOString(),
      }).eq('stripe_account_id', account);
      if (saveError) throw saveError;
      return;
    }

    case 'account.application.deauthorized': {
      // They cut us off. Forget the account so they can connect again; each
      // order still names the one it was paid into.
      const { error } = await db.from('payment_accounts').delete()
        .eq('stripe_account_id', account).eq('livemode', event.livemode);
      if (error) throw error;
      return;
    }
  }

  async function isOurs(intent: string): Promise<boolean> {
    const { data, error } = await db.from('battlepack_orders')
      .select('id').eq('payment_intent_id', intent).eq('stripe_account_id', account).maybeSingle();
    if (error) throw error;
    return data != null;
  }
}

Deno.serve(async (req) => {
  const say = (status: number, body: string) => new Response(body, { status });
  if (req.method !== 'POST') return say(405, 'Method not allowed');

  let event: Stripe.Event | null;
  try {
    env('SUPABASE_URL');
    event = await verify(await req.text(), req.headers.get('Stripe-Signature') ?? '');
  } catch (e) {
    console.error('payments-webhook: could not check the signature', e);
    return say(500, 'Not configured');
  }
  if (!event) return say(400, 'Bad signature');
  // Our own platform account's events, not a club's.
  if (!event.account) return say(200, 'Ignored');

  try {
    const db = asService();
    const { data: seen, error: seenError } = await db.from('payment_events')
      .select('processed_at').eq('id', event.id).maybeSingle();
    if (seenError) throw seenError;
    if (seen?.processed_at) return say(200, 'Already done');
    if (!seen) {
      const { error } = await db.from('payment_events').insert({
        id: event.id, type: event.type, stripe_account_id: event.account, livemode: event.livemode,
      });
      // Arrived twice at once. Both carry on, which is harmless.
      if (error && error.code !== '23505') throw error;
    }

    await handle(event, event.account);

    const { error } = await db.from('payment_events')
      .update({ processed_at: new Date().toISOString() }).eq('id', event.id);
    if (error) throw error;
    return say(200, 'Done');
  } catch (e) {
    console.error(`payments-webhook: ${event.type} ${event.id} failed, Stripe will retry`, e);
    return say(500, 'Failed');
  }
});
