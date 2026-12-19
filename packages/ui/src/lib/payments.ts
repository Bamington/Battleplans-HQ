/**
 * payments.ts — joining a store or club to its Stripe account.
 *
 * Shared because the profile editor, where a club sets this up, opens in every
 * app. Charging for an event is BattlePack's alone: apps/battlepack/src/lib/payments.ts.
 */

import { supabase } from './supabase';
import { friendlyError } from './errors';

/** Where a location stands. `ready` means it can take money right now. */
export interface LocationPayments {
  connected: boolean;
  ready:     boolean;
  currency:  string | null;
}

/**
 * Null when there is nothing to offer: payments aren't switched on for this
 * location, or the database doesn't have them yet.
 */
export async function getLocationPayments(locationId: string): Promise<LocationPayments | null> {
  const { data: location, error } = await supabase
    .from('locations').select('is_test, payments_enabled').eq('id', locationId).maybeSingle();
  if (error || !location?.payments_enabled) return null;
  const { data: account, error: accountError } = await supabase
    .from('payment_accounts').select('charges_enabled, livemode, currency').eq('location_id', locationId).maybeSingle();
  if (accountError) throw accountError;
  return {
    connected: !!account,
    // The same test the database makes before taking money: a test location
    // can't sell through a live account, nor the reverse.
    ready:     !!account && account.charges_enabled && account.livemode === !location.is_test,
    currency:  account?.currency ?? null,
  };
}

/**
 * Call a payments function. supabase-js reports any refusal as "non-2xx status
 * code" and leaves the sentence we wrote in the response, so it is read out.
 */
export async function callPayments<T>(name: string, body: Record<string, unknown>, fallback: string): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error) return data as T;
  const context = (error as { context?: unknown }).context;
  const said = context instanceof Response ? await context.json().catch(() => null) as { error?: string } | null : null;
  throw new Error(said?.error ? friendlyError(said.error, fallback) : fallback);
}

const NO_STRIPE = 'Couldn’t reach Stripe. Please try again in a moment.';

/** Start, or carry on, setting up a store's or club's Stripe account. */
export function connectPayments(locationId: string, returnPath: string): Promise<{ url?: string; ready?: boolean }> {
  return callPayments('payments-connect', { action: 'start', location_id: locationId, return_path: returnPath }, NO_STRIPE);
}

/** Back from Stripe: ask it how things stand. */
export function refreshConnection(locationId: string): Promise<{ ready: boolean; submitted: boolean }> {
  return callPayments('payments-connect', { action: 'refresh', location_id: locationId }, NO_STRIPE);
}
