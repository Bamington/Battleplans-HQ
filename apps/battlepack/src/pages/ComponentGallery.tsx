/**
 * ComponentGallery.tsx — BattlePack Component Gallery (apps/battlepack)
 *
 * A living reference for every UI component in the app.
 * This page is a development tool only — not a screen users will see.
 *
 * HOW IT IS PUT TOGETHER:
 * The chrome (<GalleryShell>) and every demo for a shared @battleplans/ui
 * component (<SharedGallerySections>) live in packages/ui, so all four apps
 * show the same thing. This file only holds the sections for components that
 * live in apps/battlepack/src/components.
 *
 * ADDING A COMPONENT: when you create a component in this app, add a
 * <GallerySection> for it below showing every meaningful variant and state, and
 * add it to a page in LOCAL_PAGES — a section on no page is not shown at all. If the component belongs in packages/ui
 * instead, add its demo to packages/ui/src/gallery/SharedSections.tsx.
 *
 * The three-column editor chrome BattlePack is built on (BuilderShell /
 * ListPanel / EditorPanel) is shared, so its demos are in the shared sections
 * above rather than here.
 *
 * Navigate to this page at: http://localhost:5177/gallery
 */

import { useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  GalleryShell,
  GallerySection,
  GalleryNote,
  SharedGallerySections,
  SHARED_GALLERY_PAGES,
  AddCircle,
  Button,
  Callout,
  Calendar,
  FileText,
  GAME_BANNERS,
  GAME_ICONS,
  Gallery,
  MarkdownBody,
  ListCheck,
  Trophy,
  Star,
  Bookmark,
  AltArrowDown,
  MapPin,
  InfoCircle,
  MenuDots,
  Rocket,
  Notebook,
  Play,
  Shield,
  Tabs,
  UserPlusRounded,
  UsersGroupRounded,
  Widget2,
  Checkbox,
  Input,
  PanelSection,
  PickerTile,
  Select,
  TrashBinMinimalistic,
  type GalleryPage,
} from '@battleplans/ui';

import AppNavbar from '../components/AppNavbar';
import AddCategoryModal from '../components/AddCategoryModal';
import PublishPanel from '../components/PublishPanel';
import GetStartedColumn from '../components/GetStartedColumn';
import WhatsNextCard from '../components/WhatsNextCard';
import GuideModal from '../components/GuideModal';
import { GUIDES } from '../lib/guides';
import type { GuideKey } from '../lib/guides';
import { getStartedSteps } from '../lib/getStarted';
import type { GetStartedProgress } from '../lib/getStarted';
import EventAdminsPanel from '../components/EventAdminsPanel';
import type { AdminOps } from '../components/EventAdminsPanel';
import type { RosterOps, RosterPaymentOps } from '../components/RosterPanel';
import type { Order, PaymentSetup } from '../lib/payments';
import LinkPreview from '../components/LinkPreview';
import CategoryListItem from '../components/CategoryListItem';
import AddToCalendar from '../components/AddToCalendar';
import BattlepackListItem from '../components/BattlepackListItem';
import {
  PackHero, DocumentSection, DocumentRow, EmptySection, KeyInfoCard, ScheduleTable,
} from '../components/PackDocument';
import EventBasicsForm from '../components/forms/EventBasicsForm';
import HostLocationForm from '../components/forms/HostLocationForm';
import RegistrationForm from '../components/forms/RegistrationForm';
import RoundsBreaksForm from '../components/forms/RoundsBreaksForm';
import TeamsForm from '../components/forms/TeamsForm';
import ScoringForm from '../components/forms/ScoringForm';
import type { ScoreOps } from '../components/forms/ScoringForm';
import type { MatchOps } from '../components/forms/PairingsForm';
import SectionForm from '../components/forms/SectionForm';
import ChecklistSectionForm, { readChecklist } from '../components/forms/ChecklistSectionForm';
import FaqSectionForm, { readFaq } from '../components/forms/FaqSectionForm';
import TitledListForm, { readTitledList } from '../components/forms/TitledListForm';
import type { SaveSection } from '../components/forms/SectionForm';
import PairingsForm from '../components/forms/PairingsForm';
import type { ScheduleOps } from '../components/forms/RoundsBreaksForm';
import type { TeamOps } from '../components/forms/TeamsForm';
import { CATEGORY_REGISTRY, visibleCategories } from '../registry/categories';
import {
  BUNDLED_RULESETS, SCHEME_PRESETS, TIEBREAKERS, outcomeLabel, schemeOutcome, schemeTiebreakers, timeSchedule, winningKeys,
} from '../lib/packs';
import { addDays, daysBetween, leagueLabels, withLeagueDates } from '../lib/leagues';
import type {
  GameOption, LocationOption, Pack, PackCategoryRow, PackTimeline, PublicPack,
  PackAdmin, Participant, ScheduleItem, ScheduleKind, ScheduleSegment,
  Choice, Faction, Match, MatchInput, RegistrationMode, Score, Team, TeamMode,
  Ruleset, Scheme, SchemeOutcome, Tiebreaker,
} from '../lib/packs';
import { icsForEvents, packCalendarEvents } from '../lib/calendar';
import { categoryBody, keyInfoRows, periodRange, signupRow } from '../components/packBody';

// ── Local nav ────────────────────────────────────────────────────────────────

/** This app's own gallery pages, listed before the shared ones. */
const LOCAL_PAGES: GalleryPage[] = [
  {
    slug: 'editor',
    label: 'Editor',
    nav: [
      { href: '#nav-navbar',              label: 'Navbar',               icon: <Widget2 className="w-5 h-5" /> },
      { href: '#nav-category-list-item',  label: 'Category List Item',   icon: <ListCheck className="w-5 h-5" /> },
      { href: '#nav-battlepack-list-item', label: 'Battlepack List Item', icon: <Gallery className="w-5 h-5" /> },
      { href: '#nav-get-started',         label: 'Get Started',          icon: <ListCheck className="w-5 h-5" /> },
      { href: '#nav-whats-next',          label: 'What’s Next',          icon: <Rocket className="w-5 h-5" /> },
      { href: '#nav-guide-modal',         label: 'Guide Modal',          icon: <Notebook className="w-5 h-5" /> },
      { href: '#nav-pack-hero-banner',    label: 'Pack Hero / Banner',   icon: <Gallery className="w-5 h-5" /> },
      { href: '#nav-pack-document',       label: 'Pack Document',        icon: <Gallery className="w-5 h-5" /> },
      { href: '#nav-document-row',        label: 'Paired Rows',          icon: <Gallery className="w-5 h-5" /> },
      { href: '#nav-add-category',        label: 'Add Category',         icon: <AddCircle className="w-5 h-5" /> },
      { href: '#nav-link-preview',        label: 'Link Preview',         icon: <Bookmark className="w-5 h-5" /> },
      { href: '#nav-event-admins-panel',  label: 'Event Admins',         icon: <Shield className="w-5 h-5" /> },
      { href: '#nav-publish-panel',       label: 'Publish Panel',        icon: <Rocket className="w-5 h-5" /> },
      { href: '#nav-add-to-calendar',     label: 'Add to Calendar',      icon: <Calendar className="w-5 h-5" /> },
    ],
  },
  {
    slug: 'forms',
    label: 'Forms',
    nav: [
      { href: '#nav-event-basics-form',   label: 'Event Basics Form',    icon: <FileText className="w-5 h-5" /> },
      { href: '#nav-host-location-form',  label: 'Host & Location Form',  icon: <MapPin className="w-5 h-5" /> },
      { href: '#nav-rounds-breaks-form',  label: 'Rounds & Breaks Form', icon: <ListCheck className="w-5 h-5" /> },
      { href: '#nav-registration-form',   label: 'Registration Form',    icon: <UserPlusRounded className="w-5 h-5" /> },
      { href: '#nav-signup-row',          label: 'Sign-up Row',          icon: <UserPlusRounded className="w-5 h-5" /> },
      { href: '#nav-teams-form',          label: 'Teams Form',           icon: <UsersGroupRounded className="w-5 h-5" /> },
      { href: '#nav-scoring-form',        label: 'Scoring Form',         icon: <Trophy className="w-5 h-5" /> },
      { href: '#nav-pairings-form',       label: 'Pairings Form',        icon: <Trophy className="w-5 h-5" /> },
      { href: '#nav-scheme-proposal',     label: 'Scheme (proposal)',    icon: <Trophy className="w-5 h-5" /> },
      { href: '#nav-section-form',        label: 'Section Form',         icon: <FileText className="w-5 h-5" /> },
      { href: '#nav-checklist-form',      label: 'Checklist Form',       icon: <ListCheck className="w-5 h-5" /> },
      { href: '#nav-faq-form',            label: 'FAQ Form',             icon: <Notebook className="w-5 h-5" /> },
      { href: '#nav-titled-list-form',    label: 'Prizes / Resources',   icon: <Star className="w-5 h-5" /> },
    ],
  },
];

/**
 * One demo day. Every pack has at least one segment, so a form fixture without
 * one would be a state the database cannot produce.
 */
const DEMO_SEGMENTS: ScheduleSegment[] = [
  { id: 'sg-1', pack_id: 'demo-pack', ordinal: 1, starts_on: '2026-07-11',
    ends_on: null, starts_at: '10:00:00', ends_at: '18:15:00', label: null, kind: 'round' },
];

// ── Demos ────────────────────────────────────────────────────────────────────

/** Stateful so selection actually moves between rows. */
const CategoryListDemo = () => {
  const [active, setActive] = useState('event-basics');

  return (
    <div className="w-64 bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-3 flex flex-col gap-1">
      {CATEGORY_REGISTRY.slice(0, 5).map((c, i) => (
        <CategoryListItem
          key={c.key}
          icon={c.icon}
          label={c.label}
          /* Alternating so both badge states are on screen at once. */
          complete={i % 2 === 0}
          active={c.key === active}
          onSelect={() => setActive(c.key)}
          onRemove={c.requirement === 'mandatory' ? undefined : () => {}}
        />
      ))}
    </div>
  );
};

/**
 * The Event Basics panel, driven by local state instead of Supabase so it is
 * fully truthful without a session — every save-on-blur writes to the stub pack
 * below and the panel re-renders from it, exactly as the real editor does.
 */
const EventBasicsFormDemo = () => {
  const [pack, setPack] = useState<Pack>({
    id: 'demo', name: 'July RTT', game_id: 'g1', location_id: null, host_location_id: null,
    starts_on: null, ends_on: null, starts_at: '10:00:00', format: null, event_style: null, description: null, owner_id: 'u1',
    status: 'draft', slug: null, banner_path: null, banner_aspect: null,
    timeline: 'one-day',
    schedule_shape: 'days', recurrence: 'none', interval_weeks: 1,
    days_of_week: [], week_of_month: null, until_date: null, round_length_weeks: 1, created_at: '', updated_at: '',
    team_mode: 'none', signup_locked: false, teams_public: false,
    registration_mode: 'none', address_override: null, player_cap: null, waitlist_open: true, scores_public: false, matches_arranged: false, dropped_public: true, cut_round: null, cut_top: null, scoring_scheme: null,
  });
  const [log, setLog] = useState<string[]>([]);

  /**
   * Days, so the type switch is real rather than described.
   *
   * The three variants differ by what they ASK FOR — a league wants an end date
   * and no clock, a multi-day event labels its times "Day 1" — and a demo that
   * could not switch between them would show one third of the form.
   */
  const [demoSegments, setDemoSegments] = useState<ScheduleSegment[]>([
    { id: 'd1', pack_id: 'demo', ordinal: 1, starts_on: '2026-07-11',
      ends_on: null, starts_at: '10:00:00', ends_at: '18:00:00', label: null, kind: 'round' },
  ]);

  const games: GameOption[]     = [{ id: 'g1', name: 'Warhammer 40,000', slug: 'warhammer-40-000', icon: null, image: null, default_ruleset_id: 'record' }];
  // The three states a venue's icon can be in, since the picker now shows the
  // venue's own artwork rather than an identical map pin on every row: an
  // emoji, nothing at all (falls back to the initial), and a club.
  const venues: LocationOption[] = [
    { id: 'v1', name: 'Gaming Arena',       address: '2/86 Cottrell Street, Werribee, VIC', icon: '🎲' },
    { id: 'v2', name: 'Battleground North', address: '14 High Street, Preston, VIC' },
    { id: 'v3', name: 'Fitzroy Wargamers',  address: null, icon: '⚔️', kind: 'club' },
  ];

  return (
    <div className="w-full flex flex-col gap-3 lg:flex-row">
      <div className="w-full lg:w-64 shrink-0 bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-3">
        <EventBasicsForm
          pack={pack}
          rows={{}}
          schedule={[]}
          segments={demoSegments}
          onSegmentChange={patch => setDemoSegments(prev => prev.map((d, i) => (i === 0 ? { ...d, ...patch } : d)))}
          onTypeChange={next => {
            // The same three moves the editor makes, in memory: a league loses
            // its clock, a multi-day event gains a second day, one-day drops
            // back to a single one.
            setPack(prev => ({ ...prev, timeline: next, schedule_shape: next === 'league' ? 'periods' : 'days' }));
            setDemoSegments(prev => {
              if (next === 'league') return prev.map(d => ({ ...d, starts_at: null, ends_at: null }));
              if (next === 'multi-day' && prev.length < 2) {
                return [...prev, { ...prev[0], id: 'd2', ordinal: 2, starts_on: '2026-07-12' }];
              }
              if (next === 'one-day') return prev.slice(0, 1);
              return prev;
            });
          }}
          games={games}
          venues={venues}
          teams={[]}
          factions={[]}
          rulesets={BUNDLED_RULESETS}
          categoryKey="event-basics"
          reload={async () => {}}
          onChange={patch => {
            setPack(prev => ({ ...prev, ...patch }) as Pack);
            setLog(prev => [JSON.stringify(patch), ...prev].slice(0, 5));
          }}
        />
      </div>

      <div className="flex-1 min-w-0">
        <GalleryNote>
          Saving is on blur — there is no submit button, because the editor is a
          place you return to rather than a form you complete. Type in a field
          and click away to see what it writes. An empty name is reverted rather
          than saved: it is the category's one required field, and blanking it
          would empty the left nav, the document heading and the home row at
          once. Game is deliberately read-only — it is fixed at creation, which
          is what lets game-specific categories resolve exactly once.
          {' '}
          Repeats is the exception to save-on-change: a series is rejected by the
          database until it names a weekday and an end date, so the rule is held
          here until it is whole — switch it to Weekly and watch the write log
          stay empty until the end date is picked. The weekday is guessed from
          the start date, and for a multi-day event it is not a question at all:
          its days ARE its weekdays.
        </GalleryNote>

        {/* The end date is not a field you can toggle in the panel — it depends
            on what the pack IS. This switches the stub so both states are
            visible without creating two packs. */}
        <div className="mt-3 flex items-center gap-2">
          <span className="font-body text-xs text-gray-400">Stub timeline:</span>
          {(['one-day', 'multi-day'] as PackTimeline[]).map(t => (
            <button
              key={t}
              type="button"
              onClick={() => setPack(prev => ({ ...prev, timeline: t }))}
              className={`px-2 py-1 rounded text-xs font-body cursor-pointer border ${
                pack.timeline === t
                  ? 'border-primary-500 text-primary-500'
                  : 'border-gray-700 text-gray-400 hover:text-white'
              }`}
            >
              {t}
            </button>
          ))}
          <span className="font-body text-xs text-gray-500">
            — one-day hides End Date
          </span>
        </div>
        <pre className="mt-3 font-mono text-xs text-gray-400 whitespace-pre-wrap">
          {log.length ? log.map(l => `→ ${l}`).join('\n') : '→ (no changes yet)'}
        </pre>
      </div>
    </div>
  );
};

/**
 * Rounds & Breaks driven by an in-memory store standing in for the four writes
 * it makes. The store enforces the same rule the DEFERRABLE unique constraint
 * does — ordinals must end up 0..n-1 with no duplicates — so a reorder bug
 * shows up here as a thrown error rather than silently.
 */
const RoundsBreaksFormDemo = () => {
  /**
   * The form asks for different things depending on the pack's shape — a day
   * has clock times, a league round has a span of dates — so the demo can be
   * switched between them rather than showing one and describing the other.
   */
  const [shape, setShape] = useState<'days' | 'periods'>('days');
  // Stateful, so the Round Length control actually re-dates the rounds here
  // rather than looking like it might.
  const [roundWeeks, setRoundWeeks] = useState(1);
  // A click on a document row asks the form to open that day — the same
  // request the editor makes, so the demo exercises it too.
  const [focus, setFocus] = useState<{ id: string } | null>(null);

  const pack: Pack = {
    id: 'demo', name: 'July RTT', game_id: 'g1', location_id: null, host_location_id: null,
    starts_on: null, ends_on: null, starts_at: '10:00:00', format: null, event_style: null, description: null, owner_id: 'u1',
    status: 'draft', slug: null, banner_path: null, banner_aspect: null,
    timeline: 'one-day',
    schedule_shape: shape, recurrence: 'none', interval_weeks: 1,
    days_of_week: [], week_of_month: null, until_date: null,
    round_length_weeks: roundWeeks, created_at: '', updated_at: '',
    team_mode: 'none', signup_locked: false, teams_public: false,
    registration_mode: 'none', address_override: null, player_cap: null, waitlist_open: true, scores_public: false, matches_arranged: false, dropped_public: true, cut_round: null, cut_top: null, scoring_scheme: null,
  };

  const [items, setItems] = useState<ScheduleItem[]>([
    { id: 'a', pack_id: 'demo', segment_id: 'sg-1', ordinal: 0, kind: 'break', label: 'Registration', duration_minutes: 30 },
    { id: 'b', pack_id: 'demo', segment_id: 'sg-1', ordinal: 1, kind: 'round', label: 'Round 1',      duration_minutes: 30 },
    { id: 'c', pack_id: 'demo', segment_id: 'sg-1', ordinal: 2, kind: 'break', label: 'Lunch',        duration_minutes: 30 },
    { id: 'd', pack_id: 'demo', segment_id: 'sg-1', ordinal: 3, kind: 'round', label: 'Round 2',      duration_minutes: 30 },
  ]);
  const [nextId, setNextId] = useState(1);
  const [problem, setProblem] = useState<string | null>(null);

  const [demoDays, setDemoDays] = useState<ScheduleSegment[]>(DEMO_SEGMENTS);

  /** Same invariant the database holds, checked in the demo so bugs surface. */
  const assertContiguous = (next: ScheduleItem[]) => {
    const ordinals = next.map(i => i.ordinal).sort((x, y) => x - y);
    const ok = ordinals.every((o, i) => o === i);
    setProblem(ok ? null : `Ordinals are not 0..n-1: [${ordinals.join(', ')}]`);
  };

  const ops: ScheduleOps = {
    add: async (_packId, kind, ordinal, label) => {
      const id = `new-${nextId}`;
      setNextId(n => n + 1);
      setItems(prev => [...prev, { id, pack_id: 'demo', segment_id: 'sg-1', ordinal, kind, label, duration_minutes: kind === 'round' ? 120 : 10 }]);
    },
    update: async (id, patch) => {
      setItems(prev => prev.map(i => (i.id === id ? { ...i, ...patch } : i)));
    },
    remove: async (id) => {
      setItems(prev => prev.filter(i => i.id !== id));
    },
    reorder: async (ordered) => {
      const renumbered = ordered.map((item, i) => ({ ...item, ordinal: i }));
      setItems(renumbered);
      assertContiguous(renumbered);
    },
    // The day operations run against the same in-memory store, so the demo can
    // exercise adding and removing days without a session — which is the half
    // of this form that is hardest to reason about on paper.
    addDay: async (_packId, after, addShape, addKind = 'round') => {
      // Mirrors addSegment: a DAY follows the day before it, while a LEAGUE
      // segment arrives undated and is placed by the layout below — which is
      // the behaviour worth looking at, since a round's dates are not a
      // property of the round.
      const shift = (iso: string | null, by: number): string | null => {
        if (!iso) return null;
        const [y, m, d] = iso.split('-').map(Number);
        return new Date(Date.UTC(y, m - 1, d + by)).toISOString().slice(0, 10);
      };
      const asPeriod = addShape === 'periods';
      const previousEnd = after?.ends_on ?? after?.starts_on ?? null;

      const created: ScheduleSegment = {
        id: `sg-new-${nextId}`, pack_id: 'demo-pack', ordinal: (after?.ordinal ?? 0) + 1,
        kind: addKind,
        // An Event lands behind what precedes it and runs a week; a round waits
        // for the layout. A tournament day follows the day before it.
        starts_on: asPeriod
          ? (addKind === 'event' ? shift(previousEnd, 1) : null)
          : shift(after?.starts_on ?? null, 1),
        ends_on: asPeriod && addKind === 'event' ? shift(previousEnd, 7) : null,
        starts_at: asPeriod ? null : after?.starts_at ?? null,
        ends_at:   asPeriod ? null : after?.ends_at ?? null,
        label: null,
      };
      setNextId(n => n + 1);
      setDemoDays(prev => [...prev, created]);
      return created;
    },
    // THE REAL LAYOUT, not a stand-in. It is a pure function of the segments,
    // so the demo can run the actual one — which is the only way the strip
    // here shows what the editor would really do.
    syncLeague: async (segs, startsOn, weeks) => {
      const laid = withLeagueDates(segs, startsOn, weeks);
      setDemoDays(laid);
      return laid;
    },
    // The same rule the real write follows: a tournament's dates stay put and
    // the content moves onto them; a league re-dates from the new order.
    moveDay: async (demoPack, segs, from, to) => {
      const ordered = [...segs].sort((a, b) => a.ordinal - b.ordinal);
      const next = [...ordered];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      const dates  = ordered.map(d => d.starts_on);
      const anchor = ordered[0]?.starts_on ?? null;
      const redated = demoPack.schedule_shape === 'periods'
        ? withLeagueDates(
            next.map((d, i) => (
              // A dragged Event re-pins to the anchor so it slots in where it
              // landed — see moveSegment.
              d.id === moved.id && d.kind === 'event' && anchor
                ? { ...d, ordinal: i + 1, starts_on: anchor,
                    ends_on: addDays(anchor, (d.starts_on && d.ends_on ? daysBetween(d.starts_on, d.ends_on) : 7) - 1) }
                : { ...d, ordinal: i + 1 }
            )),
            anchor,
            demoPack.round_length_weeks,
          )
        : next.map((d, i) => ({ ...d, ordinal: i + 1, starts_on: dates[i] }));
      setDemoDays(redated);
      return redated;
    },
    updateDay: async (id, patch) => {
      setDemoDays(prev => prev.map(d => (d.id === id ? { ...d, ...patch } : d)));
    },
    removeDay: async (id) => {
      setDemoDays(prev => prev.filter(d => d.id !== id));
      setItems(prev => prev.filter(i => i.segment_id !== id));
    },
    reorderDays: async (ordered) => {
      setDemoDays(ordered.map((d, i) => ({ ...d, ordinal: i + 1 })));
    },
  };

  return (
    <div className="w-full flex flex-col gap-3">
      <div className="flex gap-2">
        <Button
          size="sm"
          variant={shape === 'days' ? 'filled' : 'outline'}
          color={shape === 'days' ? 'primary' : 'secondary'}
          onClick={() => setShape('days')}
        >
          Tournament days
        </Button>
        <Button
          size="sm"
          variant={shape === 'periods' ? 'filled' : 'outline'}
          color={shape === 'periods' ? 'primary' : 'secondary'}
          onClick={() => setShape('periods')}
        >
          League rounds
        </Button>
      </div>

    <div className="w-full flex flex-col gap-3 lg:flex-row">
      <div className="w-full lg:w-72 shrink-0 bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-3">
        <RoundsBreaksForm
          pack={pack}
          rows={{}}
          schedule={items}
          segments={demoDays}
          onSegmentChange={() => {}}
          onTypeChange={() => {}}
          focusSegment={focus}
          games={[]}
          venues={[]}
          teams={[]}
          factions={[]}
          rulesets={BUNDLED_RULESETS}
          categoryKey="rounds-breaks"
          onChange={patch => {
            // The only pack field this form writes is the round length.
            if (typeof patch.round_length_weeks === 'number') setRoundWeeks(patch.round_length_weeks);
          }}
          reload={async () => {}}
          ops={ops}
        />
      </div>

      <div className="flex-1 min-w-0 flex flex-col gap-3">
        <div className="bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-3">
          <p className="font-body text-xs uppercase tracking-[1.2px] text-gray-500 mb-2">
            As the document renders it
          </p>
          {/* Times worked out from the pack's start and each length, exactly as
              the document does it — nothing here reads a stored time. A league
              has no items to time: its rounds ARE the rows, dated rather than
              clocked, which is why the two shapes read so differently here. */}
          {shape === 'periods'
            ? (() => {
                const ordered = [...demoDays].sort((a, b) => a.ordinal - b.ordinal);
                // The real labeller, so an Event never takes a round number
                // here either.
                const names = leagueLabels(ordered);
                return <ScheduleTable
                  // Drag a round and the dates re-lay out — the same write
                  // the editor's document runs.
                  reorder={{ onMove: (from, to) => { void ops.moveDay(pack, ordered, from, to); } }}
                  rows={ordered.map(seg => ({
                    ordinal: seg.ordinal,
                    kind: (seg.kind === 'event' ? 'event' : 'round') as ScheduleKind,
                    label: names.get(seg.id) ?? 'Round',
                    time: periodRange(seg),
                    onSelect: () => setFocus({ id: seg.id }),
                  }))}
                />;
              })()
            : <ScheduleTable
                rows={timeSchedule(items, pack.starts_at).map(i => ({
                  ordinal: i.ordinal,
                  kind: i.kind,
                  label: i.label ?? (i.kind === 'round' ? 'Round' : 'Break'),
                  time: `${i.startsAt.slice(0, 5)} - ${i.endsAt.slice(0, 5)}`,
                }))}
              />}
        </div>

        {problem && <Callout flavour="bad">{problem}</Callout>}

        <GalleryNote>
          Switch to League rounds and the strip stops being a list of days you
          date and becomes a sequence that dates itself: rounds run end to end
          from the league's start, every one the same length, so their dates are
          shown rather than asked for. Add an Event — a painting week, a launch
          night — and everything behind it moves, because it occupies that
          stretch of the calendar; that is what makes a break week expressible.
          An Event keeps its length wherever it lands, and its own start date
          only when the rounds have not already run past it. Change the round
          length and watch the finish date at the top move with it.
        </GalleryNote>

        <GalleryNote>
          Reordering renumbers the whole day in one write rather than shuffling
          rows through spare ordinals. That works because the unique constraint
          on (pack_id, ordinal) is deferred to the end of the transaction, so the
          moment when two rows share a number never surfaces. Deleting closes the
          gap for the same reason — the document's numbering should have no holes
          in it. This demo asserts the same 0..n-1 invariant the database does and
          shouts if it breaks.
        </GalleryNote>
      </div>
    </div>
    </div>
  );
};

/**
 * The Add Category picker over an in-memory row set, so adding and hiding are
 * both exercisable without a session. Hide a category, then reopen the picker:
 * it comes back flagged as still holding content, which is the one thing this
 * picker exists to show.
 */
/** A short faction list, so the pickers have something to offer. */
const DEMO_FACTIONS: Faction[] = [
  { id: 'f1', name: 'Space Marines' },
  { id: 'f2', name: 'Orks' },
  { id: 'f3', name: 'Aeldari' },
];

/** Two sides, one with a cap, so "full" is reachable. */
const DEMO_TEAMS: Omit<Team, 'count'>[] = [
  { id: 't1', name: 'Forces of Good', sort_order: 0, capacity: 2 },
  { id: 't2', name: 'Forces of Evil', sort_order: 1, capacity: null },
];

/**
 * The Teams form over an in-memory store, with the document's rendering of
 * the same teams beside it — the shape of a team (name, places, headcount)
 * is only legible with both halves showing.
 *
 * Headcounts are faked from a fixed roster so that capacity can be seen
 * doing something: Forces of Good is pinned at two going, so set its places
 * to 2 and the row says full.
 */
const TeamsFormDemo = () => {
  const [mode, setMode]       = useState<TeamMode>('player');
  const [locked, setLocked]   = useState(false);
  const [open, setOpen]       = useState(false);
  const [teams, setTeams]     = useState<Team[]>([
    { id: 't1', name: 'Forces of Good', sort_order: 0, capacity: 2,    count: 2, members: [{ handle: 'brushwright', faction: 'Space Marines' }, { handle: 'dicegoblin', faction: null }] },
    { id: 't2', name: 'Forces of Evil', sort_order: 1, capacity: null, count: 1, members: [{ handle: 'shopfloor', faction: 'Orks' }] },
  ]);
  const [nextId, setNextId]   = useState(3);
  const teamsRef = useRef(teams);
  const putTeams = (next: Team[]) => { teamsRef.current = next; setTeams(next); };
  // Who is going, for the Assign player dropdown on each card. Headcounts
  // and member lists follow from this, so placing somebody moves both.
  const [teamRoster, setTeamRoster] = useState<Participant[]>([
    { user_id: 'u2', handle: 'brushwright', avatar_path: null, joined_at: '2026-11-29T00:00:00Z', added_by: null, faction_id: 'f1', faction_name: 'Space Marines', team_id: 't1', waitlisted: false, waitlisted_at: null, dropped_at: null, guest: false },
    { user_id: 'u3', handle: 'dicegoblin',  avatar_path: null, joined_at: '2026-11-30T00:00:00Z', added_by: null, faction_id: null, faction_name: null, team_id: 't1', waitlisted: false, waitlisted_at: null, dropped_at: null, guest: false },
    { user_id: 'u4', handle: 'shopfloor',   avatar_path: null, joined_at: '2026-11-30T00:00:00Z', added_by: 'u1', faction_id: 'f2', faction_name: 'Orks', team_id: 't2', waitlisted: false, waitlisted_at: null, dropped_at: null, guest: false },
    { user_id: 'u5', handle: 'latecomer',   avatar_path: null, joined_at: '2026-12-01T00:00:00Z', added_by: null, faction_id: null, faction_name: null, team_id: null, waitlisted: false, waitlisted_at: null, dropped_at: null, guest: false },
    { user_id: 'u7', handle: 'Dave W.',     avatar_path: null, joined_at: '2026-12-02T09:00:00Z', added_by: 'u1', faction_id: null, faction_name: null, team_id: null, waitlisted: false, waitlisted_at: null, dropped_at: null, guest: true },
  ]);
  const teamRosterRef = useRef(teamRoster);
  const putTeamRoster = (next: Participant[]) => { teamRosterRef.current = next; setTeamRoster(next); };
  /** The teams as the editor's read returns them: count and members from the roster. */
  const withMembers = (list: Team[]) => list.map(t => {
    const on = teamRoster.filter(p => p.team_id === t.id && !p.waitlisted && !p.dropped_at);
    return { ...t, count: on.length, members: on.map(p => ({ handle: p.handle, faction: p.faction_name })) };
  });

  const pack: Pack = {
    id: 'demo', name: 'Grand Alliance', game_id: 'g1', location_id: null, host_location_id: null,
    starts_on: null, ends_on: null, starts_at: null, format: null, event_style: null, description: null, owner_id: 'u1',
    status: 'draft', slug: null, banner_path: null, banner_aspect: null,
    timeline: 'one-day',
    schedule_shape: 'days', recurrence: 'none', interval_weeks: 1,
    days_of_week: [], week_of_month: null, until_date: null, round_length_weeks: 1, created_at: '', updated_at: '',
    team_mode: mode, signup_locked: locked, teams_public: open,
    registration_mode: 'none', address_override: null, player_cap: null, waitlist_open: true, scores_public: false, matches_arranged: false, dropped_public: true, cut_round: null, cut_top: null, scoring_scheme: null,
  };

  const ops: TeamOps = {
    roster: async () => teamRosterRef.current,
    place: async (_packId, userId, choice) => {
      putTeamRoster(teamRosterRef.current.map(p => (p.user_id === userId ? { ...p, ...choice } : p)));
    },
    add: async (_packId, name, sortOrder) => {
      putTeams([...teamsRef.current, { id: `t${nextId}`, name, sort_order: sortOrder, capacity: null, count: 0, members: [] }]);
      setNextId(n => n + 1);
    },
    update: async (id, patch) => {
      putTeams(teamsRef.current.map(t => (t.id === id ? { ...t, ...patch } : t)));
    },
    remove: async (id) => {
      putTeams(teamsRef.current.filter(t => t.id !== id));
    },
    reorder: async (ordered) => {
      putTeams(ordered.map((t, i) => ({ ...t, sort_order: i })));
    },
  };

  const teamsCategory = CATEGORY_REGISTRY.find(c => c.key === 'teams')!;

  return (
    <div className="w-full flex flex-col gap-3">
      <div className="w-full flex flex-col gap-3 lg:flex-row">
        <div className="w-full lg:w-72 shrink-0 bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-3">
          <TeamsForm
            pack={pack}
            rows={{}}
            schedule={[]}
            segments={DEMO_SEGMENTS}
            onSegmentChange={() => {}}
            onTypeChange={() => {}}
            games={[]}
            venues={[]}
            teams={withMembers(teams)}
            factions={DEMO_FACTIONS}
            rulesets={BUNDLED_RULESETS}
            categoryKey="teams"
            onChange={patch => {
              if (typeof patch.team_mode === 'string')      setMode(patch.team_mode as TeamMode);
              if (typeof patch.signup_locked === 'boolean') setLocked(patch.signup_locked);
              if (typeof patch.teams_public === 'boolean')  setOpen(patch.teams_public);
            }}
            reload={async () => {}}
            ops={ops}
          />
        </div>

        <div className="flex-1 min-w-0 bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
          <p className="font-body text-xs uppercase tracking-[1.2px] text-gray-500 mb-2">
            As the document renders it
          </p>
          {categoryBody({
            category: teamsCategory, pack, rows: {}, segments: DEMO_SEGMENTS, schedule: [],
            // A reader gets names only once the organiser has switched them on.
            teams: withMembers(teams).map(t => (open ? t : { ...t, members: null })),
            guests: ['Dave W.'],
          })}
        </div>
      </div>

      <GalleryNote>
        The mode comes first because it decides whether the rest of the form
        exists: with No teams there is nothing to name. Each card lists who is
        on the team as a badge (the × takes them off) and offers Assign player
        for everyone going who is not — pick latecomer or Dave W. and the
        document's headcount moves. Places only ever stops a PLAYER choosing a
        side — the organiser is never refused — which is why the row above says
        full rather than greying out. Show who is on each team flips the document
        between headcounts and names; the names are real people's whereabouts,
        so they are off until the organiser says otherwise.
      </GalleryNote>
    </div>
  );
};

const AddCategoryModalDemo = () => {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Record<string, PackCategoryRow>>({
    // Hidden earlier, with prose still on it.
    faq: { pack_id: 'demo', category_key: 'faq', hidden: true, sort_order: null, content: { body: 'Can I proxy?' } },
    // Hidden earlier, never written to.
    tickets: { pack_id: 'demo', category_key: 'tickets', hidden: true, sort_order: null, content: null },
  });

  const visible = visibleCategories('g1', rows, null);

  return (
    <div className="w-full flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" leftIcon={<AddCircle className="w-4 h-4" />} onClick={() => setOpen(true)}>
          Add Category
        </Button>
        <span className="font-body text-xs text-gray-500">
          Showing: {visible.map(c => c.label).join(', ')}
        </span>
      </div>

      <AddCategoryModal
        open={open}
        onClose={() => setOpen(false)}
        gameId="g1"
        rows={rows}
        onAdd={async key => {
          setRows(prev => ({
            ...prev,
            [key]: { ...(prev[key] ?? { pack_id: 'demo', category_key: key, sort_order: null, content: null }), hidden: false },
          }));
        }}
      />

      <div className="flex flex-wrap gap-1.5">
        {visible.filter(c => c.requirement !== 'mandatory').map(c => (
          <Button
            key={c.key}
            size="sm"
            variant="ghost"
            color="secondary"
            onClick={() => setRows(prev => ({
              ...prev,
              [c.key]: { ...(prev[c.key] ?? { pack_id: 'demo', category_key: c.key, sort_order: null, content: null }), hidden: true },
            }))}
          >
            Hide {c.label}
          </Button>
        ))}
      </div>

      <GalleryNote>
        Only categories the pack could still show appear, filtered by its game.
        FAQ starts hidden with prose still on it, so it is flagged{' '}
        <strong>Has saved content</strong> — hiding a category keeps what was
        written, and without that flag re-adding one would silently resurface
        text the organiser had forgotten. Tickets starts hidden and empty, so it
        carries no flag. Hide a category with the buttons above and reopen the
        picker to watch it reappear.
      </GalleryNote>
    </div>
  );
};

/**
 * A section category end to end: the markdown editor on the left, and the same
 * content as the document renders it on the right. Writes go to local state, so
 * the debounce and the switch-away flush are both watchable.
 */
const SectionFormDemo = () => {
  const pack: Pack = {
    id: 'demo', name: 'July RTT', game_id: 'g1', location_id: null, host_location_id: null,
    starts_on: null, ends_on: null, starts_at: '10:00:00', format: null, event_style: null, description: null, owner_id: 'u1',
    status: 'draft', slug: null, banner_path: null, banner_aspect: null,
    timeline: 'one-day',
    schedule_shape: 'days', recurrence: 'none', interval_weeks: 1,
    days_of_week: [], week_of_month: null, until_date: null, round_length_weeks: 1, created_at: '', updated_at: '',
    team_mode: 'none', signup_locked: false, teams_public: false,
    registration_mode: 'none', address_override: null, player_cap: null, waitlist_open: true, scores_public: false, matches_arranged: false, dropped_public: true, cut_round: null, cut_top: null, scoring_scheme: null,
  };

  const [which, setWhich] = useState('faq');
  const [rows, setRows]   = useState<Record<string, PackCategoryRow>>({
    faq: {
      pack_id: 'demo', category_key: 'faq', hidden: false, sort_order: null,
      content: { body: '**Can I proxy?**\n\nYes, as long as it is clearly the right size.' },
    },
  });
  const [writes, setWrites] = useState(0);

  const save: SaveSection = async (_packId, key, content) => {
    setWrites(n => n + 1);
    setRows(prev => ({
      ...prev,
      [key]: { pack_id: 'demo', category_key: key, hidden: false, sort_order: null, content },
    }));
  };

  const stored = (rows[which]?.content as { body?: string } | null | undefined)?.body ?? '';

  return (
    <div className="w-full flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {['faq', 'prizes', 'tickets'].map(key => (
          <Button
            key={key}
            size="sm"
            variant={which === key ? 'filled' : 'outline'}
            color="secondary"
            onClick={() => setWhich(key)}
          >
            {CATEGORY_REGISTRY.find(c => c.key === key)?.label}
          </Button>
        ))}
        <span className="font-body text-xs text-gray-500">writes: {writes}</span>
      </div>

      <div className="w-full flex flex-col gap-3 lg:flex-row">
        <div className="w-full lg:w-80 shrink-0 bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-3">
          {/* Keyed on the category so switching remounts, which is exactly what
              the real editor does and what the unmount flush has to survive. */}
          <SectionForm
            key={which}
            pack={pack}
            rows={rows}
            schedule={[]}
            segments={DEMO_SEGMENTS}
            onSegmentChange={() => {}}
            onTypeChange={() => {}}
            games={[]}
            venues={[]}
            teams={[]}
            factions={[]}
            rulesets={BUNDLED_RULESETS}
            categoryKey={which}
            reload={async () => {}}
            onChange={() => {}}
            save={save}
          />
        </div>

        <div className="flex-1 min-w-0 bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
          <p className="font-body text-xs uppercase tracking-[1.2px] text-gray-500 mb-2">
            As the document renders it
          </p>
          {stored
            ? <MarkdownBody className="text-base leading-6 text-gray-300">{stored}</MarkdownBody>
            : <p className="font-body text-sm text-gray-500 italic">Nothing here yet.</p>}
        </div>
      </div>

      <GalleryNote>
        Every section category shares this one form and differs only in the
        guidance the registry hands it — switch between the three above to see
        the hint and placeholder change. Saving is debounced a second after the
        last keystroke rather than on blur, because a rich text editor loses
        focus for ordinary reasons like reaching for the bold button. Switching
        category unmounts the form, so a pending write is flushed on the way out:
        type something and immediately click another category, and the write
        counter still moves.
      </GalleryNote>
    </div>
  );
};

/** The stub every list-editor demo below writes against. */
const DEMO_PACK: Pack = {
  id: 'demo', name: 'July RTT', game_id: 'g1', location_id: null, host_location_id: null,
  starts_on: null, ends_on: null, starts_at: '10:00:00', format: null, event_style: null, description: null, owner_id: 'u1',
  status: 'draft', slug: null, banner_path: null, banner_aspect: null,
  timeline: 'one-day',
  schedule_shape: 'days', recurrence: 'none', interval_weeks: 1,
  days_of_week: [], week_of_month: null, until_date: null, round_length_weeks: 1, created_at: '', updated_at: '',
    team_mode: 'none', signup_locked: false, teams_public: false,
    registration_mode: 'none', address_override: null, player_cap: null, waitlist_open: true, scores_public: false, matches_arranged: false, dropped_public: true, cut_round: null, cut_top: null, scoring_scheme: null,
};

/**
 * "What you'll need to play" over an in-memory store, with the document's own
 * rendering beside it.
 *
 * The pairing is the point: the editor keeps text and URL apart precisely so
 * the document can make the WHOLE phrase clickable rather than leaving a bare
 * address mid-sentence. Add a URL to a row and watch the bullet become a link.
 */
const ChecklistSectionFormDemo = () => {
  const [rows, setRows] = useState<Record<string, PackCategoryRow>>({
    'what-to-bring': {
      pack_id: 'demo', category_key: 'what-to-bring', hidden: false, sort_order: null,
      content: { items: [
        { text: 'All the models for your 2000 point army.' },
        { text: 'The Core Rules or the 40k App', url: 'https://www.warhammer-community.com' },
      ] },
    },
  });
  const [writes, setWrites] = useState(0);

  const save: SaveSection = async (_packId, key, content) => {
    setWrites(n => n + 1);
    setRows(prev => ({
      ...prev,
      [key]: { pack_id: 'demo', category_key: key, hidden: false, sort_order: null, content },
    }));
  };

  const items = readChecklist(rows['what-to-bring']?.content);

  return (
    <div className="w-full flex flex-col gap-3">
      <span className="font-body text-xs text-gray-500">writes: {writes}</span>

      <div className="w-full flex flex-col gap-3 lg:flex-row">
        <div className="w-full lg:w-80 shrink-0 bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-3">
          <ChecklistSectionForm
            pack={DEMO_PACK}
            rows={rows}
            schedule={[]}
            segments={DEMO_SEGMENTS}
            onSegmentChange={() => {}}
            onTypeChange={() => {}}
            games={[]}
            venues={[]}
            teams={[]}
            factions={[]}
            rulesets={BUNDLED_RULESETS}
            categoryKey="what-to-bring"
            reload={async () => {}}
            onChange={() => {}}
            save={save}
          />
        </div>

        <div className="flex-1 min-w-0 bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
          <p className="font-body text-xs uppercase tracking-[1.2px] text-gray-500 mb-2">
            As the document renders it
          </p>
          {items.length ? (
            <ul className="list-disc ps-5 space-y-1 font-body text-base leading-6 text-gray-300">
              {items.map((item, i) => (
                <li key={i}>
                  {item.url
                    ? <a href={item.url} target="_blank" rel="noreferrer noopener" className="text-primary-400 hover:underline">{item.text}</a>
                    : item.text}
                </li>
              ))}
            </ul>
          ) : (
            <p className="font-body text-sm text-gray-500 italic">Nothing here yet.</p>
          )}
        </div>
      </div>

      <GalleryNote>
        Each row is an EditableListItem whose header is the text field itself,
        so the reorder and delete controls sit on the same line as the phrase
        they act on — a checklist item is one line, and a header row of its own
        would double the height of every row to say nothing. The URL is a
        separate field rather than something pasted into the text, which is what
        lets the document make the whole phrase a link. Rows with neither text
        nor URL are dropped on save, so an empty bullet can never be published.
      </GalleryNote>
    </div>
  );
};

/**
 * The FAQ editor over an in-memory store, with the accordion the document
 * renders beside it.
 *
 * Questions and answers are kept as PAIRS rather than one prose blob: that is
 * what lets the document collapse them at all.
 */
const FaqSectionFormDemo = () => {
  const [rows, setRows] = useState<Record<string, PackCategoryRow>>({
    faq: {
      pack_id: 'demo', category_key: 'faq', hidden: false, sort_order: null,
      content: { items: [
        { question: 'Can I proxy models?', answer: 'Yes, within reason — it must be clearly the right size and base.' },
        { question: 'Is there parking?', answer: 'Plenty, and it is free after 10am.' },
      ] },
    },
  });
  const [writes, setWrites] = useState(0);

  const save: SaveSection = async (_packId, key, content) => {
    setWrites(n => n + 1);
    setRows(prev => ({
      ...prev,
      [key]: { pack_id: 'demo', category_key: key, hidden: false, sort_order: null, content },
    }));
  };

  const items = readFaq(rows.faq?.content);

  return (
    <div className="w-full flex flex-col gap-3">
      <span className="font-body text-xs text-gray-500">writes: {writes}</span>

      <div className="w-full flex flex-col gap-3 lg:flex-row">
        <div className="w-full lg:w-80 shrink-0 bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-3">
          <FaqSectionForm
            pack={DEMO_PACK}
            rows={rows}
            schedule={[]}
            segments={DEMO_SEGMENTS}
            onSegmentChange={() => {}}
            onTypeChange={() => {}}
            games={[]}
            venues={[]}
            teams={[]}
            factions={[]}
            rulesets={BUNDLED_RULESETS}
            categoryKey="faq"
            reload={async () => {}}
            onChange={() => {}}
            save={save}
          />
        </div>

        <div className="flex-1 min-w-0 bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
          <p className="font-body text-xs uppercase tracking-[1.2px] text-gray-500 mb-2">
            As the document renders it
          </p>
          {items.length ? (
            <div className="w-full flex flex-col rounded-xl overflow-hidden border border-gray-700">
              {items.map((item, i) => (
                <details key={i} className="group border-b border-gray-700 last:border-b-0 bg-gray-800 open:bg-gray-900">
                  <summary className="flex items-start gap-2 px-4 py-3 cursor-pointer list-none marker:content-none hover:bg-gray-700/40 transition-colors">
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
          ) : (
            <p className="font-body text-sm text-gray-500 italic">Nothing here yet.</p>
          )}
        </div>
      </div>

      <GalleryNote>
        An FAQ is scanned for the one question you have rather than read
        through, so the document collapses it — click a question on the right.
        Keeping the two halves apart in storage is what makes that possible at
        all; one prose field would leave the document with no idea which part is
        which. Both halves are rich text, because an answer routinely wants a
        list or a link and a question sometimes wants to stress a word.
      </GalleryNote>
    </div>
  );
};

/**
 * Prizes and Resources over an in-memory store, side by side with the document.
 *
 * The same component serves both — the only difference is the registry's
 * `hasUrl`, which is why Resources grows a link field and Prizes does not.
 * Switch between them to see one form answer to two categories.
 */
const TitledListFormDemo = () => {
  const [which, setWhich] = useState('prizes');
  const [rows, setRows]   = useState<Record<string, PackCategoryRow>>({
    prizes: {
      pack_id: 'demo', category_key: 'prizes', hidden: false, sort_order: null,
      content: { items: [
        { title: 'Best General', description: 'Most tournament points across the day.' },
        { title: 'Best Painted', description: 'Voted by the players, so bring your best.' },
      ] },
    },
    resources: {
      pack_id: 'demo', category_key: 'resources', hidden: false, sort_order: null,
      content: { items: [
        { title: 'Mission Pack', description: 'The six missions, in order.', url: 'https://example.com/missions' },
      ] },
    },
  });
  const [writes, setWrites] = useState(0);

  const save: SaveSection = async (_packId, key, content) => {
    setWrites(n => n + 1);
    setRows(prev => ({
      ...prev,
      [key]: { pack_id: 'demo', category_key: key, hidden: false, sort_order: null, content },
    }));
  };

  const entries = readTitledList(rows[which]?.content);

  return (
    <div className="w-full flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {['prizes', 'resources'].map(key => (
          <Button
            key={key}
            size="sm"
            variant={which === key ? 'filled' : 'outline'}
            color="secondary"
            onClick={() => setWhich(key)}
          >
            {CATEGORY_REGISTRY.find(c => c.key === key)?.label}
          </Button>
        ))}
        <span className="font-body text-xs text-gray-500">writes: {writes}</span>
      </div>

      <div className="w-full flex flex-col gap-3 lg:flex-row">
        <div className="w-full lg:w-80 shrink-0 bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-3">
          <TitledListForm
            key={which}
            pack={DEMO_PACK}
            rows={rows}
            schedule={[]}
            segments={DEMO_SEGMENTS}
            onSegmentChange={() => {}}
            onTypeChange={() => {}}
            games={[]}
            venues={[]}
            teams={[]}
            factions={[]}
            rulesets={BUNDLED_RULESETS}
            categoryKey={which}
            reload={async () => {}}
            onChange={() => {}}
            save={save}
          />
        </div>

        <div className="flex-1 min-w-0 bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
          <p className="font-body text-xs uppercase tracking-[1.2px] text-gray-500 mb-2">
            As the document renders it
          </p>
          {entries.length ? (
            <div className="w-full flex flex-col gap-3">
              {entries.map((entry, i) => (
                <div key={i} className="flex flex-col gap-0.5">
                  <p className="font-body font-bold text-base leading-6 text-white">
                    {entry.url
                      ? <a href={entry.url} target="_blank" rel="noreferrer noopener" className="text-primary-400 hover:underline">{entry.title}</a>
                      : entry.title}
                  </p>
                  {entry.description && (
                    <MarkdownBody className="text-base leading-6 text-gray-300">{entry.description}</MarkdownBody>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="font-body text-sm text-gray-500 italic">Nothing here yet.</p>
          )}
        </div>
      </div>

      <GalleryNote>
        Prizes used to be one markdown field, which made "Best General, Best
        Painted, and a wooden spoon" a paragraph the document could not lay out
        or count. Three prizes are three things. A resource's TITLE carries its
        link, so the clickable thing is the name rather than a bare address —
        the same reasoning as the checklist. Switching category remounts the
        form, so a pending write is flushed on the way out: type and immediately
        switch, and the counter still moves.
      </GalleryNote>
    </div>
  );
};

/**
 * The publish step over a stub pack, with the availability check answered from
 * a fixed set of taken slugs. Toggle the outstanding categories to watch the
 * gate open and close.
 */
/** A pack fixture with sensible defaults, so each demo states only what it is about. */
const demoPack = (over: Partial<Pack>): Pack => ({
  id: 'demo', name: 'July RTT', game_id: 'g1', location_id: null, host_location_id: null,
  starts_on: '2026-06-13', ends_on: null, starts_at: '10:00:00', format: null, event_style: null, description: null, owner_id: 'u1',
  status: 'draft', slug: null, banner_path: null, banner_aspect: null,
  timeline: 'one-day',
  schedule_shape: 'days', recurrence: 'none', interval_weeks: 1,
  days_of_week: [], week_of_month: null, until_date: null, round_length_weeks: 1, created_at: '', updated_at: '',
  team_mode: 'none', signup_locked: false, teams_public: false,
  registration_mode: 'none', address_override: null, player_cap: null, waitlist_open: true, scores_public: false, matches_arranged: false, dropped_public: true, cut_round: null, cut_top: null, scoring_scheme: null,
  ...over,
});

/**
 * Host & Location beside the Key Info card it feeds. The address field is the
 * point: blank shows the venue's own address, anything typed replaces it on
 * this event only, and a pack with no venue gets a row from it alone.
 */
const HostLocationFormDemo = () => {
  const [pack, setPack] = useState<Pack>(demoPack({ location_id: 'v1' }));
  const venues: LocationOption[] = [
    { id: 'v1', name: 'Gaming Arena',       address: '2/86 Cottrell Street, Werribee, VIC', icon: '🎲' },
    { id: 'v2', name: 'Battleground North', address: '14 High Street, Preston, VIC' },
  ];
  const venue = venues.find(v => v.id === pack.location_id) ?? null;
  const info = keyInfoRows(pack, venue);

  return (
    <div className="w-full flex flex-col gap-3">
      <div className="w-full flex flex-col gap-3 lg:flex-row">
        <div className="w-full lg:w-72 shrink-0 bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-3">
          <HostLocationForm
            pack={pack}
            rows={{}}
            schedule={[]}
            segments={DEMO_SEGMENTS}
            onSegmentChange={() => {}}
            onTypeChange={() => {}}
            games={[]}
            venues={venues}
            teams={[]}
            factions={[]}
            rulesets={BUNDLED_RULESETS}
            categoryKey="host-location"
            reload={async () => {}}
            onChange={patch => setPack(prev => ({ ...prev, ...patch }) as Pack)}
          />
        </div>
        <div className="flex-1 min-w-0 bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
          <p className="font-body text-xs uppercase tracking-[1.2px] text-gray-500 mb-2">
            Key Info, as the document renders it
          </p>
          {info.length ? <KeyInfoCard rows={info} /> : <EmptySection hint="No venue and no address." />}
        </div>
      </div>
      <GalleryNote>
        Split out of Event Basics: what the event is on one row of the nav, whose
        it is and where on the next. The address is an OVERRIDE — the venue's own
        record belongs to BattlePlan and to every other event held there, so
        typing here changes this page and the calendar entry, and nothing else.
        Blank means the venue's address, which is why that is the placeholder.
        The Host picker only appears for someone who runs a club — it reads your
        own clubs, so signed out there is none.
      </GalleryNote>
    </div>
  );
};

/**
 * The Registration form over an in-memory section and roster, with the
 * document's rendering beside it. The mode is the thing to switch: Link out
 * shows a URL field and renders the link; On BattlePack hides the link, brings
 * up the roster, and the document says what the button will do.
 */
/**
 * Scoring beside the standings it produces. Three rounds, four players (one
 * waitlisted, so absent from the table), two teams, and one score a player
 * reported that nobody has confirmed — amber in the form, amber with a mark
 * in the table, counting for nothing in the totals until Confirm is pressed.
 */
/** The scoring demos' game: Warhammer 40,000, which ranks on record by default. */
const DEMO_GAMES: GameOption[] = [
  { id: 'g1', name: 'Warhammer 40,000', slug: 'warhammer-40-000', icon: null, image: null, default_ruleset_id: 'record' },
];

const ScoringFormDemo = () => {
  const [pack, setPack] = useState<Pack>(demoPack({ registration_mode: 'battlepack', team_mode: 'organiser' }));
  const schedule: ScheduleItem[] = [
    { id: 'it-1', pack_id: 'demo', segment_id: 'sg-1', ordinal: 1, kind: 'round', label: null, duration_minutes: 150 },
    { id: 'it-2', pack_id: 'demo', segment_id: 'sg-1', ordinal: 2, kind: 'break', label: 'Lunch', duration_minutes: 45 },
    { id: 'it-3', pack_id: 'demo', segment_id: 'sg-1', ordinal: 3, kind: 'round', label: null, duration_minutes: 150 },
    { id: 'it-4', pack_id: 'demo', segment_id: 'sg-1', ordinal: 4, kind: 'round', label: null, duration_minutes: 150 },
  ];
  const teams: Team[] = [
    { id: 't1', name: 'Forces of Good', sort_order: 0, capacity: null, count: 2 },
    { id: 't2', name: 'Forces of Evil', sort_order: 1, capacity: null, count: 1 },
  ];
  const roster: Participant[] = [
    { user_id: 'u2', handle: 'brushwright', avatar_path: null, joined_at: '2026-11-29T00:00:00Z', added_by: null, faction_id: null, faction_name: null, team_id: 't1', waitlisted: false, waitlisted_at: null, dropped_at: null, guest: false },
    { user_id: 'u3', handle: 'dicegoblin',  avatar_path: null, joined_at: '2026-11-30T00:00:00Z', added_by: null, faction_id: null, faction_name: null, team_id: 't2', waitlisted: false, waitlisted_at: null, dropped_at: null, guest: false },
    { user_id: 'u4', handle: 'shopfloor',   avatar_path: null, joined_at: '2026-11-30T00:00:00Z', added_by: 'u1', faction_id: null, faction_name: null, team_id: 't1', waitlisted: false, waitlisted_at: null, dropped_at: null, guest: false },
    { user_id: 'u5', handle: 'latecomer',   avatar_path: null, joined_at: '2026-12-01T00:00:00Z', added_by: null, faction_id: null, faction_name: null, team_id: null, waitlisted: true,  waitlisted_at: '2026-12-01T00:00:00Z', dropped_at: null, guest: false },
  ];
  const [scores, setScores] = useState<Score[]>([
    { id: 's1', pack_id: 'demo', user_id: 'u2', segment_id: null, item_id: 'it-1', points: 14, status: 'confirmed', confirmed_at: '2026-06-13T12:00:00Z', match_id: null },
    { id: 's2', pack_id: 'demo', user_id: 'u3', segment_id: null, item_id: 'it-1', points: 6,  status: 'confirmed', confirmed_at: '2026-06-13T12:00:00Z', match_id: null },
    { id: 's3', pack_id: 'demo', user_id: 'u4', segment_id: null, item_id: 'it-1', points: 11, status: 'confirmed', confirmed_at: '2026-06-13T12:00:00Z', match_id: null },
    { id: 's4', pack_id: 'demo', user_id: 'u2', segment_id: null, item_id: 'it-3', points: 9,  status: 'confirmed', confirmed_at: '2026-06-13T15:00:00Z', match_id: null },
    { id: 's5', pack_id: 'demo', user_id: 'u3', segment_id: null, item_id: 'it-3', points: 17, status: 'reported',  confirmed_at: null, match_id: null },
  ]);
  const scoresRef = useRef(scores);
  const putScores = (next: Score[]) => { scoresRef.current = next; setScores(next); };
  const [nextId, setNextId] = useState(6);

  const ops: ScoreOps = useMemo(() => ({
    roster: async () => roster,
    scores: async () => scoresRef.current,
    set: async (_packId, userId, roundId, points) => {
      const rest = scoresRef.current.filter(s => !(s.user_id === userId && (s.segment_id ?? s.item_id) === roundId));
      if (points == null) { putScores(rest); return; }
      putScores([...rest, {
        id: `s${nextId}`, pack_id: 'demo', user_id: userId, segment_id: null, item_id: roundId,
        points, status: 'confirmed', confirmed_at: new Date().toISOString(), match_id: null,
      }]);
      setNextId(n => n + 1);
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [nextId]);

  const scoringCategory = CATEGORY_REGISTRY.find(c => c.key === 'scoring')!;
  const byUser = new Map(roster.map(p => [p.user_id, p]));
  const scoreRows = scores.flatMap(s => {
    const p = byUser.get(s.user_id);
    if (!p || p.waitlisted) return [];
    return [{ handle: p.handle, team_id: p.team_id, round_id: s.segment_id ?? s.item_id ?? '', points: s.points, status: s.status }];
  });

  return (
    <div className="w-full flex flex-col gap-3">
      <div className="w-full flex flex-col gap-3 lg:flex-row">
        <div className="w-full lg:w-72 shrink-0 bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-3">
          <ScoringForm
            pack={pack}
            rows={{}}
            schedule={schedule}
            segments={DEMO_SEGMENTS}
            onSegmentChange={() => {}}
            onTypeChange={() => {}}
            games={DEMO_GAMES}
            venues={[]}
            teams={teams}
            factions={[]}
            rulesets={BUNDLED_RULESETS}
            categoryKey="scoring"
            onChange={patch => {
              if (typeof patch.scores_public === 'boolean') setPack(p => ({ ...p, scores_public: patch.scores_public as boolean }));
              if (typeof patch.matches_arranged === 'boolean') setPack(p => ({ ...p, matches_arranged: patch.matches_arranged as boolean }));
              if (typeof patch.dropped_public === 'boolean') setPack(p => ({ ...p, dropped_public: patch.dropped_public as boolean }));
            }}
            reload={async () => {}}
            ops={ops}
          />
        </div>

        <div className="flex-1 min-w-0 bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4 flex flex-col gap-6">
          <div>
            <p className="font-body text-xs uppercase tracking-[1.2px] text-gray-500 mb-2">
              As the editor's document renders it
            </p>
            {categoryBody({
              category: scoringCategory, pack, rows: {}, segments: DEMO_SEGMENTS, schedule, teams,
              scores: scoreRows,
              editing: { onSelectSegment: () => {}, onMoveSegment: () => {} },
            })}
          </div>
          <div>
            <p className="font-body text-xs uppercase tracking-[1.2px] text-gray-500 mb-2">
              As a reader sees it
            </p>
            {categoryBody({
              category: scoringCategory, pack, rows: {}, segments: DEMO_SEGMENTS, schedule, teams,
              // A reader gets confirmed rows, and only once the switch is on.
              scores: pack.scores_public ? scoreRows.filter(s => s.status === 'confirmed') : [],
            })}
          </div>
        </div>
      </div>
      <p className="font-body text-xs text-gray-500">
        Pick a round from the strip and type a number per player. The amber 17 is a player's own report:
        Confirm it, or type over it, and the totals move. Tick the switch to see the reader's table fill in.
      </p>
    </div>
  );
};

// ── SchemeProposalDemo ───────────────────────────────────────────────────────

/**
 * A PROPOSED redesign of the Scheme half of PairingsForm, built here first so
 * it can be judged before the live form changes (Chris, 2026-12-08). The
 * Scheme shape underneath is exactly today's — nothing here needs a
 * migration — so once agreed it replaces the markup under
 * `part="scheme"` and writes through `onChange` as now. Three ideas:
 *
 *   - RULESETS are stacked tiles with their summary, the game's default
 *     first and named, and a "Custom" tile that lights once the scheme no
 *     longer matches any of them.
 *   - RESULTS are PAIRS: a win and the loss it implies are one card, a draw
 *     is one row. The "Other player gets" select goes, because `opposite`
 *     IS the pairing and need not be stated twice.
 *   - TIEBREAKERS are ranked Selects — 1., 2., 3., then "then…" — in place
 *     of three icon buttons per row. Picking one already used swaps them.
 */

/** Two outcomes as one card: a result and what the other player gets; a draw is one row. */
interface OutcomePair { a: SchemeOutcome; b: SchemeOutcome | null; self: boolean }

const pairsOf = (scheme: Scheme): OutcomePair[] => {
  const seen = new Set<string>();
  const pairs: OutcomePair[] = [];
  for (const o of scheme.outcomes) {
    if (seen.has(o.key)) continue;
    seen.add(o.key);
    if (o.opposite === o.key) { pairs.push({ a: o, b: null, self: true }); continue; }
    const b = scheme.outcomes.find(x => x.key === o.opposite) ?? null;
    if (b) seen.add(b.key);
    // The better side leads, so a loss listed first in the data still reads as a result.
    if (b && b.points > o.points) pairs.push({ a: b, b: o, self: false });
    else pairs.push({ a: o, b, self: false });
  }
  return pairs;
};

/** Whether a scheme is still the ruleset it came from: same outcomes, same bye. */
const sameScheme = (x: Scheme, y: Scheme) =>
  x.outcomes.length === y.outcomes.length
  && x.outcomes.every((o, i) => {
    const p = y.outcomes[i];
    return o.key === p.key && o.label === p.label && o.points === p.points && o.opposite === p.opposite
      && (o.min_margin ?? null) === (p.min_margin ?? null);
  })
  && x.bye.outcome === y.bye.outcome;

const SchemeProposalDemo = () => {
  const rulesets = BUNDLED_RULESETS;
  const gameName = 'Warhammer 40,000';
  const fallback = rulesets.find(r => r.id === 'record') ?? null;
  const ordered  = fallback ? [fallback, ...rulesets.filter(r => r.id !== fallback.id)] : rulesets;

  const [scheme, setScheme] = useState<Scheme>(() => ({ ...(fallback ?? rulesets[0]).scheme, tiebreakers: ['sos', 'game_points', 'game_points_diff'] }));
  /** Number boxes, keyed outcome:field, committed on blur so a half-typed "0." is not a value. */
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const vp = scheme.game_points === 'vp';
  const put = (next: Scheme) => setScheme(next);
  const putOutcome = (key: string, patch: Partial<SchemeOutcome>) =>
    put({ ...scheme, outcomes: scheme.outcomes.map(o => (o.key === key ? { ...o, ...patch } : o)) });

  const show = (n: number | null | undefined) => (n == null ? '' : String(n));
  const commitNumber = (draftKey: string, apply: (n: number | null) => void) => {
    const raw = drafts[draftKey];
    setDrafts(d => { const rest = { ...d }; delete rest[draftKey]; return rest; });
    if (raw == null) return;
    const t = raw.trim();
    if (!t) { apply(null); return; }
    const n = Number(t);
    if (Number.isFinite(n)) apply(n);
  };
  const numberBox = (id: string, draftKey: string, value: number | null | undefined, apply: (n: number | null) => void, placeholder?: string, aria?: string) => (
    <Input
      id={id}
      aria-label={aria ?? id}
      size="sm"
      type="number"
      inputMode="decimal"
      step="any"
      placeholder={placeholder}
      value={drafts[draftKey] ?? show(value)}
      onChange={e => setDrafts(d => ({ ...d, [draftKey]: e.target.value }))}
      onBlur={() => commitNumber(draftKey, apply)}
      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
    />
  );

  // ── Rulesets ──
  const matched = rulesets.find(r => sameScheme(scheme, r.scheme)) ?? null;
  const applyRuleset = (r: Ruleset) => put({ ...r.scheme, game_points: scheme.game_points, tiebreakers: scheme.tiebreakers });

  // ── Results ──
  const pairs   = pairsOf(scheme);
  const winners = winningKeys(scheme);
  const keyFor  = (base: string) => { let k = base; let i = 2; while (scheme.outcomes.some(o => o.key === k)) k = `${base}-${i++}`; return k; };
  const addPair = () => {
    const win = keyFor('win'); const loss = keyFor('loss');
    put({ ...scheme, outcomes: [...scheme.outcomes,
      { key: win,  label: 'New win',  points: 0, opposite: loss },
      { key: loss, label: 'New loss', points: 0, opposite: win  },
    ] });
  };
  const addDraw = () => { const k = keyFor('draw'); put({ ...scheme, outcomes: [...scheme.outcomes, { key: k, label: 'New draw', points: 0, opposite: k }] }); };
  const removePair = (p: OutcomePair) => {
    const gone = new Set([p.a.key, p.b?.key].filter((x): x is string => !!x));
    const rest = scheme.outcomes.filter(o => !gone.has(o.key));
    put({ ...scheme, outcomes: rest, bye: { ...scheme.bye, outcome: gone.has(scheme.bye.outcome ?? '') ? rest[0]?.key ?? null : scheme.bye.outcome } });
  };
  /** Two outcomes is the least a scheme can have. */
  const canRemove = (p: OutcomePair) => scheme.outcomes.length - (p.b ? 2 : 1) >= 2;

  // ── Tiebreakers ──
  const tiebreakers = schemeTiebreakers(scheme);
  const available   = TIEBREAKERS.filter(t => vp || !t.needsVp);
  const unused      = available.filter(t => !tiebreakers.includes(t.key));
  const setRank = (i: number, key: Tiebreaker | '') => {
    const list = [...tiebreakers];
    if (!key) list.splice(i, 1);
    else {
      const j = list.indexOf(key);
      if (j >= 0 && j !== i) list[j] = list[i];   // the one it displaces takes its old place
      list[i] = key;
    }
    put({ ...scheme, tiebreakers: list });
  };
  const addRank = (key: Tiebreaker) => put({ ...scheme, tiebreakers: [...tiebreakers, key] });
  const tbLabel = (k: Tiebreaker) => TIEBREAKERS.find(t => t.key === k)!;

  // ── What it adds up to, for the box beside the form ──
  const sentence = [
    pairs.map(p => (p.self ? `${p.a.label} ${p.a.points} each` : `${p.a.label} ${p.a.points}, ${p.b!.label} ${p.b!.points}`)).join('; '),
    scheme.bye.outcome
      ? `a bye scores a ${outcomeLabel(scheme, scheme.bye.outcome).toLowerCase()}${vp && scheme.bye.game_points != null ? ` and ${scheme.bye.game_points} game points` : ''}`
      : null,
    tiebreakers.length ? `ties go to ${tiebreakers.map(k => tbLabel(k).label.toLowerCase()).join(', then ')}` : 'equal points stay level',
  ].filter(Boolean).join('. ') + '.';
  const columns = ['#', 'Player', 'Record', 'R1', 'R2', 'R3', 'Total', ...tiebreakers.map(k => tbLabel(k).short)];

  return (
    <div className="w-full flex flex-col gap-3">
      <div className="w-full flex flex-col gap-3 lg:flex-row">
        <div className="w-full lg:w-72 shrink-0 bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-3 space-y-6">
          <PanelSection title="Ruleset">
            <p className="font-body text-xs text-gray-400">
              Where the scheme starts. Pick one, then change any label or number below.
            </p>
            <div role="radiogroup" aria-label="Ruleset" className="flex flex-col gap-1.5">
              {ordered.map(r => (
                <PickerTile
                  key={r.id}
                  align="start"
                  title={r.name}
                  description={r.id === fallback?.id ? `${gameName}'s default. ${r.summary}` : r.summary}
                  selected={matched?.id === r.id}
                  onSelect={() => applyRuleset(r)}
                />
              ))}
              {!matched && (
                <PickerTile
                  align="start"
                  title="Custom"
                  description="Started from a ruleset and changed below. Pick one to start over."
                  selected
                />
              )}
            </div>
          </PanelSection>

          <PanelSection title="Results">
            <p className="font-body text-xs text-gray-400">
              What a match is worth. Each card is one result and what the other player gets for it.
            </p>
            <ul className="flex flex-col gap-1.5">
              {pairs.map(p => (
                <li key={p.a.key} className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 flex flex-col gap-1.5">
                  {[p.a, p.b].filter((o): o is SchemeOutcome => !!o).map((o, i) => (
                    <div key={o.key} className="flex items-center gap-2">
                      <span className="font-body text-xs text-gray-500 w-5 shrink-0 text-right">{i === 1 ? 'vs' : ''}</span>
                      <div className="flex-1 min-w-0">
                        <Input
                          id={`proposal-${o.key}-label`}
                          aria-label="Result"
                          size="sm"
                          value={o.label}
                          onChange={e => putOutcome(o.key, { label: e.target.value })}
                        />
                      </div>
                      <div className="w-14 shrink-0">
                        {numberBox(`proposal-${o.key}-points`, `${o.key}:points`, o.points, n => { if (n != null) putOutcome(o.key, { points: n }); }, undefined, `Points for ${o.label}`)}
                      </div>
                      <div className="w-8 shrink-0 flex justify-end">
                        {i === 0 && (
                          <span title={canRemove(p) ? undefined : 'A scheme needs at least two results.'}>
                            <Button size="sm" variant="ghost" color="danger" aria-label={`Remove ${p.a.label}`} disabled={!canRemove(p)} onClick={() => removePair(p)}>
                              <TrashBinMinimalistic className="w-4 h-4" />
                            </Button>
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                  {p.self && <p className="font-body text-xs text-gray-500 pl-7">Both players score it.</p>}
                  {vp && winners.includes(p.a.key) && (
                    <div className="flex items-center gap-2 pl-7">
                      <span className="font-body text-xs text-gray-500 shrink-0">Won by</span>
                      <div className="w-14 shrink-0">
                        {numberBox(`proposal-${p.a.key}-margin`, `${p.a.key}:margin`, p.a.min_margin, n => putOutcome(p.a.key, { min_margin: n }), 'any', `Margin for ${p.a.label}`)}
                      </div>
                      <span className="font-body text-xs text-gray-500">or more</span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" onClick={addPair}>Add a win and loss</Button>
              <Button size="sm" variant="ghost" onClick={addDraw}>Add a draw</Button>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-body text-xs text-gray-500 shrink-0">A bye counts as</span>
              <div className="flex-1 min-w-0">
                <Select
                  size="sm"
                  aria-label="What a bye scores"
                  value={scheme.bye.outcome ?? ''}
                  onChange={e => put({ ...scheme, bye: { ...scheme.bye, outcome: e.target.value || null } })}
                  options={scheme.outcomes.map(o => ({ value: o.key, label: o.label }))}
                />
              </div>
              {vp && (
                <div className="w-14 shrink-0">
                  {numberBox('proposal-bye-gp', 'bye:gp', scheme.bye.game_points, n => put({ ...scheme, bye: { ...scheme.bye, game_points: n } }), 'VP', 'Game points for a bye')}
                </div>
              )}
            </div>

            <Checkbox
              label="Record game points with each result"
              helperText="Victory points, goals, kills — the game's own score. Margins and the game-point tiebreakers need it."
              checked={vp}
              onChange={e => put({ ...scheme, game_points: e.target.checked ? 'vp' : 'none' })}
            />
          </PanelSection>

          <PanelSection title="Tiebreakers">
            <p className="font-body text-xs text-gray-400">
              When players are level on points, in this order.
            </p>
            <ol className="flex flex-col gap-1.5">
              {tiebreakers.map((k, i) => (
                <li key={k} className="flex items-center gap-2">
                  <span className="font-body text-xs text-gray-500 w-8 shrink-0 text-right">{i + 1}.</span>
                  <div className="flex-1 min-w-0">
                    <Select
                      size="sm"
                      aria-label={`Tiebreaker ${i + 1}`}
                      value={k}
                      onChange={e => setRank(i, e.target.value as Tiebreaker | '')}
                      options={[
                        ...available.map(t => ({ value: t.key, label: t.label })),
                        { value: '', label: '— remove —' },
                      ]}
                    />
                  </div>
                </li>
              ))}
              {unused.length > 0 && (
                <li className="flex items-center gap-2">
                  <span className="font-body text-xs text-gray-500 w-8 shrink-0 text-right">{tiebreakers.length === 0 ? '1.' : 'then'}</span>
                  <div className="flex-1 min-w-0">
                    <Select
                      size="sm"
                      aria-label="Add a tiebreaker"
                      value=""
                      onChange={e => { if (e.target.value) addRank(e.target.value as Tiebreaker); }}
                      options={[{ value: '', label: 'Add a tiebreaker…' }, ...unused.map(t => ({ value: t.key, label: t.label }))]}
                    />
                  </div>
                </li>
              )}
            </ol>
            <p className="font-body text-xs text-gray-400">
              {tiebreakers.length === 0 ? 'Equal points stay level.' : tbLabel(tiebreakers[0]).hint}
            </p>
          </PanelSection>
        </div>

        <div className="flex-1 min-w-0 bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4 flex flex-col gap-5">
          <div>
            <p className="font-body text-xs uppercase tracking-[1.2px] text-gray-500 mb-2">What it adds up to</p>
            <p className="font-body text-sm text-gray-200">{sentence}</p>
          </div>
          <div>
            <p className="font-body text-xs uppercase tracking-[1.2px] text-gray-500 mb-2">Standings columns</p>
            <div className="flex flex-wrap gap-1">
              {columns.map((c, i) => (
                <span key={`${c}-${i}`} className="px-2 py-0.5 rounded bg-gray-900 border border-gray-700 font-body text-xs text-gray-300">{c}</span>
              ))}
            </div>
          </div>
          <div>
            <p className="font-body text-xs uppercase tracking-[1.2px] text-gray-500 mb-2">Stored as</p>
            <ul className="font-mono text-[11px] leading-4 text-gray-400">
              {scheme.outcomes.map(o => (
                <li key={o.key}>{o.key}: {o.points} pts, other player gets {o.opposite}{o.min_margin != null ? `, margin ${o.min_margin}` : ''}</li>
              ))}
              <li>bye: {scheme.bye.outcome ?? 'none'}{scheme.bye.game_points != null ? ` at ${scheme.bye.game_points} GP` : ''}</li>
            </ul>
          </div>
        </div>
      </div>
      <p className="font-body text-xs text-gray-500">
        A PROPOSAL, not the live form: the same Scheme underneath, laid out differently. Rulesets are tiles
        rather than chips, so the summary is read rather than hovered; a result and what it means for the other
        player are one card, so nothing is stated twice; tiebreakers are ranked selects — pick one already in
        use and the two swap places. Change anything and the Ruleset tile moves to Custom; pick a tile to go
        back. The live form would also ask before replacing a scheme that has matches scored by it.
      </p>
    </div>
  );
};

/**
 * The Scoring panel in MATCHES mode, over an in-memory scheme and match list,
 * with the document beside it. Three rounds, four going players. Round 1 has
 * a confirmed 14–9 win and a result one player reported that nobody has
 * confirmed — amber, with Confirm; round 2 has a pairing with nothing said.
 * The scheme is editable: rename an outcome or change its points and the
 * table re-derives; reorder the tiebreakers and the columns follow. Round 3
 * is empty, so "Pair this round" runs the Swiss generator over the standing
 * the first two rounds produced; round 2 has only a pending match, so it
 * offers "Re-pair". Round 1 is the only round with results, so "Round robin"
 * fills rounds 2 and 3 around it — with four players and two pairs already
 * met, exactly the two rounds left. "Top 4 from here" on round 2 (or "Top
 * 2" on round 3) makes a knockout of the rest: "Pair the bracket" seeds it
 * from round 1's standing. Type both game points on a pending match and
 * "From the scores" names the result they imply — with the Age of Sigmar
 * preset, a major win at five or more. Switching to Points is what the live form offers too;
 * here it simply empties the matches, where the database would refuse.
 */
const PairingsFormDemo = () => {
  const [pack, setPack] = useState<Pack>(demoPack({
    registration_mode: 'battlepack', scoring_scheme: SCHEME_PRESETS[0].scheme,
  }));
  const schedule: ScheduleItem[] = [
    { id: 'it-1', pack_id: 'demo', segment_id: 'sg-1', ordinal: 1, kind: 'round', label: null, duration_minutes: 150 },
    { id: 'it-2', pack_id: 'demo', segment_id: 'sg-1', ordinal: 2, kind: 'break', label: 'Lunch', duration_minutes: 45 },
    { id: 'it-3', pack_id: 'demo', segment_id: 'sg-1', ordinal: 3, kind: 'round', label: null, duration_minutes: 150 },
    { id: 'it-4', pack_id: 'demo', segment_id: 'sg-1', ordinal: 4, kind: 'round', label: null, duration_minutes: 150 },
  ];
  const roster: Participant[] = [
    { user_id: 'u2', handle: 'brushwright', avatar_path: null, joined_at: '2026-11-29T00:00:00Z', added_by: null, faction_id: null, faction_name: null, team_id: null, waitlisted: false, waitlisted_at: null, dropped_at: null, guest: false },
    { user_id: 'u3', handle: 'dicegoblin',  avatar_path: null, joined_at: '2026-11-30T00:00:00Z', added_by: null, faction_id: null, faction_name: null, team_id: null, waitlisted: false, waitlisted_at: null, dropped_at: null, guest: false },
    { user_id: 'u4', handle: 'shopfloor',   avatar_path: null, joined_at: '2026-11-30T00:00:00Z', added_by: 'u1', faction_id: null, faction_name: null, team_id: null, waitlisted: false, waitlisted_at: null, dropped_at: null, guest: false },
    { user_id: 'u5', handle: 'tablesmith',  avatar_path: null, joined_at: '2026-12-01T00:00:00Z', added_by: null, faction_id: null, faction_name: null, team_id: null, waitlisted: false, waitlisted_at: null, dropped_at: '2026-06-13T13:00:00Z', guest: false },
    { user_id: 'u6', handle: 'latecomer',   avatar_path: null, joined_at: '2026-12-01T00:00:00Z', added_by: null, faction_id: null, faction_name: null, team_id: null, waitlisted: true,  waitlisted_at: '2026-12-01T00:00:00Z', dropped_at: null, guest: false },
    // A walk-in: no account, named by the organiser, written without the @.
    { user_id: 'u7', handle: 'Dave W.',     avatar_path: null, joined_at: '2026-06-13T09:00:00Z', added_by: 'u1', faction_id: null, faction_name: null, team_id: null, waitlisted: false, waitlisted_at: null, dropped_at: null, guest: true },
  ];
  const [matches, setMatches] = useState<Match[]>([
    { id: 'm1', pack_id: 'demo', segment_id: null, item_id: 'it-1', table_label: '1', player_a: 'u2', player_b: 'u3', outcome_a: 'win', outcome_b: 'loss', game_points_a: 14, game_points_b: 9, status: 'confirmed', reported_by: null, confirmed_at: '2026-06-13T12:00:00Z', created_by: null },
    { id: 'm2', pack_id: 'demo', segment_id: null, item_id: 'it-1', table_label: '2', player_a: 'u4', player_b: 'u5', outcome_a: 'draw', outcome_b: 'draw', game_points_a: 11, game_points_b: 11, status: 'reported', reported_by: 'u4', confirmed_at: null, created_by: null },
    { id: 'm3', pack_id: 'demo', segment_id: null, item_id: 'it-3', table_label: '1', player_a: 'u2', player_b: 'u4', outcome_a: null, outcome_b: null, game_points_a: null, game_points_b: null, status: 'pending', reported_by: null, confirmed_at: null, created_by: 'u2' },
    { id: 'm4', pack_id: 'demo', segment_id: null, item_id: 'it-3', table_label: '2', player_a: 'u3', player_b: 'u7', outcome_a: null, outcome_b: null, game_points_a: null, game_points_b: null, status: 'pending', reported_by: null, confirmed_at: null, created_by: null },
  ]);
  const matchesRef = useRef(matches);
  const putMatches = (next: Match[]) => { matchesRef.current = next; setMatches(next); };
  const [nextId, setNextId] = useState(5);

  const ops: MatchOps = useMemo(() => ({
    roster: async () => roster,
    matches: async () => matchesRef.current,
    set: async (_packId, input: MatchInput) => {
      const scheme = pack.scoring_scheme ?? SCHEME_PRESETS[0].scheme;
      const outcome = input.b == null ? (input.outcome ?? scheme.bye.outcome) : (input.outcome ?? null);
      const existing = input.matchId ? matchesRef.current.find(m => m.id === input.matchId) : undefined;
      const id = input.matchId ?? `m${nextId}`;
      const row: Match = {
        id, pack_id: 'demo', segment_id: null, item_id: input.roundId,
        table_label: input.tableLabel ?? null, player_a: input.a, player_b: input.b,
        outcome_a: outcome, outcome_b: input.b == null || !outcome ? null : schemeOutcome(scheme, outcome)?.opposite ?? null,
        game_points_a: outcome ? (input.gpA ?? (input.b == null ? scheme.bye.game_points : null)) : null,
        game_points_b: outcome && input.b != null ? input.gpB ?? null : null,
        status: outcome ? 'confirmed' : 'pending',
        reported_by: outcome ? existing?.reported_by ?? null : null,
        confirmed_at: outcome ? new Date().toISOString() : null,
        created_by: existing?.created_by ?? null,
      };
      putMatches([...matchesRef.current.filter(m => m.id !== id), row]);
      if (!input.matchId) setNextId(n => n + 1);
      return id;
    },
    remove: async (_packId, matchId) => putMatches(matchesRef.current.filter(m => m.id !== matchId)),
    // What battlepack_set_pairings does: the round's matches go, the new
    // ones land pending — except a bye, which is confirmed on the spot at
    // what the scheme says a bye scores.
    pair: async (_packId, roundId, pairs) => {
      const scheme = pack.scoring_scheme ?? SCHEME_PRESETS[0].scheme;
      const made: Match[] = pairs.map((pr, i) => ({
        id: `m${nextId + i}`, pack_id: 'demo', segment_id: null, item_id: roundId,
        table_label: pr.table, player_a: pr.a, player_b: pr.b,
        outcome_a: pr.b == null ? scheme.bye.outcome : null, outcome_b: null,
        game_points_a: pr.b == null ? scheme.bye.game_points : null, game_points_b: null,
        status: pr.b == null ? 'confirmed' : 'pending', reported_by: null,
        confirmed_at: pr.b == null ? new Date().toISOString() : null,
        created_by: null,
      }));
      putMatches([...matchesRef.current.filter(m => m.item_id !== roundId), ...made]);
      setNextId(n => n + pairs.length);
      return pairs.length;
    },
    tables: async () => ['Window table', 'Table 2', 'Table 3'],
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [nextId, pack.scoring_scheme]);

  const scoringCategory  = CATEGORY_REGISTRY.find(c => c.key === 'scoring')!;
  const pairingsCategory = CATEGORY_REGISTRY.find(c => c.key === 'pairings')!;
  const byUser = new Map(roster.map(p => [p.user_id, p]));
  const scheme = pack.scoring_scheme;
  // What the database derives on confirm: one confirmed score per player.
  const scoreRows = scheme ? matches.flatMap(m => {
    if (m.status !== 'confirmed' || !m.outcome_a) return [];
    const out = [];
    const a = byUser.get(m.player_a);
    if (a) out.push({ handle: a.handle, team_id: null, round_id: m.item_id ?? '', points: schemeOutcome(scheme, m.outcome_a)?.points ?? 0, status: 'confirmed' as const });
    const b = m.player_b ? byUser.get(m.player_b) : null;
    if (b && m.outcome_b) out.push({ handle: b.handle, team_id: null, round_id: m.item_id ?? '', points: schemeOutcome(scheme, m.outcome_b)?.points ?? 0, status: 'confirmed' as const });
    return out;
  }) : [];
  const matchRows = matches.flatMap(m => {
    const a = byUser.get(m.player_a);
    if (!a) return [];
    return [{
      round_id: m.item_id ?? '', table_label: m.table_label, a: a.handle,
      b: m.player_b ? byUser.get(m.player_b)?.handle ?? null : null,
      outcome_a: m.outcome_a, outcome_b: m.outcome_b, game_points_a: m.game_points_a, game_points_b: m.game_points_b,
      status: m.status,
    }];
  });
  const readerRows = matchRows.map(m => (m.status === 'confirmed' ? m : {
    ...m, outcome_a: null, outcome_b: null, game_points_a: null, game_points_b: null, status: 'pending' as const,
  }));

  return (
    <div className="w-full flex flex-col gap-3">
      <div className="w-full flex flex-col gap-3 lg:flex-row">
        <div className="w-full lg:w-72 shrink-0 bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-3">
          <ScoringForm
            pack={pack}
            rows={{}}
            schedule={schedule}
            segments={DEMO_SEGMENTS}
            onSegmentChange={() => {}}
            onTypeChange={() => {}}
            games={DEMO_GAMES}
            venues={[]}
            teams={[]}
            factions={[]}
            rulesets={BUNDLED_RULESETS}
            categoryKey="scoring"
            onChange={patch => {
              setPack(p => ({ ...p, ...(patch as Partial<Pack>) }));
              if ('scoring_scheme' in patch && patch.scoring_scheme == null) putMatches([]);
            }}
            reload={async () => {}}
            matchOps={ops}
          />
          {/* The Pairings category's form, as the editor shows it beneath
              Scoring in the nav. The two share the in-memory matches. */}
          {pack.scoring_scheme && (
            <div className="mt-5 pt-5 border-t border-gray-700">
              <PairingsForm
                pack={pack}
                rows={{}}
                schedule={schedule}
                segments={DEMO_SEGMENTS}
                onSegmentChange={() => {}}
                onTypeChange={() => {}}
                games={DEMO_GAMES}
                venues={[]}
                teams={[]}
                factions={[]}
                rulesets={BUNDLED_RULESETS}
                categoryKey="pairings"
                onChange={patch => setPack(p => ({ ...p, ...(patch as Partial<Pack>) }))}
                reload={async () => {}}
                ops={ops}
                part="pairings"
              />
            </div>
          )}
        </div>

        <div className="flex-1 min-w-0 bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4 flex flex-col gap-6">
          <div>
            <p className="font-body text-xs uppercase tracking-[1.2px] text-gray-500 mb-2">
              As the editor's document renders it — Standings, then Pairings
            </p>
            <div className="flex flex-col gap-6">
              {categoryBody({
                category: scoringCategory, pack, rows: {}, segments: DEMO_SEGMENTS, schedule, teams: [],
                scores: scoreRows, matches: matchRows,
                dropped: ['tablesmith'],
                guests: ['Dave W.'],
                editing: { onSelectSegment: () => {}, onMoveSegment: () => {} },
              })}
              {categoryBody({
                category: pairingsCategory, pack, rows: {}, segments: DEMO_SEGMENTS, schedule, teams: [],
                scores: scoreRows, matches: matchRows,
                dropped: ['tablesmith'],
                guests: ['Dave W.'],
                editing: { onSelectSegment: () => {}, onMoveSegment: () => {} },
              })}
            </div>
          </div>
          <div>
            <p className="font-body text-xs uppercase tracking-[1.2px] text-gray-500 mb-2">
              As a reader sees it
            </p>
            <div className="flex flex-col gap-6">
              {categoryBody({
                category: scoringCategory, pack, rows: {}, segments: DEMO_SEGMENTS, schedule, teams: [],
                scores: pack.scores_public ? scoreRows : [],
                matches: pack.scores_public ? readerRows : [],
                dropped: ['tablesmith'],
                guests: ['Dave W.'],
              })}
              {categoryBody({
                category: pairingsCategory, pack, rows: {}, segments: DEMO_SEGMENTS, schedule, teams: [],
                scores: pack.scores_public ? scoreRows : [],
                matches: pack.scores_public ? readerRows : [],
                dropped: ['tablesmith'],
                guests: ['Dave W.'],
              })}
            </div>
          </div>
        </div>
      </div>
      <p className="font-body text-xs text-gray-500">
        Pick a round, click a result to confirm it, and the record, totals and strength of schedule move.
        The amber draw on table 2 is a player's report: Confirm it or click another result. Round 3 is
        empty — Pair this round seats everyone by standing, nobody against someone they have played, at
        the venue's tables; round 2 offers Re-pair instead. Round robin fills rounds 2 and 3 together so
        that everyone has played everyone once round 1 is counted. Pick "Top 4 from here" on round 2 and
        rounds 2 and 3 become Semi-finals and Final, paired from round 1's standing and then from the
        winners. Type both game points on a pending match and "From the scores" offers the result they
        imply; pick the Age of Sigmar preset and the major win needs a margin of five, which the "Won by
        at least" box on each winning outcome sets. Reorder the tiebreakers and the columns follow. Tick
        the switch to see the reader's pairings fill in.
      </p>
    </div>
  );
};

/** Where a store or club can be with payments, as the Registration form meets each. */
const DEMO_SETUPS: Record<string, { label: string; setup: PaymentSetup | null }> = {
  ready:   { label: 'Connected', setup: { seller_id: 'l1', seller_name: 'Mini Myths', enabled: true, connected: true, ready: true, currency: 'aud', can_connect: true } },
  connect: { label: 'Not connected, an admin', setup: { seller_id: 'l1', seller_name: 'Mini Myths', enabled: true, connected: false, ready: false, currency: null, can_connect: true } },
  finish:  { label: 'Half connected, an admin', setup: { seller_id: 'l1', seller_name: 'Mini Myths', enabled: true, connected: true, ready: false, currency: 'aud', can_connect: true } },
  ask:     { label: 'Not connected, not an admin', setup: { seller_id: 'l1', seller_name: 'Mini Myths', enabled: true, connected: false, ready: false, currency: null, can_connect: false } },
  off:     { label: 'Payments not switched on', setup: { seller_id: 'l1', seller_name: 'Mini Myths', enabled: false, connected: false, ready: false, currency: null, can_connect: true } },
  unknown: { label: 'Not known yet', setup: null },
};

/** Every state of the sign-up row, free and paid. The page passes a press; these are the drawing. */
const SignupRowDemo = () => {
  const base = { going: 12, waiting: 0, cap: 20, onPress: () => {} } as const;
  const CASES: { label: string; row: ReactNode }[] = [
    { label: 'Free',                   row: signupRow({ ...base, state: 'none' }) },
    { label: 'Going',                  row: signupRow({ ...base, state: 'going', choice: 'Space Marines' }) },
    { label: 'Full, with a waitlist',  row: signupRow({ ...base, state: 'none', going: 20, waiting: 2 }) },
    { label: 'Waiting',                row: signupRow({ ...base, state: 'waitlisted', going: 20, waiting: 3 }) },
    { label: 'Full, no waitlist',      row: signupRow({ ...base, state: 'none', going: 20, waitlist: false }) },
    { label: 'Dropped out',            row: signupRow({ ...base, state: 'dropped' }) },
    { label: 'Paid here',              row: signupRow({ ...base, state: 'none', price: '$40.00', waitlist: false }) },
    { label: 'Paid here, others paying', row: signupRow({ ...base, state: 'none', price: '$40.00', held: 2, waitlist: false }) },
    { label: 'Left the payment page',  row: signupRow({ ...base, state: 'none', price: '$40.00', paying: true, waitlist: false }) },
    { label: 'Paid here, not ready',   row: signupRow({ ...base, state: 'none', price: '$40.00', unavailable: true, waitlist: false }) },
  ];
  return (
    <div className="w-full grid gap-4 md:grid-cols-2">
      {CASES.map(c => (
        <div key={c.label} className="flex flex-col gap-1.5">
          <span className="font-body text-xs text-gray-500">{c.label}</span>
          <div className="rounded-xl overflow-hidden">{c.row}</div>
        </div>
      ))}
    </div>
  );
};

const RegistrationFormDemo = () => {
  const [pack, setPack] = useState<Pack>(demoPack({ registration_mode: 'link', team_mode: 'organiser', player_cap: 3, payment_mode: 'free' }));
  const [setupKey, setSetupKey] = useState('ready');

  // One who paid online, one marked by hand, one refunded, one paid and gone.
  const ordersRef = useRef<Order[]>([
    { id: 'o2', user_id: 'u2', source: 'stripe', status: 'paid',     amount_cents: 4000, currency: 'aud', refunded_cents: 0,    dispute_status: null, created_at: '2026-11-29T00:00:00Z' },
    { id: 'o7', user_id: 'u7', source: 'manual', status: 'paid',     amount_cents: 4000, currency: 'aud', refunded_cents: 0,    dispute_status: null, created_at: '2026-12-02T00:00:00Z' },
    { id: 'o6', user_id: 'u6', source: 'stripe', status: 'refunded', amount_cents: 4000, currency: 'aud', refunded_cents: 4000, dispute_status: null, created_at: '2026-11-28T00:00:00Z' },
    { id: 'o9', user_id: 'u9', source: 'stripe', status: 'paid',     amount_cents: 4000, currency: 'aud', refunded_cents: 0,    dispute_status: null, created_at: '2026-11-27T00:00:00Z' },
  ]);
  const paymentOps: RosterPaymentOps = useMemo(() => ({
    list: async () => ordersRef.current,
    handles: async ids => Object.fromEntries(ids.map(id => [id, 'movedaway'])),
    markPaid: async (_packId, userId, paid) => {
      ordersRef.current = paid
        ? [...ordersRef.current, { id: `m-${userId}-${ordersRef.current.length}`, user_id: userId, source: 'manual', status: 'paid', amount_cents: 4000, currency: 'aud', refunded_cents: 0, dispute_status: null, created_at: new Date().toISOString() }]
        : ordersRef.current.map(o => (o.user_id === userId && o.source === 'manual' ? { ...o, status: 'voided' } : o));
    },
    refund: async (orderId, remove) => {
      const order = ordersRef.current.find(o => o.id === orderId);
      ordersRef.current = ordersRef.current.map(o => (o.id === orderId ? { ...o, status: 'refunded', refunded_cents: o.amount_cents ?? 0 } : o));
      if (remove) putRoster(rosterRef.current.filter(g => g.user_id !== order?.user_id));
    },
    removePaid: async (_packId, userId) => { putRoster(rosterRef.current.filter(g => g.user_id !== userId)); },
  }), []);
  const [row, setRow] = useState<PackCategoryRow>({
    pack_id: 'demo', category_key: 'registration', hidden: false, sort_order: null,
    content: { body: 'Register by Friday so we can sort the tables.', url: 'https://www.bestcoastpairings.com/' },
  });
  const save: SaveSection = async (_packId, _key, content) => {
    setRow(r => ({ ...r, content }));
  };

  // Three going, one dropped and one waiting against a cap of three, so the
  // waitlist has something to show, "Move up" something to do, and the drop its undo.
  const [roster, setRoster] = useState<Participant[]>([
    { user_id: 'u2', handle: 'brushwright', avatar_path: null, joined_at: '2026-11-29T00:00:00Z', added_by: null, faction_id: null, faction_name: null, team_id: null, waitlisted: false, waitlisted_at: null, dropped_at: null, guest: false },
    { user_id: 'u3', handle: 'dicegoblin',  avatar_path: null, joined_at: '2026-11-30T00:00:00Z', added_by: null, faction_id: null, faction_name: null, team_id: null, waitlisted: false, waitlisted_at: null, dropped_at: null, guest: false },
    { user_id: 'u4', handle: 'shopfloor',   avatar_path: null, joined_at: '2026-11-30T00:00:00Z', added_by: 'u1', faction_id: null, faction_name: null, team_id: null, waitlisted: false, waitlisted_at: null, dropped_at: null, guest: false },
    { user_id: 'u5', handle: 'latecomer',   avatar_path: null, joined_at: '2026-12-01T00:00:00Z', added_by: null, faction_id: null, faction_name: null, team_id: null, waitlisted: true,  waitlisted_at: '2026-12-01T00:00:00Z', dropped_at: null, guest: false },
    { user_id: 'u6', handle: 'earlyleaver', avatar_path: null, joined_at: '2026-11-28T00:00:00Z', added_by: null, faction_id: null, faction_name: null, team_id: null, waitlisted: false, waitlisted_at: null, dropped_at: '2026-12-02T00:00:00Z', guest: false },
    // A walk-in: the Walk-in tag, no @, and Rename / Link to a username in its row.
    { user_id: 'u7', handle: 'Dave W.',     avatar_path: null, joined_at: '2026-12-02T09:00:00Z', added_by: 'u1', faction_id: null, faction_name: null, team_id: null, waitlisted: false, waitlisted_at: null, dropped_at: null, guest: true },
  ]);
  // In a ref as well as state: the panel writes and immediately re-reads, and
  // ops built in one render would otherwise close over that render's list.
  const rosterRef = useRef(roster);
  const putRoster = (next: Participant[]) => { rosterRef.current = next; setRoster(next); };

  const rosterOps: RosterOps = useMemo(() => ({
    list: async () => rosterRef.current,
    add: async (_packId, handle) => {
      const name = handle.trim().replace(/^@/, '');
      if (name.toLowerCase() === 'nobody') throw new Error('No user with that username.');
      if (rosterRef.current.some(g => g.handle.toLowerCase() === name.toLowerCase())) return;
      // The organiser's add goes straight to going, cap or no cap.
      putRoster([...rosterRef.current, {
        user_id: `u-${name}`, handle: name, avatar_path: null,
        joined_at: new Date().toISOString(), added_by: 'u1',
        faction_id: null, faction_name: null, team_id: null, waitlisted: false, waitlisted_at: null, dropped_at: null, guest: false,
      }]);
    },
    // A walk-in: the same rules the database keeps — a name, unique in the
    // event ignoring case, not a username.
    addGuest: async (_packId, name) => {
      const n = name.trim().replace(/^@/, '');
      if (!n) throw new Error('Give the walk-in a name.');
      if (rosterRef.current.some(g => g.handle.toLowerCase() === n.toLowerCase())) {
        throw new Error(rosterRef.current.find(g => g.handle.toLowerCase() === n.toLowerCase())!.guest
          ? `There is already a walk-in called "${n}" in this event.`
          : 'That is somebody\u2019s username. Add them by username instead.');
      }
      const id = `g-${n.toLowerCase()}`;
      putRoster([...rosterRef.current, {
        user_id: id, handle: n, avatar_path: null,
        joined_at: new Date().toISOString(), added_by: 'u1',
        faction_id: null, faction_name: null, team_id: null, waitlisted: false, waitlisted_at: null, dropped_at: null, guest: true,
      }]);
      return id;
    },
    renameGuest: async (_packId, guestId, name) => {
      const n = name.trim();
      if (!n) throw new Error('Give the walk-in a name.');
      putRoster(rosterRef.current.map(g => (g.user_id === guestId ? { ...g, handle: n } : g)));
    },
    // Not on the roster: the row is re-keyed. On it: merged, the user's
    // choices kept where set. Nothing here to clash in a round.
    assignGuest: async (_packId, guestId, handle) => {
      const h = handle.trim().replace(/^@/, '');
      if (h.toLowerCase() === 'nobody') throw new Error('No user with that username.');
      const guest = rosterRef.current.find(g => g.user_id === guestId);
      if (!guest) throw new Error('That walk-in is not part of this event.');
      const user = rosterRef.current.find(g => !g.guest && g.handle.toLowerCase() === h.toLowerCase());
      if (user) {
        putRoster(rosterRef.current.filter(g => g.user_id !== guestId).map(g => (g.user_id === user.user_id
          ? { ...g, faction_id: g.faction_id ?? guest.faction_id, faction_name: g.faction_name ?? guest.faction_name, team_id: g.team_id ?? guest.team_id }
          : g)));
        return user.user_id;
      }
      putRoster(rosterRef.current.map(g => (g.user_id === guestId ? { ...g, user_id: `u-${h}`, handle: h, guest: false } : g)));
      return `u-${h}`;
    },
    remove: async (_packId, userId) => {
      putRoster(rosterRef.current.filter(g => g.user_id !== userId));
    },
    setChoice: async (_packId, userId, choice: Choice) => {
      putRoster(rosterRef.current.map(g => (g.user_id === userId
        ? { ...g, ...choice, faction_name: DEMO_FACTIONS.find(x => x.id === choice.faction_id)?.name ?? null }
        : g)));
    },
    setDropped: async (_packId, userId, dropped) => {
      putRoster(rosterRef.current.map(g => (g.user_id === userId
        ? { ...g, dropped_at: dropped ? new Date().toISOString() : null }
        : g)));
    },
    // Down stamps the time so the order holds; up clears it. No automatic
    // promotion here — that is the database's trigger, not the panel's.
    setWaitlisted: async (_packId, userId, waiting) => {
      putRoster(rosterRef.current.map(g => (g.user_id === userId
        ? { ...g, waitlisted: waiting, waitlisted_at: waiting ? new Date().toISOString() : null }
        : g)));
    },
  }), []);

  const teams: Team[] = DEMO_TEAMS.map(t => ({ ...t, count: roster.filter(g => g.team_id === t.id).length }));
  const registration = CATEGORY_REGISTRY.find(c => c.key === 'registration')!;
  const rows = { registration: row };

  return (
    <div className="w-full flex flex-col gap-3">
      <div className="w-full flex flex-col gap-3 lg:flex-row">
        <div className="w-full lg:w-80 shrink-0 bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-3">
          <RegistrationForm
            pack={pack}
            rows={rows}
            schedule={[]}
            segments={DEMO_SEGMENTS}
            onSegmentChange={() => {}}
            onTypeChange={() => {}}
            games={[]}
            venues={[]}
            teams={teams}
            factions={DEMO_FACTIONS}
            rulesets={BUNDLED_RULESETS}
            played={new Set(['u2', 'u6'])}
            categoryKey="registration"
            reload={async () => {}}
            onChange={patch => {
              if (typeof patch.registration_mode === 'string') {
                setPack(p => ({ ...p, registration_mode: patch.registration_mode as RegistrationMode }));
              }
              if ('player_cap' in patch) setPack(p => ({ ...p, player_cap: typeof patch.player_cap === 'number' ? patch.player_cap : null }));
              if (typeof patch.waitlist_open === 'boolean') setPack(p => ({ ...p, waitlist_open: patch.waitlist_open as boolean }));
              if (['payment_mode', 'entry_price_cents', 'entry_currency', 'payment_url'].some(k => k in patch)) {
                setPack(p => ({ ...p, ...patch }));
              }
            }}
            save={save}
            rosterOps={rosterOps}
            payment={DEMO_SETUPS[setupKey].setup}
            paymentOps={paymentOps}
            connect={async () => { setSetupKey('ready'); return { ready: true }; }}
          />
        </div>
        <div className="flex-1 min-w-0 bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
          <div className="mb-4">
            <Select
              label="Where the club is with payments"
              value={setupKey}
              onChange={e => setSetupKey(e.target.value)}
              options={Object.entries(DEMO_SETUPS).map(([value, s]) => ({ value, label: s.label }))}
            />
          </div>
          <p className="font-body text-xs uppercase tracking-[1.2px] text-gray-500 mb-2">
            As the document renders it
          </p>
          {categoryBody({
            category: registration, pack, rows, editing: { onSelectSegment: () => {}, onMoveSegment: () => {} },
            segments: DEMO_SEGMENTS, schedule: [], teams,
            going:   roster.filter(g => !g.waitlisted).length,
            waiting: roster.filter(g =>  g.waitlisted).length,
          })}
        </div>
      </div>
      <GalleryNote>
        Two modes, and a third that is not a tile: a pack with NO registration
        has no Registration category, and removing the category sets the mode
        back. Link out is the old section — a blurb and a link the document
        renders as a preview. On BattlePack drops the link (it would point away
        from the button), brings up Who is coming with the faction and team
        pickers, and the document shows the I'm going row exactly as a reader
        will get it — a preview, not a button. Places is the cap: past it,
        readers join a waitlist that moves up by itself when a place opens,
        while the organiser's own adds go straight to going. The roster is the
        organiser's override everywhere: it ignores the lock, the team places
        and the cap, because the person running the event is who those limits
        are there to serve. Try adding <code>@nobody</code> for the database's
        own refusal. On BattlePack also asks what it costs: choose to be paid
        through the club and change where the club is with payments to see who
        is asked to connect it. Every name then says whether it has paid, and
        somebody who paid online cannot be removed without being asked about a
        refund first.
      </GalleryNote>
    </div>
  );
};

/**
 * Event Admins over an in-memory list. The real one goes through SECURITY
 * DEFINER functions, which answer nothing without a session — the demo would
 * show a permanently broken panel.
 */
const EventAdminsPanelDemo = () => {
  const pack = demoPack({});
  const [admins, setAdmins] = useState<PackAdmin[]>([
    { user_id: 'u1', handle: 'wordtweak', avatar_path: null, added_at: '2026-11-28T00:00:00Z' },
  ]);
  const adminsRef = useRef(admins);
  const putAdmins = (next: PackAdmin[]) => { adminsRef.current = next; setAdmins(next); };

  const adminOps: AdminOps = useMemo(() => ({
    list: async () => adminsRef.current,
    add: async (_packId, handle) => {
      const name = handle.trim().replace(/^@/, '');
      // The same two answers the database gives: an unknown name is an error,
      // and adding someone twice is a no-op rather than a duplicate row.
      if (name.toLowerCase() === 'nobody') throw new Error('No user with that username.');
      if (adminsRef.current.some(a => a.handle.toLowerCase() === name.toLowerCase())) return;
      putAdmins([...adminsRef.current, {
        user_id: `u-${name}`, handle: name, avatar_path: null, added_at: new Date().toISOString(),
      }]);
    },
    remove: async (_packId, userId) => {
      putAdmins(adminsRef.current.filter(a => a.user_id !== userId));
    },
  }), []);

  return (
    <div className="w-full flex flex-col gap-3 lg:flex-row">
      <div className="w-full lg:w-80 shrink-0 bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-3">
        <EventAdminsPanel pack={pack} adminOps={adminOps} />
      </div>
      <div className="flex-1 min-w-0">
        <GalleryNote>
          Its own row in the nav, beside Publish, and like Publish not a
          category: no section on the page, no storage of its own. The one edit
          right that is about a PERSON rather than an organisation, and the only
          one that works for an event nobody's venue or club owns. A row is the
          grant — no acceptance step — and every admin is equal. Venue and club
          admins are not listed, because nothing here could revoke them. Try{' '}
          <code>@nobody</code> for the database's refusal, and an existing name
          for the silent no-op.
        </GalleryNote>
      </div>
    </div>
  );
};

const GetStartedDemo = () => {
  const NONE: GetStartedProgress = {
    page: false, created: false, published: false, shared: false, signups: false, ran: false, hidden: false,
  };
  const event = (status: 'draft' | 'published') => [{
    id: 'demo', status, starts_on: '2999-01-01', ends_on: '2999-01-01', created_at: '2027-01-01',
  }];
  const states = [
    { label: 'A new store', steps: getStartedSteps(NONE, [], 'venue', '2027-01-02'), noun: 'store' },
    { label: 'A club with a draft', steps: getStartedSteps({ ...NONE, page: true, created: true }, event('draft'), 'club', '2027-01-02'), noun: 'club' },
    { label: 'Waiting for the day', steps: getStartedSteps({ ...NONE, page: true, created: true, published: true, shared: true, signups: true }, event('published'), 'venue', '2027-01-02'), noun: 'store' },
  ];
  const [went, setWent] = useState('Press a step’s button to see where it goes.');
  return (
    <div className="w-full flex flex-col gap-3">
      <GalleryNote>
        The home screen’s checklist for a store or club new to BattlePack. Steps
        tick themselves from what the store has done; the first one that can be
        acted on gets the filled button, and a step waiting on an earlier one has
        no button. The page drops the column when every step is done. {went}
      </GalleryNote>
      <div className="flex gap-3 overflow-x-auto">
        {states.map(s => (
          <div key={s.label} className="flex flex-col gap-2 shrink-0 w-96">
            <p className="font-body text-sm text-gray-400">{s.label}</p>
            <GetStartedColumn
              steps={s.steps}
              noun={s.noun}
              onGo={t => setWent(t.kind === 'event' ? `That goes to the event, at ${t.open}.` : `That opens the ${t.kind} modal.`)}
              onHide={async () => { setWent('Hidden for everyone at the store.'); }}
              className="h-[46rem]"
            />
          </div>
        ))}
      </div>
    </div>
  );
};

const WhatsNextDemo = () => {
  const nothing = () => {};
  return (
    <div className="w-full flex flex-col gap-3">
      <GalleryNote>
        Above the document in the editor: once when a draft could be published,
        and once straight after publishing. Extras are only offered when the event
        hasn’t got them, and the last two buttons only where they apply.
      </GalleryNote>
      <WhatsNextCard
        stage="ready"
        suggestions={[{ key: 'registration', label: 'Registration' }, { key: 'scoring', label: 'Scoring' }, { key: 'prizes', label: 'Prizes' }]}
        onAdd={nothing} onPublish={nothing} onDismiss={nothing}
      />
      <WhatsNextCard stage="ready" suggestions={[]} onAdd={nothing} onPublish={nothing} onDismiss={nothing} />
      <WhatsNextCard stage="published" slug="july-rtt" onCopied={nothing} onDismiss={nothing} />
      <WhatsNextCard
        stage="published" slug="july-rtt" onCopied={nothing} onDismiss={nothing}
        onHoldTables={nothing} board={{ live: false, onSetUp: nothing }}
      />
    </div>
  );
};

const GuideModalDemo = () => {
  const [guide, setGuide] = useState<GuideKey | null>(null);
  return (
    <div className="flex flex-wrap gap-2">
      {(Object.keys(GUIDES) as GuideKey[]).map(k => (
        <Button key={k} size="sm" variant="outline" color="secondary" onClick={() => setGuide(k)}>{GUIDES[k].title}</Button>
      ))}
      <GuideModal guide={guide} onClose={() => setGuide(null)} />
    </div>
  );
};

const PublishPanelDemo = () => {
  const TAKEN = ['july-rtt', 'season-6-league'];

  const [pack, setPack] = useState<Pack>({
    id: 'demo', name: 'July RTT', game_id: 'g1', location_id: 'v1', host_location_id: null,
    starts_on: '2026-06-13', ends_on: null, starts_at: '10:00:00', format: null, event_style: null, description: null, owner_id: 'u1',
    status: 'draft', slug: null, banner_path: null, banner_aspect: null,
    timeline: 'one-day',
    schedule_shape: 'days', recurrence: 'none', interval_weeks: 1,
    days_of_week: [], week_of_month: null, until_date: null, round_length_weeks: 1, created_at: '', updated_at: '',
    team_mode: 'organiser', signup_locked: false, teams_public: false,
    registration_mode: 'none', address_override: null, player_cap: null, waitlist_open: true, scores_public: false, matches_arranged: false, dropped_public: true, cut_round: null, cut_top: null, scoring_scheme: null,
  });
  const [blocked, setBlocked] = useState(true);

  const outstanding = blocked
    ? CATEGORY_REGISTRY.filter(c => ['event-timeline', 'key-info'].includes(c.key))
    : [];

  return (
    <div className="w-full flex flex-col gap-3 lg:flex-row">
      <div className="w-full lg:w-80 shrink-0 bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-3">
        <PublishPanel
          pack={pack}
          venueName="Gaming Arena"
          outstanding={outstanding}
          onSelectCategory={() => {}}
          checkSlug={async candidate => !TAKEN.includes(candidate.trim().toLowerCase())}
          onPublish={async slug => setPack(p => ({ ...p, status: 'published', slug }))}
          onUnpublish={async () => setPack(p => ({ ...p, status: 'unpublished' }))}
        />
      </div>

      <div className="flex-1 min-w-0 flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" color="secondary" onClick={() => setBlocked(b => !b)}>
            {blocked ? 'Mark everything complete' : 'Leave two categories unfinished'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            color="secondary"
            onClick={() => setPack(p => ({ ...p, status: 'draft', slug: null }))}
          >
            Reset to draft
          </Button>
        </div>

        <pre className="font-mono text-xs text-gray-400 whitespace-pre-wrap">
          {`status: ${pack.status}\nslug:   ${pack.slug ?? '(none)'}`}
        </pre>

        <GalleryNote>
          Two gates: every category complete, and a URL nobody has taken.
          <code>july-rtt</code> and <code>season-6-league</code> are taken in this
          demo, so the name's own suggestion is refused — try{' '}
          <code>july-rtt-2026</code>. Publish, and the field locks: a published URL
          never moves and is never reused, not by another pack and not after this
          one is deleted, which is why the organiser gets to see and edit it before
          committing. Unpublishing keeps the slug — the URL then says the event is
          not currently available rather than that it never existed. Nothing here
          claims the event is live, because V1 has no public page: publishing
          reserves the URL and nothing more.
        </GalleryNote>
      </div>
    </div>
  );
};

/**
 * The three shapes an event can take, each with the file it produces.
 *
 * Side by side for the same reason the list-editor demos are: the control is
 * three rows and a new tab, and everything that can actually be wrong about it
 * is in the output. A one-day pack with a timetable takes its length from the
 * rounds; one without falls back to three hours; a pack with no start time is a
 * day in the diary and must emit `DTSTART;VALUE=DATE` rather than a midnight
 * appointment.
 */
const AddToCalendarDemo = () => {
  const basePack: Pack = {
    id: 'demo-pack', name: 'July RTT', game_id: 'g1', location_id: 'v1', host_location_id: null,
    starts_on: '2026-07-11', ends_on: null, starts_at: '10:00:00',
    format: '2000 Points, Matched Play', event_style: 'competitive', description: null, owner_id: 'u1',
    status: 'published', slug: 'july-rtt', banner_path: null, banner_aspect: null,
    timeline: 'one-day',
    schedule_shape: 'days', recurrence: 'none', interval_weeks: 1,
    days_of_week: [], week_of_month: null, until_date: null, round_length_weeks: 1, created_at: '', updated_at: '',
    team_mode: 'none', signup_locked: false, teams_public: false,
    registration_mode: 'none', address_override: null, player_cap: null, waitlist_open: true, scores_public: false, matches_arranged: false, dropped_public: true, cut_round: null, cut_top: null, scoring_scheme: null,
  };
  const venue: LocationOption = { id: 'v1', name: 'The Gaming Arena', address: '12 Dice Lane, Leeds' };
  const schedule: ScheduleItem[] = [
    { id: 's1', pack_id: 'demo-pack', segment_id: 'sg-1', ordinal: 1, kind: 'round', label: null, duration_minutes: 150 },
    { id: 's2', pack_id: 'demo-pack', segment_id: 'sg-1', ordinal: 1, kind: 'break', label: 'Lunch', duration_minutes: 45 },
    { id: 's3', pack_id: 'demo-pack', segment_id: 'sg-1', ordinal: 2, kind: 'round', label: null, duration_minutes: 150 },
    { id: 's4', pack_id: 'demo-pack', segment_id: 'sg-1', ordinal: 3, kind: 'round', label: null, duration_minutes: 150 },
  ];

  const seg = (
    id: string, ordinal: number, starts_on: string | null,
    starts_at: string | null, ends_at: string | null,
    extra: Partial<ScheduleSegment> = {},
  ): ScheduleSegment =>
    ({ id, pack_id: 'demo-pack', ordinal, starts_on, ends_on: null, starts_at, ends_at, label: null, kind: 'round', ...extra });

  const CASES: { label: string; note: string; data: PublicPack }[] = [
    {
      label: 'One day',
      note: 'The day’s own start and end — not the sum of its rounds, so adding a round cannot move anybody’s diary entry.',
      data: {
        state: 'published', display_slug: 'july-rtt', pack: basePack, venue, schedule,
        segments: [seg('sg-1', 1, '2026-07-11', '10:00:00', '18:15:00')],
      },
    },
    {
      label: 'Two days',
      note: 'One VEVENT each, in one file. Day two starts earlier than day one — the thing a single pack-level start time could never say.',
      data: {
        state: 'published', display_slug: 'july-rtt', pack: basePack, venue, schedule,
        segments: [
          seg('sg-1', 1, '2026-07-11', '10:00:00', '18:15:00'),
          seg('sg-2', 2, '2026-07-12', '09:00:00', '16:00:00'),
        ],
      },
    },
    {
      label: 'No times set',
      note: 'An all-day marker. DTEND is the day after — every format here treats an all-day end as exclusive.',
      data: {
        state: 'published', display_slug: 'july-rtt', pack: basePack, venue, schedule: [],
        segments: [seg('sg-1', 1, '2026-07-11', null, null)],
      },
    },
    {
      label: 'Recurring, fortnightly',
      note: 'One event with an RRULE rather than a row per occurrence. UNTIL is floating to match a floating DTSTART, which is what the spec requires.',
      data: {
        state: 'published', display_slug: 'friday-night', venue, schedule: [],
        pack: {
          ...basePack, name: 'Friday Night Hobby', slug: 'friday-night',
          recurrence: 'weekly', interval_weeks: 2,
          days_of_week: ['Friday'], until_date: '2026-12-18',
        },
        segments: [seg('sg-1', 1, '2026-07-10', '18:00:00', '22:00:00')],
      },
    },
    {
      label: 'Recurring weekender',
      note: 'EACH DAY REPEATS ON ITS OWN WEEKDAY — Saturday BYDAY=SA, Sunday BYDAY=SU. Handing both days the pack’s whole list instead would put Saturday’s timetable on Sunday as well, turning a fortnightly weekender into four events.',
      data: {
        state: 'published', display_slug: 'monthly-weekender', venue, schedule: [],
        pack: {
          ...basePack, name: 'Fortnightly Weekender', slug: 'monthly-weekender',
          recurrence: 'weekly', interval_weeks: 2,
          days_of_week: ['Saturday', 'Sunday'], until_date: '2026-11-08',
        },
        segments: [
          seg('sg-1', 1, '2026-09-12', '10:00:00', '18:00:00'),
          seg('sg-2', 2, '2026-09-13', '09:00:00', '17:00:00'),
        ],
      },
    },
    {
      label: 'League',
      note: 'ONE entry spanning the whole thing, with the rounds listed in the description. Six diary entries for a self-organised league is more noise than help.',
      data: {
        state: 'published', display_slug: 'summer-league', venue, schedule: [],
        pack: { ...basePack, name: 'Summer League', slug: 'summer-league', schedule_shape: 'periods' },
        segments: [
          seg('sg-1', 1, '2026-07-06', null, null, { ends_on: '2026-07-12', label: 'Round 1' }),
          seg('sg-2', 2, '2026-07-13', null, null, { ends_on: '2026-07-19', label: 'Round 2' }),
          seg('sg-3', 3, '2026-07-20', null, null, { ends_on: '2026-07-26', label: 'Break Week' }),
        ],
      },
    },
  ];

  // The public page's placement: the last row of the Key Info card. Shown
  // against real fact rows because the whole point of the row variant is that
  // it lands flush with them, which a demo of the row on its own would not
  // show.
  const inCard = CASES[0];
  const inCardEvents = packCalendarEvents(inCard.data, 'https://battlepack.app');

  return (
    <div className="w-full flex flex-col gap-8">
      <div className="w-full max-w-sm flex flex-col gap-2">
        <p className="font-body font-bold text-sm leading-5 text-gray-50">In the Key Info card (the public page)</p>
        <p className="font-body text-sm leading-5 text-gray-400">
          Same geometry as a fact row; the accent label and the hover are what
          say it can be pressed.
        </p>
        {inCardEvents.length > 0 && (
          <KeyInfoCard
            rows={keyInfoRows(inCard.data.pack!, inCard.data.venue)}
            /* No onAdd: the gallery is not a pack page and there is nothing to
               record. The real page passes rememberCalendarAdd. */
            footer={<AddToCalendar events={inCardEvents} variant="row" />}
          />
        )}
      </div>

      <div className="w-full flex flex-col gap-6">
        <p className="font-body font-bold text-sm leading-5 text-gray-50">
          Standalone button, and the file each event shape produces
        </p>
        {CASES.map(({ label, note, data }) => {
          const events = packCalendarEvents(data, 'https://battlepack.app');
          return (
            <div key={label} className="w-full flex flex-col gap-2 lg:flex-row lg:items-start lg:gap-4">
              <div className="lg:w-72 shrink-0 flex flex-col gap-2">
                <p className="font-body font-bold text-sm leading-5 text-gray-50">{label}</p>
                <p className="font-body text-sm leading-5 text-gray-400">{note}</p>
                {events.length > 0 && <AddToCalendar events={events} className="self-start" />}
              </div>
              <pre className="flex-1 min-w-0 font-mono text-xs leading-5 text-gray-400 bg-gray-900 rounded-lg p-3 overflow-x-auto whitespace-pre">
                {events.length > 0 ? icsForEvents(events) : '(no date — the button is not rendered)'}
              </pre>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/**
 * Two paired sections whose balance can be changed on the spot, so the rule
 * that abandons the pair is watchable rather than described.
 */
const DocumentRowDemo = () => {
  const SHORT = 'Join us at The Gaming Arena for a one-day tournament.';
  const LONG  = Array.from({ length: 8 }, (_, i) =>
    `Paragraph ${i + 1}. This is the sort of length an organiser actually writes when they are excited about their event, and it is exactly what leaves a column of nothing beside a three-row Key Info card.`,
  ).join('\n\n');

  const [long, setLong] = useState(false);

  return (
    <div className="w-full flex flex-col gap-3">
      <Button size="sm" variant="outline" color="secondary" onClick={() => setLong(v => !v)}>
        {long ? 'Shorten the About section' : 'Lengthen the About section'}
      </Button>

      <div className="w-full bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4">
        <DocumentRow>
          <div className="flex-1 min-w-0">
            <DocumentSection categoryKey="demo-row-about" title="About">
              <MarkdownBody className="text-base leading-6 text-gray-300">
                {long ? LONG : SHORT}
              </MarkdownBody>
            </DocumentSection>
          </div>
          <div className="flex-1 min-w-0">
            <DocumentSection categoryKey="demo-row-key" title="Key Info">
              <KeyInfoCard
                rows={[
                  { icon: <MapPin className="w-4 h-4" />,   text: '2/86 Cottrell Street, Werribee, VIC' },
                  { icon: <Calendar className="w-4 h-4" />, text: 'Saturday, 13/06/26' },
                ]}
              />
            </DocumentSection>
          </div>
        </DocumentRow>
      </div>

      <GalleryNote>
        Side by side reads well when the halves are comparable, and badly when
        one is six lines taller than the other — that is a column of nothing, not
        breathing room. Past that threshold the row gives up on the pair and both
        take the full width. The awkward part is not measuring but not
        oscillating: stacking makes the tall side wider and so shorter, which
        would satisfy the opposite condition forever. The decision is therefore
        only ever taken from a paired measurement, and the row returns to paired
        before re-measuring. Resize the window to watch it re-decide; it ignores
        its own height changes on purpose.
      </GalleryNote>
    </div>
  );
};

// ── Page ─────────────────────────────────────────────────────────────────────

const ComponentGallery = () => {
  return (
    <GalleryShell appName="BattlePack" pages={[...LOCAL_PAGES, ...SHARED_GALLERY_PAGES]} backTo="/app">

      {/* Every @battleplans/ui component — see packages/ui/src/gallery/SharedSections.tsx */}
      <SharedGallerySections appName="BattlePack" />

      {/* ── This app's own components ── */}

      <GallerySection id="nav-navbar" title="Navbar">
        <div className="w-full rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700">
          <AppNavbar fixed={false} />
        </div>
        <GalleryNote>
          BattlePack's wrapper around the shared <code>&lt;Navbar&gt;</code>. It
          supplies the breadcrumb trail for the current route; the app list in
          the platform switcher comes from the database, so it reflects whatever
          the signed-in user may access.
        </GalleryNote>
      </GallerySection>

      <GallerySection id="nav-category-list-item" title="Category List Item">
        <CategoryListDemo />

        <GalleryNote>
          One row of the editor's left-hand category nav, driven by the registry.
          Click a row to move the selection. The status line is the category's
          own <code>isComplete</code> rule — every required field filled — which
          is also what gates publishing. Mandatory categories get no × because
          they cannot be removed from a pack; that is what stops a half-filled
          category being hidden out of the publish check. Hover a removable row
          to reveal its ×.
        </GalleryNote>
      </GallerySection>

      <GallerySection id="nav-battlepack-list-item" title="Battlepack List Item">
        <div className="w-full max-w-sm flex flex-col gap-3">
          <BattlepackListItem
            name="Warhammer 40,000 League at Gaming Arena - Season 6"
            gameName="Warhammer 40,000"
            startsOn="2026-07-14"
            endsOn="2026-09-26"
            status="published"
            menu={<MenuDots className="w-4 h-4" />}
          />

          {/* A pack is created with only a name and a game, so this is what the
              row looks like for most of its early life. */}
          <BattlepackListItem
            name="July RTT"
            gameName="Warhammer 40,000"
            status="draft"
            menu={<MenuDots className="w-4 h-4" />}
          />

          <BattlepackListItem
            name="Winter Narrative Weekend"
            gameName="Kill Team"
            startsOn="2026-02-07"
            status="unpublished"
          />

          {/* With a banner: faded behind the row, as a battle's photo is. */}
          <BattlepackListItem
            name="Spring Crusade GT"
            gameName="Warhammer 40,000"
            startsOn="2027-03-13"
            endsOn="2027-03-14"
            status="published"
            tag={{ label: 'Organising', color: 'purple' }}
            bannerUrl="https://picsum.photos/seed/spring-crusade/1200/640"
            menu={<MenuDots className="w-4 h-4" />}
          />

          {/* The personal list says why each event is on it. */}
          <BattlepackListItem
            name="Burrow Crusade League"
            gameName="Warhammer 40,000"
            startsOn="2026-11-02"
            endsOn="2026-12-14"
            status="published"
            tag={{ label: 'Going', color: 'primary' }}
          />
          <BattlepackListItem
            name="Realmgate Weekender"
            gameName="Age of Sigmar"
            startsOn="2027-01-16"
            endsOn="2027-01-17"
            status="published"
            tag={{ label: 'Saved', color: 'gray' }}
            menu={<MenuDots className="w-4 h-4" />}
          />
        </div>

        <GalleryNote>
          The home column's event row. Dates are omitted rather than rendered
          blank, because a brand-new pack genuinely has none yet. The status
          badge distinguishes a draft from a live event and from one that has
          been withdrawn — an unpublished pack keeps its URL, which serves a
          tombstone rather than a 404.
        </GalleryNote>
      </GallerySection>

      <GallerySection id="nav-document-row" title="Pack Document / Paired Rows">
        <DocumentRowDemo />
      </GallerySection>

      <GallerySection id="nav-pack-hero-banner" title="Pack Hero / Custom Banner">
        <GalleryNote>
          The organiser's own artwork takes the hero outright — no darkening
          overlay and no game logo, because a poster made for this event already
          carries its own title. Both states are 3:1, the ratio BannerPicker
          crops to.
        </GalleryNote>
        <div className="w-full max-w-2xl bg-gray-800 border border-gray-700 rounded-lg shadow-md overflow-hidden">
          <PackHero
            name="Battle for the Amethyst City!"
            gameName="Age of Sigmar"
            gameIcon={GAME_ICONS['age-of-sigmar']}
            gameImage={GAME_BANNERS['warhammer-40-000']}
            gameLogo={GAME_BANNERS['warhammer-40-000']}
            bannerImage={GAME_BANNERS['age-of-sigmar']}
            subtitle="1500 Points"
          />
        </div>

        <GalleryNote>
          A pack run by a CLUB names it first in the strip, before the game —
          whose event it is tells a reader more than what is being played. A shop
          is never named here: it is already the address in Key Info, and saying
          it twice is just noise.
        </GalleryNote>
        <div className="w-full max-w-2xl bg-gray-800 border border-gray-700 rounded-lg shadow-md overflow-hidden">
          <PackHero
            name="Alternate Fridays"
            clubName="Fitzroy Wargamers"
            gameName="Warhammer 40,000"
            gameIcon={GAME_ICONS['warhammer-40-000']}
            gameImage={GAME_BANNERS['warhammer-40-000']}
            gameLogo={GAME_BANNERS['warhammer-40-000']}
            eventStyle="Casual"
            subtitle="2000 Points"
          />
        </div>

        <GalleryNote>
          A GAME-AGNOSTIC pack names no system, and the strip closes up around
          the gap. The dashes sit between the parts that exist rather than
          after each one — written the old way this read "Glancing Hit -  -
          Narrative campaign", with a dash either side of nothing. With no game
          there is also no artwork to fall back on, so a pack like this wants a
          banner of its own more than most.
        </GalleryNote>
        <div className="w-full max-w-2xl bg-gray-800 border border-gray-700 rounded-lg shadow-md overflow-hidden">
          <PackHero
            name="The Omniverse Paradox"
            clubName="Glancing Hit"
            gameName="Any game system"
            subtitle="Narrative campaign"
          />
        </div>
      </GallerySection>

      <GallerySection id="nav-pack-document" title="Pack Document">
        {/* gray-800 on gray-700 with a shadow — the card sits forward of the
            gray-950 page behind it, not level with it. */}
        <div className="w-full max-w-2xl bg-gray-800 border border-gray-700 rounded-lg shadow-md overflow-hidden">
          <PackHero
            name="July RTT"
            gameName="Warhammer 40,000"
            gameIcon={GAME_ICONS['warhammer-40-000']}
            gameImage={GAME_BANNERS['warhammer-40-000']}
            gameLogo={GAME_BANNERS['warhammer-40-000']}
            subtitle="2000 Points"
          />

          <div className="px-5 pt-5">
            <Tabs
              variant="segmented"
              tabs={[
                { id: 'format',       label: 'Event Format', icon: <InfoCircle className="w-4 h-4" />, content: <></> },
                { id: 'registration', label: 'Registration',  icon: <MapPin className="w-4 h-4" />,     content: <></> },
                { id: 'faq',          label: 'FAQ',           icon: <Notebook className="w-4 h-4" />,   content: <></> },
              ]}
              panelClassName="border-0 rounded-none p-0"
            />
          </div>

          <div className="px-5 pb-5 flex flex-col gap-10">
            <DocumentSection categoryKey="demo-basics" title="Event Basics" active>
              <p>
                Join us at The Gaming Arena for another community-run tournament.
                This section is the one the left nav currently has selected.
              </p>
            </DocumentSection>

            <DocumentSection categoryKey="demo-key-info" title="Key Info">
              <KeyInfoCard
                rows={[
                  { icon: <MapPin className="w-4 h-4" />,   text: '2/86 Cottrell Street, Werribee, VIC' },
                  { icon: <Calendar className="w-4 h-4" />, text: 'Saturday, 13/06/26' },
                ]}
              />
            </DocumentSection>

            <DocumentSection categoryKey="demo-schedule" title="Rounds & Breaks">
              <ScheduleTable
                rows={[
                  { ordinal: 0, kind: 'break', label: 'Registration', time: '10:00 AM - 12:00 PM', icon: <Notebook className="w-4 h-4" /> },
                  { ordinal: 1, kind: 'round', label: 'Round 1',      time: '12:00 PM - 2:00 PM', icon: <Play className="w-4 h-4" /> },
                  { ordinal: 2, kind: 'break', label: 'Break',        time: '2:00 PM - 2:30 PM', icon: <ListCheck className="w-4 h-4" /> },
                  { ordinal: 3, kind: 'round', label: 'Round 2',      time: '2:30 PM - 4:30 PM', icon: <Play className="w-4 h-4" /> },
                  { ordinal: 4, kind: 'event', label: 'Prizegiving',  time: '4:30 PM - 5:00 PM', icon: <Trophy className="w-4 h-4" /> },
                ]}
              />
            </DocumentSection>

            <DocumentSection categoryKey="demo-empty" title="Prizes">
              <EmptySection hint="Nothing in Prizes yet." />
            </DocumentSection>
          </div>
        </div>

        <GalleryNote>
          The editor's centre column — the pack as a scrolling document. The
          shared <code>&lt;BuilderShell&gt;</code> takes the centre as a plain
          slot precisely so this can differ from BattleCards' card carousel.
          Each section carries a DOM id that the left nav scrolls to; sections
          own no state and register nothing, because the nav is the sole source
          of truth for what is selected.
        </GalleryNote>
      </GallerySection>

      <GallerySection id="nav-event-basics-form" title="Event Basics Form">
        <EventBasicsFormDemo />
      </GallerySection>

      <GallerySection id="nav-host-location-form" title="Host & Location Form">
        <HostLocationFormDemo />
      </GallerySection>

      <GallerySection id="nav-rounds-breaks-form" title="Rounds & Breaks Form">
        <RoundsBreaksFormDemo />
      </GallerySection>

      <GallerySection id="nav-teams-form" title="Teams Form">
        <TeamsFormDemo />
      </GallerySection>

      <GallerySection id="nav-registration-form" title="Registration Form">
        <RegistrationFormDemo />
      </GallerySection>

      <GallerySection id="nav-signup-row" title="Sign-up Row">
        <SignupRowDemo />
      </GallerySection>

      <GallerySection id="nav-scoring-form" title="Scoring Form">
        <ScoringFormDemo />
      </GallerySection>

      <GallerySection id="nav-pairings-form" title="Pairings Form">
        <PairingsFormDemo />
      </GallerySection>

      <GallerySection id="nav-scheme-proposal" title="Scheme (proposal)">
        <SchemeProposalDemo />
      </GallerySection>

      <GallerySection id="nav-add-category" title="Add Category">
        <AddCategoryModalDemo />
      </GallerySection>

      <GallerySection id="nav-section-form" title="Section Form">
        <SectionFormDemo />
      </GallerySection>

      <GallerySection id="nav-checklist-form" title="Checklist Form">
        <ChecklistSectionFormDemo />
      </GallerySection>

      <GallerySection id="nav-faq-form" title="FAQ Form">
        <FaqSectionFormDemo />
      </GallerySection>

      <GallerySection id="nav-titled-list-form" title="Prizes / Resources Form">
        <TitledListFormDemo />
      </GallerySection>

      <GallerySection id="nav-link-preview" title="Link Preview">
        <GalleryNote>
          What a Tickets or Registration URL renders as. The card asks the
          link-preview Edge Function for the page's Open Graph tags; the
          artwork fills its column edge to edge and takes its height from the
          text beside it, with the favicon and domain identifying the site the
          way a browser tab does. Anything that gives up no tags falls back to a
          plain link — the last one below is a URL with nothing behind it, and
          that is what it should look like.
        </GalleryNote>
        <div className="w-full max-w-2xl flex flex-col gap-3">
          <LinkPreview url="https://ko-fi.com/s/1276798936" />
          <LinkPreview url="https://www.eventbrite.com.au/" />
          <LinkPreview url="https://example.com" />
          <LinkPreview url="https://this-domain-does-not-resolve-battlepack.invalid/tickets" />
        </div>
      </GallerySection>

      <GallerySection id="nav-event-admins-panel" title="Event Admins">
        <EventAdminsPanelDemo />
      </GallerySection>

      <GallerySection id="nav-get-started" title="Get Started">
        <GetStartedDemo />
      </GallerySection>

      <GallerySection id="nav-whats-next" title="What’s Next">
        <WhatsNextDemo />
      </GallerySection>

      <GallerySection id="nav-guide-modal" title="Guide Modal">
        <GuideModalDemo />
      </GallerySection>

      <GallerySection id="nav-publish-panel" title="Publish Panel">
        <PublishPanelDemo />
      </GallerySection>

      <GallerySection id="nav-add-to-calendar" title="Add to Calendar">
        <GalleryNote>
          The button under a published pack's title, and the sheet of
          destinations behind it. Google and Outlook take the event as a URL and
          open in a new tab; everyone else gets the .ics, which is the only
          thing Apple Calendar, desktop Outlook and Android will take. The file
          each case produces is printed beside the button, because the shape of
          the event is the part that goes wrong: an all-day pack must emit bare
          dates rather than a midnight appointment, an end date is EXCLUSIVE in
          every one of these formats, and no time anywhere carries a zone — a
          pack stores 10am at the venue, not an instant.
        </GalleryNote>
        <AddToCalendarDemo />
      </GallerySection>

    </GalleryShell>
  );
};

export default ComponentGallery;
