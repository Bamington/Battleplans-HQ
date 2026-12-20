/**
 * RosterPanel.tsx — "Who is coming", the organiser's view of the sign-ups.
 *
 * Lived in the Publish panel until the Registration category grew a form of
 * its own; who is coming is part of registration, not of publishing, so it
 * sits there now. Pulled into a component rather than written inline so the
 * gallery can drive it from memory — every write here goes through a SECURITY
 * DEFINER function, which answers nothing without a session.
 *
 * Readers sign themselves up from the public page. The field here is for the
 * person who said yes in the shop, which is why it takes a username rather
 * than a name — a roster of free text would be a list of strangers nobody
 * could reach.
 *
 * The exception is the WALK-IN (20261206120000): somebody with no account who
 * turned up on the day, or a TO filling the odd seat. The organiser names
 * them, they are paired and scored like anyone, and if they later sign up
 * the organiser links the walk-in to that username and everything they did
 * becomes that user's. Shown here with a Walk-in tag and no `@`.
 */

import { useEffect, useRef, useState } from 'react';
import {
  Avatar, Badge, Button, Callout, Input, PanelSection, Select, Sheet, TrashBinMinimalistic, avatarUrl,
} from '@battleplans/ui';
import {
  listParticipants, addParticipant, leavePack, setParticipantChoice, setParticipantWaitlisted, setParticipantDropped,
  addGuest, renameGuest, assignGuest, playerLabel,
} from '../lib/packs';
import type { Choice, Faction, Pack, Participant, Team } from '../lib/packs';
import {
  formatPrice, handlesFor, listOrders, markPaid, orderByPerson, paidLabel, paidOnline, refundOrder, removePaid,
} from '../lib/payments';
import type { Order } from '../lib/payments';
import { friendlyError } from '@battleplans/ui';

/** The roster and its writes, injectable so the gallery can drive it from memory. */
export interface RosterOps {
  list:      (packId: string) => Promise<Participant[]>;
  add:       (packId: string, handle: string) => Promise<void>;
  remove:    (packId: string, userId: string) => Promise<void>;
  /** Place somebody: their faction and team, both set at once. */
  setChoice: (packId: string, userId: string, choice: Choice) => Promise<void>;
  /** Move somebody onto or off the waitlist. */
  setWaitlisted: (packId: string, userId: string, waiting: boolean) => Promise<void>;
  /** Mark somebody as dropped out — results stay, no more pairings, no place held — or put them back. */
  setDropped: (packId: string, userId: string, dropped: boolean) => Promise<void>;
  /** Put a walk-in on the roster by name, going. Returns their key. */
  addGuest:    (packId: string, name: string) => Promise<string>;
  /** Change a walk-in's name. */
  renameGuest: (packId: string, guestId: string, name: string) => Promise<void>;
  /**
   * The walk-in is this user: everything they did becomes the user's, and
   * the walk-in is gone. Merges with the user's own row if they have one;
   * refused with a sentence when the two clash in a round.
   */
  assignGuest: (packId: string, guestId: string, handle: string) => Promise<string>;
}

export const LIVE_ROSTER_OPS: RosterOps = {
  list:      listParticipants,
  add:       addParticipant,
  // Removing somebody and leaving are the SAME delete: the policy allows your
  // own row or any row on a pack you can edit, so there is no second function
  // for an organiser to call.
  remove:    leavePack,
  setChoice: setParticipantChoice,
  setWaitlisted: setParticipantWaitlisted,
  setDropped: setParticipantDropped,
  addGuest,
  renameGuest,
  assignGuest,
};

/**
 * Who has paid, and what an organiser can do about it. Apart from RosterOps
 * because it is a different record: an order is not a participant.
 */
export interface RosterPaymentOps {
  list:       (packId: string) => Promise<Order[]>;
  /** Money taken in person or on the organiser's own page. */
  markPaid:   (packId: string, userId: string, paid: boolean) => Promise<void>;
  /** Give it back through Stripe, and take them off the list or not. */
  refund:     (orderId: string, remove: boolean) => Promise<void>;
  /** Take them off the list and keep the money. */
  removePaid: (packId: string, userId: string) => Promise<void>;
  /** Names for people who paid and are no longer on the list. */
  handles:    (ids: string[]) => Promise<Record<string, string>>;
}

export const LIVE_PAYMENT_OPS: RosterPaymentOps = {
  list: listOrders, markPaid, refund: refundOrder, removePaid, handles: handlesFor,
};

export interface RosterPanelProps {
  pack: Pack;
  /**
   * The game's faction list, for the picker on each row. Empty hides it: an
   * "Any game" pack asks nobody what they are bringing.
   */
  factions?: Faction[];
  /**
   * The event's sides. Accepted and unused since 0.39.0 — a player's TEAM is
   * assigned in the Teams category, beside the team it goes on, so the row
   * here keeps the one picker that is about the player rather than the
   * event. Kept on the props so callers need not change.
   */
  teams?: Team[];
  rosterOps?: RosterOps;
  paymentOps?: RosterPaymentOps;
  /**
   * Somebody was placed, added or removed. The editor re-reads the teams on
   * it, because the document shows each team's headcount.
   */
  onRosterChanged?: () => void;
  /**
   * Everyone with a match on the board, by user id. Removing one of them
   * takes their results with them, so the bin asks first and offers the
   * drop instead. Absent means nothing is known, and the bin acts at once.
   */
  played?: Set<string>;
}

const RosterPanel = ({
  pack, factions = [], rosterOps = LIVE_ROSTER_OPS, paymentOps = LIVE_PAYMENT_OPS, onRosterChanged, played,
}: RosterPanelProps) => {
  const [roster,      setRoster]      = useState<Participant[]>([]);
  const [goer,        setGoer]        = useState('');
  const [rosterBusy,  setRosterBusy]  = useState(false);
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [rosterState, setRosterState] = useState<'idle' | 'saving' | 'error'>('idle');
  /**
   * The people a bigger cap could let in, asked about rather than moved:
   * the organiser may have added seats for someone who has not signed up
   * yet. Set when the cap rises while anybody is waiting, cleared on
   * answer. The previous cap is kept so a rise can be told from a fall.
   */
  const [offer, setOffer] = useState<Participant[] | null>(null);
  const lastCap = useRef<number | null>(pack.player_cap);
  /**
   * The person a bin, a drop, a rename or a link was pressed on, awaiting the
   * second press in the sheet. Rename and link take a value, typed there.
   */
  const [confirm, setConfirm] = useState<{ who: Participant; action: 'drop' | 'remove' | 'rename' | 'link' | 'refund' } | null>(null);
  const [sheetValue, setSheetValue] = useState('');
  /** What the add field takes: a username, or a walk-in's name. */
  const [addMode, setAddMode] = useState<'user' | 'guest'>('user');

  const [orders, setOrders] = useState<Order[]>([]);
  /** Names for the people in `orders` who are not on the roster. */
  const [names, setNames] = useState<Record<string, string>>({});
  /** A refund asked for on somebody who is no longer on the list. */
  const [stray, setStray] = useState<{ order: Order; name: string } | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    rosterOps.list(pack.id)
      .then(rows => { if (!stale) setRoster(rows); })
      .catch(() => {});
    return () => { stale = true; };
  }, [pack.id, rosterOps]);

  // Read even on a free event: it may have been a paid one, and the people who
  // paid still have to be refunded. Not read where the event's row carries no
  // payment column at all, which is a database that has no orders to read.
  const knowsPayments = pack.payment_mode !== undefined;
  const readOrders = async () => {
    if (!knowsPayments) return;
    const next = await paymentOps.list(pack.id);
    setOrders(next);
  };
  useEffect(() => {
    if (!knowsPayments) return;
    let stale = false;
    paymentOps.list(pack.id)
      .then(next => { if (!stale) setOrders(next); })
      .catch(e => { if (!stale) setPaymentError(friendlyError(e, 'Couldn\u2019t load who has paid.')); });
    return () => { stale = true; };
  }, [pack.id, paymentOps, knowsPayments]);

  const paymentMode = pack.payment_mode ?? 'free';
  const paidBy = orderByPerson(orders);
  /** Paid, and no longer on the list: removed without a refund, so still owed a decision. */
  const onList = new Set(roster.map(g => g.user_id));
  const strays = [...paidBy.values()].filter(o => paidOnline(o) && !onList.has(o.user_id));
  const payingNow = [...paidBy.values()].filter(o => o.status === 'pending' && !onList.has(o.user_id)).length;
  const strayIds = strays.map(o => o.user_id).join(',');
  useEffect(() => {
    if (!strayIds) return;
    let stale = false;
    paymentOps.handles(strayIds.split(',')).then(n => { if (!stale) setNames(n); }).catch(() => {});
    return () => { stale = true; };
  }, [strayIds, paymentOps]);

  /**
   * Run a change to the list, then re-read it.
   *
   * Re-read rather than patched locally, because the database decides what the
   * list is: adding someone who is already on it is a no-op, and a username
   * that does not resolve changes nothing at all.
   */
  async function runRosterChange(work: () => Promise<void>) {
    setRosterBusy(true);
    setRosterState('saving');
    setRosterError(null);
    try {
      await work();
      setRoster(await rosterOps.list(pack.id));
      await readOrders().catch(() => {});
      setRosterState('idle');
      onRosterChanged?.();
    } catch (e) {
      setRosterError(friendlyError(e, 'Could not change the roster.'));
      setRosterState('error');
    } finally {
      setRosterBusy(false);
    }
  }

  const signUp = () => {
    const name = goer.trim();
    if (!name) return;
    return runRosterChange(async () => {
      if (addMode === 'guest') await rosterOps.addGuest(pack.id, name);
      else await rosterOps.add(pack.id, name);
      setGoer('');
    });
  };

  /** Open the sheet on a walk-in with its field seeded: their name, or an empty username. */
  const openGuestSheet = (who: Participant, action: 'rename' | 'link') => {
    setSheetValue(action === 'rename' ? who.handle : '');
    setConfirm({ who, action });
  };

  const renameWalkIn = (who: Participant) => {
    const name = sheetValue.trim();
    if (!name) return;
    setConfirm(null);
    return runRosterChange(() => rosterOps.renameGuest(pack.id, who.user_id, name));
  };

  /** The walk-in was a user all along: their rows become that user's. */
  const linkWalkIn = (who: Participant) => {
    const handle = sheetValue.trim();
    if (!handle) return;
    setConfirm(null);
    return runRosterChange(async () => { await rosterOps.assignGuest(pack.id, who.user_id, handle); });
  };

  const removeGoer = (who: Participant) => {
    setConfirm(null);
    return runRosterChange(() => rosterOps.remove(pack.id, who.user_id));
  };

  /**
   * Dropping out keeps the row and the results and takes the person out of
   * every count and every future pairing. Reinstating is the undo, and only
   * an organiser has it — see 20261206110000.
   */
  const setDropped = (who: Participant, dropped: boolean) => {
    setConfirm(null);
    return runRosterChange(() => rosterOps.setDropped(pack.id, who.user_id, dropped));
  };

  /** The bin. Somebody with results on the board, or who has paid, is asked about first. */
  const pressBin = (who: Participant) => {
    if (played?.has(who.user_id) || paidBy.get(who.user_id)?.status === 'paid') setConfirm({ who, action: 'remove' });
    else void removeGoer(who);
  };

  const setPaid = (who: Participant, paid: boolean) =>
    runRosterChange(() => paymentOps.markPaid(pack.id, who.user_id, paid));

  /** Money back, through Stripe. The place goes too only when asked for. */
  const refund = (order: Order, remove: boolean) => {
    setConfirm(null);
    return runRosterChange(() => paymentOps.refund(order.id, remove));
  };

  const removeKeepingMoney = (who: Participant) => {
    setConfirm(null);
    return runRosterChange(() => paymentOps.removePaid(pack.id, who.user_id));
  };

  /** What is left to give back, as text: part of it may have gone already. */
  const owed = (o: Order) => (o.amount_cents != null && o.currency ? formatPrice(o.amount_cents - o.refunded_cents, o.currency) : 'their payment');

  /**
   * The organiser's override: ignores the lock and ignores capacity, because
   * the person running the event is the one those limits are there to serve.
   * Either label can be changed on its own; the other is carried across.
   */
  const place = (who: Participant, patch: Partial<Choice>) =>
    runRosterChange(() => rosterOps.setChoice(pack.id, who.user_id, {
      faction_id: who.faction_id,
      team_id:    who.team_id,
      ...patch,
    }));

  // A raised cap opens places; the waitlist does not move up on its own
  // for that (only a drop-out promotes, see the database), so offer it.
  // As many as fit, in the order they would move up anyway.
  useEffect(() => {
    const was = lastCap.current;
    const now = pack.player_cap;
    lastCap.current = now;
    if (was == null || now == null || now <= was) return;
    const open = now - roster.filter(g => !g.waitlisted && !g.dropped_at).length;
    const next = roster.filter(g => g.waitlisted).slice(0, Math.max(0, open));
    setOffer(next.length > 0 ? next : null);
    // The roster is read when the cap changes, not watched: a later change
    // to the list should not re-open an answered offer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pack.player_cap]);

  const acceptOffer = (who: Participant[]) => {
    setOffer(null);
    return runRosterChange(async () => {
      for (const g of who) await rosterOps.setWaitlisted(pack.id, g.user_id, false);
    });
  };

  /** Move somebody between going and the waitlist. Up ignores the cap. */
  const moveWaitlist = (who: Participant, waiting: boolean) =>
    runRosterChange(() => rosterOps.setWaitlisted(pack.id, who.user_id, waiting));

  const asksFaction = factions.length > 0;

  // The roster arrives going first, then the dropped, then the waitlist,
  // each in its own order.
  const goingList   = roster.filter(g => !g.waitlisted && !g.dropped_at);
  const droppedList = roster.filter(g => !g.waitlisted && g.dropped_at);
  const waitingList = roster.filter(g => g.waitlisted);
  const cap = pack.player_cap;

  /** One person's row: name, the faction picker, and the links beneath. */
  const renderRow = (g: Participant) => {
    const order = paidBy.get(g.user_id);
    const paid = g.waitlisted && !order ? null : paidLabel(order, paymentMode);
    const live = order?.status === 'paid' || order?.status === 'pending';
    return (
              <div
                key={g.user_id}
                className="flex flex-col gap-2 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2"
              >
                <div className="flex items-center gap-2">
                  <Avatar
                    src={avatarUrl(g.avatar_path) ?? undefined}
                    alt={g.handle}
                    initials={g.handle.slice(0, 2).toUpperCase()}
                    size="sm"
                  />
                  <span className="flex-1 min-w-0 font-body text-sm text-gray-200 truncate">
                    {playerLabel(g)}
                  </span>
                  {/* A walk-in has no account: named by the organiser, so the
                      "added" tag would say nothing. Otherwise: said so
                      themselves, or was put down by an organiser. Shown because
                      the two are worth telling apart when chasing a number: one
                      of them has been asked and one has not. */}
                  {g.guest ? (
                    <span className="font-body text-xs text-gray-500 shrink-0">Walk-in</span>
                  ) : g.added_by != null && (
                    <span className="font-body text-xs text-gray-500 shrink-0">added</span>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    color="danger"
                    aria-label={`Remove ${playerLabel(g)}`}
                    disabled={rosterBusy}
                    onClick={() => pressBin(g)}
                  >
                    <TrashBinMinimalistic className="w-4 h-4" />
                  </Button>
                </div>
                {/* The organiser's faction picker, full width. Shown only
                    when there is something to pick: a game with no faction
                    list gets the plain row. Teams are placed in the Teams
                    category, so there is no second picker here. */}
                {asksFaction && (
                  <Select
                    size="sm"
                    aria-label={`Faction for ${playerLabel(g)}`}
                    value={g.faction_id ?? ''}
                    disabled={rosterBusy}
                    onChange={e => void place(g, { faction_id: e.target.value || null })}
                    options={[
                      { value: '', label: 'No faction yet' },
                      ...factions.map(f => ({ value: f.id, label: f.name })),
                    ]}
                  />
                )}
                {/* The links. The move across is shown only once there is a
                    waitlist to move between — a cap, or somebody already
                    waiting — so an uncapped event keeps its plain rows; up
                    ignores the cap, the organiser is who it is for. The drop
                    is on every going row: a waitlisted person leaves instead,
                    and a dropped one gets the undo. */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {/* Down here, not beside the name: the panel is narrow, and a
                      long badge up there leaves no room for who it is about. */}
                  {paid && <Badge size="sm" variant="outline" color={paid.color}>{paid.text}</Badge>}
                  {/* Nobody is moved down on a paid event: it has no waitlist,
                      and a place that was paid for is not given up for free. */}
                  {(cap != null || waitingList.length > 0) && !g.dropped_at
                    && (g.waitlisted || (paymentMode !== 'native' && !paidOnline(order))) && (
                    <button
                      type="button"
                      disabled={rosterBusy}
                      onClick={() => void moveWaitlist(g, !g.waitlisted)}
                      className="font-body text-xs text-gray-400 hover:text-white underline-offset-2 hover:underline disabled:opacity-60 cursor-pointer"
                    >
                      {g.waitlisted ? 'Move up to going' : 'Move to the waitlist'}
                    </button>
                  )}
                  {!g.waitlisted && (
                    <button
                      type="button"
                      disabled={rosterBusy}
                      onClick={() => (g.dropped_at ? void setDropped(g, false) : setConfirm({ who: g, action: 'drop' }))}
                      className="font-body text-xs text-gray-400 hover:text-white underline-offset-2 hover:underline disabled:opacity-60 cursor-pointer"
                    >
                      {g.dropped_at ? 'Reinstate' : 'Mark as dropped'}
                    </button>
                  )}
                  {paymentMode !== 'free' && !g.waitlisted && !live && (
                    <button
                      type="button"
                      disabled={rosterBusy}
                      onClick={() => void setPaid(g, true)}
                      className="font-body text-xs text-gray-400 hover:text-white underline-offset-2 hover:underline disabled:opacity-60 cursor-pointer"
                    >
                      {paymentMode === 'link' ? 'Mark as paid' : 'Mark paid in person'}
                    </button>
                  )}
                  {order?.source === 'manual' && order.status === 'paid' && (
                    <button
                      type="button"
                      disabled={rosterBusy}
                      onClick={() => void setPaid(g, false)}
                      className="font-body text-xs text-gray-400 hover:text-white underline-offset-2 hover:underline disabled:opacity-60 cursor-pointer"
                    >
                      Mark as not paid
                    </button>
                  )}
                  {paidOnline(order) && (
                    <button
                      type="button"
                      disabled={rosterBusy}
                      onClick={() => setConfirm({ who: g, action: 'refund' })}
                      className="font-body text-xs text-gray-400 hover:text-white underline-offset-2 hover:underline disabled:opacity-60 cursor-pointer"
                    >
                      Refund
                    </button>
                  )}
                  {/* A walk-in's own two: the name is the organiser's to fix,
                      and the day they sign up, the link makes their results
                      that user's. */}
                  {g.guest && (
                    <>
                      <button
                        type="button"
                        disabled={rosterBusy}
                        onClick={() => openGuestSheet(g, 'rename')}
                        className="font-body text-xs text-gray-400 hover:text-white underline-offset-2 hover:underline disabled:opacity-60 cursor-pointer"
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        disabled={rosterBusy}
                        onClick={() => openGuestSheet(g, 'link')}
                        className="font-body text-xs text-gray-400 hover:text-white underline-offset-2 hover:underline disabled:opacity-60 cursor-pointer"
                      >
                        Link to a username
                      </button>
                    </>
                  )}
                </div>
              </div>
    );
  };

  /** The order behind the open sheet, when there is money we can send back. */
  const sheetOrder = confirm ? paidBy.get(confirm.who.user_id) : undefined;
  const sheetPaid  = paidOnline(sheetOrder) ? sheetOrder : null;

  return (
    <>
      <PanelSection
        title="Who is coming"
        action={
          rosterState === 'saving' ? 'Saving…'
          : rosterState === 'error' ? 'Not saved'
          : goingList.length > 0 || cap != null
            ? `${goingList.length}${cap != null ? `/${cap}` : ''} going`
            : ''
        }
      />

      <div className="flex flex-col gap-2">
        {offer && offer.length > 0 && (
          <Callout flavour="warning" leadingIcon={false}>
            <div className="flex flex-col gap-2">
              <span>
                {offer.length === 1
                  ? <>There is a place now. Move <strong>{playerLabel(offer[0])}</strong> up from the waitlist?</>
                  : <>There are {offer.length} places now. Move {offer.map((g, n) => (
                      <span key={g.user_id}>{n > 0 ? (n === offer.length - 1 ? ' and ' : ', ') : ''}<strong>{playerLabel(g)}</strong></span>
                    ))} up from the waitlist?</>}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button size="sm" className="whitespace-nowrap" disabled={rosterBusy} onClick={() => void acceptOffer(offer)}>
                  {offer.length === 1 ? 'Move them up' : `Move all ${offer.length} up`}
                </Button>
                <Button size="sm" variant="ghost" className="whitespace-nowrap" disabled={rosterBusy} onClick={() => setOffer(null)}>
                  Leave them waiting
                </Button>
              </div>
            </div>
          </Callout>
        )}
        {goingList.length > 0 && (
          <div className="flex flex-col gap-1.5">
            {goingList.map(renderRow)}
          </div>
        )}

        {/* Dropped out: still here, because their results are, but counted
            for nothing and paired no more. Greyed so the eye skips them. */}
        {droppedList.length > 0 && (
          <div className="flex flex-col gap-1.5 opacity-60">
            <p className="font-body text-xs uppercase tracking-[1.2px] text-gray-500 pt-1">
              Dropped out · {droppedList.length}
            </p>
            {droppedList.map(renderRow)}
          </div>
        )}

        {/* The waitlist, in the order it moves up. Headed even when the going
            list is empty, because a waitlist with nobody going is the odd
            state the organiser should see named: the cap is lower than it
            ought to be, or everyone going has left. */}
        {waitingList.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <p className="font-body text-xs uppercase tracking-[1.2px] text-amber-400 pt-1">
              Waitlist · {waitingList.length}
            </p>
            {waitingList.map(renderRow)}
          </div>
        )}

        {payingNow > 0 && (
          <p className="font-body text-xs text-gray-400">
            {payingNow === 1
              ? '1 person is paying now. Their place is held for half an hour.'
              : `${payingNow} people are paying now. Their places are held for half an hour.`}
          </p>
        )}

        {strays.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <p className="font-body text-xs uppercase tracking-[1.2px] text-amber-400 pt-1">
              Paid, not on the list · {strays.length}
            </p>
            {strays.map(o => {
              const name = names[o.user_id] ? `@${names[o.user_id]}` : 'Someone who paid';
              return (
                <div key={o.id} className="flex items-center gap-2 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2">
                  <span className="flex-1 min-w-0 truncate font-body text-sm text-gray-200">{name}</span>
                  <Button size="sm" variant="outline" color="secondary" className="whitespace-nowrap" disabled={rosterBusy}
                    aria-label={`Refund ${name} ${owed(o)}`}
                    onClick={() => setStray({ order: o, name })}>
                    Refund
                  </Button>
                </div>
              );
            })}
          </div>
        )}

        {paymentError && (
          <Callout flavour="bad" onDismiss={() => setPaymentError(null)}>{paymentError}</Callout>
        )}

        {/* Full width, with the button on the row beneath: the label is
            long ("Add someone else coming") and a field beside a button was
            two words wide. */}
        <Input
          // Explicit, because Input derives one from the LABEL when it is
          // not given an id, and another username field may share a panel.
          id="pack-participant-handle"
          label={addMode === 'guest' ? 'Add a walk-in' : roster.length > 0 ? 'Add someone else coming' : 'Add someone coming'}
          placeholder={addMode === 'guest' ? 'Their name, as the room should see it' : '@username'}
          value={goer}
          disabled={rosterBusy}
          onChange={e => { setGoer(e.target.value); setRosterError(null); }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void signUp(); } }}
        />

        {/* The other kind of add, and the button. A walk-in has no account
            to resolve, so the field takes a name instead; one field, two
            modes, because a panel with two "add" fields is the hazard
            EventAdminsPanel already is. */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <button
            type="button"
            disabled={rosterBusy}
            onClick={() => { setAddMode(m => (m === 'guest' ? 'user' : 'guest')); setRosterError(null); }}
            className="font-body text-xs text-gray-400 hover:text-white underline-offset-2 hover:underline disabled:opacity-60 cursor-pointer"
          >
            {addMode === 'guest' ? 'Add by username instead' : 'Add a walk-in instead'}
          </button>
          <Button size="sm" disabled={rosterBusy || !goer.trim()} onClick={() => void signUp()}>
            Add
          </Button>
        </div>
        {addMode === 'guest' && (
          <span className="font-body text-xs text-gray-500">
            Somebody without an account. They show on the pairings and standings as typed, wherever readers can see them, and you can link them to a username later.
          </span>
        )}

        {rosterError && (
          <Callout flavour="bad" onDismiss={() => setRosterError(null)}>{rosterError}</Callout>
        )}

        <p className="font-body text-xs text-gray-500">
          {pack.status === 'published'
            ? `Readers sign themselves up from the event's page. Being on this list
               changes nothing about what someone can edit, and only people who can
               edit this event can see it.`
            : `Nobody can sign up until this is published — you can still put down
               anyone who has already said yes. Only people who can edit this event
               see the list.`}
          {cap != null
            ? ` Anyone you add goes straight to going, even past the ${cap} ${cap === 1 ? 'place' : 'places'}; readers past it join the waitlist and move up by themselves when a place opens. Somebody who drops out keeps their results and holds no place.`
            : ''}
        </p>
      </div>

      {/* ── The second press ──────────────────────────────────────────────
          A drop, or a removal of somebody with results on the board: both
          say what stays and what goes before anything does. And a walk-in's
          rename or link, which take a value typed here. */}
      <Sheet open={confirm != null} onClose={() => setConfirm(null)} className="max-w-md"
        footer={confirm && (
          <div className="flex items-center gap-2">
            <Button variant="ghost" className="flex-1" disabled={rosterBusy} onClick={() => setConfirm(null)}>
              {confirm.action === 'rename' || confirm.action === 'link' || confirm.action === 'refund' ? 'Cancel' : 'Keep them'}
            </Button>
            {confirm.action === 'remove' && !sheetPaid && played?.has(confirm.who.user_id) && (
              <Button variant="outline" disabled={rosterBusy} onClick={() => void setDropped(confirm.who, true)}>
                Drop them instead
              </Button>
            )}
            {confirm.action === 'remove' && sheetPaid ? (
              <>
                <Button variant="outline" color="danger" disabled={rosterBusy} onClick={() => void removeKeepingMoney(confirm.who)}>
                  Don’t refund
                </Button>
                <Button color="danger" disabled={rosterBusy} onClick={() => void refund(sheetPaid, true)}>
                  Refund
                </Button>
              </>
            ) : confirm.action === 'refund' ? (
              <Button color="danger" disabled={rosterBusy || !sheetPaid} onClick={() => sheetPaid && void refund(sheetPaid, false)}>
                {sheetPaid ? `Refund ${owed(sheetPaid)}` : 'Refund'}
              </Button>
            ) : confirm.action === 'rename' ? (
              <Button disabled={rosterBusy || !sheetValue.trim()} onClick={() => void renameWalkIn(confirm.who)}>
                Save the name
              </Button>
            ) : confirm.action === 'link' ? (
              <Button disabled={rosterBusy || !sheetValue.trim().replace(/^@/, '')} onClick={() => void linkWalkIn(confirm.who)}>
                Link them
              </Button>
            ) : (
              <Button
                color="danger"
                disabled={rosterBusy}
                onClick={() => (confirm.action === 'drop' ? void setDropped(confirm.who, true) : void removeGoer(confirm.who))}
              >
                {confirm.action === 'drop' ? 'Mark as dropped' : 'Remove them'}
              </Button>
            )}
          </div>
        )}
      >
        {confirm && (confirm.action === 'rename' || confirm.action === 'link') && (
          <div className="flex flex-col gap-3 p-5">
            <h2 className="font-heading text-2xl leading-8 text-white">
              {confirm.action === 'rename' ? `Rename ${confirm.who.handle}` : `Link ${confirm.who.handle} to a username`}
            </h2>
            <p className="font-body text-sm text-gray-400">
              {confirm.action === 'rename'
                ? 'The new name shows everywhere the old one did, including the standings readers can see. It cannot be somebody\u2019s username.'
                : 'Everything this walk-in did in this event \u2014 their matches, results, faction and team \u2014 becomes that user\u2019s, and the walk-in is gone. If the user is already on the roster the two are merged; if both have a result in the same round, this is refused and nothing changes.'}
            </p>
            <Input
              id="pack-guest-sheet-value"
              label={confirm.action === 'rename' ? 'Name' : 'Username'}
              placeholder={confirm.action === 'rename' ? 'Their name' : '@username'}
              value={sheetValue}
              disabled={rosterBusy}
              autoFocus
              onChange={e => setSheetValue(e.target.value)}
              onKeyDown={e => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                if (confirm.action === 'rename') void renameWalkIn(confirm.who); else void linkWalkIn(confirm.who);
              }}
            />
          </div>
        )}
        {confirm?.action === 'refund' && (
          <div className="flex flex-col gap-3 p-5">
            <h2 className="font-heading text-2xl leading-8 text-white">Refund {playerLabel(confirm.who)}?</h2>
            <p className="font-body text-sm text-gray-400">
              {sheetPaid ? `${owed(sheetPaid)} goes` : 'Their payment goes'} back to the card they paid with. They keep their place and show as Refunded. To take them off the list as well, use the bin instead.
            </p>
          </div>
        )}
        {confirm && (confirm.action === 'drop' || confirm.action === 'remove') && (
          <div className="flex flex-col gap-3 p-5">
            <h2 className="font-heading text-2xl leading-8 text-white">
              {confirm.action === 'drop' ? `Mark ${playerLabel(confirm.who)} as dropped?` : `Remove ${playerLabel(confirm.who)}?`}
            </h2>
            <p className="font-body text-sm text-gray-400">
              {confirm.action === 'drop'
                ? (played?.has(confirm.who.user_id)
                    ? 'Their results so far stay on the board and still count for their opponents. Any match of theirs in a round nobody has played yet comes off, they are not paired again, and their place opens. You can reinstate them later.'
                    : 'They have nothing on the board yet. They are not paired, their place opens, and they stay on the list in case they come back — you can reinstate them later.')
                : played?.has(confirm.who.user_id)
                  ? 'They have results on the board. Removing them deletes those results and every match they played, which changes their opponents\u2019 records. Marking them as dropped keeps all of that and only takes them out of the running.'
                  : 'They come off the list and their place opens.'}
            </p>
            {/* Only money that came through us can go back through us. */}
            {confirm.action === 'remove' && sheetPaid && (
              <p className="font-body text-sm text-gray-300">
                They paid online. Refunding sends {owed(sheetPaid)} back to their card. If you don’t refund them now, you can still do it later from this list.
              </p>
            )}
            {confirm.action === 'remove' && !sheetPaid && sheetOrder?.status === 'paid' && (
              <p className="font-body text-sm text-gray-300">
                You marked them as paid. BattlePack didn’t take that money, so any refund is yours to give.
              </p>
            )}
            {confirm.action === 'drop' && sheetPaid && (
              <p className="font-body text-sm text-gray-300">
                This doesn’t refund them. You can do that separately.
              </p>
            )}
          </div>
        )}
      </Sheet>

      <Sheet open={stray != null} onClose={() => setStray(null)} className="max-w-md"
        footer={stray && (
          <div className="flex items-center gap-2">
            <Button variant="ghost" className="flex-1" disabled={rosterBusy} onClick={() => setStray(null)}>Cancel</Button>
            <Button color="danger" disabled={rosterBusy} onClick={() => { const o = stray.order; setStray(null); void refund(o, false); }}>
              Refund {owed(stray.order)}
            </Button>
          </div>
        )}
      >
        {stray && (
          <div className="flex flex-col gap-3 p-5">
            <h2 className="font-heading text-2xl leading-8 text-white">Refund {stray.name}?</h2>
            <p className="font-body text-sm text-gray-400">{owed(stray.order)} goes back to the card they paid with.</p>
          </div>
        )}
      </Sheet>
    </>
  );
};

export default RosterPanel;
