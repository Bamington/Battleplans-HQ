/**
 * packs.ts — reads and writes for BattlePack's four tables.
 *
 * Types are hand-written rather than generated: this repo has no `gen types`
 * script, and BattleCards' database.types.ts covers its own tables only.
 *
 * Everything here relies on row level security to scope results — the policies
 * already restrict a pack to its owner, platform admins and the venue's admins,
 * so these queries deliberately do NOT re-filter by user. Doing both would let
 * the two disagree, and the database is the half that cannot be bypassed.
 */

import { supabase } from '@battleplans/ui';
import { addDays, daysBetween, layOutLeague, leagueLabels, withLeagueDates } from './leagues';
import { naturalOrder } from './pairings';
import type { Pairing } from './pairings';
import type { PendingBanner, EventStyle } from '@battleplans/ui';
import type { ThemeColorKey } from '@battleplans/ui';
import { startingThemeFor } from '@battleplans/ui';

// ── Types ────────────────────────────────────────────────────────────────────

export type PackStatus = 'draft' | 'published' | 'unpublished';

/**
 * The shape of the event, chosen once at creation.
 *
 * SUPERSEDED by `schedule_shape` + `recurrence`, which say the two things this
 * one enum conflated. Still on the row and still written by the create flow
 * until that is rewritten; see 20260821030000.
 */
export type PackTimeline = 'one-day' | 'multi-day' | 'league';

/**
 * How a pack's schedule is laid out.
 *
 * `days` covers one-day and multi-day alike — the difference is how many
 * segments there are, not what kind of event it is. `periods` is a league's
 * labelled date ranges, which have no clock times.
 */
export type ScheduleShape = 'days' | 'periods';

/** How often the whole event happens. Same vocabulary as `blocked_dates`. */
export type PackRecurrence = 'none' | 'weekly' | 'monthly';

/**
 * How people get into the event.
 *
 *   none        nothing to do — a walk-up, a club night, an archive
 *   link        the Registration section says how, usually with a link out
 *   battlepack  sign-ups are taken on the event page: the button, the roster,
 *               factions and teams
 *
 * Only `battlepack` shows the "I'm going" button; `battlepack_join` refuses
 * the other two. See 20261205000000.
 */
export type RegistrationMode = 'none' | 'link' | 'battlepack';

/**
 * Play, or one of the gaps between.
 *
 * Only a league has both. See `ScheduleSegment.kind`, and [leagues.ts](leagues.ts)
 * for what the difference does to the dates.
 */
export type SegmentKind = 'round' | 'event';

/**
 * What a schedule row is.
 *
 * Rounds are play and breaks are the gaps between. An `event` is neither: it is
 * something worth flagging on the timetable in its own right — prizegiving, a
 * demo, a painting competition. Those were being typed in as breaks, which is
 * true only in the narrow sense that no game is happening, and reads as dead
 * time in a row styled to recede.
 */
export type ScheduleKind = 'round' | 'break' | 'event';

export interface Pack {
  id: string;
  name: string;
  /**
   * The game this event runs, or null when it is deliberately game-agnostic.
   *
   * NULL IS A CHOICE, not a missing value — a narrative campaign that welcomes
   * any ruleset, a club night that plays whatever people bring. The create flow
   * offers it explicitly rather than letting the field be skipped, so a pack
   * with no game says so on purpose.
   */
  game_id: string | null;
  location_id: string | null;
  /** The club running it, when a club is. Distinct from location_id. */
  host_location_id: string | null;
  starts_on: string | null;
  ends_on: string | null;
  /** What time the day begins. Anchors every schedule item's clock time. */
  starts_at: string | null;
  /** Free text for Key Info, e.g. "2000 Points, Matched Play". */
  format: string | null;
  /**
   * What kind of event it is for the reader — competitive, casual, learn to
   * play… (EVENT_STYLES in @battleplans/ui). Null when the organiser didn't
   * say. Not the schedule's shape, and not `format`.
   */
  event_style: EventStyle | null;
  description: string | null;
  /**
   * Object key in the `pack-banners` bucket, not a URL — resolve with
   * bannerUrl() at read time. Null means fall back to the game's artwork.
   */
  banner_path: string | null;
  /**
   * Width ÷ height of the banner, so the hero can reserve its height before the
   * image loads. Null for banners uploaded before ratios were kept, which were
   * all cropped to 3:1.
   */
  banner_aspect: number | null;
  /**
   * Chosen at creation and never null. Decides whether an end date is asked
   * for — a one-day event has none. Only 'one-day' is selectable until the
   * schedule can span dates.
   */
  timeline: PackTimeline;
  /**
   * How the schedule is laid out — `days` (one-day and multi-day alike) or
   * `periods` (a league). One-day is not a value: it is `days` with a single
   * segment. Replaces the layout half of `timeline`, which is on its way out.
   */
  schedule_shape: ScheduleShape;
  /**
   * How often the whole event happens. The rule columns below are only
   * meaningful when this is not 'none', and the database enforces that.
   */
  recurrence: PackRecurrence;
  /** Weekly only: 1 every week, 2 fortnightly. */
  interval_weeks: number;
  /** Full day names, matching blocked_dates and timeslots.availability. */
  days_of_week: string[];
  /** Monthly only: 1-4 for first through fourth, -1 for the last. */
  week_of_month: number | null;
  /** Last day the series can run. Required when recurring. */
  until_date: string | null;
  /**
   * How many weeks each of a LEAGUE's rounds runs for.
   *
   * One number for the whole league: every round is the same length, and
   * changing it re-dates all of them. Meaningless for a tournament, where it
   * keeps its default of 1 and nothing reads it.
   */
  round_length_weeks: number;
  /**
   * How this event does teams. `none` is every pack until an organiser says
   * otherwise. Both other modes store the same `team_id` on a participant, so
   * switching between them loses nothing — see 20261204000000.
   */
  team_mode: TeamMode;
  /** Players may no longer change their own faction or team. Organisers may. */
  signup_locked: boolean;
  /** Readers see who is on each team, not just how many. */
  teams_public: boolean;
  /** Whether and how the page takes sign-ups. See RegistrationMode. */
  registration_mode: RegistrationMode;
  /**
   * Stands in for the venue's address on THIS event's page. Null means the
   * venue's own; for a pack with no venue it is the only address there is.
   * Never written back to `locations`.
   */
  address_override: string | null;
  /**
   * How many may be going. Null: no limit. Sign-ups past it go on the
   * waitlist and move up by themselves when a place opens; the organiser's
   * own adds ignore it. See 20261205010000.
   */
  player_cap: number | null;
  /**
   * Whether a reader signing up past the cap joins the waitlist or is told
   * the event is full. The organiser's own adds and moves ignore it. True
   * by default, which is how every pack behaved before the switch existed.
   */
  waitlist_open: boolean;
  /**
   * Readers see the standings. Off by default, like `teams_public` and for
   * the same reason: a page that ranks real people by name is a thing the
   * organiser chose. The editor always shows them. See 20261205030000.
   */
  scores_public: boolean;
  /**
   * Players who are going may put their own matches on the board from the
   * event page — a league is "we played on Tuesday", not a seating plan.
   * Matches mode only; off by default. See 20261205090000.
   */
  matches_arranged: boolean;
  /**
   * Readers see players who dropped out, greyed at the bottom of the
   * standings. On by default — the table is a record, and their opponents'
   * tiebreakers still count the games. The editor always shows them. See
   * 20261206110000.
   */
  dropped_public: boolean;
  /**
   * The progression cut — MCP's "top 8 after Swiss". From `cut_round` (a
   * ScoringRound id: a segment in periods shape, a schedule item in days
   * shape; no FK, so a deleted round leaves it dangling and the form says
   * so) the top `cut_top` by standing play a knockout, the field halving
   * each round. Both set or neither; the size is a power of two. See
   * bracketStage() and 20261205100000.
   */
  cut_round: string | null;
  cut_top: number | null;
  /**
   * How matches are scored, or null for points typed per player per round
   * (the only mode before 0.26.0). See Scheme and 20261205040000.
   */
  scoring_scheme: Scheme | null;
  /**
   * What it costs, and how it is paid. See lib/payments.ts. Optional because a
   * read older than 20261219100000 does not carry them: absent means free.
   */
  payment_mode?: 'free' | 'native' | 'link';
  entry_price_cents?: number | null;
  entry_currency?: string | null;
  /** Where people pay when the organiser uses a page of their own. */
  payment_url?: string | null;
  /**
   * The event's colour and look (20261221100000) — see lib/themes.ts. Null is
   * the default: Battlepack Green, no texture. Optional because a read from a
   * database without the migration does not carry them.
   */
  theme_color?: ThemeColorKey | null;
  theme?: string | null;
  owner_id: string;
  status: PackStatus;
  slug: string | null;
  created_at: string;
  updated_at: string;
}

export type TeamMode = 'none' | 'organiser' | 'player';

export interface PackCategoryRow {
  pack_id: string;
  category_key: string;
  hidden: boolean;
  sort_order: number | null;
  content: unknown;
}

/**
 * One part of an event with dates of its own.
 *
 * A day of a multi-day tournament, or a period of a league. EVERY PACK HAS AT
 * LEAST ONE, including the one-day packs that predate the idea — which is what
 * makes "one-day" a count rather than a type, and growing a one-dayer into a
 * two-dayer an insert rather than a conversion. See 20260821010000.
 */
export interface ScheduleSegment {
  id: string;
  pack_id: string;
  /** Position in the event, and the ONLY ordering — a segment may have no date. */
  ordinal: number;
  starts_on: string | null;
  /** Set for a league period spanning days; null for a single day. */
  ends_on: string | null;
  /**
   * The DAY's own start and end, as the organiser states them — not as the
   * timetable implies. What an attendee puts in a calendar is this, so adding a
   * round must not be able to move somebody's diary entry.
   */
  starts_at: string | null;
  ends_at: string | null;
  /** "Day 1", "Week 3 — Break Week". Null falls back to a derived label. */
  label: string | null;
  /**
   * What this segment IS, and only meaningful for a league.
   *
   * `round` is play, and its dates are computed — laid end to end from the
   * league's start, every round the same length. `event` is a painting week,
   * a launch night, a break: no round number, the organiser's own dates, and it
   * PUSHES the rounds after it later because it occupies that stretch of the
   * calendar. A tournament day is always `round`; there is nothing else for a
   * day to be.
   */
  kind: SegmentKind;
}

export interface ScheduleItem {
  id: string;
  pack_id: string;
  /** The day or period this sits in. See ScheduleSegment. */
  segment_id: string;
  ordinal: number;
  kind: ScheduleKind;
  label: string | null;
  /** How long it lasts. When it happens is derived, never stored. */
  duration_minutes: number;
}

/** A schedule item with the clock times worked out. */
export interface TimedScheduleItem extends ScheduleItem {
  startsAt: string;
  endsAt: string;
}

/**
 * Lay the day out from the pack's start time and each item's length.
 *
 * Derived on read rather than stored, so a reorder or a deletion cannot leave
 * the times saying one thing and the order another. Without a start time there
 * is nothing to anchor to, and the caller shows durations alone.
 */
export function minutesToTime(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}:00`;
}

export function timeSchedule(items: ScheduleItem[], dayStart: string | null): TimedScheduleItem[] {
  if (!dayStart) return [];
  const [h, m] = dayStart.split(':').map(Number);
  let cursor = (h || 0) * 60 + (m || 0);

  return items.map(item => {
    const startsAt = minutesToTime(cursor);
    cursor += item.duration_minutes;
    return { ...item, startsAt, endsAt: minutesToTime(cursor) };
  });
}

/** A pack plus the bits the home screen shows alongside it. */
export interface PackSummary extends Pack {
  game_name: string | null;
  /** The game's slug, which keys the shared artwork maps. */
  game_slug: string | null;
  /** `games.icon`, which is empty for most of the catalogue — a fallback only. */
  game_icon: string | null;
}

// ── Games ────────────────────────────────────────────────────────────────────

export interface GameOption {
  id: string;
  name: string;
  /** Keys the shared GAME_ICONS / GAME_BANNERS artwork maps. */
  slug: string;
  icon: string | null;
  image: string | null;
  /**
   * The ruleset events in this game score matches by unless the organiser
   * says otherwise (`games.default_ruleset_id`, set from Game Scoring). Null:
   * the game has no opinion.
   */
  default_ruleset_id: string | null;
}

/**
 * Games for the create-pack picker.
 *
 * Reads `game_catalogue`, not `games`. `games.status` is BattleCards' CONTENT
 * READINESS gate — does this game have playable card content — and it hides 112
 * real games from ordinary users. You can organise an event for a game whether
 * or not somebody has authored cards for it, so BattlePack reads past that gate
 * the same way BattlePlan does.
 */
/**
 * Add a game the catalogue does not have, and return its id.
 *
 * The ONLY way to insert into `games` from a client: the table has RLS on with
 * no INSERT policy at all, so this goes through a SECURITY DEFINER function
 * (20261130050000) which writes a name and a slug and lets every other column
 * take its default — `supported` false, `created_by` the caller.
 *
 * A name whose slug already exists RETURNS THAT GAME rather than failing or
 * duplicating. "Warhammer 40,000" and "warhammer 40000" slug the same, so an
 * organiser who types a game that is already here simply finds it.
 */
export async function addGame(name: string): Promise<string> {
  const { data, error } = await supabase.rpc('battlepack_add_game', { game_name: name });
  if (error) throw error;
  return data as string;
}

export async function listGames(): Promise<GameOption[]> {
  const { data, error } = await supabase
    .from('game_catalogue')
    .select('id, name, slug, icon, image, default_ruleset_id')
    .order('name');
  if (error) throw error;
  return (data ?? []) as GameOption[];
}

export interface LocationOption {
  id: string;
  name: string;
  address: string | null;
  icon?: string | null;
  /** venue | club | space — the hero names a club, not a shop. */
  kind?: string | null;
}

/**
 * The venues the signed-in user may run a VENUE-RUN event at — never the whole
 * catalogue.
 *
 * A venue-run pack belongs to the store running it, and only that store's
 * admins and organisers can create or edit one, so offering any other venue
 * would be offering something the database will refuse. The row-level policy
 * is the real gate; this just stops the picker suggesting a dead end.
 *
 * A CLUB-RUN pack is the exception, and uses listVenues() instead: the club is
 * what makes it editable, so it may be held anywhere. This list still matters
 * to it for one thing — holding tables. Only the venue's own admins and the
 * organisers it has nominated may close its tables, so "is the venue in this
 * list" is "can I hold tables there".
 */
export async function listMyLocations(): Promise<LocationOption[]> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return [];

  // Two ways to be entitled to run an event somewhere, and the picker has to
  // offer both or a nominated organiser sees an empty list and concludes the
  // app is broken:
  //
  //   - you administer the place, or
  //   - the place nominated you as an organiser (20260814060000)
  //
  // Asked as two queries rather than one. PostgREST cannot express "admins
  // contains me OR I have a row in another table", and the alternative is a
  // view that would hide this rule somewhere less obvious than here.
  const [ownRes, nominatedRes] = await Promise.all([
    supabase
      .from('locations')
      .select('id, name, address, icon, kind')
      .contains('admins', [auth.user.id])
      // Spaces are not offered yet. Running a pack at a borrowed room is exactly
      // what they are for, but that needs the organiser to have BattlePack in the
      // first place — a separate gate that is still venue-shaped.
      .neq('kind', 'space'),
    supabase
      .from('location_staff')
      .select('location:locations(id, name, address, icon, kind)')
      .eq('user_id', auth.user.id)
      .eq('role', 'organiser'),
  ]);
  if (ownRes.error) throw ownRes.error;

  const own = (ownRes.data ?? []) as LocationOption[];
  const seen = new Set(own.map(l => l.id));

  // An organiser who also administers the place would otherwise appear twice.
  const nominated = ((nominatedRes.data ?? []) as unknown as { location: LocationOption | null }[])
    .map(r => r.location)
    .filter((l): l is LocationOption => !!l && !seen.has(l.id));

  return [...own, ...nominated].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Every venue a club-run event could be held at.
 *
 * Chris's call (2026-12-14): a club's admins may put their event at ANY venue,
 * not only one they administer. Clubs have relationships with the shops they
 * play at, and the venue field says where the event happens — it grants the
 * venue's people nothing and takes nothing from them. The database has allowed
 * this since 20261130020000, whose INSERT policy and can_edit_battlepack accept
 * a pack through its host club alone; the pickers were the only gate.
 *
 * What a foreign venue does NOT give the club is its tables: blocked_dates is
 * written by the venue's admins and nominated organisers only, so a club at a
 * shop that has not nominated anyone publishes without a hold. The Publish
 * panel says so.
 *
 * Row-level security does the trimming — a signed-in reader sees public venues
 * (kind 'venue', not test) plus their own — so no is_test filter here. Spaces
 * and clubs are not venues and are left out, as in listMyLocations.
 */
export async function listVenues(): Promise<LocationOption[]> {
  const { data, error } = await supabase
    .from('locations')
    .select('id, name, address, icon, kind')
    .eq('kind', 'venue')
    .order('name');
  if (error) throw error;
  return (data ?? []) as LocationOption[];
}

/**
 * One location by id, or null if it cannot be read.
 *
 * For the editor to name the venue of a club-run pack held somewhere the
 * organiser does not administer — that venue is not in listMyLocations(), and
 * the hero, Key Info and the Publish panel still need its name and address.
 */
export async function getLocation(id: string): Promise<LocationOption | null> {
  const { data, error } = await supabase
    .from('locations')
    .select('id, name, address, icon, kind')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return (data as LocationOption | null) ?? null;
}

/**
 * The clubs this user could name as the host of an event.
 *
 * The same two ways in as a venue — you administer it, or it nominated you as
 * an organiser — narrowed to clubs, because a host is who is RUNNING the event
 * and a shop running its own event just leaves the field empty.
 *
 * Naming a host IS a way into somewhere new, since 2026-12-14: a club-run pack
 * may be held at any venue (see listVenues). It is still not a way into the
 * venue's tables — only the venue's own people can hold those.
 */
export async function listMyClubs(): Promise<LocationOption[]> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return [];

  const [ownRes, nominatedRes] = await Promise.all([
    supabase
      .from('locations')
      .select('id, name, address, icon, kind')
      .contains('admins', [auth.user.id])
      .eq('kind', 'club'),
    supabase
      .from('location_staff')
      .select('location:locations(id, name, address, icon, kind)')
      .eq('user_id', auth.user.id)
      .eq('role', 'organiser'),
  ]);
  if (ownRes.error) throw ownRes.error;

  const own = (ownRes.data ?? []) as LocationOption[];
  const seen = new Set(own.map(l => l.id));

  // The nominated side can't be filtered to clubs in the query — the filter
  // would apply to location_staff, not the joined row — so it is done here.
  const nominated = ((nominatedRes.data ?? []) as unknown as { location: LocationOption | null }[])
    .map(r => r.location)
    .filter((l): l is LocationOption => !!l && l.kind === 'club' && !seen.has(l.id));

  return [...own, ...nominated].sort((a, b) => a.name.localeCompare(b.name));
}

// ── Packs ────────────────────────────────────────────────────────────────────

export async function listPacks(): Promise<PackSummary[]> {
  const { data, error } = await supabase
    .from('battlepacks')
    .select('*, games(name, slug, icon)')
    .order('starts_on', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false });
  if (error) throw error;

  return (data ?? []).map(row => {
    const { games, ...pack } = row as Pack & {
      games: { name: string; slug: string; icon: string | null } | null;
    };
    return {
      ...pack,
      game_name: games?.name ?? null,
      game_slug: games?.slug ?? null,
      game_icon: games?.icon ?? null,
    };
  });
}

/**
 * Why a pack is on your personal list — the strongest reason that applies, in
 * this order. `organising` and `admin` open the editor; the rest open the
 * public page.
 */
export type PackRelation = 'organising' | 'admin' | 'going' | 'waitlisted' | 'saved';

export interface MyPack extends PackSummary {
  relation: PackRelation;
}

/**
 * The personal "My Battlepacks" list — my_battlepacks() (20261207120000).
 *
 * Not a read of `battlepacks`: a reader who is merely going to an event, or
 * has saved one, cannot see its row under RLS. The function reads past that,
 * keyed on the caller throughout, and says why each pack is there.
 */
export async function listMyPacks(): Promise<MyPack[]> {
  const { data, error } = await supabase.rpc('my_battlepacks');
  if (error) throw error;
  const rows = (data ?? []) as {
    pack: Pack;
    game_name: string | null;
    game_slug: string | null;
    game_icon: string | null;
    relation: PackRelation;
  }[];
  return rows.map(r => ({
    ...r.pack,
    game_name: r.game_name,
    game_slug: r.game_slug,
    game_icon: r.game_icon,
    relation: r.relation,
  }));
}

/** Whether the signed-in reader has saved this pack. Signed out: false. */
export async function mySave(packId: string): Promise<boolean> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return false;
  const { data, error } = await supabase
    .from('battlepack_saves')
    .select('pack_id')
    .eq('pack_id', packId)
    .eq('user_id', auth.user.id)
    .maybeSingle();
  if (error) throw error;
  return data != null;
}

/**
 * Put a published pack on your list without signing up, and take it off
 * again. By slug, like joinPack. False means signed out — on a public page
 * that is a prompt to sign in, not an error.
 */
export async function savePack(slug: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('battlepack_save', { lookup: slug });
  if (error) throw error;
  return data === true;
}

export async function unsavePack(slug: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('battlepack_unsave', { lookup: slug });
  if (error) throw error;
  return data === true;
}

export async function getPack(id: string): Promise<Pack | null> {
  const { data, error } = await supabase
    .from('battlepacks')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return (data as Pack) ?? null;
}

/**
 * The five recurrence columns, which are only ever written together.
 *
 * Snake case because it is a patch: this goes straight into an insert or an
 * update, and renaming in one more place is one more place they can drift from
 * the constraints that check them.
 */
export interface RecurrenceFields {
  recurrence: PackRecurrence;
  interval_weeks: number;
  days_of_week: string[];
  week_of_month: number | null;
  until_date: string | null;
}

/**
 * Create a pack. Name and game only — everything else is filled in afterwards.
 *
 * The game is required here and nowhere else, because it is fixed at creation:
 * the mandatory category set cannot resolve without it, and allowing a change
 * later would mean reconciling game-specific categories that may already have
 * content typed into them.
 */
export async function createPack(fields: {
  name: string;
  /** Null means the event is deliberately game-agnostic. */
  gameId: string | null;
  /** Where it happens. Null for an event with no address — then a host is required. */
  locationId?: string | null;
  /**
   * The club running it.
   *
   * Settable AT CREATION now, not only afterwards in Event Basics, because it
   * is what makes a venue-less pack legal: the database requires a pack to
   * name a venue or a club (battlepacks_has_an_organisation), and it is the
   * club's admins who can edit one that names no venue.
   */
  hostLocationId?: string | null;
  description?: string | null;
  format?: string | null;
  eventStyle?: EventStyle | null;
  /** Omitted means the column's default, 'one-day'. */
  timeline?: PackTimeline;
  /**
   * Day one's date and start time. THEY GO ON THE SEGMENT, not on the pack —
   * see below; the caller hands them over rather than writing them itself so
   * that a multi-day pack's second day can be placed after a dated first one.
   */
  startsOn?: string | null;
  startsAt?: string | null;
  /** How often the whole thing happens. Omitted means it does not repeat. */
  recurrence?: RecurrenceFields | null;
  /**
   * How many DAYS a multi-day event runs for, always consecutive from the
   * first. The count is the fact — nothing stores "this is a three-day event" —
   * so this is how many segments to make, not a property to save.
   */
  days?: number;
  /** A league's rounds: how many, and how many weeks each one runs. */
  rounds?: number;
  roundLengthWeeks?: number;
  /**
   * How people register. Omitted means 'none'. Anything else also shows
   * the Registration category, since the mode is what that category edits;
   * a link given with 'link' is written into its content.
   */
  registrationMode?: RegistrationMode;
  registrationUrl?: string | null;
  /**
   * The generated timetable, given to EVERY day.
   *
   * Chris's call: the round lengths and breaks entered at creation describe how
   * this event runs, and a three-day tournament running the same shape of day
   * three times is the normal case. An organiser who wants day three different
   * changes day three, which is a smaller job than building all three.
   *
   * A league gets none of this: its rounds are weeks, not a timetable.
   */
  schedule?: Omit<ScheduleItem, 'id' | 'pack_id' | 'segment_id'>[];
}): Promise<Pack> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('You need to be signed in to create a pack.');

  // The theme a new event starts with: its game's (Grimdark Future for 40k —
  // the first Public theme listing the game), else the club's or venue's page
  // theme, else Battlepack.
  const startingTheme = await startingThemeFor(fields.gameId, [fields.hostLocationId, fields.locationId]);

  const { data, error } = await supabase
    .from('battlepacks')
    .insert({
      name: fields.name.trim(),
      game_id: fields.gameId || null,
      location_id: fields.locationId || null,
      host_location_id: fields.hostLocationId || null,
      description: fields.description?.trim() || null,
      format: fields.format?.trim() || null,
      event_style: fields.eventStyle || null,
      ...(fields.timeline ? { timeline: fields.timeline } : {}),
      // Both, while `timeline` is still on its way out. The two are derived
      // from one answer here, so they cannot disagree — and when timeline goes,
      // only this line does.
      ...(fields.timeline ? { schedule_shape: shapeForTimeline(fields.timeline) } : {}),
      // All five or none: the database checks the rule as a whole, so a
      // recurrence without its weekdays and end date is rejected outright.
      ...(fields.recurrence ?? {}),
      ...(fields.roundLengthWeeks ? { round_length_weeks: fields.roundLengthWeeks } : {}),
      ...(fields.registrationMode ? { registration_mode: fields.registrationMode } : {}),
      // The game's or the host's theme to start with; Battlepack's nulls otherwise.
      // The organiser changes it in the Theme section like any other look.
      ...startingTheme,
      owner_id: auth.user.id,
    })
    .select('*')
    .single();
  if (error) throw error;

  const pack = data as Pack;

  // The Registration category is where the mode is edited, so choosing one
  // shows it. The link goes in with it, as the section's content.
  if (fields.registrationMode && fields.registrationMode !== 'none') {
    const url = fields.registrationUrl?.trim();
    await saveCategoryContent(pack.id, 'registration', url ? { body: '', url } : null);
  }

  // A trigger has already given it day one, undated. THE DATE GOES THERE, not
  // on the pack: since 20260821050000 the pack's own starts_on / starts_at are
  // a cache the database recomputes from the segments, so a date written to the
  // pack would show in the document, be missing from every form that reads the
  // day, and vanish the first time anything touched a segment.
  const [first] = await getSegments(pack.id);
  if (first && (fields.startsOn || fields.startsAt)) {
    await updateSegment(first.id, {
      ...(fields.startsOn ? { starts_on: fields.startsOn } : {}),
      ...(fields.startsAt ? { starts_at: fields.startsAt } : {}),
    });
  }

  const league = fields.timeline === 'league';

  // ── The rest of the days, or the rest of the rounds ──────────────────────
  //
  // Sequentially, not in parallel: each one is placed relative to the one
  // before it, and `(pack_id, ordinal)` is unique — concurrent inserts would
  // race for the same number.
  const wanted = league ? Math.max(1, fields.rounds ?? 1) : Math.max(1, fields.days ?? 1);
  let previous = (await getSegments(pack.id))[0] ?? null;
  for (let i = 1; i < wanted; i++) {
    previous = await addSegment(pack.id, previous, league ? 'periods' : 'days');
  }

  // A league's rounds are all the same length and run end to end, so their
  // dates are laid out rather than carried forward one from another.
  if (league) {
    await syncLeagueDates(
      await getSegments(pack.id),
      fields.startsOn ?? null,
      fields.roundLengthWeeks ?? 1,
    );
  }

  // EVERY DAY GETS THE TIMETABLE, which is the point of asking for it once.
  // Written per segment rather than left to the bridge trigger's default,
  // because that trigger puts everything on day one.
  if (!league && fields.schedule?.length) {
    for (const segment of await getSegments(pack.id)) {
      await insertSchedule(pack.id, fields.schedule, segment.id);
    }
  }

  return pack;
}

/**
 * The layout half of the old `timeline` answer.
 *
 * One-day and multi-day are both `days` and differ only in how many segments
 * there are; a league is the one that is a different shape. Kept as a function
 * rather than inlined because the create flow and Event Basics both map the
 * same three choices, and two copies would eventually disagree.
 */
export function shapeForTimeline(timeline: PackTimeline): ScheduleShape {
  return timeline === 'league' ? 'periods' : 'days';
}

/**
 * Games and venues this organiser reached for most recently, newest first.
 *
 * Derived from their own packs rather than stored as a preference: the answer
 * is already in the data, and a separate "recently used" table would be one
 * more thing to keep in step with reality. Someone who runs a monthly RTT for
 * one game at one venue should not have to search for either.
 */
export function recentIdsFrom(packs: PackSummary[]): { games: string[]; venues: string[] } {
  const byNewest = [...packs].sort((a, b) => b.created_at.localeCompare(a.created_at));
  // A game-agnostic pack contributes nothing here: there is no game in it to
  // offer back as a recent one.
  const games  = [...new Set(byNewest.map(p => p.game_id).filter((id): id is string => !!id))];
  const venues = [...new Set(byNewest.map(p => p.location_id).filter((id): id is string => !!id))];
  return { games, venues };
}

// ── Participants ────────────────────────────────────────────────────────────
//
// People who have said they are coming. DISTINCT from a calendar add, which is
// a private record that somebody saved the date — this one is a commitment the
// organiser can see and count. Someone may do either, both or neither.

export interface Participant {
  user_id: string;
  handle: string;
  /** Bucket object key, not a URL — resolve with avatarUrl() at render time. */
  avatar_path: string | null;
  joined_at: string;
  /** Set when an organiser signed them up rather than them joining. */
  added_by: string | null;
  /** What they are bringing — one of the game's factions, or nothing said. */
  faction_id: string | null;
  faction_name: string | null;
  /** Which side they are on, when the event has sides. */
  team_id: string | null;
  /** On the waitlist rather than going. Counts for nothing until false. */
  waitlisted: boolean;
  /** When they went onto the waitlist — the order it moves up in. */
  waitlisted_at: string | null;
  /**
   * Set when a going player dropped out: their results stand, they are
   * not paired again and hold no place. Never set on a waitlisted row.
   */
  dropped_at: string | null;
  /**
   * A WALK-IN: somebody with no account, named by the organiser
   * (20261206120000). `handle` then holds the name they were given and
   * `user_id` is the guest's id, not a user's. Paired, scored, placed and
   * dropped like anyone — by the organiser, since there is no session to do
   * it from. Shown without the `@`, which is a promise of a profile.
   */
  guest: boolean;
}

/**
 * How a player is written wherever players are listed: `@handle` for an
 * account, the bare name for a walk-in. The one place that rule lives.
 */
export function playerLabel(p: { handle: string; guest?: boolean | null } | null | undefined): string {
  if (!p) return '?';
  return p.guest ? p.handle : `@${p.handle}`;
}

/**
 * The same rule for a READER, who gets labels rather than rows: the public
 * read says which labels are walk-ins (`PublicPack.guests`).
 */
export function labelFor(handle: string, guests?: ReadonlySet<string> | string[] | null): string {
  const set = guests instanceof Set ? guests : new Set(guests ?? []);
  return set.has(handle) ? handle : `@${handle}`;
}

/**
 * The two things a participant may say about themselves. Both optional, both
 * SET rather than merged when saved — null clears.
 */
export interface Choice {
  faction_id: string | null;
  team_id: string | null;
}

/** One of a game's factions, as the public read lists them. */
export interface Faction {
  id: string;
  name: string;
  /**
   * Artwork for the picker, when a faction has any. Nothing writes it yet —
   * game_factions has no such column — but the sign-up picker already shows
   * one when given (factionOptions), so adding the column is the whole job.
   */
  icon?: string | null;
}

/**
 * One side of an event, with its headcount.
 *
 * The same shape on the editor and the public page — `battlepack_teams_json`
 * builds it for both. `members` is present for an editor and for a reader
 * when the organiser has made the teams public; absent otherwise.
 */
export interface Team {
  id: string;
  name: string;
  sort_order: number;
  /** Places available, or null for no limit. */
  capacity: number | null;
  count: number;
  members?: { handle: string; faction: string | null }[] | null;
}

// ── Scoring ──────────────────────────────────────────────────────────────────
//
// ONE NUMBER FOR ONE PARTICIPANT IN ONE ROUND. That is the whole unit — see
// 20261205030000 for why it is the smallest one, and why pairings and a
// scoring scheme are a later layer that writes INTO it.

export type ScoreStatus = 'reported' | 'confirmed';

/** A score as the editor and the player read it, straight off the table. */
export interface Score {
  id: string;
  pack_id: string;
  user_id: string;
  /** Exactly one of these is set. Which one depends on the event's shape. */
  segment_id: string | null;
  item_id: string | null;
  points: number;
  /** `reported` by the player and counting for nothing; `confirmed` by an organiser. */
  status: ScoreStatus;
  confirmed_at: string | null;
  /** The match that wrote this score, when one did. Edited on the match, not here. */
  match_id: string | null;
}

/** A score as a READER gets it: a handle, never an id, and always confirmed. */
export interface PublicScore {
  handle: string;
  team_id: string | null;
  round_id: string;
  points: number;
  status: ScoreStatus;
}

/**
 * One thing that can be scored, whichever table it came from.
 *
 * A league's rounds are its SEGMENTS; a tournament's are its timetable ITEMS.
 * Both are called "Round n" to the people in the room, so the client works on
 * one list and sends the id without saying which table it meant —
 * `battlepack_resolve_round` works that out.
 */
export interface ScoringRound {
  id: string;
  label: string;
}

/**
 * The rounds this event can score, in play order.
 *
 * A league: every segment of kind `round`, numbered among themselves (an Event
 * between rounds two and three does not make the next one Round 4). A
 * tournament: every timetable item of kind `round`, day by day. On a
 * multi-day event the day is part of the name, because "Round 1" is on both
 * days.
 */
export function scoringRounds(pack: Pack, segments: ScheduleSegment[], schedule: ScheduleItem[]): ScoringRound[] {
  const ordered = [...segments].sort((a, b) => a.ordinal - b.ordinal);
  if (pack.schedule_shape === 'periods') {
    const labels = leagueLabels(ordered);
    return ordered.filter(s => s.kind === 'round').map(s => ({ id: s.id, label: labels.get(s.id) ?? 'Round' }));
  }
  const many = ordered.length > 1;
  const out: ScoringRound[] = [];
  ordered.forEach((seg, dayIndex) => {
    const items = schedule.filter(i => i.segment_id === seg.id).sort((a, b) => a.ordinal - b.ordinal);
    let n = 0;
    for (const item of items) {
      if (item.kind !== 'round') continue;
      n += 1;
      const name = item.label?.trim() || `Round ${n}`;
      const day  = seg.label?.trim() || `Day ${dayIndex + 1}`;
      out.push({ id: item.id, label: many ? `${day} · ${name}` : name });
    }
  });
  return out;
}

/** Where a round sits in the pack's knockout. */
export interface BracketStage {
  /** 0 for the cut round itself, 1 for the round after, … */
  index: number;
  /** How many enter this round: cut_top, halved once per round. Below 2 the bracket is already decided. */
  size: number;
}

/**
 * The knockout stage a round is, or null for a Swiss round — one before the
 * cut, or any round when the pack has no cut or its cut round is gone.
 */
export function bracketStage(pack: Pick<Pack, 'cut_round' | 'cut_top'>, rounds: ScoringRound[], roundId: string): BracketStage | null {
  if (!pack.cut_round || pack.cut_top == null) return null;
  const cut = rounds.findIndex(r => r.id === pack.cut_round);
  const i = rounds.findIndex(r => r.id === roundId);
  if (cut < 0 || i < cut) return null;
  return { index: i - cut, size: pack.cut_top / 2 ** (i - cut) };
}

/** "Quarter-finals" for eight entering, "Final" for two, "Top 16" above eight. */
export function bracketLabel(size: number): string {
  return size < 2 ? 'Decided' : size === 2 ? 'Final' : size === 4 ? 'Semi-finals' : size === 8 ? 'Quarter-finals' : `Top ${size}`;
}

/** One row of a standings table: a player, their points per round, the sum. */
export interface Standing {
  handle: string;
  team_id: string | null;
  /** Round id → points. A round with no confirmed score is simply absent. */
  points: Record<string, number>;
  total: number;
  /**
   * Round id → points the PLAYER reported and nobody has confirmed. Counts
   * for nothing; the editor shows it so the organiser can see what to
   * confirm. A reader's rows never carry one.
   */
  reported: Record<string, number>;
  /**
   * Present only when the event scores MATCHES. Outcome key → how many times,
   * from confirmed matches; game points for and against; strength of schedule
   * (the mean of each opponent's points per round played, byes excluded); and
   * how many confirmed matches, byes included.
   */
  record?: Record<string, number>;
  game_points?: number;
  game_points_against?: number;
  sos?: number;
  /** Sum of every opponent's points (Buchholz). */
  buchholz?: number;
  /** Winning results — outcomes worth more than their opposite. */
  wins?: number;
  played?: number;
}

/** What standings() needs to know about a match, whichever side sent it. */
export interface MatchLike {
  round_id: string;
  table_label?: string | null;
  a: string;
  b: string | null;
  outcome_a: string | null;
  outcome_b: string | null;
  game_points_a: number | null;
  game_points_b: number | null;
  status: 'pending' | 'reported' | 'confirmed';
}

/**
 * Matches in table order, untabled ones (byes) last, "Table 2" before "Table 10".
 *
 * Needed because a round written at once (battlepack_set_pairings) lands in
 * ONE transaction, so every match in it has the same created_at and the
 * database's order is whatever the planner felt like. The table is the order
 * the room reads.
 */
export const byTable = (a: { table_label?: string | null }, b: { table_label?: string | null }): number =>
  Number(a.table_label == null) - Number(b.table_label == null)
  || naturalOrder(a.table_label ?? '', b.table_label ?? '');

/** A team's total, from its members' confirmed scores. */
export interface TeamStanding {
  team_id: string;
  total: number;
}

/**
 * The standings, from whatever scores the caller has.
 *
 * ONE FUNCTION FOR BOTH READERS: the editor hands it every row on the pack
 * with the roster for handles; the public page hands it the confirmed rows
 * `battlepack_by_slug` chose to send. Only CONFIRMED points count — a
 * reported score is listed as pending and adds nothing — so a table and a
 * team total can never disagree about what a number means.
 *
 * Sorted by total, highest first; in matches mode then by the scheme's
 * tiebreakers in its order (`schemeTiebreakers`); then by handle so ties are
 * stable.
 */
export function standings(
  scores: { handle: string; team_id: string | null; round_id: string; points: number; status: ScoreStatus }[],
  matches?: MatchLike[],
  scheme?: Scheme | null,
): Standing[] {
  const byHandle = new Map<string, Standing>();
  for (const s of scores) {
    let row = byHandle.get(s.handle);
    if (!row) {
      row = { handle: s.handle, team_id: s.team_id, points: {}, total: 0, reported: {} };
      byHandle.set(s.handle, row);
    }
    if (s.status === 'confirmed') {
      row.points[s.round_id] = s.points;
      row.total += s.points;
    } else {
      row.reported[s.round_id] = s.points;
    }
  }
  if (!matches) {
    return [...byHandle.values()].sort((a, b) => b.total - a.total || a.handle.localeCompare(b.handle));
  }

  // Matches mode. Only CONFIRMED matches say anything, the same rule as
  // scores. A player with a pairing but no confirmed result still gets a
  // row, so the table lists everyone who has been paired.
  const row = (handle: string) => {
    let r = byHandle.get(handle);
    if (!r) {
      r = { handle, team_id: null, points: {}, total: 0, reported: {} };
      byHandle.set(handle, r);
    }
    r.record ??= {};
    r.game_points ??= 0;
    r.game_points_against ??= 0;
    r.played ??= 0;
    return r;
  };
  const opponents = new Map<string, string[]>();
  for (const m of matches) {
    const ra = row(m.a);
    const rb = m.b ? row(m.b) : null;
    if (m.status !== 'confirmed' || !m.outcome_a) continue;
    ra.played! += 1;
    ra.record![m.outcome_a] = (ra.record![m.outcome_a] ?? 0) + 1;
    ra.game_points! += m.game_points_a ?? 0;
    ra.game_points_against! += m.game_points_b ?? 0;
    if (rb && m.b) {
      rb.played! += 1;
      if (m.outcome_b) rb.record![m.outcome_b] = (rb.record![m.outcome_b] ?? 0) + 1;
      rb.game_points! += m.game_points_b ?? 0;
      rb.game_points_against! += m.game_points_a ?? 0;
      opponents.set(m.a, [...(opponents.get(m.a) ?? []), m.b]);
      opponents.set(m.b, [...(opponents.get(m.b) ?? []), m.a]);
    }
  }
  const winning = scheme ? winningKeys(scheme) : [];
  for (const r of byHandle.values()) {
    if (r.record === undefined) { r.record = {}; r.game_points = 0; r.game_points_against = 0; r.played = 0; }
    const opp = opponents.get(r.handle) ?? [];
    r.sos = opp.length === 0 ? 0
      : opp.reduce((sum, h) => {
          const o = byHandle.get(h);
          return sum + (o && o.played ? o.total / o.played : 0);
        }, 0) / opp.length;
    r.buchholz = opp.reduce((sum, h) => sum + (byHandle.get(h)?.total ?? 0), 0);
    r.wins = winning.reduce((sum, k) => sum + (r.record?.[k] ?? 0), 0);
  }
  const order = schemeTiebreakers(scheme);
  return [...byHandle.values()].sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    for (const tb of order) {
      const d = tiebreakValue(b, tb) - tiebreakValue(a, tb);
      if (d !== 0) return d;
    }
    return a.handle.localeCompare(b.handle);
  });
}

/** Team totals from the standings, highest first. Teams nobody has scored for get zero. */
export function teamStandings(rows: Standing[], teams: Team[]): TeamStanding[] {
  const totals = new Map<string, number>(teams.map(t => [t.id, 0]));
  for (const r of rows) {
    if (r.team_id && totals.has(r.team_id)) totals.set(r.team_id, (totals.get(r.team_id) ?? 0) + r.total);
  }
  return [...totals.entries()].map(([team_id, total]) => ({ team_id, total })).sort((a, b) => b.total - a.total);
}

/** Every score on a pack, for an editor; a participant gets only their own. */
export async function listScores(packId: string): Promise<Score[]> {
  const { data, error } = await supabase
    .from('battlepack_scores')
    .select('id, pack_id, user_id, segment_id, item_id, points, status, confirmed_at, match_id')
    .eq('pack_id', packId);
  if (error) throw error;
  return (data ?? []).map(s => ({ ...s, points: Number(s.points) })) as Score[];
}

/**
 * Set a score as the organiser. Confirmed on the spot; null deletes it.
 * Confirming a player's report is this with the reported number.
 */
export async function setScore(packId: string, userId: string, roundId: string, points: number | null): Promise<void> {
  const { error } = await supabase.rpc('battlepack_set_score', {
    pack: packId, target: userId, round: roundId, pts: points,
  });
  if (error) throw error;
}

/**
 * Report your own score from the public page. Sits as `reported` until an
 * organiser confirms it; null withdraws it. A confirmed score RAISES with a
 * message written to be shown. Returns false when signed out.
 */
export async function reportScore(slug: string, roundId: string, points: number | null): Promise<boolean> {
  const { data, error } = await supabase.rpc('battlepack_report_score', {
    lookup: slug, round: roundId, pts: points,
  });
  if (error) throw error;
  return data === true;
}

// ── Matches ──────────────────────────────────────────────────────────────────
//
// WHO PLAYED WHOM, and what the organiser says a result is worth. A match in a
// round writes two score rows when confirmed (one for a bye), points from the
// pack's Scheme — see 20261205040000. Nothing here replaces a score; the
// standings table reads score rows exactly as before.

/** One way a match can end, from one player's side. */
export interface SchemeOutcome {
  /** Stable id; labels may be renamed, keys never change. */
  key: string;
  label: string;
  points: number;
  /** What the OTHER player gets when this is yours: win ↔ loss, draw ↔ draw. */
  opposite: string;
  /**
   * For a tiered win: it counts only when won by at least this many game
   * points (Age of Sigmar's major victory at five or more). A win without
   * one is the plain tier. Read by `impliedOutcome()`, which turns two game
   * scores into a result; nothing else, and not the database CHECK, looks at
   * it. Absent or null on every other outcome.
   */
  min_margin?: number | null;
}

/**
 * How matches turn into points. An ordered list of outcomes rather than three
 * fixed numbers, because Age of Sigmar ranks major and minor wins and every
 * other game is win / draw / loss — the list holds both. Null on the pack
 * means points are typed per player, as before 0.26.0.
 */
export interface Scheme {
  outcomes: SchemeOutcome[];
  /** What a bye scores: which outcome, and the game points written for it. */
  bye: { outcome: string | null; game_points: number | null };
  /** Whether a per-player game score (VP) is recorded with each result. */
  game_points: 'none' | 'vp';
  /**
   * What breaks a tie on points, in order. Absent means the order 0.26.0
   * used: strength of schedule, game points, game point difference.
   */
  tiebreakers?: Tiebreaker[];
}

export type Tiebreaker = 'sos' | 'buchholz' | 'game_points' | 'game_points_diff' | 'wins';

/**
 * Every tiebreaker on offer: the column heading it gets in the standings
 * table and the sentence the form shows for it. The game-point ones only mean
 * anything when game points are recorded, and `schemeTiebreakers` drops them
 * otherwise, so a column is never all zeros.
 */
export const TIEBREAKERS: { key: Tiebreaker; label: string; short: string; hint: string; needsVp: boolean }[] = [
  { key: 'sos',              label: 'Strength of schedule',  short: 'SoS', needsVp: false,
    hint: 'The mean of each opponent\u2019s points per round they played. A bye is not an opponent.' },
  { key: 'buchholz',         label: 'Opponents\u2019 points',  short: 'Opp', needsVp: false,
    hint: 'The sum of every opponent\u2019s points — Buchholz, as chess calls it.' },
  { key: 'game_points',      label: 'Game points',           short: 'GP',  needsVp: true,
    hint: 'Game points scored, in total.' },
  { key: 'game_points_diff', label: 'Game point difference', short: 'GP\u00b1', needsVp: true,
    hint: 'Game points scored minus game points conceded.' },
  { key: 'wins',             label: 'Wins',                  short: 'W',   needsVp: false,
    hint: 'Winning results: every outcome worth more than what the other player gets.' },
];

export const DEFAULT_TIEBREAKERS: Tiebreaker[] = ['sos', 'game_points', 'game_points_diff'];

/** The order a scheme breaks ties in — its own list or the default, less any game-point ones it cannot fill. */
export const schemeTiebreakers = (scheme: Scheme | null | undefined): Tiebreaker[] => {
  const list = scheme?.tiebreakers ?? DEFAULT_TIEBREAKERS;
  const vp = scheme?.game_points === 'vp';
  return list.filter(k => vp || !TIEBREAKERS.find(x => x.key === k)?.needsVp);
};

/** One row's figure for one tiebreaker, higher being better. */
export const tiebreakValue = (row: Standing, key: Tiebreaker): number => {
  switch (key) {
    case 'sos':              return row.sos ?? 0;
    case 'buchholz':         return row.buchholz ?? 0;
    case 'game_points':      return row.game_points ?? 0;
    case 'game_points_diff': return (row.game_points ?? 0) - (row.game_points_against ?? 0);
    case 'wins':             return row.wins ?? 0;
  }
};

/**
 * The three schemes as they were bundled before `scoring_rulesets` existed
 * (0.33.0). Still the seed the migration copied, and the FALLBACK the editor
 * uses when the table cannot be read; the ids are the rows' slugs. Keys never
 * change, labels may.
 */
export const SCHEME_PRESETS: { id: string; label: string; hint: string; scheme: Scheme }[] = [
  {
    id: 'standard', label: 'Win 3 · Draw 1 · Loss 0',
    hint: 'Marvel: Crisis Protocol, Kill Team and most Swiss events.',
    scheme: {
      outcomes: [
        { key: 'win',  label: 'Win',  points: 3, opposite: 'loss' },
        { key: 'draw', label: 'Draw', points: 1, opposite: 'draw' },
        { key: 'loss', label: 'Loss', points: 0, opposite: 'win'  },
      ],
      bye: { outcome: 'win', game_points: null },
      game_points: 'vp',
    },
  },
  {
    id: 'record', label: 'Win 1 · Draw ½ · Loss 0',
    hint: 'A plain win–loss record, as 40k events rank; game points break ties.',
    scheme: {
      outcomes: [
        { key: 'win',  label: 'Win',  points: 1,   opposite: 'loss' },
        { key: 'draw', label: 'Draw', points: 0.5, opposite: 'draw' },
        { key: 'loss', label: 'Loss', points: 0,   opposite: 'win'  },
      ],
      bye: { outcome: 'win', game_points: null },
      game_points: 'vp',
    },
  },
  {
    id: 'major-minor', label: 'Major & minor wins',
    hint: 'Age of Sigmar: Major win 4 (won by 5 or more VP), Minor win 3, Draw 2, Minor loss 1, Major loss 0.',
    scheme: {
      outcomes: [
        { key: 'major-win',  label: 'Major win',  points: 4, opposite: 'major-loss', min_margin: 5 },
        { key: 'minor-win',  label: 'Minor win',  points: 3, opposite: 'minor-loss' },
        { key: 'draw',       label: 'Draw',       points: 2, opposite: 'draw'       },
        { key: 'minor-loss', label: 'Minor loss', points: 1, opposite: 'minor-win'  },
        { key: 'major-loss', label: 'Major loss', points: 0, opposite: 'major-win'  },
      ],
      bye: { outcome: 'major-win', game_points: null },
      game_points: 'vp',
    },
  },
];

/**
 * A row of `scoring_rulesets`: a named scheme an organiser starts from, and
 * what a game names as its default. The pack keeps a COPY of the scheme, so
 * editing a ruleset later changes nothing already scored.
 */
export interface Ruleset {
  id: string;
  slug: string;
  name: string;
  /** One line for the chip's tooltip: which games use it, what it means. */
  summary: string;
  scheme: Scheme;
  sort_order: number;
}

/** The presets in Ruleset shape, for the gallery and for when the table is unreachable. */
export const BUNDLED_RULESETS: Ruleset[] = SCHEME_PRESETS.map((p, i) => ({
  id: p.id, slug: p.id, name: p.label, summary: p.hint, scheme: p.scheme, sort_order: (i + 1) * 10,
}));

/** Every ruleset, in the admin's order. */
export async function listRulesets(): Promise<Ruleset[]> {
  const { data, error } = await supabase
    .from('scoring_rulesets')
    .select('id, slug, name, summary, scheme, sort_order')
    .order('sort_order')
    .order('name');
  if (error) throw error;
  return (data ?? []) as Ruleset[];
}

/**
 * The ruleset a pack's game names as its default, or null: an "Any game"
 * pack, a game with no opinion, or a default pointing at a row the list has
 * not got. The list is never empty for callers that fall back to BUNDLED.
 */
export function defaultRuleset(pack: Pick<Pack, 'game_id'>, games: GameOption[], rulesets: Ruleset[]): Ruleset | null {
  const id = games.find(g => g.id === pack.game_id)?.default_ruleset_id;
  return (id && rulesets.find(r => r.id === id)) || null;
}

/** The outcome for a key, or null. */
export const schemeOutcome = (scheme: Scheme, key: string | null | undefined): SchemeOutcome | null =>
  key ? scheme.outcomes.find(o => o.key === key) ?? null : null;

/** The label a key shows as; the key itself when the scheme has lost it. */
export const outcomeLabel = (scheme: Scheme | null, key: string | null | undefined): string =>
  (scheme && schemeOutcome(scheme, key)?.label) || key || '';

/**
 * Keys that mean "I won", for a record column: everything whose opposite is
 * worth less than itself. Draws are their own opposite and so excluded.
 */
export const winningKeys = (scheme: Scheme): string[] =>
  scheme.outcomes.filter(o => (schemeOutcome(scheme, o.opposite)?.points ?? o.points) < o.points).map(o => o.key);

export type MatchStatus = 'pending' | 'reported' | 'confirmed';

/** A match as the editor and the players read it, straight off the table. */
export interface Match {
  id: string;
  pack_id: string;
  segment_id: string | null;
  item_id: string | null;
  table_label: string | null;
  player_a: string;
  /** Null is a bye for player_a. */
  player_b: string | null;
  /** From A's side; B's is the scheme's opposite. Null while pending. */
  outcome_a: string | null;
  outcome_b: string | null;
  game_points_a: number | null;
  game_points_b: number | null;
  status: MatchStatus;
  /** Who reported the result, while it waits for the organiser. */
  reported_by: string | null;
  confirmed_at: string | null;
  /**
   * Who put the match on the board. One of the two players means they
   * arranged it themselves (battlepack_arrange_match); anyone else, or null,
   * means the organiser made it.
   */
  created_by: string | null;
}

/** A match as a READER gets it: handles, and a result only once confirmed. */
export interface PublicMatch extends MatchLike {
  id: string;
  table_label: string | null;
}

/** Every match on a pack, for an editor or a participant. */
export async function listMatches(packId: string): Promise<Match[]> {
  const { data, error } = await supabase
    .from('battlepack_matches')
    .select('id, pack_id, segment_id, item_id, table_label, player_a, player_b, outcome_a, outcome_b, game_points_a, game_points_b, status, reported_by, confirmed_at, created_by')
    .eq('pack_id', packId)
    .order('created_at');
  if (error) throw error;
  return (data ?? []).map(m => ({
    ...m,
    game_points_a: m.game_points_a == null ? null : Number(m.game_points_a),
    game_points_b: m.game_points_b == null ? null : Number(m.game_points_b),
  })) as Match[];
}

/** What the organiser says about one match. Everything optional is "not decided". */
export interface MatchInput {
  roundId: string;
  a: string;
  /** Null for a bye. */
  b: string | null;
  /** From A's side. Null leaves the match pending and removes its scores. */
  outcome?: string | null;
  gpA?: number | null;
  gpB?: number | null;
  tableLabel?: string | null;
  /** Set to edit an existing match; absent to make one. */
  matchId?: string;
}

/**
 * Make, edit or confirm a match as the organiser. With an outcome it is
 * confirmed and its scores written; without, it is a pairing. Confirming a
 * player's report is this with the reported result. Returns the match id.
 */
export async function setMatch(packId: string, input: MatchInput): Promise<string> {
  const { data, error } = await supabase.rpc('battlepack_set_match', {
    pack: packId, round: input.roundId, a: input.a, b: input.b,
    outcome: input.outcome ?? null, gp_a: input.gpA ?? null, gp_b: input.gpB ?? null,
    table_label: input.tableLabel ?? null, match_id: input.matchId ?? null,
  });
  if (error) throw error;
  return data as string;
}

/** Delete a match and the scores it wrote. */
export async function deleteMatch(packId: string, matchId: string): Promise<void> {
  const { error } = await supabase.rpc('battlepack_delete_match', { pack: packId, match_id: matchId });
  if (error) throw error;
}

/**
 * Write a round's pairings in ONE transaction, replacing whatever pending
 * matches it had. Refuses when the round has a reported or confirmed match.
 * `pairs` is what pairRound() returns. Returns how many were written.
 */
export async function setPairings(packId: string, roundId: string, pairs: Pairing[]): Promise<number> {
  const { data, error } = await supabase.rpc('battlepack_set_pairings', { pack: packId, round: roundId, pairs });
  if (error) throw error;
  return Number(data ?? 0);
}

/**
 * Report your own match from the public page, FROM YOUR SIDE: your outcome,
 * your game points, theirs. Sits as reported until an organiser confirms;
 * null outcome withdraws it. A confirmed match RAISES with a message written
 * to be shown. Returns false when signed out.
 */
/** Somebody a going participant may arrange a match against: the going roster minus themselves. */
export interface Opponent {
  user_id: string;
  /** The handle, or a walk-in's name. */
  handle: string;
  /** A walk-in: write the handle without the `@`. */
  guest: boolean;
}

/**
 * Who the signed-in participant may play, on a published event that lets
 * players arrange their own matches. Empty when it does not, or when the
 * caller is not going.
 */
export async function listOpponents(slug: string): Promise<Opponent[]> {
  const { data, error } = await supabase.rpc('battlepack_opponents', { lookup: slug });
  if (error) throw error;
  return (data ?? []) as Opponent[];
}

/**
 * Put a match between the signed-in participant and an opponent onto a
 * round, pending. The result follows through reportMatch. The database
 * refuses it if either player already has a match in that round, and only
 * the organiser can remove it. Returns the match id.
 */
export async function arrangeMatch(slug: string, roundId: string, opponentId: string): Promise<string> {
  const { data, error } = await supabase.rpc('battlepack_arrange_match', {
    lookup: slug, round: roundId, opponent: opponentId,
  });
  if (error) throw error;
  return data as string;
}

export async function reportMatch(
  slug: string, matchId: string, outcome: string | null, gpMine: number | null, gpTheirs: number | null,
): Promise<boolean> {
  const { data, error } = await supabase.rpc('battlepack_report_match', {
    lookup: slug, match_id: matchId, outcome, gp_mine: gpMine, gp_theirs: gpTheirs,
  });
  if (error) throw error;
  return data === true;
}

/**
 * Say you are coming, from the public page — and what you are bringing and
 * which side you are on, when there is something to say.
 *
 * Takes the SLUG and resolves the pack itself, the same narrow door
 * `battlepack_remember_calendar_add` is: the battlepack tables have no grants
 * for anonymous readers, and a caller cannot join a draft or a pack id it
 * guessed. Returns false when signed out, which is the ordinary case on a
 * public page rather than an error.
 *
 * A full team or a locked event RAISES, with a message written to be shown.
 */
export async function joinPack(slug: string, choice?: Partial<Choice>): Promise<boolean> {
  const { data, error } = await supabase.rpc('battlepack_join', {
    lookup:  slug,
    faction: choice?.faction_id ?? null,
    team:    choice?.team_id ?? null,
  });
  if (error) throw error;
  return data === true;
}

/**
 * Change what you are bringing or which side you are on.
 *
 * Refused by the database once the organiser has locked choices; the message
 * says so and is meant to be shown. False means you are not signed up, which
 * the page treats as "join first".
 */
export async function setMyChoice(slug: string, choice: Choice): Promise<boolean> {
  const { data, error } = await supabase.rpc('battlepack_set_choice', {
    lookup:  slug,
    faction: choice.faction_id,
    team:    choice.team_id,
  });
  if (error) throw error;
  return data === true;
}

/**
 * Place somebody as an organiser. Ignores the lock and any team capacity —
 * the organiser is who the lock is for — but a team must still be this
 * pack's and a faction this game's.
 */
export async function setParticipantChoice(packId: string, userId: string, choice: Choice): Promise<void> {
  const { error } = await supabase.rpc('battlepack_set_participant', {
    pack:    packId,
    target:  userId,
    faction: choice.faction_id,
    team:    choice.team_id,
  });
  if (error) throw error;
}

/**
 * Stop being a participant.
 *
 * A plain delete of your own row — there is nothing to resolve and nothing to
 * check beyond it being yours, which the policy already says. The same call an
 * organiser makes to remove somebody, allowed by the other half of that policy.
 *
 * Somebody who paid through us cannot simply be deleted, and a policy refuses
 * by deleting nothing and reporting success. So nothing deleted is looked into:
 * a row still there means it was refused.
 */
export async function leavePack(packId: string, userId: string): Promise<void> {
  const { data, error } = await supabase
    .from('battlepack_participants')
    .delete()
    .eq('pack_id', packId)
    .eq('user_id', userId)
    .select('user_id');
  if (error) throw error;
  if (data && data.length > 0) return;

  const { data: still } = await supabase
    .from('battlepack_participants').select('user_id').eq('pack_id', packId).eq('user_id', userId).maybeSingle();
  if (still) throw new Error('That place has been paid for, so it has to be refunded before it can be given up.');
}

/**
 * Whether the signed-in reader is already coming.
 *
 * Read straight from the table rather than through `battlepack_by_slug`: the
 * policy lets a caller see their OWN row, so this answers for them and reveals
 * nothing about anybody else. A function that returned different data per
 * caller is the kind of thing that later reads as a leak.
 */
export async function myParticipation(packId: string): Promise<MyParticipation | null> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data, error } = await supabase
    .from('battlepack_participants')
    .select('faction_id, team_id, waitlisted, dropped_at')
    .eq('pack_id', packId)
    .eq('user_id', auth.user.id)
    .maybeSingle();
  if (error) throw error;
  return data
    ? { faction_id: data.faction_id, team_id: data.team_id, waitlisted: data.waitlisted === true, dropped: data.dropped_at != null }
    : null;
}

/** The reader's own row: what they said, and whether they are going, waiting or dropped out. */
export interface MyParticipation extends Choice {
  waitlisted: boolean;
  dropped: boolean;
}

/**
 * Move somebody between going and the waitlist, as an organiser.
 *
 * Up ignores the cap — the organiser is who it is for. Down puts them at the
 * back of the queue and moves the next person up.
 */
export async function setParticipantWaitlisted(packId: string, userId: string, waiting: boolean): Promise<void> {
  const { error } = await supabase.rpc('battlepack_set_waitlisted', {
    pack: packId, target: userId, waiting,
  });
  if (error) throw error;
}

/**
 * Mark somebody as dropped out, or put them back.
 *
 * A player may drop themselves; only an editor reinstates. Dropping takes
 * their matches off rounds nobody has played yet and leaves everything
 * else — see 20261206110000.
 */
export async function setParticipantDropped(packId: string, userId: string, dropped: boolean): Promise<void> {
  const { error } = await supabase.rpc('battlepack_set_dropped', {
    pack: packId, target: userId, dropped,
  });
  if (error) throw error;
}

// ── Teams ───────────────────────────────────────────────────────────────────
//
// The sides of ONE event. They belong to the pack, so the policy is simply
// "whoever can edit the pack", and the plain table writes below are enough.
// Readers get them through `battlepack_by_slug`; the editor asks the function
// so the headcounts come with them.

/** The pack's teams with headcounts and members. Empty for anyone who cannot edit it. */
export async function listTeams(packId: string): Promise<Team[]> {
  const { data, error } = await supabase.rpc('battlepack_teams_for_editor', { pack: packId });
  if (error) throw error;
  return (data ?? []) as Team[];
}

export async function addTeam(packId: string, name: string, sortOrder: number): Promise<void> {
  const { error } = await supabase
    .from('battlepack_teams')
    .insert({ pack_id: packId, name: name.trim(), sort_order: sortOrder });
  if (error) throw error;
}

export async function updateTeam(
  id: string, patch: Partial<Pick<Team, 'name' | 'capacity' | 'sort_order'>>,
): Promise<void> {
  const { error } = await supabase.from('battlepack_teams').update(patch).eq('id', id);
  if (error) throw error;
}

/** Members are not deleted with it — their team_id is set null by the foreign key. */
export async function deleteTeam(id: string): Promise<void> {
  const { error } = await supabase.from('battlepack_teams').delete().eq('id', id);
  if (error) throw error;
}

/** Renumber from zero in the order given. */
export async function reorderTeams(teams: Team[]): Promise<void> {
  await Promise.all(teams.map((t, i) =>
    t.sort_order === i ? Promise.resolve() : updateTeam(t.id, { sort_order: i }),
  ));
}

// ── Factions ────────────────────────────────────────────────────────────────

/** A game's faction list, in the order the admin put it. */
export async function listFactions(gameId: string): Promise<Faction[]> {
  const { data, error } = await supabase
    .from('game_factions')
    .select('id, name')
    .eq('game_id', gameId)
    .order('sort_order')
    .order('name');
  if (error) throw error;
  return (data ?? []) as Faction[];
}

/**
 * Add a faction to a game's list, or get the one already there by that name.
 * Open to anyone signed in: the organiser whose list is missing an entry is
 * the person who knows it is missing.
 */
export async function addGameFaction(gameId: string, name: string): Promise<string> {
  const { data, error } = await supabase.rpc('add_game_faction', {
    game: gameId, faction_name: name,
  });
  if (error) throw error;
  return data as string;
}

/** The roster with names on it. Empty for anyone who cannot edit the pack. */
export async function listParticipants(packId: string): Promise<Participant[]> {
  const { data, error } = await supabase.rpc('battlepack_roster', { pack: packId });
  if (error) throw error;
  return (data ?? []) as Participant[];
}

/** Sign somebody up by username — for the person who said yes in the shop. */
export async function addParticipant(packId: string, handle: string): Promise<void> {
  const { error } = await supabase.rpc('battlepack_add_participant', {
    pack: packId,
    target_handle: handle.trim().replace(/^@/, ''),
  });
  if (error) throw error;
}

// ── Walk-ins ─────────────────────────────────────────────────────────────────
//
// A player with no account, named by the organiser. One participant row whose
// key is the guest's id, so every pairing and standing holds — see
// 20261206120000. Editor only, all three.

/**
 * Put a walk-in on the roster, going. The name is trimmed, 1–40 characters,
 * unique in the event ignoring case, and may not be somebody's username;
 * the database says which in a sentence. Returns the guest's key.
 */
export async function addGuest(packId: string, name: string): Promise<string> {
  const { data, error } = await supabase.rpc('battlepack_add_guest', { pack: packId, name: name.trim() });
  if (error) throw error;
  return data as string;
}

/** Change a walk-in's name. The same rules as adding one. */
export async function renameGuest(packId: string, guestId: string, name: string): Promise<void> {
  const { error } = await supabase.rpc('battlepack_rename_guest', { pack: packId, guest: guestId, name: name.trim() });
  if (error) throw error;
}

/**
 * The walk-in turned out to be a user: everything they did becomes that
 * user's. Not on the roster yet, their row is simply re-keyed; already on it,
 * the two rows are MERGED — refused, with a sentence, when both have a
 * result in the same round or they played each other. Returns the user's id.
 */
export async function assignGuest(packId: string, guestId: string, handle: string): Promise<string> {
  const { data, error } = await supabase.rpc('battlepack_assign_guest', {
    pack: packId, guest: guestId, target_handle: handle.trim().replace(/^@/, ''),
  });
  if (error) throw error;
  return data as string;
}

/**
 * The walk-ins on an event, by id. Readable by the editors and by its
 * participants, who already read every match on it — this is how the public
 * page names a walk-in opponent from a match row. Empty for anyone else.
 */
export async function listGuestNames(packId: string): Promise<Record<string, string>> {
  const { data, error } = await supabase.from('battlepack_guests').select('id, name').eq('pack_id', packId);
  if (error) throw error;
  return Object.fromEntries((data ?? []).map(g => [g.id as string, g.name as string]));
}

// ── Event admins ────────────────────────────────────────────────────────────
//
// People named on ONE pack who may edit it, on top of the venue's admins, the
// venue's organisers and the hosting club's — see 20261130010000. The point is
// the event nobody's organisation owns: an individual running something with a
// club, at no venue.
//
// Everything here goes through a SECURITY DEFINER function rather than the
// table, for the same reason the friends system does: the app has no read over
// `user_profiles`, so a username can only be resolved behind the door.

export interface PackAdmin {
  user_id: string;
  handle: string;
  /** Bucket object key, not a URL — resolve with avatarUrl() at render time. */
  avatar_path: string | null;
  added_at: string;
}

/** Who is named on this pack. Empty for anyone who cannot edit it. */
export async function listPackAdmins(packId: string): Promise<PackAdmin[]> {
  const { data, error } = await supabase.rpc('battlepack_admin_list', { pack: packId });
  if (error) throw error;
  return (data ?? []) as PackAdmin[];
}

/**
 * Name someone on this pack, by username.
 *
 * Adding a person who could already edit it through their venue or club is NOT
 * an error — it is how they keep the pack if they later leave that
 * organisation, which is the whole point of naming a person rather than a
 * shop. The database treats a repeat add as a no-op.
 */
export async function addPackAdmin(packId: string, handle: string): Promise<void> {
  const { error } = await supabase.rpc('battlepack_add_admin', {
    pack: packId,
    target_handle: handle.trim().replace(/^@/, ''),
  });
  if (error) throw error;
}

/**
 * Take someone off the list.
 *
 * Only ever removes a row from `battlepack_admins`, so it cannot revoke rights
 * that come from a venue or a club — those do not live in this table.
 */
export async function removePackAdmin(packId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('battlepack_admins')
    .delete()
    .eq('pack_id', packId)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function updatePack(id: string, patch: Partial<Pack>): Promise<void> {
  const { error } = await supabase.from('battlepacks').update(patch).eq('id', id);
  if (error) throw error;
}

/**
 * Delete a pack, and its banner with it.
 *
 * THE ORDER MATTERS AND IS NOT REVERSIBLE. The bucket policy authorises writes
 * through can_edit_battlepack(pack_id), so once the row is gone that returns
 * false for everyone and the object can never be removed through the API again.
 * It has to go first, while there is still a pack to be an admin of.
 *
 * This is a surgical delete — one exact key, read from the row we are about to
 * remove — not a prefix sweep of the folder. And it is best-effort: a pack that
 * survives its own deletion because an image would not delete is the worse
 * outcome, so a failure here leaves an orphan and carries on.
 *
 * The database refuses to delete an event people have paid for, which it can
 * only say after the banner has gone. So the same question is asked first.
 */
export async function deletePack(id: string): Promise<void> {
  const { data: pack } = await supabase
    .from('battlepacks')
    .select('banner_path, starts_on, ends_on')
    .eq('id', id)
    .maybeSingle();

  const { data: orders } = await supabase
    .from('battlepack_orders').select('status')
    .eq('pack_id', id).eq('source', 'stripe').in('status', ['pending', 'paid']);
  const lastDay = pack?.ends_on ?? pack?.starts_on ?? null;
  const over = lastDay != null && lastDay < new Date().toISOString().slice(0, 10);
  if (orders?.some(o => o.status === 'pending' || !over)) {
    throw new Error('People have paid for this event. Refund them before deleting it.');
  }

  await deleteBannerObject(pack?.banner_path);

  const { error } = await supabase.from('battlepacks').delete().eq('id', id);
  if (error) throw error;
}

// ── Banner ───────────────────────────────────────────────────────────────────
//
// `banner_path` holds a bucket object key, not a full URL — the same convention
// as avatars / model_images / battle_images — so the public URL is resolved at
// read time and a project move needs no data migration.

const BANNER_BUCKET = 'pack-banners';

/**
 * Resolve a stored `banner_path` to a public URL. Null for a missing path, so
 * callers can fall through to the game's artwork.
 */
export function bannerUrl(path?: string | null): string | null {
  if (!path) return null;
  return supabase.storage.from(BANNER_BUCKET).getPublicUrl(path).data.publicUrl;
}

/**
 * Upload a cropped banner and return its object key.
 *
 * The key is always '{pack_id}/…' because the bucket policy resolves that first
 * segment through can_edit_battlepack() — which is why the pack row has to exist
 * before this is called, and why the create flow uploads after the insert rather
 * than before it.
 *
 * A fresh filename every time rather than overwriting: it sidesteps CDN caching
 * of a stale image, and the previous object is left alone rather than
 * blind-deleted, per the project's surgical-deletes rule.
 */
export async function uploadPackBanner(packId: string, blob: Blob): Promise<string> {
  const path = `${packId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;

  const { error } = await supabase.storage
    .from(BANNER_BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg', upsert: false });

  if (error) throw error;
  return path;
}

/**
 * Apply a pending banner change from a picker to a pack.
 *
 * The three states mirror BannerPicker's contract exactly:
 *   undefined      → untouched, write nothing
 *   PendingBanner  → upload and point the pack at the new object
 *   null           → clear the columns and fall back to the game artwork
 *
 * Path and ratio are always written together. A path with a stale ratio is
 * worse than no banner: the hero reserves the wrong height and everything below
 * it lands in the wrong place.
 *
 * Clearing only nulls the columns; the object stays in the bucket. Removing a
 * banner is not the same as proving nothing else refers to that file, and the
 * cost of an orphan is a few hundred KB against the cost of deleting something
 * still in use.
 */
export async function savePackBanner(
  packId: string,
  pending: PendingBanner | null | undefined,
): Promise<void> {
  if (pending === undefined) return;

  const { data: current } = await supabase
    .from('battlepacks')
    .select('banner_path')
    .eq('id', packId)
    .maybeSingle();
  const previous = current?.banner_path ?? null;

  if (pending === null) {
    await updatePack(packId, { banner_path: null, banner_aspect: null });
  } else {
    await updatePack(packId, {
      banner_path:   await uploadPackBanner(packId, pending.blob),
      banner_aspect: pending.aspect,
    });
  }

  // Only after the row points somewhere else. Deleting first would leave a
  // window where the column names a file that is already gone, and a failed
  // update would make that permanent.
  await deleteBannerObject(previous);
}

/**
 * Remove one banner object by its exact key.
 *
 * Exact, never a prefix sweep of the pack's folder — a coarse filter is how you
 * delete the banner somebody uploaded thirty seconds ago in another tab.
 * Best-effort by design: a leftover object costs a few hundred KB, and throwing
 * here would fail an operation that has already succeeded.
 */
export async function deleteBannerObject(path: string | null | undefined): Promise<void> {
  if (!path) return;
  try {
    await supabase.storage.from(BANNER_BUCKET).remove([path]);
  } catch { /* orphan left behind, which is the acceptable failure */ }
}

// ── Public read ──────────────────────────────────────────────────────────────

/** Why a slug did not resolve, or that it did. */
/**
 * The public host. HARD-CODED, and not window.location.origin: this is the
 * address an organiser copies into a Facebook post and the one the board
 * puts in a QR code, so it has to be the canonical one even when the editor
 * is open on a preview deployment whose hostname stops resolving the moment
 * that deployment ages out.
 */
export const SITE = 'battlepack.app';
/** A published pack’s page. */
export const publicUrl = (slug: string) => `https://${SITE}/${slug}`;
/** The same pack on the wall — see pages/PackBoard.tsx. */
export const boardUrl = (slug: string) => `${publicUrl(slug)}/board`;

export type PublicPackState = 'published' | 'withdrawn' | 'gone' | 'unknown';

/**
 * A page a club or store has written (Manage Pages in BattlePlan) that an
 * event points at — hobby standards, game aids, how to find us.
 *
 * BY REFERENCE: the event keeps the page's id and nothing else, so the title
 * and the text are always the club's current ones.
 */
export interface LinkedPage {
  id: string;
  title: string;
  slug: string;
  location_slug: string;
  location_name: string;
}

/** Where a linked page lives. Every app routes `/@name/<slug>`. */
export const linkedPageHref = (page: LinkedPage) => `/@${page.location_slug}/${page.slug}`;

/** The page ids kept on the Resources row, beside its items. */
export function readLinkedPageIds(content: unknown): string[] {
  const pages = (content as { pages?: unknown } | null | undefined)?.pages;
  return Array.isArray(pages) ? pages.filter((x): x is string => typeof x === 'string') : [];
}

/** The chosen pages, in the order chosen, less any the database no longer answers. */
export function linkedPages(content: unknown, known: LinkedPage[] | undefined): LinkedPage[] {
  if (!known?.length) return [];
  return readLinkedPageIds(content)
    .map(id => known.find(p => p.id === id))
    .filter((p): p is LinkedPage => Boolean(p));
}

/**
 * The published pages of this event's host club and venue: what its organiser
 * may point the event at. Empty for anyone who cannot edit the pack.
 */
export async function listPageOptions(packId: string): Promise<LinkedPage[]> {
  const { data, error } = await supabase.rpc('battlepack_page_options', { p_pack: packId });
  if (error) throw error;
  return (data as LinkedPage[] | null) ?? [];
}

export interface PublicPack {
  state: PublicPackState;
  /** What the organiser typed, for the canonical URL. */
  display_slug?: string;
  /** Only present when state is 'published'. */
  pack?: Pack;
  game?: GameOption | null;
  venue?: LocationOption | null;
  /**
   * The club running it. Name and icon — a credit line, not a directory
   * entry — plus its @slug (20261214100000) so the name can link to the
   * club's profile page. Null slug from a read older than that migration.
   */
  host?: { id: string; name: string; icon: string | null; slug?: string | null } | null;
  categories?: PackCategoryRow[];
  /** The days or periods the schedule hangs off. See ScheduleSegment. */
  segments?: ScheduleSegment[];
  schedule?: ScheduleItem[];
  /** The creator's display name, for the byline when no club is hosting. */
  creator?: { name: string | null } | null;
  /**
   * How many people have said they are coming.
   *
   * A NUMBER, NEVER THE NAMES. An attendee list on a public page is a list of
   * real people's movements; the roster is visible to whoever can edit the
   * pack and to nobody else.
   */
  going?: number;
  /** How many are on the waitlist, when the event has a cap. */
  waiting?: number;
  /** Places held by people at the checkout right now. They count as taken. */
  held?: number;
  /** Whether a paid event can take money at this moment. */
  payments_ready?: boolean;
  /**
   * The sides, with a headcount each. `members` is filled in only when the
   * organiser has made the teams public. Empty when the event has no teams.
   */
  teams?: Team[];
  /** What a player may say they are bringing. Empty for an "Any game" pack. */
  factions?: Faction[];
  /** The club's or store's pages this event points at, already narrowed to what a reader may see. */
  pages?: LinkedPage[];
  /**
   * CONFIRMED scores, by handle, and only once the organiser has switched the
   * standings on. Empty otherwise. The standings are worked out from these by
   * `standings()`, the same function the editor uses on its own rows.
   */
  scores?: PublicScore[];
  /**
   * The pairings, by handle, behind the same switch as the scores. Results
   * are filled in only once confirmed. Empty otherwise.
   */
  matches?: PublicMatch[];
  /**
   * Who dropped out, by handle, behind the same switch as the scores. The
   * standings grey these rows and list them last — or leave them out when
   * the organiser has `dropped_public` off.
   */
  dropped?: string[];
  /**
   * Which labels in `scores`, `matches`, `teams[].members` and `dropped` are
   * WALK-INS' names rather than handles, so they are drawn without the `@`.
   * Sent when either the standings or the teams are public. See `labelFor`.
   */
  guests?: string[];
}

/**
 * Read a published pack by its slug, as anyone — signed in or not.
 *
 * Goes through `battlepack_by_slug` rather than querying the tables, because
 * anon has no grants on them and deliberately never will: the function is the
 * single, narrow way in, and it cannot be asked for a draft or for a pack by
 * id. See 20260727000100 and 20260802000000.
 *
 * Never throws. A public page that 500s because a lookup failed is worse than
 * one that says it could not find the event.
 */
/** One person going to a public event, as `battlepack_public_roster` lists them. */
export interface PublicRosterRow {
  /** A handle, or a walk-in's name — see `guest` and `playerLabel`. */
  handle: string;
  guest: boolean;
  faction: string | null;
  /** Only once the organiser has made the teams public. */
  team: string | null;
}

/**
 * Who is going, for anyone reading a published event (20261214100000).
 *
 * By slug like every public read; the waitlist and drop-outs are not in it.
 * Public by Chris's decision (2026-12-14) and by username, which is the
 * identity a person chose to be public.
 */
export async function listPublicRoster(slug: string): Promise<PublicRosterRow[]> {
  const { data, error } = await supabase.rpc('battlepack_public_roster', { lookup: slug });
  if (error) throw error;
  return (data ?? []) as PublicRosterRow[];
}

export async function getPublicPack(slug: string): Promise<PublicPack> {
  if (!slug?.trim()) return { state: 'unknown' };
  try {
    const { data, error } = await supabase.rpc('battlepack_by_slug', { lookup: slug.trim() });
    if (error || !data) return { state: 'unknown' };
    return data as PublicPack;
  } catch {
    return { state: 'unknown' };
  }
}

/**
 * Record that the signed-in reader has added this event to their calendar.
 *
 * SILENT, AND ONE-WAY. Nothing shows the attendee that this happened and
 * nothing reads it back to them; the row exists so that if the organiser moves
 * the date or takes the pack down, there is somebody to tell. Their calendar
 * entry is a copy we cannot reach, and a copy nobody corrects is worse than no
 * copy at all.
 *
 * Sends the SLUG and nothing else. `battlepack_remember_calendar_add` resolves
 * the pack itself and snapshots its date, so the client neither chooses which
 * pack is recorded nor what is recorded against it — the same narrow door
 * `battlepack_by_slug` uses, for the same reason.
 *
 * Never throws, and its result is ignored by every caller. It runs after a
 * button whose actual job — handing the user an event — has already succeeded,
 * and a signed-out reader is the ordinary case rather than a failure. Losing a
 * row means one person misses a change email; raising here would break the
 * button for everyone.
 */
export async function rememberCalendarAdd(slug: string): Promise<void> {
  if (!slug?.trim()) return;
  try {
    await supabase.rpc('battlepack_remember_calendar_add', { lookup: slug.trim() });
  } catch { /* bookkeeping, not the feature */ }
}

/**
 * How many people have this pack in their calendar.
 *
 * A COUNT, NEVER THE PEOPLE. It exists so the editor can say "this will email
 * 12 people" before an organiser changes a date — a confirmation that cannot
 * name a number is a vague warning, and a vague warning gets clicked through.
 * Who saved an event stays private; see 20260820020000.
 */
export async function calendarAudienceSize(packId: string): Promise<number> {
  return countViaRpc('battlepack_calendar_audience_size', packId);
}

/**
 * How many people would be emailed if the pack were published as it stands.
 *
 * The narrower question, for the narrower door. Changing a date makes every
 * held date wrong, so the audience size is the right number to warn with there.
 * Publishing is different: a pack that was withdrawn, edited and put back only
 * writes to the people whose date actually moved, which may be none of them —
 * and warning "this emails 40 people" before something that emails nobody is
 * how a warning stops being read.
 */
export async function pendingNotifyCount(packId: string): Promise<number> {
  return countViaRpc('battlepack_pending_notify_count', packId);
}

/**
 * Both counts, with the same failure rule.
 *
 * Zero on any failure — the same answer as "nobody yet", and deliberately so.
 * A failed count must not put a modal in front of an organiser claiming emails
 * will go out when we do not know that they will; the cost of the other
 * direction is a warning that did not appear, which is the cost of not having
 * built this at all.
 */
async function countViaRpc(fn: string, packId: string): Promise<number> {
  if (!packId) return 0;
  try {
    const { data, error } = await supabase.rpc(fn, { pack: packId });
    if (error) return 0;
    return typeof data === 'number' ? data : 0;
  } catch {
    return 0;
  }
}

// ── Link previews ────────────────────────────────────────────────────────────

export interface LinkPreviewData {
  url: string;
  title: string | null;
  description: string | null;
  image_url: string | null;
  favicon_url: string | null;
  site_name: string | null;
  ok: boolean;
}

/**
 * What is on the other end of a link.
 *
 * Goes through the `link-preview` Edge Function because a browser cannot read
 * another origin's HTML — that is exactly what CORS prevents. The function
 * fetches, parses the Open Graph tags and caches the answer, so the second
 * viewer of a pack costs nothing.
 *
 * Returns null rather than throwing. A preview is decoration: if it cannot be
 * had, the link itself still works, and a failed lookup should never be able to
 * take a section of the document down with it.
 */
export async function fetchLinkPreview(url: string): Promise<LinkPreviewData | null> {
  const key = url?.trim();
  if (!key) return null;
  if (linkPreviews.has(key)) return linkPreviews.get(key) ?? null;
  const pending = linkPreviewsInFlight.get(key);
  if (pending) return pending;
  const p = (async () => {
    try {
      const { data, error } = await supabase.functions.invoke('link-preview', { body: { url: key } });
      if (error) return null;
      const preview = data as LinkPreviewData;
      return preview?.ok ? preview : null;
    } catch {
      return null;
    }
  })();
  linkPreviewsInFlight.set(key, p);
  const result = await p;
  linkPreviewsInFlight.delete(key);
  linkPreviews.set(key, result);
  return result;
}

/**
 * Previews already fetched this session, including the ones that came back
 * empty — a dead link asked once is not asked again — and the lookups under
 * way, so two cards for one URL share a request.
 *
 * The point of the cache is `peekLinkPreview`: a card that can read its
 * answer synchronously renders as a card on its first paint, where one that
 * must await renders as a plain link and then jumps into a card. The public
 * page warms it with `prefetchLinkPreviews` as soon as the pack arrives, so
 * the Registration tab's cards are ready before the tab is opened (Chris,
 * 2026-12-14: "they start loading when the tab is clicked").
 */
const linkPreviews = new Map<string, LinkPreviewData | null>();
const linkPreviewsInFlight = new Map<string, Promise<LinkPreviewData | null>>();

/** The cached answer for a URL: the preview, null for "none to be had", undefined for "not asked yet". */
export function peekLinkPreview(url: string): LinkPreviewData | null | undefined {
  const key = url?.trim();
  return key ? linkPreviews.get(key) : null;
}

/** Ask for every link in a pack's category rows at once, and do not wait. */
export function prefetchLinkPreviews(rows: Pick<PackCategoryRow, 'content'>[]): void {
  for (const r of rows) {
    const url = (r.content as { url?: unknown } | null)?.url;
    if (typeof url === 'string' && url.trim()) void fetchLinkPreview(url);
  }
}

// ── Categories ───────────────────────────────────────────────────────────────

/**
 * The pack's category rows, keyed by category key.
 *
 * Remember these are DEVIATIONS from the registry defaults, not membership: a
 * pack with no rows at all still shows every mandatory and default category.
 */
export async function getCategoryRows(packId: string): Promise<Record<string, PackCategoryRow>> {
  const { data, error } = await supabase
    .from('battlepack_categories')
    .select('*')
    .eq('pack_id', packId);
  if (error) throw error;

  return Object.fromEntries(((data ?? []) as PackCategoryRow[]).map(r => [r.category_key, r]));
}

/** Add an optional category, or un-hide one that was removed earlier. */
export async function showCategory(packId: string, key: string): Promise<void> {
  const { error } = await supabase
    .from('battlepack_categories')
    .upsert({ pack_id: packId, category_key: key, hidden: false }, { onConflict: 'pack_id,category_key' });
  if (error) throw error;
}

/**
 * Remove a category from the pack.
 *
 * Hidden, never deleted, and the content is retained — so re-adding brings the
 * organiser's text back rather than silently losing it.
 */
export async function hideCategory(packId: string, key: string): Promise<void> {
  const { error } = await supabase
    .from('battlepack_categories')
    .upsert({ pack_id: packId, category_key: key, hidden: true }, { onConflict: 'pack_id,category_key' });
  if (error) throw error;
}

export async function saveCategoryContent(
  packId: string,
  key: string,
  content: unknown,
): Promise<void> {
  const { error } = await supabase
    .from('battlepack_categories')
    .upsert({ pack_id: packId, category_key: key, hidden: false, content }, { onConflict: 'pack_id,category_key' });
  if (error) throw error;
}

// ── Schedule ─────────────────────────────────────────────────────────────────

/**
 * The pack's days or periods, in order.
 *
 * By `ordinal`, never by date. A segment may have no date yet — a pack is
 * publishable before its dates are agreed — and day two still has to follow
 * day one.
 */
export async function getSegments(packId: string): Promise<ScheduleSegment[]> {
  const { data, error } = await supabase
    .from('battlepack_schedule_segments')
    .select('*')
    .eq('pack_id', packId)
    .order('ordinal');
  if (error) throw error;
  return (data ?? []) as ScheduleSegment[];
}

/**
 * Split a pack's items across its segments, in segment order.
 *
 * Returned as pairs rather than a lookup because the caller always wants both
 * halves together: the segment supplies the clock the items are timed against,
 * and an empty segment is still a day that has to be drawn.
 *
 * An item whose segment is missing from the list is dropped rather than shown
 * under the wrong day — the database makes that impossible (segment_id is NOT
 * NULL with a foreign key), and silently reassigning it would be worse than
 * losing it.
 */
export function groupBySegment(
  segments: ScheduleSegment[],
  items: ScheduleItem[],
): { segment: ScheduleSegment; items: ScheduleItem[] }[] {
  return [...segments]
    .sort((a, b) => a.ordinal - b.ordinal)
    .map(segment => ({
      segment,
      items: items
        .filter(i => i.segment_id === segment.id)
        .sort((a, b) => a.ordinal - b.ordinal),
    }));
}

/**
 * Change one day's dates, times or label.
 *
 * THE PACK'S OWN starts_on / ends_on / starts_at ARE NOT WRITABLE ANY MORE.
 * They are a cache the database recomputes from the segments — writing to them
 * would be undone by the next sync, and silently. This is where a date changes.
 *
 * A trigger notifies everyone holding a calendar entry, so the caller is
 * expected to have asked first; see PackEditor.
 */
export async function updateSegment(
  segmentId: string,
  patch: Partial<Pick<ScheduleSegment, 'starts_on' | 'ends_on' | 'starts_at' | 'ends_at' | 'label'>>,
): Promise<void> {
  const { error } = await supabase
    .from('battlepack_schedule_segments')
    .update(patch)
    .eq('id', segmentId);
  if (error) throw error;
}

/**
 * Add a day to the end of the event.
 *
 * Dated the day after the last one that has a date, because consecutive is what
 * "add a day" means to a tournament organiser far more often than not — and a
 * date they have to correct is less work than a date they have to invent. Times
 * are copied from the previous day for the same reason.
 *
 * Returns the new segment so the caller can select it: adding a day and then
 * having to find it would be two steps where the organiser meant one.
 */
export async function addSegment(
  packId: string,
  after: ScheduleSegment | null,
  shape: ScheduleShape = 'days',
  kind: SegmentKind = 'round',
): Promise<ScheduleSegment> {
  const nextDay = (iso: string | null): string | null => {
    if (!iso) return null;
    const [y, m, d] = iso.split('-').map(Number);
    const t = new Date(Date.UTC(y, m - 1, d + 1));
    return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
  };

  const shiftDays = (iso: string | null, by: number): string | null => {
    if (!iso) return null;
    let out = iso;
    for (let i = 0; i < by; i++) out = nextDay(out)!;
    return out;
  };

  // A DAY follows the day before it.
  //
  // A LEAGUE SEGMENT GETS NO DATES HERE, which is the difference from how this
  // worked before rounds became uniform. Where it lands is not a property of
  // the one in front of it any more — it depends on the round length, on every
  // Event ahead of it, and on the league's own start. `syncLeagueDates` lays
  // the whole sequence out afterwards, and picking a date here would only be a
  // guess for it to overwrite.
  const previousEnd = after?.ends_on ?? after?.starts_on ?? null;
  const startsOn = shape === 'periods'
    ? (kind === 'event' ? nextDay(previousEnd) : null)
    : nextDay(after?.starts_on ?? null);
  const endsOn = shape === 'periods'
    ? (kind === 'event' ? shiftDays(nextDay(previousEnd), 6) : null)
    : null;

  const { data, error } = await supabase
    .from('battlepack_schedule_segments')
    .insert({
      pack_id:   packId,
      ordinal:   (after?.ordinal ?? 0) + 1,
      starts_on: startsOn,
      ends_on:   endsOn,
      // A league keeps no clock, so a period never carries one forward.
      starts_at: shape === 'periods' ? null : after?.starts_at ?? null,
      ends_at:   shape === 'periods' ? null : after?.ends_at ?? null,
      kind,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as ScheduleSegment;
}

/**
 * Remove a day, and everything scheduled inside it.
 *
 * The rounds go with it — the foreign key cascades — which is why the caller
 * asks first when the day has any. There is no way back: unlike hiding a
 * category, this does not keep what was written.
 */
/**
 * Re-date a league's rounds, and write only what moved.
 *
 * Called after ANYTHING that can shift the sequence: the league's start date,
 * the round length, adding or removing a round, moving one, or editing an
 * Event's dates. The layout itself is in [leagues.ts](leagues.ts) — this is the
 * half that talks to the database.
 *
 * Returns the segments as they now are, so a caller can render without a second
 * round trip. The pack's own `ends_on` is NOT written here: it is a cache the
 * envelope trigger recomputes from these rows, so the league's end date follows
 * from the last round moving, which is exactly what "dynamically update the end
 * date" means.
 */
export async function syncLeagueDates(
  segments: ScheduleSegment[],
  startsOn: string | null,
  roundLengthWeeks: number,
): Promise<ScheduleSegment[]> {
  const moves = layOutLeague(segments, startsOn, roundLengthWeeks);
  if (moves.length === 0) return segments;

  // One at a time rather than an upsert: an upsert would need every column of
  // every row, and sending a full segment back is how a stale copy overwrites
  // something else's edit.
  await Promise.all(moves.map(m =>
    supabase
      .from('battlepack_schedule_segments')
      .update({ starts_on: m.starts_on, ends_on: m.ends_on })
      .eq('id', m.id)
      .then(({ error }) => { if (error) throw error; }),
  ));

  return withLeagueDates(segments, startsOn, roundLengthWeeks);
}

export async function deleteSegment(segmentId: string): Promise<void> {
  const { error } = await supabase
    .from('battlepack_schedule_segments')
    .delete()
    .eq('id', segmentId);
  if (error) throw error;
}

/** Renumber days after one is removed, so the sequence has no holes. */
export async function reorderSegments(segments: ScheduleSegment[]): Promise<void> {
  await writeSegmentOrder(segments.map((s, i) => ({ id: s.id, pack_id: s.pack_id, ordinal: i + 1 })));
}

/**
 * Renumber segments in ONE statement, which is the only way it can work.
 *
 * `(pack_id, ordinal)` is unique and DEFERRABLE INITIALLY DEFERRED — deferred
 * to the end of the TRANSACTION. One UPDATE per row through PostgREST is one
 * transaction per row, so swapping rounds 1 and 2 writes ordinal 1 onto a row
 * while another still holds it, violates the constraint, and fails. That is
 * what a swap did: the dates were re-laid for the new order and the order
 * itself never changed, so the names appeared to stay put while everything
 * around them moved. A single upsert is a single transaction, and the moment
 * two rows share a number is never visible — the same shape reorderSchedule
 * has always used for items.
 *
 * `pack_id` rides along because an upsert is an INSERT first and the column
 * is NOT NULL; it never changes.
 */
async function writeSegmentOrder(
  rows: { id: string; pack_id: string; ordinal: number; starts_on?: string | null }[],
): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await supabase
    .from('battlepack_schedule_segments')
    .upsert(rows, { onConflict: 'id' });
  if (error) throw error;
}

/**
 * Move one segment to a new position, and keep the calendar making sense.
 *
 * THE DATES STAY WHERE THEY ARE; THE CONTENT MOVES. Dragging Sunday's
 * timetable above Saturday's means the organiser wants that timetable on the
 * Saturday — not that the event now runs Sunday-then-Saturday, which is not a
 * thing. So for a tournament the dates are gathered in the order they were,
 * and handed back out in the new order. Times go with the content: a day that
 * started at nine still starts at nine wherever it lands.
 *
 * A league needs none of that bookkeeping. Its rounds date themselves from the
 * order, so moving one is a renumber followed by the same layout every other
 * change runs.
 *
 * One function for both the arrow buttons and the drag handles, because two
 * paths to "move a day" that disagreed about what happens to the dates would
 * be the bug that only one of them shows.
 */
export async function moveSegment(
  pack: Pick<Pack, 'schedule_shape' | 'round_length_weeks'>,
  segments: ScheduleSegment[],
  from: number,
  to: number,
): Promise<ScheduleSegment[]> {
  const ordered = [...segments].sort((a, b) => a.ordinal - b.ordinal);
  if (from === to || from < 0 || to < 0 || from >= ordered.length || to >= ordered.length) return ordered;

  const next = [...ordered];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);

  if (pack.schedule_shape === 'periods') {
    // THE LEAGUE STILL STARTS WHEN IT STARTED. The anchor is the old first
    // segment's date, not whichever one lands first now — dragging Round 3 to
    // the top must not shift the whole league forward to Round 3's old date.
    const anchor = ordered[0]?.starts_on ?? null;

    // A dragged Event slots in where it was dropped. Left pinned to its old
    // date, the layout would honour that pin as a deliberate gap and the Event
    // would stay on its old dates with the rounds shuffled around it — which
    // is not what dropping it between two rounds means. It keeps its length;
    // re-pinning it to the anchor (never later than any cursor) is how the
    // layout is told "fall in behind whatever precedes you".
    const settled = next.map((sg, i) => {
      if (sg.id !== moved.id || sg.kind !== 'event' || !anchor) return { ...sg, ordinal: i + 1 };
      const span = sg.starts_on && sg.ends_on && sg.ends_on >= sg.starts_on
        ? daysBetween(sg.starts_on, sg.ends_on)
        : 7;
      return { ...sg, ordinal: i + 1, starts_on: anchor, ends_on: addDays(anchor, span - 1) };
    });

    await reorderSegments(settled);
    return syncLeagueDates(settled, anchor, pack.round_length_weeks || 1);
  }

  // The dates as a column, in the order they were. An undated day keeps a null
  // in that column, so "day two has no date yet" survives the move.
  const dates = ordered.map(sg => sg.starts_on);
  const redated = next.map((sg, i) => ({ ...sg, ordinal: i + 1, starts_on: dates[i] }));

  // Ordinals and dates together, in the one statement — see writeSegmentOrder
  // for why it cannot be one write per row.
  await writeSegmentOrder(redated.map(sg => ({
    id: sg.id, pack_id: sg.pack_id, ordinal: sg.ordinal, starts_on: sg.starts_on,
  })));
  return redated;
}

export async function getSchedule(packId: string): Promise<ScheduleItem[]> {
  const { data, error } = await supabase
    .from('battlepack_schedule_items')
    .select('*')
    .eq('pack_id', packId)
    .order('ordinal');
  if (error) throw error;
  return (data ?? []) as ScheduleItem[];
}

/** Append a round or a break to the end of the day. */
export async function addScheduleItem(
  packId: string,
  kind: ScheduleItem['kind'],
  ordinal: number,
  label?: string,
  durationMinutes?: number,
  segmentId?: string,
): Promise<ScheduleItem> {
  const { data, error } = await supabase
    .from('battlepack_schedule_items')
    .insert({
      pack_id: packId,
      // Omitted means the pack's first day, which a database trigger fills in
      // (20260821010000). Named explicitly once the editor knows which day.
      ...(segmentId ? { segment_id: segmentId } : {}),
      kind,
      ordinal,
      label: label ?? null,
      duration_minutes: durationMinutes ?? (kind === 'round' ? 120 : 10),
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as ScheduleItem;
}

export async function updateScheduleItem(
  id: string,
  patch: Partial<Pick<ScheduleItem, 'label' | 'duration_minutes' | 'kind'>>,
): Promise<void> {
  const { error } = await supabase.from('battlepack_schedule_items').update(patch).eq('id', id);
  if (error) throw error;
}

export async function deleteScheduleItem(id: string): Promise<void> {
  const { error } = await supabase.from('battlepack_schedule_items').delete().eq('id', id);
  if (error) throw error;
}

export interface RoundDefaults {
  /** How many playing rounds the day has. */
  rounds: number;
  /** Minutes per round. */
  roundMinutes: number;
  /** Minutes of break between one round and the next. */
  breakMinutes: number;
}

/**
 * Turn the round defaults into an actual day: rounds with breaks between them.
 *
 * Breaks go BETWEEN rounds, so N rounds produce N-1 breaks — a trailing break
 * after the last round would be the end of the event, not a gap in it.
 *
 * No clock times here: an item knows how long it lasts, and where it lands
 * follows from the pack's start time and everything before it.
 *
 * Returned rather than written so the caller can show the day before committing
 * to it, and so this can be checked without a database.
 */
export function buildSchedule(defaults: RoundDefaults): Omit<ScheduleItem, 'id' | 'pack_id' | 'segment_id'>[] {
  const { rounds, roundMinutes, breakMinutes } = defaults;
  const items: Omit<ScheduleItem, 'id' | 'pack_id' | 'segment_id'>[] = [];

  for (let i = 0; i < rounds; i++) {
    items.push({
      ordinal: items.length,
      kind: 'round',
      label: `Round ${i + 1}`,
      duration_minutes: roundMinutes,
    });

    if (i < rounds - 1 && breakMinutes > 0) {
      items.push({
        ordinal: items.length,
        kind: 'break',
        label: 'Break',
        duration_minutes: breakMinutes,
      });
    }
  }

  return items;
}

/** Write a generated day to a pack. Used by the create flow's round defaults. */
export async function insertSchedule(
  packId: string,
  items: Omit<ScheduleItem, 'id' | 'pack_id' | 'segment_id'>[],
  segmentId?: string,
): Promise<void> {
  if (items.length === 0) return;
  // Omitted leaves it to the bridge trigger, which puts everything on day one.
  // That is right for a single-day pack and wrong for every other day of a
  // multi-day one, which is why the day is named when there is more than one.
  const { error } = await supabase
    .from('battlepack_schedule_items')
    .insert(items.map(i => ({
      ...i,
      pack_id: packId,
      ...(segmentId ? { segment_id: segmentId } : {}),
    })));
  if (error) throw error;
}

/**
 * Renumber the whole day in one go.
 *
 * This is why `battlepack_schedule_items_pack_ordinal_key` is DEFERRABLE.
 * Moving item 3 above item 2 means two rows briefly hold the same ordinal, and
 * an immediate unique constraint would reject the batch halfway through. With
 * the check deferred to the end of the transaction, the intermediate collision
 * never matters — and PostgREST sends a multi-row upsert as one transaction, so
 * there is no shuffling through temporary ordinals.
 */
export async function reorderSchedule(items: ScheduleItem[]): Promise<void> {
  const rows = items.map((item, i) => ({
    id: item.id,
    pack_id: item.pack_id,
    kind: item.kind,
    ordinal: i,
  }));
  const { error } = await supabase
    .from('battlepack_schedule_items')
    .upsert(rows, { onConflict: 'id' });
  if (error) throw error;
}

// ── Slugs ────────────────────────────────────────────────────────────────────

/**
 * Whether a slug can still be claimed.
 *
 * Advisory only — two organisers publishing the same slug at the same moment
 * would both see "available" here. The primary key on battlepack_slugs is what
 * actually decides, and the loser gets an error on publish.
 */
export async function isSlugAvailable(candidate: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('battlepack_slug_available', { candidate });
  if (error) throw error;
  return data === true;
}

/**
 * Publish a pack, claiming its slug the first time.
 *
 * The slug is only sent when the pack does not already have one. It is
 * immutable in the database once set, so re-publishing something that was
 * withdrawn must not try to write it again — the trigger would reject the
 * update even if the value were identical in spirit, and there is nothing to
 * gain from asking.
 *
 * Whether the pack is complete enough to publish is decided by the registry,
 * not here: the database has no idea what a required field is.
 */
export async function publishPack(pack: Pack, slug?: string): Promise<void> {
  const patch: Partial<Pack> = { status: 'published' };
  if (!pack.slug) {
    if (!slug?.trim()) throw new Error('A pack needs a URL before it can be published.');
    patch.slug = slug.trim();
  }
  await updatePack(pack.id, patch);
}

/**
 * Withdraw a published pack.
 *
 * The slug stays with it. An unpublished pack's URL serves a tombstone rather
 * than a 404, and it can never be claimed by anything else — that is what makes
 * unpublishing safe to undo.
 */
export async function unpublishPack(packId: string): Promise<void> {
  await updatePack(packId, { status: 'unpublished' });
}

/**
 * Suggest slugs from the event name.
 *
 * Deliberately simple. The one cheap improvement worth having is a second
 * candidate with the venue name stripped, since a league called "Gaming Arena
 * Season 6 League" held at Gaming Arena should be able to offer
 * `season-6-league`. Anything cleverer — initialisms like `GA-6` — cannot be
 * produced reliably and generates nonsense on most names. The field is freely
 * editable, and that is what covers the rest.
 */
export function suggestSlugs(name: string, venueName?: string | null): string[] {
  const slugify = (s: string) =>
    s.trim().toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

  const base = slugify(name);
  const out  = base ? [base] : [];

  if (venueName) {
    const stripped = slugify(name.replace(new RegExp(venueName, 'ig'), ''));
    if (stripped && stripped !== base) out.push(stripped);
  }
  return out;
}
