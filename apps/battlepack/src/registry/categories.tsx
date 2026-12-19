/**
 * categories.tsx — CATEGORY_REGISTRY, the catalogue a pack is built from.
 *
 * A pack is assembled from categories. Each one is a section of the document,
 * an entry in the left nav, and a form in the right panel. Organisers draw from
 * this fixed catalogue and cannot define their own — the middle path between a
 * rigid schema and a page builder, and what lets every category have a bespoke
 * form with hand-written helper copy.
 *
 * WHY THIS IS TYPESCRIPT AND NOT A DATABASE TABLE
 * A database catalogue would only pay off with a generic form renderer driven
 * by a stored field schema, and that is explicitly not wanted: Event Basics has
 * hand-written hint text under each field, Rounds & Breaks is an ordered list of
 * typed rows. A form component per category is being written either way, so a
 * table would be a second source of truth to keep in sync — and adding a
 * category would need a migration AND a deploy instead of just a deploy.
 *
 * Move it into the database only if organisers ever need to define their own
 * categories. That is a long way off.
 *
 * TWO INDEPENDENT AXES
 * Categories vary by SCOPE (universal vs game-specific) and by REQUIREMENT
 * (mandatory / default / optional). Those are separate attributes on one
 * registry rather than three separate mechanisms, because the tiers differed
 * only along those two axes.
 *
 * `requirement` is three-valued on purpose. "Always present" and "present
 * unless removed" are genuinely different: Registration wants to exist on every
 * new pack but still be removable for a walk-up event; the event's name does
 * not. Mandatory is the tier that cannot be hidden, which is what stops a
 * half-completed category being hidden out of the publish check.
 *
 * MANDATORY MEANS SOMETHING DIFFERENT PER LEVEL
 * A category is mandatory (it cannot be removed from the pack). A FIELD inside
 * a category is required (it must be filled in for the category to count as
 * complete). "Event Basics" is a mandatory category; the event's name is a
 * required field within it. Do not let those two words merge.
 */

import type { ComponentType, ReactNode } from 'react';
import {
  Bookmark, Clipboard, FileText, Folder, InfoCircle, ListCheck, MapPin,
  Notebook, QuestionCircle, Star, Trophy, UserPlusRounded, UsersGroupRounded,
} from '@battleplans/ui';
import type {
  Faction, GameOption, LocationOption, Pack, PackCategoryRow, PackTimeline, Ruleset, ScheduleItem, ScheduleSegment, Team,
} from '../lib/packs';
import SectionForm from '../components/forms/SectionForm';
import ChecklistSectionForm, { readChecklist } from '../components/forms/ChecklistSectionForm';
import FaqSectionForm, { readFaq } from '../components/forms/FaqSectionForm';
import TitledListForm, { readTitledList, titledListFilled } from '../components/forms/TitledListForm';
import EventBasicsForm from '../components/forms/EventBasicsForm';
import HostLocationForm from '../components/forms/HostLocationForm';
import RegistrationForm from '../components/forms/RegistrationForm';
import RoundsBreaksForm from '../components/forms/RoundsBreaksForm';
import TeamsForm from '../components/forms/TeamsForm';
import ScoringForm from '../components/forms/ScoringForm';
import PairingsForm from '../components/forms/PairingsForm';
import { linkedPages, scoringRounds } from '../lib/packs';
import type { LinkedPage } from '../lib/packs';
import { canTakePayment } from '../lib/payments';
import type { PaymentSetup } from '../lib/payments';

// ── Types ────────────────────────────────────────────────────────────────────

/**
 * Which centre tab a category renders under.
 *
 * The design has a left nav (Event Basics / Event Timeline / Rounds & Breaks)
 * and a centre button group (Event Format / Registration / FAQ). Those are
 * different axes and were never going to line up on their own. Each registry
 * entry naming its own tab settles it: clicking a category switches the centre
 * tab if it needs to, then scrolls.
 */
export type CategoryTab = 'format' | 'registration' | 'results' | 'faq';

/**
 * Where a category's content lives. Categories differ enough that one storage
 * shape would be wrong for most of them.
 *
 *   core     — real typed columns on `battlepacks`
 *   schedule — rows in `battlepack_schedule_items`
 *   section  — the `content` jsonb on `battlepack_categories`
 */
export type CategoryStorage = 'core' | 'schedule' | 'section';

/** Whether a category is always present, present-unless-removed, or opt-in. */
export type CategoryRequirement = 'mandatory' | 'default' | 'optional';

/** Everything a category's form and completeness check can see. */
export interface CategoryContext {
  pack: Pack;
  /** Rows from battlepack_categories, keyed by category key. Deviations only. */
  rows: Record<string, PackCategoryRow>;
  /** Rounds & Breaks, already ordered. */
  schedule: ScheduleItem[];
  /**
   * The days or periods the schedule hangs off. Always at least one — the
   * database guarantees it, so no form has to handle a pack with no days.
   */
  segments: ScheduleSegment[];
  /**
   * The lookups the editor has already loaded. They live on the context rather
   * than being fetched per form because more than one category needs them —
   * Event Basics picks the venue, Key Info renders its address — and a fetch
   * inside each form would mean the same two queries several times over.
   */
  games: GameOption[];
  /**
   * The venues this user can run events at — NOT every venue. A club-run pack
   * may be held anywhere (2026-12-14), so the venue it names need not be here;
   * what this list still answers is "can I hold tables there" and "may the host
   * be cleared without handing the pack to the venue".
   */
  venues: LocationOption[];
  /**
   * The pack's venue, resolved by the editor even when it is not in `venues`.
   * Optional: the gallery leaves it out and forms fall back to `venues`.
   */
  venue?: LocationOption | null;
  /**
   * The event's sides, with headcounts. Empty for a pack without teams. On the
   * context for the same reason the lookups are: the Teams form edits them,
   * the document renders them, and the completeness check counts them.
   */
  teams: Team[];
  /**
   * The game's faction list, for the roster's pickers. Empty for an "Any
   * game" pack, or a game nobody has written a list for. Loaded once by the
   * editor for the same reason the lookups are.
   */
  factions: Faction[];
  /**
   * Every scoring ruleset, for the Scheme chips and for starting a Matches
   * event from the game's default. Loaded once by the editor; the bundled
   * copies when the table cannot be read, so the chips are never missing.
   */
  rulesets: Ruleset[];
  /**
   * The published pages of the host club and the venue, for the Resources
   * picker and the rows it adds to the document. Optional: empty or absent
   * means there is nothing to pick, and the picker is not drawn.
   */
  pages?: LinkedPage[];
  /**
   * Everyone with a match on the board, by user id. Optional: only the
   * roster reads it, to say what removing or dropping somebody will do to
   * the results. Absent in the gallery and anywhere else that has no board.
   */
  played?: Set<string>;
  /**
   * Who this event's money would go to and whether they can take it. Absent
   * while unknown, and for a reader who may not ask: the Registration form
   * then offers no payment choices at all.
   */
  payment?: PaymentSetup | null;
}

export interface CategoryFormProps extends CategoryContext {
  /**
   * Which category this form is rendering for. The registry maps key → Form and
   * not the other way round, so a form that serves more than one category (the
   * placeholder today, a generic section editor later) has no other way to know.
   */
  categoryKey: string;
  /**
   * Persist a partial change to the pack row. Only `core`-storage categories
   * use this — schedule and section categories write to their own tables and
   * then call `reload`.
   */
  onChange: (patch: Record<string, unknown>) => void;
  /**
   * Persist a change to the event's FIRST day.
   *
   * Dates and times live on a segment, not on the pack — `pack.starts_on` and
   * friends are a cache the database recomputes, so writing to them through
   * `onChange` would be silently undone. Separate from `onChange` because the
   * two write to different tables and only this one can email people.
   */
  onSegmentChange: (patch: Partial<ScheduleSegment>) => void;
  /**
   * Change what KIND of event this is.
   *
   * The only control that changes the pack's shape rather than its contents,
   * and the only one that can destroy days — so the editor owns it, asks before
   * anything is lost, and does the several writes it takes in one place.
   */
  onTypeChange: (next: PackTimeline) => void;
  /**
   * Which day or round the editor wants open, when it has an opinion.
   *
   * Set when the organiser clicks a row in the document: the Schedule panel
   * should open on THAT day, not on whichever it was last showing. Null means
   * no opinion, and the form keeps its own selection. Only the Schedule form
   * reads it; every other form ignores it.
   *
   * AN OBJECT, NOT A BARE ID, and a new one per click. The form reacts to the
   * value changing — so a bare id would go quiet the second time the same row
   * is clicked, which matters the moment the organiser has picked a different
   * day from the chips in between. A fresh object is a fresh request.
   */
  focusSegment?: { id: string } | null;
  /**
   * Re-read the pack's data from the database.
   *
   * Forms that write outside the pack row do their own writes (they know their
   * own shape far better than the editor does) and then ask for a refresh, so
   * the document and the left-nav badges catch up.
   */
  reload: () => Promise<void>;
}

export interface CategoryDefinition {
  /** Stable key. Written to battlepack_categories.category_key, so never rename. */
  key: string;
  /** Left-nav text and document heading. */
  label: string;
  /** Which centre tab this renders under. */
  tab: CategoryTab;
  /** Always present, present-unless-removed, or opt-in. */
  requirement: CategoryRequirement;
  /**
   * null = universal, a game id = that game only.
   *
   * Game-specific categories are supported by the model but ship with an EMPTY
   * set — there is no real example yet. The mechanism costs nothing to carry;
   * inventing a category to justify it would. They resolve exactly once, at
   * creation, which is what makes them cheap: the game is fixed from then on,
   * so they never need reconciling.
   */
  gameId: string | null;
  storage: CategoryStorage;
  /** Default sort weight. Organiser reordering is deferred past V1. */
  order: number;
  /** 24px icon for the left-nav row. */
  icon: ReactNode;
  /** Right-panel form. */
  Form: ComponentType<CategoryFormProps>;
  /**
   * Hand-written guidance shown above the form, and the editor's placeholder.
   *
   * These are the reason the registry is TypeScript and not a table: several
   * categories share one form component and differ only in what they tell the
   * organiser to write. A generic renderer would have to fetch this from
   * somewhere, and there would be nowhere sensible to put it.
   */
  formHint?: string;
  placeholder?: string;
  /**
   * What one entry is called, for a list category — "prize", "resource".
   *
   * Drives the Add button and the remove button's screen-reader label, so a
   * list says "Add Prize" rather than the generic "Add Item" that would have
   * every list category sounding like the same one.
   */
  itemNoun?: string;
  /**
   * Heading the DOCUMENT uses, when it differs from the left nav's.
   *
   * "Event Basics" names the form you fill in; "About" names the paragraph it
   * produces. The nav is a list of jobs and the document is a thing people
   * read, so they do not always want the same word.
   */
  documentLabel?: string;
  /**
   * Sections sharing a row id sit side by side, stacking below md.
   *
   * Pairing is a property of the document's layout, not of either category, so
   * it lives here rather than one of them knowing about the other. A row with
   * only one visible member simply renders full width — which is what happens
   * the moment the organiser removes its partner.
   */
  row?: string;
  /** Show a URL field alongside the prose, stored as `content.url`. */
  hasUrl?: boolean;
  /**
   * A category that FOLLOWS another rather than being chosen.
   *
   * Pairings exists exactly when Scoring is visible and the pack scores
   * matches: nobody adds it, nobody removes it, no row is written for it.
   * `dependsOn` names the category it rides on; `visibleWhen` is the state
   * of the pack that brings it out. Both renderers ask the same question, so
   * the editor and the public page agree about whether the section exists.
   */
  dependsOn?: string;
  visibleWhen?: (pack: Pack) => boolean;
  /**
   * Owns the rule for whether every REQUIRED FIELD in this category is filled.
   * Drives the COMPLETE badge in the left nav and gates publishing.
   */
  isComplete: (ctx: CategoryContext) => boolean;
}

// ── Tabs ─────────────────────────────────────────────────────────────────────

export const CATEGORY_TABS: { id: CategoryTab; label: string; icon: ReactNode }[] = [
  { id: 'format',       label: 'Event Format', icon: <InfoCircle className="w-4 h-4" /> },
  { id: 'registration', label: 'Registration & Schedule', icon: <UserPlusRounded className="w-4 h-4" /> },
  // Only ever present when the Scoring category is: tabs with nothing under
  // them are dropped by both renderers.
  { id: 'results',      label: 'Results',       icon: <Trophy className="w-4 h-4" /> },
  { id: 'faq',          label: 'FAQ',           icon: <Notebook className="w-4 h-4" /> },
];

/**
 * What a tab is called for THIS pack.
 *
 * The middle tab holds two different things — how to get in, and how the day
 * runs — and a pack with only one of them should not be labelled with both.
 * "Registration & Schedule" over a lone timetable promises something the tab
 * does not have. So the label follows what is actually under it: Schedule is
 * the timetable, everything else on the tab is registration.
 */
export function tabLabel(tab: CategoryTab, visible: CategoryDefinition[]): string {
  const base = CATEGORY_TABS.find(t => t.id === tab)?.label ?? tab;
  if (tab !== 'registration') return base;
  const inTab    = visible.filter(c => c.tab === 'registration');
  const schedule = inTab.some(c => c.key === 'rounds-breaks');
  const signup   = inTab.some(c => c.key !== 'rounds-breaks');
  if (schedule && signup) return 'Registration & Schedule';
  if (schedule) return 'Schedule';
  return 'Registration';
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** True when a `section` category's jsonb has a non-empty value at `field`. */
const sectionFilled = (key: string, field: string) => (ctx: CategoryContext) => {
  const content = ctx.rows[key]?.content as Record<string, unknown> | null | undefined;
  const value   = content?.[field];
  return typeof value === 'string' ? value.trim().length > 0 : value != null;
};

// ── The catalogue ────────────────────────────────────────────────────────────

export const CATEGORY_REGISTRY: CategoryDefinition[] = [
  {
    key: 'event-basics',
    label: 'Event Basics',
    tab: 'format',
    requirement: 'mandatory',
    gameId: null,
    storage: 'core',
    order: 10,
    icon: <FileText className="w-6 h-6" />,
    documentLabel: 'About',
    Form: EventBasicsForm,
    // The name is the only genuinely required field. The game is set at
    // creation and cannot be absent; the description is optional.
    isComplete: ({ pack }) => pack.name.trim().length > 0,
  },
  {
    key: 'host-location',
    label: 'Host & Location',
    tab: 'format',
    // Mandatory for the same reason Event Basics is: every pack has an answer
    // to "whose event is this and where" even when the answer is "mine, and
    // nowhere in particular", and hiding the question would hide the one
    // place that answer can be changed.
    requirement: 'mandatory',
    gameId: null,
    storage: 'core',
    // Straight after Event Basics, which it was split out of: who and where
    // are the next things after what.
    order: 12,
    icon: <MapPin className="w-6 h-6" />,
    Form: HostLocationForm,
    // NO SECTION OF ITS OWN. What this category edits is read back by Key
    // Info, which About already pairs with — a second "Where" block under it
    // would say the venue twice. Both document renderers skip this key and
    // point Key Info's tap at it instead; see sectionsFor in PackEditor.
    // Always complete: a pack with no venue and no club is a legal shape.
    isComplete: () => true,
  },
  {
    key: 'rounds-breaks',
    label: 'Schedule',
    // Sits with Registration rather than with Event Format: when the day runs
    // is the same question as how to get into it, and the format tab is about
    // what kind of event it is.
    tab: 'registration',
    requirement: 'default',
    gameId: null,
    storage: 'schedule',
    // After Tickets (60) and Registration (70), before Prizes (80). You decide
    // whether to come before you care what time Round 3 starts, and `order` is
    // the single sequence behind both the tab and the left nav — so moving it
    // here moves it in both.
    order: 75,
    icon: <ListCheck className="w-6 h-6" />,
    // Default rather than mandatory because a narrative or campaign event may
    // genuinely have no rounds — which is exactly why visibility has to live on
    // battlepack_categories and not on a content row this category doesn't own.
    // A league has no items at all — its rounds ARE the periods of time — so
    // asking for schedule rows would make one impossible to publish. It is
    // complete once its rounds are dated.
    isComplete: ({ pack, schedule, segments }) => pack.schedule_shape === 'periods'
      ? segments.some(s => s.starts_on)
      : schedule.length > 0,
    Form: RoundsBreaksForm,
  },
  {
    key: 'what-to-bring',
    label: "What you'll need to play",
    tab: 'format',
    requirement: 'optional',
    gameId: null,
    storage: 'section',
    order: 30,
    icon: <Clipboard className="w-6 h-6" />,
    isComplete: ctx => readChecklist(ctx.rows['what-to-bring']?.content).some(i => i.text.trim()),
    Form: ChecklistSectionForm,
    formHint: "What a player has to turn up with. Dice, tape, tokens, printed lists — the things people forget.",
    placeholder: "e.g. Dice, measuring tape, and something to score with.",
  },
  {
    key: 'registration',
    label: 'Registration',
    tab: 'registration',
    requirement: 'optional',
    gameId: null,
    // The prose and the link are section content; the MODE is a column on the
    // pack, which the create flow sets and this category's form changes. The
    // roster lives in the form too — who is coming is part of registration,
    // not of publishing.
    storage: 'section',
    order: 70,
    icon: <UserPlusRounded className="w-6 h-6" />,
    row: 'signup',
    hasUrl: true,
    // Link out: something written, a blurb or the link itself — the old rule.
    // On BattlePack: nothing to write, the page does the asking. A visible
    // category with no mode chosen is the half-answer the publish check
    // should catch; the create flow never produces one, Add Category can.
    // A paid event is not finished until it can actually take the money.
    isComplete: ({ pack, rows, payment }) => (pack.registration_mode === 'battlepack'
        && (pack.payment_mode === 'native' ? canTakePayment(pack, payment)
          : pack.payment_mode === 'link' ? !!pack.payment_url
          : true))
      || (pack.registration_mode === 'link'
          && (sectionFilled('registration', 'body')({ pack, rows } as CategoryContext)
              || sectionFilled('registration', 'url')({ pack, rows } as CategoryContext))),
    Form: RegistrationForm,
    formHint: "How people get into the event. Link out to wherever registration happens, or take sign-ups right here.",
    placeholder: "e.g. Register on Best Coast Pairings at the link below.",
  },
  {
    key: 'teams',
    label: 'Teams',
    // With Registration: which side you are on is part of signing up, not
    // part of what kind of event it is.
    tab: 'registration',
    requirement: 'optional',
    gameId: null,
    // The mode and the two switches are columns on the pack; the teams
    // themselves are rows in battlepack_teams, which the form writes directly
    // and then reloads, the way the Schedule form does.
    storage: 'core',
    // Between Registration (70) and Schedule (75): you pick a side as part of
    // signing up, before you care what time round one starts.
    order: 72,
    icon: <UsersGroupRounded className="w-6 h-6" />,
    Form: TeamsForm,
    // Adding Teams and then naming none is a half-answer the publish check
    // should catch; an event without sides should not have the category at
    // all. Two is the smallest number that makes a side a side.
    isComplete: ({ pack, teams }) => pack.team_mode !== 'none' && teams.length >= 2,
  },
  {
    key: 'tickets',
    label: 'Tickets',
    tab: 'registration',
    requirement: 'optional',
    gameId: null,
    storage: 'section',
    order: 60,
    icon: <Bookmark className="w-6 h-6" />,
    row: 'signup',
    hasUrl: true,
    isComplete: sectionFilled('tickets', 'body'),
    Form: SectionForm,
    formHint: "Price, where to buy, and any refund or transfer rules.",
    placeholder: "e.g. Tickets are 40 dollars on the venue website.",
  },
  {
    key: 'prizes',
    label: 'Prizes',
    tab: 'format',
    requirement: 'optional',
    gameId: null,
    storage: 'section',
    order: 80,
    icon: <Star className="w-6 h-6" />,
    isComplete: ctx => titledListFilled(readTitledList(ctx.rows['prizes']?.content)),
    Form: TitledListForm,
    itemNoun: 'prize',
    formHint: "What is on offer and how it is decided. Say if it depends on ticket sales.",
    placeholder: "e.g. Best General",
  },
  {
    key: 'resources',
    label: 'Resources',
    tab: 'format',
    requirement: 'optional',
    gameId: null,
    storage: 'section',
    order: 85,
    icon: <Folder className="w-6 h-6" />,
    // A linked page is a resource: a pack that points at the club's hobby
    // standards and lists nothing else has said what there is to read.
    isComplete: ctx => titledListFilled(readTitledList(ctx.rows['resources']?.content))
      || linkedPages(ctx.rows['resources']?.content, ctx.pages).length > 0,
    Form: TitledListForm,
    hasUrl: true,
    itemNoun: 'resource',
    formHint: "Anything a player should read beforehand — the mission pack, an FAQ, a scoring sheet.",
    placeholder: "e.g. Mission Pack",
  },
  {
    key: 'faq',
    label: 'FAQ',
    tab: 'faq',
    requirement: 'optional',
    gameId: null,
    storage: 'section',
    order: 90,
    icon: <QuestionCircle className="w-6 h-6" />,
    isComplete: ctx => readFaq(ctx.rows['faq']?.content).some(i => i.question.trim()),
    Form: FaqSectionForm,
    formHint: "The questions you answer over and over in the group chat. Write them here once.",
    placeholder: "e.g. Can I proxy? Yes, as long as it is clearly the right size.",
  },
  {
    key: 'scoring',
    label: 'Scoring',
    documentLabel: 'Standings',
    // Its own tab. Results are read after the event, by people who already
    // know how to register and when round one was.
    tab: 'results',
    requirement: 'optional',
    gameId: null,
    // The switch is a column on the pack; the scores are rows in
    // battlepack_scores, which the form writes and then reloads.
    storage: 'core',
    order: 95,
    icon: <Trophy className="w-6 h-6" />,
    Form: ScoringForm,
    formHint: "Points per player per round, or matches with a scheme of your own. Players can report their own from the event page; nothing counts until you confirm it.",
    // Scoring is complete when there is something to score. An event with no
    // rounds in its schedule has nowhere to put a number, and the badge says
    // so rather than letting the category sit green and empty.
    isComplete: ({ pack, segments, schedule }) => scoringRounds(pack, segments, schedule).length > 0,
  },
  {
    key: 'pairings',
    label: 'Pairings',
    // With Scoring, which it is the other half of: who played whom is read
    // beside the table it produces.
    tab: 'results',
    // Optional in name only — see dependsOn. Never offered by Add Category,
    // never removable; it appears when the event scores matches and goes
    // when it stops.
    requirement: 'optional',
    gameId: null,
    // The matches are rows in battlepack_matches, which the form writes and
    // then reloads; the cut is two columns on the pack.
    storage: 'core',
    // Straight after Scoring in the nav and on the Results tab.
    order: 96,
    icon: <UsersGroupRounded className="w-6 h-6" />,
    dependsOn: 'scoring',
    visibleWhen: pack => pack.scoring_scheme != null,
    Form: props => <PairingsForm {...props} part="pairings" />,
    formHint: "Who plays whom each round. Pair a round from the standings, or seat people by hand; click a result to confirm it.",
    // Pairings follow Scoring's completeness: there is nothing to pair without rounds.
    isComplete: ({ pack, segments, schedule }) => scoringRounds(pack, segments, schedule).length > 0,
  },
];

export const CATEGORY_BY_KEY: Record<string, CategoryDefinition> =
  Object.fromEntries(CATEGORY_REGISTRY.map(c => [c.key, c]));

// ── Presence ─────────────────────────────────────────────────────────────────

/**
 * Which categories this pack currently shows, in order.
 *
 * Presence is COMPUTED, not stored. battlepack_categories holds only the rows
 * where a pack departs from these defaults, so `mandatory` and `default` are
 * present, `optional` is absent, and a row overrides that. The alternative —
 * seeding membership at creation — would mean a backfill migration across every
 * existing pack each time this file gains a category, which for a registry that
 * changes often is a recurring tax for no benefit.
 *
 * Mandatory categories ignore `hidden` entirely: that is the whole point of the
 * tier, and it is what stops a half-filled category being hidden out of the
 * publish check with no visible cause.
 */
export function visibleCategories(
  gameId: string | null,
  rows: Record<string, PackCategoryRow>,
  /**
   * The pack, for categories that follow its state (`visibleWhen`). Optional
   * because the Add Category picker has no interest in them; without it a
   * dependent category is never shown.
   */
  pack?: Pick<Pack, 'scoring_scheme'> | null,
): CategoryDefinition[] {
  const chosen = CATEGORY_REGISTRY
    .filter(c => c.gameId === null || c.gameId === gameId)
    .filter(c => !c.dependsOn)
    .filter(c => {
      if (c.requirement === 'mandatory') return true;
      const row = rows[c.key];
      if (row) return !row.hidden;
      return c.requirement === 'default';
    });
  // A dependent category rides on another: present when that one is, and
  // the pack is in the state that brings it out. Rows are ignored for it —
  // nothing writes one, and a stray one must not be able to hide it.
  const present = new Set(chosen.map(c => c.key));
  const following = CATEGORY_REGISTRY.filter(c =>
    c.dependsOn && present.has(c.dependsOn) && (c.gameId === null || c.gameId === gameId)
    && !!pack && (c.visibleWhen?.(pack as Pack) ?? true));
  return [...chosen, ...following]
    .sort((a, b) => (rows[a.key]?.sort_order ?? a.order) - (rows[b.key]?.sort_order ?? b.order));
}

/**
 * Categories the organiser could still add, for the Add Category picker.
 *
 * `hasContent` is why the picker needs this shape rather than a plain list:
 * hiding a category retains its content, so re-adding one can silently
 * resurface text the organiser has forgotten about. The picker should say so.
 */
export function addableCategories(
  gameId: string | null,
  rows: Record<string, PackCategoryRow>,
): { category: CategoryDefinition; hasContent: boolean }[] {
  const visible = new Set(visibleCategories(gameId, rows).map(c => c.key));
  return CATEGORY_REGISTRY
    // A dependent category is never picked by hand — it comes with its parent.
    .filter(c => (c.gameId === null || c.gameId === gameId) && !visible.has(c.key) && !c.dependsOn)
    .map(c => ({ category: c, hasContent: rows[c.key]?.content != null }));
}

/**
 * Whether the pack may be published.
 *
 * Every mandatory category, plus every added, non-hidden optional one, must be
 * complete. Adding an optional category is opting in to finishing it — if the
 * organiser does not want to, they hide it. Hidden categories are excluded
 * precisely so a half-filled one cannot block publishing forever with nothing
 * on screen to explain why.
 */
export function incompleteCategories(ctx: CategoryContext): CategoryDefinition[] {
  return visibleCategories(ctx.pack.game_id, ctx.rows, ctx.pack).filter(c => !c.isComplete(ctx));
}
