# Payments — plan before execution

Status: **decisions agreed 2026-12-19. Phase 1 is written (database, Stripe
functions and screens) on branch `battlepack-payments`. Nothing is applied or
deployed, and it has only been tested against a stand-in for Stripe.** Chris's brief: *"payment
processing. Ideally through Stripe, but I'm open to alternatives."*

## 1. What it is

An organiser puts a price on an event that takes sign-ups on BattlePack. The
"I'm going" button becomes "Pay A$40 and sign up". The player pays on Stripe's
page and comes back on the roster. The money goes straight to the store or
club's own Stripe account.

**BattlePack never holds the money.** The store or club is the seller; we are
the software that started the sale and recorded the result. Holding and paying
out other people's money would bring refund, dispute and regulatory work that
is not worth having.

**Linking out stays.** An organiser can still send players to their own shop or
any other payment page, exactly as today: the Registration link mode and the
Tickets section are untouched. Native payment is an extra choice inside
BattlePack sign-ups, never a replacement.

**At launch it is probably only for Chris's own events.** Everyone else sees no
change at all.

## 2. Provider: Stripe

Cost to the organiser of a A$40 entry on an Australian card, from published
rates read 2026-12-18. Whether GST is on top was not stated on the Stripe
pages.

| | Rate | On A$40 | Fit |
|---|---|---|---|
| **Stripe** | 1.65% + 30c | about A$0.96 | Connect is built for this. International cards are 3.5% + 30c (about A$1.70). |
| Square | 2.2% | about A$0.88 | Supports connected sellers, and some shops already use it at the till. Good second provider if shops ask. |
| PayPal | 2.9% + 30c | about A$1.46 | Dearest. Platform terms not confirmed. |
| Link out (today) | — | — | Stays as it is, for anyone who prefers their own shop. |

Stripe's Connect page says 1.7% where its pricing page says 1.65%. A cent or
two on an entry; the organiser's own dashboard is the authority.

**The Stripe shape:**

- **Connect, with direct charges.** The payment lives in the organiser's
  account, and refunds and disputes come out of that account.
- **Full-dashboard ("Standard") accounts.** Stripe bills its fees to the
  organiser and charges the platform no Connect fees. Stripe, not us, carries
  an organiser's unpayable negative balance. The fee payer is fixed when the
  account is created, so this has to be right first time.
- **Stripe-hosted onboarding and Stripe-hosted Checkout.** No card number or
  bank detail ever touches our pages.
- **Cards only to start** (with Apple Pay and Google Pay). Bank debits can take
  days to confirm, and a place cannot be "maybe paid" for days.
- **Disputes cost the organiser A$25 each**, plus A$25 to contest (returned on
  a win). The connect screen should say so.

### No card surcharge

Since 1 October 2026 the eftpos, Mastercard and Visa rules do not allow
surcharges in Australia. So there is no "pass the card fee to the player"
switch: the organiser sets **one all-in price** and the form shows roughly what
they will receive.

## 3. The design

### The payout account belongs to a store or club

`payment_accounts`: one row per location, holding the Stripe account id,
whether it can take charges, its currency, and `livemode`. Only a location's
**admins** may connect it. Organisers and event admins may price an event but
cannot change where the money goes.

An event sells through its host, or its venue when there is no host. Once anyone
has paid or is paying, **the seller cannot change**, so money cannot be
redirected halfway through sales. Each order also records the account it was
paid into, so a refund always goes back through the right one.

Being keyed to the location means BattlePlan's table fees
(`location_booking_fees`, shown today but never collected) can use the same
connection later.

### Off unless switched on

`locations.payments_enabled`, default false, set only by a platform admin:
**Allow Stripe Payments**, in Manage Locations > Edit Location.
While it is off, that location's editors see no payment controls, and
`payments-connect` and `payments-checkout` refuse. Switching it off later stops
new sales; existing orders can still be refunded.

This is separate from connecting Stripe: the switch says a location MAY take
payments, the connection says it CAN.

### How an event is paid for is the organiser's choice, per event

Where payments are switched on, an event taking sign-ups on BattlePack picks one:

| Choice | What happens |
|---|---|
| Free | As now. |
| Pay through the club or store | Native checkout, to the host's account. The place is given once payment is confirmed. |
| Separate payment link | The organiser's own link and price. The place is given on sign-up, and the page then sends the player to the link. |

With a separate link **BattlePack cannot see the payment**, so the roster says
Not paid until the organiser marks it, and refunds are theirs to handle. The cap
and waitlist work as they do today. The link needs no account and no switch, so
it can be offered to every location. The existing "register elsewhere" mode is
also unchanged.

Anyone who can edit the event can set the price or use a separate link. **Only the
club or store's own admins and organisers can turn on the native option**: an
event admin named on a single event cannot start selling in the club's name. Only
a location admin can connect or change the account behind it.

### An order is not a participant

This is the decision that keeps the change small. Pairings, scoring, teams,
walk-ins and the board all read `battlepack_participants`. They must not learn
about payment. So:

- `battlepack_orders` records the money: pack, user, amount, currency, status,
  Stripe ids, faction and team chosen, and the event's name at the time.
- Statuses: `pending`, `paid`, `refunded`, `expired`. A dispute is a separate
  flag on a paid order.
- **The participant row is created only once payment is confirmed.** Nobody
  unpaid ever sits on a roster looking as though they are going.
- A `pending` order **holds a place**. The cap check in `battlepack_join` and
  `battlepack_promote_waitlist` counts going + held.

Orders outlive everything: no cascade from the pack or the user. Browsers have
no write access. A player reads their own orders; the pack's editors read the
pack's.

### The flow

1. Player presses the button and picks faction/team as now.
2. `payments-checkout` (Edge Function) locks the pack, checks the cap and that
   sign-ups are open, writes a `pending` order, and opens a Checkout session.
   The **price is read from the database**, never sent by the browser.
3. Player pays on Stripe and returns to the event page, which says "Confirming
   your payment" until the order is paid.
4. `payments-webhook` verifies Stripe's signature, marks the order paid and
   inserts the participant in one transaction, then sends our confirmation
   email. **Only Stripe's word gives a place**; returning to the page proves
   nothing. The page may ask us to check with Stripe, so a slow webhook is not
   something the player has to wait out.
5. Abandoned: the session expires after 35 minutes (Stripe's minimum is 30) and
   the place is released. Pressing Cancel releases it at once.

A hold is released when **Stripe says the session is expired**, never by our
own clock. Otherwise someone could pay a second after we gave the place away.
A scheduled check asks Stripe about any hold that has gone on too long, which
covers a missed webhook.

Stripe can deliver an event twice or out of order. Each event id is stored once,
and every step is safe to repeat.

### Test and live money share one database

Production and every preview deploy use the same Supabase project, so the mode
cannot come from the environment. **It comes from the location:** `is_test`
locations always use Stripe's test keys, all others always use live. Test Venue
(Safe) then runs the whole flow with no real money. Production webhook
addresses receive test events too, so the handler checks `livemode` against the
order.

## 4. What the organiser and player see

- **Registration form:** where payments are switched on, a "Charge for entry"
  choice under BattlePack sign-ups, then the price. Elsewhere the form offers
  only free or a separate link. Not connected yet: "Connect payments" for an admin, or who to
  ask for everyone else. Publishing a priced event needs a working account.
- **Club or store profile:** where payments are switched on, its profile editor
  has a Payments tab for its admins, in every app. It says whether Stripe is
  connected and opens Stripe to connect or finish. Once per location, not per
  event. Stripe sends them back to the profile, which reopens on that tab.
- **Event page:** price in Key Info and on the button. Signed-out players sign
  in first, as now. The refund rule sits beside the button.
- **Roster:** Paid, Refunded, Paid in person, or Not paid beside each name.
  People added by hand and walk-ins never go through Checkout; the organiser can
  mark them **Paid in person**.
- **Adding a price to an event with people already going:** they stay, shown as
  Not paid. A changed price applies only to new orders.

Built from existing components. Anything missing gets raised before it is made.

## 5. Where the current behaviour has to change

| Today | With a paid order |
|---|---|
| Leaving deletes your own row directly | Not allowed directly; leaving goes through the refund rule |
| Organiser removes someone | Asks first: refund, or remove without a refund |
| Deleting a pack cascades everything | Refused until everyone is refunded, or the event is over. The orders are kept |
| Unpublishing emails calendar holders | Also asks whether to refund everyone |
| Waitlist moves up by itself | Never for a paid event: nobody can be moved into owing money |
| Dropping out keeps the row | Unchanged, and no automatic refund |
| Linking a walk-in to a username | Their Paid in person record moves too |

Two things for the app to handle in phase 1: `deletePack` removes the banner
**before** the database can refuse the delete, so that order has to swap; and a
refused leave deletes nothing without an error, so the page must check for a paid
order first.

The leave rule belongs in the **delete policy**, not a trigger, because a
trigger would also fire on cascades from deleting a pack.

## 6. Order of work

Each phase ships on its own.

**Phase 0 — setup.** Chris: create the Stripe platform account, complete the
Connect profile, put test and live keys in Supabase's secrets. Me: prove
connect, pay, webhook and refund end to end in test mode. This also settles
whether a shop that already has Stripe can reuse its details cleanly. Accounts
v1 is used: it is still supported for new platforms, and v2 gains us nothing.

Code for this is written (`supabase/functions/payments-*`) and tested against a
stand-in for Stripe, not yet against Stripe itself. To switch on test mode, in
this order:

1. Chris: create the Stripe platform account and turn on Connect, in test mode.
2. Chris: in Supabase, under Edge Functions > Secrets, add
   `STRIPE_TEST_SECRET_KEY`.
3. Apply `20261219100000_battlepack_payments.sql`.
4. Deploy `payments-connect`, `payments-checkout`, `payments-webhook`,
   `payments-refund` and `payments-sweep`.
5. Chris: in Stripe (test mode), add a webhook endpoint at
   `https://dezjjuumsrpfioyfhyzg.supabase.co/functions/v1/payments-webhook`
   that listens to **connected accounts**, for the events listed at the top of
   `payments-webhook/index.ts`. Add its signing secret to Supabase as
   `STRIPE_TEST_WEBHOOK_SECRET`.
6. Apply `20261219110000_battlepack_payments_sweep.sql`. It turns on
   `pg_cron`, the database's scheduler, for the check on old holds.
7. Chris: in Manage Locations, tick Allow Stripe Payments for the location,
   then connect it from Payments in its profile editor.

Live mode later repeats 1, 2 and 5 with `STRIPE_LIVE_SECRET_KEY` and
`STRIPE_LIVE_WEBHOOK_SECRET`.

**Phase 1 — take money.** Connect, price, checkout, webhook, order records,
roster badges, confirmation email, and full refund from the roster. Refunds and
disputes made in Stripe's own dashboard show up here too. A paid player who
wants out is told to ask the organiser. Paid events have no waitlist: full is
full.

**Phase 2 — leaving and cancelling.** A refund cut-off date: leave before it and
the refund is automatic; after it, the place is given up with no refund. Refund
everyone when an event is cancelled.

**Phase 3 — paid waitlist.** When a place opens, the next person is emailed an
offer with a deadline (24 hours suggested), and it passes on if they do not pay.

**Later, if asked for:** ticket types, discount codes, partial refunds, an
export, individuals taking payment, Square, BattlePlan table fees.

## 7. Testing

All in test mode at Test Venue (Safe):

- pay, declined card, abandon, cancel
- a location with payments off: no controls shown, and direct calls refused
- an event that links out: unchanged from today
- two people racing for the last place
- the same webhook twice; webhook before the player returns; webhook missed
- refund from us, refund from Stripe's dashboard, dispute
- price changed while someone is at checkout
- a browser trying to write an order, join a paid event without paying, or
  delete its own paid row: all refused

Then one real low-value payment and refund, made by Chris, before any shop is
switched on.

## 8. Before real money

- **Confirm the database keys have been rotated recently.** Whoever holds a
  service key can write orders, so this comes before any live payment.
- **Terms.** A short organiser agreement (you are the seller; refunds, tax and
  disputes are yours) and a line for players saying who they are buying from.
  Needed before anyone but
  Chris sells through it. Worth a lawyer's or accountant's look, including GST and how any future
  booking fee must be displayed.

## 9. Agreed by Chris, 2026-12-19

| Question | Answer |
|---|---|
| Does BattlePack take a cut? | Not at launch. One can be added per payment later without changing the design. |
| Who can take payments first? | Stores and clubs only, not individuals. |
| Default refund rule? | Full refund until 7 days before, editable per event. |
| Roll out to everyone? | No. Switched on per location, probably only Chris's own events at launch. |
| Linking out? | Stays, unchanged. |

**First seller: Mini Myths** (club, Australia, so AUD). It is a real location
with BattlePack already on, so it needs no setup beyond the payments switch and
its own Stripe account. An event it hosts may sell through Mini Myths
wherever it is held, or use a separate payment link; the organiser chooses per
event.

**One admin.** Chris should be Mini Myths' only admin, with its TOs as
**Organisers** (`location_staff.role = 'organiser'`). Organisers can create, edit
and publish the club's events but cannot touch the payout account. The two TOs
listed as admins on 2026-12-19 need moving across before Stripe is connected.

## Sources

- [Stripe AU pricing](https://stripe.com/au/pricing), [Connect AU pricing](https://stripe.com/au/connect/pricing), [AU dispute fees](https://stripe.com/au/payments/pricing)
- [Direct charges](https://docs.stripe.com/connect/direct-charges), [who pays the fees](https://docs.stripe.com/connect/direct-charges-fee-payer-behavior), [Standard accounts](https://docs.stripe.com/connect/standard-accounts), [Connect webhooks](https://docs.stripe.com/connect/webhooks), [session expiry](https://docs.stripe.com/payments/checkout/managing-limited-inventory)
- [RBA surcharge FAQ](https://www.rba.gov.au/payments-and-infrastructure/review-of-retail-payments-regulation/2026-03/conclusions-paper/faqs/)
- [Square API pricing](https://developer.squareup.com/docs/payments-pricing), [PayPal AU fees, July 2026](https://www.paypalobjects.com/marketing/ua/pdf/AU/AU-merchant-fees-23-jul-2026.pdf)
