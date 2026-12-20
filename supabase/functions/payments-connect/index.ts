/**
 * payments-connect — joins a store or club to its own Stripe account.
 *
 * Contract — POST, signed in as an ADMIN of the location:
 *   { location_id, action: 'start', return_path }
 *       → { url }          Stripe's own setup pages; send the browser there
 *       → { ready: true }  already set up, nothing to do
 *   { location_id, action: 'refresh' }
 *       → { ready, submitted }   asks Stripe and updates our copy. Called when
 *                                they come back, without waiting for a webhook.
 *
 * Organisers are refused: whoever does this decides where the money goes.
 *
 * The account is the club's, with its own full Stripe dashboard. Stripe bills
 * its fees to the club and carries the loss if the club can't cover a refund.
 * Who pays the fees can only be set when the account is made, so it is spelled
 * out below even though it matches the defaults.
 */

import {
  asService, browserFunction, Refusal, returnApp, rpc, stripeFor, uuid,
} from '../_shared/payments.ts';

Deno.serve(browserFunction(
  'payments-connect',
  'Couldn’t reach Stripe. Please try again in a moment.',
  async (body, caller, req) => {
    const locationId = uuid(body.location_id);
    // Asked as the caller, so the database is answering about them.
    if (!await rpc<boolean>(caller.db, 'administers_location', { target: locationId })) {
      throw new Refusal('Only an admin of this store or club can set up its payments.', 403);
    }

    const db = asService();
    const { data: location, error } = await db.from('locations')
      .select('id, name, country, is_test, payments_enabled').eq('id', locationId).single();
    if (error) throw error;
    if (!location.payments_enabled) throw new Refusal('Payments aren’t switched on for this store or club.', 403);

    const livemode = !location.is_test;
    const stripe = stripeFor(livemode);
    const read = async () => {
      const { data, error } = await db.from('payment_accounts').select('*').eq('location_id', locationId).maybeSingle();
      if (error) throw error;
      return data;
    };
    let row = await read();

    if (body.action === 'refresh') {
      if (!row) return { ready: false, submitted: false };
      const account = await stripe.accounts.retrieve(row.stripe_account_id);
      await save(account);
      return { ready: account.charges_enabled, submitted: account.details_submitted };
    }
    if (body.action !== 'start') throw new Refusal('That request didn’t make sense.');

    // Only a path, and only into the app or a profile (/@name): never a
    // redirect to somewhere else.
    const path = typeof body.return_path === 'string' && /^\/(app(\/[\w-]+)*|@[\w-]+)$/.test(body.return_path) ? body.return_path : '/app';

    if (!row) {
      if (!location.country) throw new Refusal('Add a country to this store or club before setting up payments.');
      const account = await stripe.accounts.create({
        country: location.country,
        controller: {
          fees: { payer: 'account' },
          losses: { payments: 'stripe' },
          requirement_collection: 'stripe',
          stripe_dashboard: { type: 'full' },
        },
        business_profile: { name: location.name },
        metadata: { location_id: locationId },
      });
      if (!account.default_currency) throw new Error(`account ${account.id} came back with no currency`);
      const { error } = await db.from('payment_accounts').insert({
        location_id: locationId, stripe_account_id: account.id, livemode,
        currency: account.default_currency, charges_enabled: account.charges_enabled,
        details_submitted: account.details_submitted, connected_by: caller.id,
      });
      // Two admins at once: the first one's account stands, and this one is
      // left empty at Stripe, where it can do nothing.
      if (error && error.code !== '23505') throw error;
      row = await read();
      if (!row) throw new Error(`no payment account for ${locationId} after making one`);
    } else {
      const account = await stripe.accounts.retrieve(row.stripe_account_id);
      await save(account);
      if (account.charges_enabled && account.details_submitted) return { ready: true };
    }

    const site = returnApp(req, livemode);
    const link = await stripe.accountLinks.create({
      account: row.stripe_account_id,
      type: 'account_onboarding',
      return_url: `${site}${path}?connect=done`,
      // The link was used or went stale. The page asks for a fresh one.
      refresh_url: `${site}${path}?connect=again`,
    });
    return { url: link.url };

    async function save(account: { charges_enabled: boolean; details_submitted: boolean; default_currency?: string }) {
      const { error } = await db.from('payment_accounts').update({
        charges_enabled: account.charges_enabled,
        details_submitted: account.details_submitted,
        ...(account.default_currency ? { currency: account.default_currency } : {}),
        updated_at: new Date().toISOString(),
      }).eq('location_id', locationId);
      if (error) throw error;
    }
  },
));
