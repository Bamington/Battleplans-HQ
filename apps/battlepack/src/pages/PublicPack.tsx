/**
 * PublicPack.tsx — a published pack, for anyone. Route: /:slug
 *
 * The page the whole publish flow has been reserving a URL for. It renders the
 * SAME document the editor's centre column does, from packBody, because an
 * attendee and an organiser should be looking at the same thing.
 *
 * NO SESSION REQUIRED, and no session used. It reads through
 * `battlepack_by_slug`, a SECURITY DEFINER function that only ever returns
 * published packs — the battlepack tables remain unreadable to anon. See
 * 20260802000000.
 *
 * THE ROUTE IS A CATCH-ALL AT THE ROOT, so every path this app defines is
 * permanently reserved against slugs: `app`, `login`, `auth`, `gallery`. React
 * Router matches the more specific route first, so those keep working — but a
 * new top-level route silently makes that slug unreachable, which is why the
 * list is written down here and in CLAUDE.md.
 *
 * A slug that does not resolve says WHY. battlepack_slugs outlives its packs
 * precisely so "this event was taken down" can be told apart from "no such
 * address", and a single 404 would throw that away.
 */

import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AppFooter, Bookmark, BookmarkBold, Breadcrumbs, Button, ButtonPair, Callout, GAME_BANNERS, GAME_ICONS, Input, Modal, Notebook,
  PortalStyleContext, SearchSelect, Select, Tabs, UsersGroupRounded, eventStyleLabel, supabase, usePlatformApps,
} from '@battleplans/ui';
import { backCrumb } from '../lib/backCrumb';
import { PackHero, DocumentSection, DocumentRow, KeyInfoCard, sectionId } from '../components/PackDocument';
import { REFUND_RULE, categoryBody, groupIntoRows, isFull, keyInfoRows, signupRow } from '../components/packBody';
import { cancelPayment, checkPayment, formatPrice, myOrder, packPrice, paidOnline, startCheckout } from '../lib/payments';
import type { Order, PaymentOutcome } from '../lib/payments';
import { factionOptions } from '../lib/pickerOptions';
import AddToCalendar from '../components/AddToCalendar';
import { CATEGORY_TABS, tabLabel, visibleCategories } from '../registry/categories';
import {
  bannerUrl, getPublicPack, rememberCalendarAdd, prefetchLinkPreviews, listPublicRoster,
  joinPack, leavePack, myParticipation, setMyChoice, setParticipantDropped,
  mySave, savePack, unsavePack,
  listScores, reportScore, scoringRounds,
  listMatches, reportMatch, outcomeLabel, arrangeMatch, listOpponents, listGuestNames, playerLabel,
} from '../lib/packs';
import { packCalendarEvents } from '../lib/calendar';
import type { Choice, Match, MyParticipation, Opponent, PublicPack as PublicPackData, PublicRosterRow, Score } from '../lib/packs';
import { impliedOutcome } from '../lib/pairings';
import { TEXTURE_CLASS, textureLayerStyle, themeColorVars } from '@battleplans/ui';
import { useThemeCatalogue } from '@battleplans/ui';
import { friendlyError, useBareLocation } from '@battleplans/ui';


/** What an unresolvable slug says, by why it did not resolve. */
const MISSING_COPY: Record<string, { heading: string; body: string }> = {
  withdrawn: {
    heading: 'This event is not available',
    body: 'The organiser has taken this pack down. It may come back — the address still belongs to it.',
  },
  gone: {
    heading: 'This event has been deleted',
    body: 'The organiser removed it. This address is retired and will never point anywhere else.',
  },
  unknown: {
    heading: 'No event here',
    body: 'Check the address for a typo. Nothing has ever been published at this one.',
  },
};

export default function PublicPack() {
  useThemeCatalogue();
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<PublicPackData | null>(null);
  // Asked only when no event answers to this address. See the redirect below.
  const club = useBareLocation(data?.state === 'unknown' ? slug : null);

  useEffect(() => {
    let stale = false;
    setData(null);
    getPublicPack(slug).then(d => {
      if (stale) return;
      // Warm the link cards now, not when their tab is opened: Tickets and
      // Registration sit on the second tab, and a card that arrives after
      // the tab does is the "weird loading" Chris saw (2026-12-14).
      prefetchLinkPreviews(d.categories ?? []);
      setData(d);
    });
    return () => { stale = true; };
  }, [slug]);

  /**
   * Whether this reader is already coming, and the toggle.
   *
   * ABOVE THE EARLY RETURNS BELOW, because hooks cannot be called
   * conditionally: declared after them, these three would not run on the first
   * render (when `data` is null and the page returns blank) and would appear
   * on the second, which React throws on. So they read the pack id out of
   * `data` defensively instead of relying on it being resolved.
   *
   * The join state is read straight from the table — the policy lets a caller
   * see their OWN row — rather than from `battlepack_by_slug`, which
   * deliberately answers the same thing to everybody. A signed-out reader
   * simply gets false.
   */
  const packId = data?.pack?.id ?? null;
  // Up here rather than beside its other uses further down: `toggleGoing`
  // closes over it, and a const declared fifty lines below the closure that
  // reads it only works by accident of when the click happens.
  const canonicalSlug = data?.display_slug ?? data?.pack?.slug ?? '';
  /** This reader's own row: null when not on the list, else what they have said and whether they are waiting. */
  const [mine, setMine] = useState<MyParticipation | null>(null);
  const [goingBusy, setGoingBusy] = useState(false);
  /** This reader's payment for this event, if there is one. Its own record: being on the list is not having paid. */
  const [order, setOrder] = useState<Order | null>(null);
  /** What the page has to say about signing up or paying, at the top where it is seen. */
  const [notice, setNotice] = useState<{ flavour: 'default' | 'good' | 'warning' | 'bad'; text: string } | null>(null);
  const [params, setParams] = useSearchParams();
  // Opened full-screen from another page (EventPreviewModal): the way back.
  const { apps } = usePlatformApps();
  /**
   * Whether this reader has SAVED the event — on their list without signing
   * up. Read from the table like `mine` is: the policy shows a caller their
   * own row and nobody else's, and the public read says nothing about it.
   */
  const [saved, setSaved] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  /**
   * The sign-up sheet. Opened instead of joining outright when the event has
   * something to ask — a faction list, or sides players pick — and skipped
   * entirely when it has not, so a plain tournament keeps its one-tap button.
   */
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<Choice>({ faction_id: null, team_id: null });
  /**
   * Who is going — the public list behind "Show who's going", read when the
   * modal opens rather than with the page, since most readers never ask.
   * Null until it has been read; an error is shown in the modal.
   */
  const [whoOpen, setWhoOpen] = useState(false);
  const [who, setWho] = useState<PublicRosterRow[] | null>(null);
  const [whoError, setWhoError] = useState<string | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  /**
   * This reader's own scores, confirmed or not. The table only reads them
   * once they are confirmed, so the reporting row keeps its own list — and
   * RLS hands a participant exactly their rows, nobody else's.
   */
  const [myScores, setMyScores] = useState<Score[]>([]);
  const [scoreDrafts, setScoreDrafts] = useState<Record<string, string>>({});
  const [scoreBusy, setScoreBusy] = useState(false);
  const [scoreError, setScoreError] = useState<string | null>(null);
  /**
   * This reader's own matches, when the event scores matches — RLS hands a
   * participant every match on the event, and the box shows the ones they
   * are in. Opponents' handles come from public_profiles, because a match
   * row names people by id and the public read sends handles only once the
   * organiser has switched the pairings on.
   */
  const [myMatches, setMyMatches] = useState<Match[]>([]);
  /** Every match on the event, so the arrange row can skip people already playing a round. */
  const [allMatches, setAllMatches] = useState<Match[]>([]);
  const [handles, setHandles] = useState<Record<string, string>>({});
  /** Which of those ids are walk-ins, whose name is written without the `@`. */
  const [guestIds, setGuestIds] = useState<Set<string>>(new Set());
  /**
   * Arranging a match, when the organiser lets players do that: who may be
   * played, and the round and opponent picked so far.
   */
  const [opponents, setOpponents] = useState<Opponent[]>([]);
  const [arrangeRound, setArrangeRound] = useState('');
  const [arrangeOpp, setArrangeOpp] = useState('');
  /** The signed-in reader's id, so a match can be read from their side. */
  const [myId, setMyId] = useState<string | null>(null);
  const [matchDrafts, setMatchDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!packId) { setMine(null); return; }
    let stale = false;
    myParticipation(packId).then(v => { if (!stale) setMine(v); }).catch(() => {});
    return () => { stale = true; };
  }, [packId]);

  // Read whatever the event costs today: one made free after they paid still
  // owes them the truth. Absent on a database without payments.
  const knowsPayments = data?.pack?.payment_mode !== undefined;
  useEffect(() => {
    if (!packId || !knowsPayments) { setOrder(null); return; }
    let stale = false;
    myOrder(packId).then(o => { if (!stale) setOrder(o); }).catch(() => {});
    return () => { stale = true; };
  }, [packId, knowsPayments]);

  /**
   * Back from the payment page.
   *
   * Coming back proves nothing, so Stripe is asked, a few times, until it has
   * an answer. Cancelling lets go of the held place, unless the payment went
   * through first, in which case it counts. A ref, not state: React runs
   * effects twice in development and this must happen once.
   */
  const returned = params.get('payment');
  const returnedOrder = params.get('order');
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!returned || !returnedOrder || !packId || handled.current === returnedOrder) return;
    handled.current = returnedOrder;
    setParams(p => { p.delete('payment'); p.delete('order'); return p; }, { replace: true });

    const settle = async (status: PaymentOutcome) => {
      await refresh();
      setNotice(
        status === 'paid'     ? { flavour: 'good',    text: 'Payment received. You’re going!' }
        : status === 'refunded' ? { flavour: 'warning', text: 'Your payment came through too late for a place, so it has been refunded in full.' }
        : status === 'expired'  ? { flavour: 'default', text: 'You haven’t been charged, and your place has been let go. You can sign up again whenever you like.' }
        : { flavour: 'warning', text: 'We haven’t heard back about your payment yet. Please don’t pay again. Reload this page in a few minutes.' });
    };

    void (async () => {
      try {
        if (returned === 'cancelled') { await settle(await cancelPayment(returnedOrder)); return; }
        setNotice({ flavour: 'default', text: 'Confirming your payment…' });
        let status: PaymentOutcome = 'open';
        for (let n = 0; n < 8 && status === 'open'; n++) {
          if (n > 0) await new Promise(r => setTimeout(r, 2000));
          status = await checkPayment(returnedOrder);
        }
        await settle(status);
      } catch (e) {
        setNotice({
          flavour: 'warning',
          text: returned === 'cancelled'
            ? friendlyError(e, 'Couldn’t cancel that payment.')
            : 'We couldn’t check your payment just now. Please don’t pay again. Reload this page in a few minutes.',
        });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returned, returnedOrder, packId]);

  useEffect(() => {
    if (!packId) { setSaved(false); return; }
    let stale = false;
    mySave(packId).then(v => { if (!stale) setSaved(v); }).catch(() => {});
    return () => { stale = true; };
  }, [packId]);

  useEffect(() => {
    if (!packId || !mine) { setMyScores([]); return; }
    let stale = false;
    listScores(packId).then(s => { if (!stale) setMyScores(s); }).catch(() => {});
    return () => { stale = true; };
  }, [packId, mine]);

  const scoresMatches = data?.pack?.scoring_scheme != null;
  const arranges = scoresMatches && data?.pack?.matches_arranged === true && mine != null && !mine.waitlisted && !mine.dropped;
  useEffect(() => {
    if (!arranges) { setOpponents([]); return; }
    let stale = false;
    listOpponents(canonicalSlug).then(o => { if (!stale) setOpponents(o); }).catch(() => {});
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arranges, canonicalSlug, mine]);
  useEffect(() => {
    if (!packId || !mine || !scoresMatches) { setMyMatches([]); return; }
    void loadMyMatches(packId).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packId, mine, scoresMatches]);

  /** Read the matches, keep the ones this reader is in, and name the opponents. */
  async function loadMyMatches(id: string) {
    const all = await listMatches(id);
    setAllMatches(all);
    const { data: { user } } = await supabase.auth.getUser();
    const me = user?.id;
    setMyId(me ?? null);
    const own = me ? all.filter(m => m.player_a === me || m.player_b === me) : [];
    setMyMatches(own);
    const ids = [...new Set(own.flatMap(m => [m.player_a, m.player_b]).filter((x): x is string => !!x))];
    if (ids.length === 0) { setHandles({}); setGuestIds(new Set()); return; }
    const { data: rows } = await supabase.from('public_profiles').select('id, handle').in('id', ids);
    const named: Record<string, string> = Object.fromEntries((rows ?? []).map(r => [r.id as string, (r.handle as string) ?? '?']));
    // A walk-in opponent is not in public_profiles: their name is on the
    // event, and a participant may read it (20261206130000).
    const guests = ids.some(x => !(x in named)) ? await listGuestNames(id).catch(() => ({} as Record<string, string>)) : {};
    for (const [gid, name] of Object.entries(guests)) if (!(gid in named)) named[gid] = name;
    setHandles(named);
    setGuestIds(new Set(Object.keys(guests)));
  }

  const going = mine != null;
  const factionList = data?.factions ?? [];
  const teamList    = data?.pack?.team_mode === 'player' ? (data?.teams ?? []) : [];
  // Nothing to ask once the organiser has locked choices: a new sign-up is
  // still taken, and they place the person.
  const asks = !data?.pack?.signup_locked && (factionList.length > 0 || teamList.length > 0);
  /**
   * Leaving with a match on the board is a DROP, not a delete: the results
   * stay, the seat does not. It always goes through the sheet, so the
   * difference is said before it happens.
   */
  const dropPath = going && !mine?.waitlisted && !mine?.dropped && myMatches.length > 0;

  /** Signing up here means paying here. */
  const native    = data?.pack?.payment_mode === 'native';
  const price     = data?.pack ? packPrice(data.pack) : null;
  const paid      = order?.status === 'paid';
  /** Paid through us, so the place cannot just be given up: it is refunded first. */
  const paidHere  = paidOnline(order);
  const holding   = order?.status === 'pending';
  /** What they would be charged: an open payment keeps the price it started at. */
  const priceNow  = holding && order.amount_cents != null && order.currency ? formatPrice(order.amount_cents, order.currency) : price;
  /** Where the organiser takes the money themselves. Checked again here: it is about to be followed. */
  const payLink   = data?.pack?.payment_mode === 'link' && data.pack.payment_url?.startsWith('https://') ? data.pack.payment_url : null;
  const hasPlace  = going && !mine?.waitlisted && !mine?.dropped;
  const taken     = (data?.going ?? 0) + Math.max(0, (data?.held ?? 0) - (holding ? 1 : 0));
  /** Somebody with no place yet needs one to be free; somebody already going does not. */
  const canPayNow = native && !paid && data?.payments_ready === true
    && (hasPlace || holding || !isFull(taken, data?.pack?.player_cap ?? null));
  /** On the list and not paid: people who were going before a price was set, or who pay elsewhere. */
  const owesHere  = going && !mine?.dropped && canPayNow;
  const owesLink  = hasPlace && !paid ? payLink : null;

  const toLogin = () => navigate(`/login?next=${encodeURIComponent(`/${canonicalSlug}`)}`);

  /**
   * Save or unsave. Tells the organiser nothing and asks the reader nothing;
   * a signed-out reader is sent to sign in and back, the way "I'm going" does.
   */
  async function pressSave() {
    if (saveBusy || !canonicalSlug) return;
    setSaveBusy(true);
    try {
      const ok = saved ? await unsavePack(canonicalSlug) : await savePack(canonicalSlug);
      if (!ok) { toLogin(); return; }
      setSaved(!saved);
    } catch {
      // Nothing destructive failed — the row simply did not take.
    } finally {
      setSaveBusy(false);
    }
  }

  /** Re-read the public data and this reader's row after any write. */
  async function refresh() {
    setData(await getPublicPack(canonicalSlug));
    if (packId) setMine(await myParticipation(packId).catch(() => null));
    if (packId && knowsPayments) setOrder(await myOrder(packId).catch(() => null));
    // The list may have changed by this very write; read it afresh next time.
    setWho(null);
  }

  /** Open the list of who is going, reading it on the first open. */
  async function openWho() {
    setWhoOpen(true);
    if (who) return;
    setWhoError(null);
    try {
      setWho(await listPublicRoster(canonicalSlug));
    } catch (e) {
      setWhoError(friendlyError(e, "Couldn't load who's going."));
    }
  }

  /**
   * One of the reader's own score boxes lost focus. Blank withdraws; a
   * number reports. A confirmed score cannot be touched and the box is
   * disabled, so the function never sees one — the database refuses anyway.
   */
  async function commitMyScore(roundId: string) {
    const raw = scoreDrafts[roundId];
    if (raw === undefined || !packId) return;
    const current = myScores.find(s => (s.segment_id ?? s.item_id) === roundId) ?? null;
    const next = raw.trim() === '' ? null : Number(raw);
    const drop = () => setScoreDrafts(d => { const { [roundId]: _, ...rest } = d; return rest; });
    if ((next != null && !Number.isFinite(next)) || (current?.points ?? null) === next) { drop(); return; }
    setScoreBusy(true);
    setScoreError(null);
    try {
      await reportScore(canonicalSlug, roundId, next);
      drop();
      setMyScores(await listScores(packId).catch(() => []));
      // The table may now have a row to show — only after confirmation, but
      // the organiser could have confirmed something else meanwhile.
      setData(await getPublicPack(canonicalSlug));
    } catch (e) {
      setScoreError(friendlyError(e, 'Could not save your score.'));
    } finally {
      setScoreBusy(false);
    }
  }

  /** The reader put a match on the board: them against the opponent picked, in the round picked. */
  async function arrange() {
    if (!packId || !arrangeRound || !arrangeOpp) return;
    setScoreBusy(true);
    setScoreError(null);
    try {
      await arrangeMatch(canonicalSlug, arrangeRound, arrangeOpp);
      setArrangeOpp('');
      await loadMyMatches(packId);
      setData(await getPublicPack(canonicalSlug));
    } catch (e) {
      setScoreError(friendlyError(e, 'Could not add the match.'));
    } finally {
      setScoreBusy(false);
    }
  }

  /**
   * The reader said how their match went, from their side. Game points come
   * from the boxes beside it. One shot: the database refuses a second report
   * on a match, so there is no taking back — that is the organiser's job.
   */
  async function reportMine(m: Match, outcome: string) {
    if (!packId) return;
    const num = (raw: string | undefined, fallback: number | null) => {
      if (raw === undefined) return fallback;
      if (raw.trim() === '') return null;
      const n = Number(raw);
      return Number.isFinite(n) ? n : fallback;
    };
    const { data: { user } } = await supabase.auth.getUser();
    const amA = user?.id === m.player_a;
    const mine = num(matchDrafts[`${m.id}:mine`], amA ? m.game_points_a : m.game_points_b);
    const theirs = num(matchDrafts[`${m.id}:theirs`], amA ? m.game_points_b : m.game_points_a);
    setScoreBusy(true);
    setScoreError(null);
    try {
      await reportMatch(canonicalSlug, m.id, outcome, mine, theirs);
      setMatchDrafts(d => { const { [`${m.id}:mine`]: _a, [`${m.id}:theirs`]: _b, ...rest } = d; return rest; });
      await loadMyMatches(packId);
      setData(await getPublicPack(canonicalSlug));
    } catch (e) {
      setScoreError(friendlyError(e, 'Could not save your result.'));
    } finally {
      setScoreBusy(false);
    }
  }

  /**
   * Hold a place and go to the payment page. Leaves this page, so the busy
   * state is only put back when it did not.
   */
  async function pay(choice: Choice) {
    const { url, status } = await startCheckout(canonicalSlug, choice);
    if (url) { window.location.assign(url); return true; }
    await refresh();
    if (status === 'paid') setNotice({ flavour: 'good', text: 'You’ve already paid for this event.' });
    return false;
  }

  /** Signed up, and the organiser takes the money on a page of their own. Nobody waiting is sent to pay. */
  async function sendToPayLink() {
    if (!payLink || !packId) return false;
    const row = await myParticipation(packId).catch(() => null);
    if (!row || row.waitlisted) return false;
    window.location.assign(payLink);
    return true;
  }

  /** The Key Info row was pressed. */
  async function pressGoing() {
    if (!packId) return;
    // Anything to decide or be told opens the sheet. One tap still joins or
    // leaves a plain free event.
    if (asks || dropPath || (going && (paidHere || owesHere || owesLink))) {
      // Signed out gets sent to sign in before being asked anything, rather
      // than filling a sheet in and losing it on submit.
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) { toLogin(); return; }
      setDraft(mine ?? { faction_id: null, team_id: null });
      setSheetError(null);
      setSheetOpen(true);
      return;
    }
    setGoingBusy(true);
    setNotice(null);
    try {
      if (going) {
        const { data: auth } = await supabase.auth.getUser();
        if (auth.user) await leavePack(packId, auth.user.id);
      } else if (native) {
        const { data: auth } = await supabase.auth.getUser();
        if (!auth.user) { toLogin(); return; }
        if (await pay({ faction_id: null, team_id: null })) return;
      } else {
        // False means signed out, which on a public page is a prompt rather
        // than an error: send them to sign in and back to this page.
        const ok = await joinPack(canonicalSlug);
        if (!ok) { toLogin(); return; }
        if (await sendToPayLink()) return;
      }
      // The count on screen comes from the public read, so re-read it rather
      // than guessing: somebody else may have joined since the page loaded.
      await refresh();
    } catch (e) {
      setNotice({ flavour: 'bad', text: friendlyError(e, 'That did not take. Try again.') });
    } finally {
      setGoingBusy(false);
    }
  }

  /** The sheet's way to the payment page, for somebody signing up or already on the list. */
  async function payFromSheet() {
    setGoingBusy(true);
    setSheetError(null);
    try {
      if (await pay(draft)) return;
      setSheetOpen(false);
    } catch (e) {
      setSheetError(friendlyError(e, 'That did not take. Try again.'));
    } finally {
      setGoingBusy(false);
    }
  }

  /** The sheet's main button: sign up with the draft, or save a changed one. */
  async function submitSheet() {
    setGoingBusy(true);
    setSheetError(null);
    try {
      const ok = going ? await setMyChoice(canonicalSlug, draft) : await joinPack(canonicalSlug, draft);
      if (!ok) { toLogin(); return; }
      if (!going && await sendToPayLink()) return;
      await refresh();
      setSheetOpen(false);
    } catch (e) {
      // A full team or a lock arrives as a message written to be shown.
      setSheetError(friendlyError(e, 'That did not take. Try again.'));
    } finally {
      setGoingBusy(false);
    }
  }

  async function leaveFromSheet() {
    if (!packId) return;
    setGoingBusy(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (auth.user) await leavePack(packId, auth.user.id);
      await refresh();
      setSheetOpen(false);
    } catch (e) {
      setSheetError(friendlyError(e, 'That did not take. Try again.'));
    } finally {
      setGoingBusy(false);
    }
  }

  /** The sheet's "Drop out": results stay, no more pairings, only the organiser can undo it. */
  async function dropFromSheet() {
    if (!packId) return;
    setGoingBusy(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (auth.user) await setParticipantDropped(packId, auth.user.id, true);
      await refresh();
      setSheetOpen(false);
    } catch (e) {
      setSheetError(friendlyError(e, 'That did not take. Try again.'));
    } finally {
      setGoingBusy(false);
    }
  }

  // Deliberately blank rather than a spinner. The lookup is one round trip and
  // a spinner that shows for 200ms is a flash, not information.
  if (!data) return <div className="min-h-dvh bg-gray-950" />;

  // No event has ever had this address, but a store or club may: "/mini-myths"
  // is "/@mini-myths" without the "@". An event's slug always wins — this is
  // asked only once the word has turned out not to be one.
  if (data.state === 'unknown') {
    if (club === undefined) return <div className="min-h-dvh bg-gray-950" />;
    if (club) return <Navigate to={`/@${club}`} replace />;
  }

  if (data.state !== 'published' || !data.pack) {
    const copy = MISSING_COPY[data.state] ?? MISSING_COPY.unknown;
    return (
      <div className="min-h-dvh bg-gray-950 flex flex-col items-center justify-center gap-3 px-6 text-center">
        <Notebook className="w-10 h-10 text-gray-700" />
        <h1 className="font-heading text-3xl leading-9 text-white">{copy.heading}</h1>
        <p className="font-body text-base leading-6 text-gray-400 max-w-md">{copy.body}</p>
      </div>
    );
  }

  const { pack, game, venue, host, categories: rowList = [], segments = [], schedule = [] } = data;

  const rows = Object.fromEntries(rowList.map(r => [r.category_key, r]));
  const categories = visibleCategories(pack.game_id, rows, pack);

  // An upload first, then the art bundled with the app, which is all most games
  // have. Read from the row because a visitor may be signed out, and the shared
  // map only learns about uploads when somebody is signed in.
  const art = {
    icon:   game ? game.icon  ?? GAME_ICONS[game.slug]   : null,
    banner: game ? game.image ?? GAME_BANNERS[game.slug] : null,
  };

  const tabs = CATEGORY_TABS.filter(t => categories.some(c => c.tab === t.id));
  const info = keyInfoRows(pack, venue);

  // Null when the pack has no date yet — publishable, and nothing a calendar
  // can hold. The button is dropped rather than shown adding an event to today.
  // window.location.origin, so a preview's link points at the preview and
  // production's at production; the pack page is what stays right when the
  // calendar copy does not.
  const events = packCalendarEvents(data, window.location.origin);

  /**
   * The last row of the Key Info card.
   *
   * Recording the add is silent and best-effort: a signed-out reader writes
   * nothing, and a failed write costs one change email rather than the button.
   * Hence no await, no state, no error path.
   */
  /**
   * Saying you are coming, as the last row of Key Info.
   *
   * SEPARATE FROM THE CALENDAR BUTTON, which sits beside it, because the two
   * mean different things: a calendar add is private and tells the organiser
   * nothing, and this is a commitment they can count. Someone may do either,
   * both or neither.
   *
   * Not offered on an event that has already happened — "I'm going" to
   * something last July is not a thing to say, and 91 of the 91 published packs
   * are in the past. And only when the organiser takes sign-ups HERE: an event
   * that registers people on another site, or not at all, has no button.
   */
  const todayIso = new Date().toISOString().slice(0, 10);
  /** Sign-ups close once the event has begun: nobody new joins mid-league. */
  const isPast = !!pack.starts_on && pack.starts_on < todayIso;
  /**
   * But somebody already on the list keeps their row until the LAST day has
   * gone — a drop-out happens mid-event by definition, and the row is where
   * it is done. A one-dayer’s last day is its first.
   */
  const isOver = !!(pack.ends_on ?? pack.starts_on) && (pack.ends_on ?? pack.starts_on)! < todayIso;
  const takesSignups = pack.registration_mode === 'battlepack';

  const goingCount   = data.going ?? 0;
  const waitingCount = data.waiting ?? 0;
  // Places held at the checkout count as taken, except this reader's own.
  const heldCount    = Math.max(0, (data.held ?? 0) - (holding ? 1 : 0));
  const full         = isFull(goingCount + heldCount, pack.player_cap);
  // What you said, read back on the row so a blank one ("You're going ·
  // nothing chosen yet") is visibly a thing still to do.
  const choiceText = going && mine && (factionList.length > 0 || teamList.length > 0)
    ? [
        factionList.find(f => f.id === mine.faction_id)?.name,
        teamList.find(t => t.id === mine.team_id)?.name,
      ].filter(Boolean).join(' · ') || 'nothing chosen yet'
    : null;

  // The same drawing the editor previews — see signupRow. The hairline is
  // only there when Add to Calendar follows: two PRESSABLE rows butted
  // together need a line between them, the fact rows above do not.
  const goingRow = takesSignups && (!isPast || (mine != null && !isOver)) && signupRow({
    state:   mine ? (mine.dropped ? 'dropped' : mine.waitlisted ? 'waitlisted' : 'going') : 'none',
    going:   goingCount,
    waiting: waitingCount,
    cap:     pack.player_cap,
    // A closed waitlist: the row says Full and does not press. The column
    // arrived in 20261207100000, so an older read gets the old behaviour.
    // A paid event never has one.
    waitlist: !native && (pack.waitlist_open ?? true),
    price:    native ? priceNow : null,
    paying:   native && holding,
    held:     heldCount,
    unavailable: native && !data.payments_ready,
    choice:  choiceText,
    onPress: mine?.dropped ? undefined : () => void pressGoing(),
    busy:    goingBusy,
    // The save row always follows, so the hairline always does.
    divider: true,
  });

  // Once the day has passed the button goes, but the section it sat in
  // stays — so say what happened rather than leave the heading bare.
  const noticeBox = notice && (
    <div className="px-5 pt-5" role="status">
      <Callout flavour={notice.flavour} onDismiss={() => setNotice(null)}>{notice.text}</Callout>
    </div>
  );

  const closedRow = takesSignups && isPast && !goingRow ? (
    <p className="font-body text-sm text-gray-500">
      {goingCount > 0 ? `${goingCount} ${goingCount === 1 ? 'person' : 'people'} went.` : 'Sign-ups have closed.'}
    </p>
  ) : null;

  /**
   * The reader's own boxes, one per round, at the top of Standings. Only for
   * somebody who is GOING: a waitlisted person's score would count for
   * nothing, and the database refuses it. A confirmed score is read-only —
   * the organiser's number is the number.
   */
  const rounds = scoringRounds(pack, segments, schedule);
  const scoreBox = mine && !mine.waitlisted && rounds.length > 0 ? (
    <div className="bg-gray-900 border border-gray-800 rounded-lg px-4 py-3 flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-heading text-base text-white">Your scores</span>
        <span className="font-body text-xs text-gray-500">Counted once the organiser confirms them.</span>
      </div>
      {scoreError && <Callout flavour="bad" onDismiss={() => setScoreError(null)}>{scoreError}</Callout>}
      <ul className="flex flex-col gap-1.5">
        {rounds.map(r => {
          const s = myScores.find(x => (x.segment_id ?? x.item_id) === r.id) ?? null;
          const confirmed = s?.status === 'confirmed';
          const value = scoreDrafts[r.id] ?? (s ? String(s.points) : '');
          return (
            <li key={r.id} className="flex items-center gap-3">
              <span className="flex-1 min-w-0 font-body text-sm text-gray-300 truncate">{r.label}</span>
              <span className={`font-body text-xs shrink-0 ${confirmed ? 'text-emerald-400' : s ? 'text-amber-400' : 'text-gray-600'}`}>
                {confirmed ? 'Confirmed' : s ? 'Awaiting confirmation' : ''}
              </span>
              <div className="w-20 shrink-0">
              <Input
                id={`my-score-${r.id}`}
                aria-label={`Your points for ${r.label}`}
                size="sm"
                type="number"
                inputMode="decimal"
                step="any"
                placeholder="–"
                disabled={confirmed || scoreBusy}
                value={value}
                onChange={e => setScoreDrafts(d => ({ ...d, [r.id]: e.target.value }))}
                onBlur={() => void commitMyScore(r.id)}
                onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
              />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  ) : null;

  /**
   * The reader's own matches, when the event scores matches instead of
   * points: which table, against whom, and the result from THEIR side. The
   * first report stands: once either player has reported, the result is
   * read-only for both of them and only the organiser can change it. Any
   * disagreement is settled with the organiser, not here.
   */
  const scheme = pack.scoring_scheme;
  /**
   * Rounds the reader has no match in yet — where they may arrange one. The
   * round whose dates hold today is offered first, so a league player lands
   * on this fortnight.
   */
  const roundOfMatch = (m: Match) => m.segment_id ?? m.item_id;
  const today = new Date().toISOString().slice(0, 10);
  const currentRoundId = segments.find(s => s.starts_on != null && s.starts_on <= today && (s.ends_on ?? s.starts_on) >= today)?.id ?? null;
  const freeRounds = arranges ? rounds.filter(r => !myMatches.some(m => roundOfMatch(m) === r.id)) : [];
  const arrangeRoundId = freeRounds.some(r => r.id === arrangeRound) ? arrangeRound
    : freeRounds.some(r => r.id === currentRoundId) ? currentRoundId! : freeRounds[0]?.id ?? '';
  // People already at a table in the chosen round cannot be picked.
  const busyInRound = new Set(allMatches.filter(m => roundOfMatch(m) === arrangeRoundId).flatMap(m => [m.player_a, m.player_b]));
  const freeOpponents = opponents.filter(o => !busyInRound.has(o.user_id));
  const matchBox = scheme && mine && !mine.waitlisted && rounds.length > 0 ? (
    <div className="bg-gray-900 border border-gray-800 rounded-lg px-4 py-3 flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-heading text-base text-white">Your matches</span>
        <span className="font-body text-xs text-gray-500">Either player reports; it counts once the organiser confirms it.</span>
      </div>
      {scoreError && <Callout flavour="bad" onDismiss={() => setScoreError(null)}>{scoreError}</Callout>}
      {myMatches.length === 0 ? (
        <p className="font-body text-sm text-gray-500">{mine.dropped ? 'You dropped out of this event.' : arranges ? 'No matches yet. Played somebody? Put it on the board below.' : 'You have not been paired yet.'}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rounds.flatMap(r => myMatches.filter(m => (m.segment_id ?? m.item_id) === r.id).map(m => {
            // Which seat is the reader's? Seats are ids, and so is the reader.
            const amA = m.player_a === myId;
            const opp = amA ? m.player_b : m.player_a;
            const myOutcome = amA ? m.outcome_a : m.outcome_b;
            const myGp = amA ? m.game_points_a : m.game_points_b;
            const theirGp = amA ? m.game_points_b : m.game_points_a;
            const confirmed = m.status === 'confirmed';
            const reported = m.status === 'reported';
            // Reported or confirmed, the players' part is over.
            const locked = confirmed || reported;
            const bye = m.player_b == null;
            const vp = scheme.game_points === 'vp';
            const tone = reported ? 'text-amber-400' : confirmed ? 'text-emerald-400' : 'text-gray-500';
            const status = confirmed ? 'Confirmed'
              : reported && m.reported_by === myId ? 'You reported this — awaiting the organiser'
              : reported ? 'Your opponent reported this — if it is wrong, tell the organiser'
              : bye ? 'A bye — nothing to report' : 'Not reported yet';
            // What the two boxes say happened, from the reader's side, once
            // both hold a number — so a player need not know what counts as
            // a major win.
            const typed = (raw: string | undefined, fallback: number | null) =>
              raw === undefined ? fallback : raw.trim() === '' || !Number.isFinite(Number(raw)) ? null : Number(raw);
            const mineNow = typed(matchDrafts[`${m.id}:mine`], myGp);
            const theirsNow = typed(matchDrafts[`${m.id}:theirs`], theirGp);
            const impliedMine = vp && !bye && !locked && mineNow != null && theirsNow != null
              ? impliedOutcome(scheme.outcomes, mineNow, theirsNow) : null;
            return (
              <li key={m.id} className="flex flex-col gap-1.5">
                <div className="flex items-baseline gap-2 font-body text-sm">
                  <span className="text-gray-300">{r.label}</span>
                  {m.table_label && <span className="text-gray-500">· {m.table_label}</span>}
                  <span className="text-gray-200">
                    · {bye ? <span className="italic text-gray-400">Bye</span> : <>vs {opp && handles[opp] != null ? playerLabel({ handle: handles[opp], guest: guestIds.has(opp) }) : '…'}</>}
                  </span>
                </div>
                {!bye && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {scheme.outcomes.map(o => {
                      const on = myOutcome === o.key;
                      return (
                        <button
                          key={o.key}
                          type="button"
                          disabled={locked || scoreBusy}
                          aria-pressed={on}
                          onClick={() => { if (!on) void reportMine(m, o.key); }}
                          className={[
                            'px-2.5 py-1 rounded-md font-body text-xs font-medium border transition-colors disabled:opacity-70',
                            on && confirmed ? 'bg-primary-900 text-primary-200 border-primary-700'
                            : on ? 'bg-amber-950 text-amber-300 border-amber-700'
                            : 'bg-gray-800 text-gray-400 border-gray-700 hover:text-white',
                          ].join(' ')}
                        >
                          {o.label}
                        </button>
                      );
                    })}
                    {impliedMine && impliedMine !== myOutcome && (
                      <Button size="sm" variant="ghost" disabled={scoreBusy} onClick={() => void reportMine(m, impliedMine)}>
                        Report from the scores: {outcomeLabel(scheme, impliedMine)}
                      </Button>
                    )}
                    {vp && (
                      <span className="ml-auto flex items-center gap-1">
                        <div className="w-14">
                          <Input
                            id={`my-match-${m.id}-mine`}
                            aria-label="Your game points"
                            size="sm"
                            type="number"
                            inputMode="decimal"
                            step="any"
                            placeholder="You"
                            disabled={locked || scoreBusy}
                            value={matchDrafts[`${m.id}:mine`] ?? (myGp == null ? '' : String(myGp))}
                            onChange={e => setMatchDrafts(d => ({ ...d, [`${m.id}:mine`]: e.target.value }))}
                          />
                        </div>
                        <span className="font-body text-xs text-gray-500">–</span>
                        <div className="w-14">
                          <Input
                            id={`my-match-${m.id}-theirs`}
                            aria-label="Their game points"
                            size="sm"
                            type="number"
                            inputMode="decimal"
                            step="any"
                            placeholder="Them"
                            disabled={locked || scoreBusy}
                            value={matchDrafts[`${m.id}:theirs`] ?? (theirGp == null ? '' : String(theirGp))}
                            onChange={e => setMatchDrafts(d => ({ ...d, [`${m.id}:theirs`]: e.target.value }))}
                          />
                        </div>
                      </span>
                    )}
                  </div>
                )}
                <span className={`font-body text-xs ${tone}`}>
                  {confirmed && myOutcome ? `${outcomeLabel(scheme, myOutcome)} · ` : ''}{status}
                </span>
              </li>
            );
          }))}
        </ul>
      )}
      {arranges && freeRounds.length > 0 && (
        <div className="flex flex-col gap-1.5 pt-2 border-t border-gray-800">
          <span className="font-body text-sm font-medium text-white">Arrange a match</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="w-32">
              <Select
                size="sm"
                aria-label="Round"
                value={arrangeRoundId}
                disabled={scoreBusy}
                onChange={e => { setArrangeRound(e.target.value); setArrangeOpp(''); }}
                options={freeRounds.map(r => ({ value: r.id, label: r.label }))}
              />
            </div>
            <span className="font-body text-xs text-gray-500">vs</span>
            <div className="flex-1 min-w-[10rem]">
              <Select
                size="sm"
                aria-label="Opponent"
                value={arrangeOpp}
                disabled={scoreBusy || freeOpponents.length === 0}
                onChange={e => setArrangeOpp(e.target.value)}
                options={[
                  { value: '', label: freeOpponents.length === 0 ? 'Nobody is free this round' : 'Opponent…' },
                  ...freeOpponents.map(o => ({ value: o.user_id, label: playerLabel(o) })),
                ]}
              />
            </div>
            <Button size="sm" disabled={scoreBusy || !arrangeRoundId || !arrangeOpp} onClick={() => void arrange()}>Add</Button>
          </div>
          <p className="font-body text-xs text-gray-500">
            Put the match on the board, then report the result above. The organiser confirms it, and only they can remove it.
          </p>
        </div>
      )}
    </div>
  ) : null;

  const calendarRow = events.length > 0 && (
    <AddToCalendar
      events={events}
      variant="row"
      onAdd={() => { void rememberCalendarAdd(canonicalSlug); }}
    />
  );
  /** The same thing as a button, for the foot of the schedule. */
  const calendarButton = events.length > 0 ? (
    <AddToCalendar
      events={events}
      variant="button"
      className="self-start"
      onAdd={() => { void rememberCalendarAdd(canonicalSlug); }}
    />
  ) : undefined;

  /**
   * "Show who's going" — the public list, by username (Chris, 2026-12-14).
   * Same geometry and accent as the rows around it. Only once somebody is,
   * and only on an event that takes sign-ups here: a list of nobody is not
   * a thing to offer.
   */
  const whoRow = takesSignups && goingCount > 0 && (
    <button
      type="button"
      onClick={() => void openWho()}
      className="w-full flex items-center gap-2 bg-gray-900 hover:bg-gray-800 transition-colors px-4 py-3 text-left border-b border-gray-800"
    >
      <span className="shrink-0 text-primary-500"><UsersGroupRounded className="w-4 h-4" /></span>
      <span className="flex-1 min-w-0 font-body font-medium text-base leading-6 text-primary-500">
        Show who's going
      </span>
    </button>
  );

  /**
   * "Save this event" — the event on your My Battlepacks list without saying
   * you are coming. Same geometry and accent as the calendar row beneath it,
   * for the same reason: in this card, the colour is what marks a row you can
   * press. Offered on every published event, past ones included — a league
   * you follow does not stop mattering on its last day.
   */
  const saveRow = (
    <button
      type="button"
      onClick={() => void pressSave()}
      disabled={saveBusy}
      aria-pressed={saved}
      className={`w-full flex items-center gap-2 bg-gray-900 hover:bg-gray-800 transition-colors px-4 py-3 text-left disabled:opacity-60${calendarRow ? ' border-b border-gray-800' : ''}`}
    >
      <span className="shrink-0 text-primary-500">
        {saved ? <BookmarkBold className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
      </span>
      <span className="flex-1 min-w-0 font-body font-medium text-base leading-6 text-primary-500">
        {saveBusy ? 'Saving…' : saved ? 'Saved to My Battlepacks' : 'Save this event'}
      </span>
    </button>
  );

  /** One tab's sections, paired exactly as the editor pairs them. */
  const sectionsFor = (tabId: string) =>
    groupIntoRows(categories.filter(c => c.tab === tabId && c.key !== 'host-location')).map(group => {
      const sections = group.map(c => (
        <div key={c.key} className={group.length > 1 ? 'flex-1 min-w-0' : ''}>
          <DocumentSection categoryKey={c.key} title={c.documentLabel ?? c.label}>
            {categoryBody({
              category: c, pack, rows, segments, schedule, teams: data.teams, pages: data.pages,
              /* The Registration section gets the same button Key Info has,
                 so a reader who came to that section finds the door there. */
              going: data.going, waiting: data.waiting, signup: goingRow || closedRow || undefined,
              scores: data.scores, matches: data.matches, dropped: data.dropped, guests: data.guests,
              scoring: (scheme ? matchBox : scoreBox) || undefined,
              calendar: calendarButton,
            })}
          </DocumentSection>
        </div>
      ));

      // About pairs with the derived Key Info panel rather than another
      // category — Key Info is a read-back and has no registry entry.
      if (group.length === 1 && group[0].key === 'event-basics') {
        return (
          <DocumentRow key="about+key-info">
            <div className="flex-1 min-w-0">{sections}</div>
            <div className="flex-1 min-w-0">
              <DocumentSection categoryKey="key-info" title="Key Info">
                {/* `|| calendarRow` so the card is not dropped when the only
                    thing in it is the button. It cannot happen today — an
                    event needs a start date and a start date is a Key Info row
                    — but "render the container if it has contents" should not
                    depend on that staying true. */}
                <KeyInfoCard rows={info} footer={<>{goingRow}{whoRow}{saveRow}{calendarRow}</>} />
              </DocumentSection>
            </div>
          </DocumentRow>
        );
      }
      // A lone section needs no row wrapper, and putting one round it is what
      // made the schedule half a page wide: DocumentRow is `md:flex-row`, and
      // a single child with no flex-1 shrinks to its own content instead of
      // filling the width. The editor has always done this; the public page
      // never did, which is exactly the drift these two files share code to
      // avoid.
      if (group.length === 1) return <div key={group[0].key}>{sections}</div>;

      return <DocumentRow key={group.map(c => c.key).join('+')}>{sections}</DocumentRow>;
    });

  // Only when the reader came from somewhere: a shared link has no way back.
  const back = backCrumb(params.get('from'), params.get('back'), apps, host);

  // The event's theme (lib/themes.ts): its colour as the primary scale on
  // everything below the breadcrumb bar — and on dialogs, which render outside
  // it — and its texture behind it. The bar is the app's, like the navbar, and
  // keeps the app's colour. `isolate` makes the themed area its own stacking
  // context, so the texture at -z-10 sits above the background, below the text.
  const colorVars = themeColorVars(pack.theme_color);
  const texture = textureLayerStyle(pack.theme);

  return (
    <PortalStyleContext.Provider value={colorVars}>
    <div className="min-h-dvh bg-gray-950 flex flex-col">
      {back && (
        // The same bar as a profile page's (ProfilePage), with the Navbar's
        // own trail: where the reader was, then this event.
        <header className="h-14 shrink-0 px-4 bg-gray-950 border-b border-gray-800 flex items-center min-w-0">
          <Link to="/" className="font-heading text-white text-base tracking-wide shrink-0">BattlePack</Link>
          <Breadcrumbs items={[back, { label: pack.name }]} />
        </header>
      )}
      <div className="relative isolate flex-1 flex flex-col" style={colorVars}>
      {texture && <div aria-hidden="true" className={`${TEXTURE_CLASS} pointer-events-none absolute inset-0 -z-10`} style={texture} />}
      <main className="flex-1 p-2 lg:p-4">
        <div className="mx-auto w-full max-w-4xl bg-gray-800 border border-gray-700 rounded-lg shadow-md overflow-hidden">
          <PackHero
            name={pack.name}
            /* Named, not blank: "this event is not tied to one ruleset" is
               worth a reader knowing. `pack.game_id` tells a chosen-agnostic
               pack apart from a game the lookup did not return. */
            gameName={game?.name ?? (pack.game_id ? undefined : 'Any game system')}
            gameIcon={art.icon}
            gameImage={art.banner}
            gameLogo={art.banner}
            bannerImage={bannerUrl(pack.banner_path)}
            bannerAspect={pack.banner_aspect}
            /* The chosen host, straight from battlepack_by_slug — see
               20260818020000. Null when a venue is running its own event. */
            clubName={host?.name ?? null}
            clubIcon={host?.icon ?? null}
            /* The club's page, when the read sent its slug (20261214100000). */
            clubHref={host?.slug ? `/@${host.slug}` : null}
            eventStyle={eventStyleLabel(pack.event_style)}
            subtitle={pack.format}
          />

          {noticeBox}

          <div className="px-5 pt-5 pb-5">
            {/* Same rule as the editor: one tab is not a choice, so the bar is
                dropped rather than rendered as a control that does nothing. */}
            {tabs.length > 1 ? (
              <Tabs
                variant="segmented"
                mobileDropdown
                defaultTab={tabs[0].id}
                panelClassName="border-0 rounded-none p-0 pt-5"
                tabs={tabs.map(t => ({
                  id: t.id,
                  icon: t.icon,
                  label: tabLabel(t.id, categories),
                  content: <div className="flex flex-col gap-10">{sectionsFor(t.id)}</div>,
                }))}
              />
            ) : (
              <div className="flex flex-col gap-10">{sectionsFor(tabs[0]?.id ?? 'format')}</div>
            )}
          </div>
        </div>
      </main>

      {/* A version and a build date are for us. This page is read by attendees,
          to whom they say nothing except that they are looking at somebody's
          internal tool. A credit line instead — to become a link when BattlePack
          is something a reader can go and use. */}
      <AppFooter appName="BattlePack" note="Event page created using BattlePack" />

      {/* ── Who is going ───────────────────────────────────────────────────
          The public list, by username, with what each is bringing and —
          once the organiser has made the teams public — which side. An
          account's handle opens its profile page; a walk-in is a name. */}
      <Modal open={whoOpen} onClose={() => setWhoOpen(false)} className="max-w-md">
        <div className="flex flex-col gap-4 p-5">
          <div>
            <h2 className="font-heading text-xl text-white">Who's going</h2>
            <p className="font-body text-sm text-gray-400 mt-1">
              {goingCount} {goingCount === 1 ? 'person' : 'people'}
              {pack.player_cap != null ? ` of ${pack.player_cap}` : ''}
              {waitingCount > 0 ? ` · ${waitingCount} waiting` : ''}
            </p>
          </div>

          {whoError ? (
            <Callout flavour="bad">{whoError}</Callout>
          ) : who == null ? (
            <p className="font-body text-sm text-gray-400">Loading…</p>
          ) : who.length === 0 ? (
            <p className="font-body text-sm text-gray-400">Nobody yet.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-gray-700 max-h-[60dvh] overflow-y-auto -mx-5 px-5">
              {who.map(p => {
                const detail = [p.faction, p.team].filter(Boolean).join(' · ');
                return (
                  <li key={`${p.guest ? 'g' : 'u'}:${p.handle}`} className="flex items-center gap-3 py-2.5">
                    <span className="flex-1 min-w-0 truncate font-body font-medium text-base leading-6 text-white">
                      {p.guest
                        ? p.handle
                        : <Link to={`/@${p.handle}`} className="text-primary-400 hover:underline">@{p.handle}</Link>}
                    </span>
                    {detail && (
                      <span className="shrink-0 max-w-[50%] truncate font-body text-sm text-gray-400">{detail}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <Button variant="outline" color="secondary" onClick={() => setWhoOpen(false)}>Close</Button>
        </div>
      </Modal>

      {/* ── Sign-up modal ──────────────────────────────────────────────────
          Only ever opened when there is something to ask. Two questions at
          most — what are you bringing, which side — and both may be left for
          later: the organiser can place anybody, and "I'm coming but haven't
          decided" is a real answer the count should include.

          The same Modal, padding and ButtonPair as every confirm in the
          editor (Chris, 2026-12-14): it was a Sheet with an edge-to-edge
          button and no way to say no. The state is still called sheet*. */}
      <Modal
        open={sheetOpen}
        onClose={() => { if (!goingBusy) setSheetOpen(false); }}
        className="max-w-md"
      >
        <div className="flex flex-col gap-4 p-5">
          <h2 className="font-heading text-xl text-white">
            {mine?.waitlisted ? "You're on the waitlist" : going ? "You're going" : full && !native ? 'Join the waitlist' : 'Sign up'}
          </h2>
          {/* Said up front, not after: nobody should fill a sheet in thinking
              they are getting a place. */}
          {!going && full && !native && (
            <p className="font-body text-sm text-gray-400">
              Every place is taken. You will move up automatically if one opens.
            </p>
          )}
          {/* Said before the button, not after: a drop is not a leave. */}
          {dropPath && (
            <p className="font-body text-sm text-gray-400">
              You have matches on the board. Drop out and your results so far stay; you will not be paired again, and only the organiser can put you back in.
            </p>
          )}

          {/* Where they stand on the money, before anything they could press. */}
          {going && paid && (
            <p className="font-body text-sm text-gray-400">
              {paidHere
                ? `You've paid${order.amount_cents != null && order.currency ? ` ${formatPrice(order.amount_cents, order.currency)}` : ''}. If you can't make it, ask the organiser for a refund and they'll take you off the list.`
                : 'The organiser has marked you as paid.'}
            </p>
          )}
          {owesHere && (
            <p className="font-body text-sm text-gray-400">
              {order?.status === 'refunded' ? 'Your payment has been refunded. You still have a place.' : "You haven't paid yet."} Entry is {priceNow}. {REFUND_RULE}
            </p>
          )}
          {owesLink && (
            <p className="font-body text-sm text-gray-400">
              {price ? `Entry is ${price}, paid` : 'You pay'} on the organiser's own page. If you've already paid, they'll mark you as paid.
            </p>
          )}
          {!going && native && (
            <p className="font-body text-sm text-gray-400">
              Next you pay {priceNow} by card. Your place is held while you do. {REFUND_RULE}
            </p>
          )}
          {!going && payLink && !full && (
            <p className="font-body text-sm text-gray-400">
              You'll then be sent to the organiser's page to pay{price ? ` ${price}` : ''}.
            </p>
          )}

          {/* Searchable, like the game and venue pickers: Age of Sigmar has
              twenty-four armies, and it carries a faction's artwork the day
              one exists. */}
          {asks && factionList.length > 0 && (
            <SearchSelect
              label="What are you bringing?"
              placeholder="Not decided yet"
              searchPlaceholder="Search factions…"
              emptyLabel="No factions match that."
              helperText="You can change this later, until the organiser locks choices."
              value={draft.faction_id ?? ''}
              onChange={id => setDraft(d => ({ ...d, faction_id: id || null }))}
              options={[
                { value: '', label: 'Not decided yet' },
                ...factionOptions(factionList),
              ]}
            />
          )}

          {asks && teamList.length > 0 && (
            <Select
              label="Which side?"
              helperText="A full team cannot be picked, but the organiser can still place you on it."
              value={draft.team_id ?? ''}
              onChange={e => setDraft(d => ({ ...d, team_id: e.target.value || null }))}
              options={[
                { value: '', label: 'Not decided yet' },
                ...teamList.map(t => {
                  const full = t.capacity != null && t.count >= t.capacity && t.id !== mine?.team_id;
                  const places = t.capacity != null ? ` (${t.count}/${t.capacity}${full ? ', full' : ''})` : '';
                  return { value: t.id, label: `${t.name}${places}`, disabled: full };
                }),
              ]}
            />
          )}

          {sheetError && (
            <Callout flavour="bad" onDismiss={() => setSheetError(null)}>{sheetError}</Callout>
          )}

          {/* Nothing to change and no way to leave: one button, to close it. */}
          {going && !asks && !dropPath && paidHere ? (
            <Button variant="outline" color="secondary" onClick={() => setSheetOpen(false)}>Close</Button>
          ) : <ButtonPair>
            {!going && native ? (
              <Button disabled={goingBusy} onClick={() => void payFromSheet()}>
                {goingBusy ? 'Opening payment…' : `Pay ${priceNow}`}
              </Button>
            ) : (
              <Button disabled={goingBusy} onClick={() => { if (asks) void submitSheet(); else setSheetOpen(false); }}>
                {goingBusy ? 'Saving…' : !asks ? 'Keep my place' : going ? 'Save' : full ? 'Join the waitlist' : "I'm going"}
              </Button>
            )}
            <Button variant="outline" color="secondary" disabled={goingBusy} onClick={() => setSheetOpen(false)}>
              Cancel
            </Button>
          </ButtonPair>}

          {owesHere && (
            <Button variant="outline" disabled={goingBusy} onClick={() => void payFromSheet()}>Pay {priceNow}</Button>
          )}
          {owesLink && (
            <Button variant="outline" disabled={goingBusy} onClick={() => window.location.assign(owesLink)}>
              Go to the payment page
            </Button>
          )}

          {/* Leaving is the third thing, apart from the pair: a reader who
              opened this to change their army should not find "I'm not going"
              beside Save. */}
          {/* Somebody who paid here has only the drop: leaving waits on a refund. */}
          {going && (dropPath || !paidHere) && (
            <Button
              variant="ghost"
              color="danger"
              disabled={goingBusy}
              onClick={() => void (dropPath ? dropFromSheet() : leaveFromSheet())}
            >
              {mine?.waitlisted ? 'Leave the waitlist' : dropPath ? 'Drop out of the event' : "I'm not going"}
            </Button>
          )}
        </div>
      </Modal>
      </div>
    </div>
    </PortalStyleContext.Provider>
  );
}

/** Anchors, so the editor and this page agree on section ids. */
export { sectionId };
