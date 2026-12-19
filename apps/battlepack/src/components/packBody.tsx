/**
 * packBody.tsx — how a pack's content becomes a document.
 *
 * The editor's centre column and the public page at battlepack.app/<slug> show
 * the SAME document. This is that document, in one place, so the two cannot
 * drift — a category that renders one way for the organiser and another way for
 * the attendee is the bug this file exists to prevent.
 *
 * What lives here is everything that turns stored content into nodes: the per
 * category body, the derived Key Info rows, and the pairing that lets two
 * sections share a row. What does NOT live here is anything about editing —
 * selection, the nav, the panels. The editor wraps these in its own chrome; the
 * public page does not wrap them in anything.
 */

import type { ReactNode } from 'react';
import {
  Button, MarkdownBody, AltArrowDown, Calendar, CheckCircle, InfoCircle, ListCheck, MapPin, MinusCircle, Pause, Play, Trophy,
  UserRounded,
} from '@battleplans/ui';
import { EmptySection, ScheduleTable } from './PackDocument';
import { recurrencePattern } from '../lib/recurrence';
import { leagueLabels } from '../lib/leagues';
import { packPrice } from '../lib/payments';
import LinkPreview from './LinkPreview';
import { readChecklist } from './forms/ChecklistSectionForm';
import { readFaq } from './forms/FaqSectionForm';
import { readScheduleNotes } from './forms/RoundsBreaksForm';
import { readTitledList } from './forms/TitledListForm';
import {
  bracketLabel, bracketStage, byTable, groupBySegment, labelFor, linkedPageHref, linkedPages, outcomeLabel, schemeTiebreakers, scoringRounds, standings, teamStandings, TIEBREAKERS,
  tiebreakValue, timeSchedule,
} from '../lib/packs';
import type {
  LinkedPage, LocationOption, MatchLike, Pack, PackCategoryRow, ScheduleItem, ScheduleKind, ScheduleSegment, ScoreStatus, Team, Tiebreaker,
} from '../lib/packs';
import type { CategoryDefinition } from '../registry/categories';

// ── Formatting ───────────────────────────────────────────────────────────────

export const formatDate = (iso?: string | null) => {
  if (!iso) return null;
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : null;
};

/** `time` columns arrive as HH:MM:SS; the document shows "10:00 AM". */
export const formatTime = (t?: string | null) => {
  if (!t) return null;
  const [hRaw, m] = t.split(':');
  const h = Number(hRaw);
  if (Number.isNaN(h)) return null;
  const suffix = h < 12 ? 'AM' : 'PM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${m} ${suffix}`;
};

export const formatTimeRange = (from?: string | null, to?: string | null) => {
  const a = formatTime(from);
  const b = formatTime(to);
  return a && b ? `${a} - ${b}` : a ?? b;
};

/**
 * What a schedule row shows when the organiser has not named it.
 *
 * Only rounds get a number: they are the one kind that comes in a numbered
 * sequence, and "Break 2" would number the gaps as though anybody counted them.
 */
export const SCHEDULE_FALLBACK: Record<ScheduleKind, { label: (ordinal: number) => string; icon: ReactNode }> = {
  round: { label: n => `Round ${n}`, icon: <Play className="w-4 h-4" /> },
  break: { label: () => 'Break',     icon: <ListCheck className="w-4 h-4" /> },
  event: { label: () => 'Event',     icon: <Trophy className="w-4 h-4" /> },
};

// ── Key Info ─────────────────────────────────────────────────────────────────

export interface KeyInfoRowData { icon: ReactNode; text: string }

/**
 * The venue / when / format read-back beside the blurb.
 *
 * Key Info is NOT a category. It is a read-back of values the pack already
 * holds, so it has no form, no storage and no entry in the nav. Everything in
 * it is entered in Event Basics; asking for any of it twice would be asking for
 * two answers.
 */
export function keyInfoRows(pack: Pack, venue?: LocationOption | null): KeyInfoRowData[] {
  const starts = formatDate(pack.starts_on);
  const ends   = formatDate(pack.ends_on);
  const time   = pack.starts_at ? formatTime(pack.starts_at) : null;

  /**
   * A REPEATING EVENT IS NOT A LONG ONE, and the envelope alone cannot tell
   * them apart: a Friday night that runs until December stores the same
   * starts_on and ends_on as a five-month festival. So a recurring pack says
   * its rule instead — "Every Friday at 6:00 PM, 11/07/2026 – 18/12/2026" —
   * because a bare "11/07 – 18/12" is the one reading of those two columns
   * that is actively wrong here.
   *
   * The pattern, not the organiser's occurrence count: someone reading this is
   * deciding whether they are free on Friday, and "17 events" answers a
   * question only the person running it asked.
   */
  const repeat = recurrencePattern(pack);

  const when = repeat
    // Both bounds, because a series that has not started yet is a real thing to
    // read: "every Friday" alone cannot say the first one is in September.
    ? [
        [repeat, time ? `at ${time}` : null].filter(Boolean).join(' '),
        starts && ends ? `${starts} – ${ends}` : starts,
      ].filter(Boolean).join(', ')
    : starts
      ? [starts, ends ? `– ${ends}` : null, time ? `at ${time}` : null].filter(Boolean).join(' ')
      : null;

  /**
   * The organiser's own address wins over the venue's — it is there to say
   * something the venue's record cannot, "the back hall, enter via Smith St".
   * For a pack with no venue it is the only address there is, so it gets the
   * row on its own.
   */
  const address = pack.address_override?.trim() || venue?.address || null;
  const where   = venue
    ? [venue.name, address].filter(Boolean).join(', ')
    : address;

  // Only with sign-ups taken here: a link-out event states its own price.
  const price = pack.registration_mode === 'battlepack' ? packPrice(pack) : null;

  return [
    ...(where ? [{ icon: <MapPin className="w-4 h-4" />, text: where }] : []),
    ...(when ? [{ icon: <Calendar className="w-4 h-4" />, text: when }] : []),
    // The format alone. The event's STYLE (Competitive, Learn to Play…) used
    // to share this row; it is a fact about the whole event rather than a
    // detail of it, so since 0.39.0 it sits in the hero's strip beside the
    // game — see PackHero's `eventStyle`.
    ...(pack.format
      ? [{ icon: <InfoCircle className="w-4 h-4" />, text: pack.format }]
      : []),
    ...(price ? [{ icon: <InfoCircle className="w-4 h-4" />, text: `Entry ${price}` }] : []),
  ];
}

// ── Category body ────────────────────────────────────────────────────────────

// ── The sign-up row ──────────────────────────────────────────────────────────

export interface SignupRowProps {
  /** The reader's own standing: not on the list, going, on the waitlist, or dropped out. */
  state: 'none' | 'going' | 'waitlisted' | 'dropped';
  going: number;
  waiting: number;
  /** The pack's player cap. Null: no limit, and no waitlist. */
  cap: number | null;
  /** What they said they are bringing or which side, read back on the row. */
  choice?: string | null;
  /**
   * Pressing it. ABSENT MEANS THE EDITOR'S PREVIEW: the same row drawn as a
   * plain block rather than a button, because a draft's organiser signing up
   * to their own draft is not a thing, and a button that does nothing is
   * worse than a picture of one.
   */
  onPress?: () => void;
  busy?: boolean;
  /** A hairline beneath, when another pressable row follows in the card. */
  divider?: boolean;
  /**
   * Whether a full event takes a waitlist. Off, the row reads "Full" and
   * is not pressable, whatever `onPress` says — there is nothing to join.
   * Defaults to on, which is how every pack behaved before the switch.
   */
  waitlist?: boolean;
  /**
   * What it costs, when signing up here means paying here. The button then
   * names the price, because pressing it leads to a payment page.
   */
  price?: string | null;
  /** They left the payment page half way: their place is still held. */
  paying?: boolean;
  /** Places held at the checkout by other people. Taken, for now. */
  held?: number;
  /** A paid event that cannot take money yet: nobody can press the button. */
  unavailable?: boolean;
}

/** The refund promise beside a pay button, and on the sheet that leads to one. */
export const REFUND_RULE = 'Full refund if you pull out at least 7 days before the event. Ask the organiser.';

/** Is the event full — every place taken, so the next sign-up waits. */
export function isFull(going: number, cap: number | null): boolean {
  return cap != null && going >= cap;
}

/**
 * "I'm going", as the last row of Key Info and the end of the Registration
 * section — ONE drawing for the public page and the editor's preview, so
 * the organiser is shown exactly what a reader gets.
 *
 * A real <Button> in a Key Info row (Chris, 2026-12-14): the one thing on the
 * page a reader is asked to DO, so it is drawn like every other action in
 * BattlePack rather than as a green fact row beside Save and Add to Calendar.
 * Filled while it is a call to action — "I'm going", "Join the waitlist" —
 * and outlined once it is a state: going in success, waiting in warning,
 * dropped or Full in grey. The count sits beside it in the row's own text.
 * The row keeps Key Info's px-4 py-3 so it lands flush in the card.
 */
export function signupRow(p: SignupRowProps): ReactNode {
  const full   = isFull(p.going + (p.held ?? 0), p.cap) && !p.paying;
  /** Full with nowhere to wait, or not taking money yet: a reader cannot press. */
  const closed = p.state === 'none' && (p.unavailable || (full && p.waitlist === false));
  const label = p.state === 'going' ? "You're going"
    : p.state === 'waitlisted' ? "You're on the waitlist"
    : p.state === 'dropped' ? 'You dropped out'
    : closed ? (p.unavailable ? 'Sign-ups open soon' : 'Full')
    : full ? 'Join the waitlist'
    : p.price ? (p.paying ? `Finish paying ${p.price}` : `Pay ${p.price} to join`)
    : "I'm going";
  const icon = p.state === 'going' ? <CheckCircle className="w-4 h-4" />
    : p.state === 'waitlisted' ? <Pause className="w-4 h-4" />
    : p.state === 'dropped' ? <MinusCircle className="w-4 h-4" />
    : closed ? <MinusCircle className="w-4 h-4" />
    : <UserRounded className="w-4 h-4" />;
  const press = closed ? undefined : p.onPress;
  // "12/20 going" when there is a cap, so a reader can see how close it is;
  // "12 people" when there is not. The waitlist is named only once it exists.
  const count = p.cap != null
    ? `${p.going}/${p.cap} going`
    : p.going > 0 ? `${p.going} ${p.going === 1 ? 'person' : 'people'}` : '';
  const tail = [
    p.choice, count,
    p.held ? `${p.held} paying now` : '',
    p.waiting > 0 ? `${p.waiting} waiting` : '',
  ].filter(Boolean).join(' · ');
  /** Still something to do, rather than something already said. */
  const cta = p.state === 'none' && !closed;
  const color = cta ? 'primary'
    : p.state === 'waitlisted' ? 'warning'
    : p.state === 'dropped' || closed ? 'secondary'
    : 'success';
  // No "Preview" tag on the editor's copy any more (0.39.0): the organiser
  // asked to see the row exactly as a reader does, and the row IS that —
  // the only difference is that theirs does not press, which is also how a
  // closed "Full" row behaves.
  const refundNote = cta && p.price ? REFUND_RULE : null;
  return (
    <div className={`w-full bg-gray-900 px-4 py-3${p.divider ? ' border-b border-gray-800' : ''}`}>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button
        size="sm"
        variant={cta ? 'filled' : 'outline'}
        color={color}
        leftIcon={icon}
        disabled={press ? p.busy : false}
        onClick={press}
        className={press ? 'shrink-0' : 'shrink-0 pointer-events-none'}
      >
        {label}
      </Button>
      {tail && (
        <span className="min-w-0 truncate font-body text-sm text-gray-400">{tail}</span>
      )}
    </div>
    {refundNote && <p className="mt-2 font-body text-xs text-gray-400">{refundNote}</p>}
    </div>
  );
}

/**
 * The row as somebody not on the list sees it, from the pack alone. What the
 * editor draws, in both places it draws it.
 */
export function signupPreviewRow(pack: Pack, going: number, waiting: number, unavailable = false): ReactNode {
  const native = pack.payment_mode === 'native';
  return signupRow({
    state: 'none', going, waiting, cap: pack.player_cap,
    // A paid event has no waitlist: full is full.
    waitlist: !native && pack.waitlist_open,
    price: native ? packPrice(pack) : null,
    unavailable,
  });
}

export interface CategoryBodyArgs {
  category: CategoryDefinition;
  pack: Pack;
  rows: Record<string, PackCategoryRow>;
  /** The days or periods. Always at least one — see ScheduleSegment. */
  segments: ScheduleSegment[];
  schedule: ScheduleItem[];
  /**
   * The event's sides with headcounts, when it has any. `members` is on each
   * team for an editor and for a reader once the organiser has made the teams
   * public — the same code renders both, and shows names only when given them.
   */
  teams?: Team[];
  /**
   * The club's and store's pages this event may show under Resources. The
   * editor passes everything it could pick from; the public read sends only
   * the chosen ones. Either way the section draws the chosen ones.
   */
  pages?: LinkedPage[];
  /**
   * How many have said they are going, when the caller knows. The public read
   * carries it; the editor counts its roster.
   */
  going?: number;
  /** How many are on the waitlist. */
  waiting?: number;
  /**
   * The "I'm going" control, when there is one to show. The public page
   * passes the live one; the editor passes nothing and gets the PREVIEW —
   * the same row, not pressable — so the organiser sees what a reader will.
   */
  signup?: ReactNode;
  /**
   * The scores the standings are made of. The editor passes every row on the
   * pack (reported ones show in amber); the public read sends only confirmed
   * rows, and only once the organiser has switched the standings on.
   */
  scores?: { handle: string; team_id: string | null; round_id: string; points: number; status: ScoreStatus }[];
  /**
   * The matches, when the event scores matches: pairings per round above the
   * table, and the record / strength-of-schedule columns in it. The editor
   * passes every match by handle; the public read sends them behind the same
   * switch as the scores, results filled in only once confirmed.
   */
  matches?: MatchLike[];
  /**
   * Who dropped out, by handle. Their rows sit last and greyed in the
   * standings — for the editor always, for a reader when the organiser has
   * `dropped_public` on — and still count for everyone else's tiebreakers.
   */
  dropped?: string[];
  /**
   * Which labels are WALK-INS' names rather than handles — drawn without the
   * `@`. The editor lists its roster's guests; the public read sends them
   * beside the scores. See `labelFor`.
   */
  guests?: string[];
  /**
   * The reader's own score boxes — or match boxes — on the public page.
   * Absent in the editor, where the Scoring form is where numbers are typed.
   */
  scoring?: ReactNode;
  /**
   * "Add to Calendar", drawn again under the schedule — the place a reader
   * is looking when they decide to keep the day (Chris, 2026-12-14). The
   * public page passes its button; the editor passes nothing.
   */
  calendar?: ReactNode;
  /**
   * What the EDITOR can do to the document that a reader cannot.
   *
   * Absent on the public page, and that absence is the whole contract: this
   * file renders the same document for both, so anything an organiser can
   * click has to be an optional extra rather than a branch on who is looking.
   */
  editing?: {
    /** Open the Schedule panel on THIS day or round, not just on Schedule. */
    onSelectSegment: (segmentId: string) => void;
    /** Drag a league round to a new position. Indices into the ordered list. */
    onMoveSegment: (from: number, to: number) => void;
  };
}

/**
 * When a league round runs, as one line.
 *
 * Sits where a day shows its clock times, because it answers the same question
 * — when is this part of the event — with the only precision a league has.
 */
export function periodRange(segment: ScheduleSegment): string {
  const from = formatDate(segment.starts_on);
  const to   = segment.ends_on && segment.ends_on !== segment.starts_on
    ? formatDate(segment.ends_on)
    : null;
  if (!from) return 'Dates to be confirmed';
  return to ? `${from} - ${to}` : from;
}

/**
 * What a day calls itself.
 *
 * The organiser's own label wins. Failing that, "Day 1" for a tournament and
 * the date range for a league period — a league's weeks are identified by when
 * they are, and numbering them again would say the same thing twice.
 */
export function segmentLabel(segment: ScheduleSegment, index: number): string {
  if (segment.label?.trim()) return segment.label.trim();

  if (segment.ends_on && segment.ends_on !== segment.starts_on) {
    const from = formatDate(segment.starts_on);
    const to   = formatDate(segment.ends_on);
    if (from && to) return `${from} – ${to}`;
  }

  const day = formatDate(segment.starts_on);
  return day ? `Day ${index + 1} — ${day}` : `Day ${index + 1}`;
}

/** What one category contributes to the document. */
export function categoryBody(args: CategoryBodyArgs): ReactNode {
  const { category: c, pack, rows, segments, schedule, editing } = args;
  /** Walk-ins' names, so every player label below can leave off their `@`. */
  const guestSet = new Set(args.guests ?? []);
  if (c.key === 'rounds-breaks') {
    const notes = readScheduleNotes(rows[c.key]?.content);

    // One table per day. A pack with a single segment gets exactly what it got
    // before — no heading, one table — because a heading over the only day is
    // a label for a distinction that does not exist.
    // ── A league is a list of periods, not a timetable ─────────────────────
    //
    // A round IS the stretch of time — week three is the break week — so there
    // is nothing inside one to lay out. Rendered as rows through the same
    // ScheduleTable the days use, with the date range where a day would show
    // clock times, so the two read as the same kind of thing.
    if (pack.schedule_shape === 'periods') {
      const periods = [...segments].sort((a, b) => a.ordinal - b.ordinal);
      // ROUNDS ARE NUMBERED AMONG THEMSELVES. A painting week between rounds
      // two and three does not make the next one Round 4 — it is still the
      // third round of play, and everyone standing in the shop will call it
      // that whatever the pack says.
      const names = leagueLabels(periods);
      const table = periods.length === 0
        ? <EmptySection hint="No rounds yet." />
        : <ScheduleTable
            // A league's rows ARE its segments, so this is the one table where
            // a row can be dragged: moving a row moves a round, and the dates
            // follow from the new order.
            reorder={editing ? { onMove: editing.onMoveSegment } : undefined}
            rows={periods.map(s => ({
              ordinal: s.ordinal,
              // An Event is not play, and the row says so: it takes the same
              // recessive styling a break does on a tournament day.
              kind: (s.kind === 'event' ? 'event' : 'round') as ScheduleKind,
              label: names.get(s.id) ?? 'Round',
              time: periodRange(s),
              icon: s.kind === 'event'
                ? <Trophy className="w-4 h-4" />
                : <ListCheck className="w-4 h-4" />,
              onSelect: editing ? () => editing.onSelectSegment(s.id) : undefined,
            }))}
          />;

      // Same closing as the days below: notes first, the calendar last.
      return notes || args.calendar
        ? (
          <div className="flex flex-col gap-3">
            {notes && <MarkdownBody className="text-base leading-6 text-gray-300">{notes}</MarkdownBody>}
            {table}
            {args.calendar}
          </div>
        )
        : table;
    }

    // The database guarantees at least one segment, so `days` is only ever
    // empty if a caller passed none. Falling back to one unnamed day timed from
    // the pack keeps a timetable on screen; the alternative is a silently blank
    // section, which looks like the organiser wrote nothing.
    const days = segments.length > 0
      ? groupBySegment(segments, schedule)
      : [{ segment: { id: 'pack', starts_at: pack.starts_at } as ScheduleSegment, items: schedule }];
    const named = days.length > 1;

    const table = days.every(d => d.items.length === 0)
      ? <EmptySection hint="No rounds or breaks yet." />
      : (
        <div className="flex flex-col gap-5">
          {days.map((day, dayIndex) => {
            // Times are worked out here rather than read from the row — an item
            // stores how long it lasts and nothing else, so a reorder cannot
            // leave the clock disagreeing with the order. Each day is timed
            // from ITS OWN start, not the pack's: day two rarely starts when
            // day one did.
            const timed = timeSchedule(day.items, day.segment.starts_at);
            return (
              <div key={day.segment.id} className="flex flex-col gap-2">
                {named && (
                  <h3 className="font-heading text-lg leading-6 text-gray-300">
                    {segmentLabel(day.segment, dayIndex)}
                  </h3>
                )}
                {day.items.length === 0
                  ? <EmptySection hint="Nothing scheduled for this day yet." />
                  : <ScheduleTable rows={day.items.map((s, i, all) => ({
                      ordinal: s.ordinal,
                      kind: s.kind,
                      // An unnamed round is the nth ROUND of its day, as
                      // scoringRounds counts it — the ordinal also counts the
                      // breaks between, and starts at nought.
                      label: s.label?.trim() || SCHEDULE_FALLBACK[s.kind]?.label(all.slice(0, i + 1).filter(x => x.kind === 'round').length) || 'Break',
                      time: timed[i] ? formatTimeRange(timed[i].startsAt, timed[i].endsAt) : `${s.duration_minutes} min`,
                      icon: SCHEDULE_FALLBACK[s.kind]?.icon ?? <ListCheck className="w-4 h-4" />,
                      // A row belongs to a day; clicking it opens THAT day,
                      // which is where the round it names is edited.
                      onSelect: editing && day.segment.id !== 'pack'
                        ? () => editing.onSelectSegment(day.segment.id)
                        : undefined,
                    }))} />}
              </div>
            );
          })}
        </div>
      );

    // Notes sit between the heading and the table — anything that applies to
    // the whole day is read before the day itself, not discovered under it.
    // The calendar button, when the page has one, closes the section.
    return notes || args.calendar
      ? (
        <div className="flex flex-col gap-3">
          {notes && <MarkdownBody className="text-base leading-6 text-gray-300">{notes}</MarkdownBody>}
          {table}
          {args.calendar}
        </div>
      )
      : table;
  }

  if (c.key === 'teams') {
    // A card per side: its name, how many are on it against its places, and
    // the names when the audience is allowed them. The same markup for the
    // organiser and a reader; only the data decides whether names appear.
    const teams = args.teams ?? [];
    if (pack.team_mode === 'none' || teams.length === 0) {
      return <EmptySection hint="No teams yet." />;
    }
    const how = pack.team_mode === 'player'
      ? 'Pick a side when you sign up.'
      : 'The organiser sorts players into teams.';
    return (
      <div className="flex flex-col gap-3">
        <p className="font-body text-sm text-gray-400">
          {how}{pack.signup_locked ? ' Teams are now locked.' : ''}
        </p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {teams.map(t => {
            const full = t.capacity != null && t.count >= t.capacity;
            return (
              <li key={t.id} className="bg-gray-900 border border-gray-800 rounded-lg px-4 py-3 flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-heading text-base text-white truncate">{t.name}</span>
                  <span className="font-body text-sm text-gray-400 shrink-0 tabular-nums">
                    {t.count}{t.capacity != null ? ` / ${t.capacity}` : ''}
                    {full ? <span className="text-amber-400"> · Full</span> : null}
                  </span>
                </div>
                {t.members && t.members.length > 0 && (
                  <ul className="flex flex-wrap gap-x-3 gap-y-0.5">
                    {t.members.map(m => (
                      <li key={m.handle} className="font-body text-sm text-gray-300">
                        {labelFor(m.handle, guestSet)}
                        {m.faction && <span className="text-gray-500"> · {m.faction}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  if (c.key === 'pairings') {
    // Who plays whom, round by round, latest round first: during the event
    // people come here for their table, and the current round is the one
    // they want. A pending match shows no result; a confirmed one shows
    // both sides' outcomes and, when recorded, the game points.
    //
    // Its own section since 0.39.0 — it used to sit above the standings
    // table. Behind the SAME switch as the standings: one switch, one answer
    // to "is this event's progress public". Only ever rendered when the pack
    // scores matches (see `visibleWhen` on the registry entry).
    const rounds  = scoringRounds(pack, args.segments, args.schedule);
    const scheme  = pack.scoring_scheme;
    const editor  = !!args.editing;
    if (!scheme) return <EmptySection hint="This event scores points, not matches." />;
    if (rounds.length === 0) return <EmptySection hint="Add rounds to the schedule to pair them." />;
    if (!editor && !pack.scores_public) {
      return <p className="font-body text-sm text-gray-500">The organiser has not published the pairings.</p>;
    }
    const matches = args.matches ?? [];
    const vp      = scheme.game_points === 'vp';
    const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/.?0+$/, ''));
    const byRound = rounds.map(r => ({ round: r, list: matches.filter(m => m.round_id === r.id).sort(byTable) })).filter(x => x.list.length > 0).reverse();
    /** " · Quarter-finals" on a knockout round, nothing on a Swiss one. */
    const stageTag = (id: string) => { const st = bracketStage(pack, rounds, id); return st ? ` · ${bracketLabel(st.size)}` : ''; };
    const list = byRound.length > 0 && (<div className="flex flex-col gap-3">
        {byRound.map(({ round, list }) => (
          <div key={round.id} className="flex flex-col gap-1.5">
            <p className="font-body text-xs uppercase tracking-[1.2px] text-gray-500">{round.label} · Pairings{stageTag(round.id)}</p>
            <ul className="flex flex-col gap-1">
              {list.map((m, i) => {
                const done = m.status === 'confirmed' && m.outcome_a;
                return (
                  <li key={`${round.id}-${i}`} className="bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 flex items-center gap-3 font-body text-sm">
                    <span className="w-16 shrink-0 text-xs text-gray-500 truncate">{m.table_label ?? ''}</span>
                    <span className="flex-1 min-w-0 flex items-center gap-2 text-gray-200">
                      <span className="truncate">{labelFor(m.a, guestSet)}</span>
                      {done && (
                        <span className="text-xs text-gray-400 shrink-0">
                          {outcomeLabel(scheme, m.outcome_a)}{vp && m.game_points_a != null ? ` · ${fmt(m.game_points_a)}` : ''}
                        </span>
                      )}
                    </span>
                    <span className="text-xs text-gray-500 shrink-0">vs</span>
                    <span className="flex-1 min-w-0 flex items-center gap-2 text-gray-200">
                      {m.b ? (
                        <>
                          <span className="truncate">{labelFor(m.b, guestSet)}</span>
                          {done && (
                            <span className="text-xs text-gray-400 shrink-0">
                              {outcomeLabel(scheme, m.outcome_b)}{vp && m.game_points_b != null ? ` · ${fmt(m.game_points_b)}` : ''}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-gray-500 italic">Bye</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    );
    return (
      <div className="flex flex-col gap-3">
        {editor && !pack.scores_public && (
          <p className="font-body text-xs text-gray-500">
            Only you can see these until you switch the standings on, in Scoring. Each player can always see their own matches.
          </p>
        )}
        {list || <EmptySection hint="No matches yet. Pair a round in Pairings." />}
      </div>
    );
  }

  if (c.key === 'scoring') {
    // The standings table: every round across, every player down, confirmed
    // points summed. One drawing for the organiser and a reader; the data
    // decides what is in it. In the editor a player's unconfirmed report
    // shows in amber with a mark, so the organiser can see what to confirm —
    // a reader's rows never carry one.
    const rounds  = scoringRounds(pack, args.segments, args.schedule);
    const scheme  = pack.scoring_scheme;
    const matches = scheme ? (args.matches ?? []) : undefined;
    const rows    = standings(args.scores ?? [], matches, scheme);
    const teams   = pack.team_mode !== 'none' ? (args.teams ?? []) : [];
    const editor  = !!args.editing;
    const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/.?0+$/, ''));
    /** The tiebreaker columns, in the order they break ties. Strength of schedule is a mean and keeps its decimals. */
    const tiebreaks = scheme ? schemeTiebreakers(scheme).map(k => TIEBREAKERS.find(x => x.key === k)!) : [];
    const tbFmt = (k: Tiebreaker, v: number) => (k === 'sos' ? v.toFixed(2) : fmt(v));
    const teamName = (id: string | null) => (id ? teams.find(t => t.id === id)?.name ?? null : null);
    /** "2–0–1" in the scheme's own order, for a Record column. */
    const record = (rec: Record<string, number> | undefined) =>
      scheme ? scheme.outcomes.map(o => rec?.[o.key] ?? 0).join('–') : '';
    const recordTitle = scheme ? scheme.outcomes.map(o => o.label).join(' – ') : '';
    // Dropped players keep their rows (standings() never saw the flag, so
    // their opponents' tiebreakers still count them) but rank nobody: the
    // active rows keep their numbers, the dropped follow greyed.
    const droppedSet = new Set(args.dropped ?? []);
    const active  = rows.filter(r => !droppedSet.has(r.handle));
    const dropped = editor || pack.dropped_public ? rows.filter(r => droppedSet.has(r.handle)) : [];
    const shown   = [...active, ...dropped];

    if (rounds.length === 0) {
      return <EmptySection hint="Add rounds to the schedule to score them." />;
    }

    const table = shown.length > 0 && (
      <div className="overflow-x-auto">
        <table className="w-full font-body text-sm tabular-nums">
          <thead>
            <tr className="text-xs uppercase tracking-[1.2px] text-gray-500">
              <th scope="col" className="text-left py-1.5 pr-3 font-medium">#</th>
              <th scope="col" className="text-left py-1.5 pr-3 font-medium">Player</th>
              {scheme && (
                <th scope="col" className="text-right py-1.5 px-2 font-medium whitespace-nowrap" title={recordTitle}>Record</th>
              )}
              {rounds.map(r => (
                <th key={r.id} scope="col" className="text-right py-1.5 px-2 font-medium whitespace-nowrap">{r.label}</th>
              ))}
              <th scope="col" className="text-right py-1.5 pl-2 font-medium">Total</th>
              {tiebreaks.map(tb => (
                <th key={tb.key} scope="col" className="text-right py-1.5 pl-2 font-medium" title={`${tb.label}: ${tb.hint}`}>{tb.short}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row, i) => {
              const team = teamName(row.team_id);
              const out  = droppedSet.has(row.handle);
              return (
                <tr key={row.handle} className={`border-t border-gray-800${out ? ' text-gray-500' : ''}`}>
                  <td className="py-1.5 pr-3 text-gray-500">{out ? '–' : i + 1}</td>
                  <td className={`py-1.5 pr-3 whitespace-nowrap ${out ? 'text-gray-500' : 'text-gray-200'}`}>
                    {labelFor(row.handle, guestSet)}
                    {team && <span className="text-gray-500"> · {team}</span>}
                    {out && <span className="text-xs uppercase tracking-[1.2px] text-gray-600"> · Dropped</span>}
                  </td>
                  {scheme && (
                    <td className="text-right py-1.5 px-2 text-gray-300 whitespace-nowrap" title={recordTitle}>{record(row.record)}</td>
                  )}
                  {rounds.map(r => {
                    const p   = row.points[r.id];
                    const rep = row.reported[r.id];
                    return (
                      <td key={r.id} className="text-right py-1.5 px-2 text-gray-300">
                        {p != null
                          ? fmt(p)
                          : rep != null
                            ? <span className="text-amber-400" title="Reported by the player, not yet confirmed">{fmt(rep)}?</span>
                            : <span className="text-gray-700">–</span>}
                      </td>
                    );
                  })}
                  <td className={`text-right py-1.5 pl-2 font-medium ${out ? 'text-gray-500' : 'text-white'}`}>{fmt(row.total)}</td>
                  {tiebreaks.map(tb => (
                    <td key={tb.key} className="text-right py-1.5 pl-2 text-gray-400">{tbFmt(tb.key, tiebreakValue(row, tb.key))}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );

    const teamTable = teams.length > 0 && shown.length > 0 && (
      <div className="flex flex-col gap-1.5">
        <p className="font-body text-xs uppercase tracking-[1.2px] text-gray-500">Team standings</p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {teamStandings(rows, teams).map(ts => (
            <li key={ts.team_id} className="bg-gray-900 border border-gray-800 rounded-lg px-4 py-2.5 flex items-baseline justify-between gap-3">
              <span className="font-heading text-base text-white truncate">{teamName(ts.team_id)}</span>
              <span className="font-body text-sm text-gray-300 tabular-nums">{fmt(ts.total)}</span>
            </li>
          ))}
        </ul>
      </div>
    );

    return (
      <div className="flex flex-col gap-3">
        {args.scoring}
        {!editor && !pack.scores_public && (
          <p className="font-body text-sm text-gray-500">The organiser has not published the standings.</p>
        )}
        {editor && !pack.scores_public && (
          <p className="font-body text-xs text-gray-500">
            Only you can see this table until you switch the standings on, in Scoring. Each player can always see their own scores.
          </p>
        )}
        {(editor || pack.scores_public) && (table || <EmptySection hint={scheme ? 'No results yet.' : 'No scores yet.'} />)}
        {(editor || pack.scores_public) && teamTable}
      </div>
    );
  }

  // Host & Location is read back by Key Info, which About already pairs with.
  // Both renderers skip this key; this is only here so a caller that does not
  // gets nothing rather than the generic section fallback below.
  if (c.key === 'host-location') return null;

  if (c.key === 'registration') {
    const content = rows[c.key]?.content as { body?: string; url?: string } | null | undefined;
    const blurb = content?.body
      ? <MarkdownBody className="text-base leading-6 text-gray-300">{content.body}</MarkdownBody>
      : null;

    // Sign-ups taken here: the blurb, then the button (or, in the editor,
    // what the button will do). The link is deliberately NOT rendered in this
    // mode — a link under "sign up on this page" points away from the button.
    if (pack.registration_mode === 'battlepack') {
      return (
        <div className="flex flex-col gap-3">
          {blurb}
          {/* The editor gets the same row a reader not yet on the list gets,
              with nothing around it saying so — that is the point. */}
          {args.signup ?? (args.editing ? (
            <div className="rounded-xl overflow-hidden">
              {signupPreviewRow(pack, args.going ?? 0, args.waiting ?? 0)}
            </div>
          ) : null)}
        </div>
      );
    }

    // Link out, or no mode yet: the blurb and the link, as the section always was.
    return blurb || content?.url
      ? (
        <>
          {blurb}
          {content?.url && <LinkPreview url={content.url} />}
        </>
      )
      : <EmptySection hint="Say how people register, in Registration." />;
  }

  if (c.key === 'event-basics') {
    // The venue moved into Key Info, where the design shows it. This is just
    // the blurb now, which is why the document calls it About.
    return pack.description
      ? <MarkdownBody className="text-base leading-6 text-gray-300">{pack.description}</MarkdownBody>
      : <EmptySection hint="No description yet." />;
  }

  if (c.key === 'what-to-bring') {
    // A bulleted list where an item with a link is clickable end to end — the
    // URL is a field, not something pasted mid-sentence, so the whole phrase
    // can carry it.
    const list = readChecklist(rows[c.key]?.content);
    return list.length
      ? (
        <ul className="list-disc ps-5 space-y-1">
          {list.map((item, i) => (
            <li key={i}>
              {item.url
                ? (
                  <a href={item.url} target="_blank" rel="noreferrer noopener"
                     className="text-primary-400 hover:underline">
                    {item.text}
                  </a>
                )
                : item.text}
            </li>
          ))}
        </ul>
      )
      : <EmptySection hint={`Nothing in ${c.label} yet.`} />;
  }

  if (c.key === 'prizes' || c.key === 'resources') {
    // A titled entry per row. The title carries the weight and the description
    // sits under it, so the section can be scanned by title alone.
    const entries = readTitledList(rows[c.key]?.content);
    // The club's or store's own pages come first: they are the standing rules
    // the rest of the list is read against. The title is the PAGE's, read
    // live, so a renamed page is renamed here too.
    const pages = c.key === 'resources' ? linkedPages(rows[c.key]?.content, args.pages) : [];
    return entries.length || pages.length
      ? (
        <div className="w-full flex flex-col gap-3">
          {pages.map(page => (
            <div key={page.id} className="flex flex-col gap-0.5">
              <p className="font-body font-bold text-base leading-6 text-white">
                <a href={linkedPageHref(page)} className="text-primary-400 hover:underline">
                  {page.title}
                </a>
              </p>
              <p className="font-body text-sm leading-5 text-gray-400">From {page.location_name}</p>
            </div>
          ))}
          {entries.map((entry, i) => (
            <div key={i} className="flex flex-col gap-0.5">
              {/* Skipped when empty rather than rendered blank — prizes written
                  before this was a list read back as one untitled entry. */}
              {entry.title && (
                <p className="font-body font-bold text-base leading-6 text-white">
                  {entry.url
                    ? (
                      <a href={entry.url} target="_blank" rel="noreferrer noopener"
                         className="text-primary-400 hover:underline">
                        {entry.title}
                      </a>
                    )
                    : entry.title}
                </p>
              )}
              {entry.description && (
                <MarkdownBody className="text-base leading-6 text-gray-300">
                  {entry.description}
                </MarkdownBody>
              )}
            </div>
          ))}
        </div>
      )
      : <EmptySection hint={`Nothing in ${c.label} yet.`} />;
  }

  if (c.key === 'faq') {
    const faqs = readFaq(rows[c.key]?.content);
    // An accordion: an FAQ is scanned for the one question you have, so the
    // questions want to be a short list you read down.
    //
    // Native <details>: keyboard operable and announced as a disclosure without
    // ARIA of our own, nothing to hold about which one is open, and
    // find-in-page still reaches a closed answer.
    return faqs.length
      ? (
        <div className="w-full flex flex-col rounded-xl overflow-hidden border border-gray-700">
          {faqs.map((item, i) => (
            <details key={i}
                     className="group border-b border-gray-700 last:border-b-0 bg-gray-800 open:bg-gray-900">
              <summary className="flex items-start gap-2 px-4 py-3 cursor-pointer list-none
                                  marker:content-none hover:bg-gray-700/40 transition-colors">
                <AltArrowDown className="w-4 h-4 mt-1 shrink-0 text-primary-500 transition-transform group-open:rotate-180" />
                <MarkdownBody className="flex-1 min-w-0 text-base leading-6 font-medium text-white">
                  {item.question}
                </MarkdownBody>
              </summary>
              <div className="px-4 pb-3 ps-10">
                <MarkdownBody className="text-base leading-6 text-gray-300">{item.answer}</MarkdownBody>
              </div>
            </details>
          ))}
        </div>
      )
      : <EmptySection hint={`Nothing in ${c.label} yet.`} />;
  }

  // The remaining `section` categories hold markdown plus an optional URL.
  const content = rows[c.key]?.content as { body?: string; url?: string } | null | undefined;
  return content?.body || content?.url
    ? (
      <>
        {content.body && (
          <MarkdownBody className="text-base leading-6 text-gray-300">{content.body}</MarkdownBody>
        )}
        {content.url && <LinkPreview url={content.url} />}
      </>
    )
    : <EmptySection hint={`Nothing in ${c.label} yet.`} />;
}

// ── Row grouping ─────────────────────────────────────────────────────────────

/**
 * Group a tab's categories into rows, pairing the ones that asked to share.
 *
 * Done on the VISIBLE categories, so removing one half of a pair leaves the
 * other full width rather than half a row with a hole beside it.
 */
export function groupIntoRows(inTab: CategoryDefinition[]): CategoryDefinition[][] {
  const groups: CategoryDefinition[][] = [];
  for (const c of inTab) {
    const previous = groups[groups.length - 1];
    if (c.row && previous?.[0].row === c.row) previous.push(c);
    else groups.push([c]);
  }
  return groups;
}
