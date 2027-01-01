/**
 * bookingOpponents.ts — who a booking is against.
 *
 * Everyone named is kept privately (booking_opponents, which the venue can't
 * read). Anyone with an account is also sent the ordinary booking invite.
 */

import { supabase, shareBooking } from '@battleplans/ui';
import { resolveOpponentIds, type SelectedOpponent } from '../hooks/useOpponents';

/**
 * Record a new booking's opponents and invite those with an account. The
 * booking already stands, so this never throws: it returns the @usernames
 * that couldn't be invited, for the form to mention.
 */
export async function saveBookingOpponents(userId: string, bookingId: string, opponents: SelectedOpponent[]): Promise<string[]> {
  try {
    const ids = await resolveOpponentIds(userId, opponents);
    if (ids.length) {
      await supabase.from('booking_opponents').insert(ids.map(opponent_id => ({ booking_id: bookingId, opponent_id })));
    }
  } catch { /* Only costs the prefill later; the invites below still matter. */ }

  const invitees = opponents.filter(o => o.linkedUserId && o.handle);
  const sent = await Promise.allSettled(invitees.map(o => shareBooking(bookingId, o.handle!)));
  return invitees.filter((_, i) => sent[i].status === 'rejected').map(o => `@${o.handle}`);
}
