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

import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AppFooter, Button, Callout, CheckCircle, GAME_BANNERS, GAME_ICONS, Notebook, Select, Sheet, Tabs,
  UserRounded, supabase,
} from '@battleplans/ui';
import { PackHero, DocumentSection, DocumentRow, KeyInfoCard, sectionId } from '../components/PackDocument';
import { categoryBody, groupIntoRows, keyInfoRows } from '../components/packBody';
import AddToCalendar from '../components/AddToCalendar';
import { CATEGORY_TABS, tabLabel, visibleCategories } from '../registry/categories';
import {
  bannerUrl, getPublicPack, rememberCalendarAdd,
  joinPack, leavePack, myParticipation, setMyChoice,
} from '../lib/packs';
import { packCalendarEvents } from '../lib/calendar';
import type { Choice, PublicPack as PublicPackData } from '../lib/packs';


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
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<PublicPackData | null>(null);

  useEffect(() => {
    let stale = false;
    setData(null);
    getPublicPack(slug).then(d => { if (!stale) setData(d); });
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
  /** This reader's own row: null when not going, else what they have said. */
  const [mine, setMine] = useState<Choice | null>(null);
  const [goingBusy, setGoingBusy] = useState(false);
  /**
   * The sign-up sheet. Opened instead of joining outright when the event has
   * something to ask — a faction list, or sides players pick — and skipped
   * entirely when it has not, so a plain tournament keeps its one-tap button.
   */
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<Choice>({ faction_id: null, team_id: null });
  const [sheetError, setSheetError] = useState<string | null>(null);

  useEffect(() => {
    if (!packId) { setMine(null); return; }
    let stale = false;
    myParticipation(packId).then(v => { if (!stale) setMine(v); }).catch(() => {});
    return () => { stale = true; };
  }, [packId]);

  const going = mine != null;
  const factionList = data?.factions ?? [];
  const teamList    = data?.pack?.team_mode === 'player' ? (data?.teams ?? []) : [];
  // Nothing to ask once the organiser has locked choices: a new sign-up is
  // still taken, and they place the person.
  const asks = !data?.pack?.signup_locked && (factionList.length > 0 || teamList.length > 0);

  const toLogin = () => navigate(`/login?next=${encodeURIComponent(`/${canonicalSlug}`)}`);

  /** Re-read the public data and this reader's row after any write. */
  async function refresh() {
    setData(await getPublicPack(canonicalSlug));
    if (packId) setMine(await myParticipation(packId).catch(() => null));
  }

  /** The Key Info row was pressed. */
  async function pressGoing() {
    if (!packId) return;
    if (asks) {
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
    try {
      if (going) {
        const { data: auth } = await supabase.auth.getUser();
        if (auth.user) await leavePack(packId, auth.user.id);
      } else {
        // False means signed out, which on a public page is a prompt rather
        // than an error: send them to sign in and back to this page.
        const ok = await joinPack(canonicalSlug);
        if (!ok) { toLogin(); return; }
      }
      // The count on screen comes from the public read, so re-read it rather
      // than guessing: somebody else may have joined since the page loaded.
      await refresh();
    } catch {
      // Nothing destructive failed — the button simply did not take.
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
      await refresh();
      setSheetOpen(false);
    } catch (e) {
      // A full team or a lock arrives as a message written to be shown.
      setSheetError(e instanceof Error ? e.message : 'That did not take. Try again.');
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
      setSheetError(e instanceof Error ? e.message : 'That did not take. Try again.');
    } finally {
      setGoingBusy(false);
    }
  }

  // Deliberately blank rather than a spinner. The lookup is one round trip and
  // a spinner that shows for 200ms is a flash, not information.
  if (!data) return <div className="min-h-dvh bg-gray-950" />;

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
  const categories = visibleCategories(pack.game_id, rows);

  // Shared artwork map first — games.icon / games.image are empty for most of
  // the catalogue, which is why reading the columns alone left rows blank.
  const art = {
    icon:   game ? GAME_ICONS[game.slug]   ?? game.icon  : null,
    banner: game ? GAME_BANNERS[game.slug] ?? game.image : null,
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
  const isPast = !!pack.starts_on && pack.starts_on < new Date().toISOString().slice(0, 10);
  const takesSignups = pack.registration_mode === 'battlepack';

  const goingRow = takesSignups && !isPast && (
    <button
      type="button"
      disabled={goingBusy}
      onClick={() => void pressGoing()}
      /* The same geometry as a Key Info fact row and as Add to Calendar — gap-2,
         a w-4 icon, px-4 py-3 — so it lands flush in the card.

         The hairline is only there when Add to Calendar follows. The fact rows
         above have none and should not: they read as one table. Two PRESSABLE
         rows butted together is a different thing, and without a line between
         them a tap near the join is a guess. */
      className={`w-full flex items-center gap-2 bg-gray-900 hover:bg-gray-800 transition-colors px-4 py-3 text-left disabled:opacity-60${
        events.length > 0 ? ' border-b border-gray-800' : ''
      }`}
    >
      {/* The icon carries the state as well as the label, so "going" is
          legible without reading the sentence. */}
      <span className="shrink-0 text-primary-500">
        {going ? <CheckCircle className="w-4 h-4" /> : <UserRounded className="w-4 h-4" />}
      </span>
      <span className="flex-1 min-w-0 font-body font-medium text-base leading-6 text-primary-500">
        {going ? "You're going" : "I'm going"}
        {/* What you said, so the row reads back the choice without opening
            the sheet — and so a blank one ("You're going · no side yet") is
            visibly a thing still to do. */}
        {going && mine && (factionList.length > 0 || teamList.length > 0) && (
          <span className="text-gray-400">
            {' · '}
            {[
              factionList.find(f => f.id === mine.faction_id)?.name,
              teamList.find(t => t.id === mine.team_id)?.name,
            ].filter(Boolean).join(' · ') || 'nothing chosen yet'}
          </span>
        )}
        {typeof data.going === 'number' && data.going > 0 && (
          <span className="text-gray-400"> · {data.going} {data.going === 1 ? 'person' : 'people'}</span>
        )}
      </span>
    </button>
  );

  const calendarRow = events.length > 0 && (
    <AddToCalendar
      events={events}
      variant="row"
      onAdd={() => { void rememberCalendarAdd(canonicalSlug); }}
    />
  );

  /** One tab's sections, paired exactly as the editor pairs them. */
  const sectionsFor = (tabId: string) =>
    groupIntoRows(categories.filter(c => c.tab === tabId && c.key !== 'host-location')).map(group => {
      const sections = group.map(c => (
        <div key={c.key} className={group.length > 1 ? 'flex-1 min-w-0' : ''}>
          <DocumentSection categoryKey={c.key} title={c.documentLabel ?? c.label}>
            {categoryBody({
              category: c, pack, rows, segments, schedule, teams: data.teams,
              /* The Registration section gets the same button Key Info has,
                 so a reader who came to that section finds the door there. */
              going: data.going, signup: goingRow || undefined,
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
                {(info.length > 0 || calendarRow || goingRow) && (
                  <KeyInfoCard rows={info} footer={<>{goingRow}{calendarRow}</>} />
                )}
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

  return (
    <div className="min-h-dvh bg-gray-950 flex flex-col">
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
            subtitle={pack.format}
          />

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

      {/* ── Sign-up sheet ──────────────────────────────────────────────────
          Only ever opened when there is something to ask. Two questions at
          most — what are you bringing, which side — and both may be left for
          later: the organiser can place anybody, and "I'm coming but haven't
          decided" is a real answer the count should include. */}
      <Sheet
        open={sheetOpen}
        onClose={() => { if (!goingBusy) setSheetOpen(false); }}
        className="max-w-md"
        footer={
          <div className="flex items-center gap-2">
            {going && (
              <Button
                variant="ghost"
                color="danger"
                disabled={goingBusy}
                onClick={() => void leaveFromSheet()}
              >
                I'm not going
              </Button>
            )}
            <Button className="flex-1" disabled={goingBusy} onClick={() => void submitSheet()}>
              {goingBusy ? 'Saving…' : going ? 'Save' : "I'm going"}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4 p-5">
          <h2 className="font-heading text-2xl leading-8 text-white">
            {going ? "You're going" : 'Sign up'}
          </h2>

          {factionList.length > 0 && (
            <Select
              label="What are you bringing?"
              helperText="You can change this later, until the organiser locks choices."
              value={draft.faction_id ?? ''}
              onChange={e => setDraft(d => ({ ...d, faction_id: e.target.value || null }))}
              options={[
                { value: '', label: 'Not decided yet' },
                ...factionList.map(f => ({ value: f.id, label: f.name })),
              ]}
            />
          )}

          {teamList.length > 0 && (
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
        </div>
      </Sheet>
    </div>
  );
}

/** Anchors, so the editor and this page agree on section ids. */
export { sectionId };
