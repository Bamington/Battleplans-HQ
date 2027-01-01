/**
 * HomePage.tsx — "My Battlepacks".
 *
 * One column: events, a filter and a search, and the button that starts a new
 * pack. Matches the Figma home screen (node 1052:18322), built on the shared
 * <ScrollColumn>, which already provides the header, the before-list slot and
 * the pinned footer that layout needs.
 *
 * TWO VIEWS, chosen in the navbar the way BattlePlan chooses:
 *
 *   - A STORE OR CLUB ("Acting as"): every pack held there or hosted by it.
 *     Read straight from `battlepacks` and not filtered by user — row level
 *     security already restricts the table to the owner, platform admins and
 *     the venue's people, and filtering in both places would let the two
 *     disagree.
 *   - YOUR PROFILE: the packs YOU are tied to, whoever holds them — the ones
 *     you are organising, are an admin of, are going to or waiting for, or
 *     have saved. That list comes from my_battlepacks(), because a reader
 *     who is merely going to an event cannot see its row. Somebody with no
 *     store or club only ever has this view, and sees no picker.
 *
 * Everybody can open this page; only the people who run events can create one
 * (useCanCreatePacks). A player gets the list without the New Battlepack button.
 *
 * A store or club new to BattlePack also gets Get Started (GetStartedColumn),
 * ahead of its packs, until the checklist is finished.
 */

import { useCallback, useEffect, useMemo, useState, useLayoutEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AppFooter, Button, ButtonPair, Dropdown, DropdownItem, Input, Modal, NewsColumn, ScrollColumn,
  Select, StoreSelector, useCanCreatePacks, useViewingLocation,
  supabase, AddCircle, Bookmark, GAME_ICONS, Magnifer, MenuDots, Pen2, Shield, TrashBinMinimalistic,
  COLUMN_ROW, WrappedCard, ColumnTabBar, EventPreviewModal, EditLocationProfileModal,
} from '@battleplans/ui';
import type { EventPreview } from '@battleplans/ui';
import type { BadgeColor } from '@battleplans/ui';
import AppNavbar from '../components/AppNavbar';
import BattlepackListItem from '../components/BattlepackListItem';
import NewPackModal from '../components/NewPackModal';
import GetStartedColumn from '../components/GetStartedColumn';
import { getStartedProgress, getStartedSteps, hideGetStarted, showGetStarted } from '../lib/getStarted';
import type { GetStartedProgress, GetStartedTarget } from '../lib/getStarted';
import { bannerUrl, calendarAudienceSize, deletePack, listMyPacks, listPacks, unsavePack } from '../lib/packs';
import type { PackRelation, PackSummary } from '../lib/packs';
import { friendlyError } from '@battleplans/ui';

declare const __APP_VERSION__: string;
declare const __APP_BUILD_DATE__: string;

type Filter = 'upcoming' | 'past' | 'all';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'upcoming', label: 'Current & Upcoming' },
  { value: 'past',     label: 'Past' },
  { value: 'all',      label: 'All' },
];

/** A row in either view; `relation` is set only in the personal one. */
type Row = PackSummary & { relation?: PackRelation };

/** The badge the personal list puts beside the status, per reason. */
const RELATION_TAG: Record<PackRelation, { label: string; color: BadgeColor }> = {
  organising: { label: 'Organising', color: 'purple' },
  admin:      { label: 'Event admin', color: 'purple' },
  going:      { label: 'Going',      color: 'primary' },
  waitlisted: { label: 'Waitlisted', color: 'warning' },
  saved:      { label: 'Saved',      color: 'gray' },
};

/** The two reasons that make an event yours to edit (and delete). */
const MANAGES: PackRelation[] = ['organising', 'admin'];

/** Today as yyyy-mm-dd, to compare against the date columns without parsing. */
const today = () => new Date().toISOString().slice(0, 10);

export default function HomePage() {
  const navigate = useNavigate();

  const [packs,   setPacks]   = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);
  /** Why a delete was refused. Said in its own dialog: `error` is only read when the list is empty. */
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [filter,  setFilter]  = useState<Filter>('upcoming');
  const [search,  setSearch]  = useState('');
  const [creating, setCreating] = useState(false);
  const canCreate = useCanCreatePacks();
  // The pack the kebab's Delete is asking about, or null. Holding the row
  // rather than the id is what lets the dialog name the event it is about to
  // destroy — "Delete this pack?" is exactly the prompt people click through.
  const [pendingDelete, setPendingDelete] = useState<PackSummary | null>(null);
  const [deleting,      setDeleting]      = useState(false);

  /**
   * How many people have the pack being deleted in their calendar.
   *
   * Deleting emails all of them (20260820010000), and that is the least
   * reversible thing in this app — so the dialog says the number before the
   * button is pressed rather than after. Fetched when the dialog opens rather
   * than for every row in the list: it is one question about one pack, asked at
   * the moment it matters.
   *
   * Starts at 0 on each open, so a slow answer shows the dialog without the
   * sentence rather than with a stale count from the last pack.
   */
  const [deleteAudience, setDeleteAudience] = useState(0);
  useEffect(() => {
    setDeleteAudience(0);
    setDeleteError(null);
    if (!pendingDelete) return;
    let cancelled = false;
    calendarAudienceSize(pendingDelete.id).then(n => { if (!cancelled) setDeleteAudience(n); });
    return () => { cancelled = true; };
  }, [pendingDelete]);

  // Store-admin status lives in locations.admins rather than on the profile, so
  // it has to be looked up against the signed-in user.
  const [userId, setUserId] = useState<string | null>(null);
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null));
  }, []);

  const {
    locations: myStores, loading: storesLoading, selectedId: storeId, selected: store, select: selectStore, refetch: refetchStores,
  } = useViewingLocation('battlepack', userId);
  const viewingStore = storeId !== '';

  /**
   * `/app?new=1&location=<id>` opens the creator straight away — the way in
   * from BattlePlan's Upcoming Events column, which hands the venue across.
   * Waits for the stores so the venue can be checked against the ones this
   * user may act as; one they can't is ignored and the creator opens as usual.
   * The parameters are cleared so a reload doesn't open it again.
   */
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.get('new') === null || userId === null || storesLoading || canCreate === null) return;
    const at = searchParams.get('location');
    if (at && myStores.some(s => s.id === at)) selectStore(at);
    if (canCreate) setCreating(true);
    setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, userId, storesLoading, canCreate]);

  // One list per view. Re-read when the view changes rather than holding both:
  // the personal list is a different question with a different answer shape,
  // and a stale copy of the other view is not worth its memory.
  useEffect(() => {
    // Until the stores are known the view is not, and loading the wrong list
    // first would flash the personal view at a store admin.
    if (userId === null || storesLoading) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    (viewingStore ? listPacks() : listMyPacks())
      .then(rows => { if (!cancelled) setPacks(rows); })
      .catch(e => { if (!cancelled) setError(friendlyError(e, 'Could not load your packs.')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId, storesLoading, viewingStore]);

  /**
   * Delete the pack, then drop it from the list rather than refetching.
   *
   * The row is gone either way; a refetch would only re-prove it at the cost of
   * a round trip and a flash of the whole column reloading.
   */
  async function confirmDelete() {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deletePack(pendingDelete.id);
      setPacks(prev => prev.filter(p => p.id !== pendingDelete.id));
      setPendingDelete(null);
    } catch (e) {
      setDeleteError(friendlyError(e, 'Could not delete that pack.'));
    } finally {
      setDeleting(false);
    }
  }

  /** Take a saved event off the personal list. Nothing else changes. */
  async function removeSaved(p: Row) {
    if (!p.slug) return;
    try {
      await unsavePack(p.slug);
      setPacks(prev => prev.filter(x => x.id !== p.id));
    } catch (e) {
      setError(friendlyError(e, 'Could not remove that event from your list.'));
    }
  }

  const visible = useMemo(() => {
    const now = today();
    const q   = search.trim().toLowerCase();

    return packs
      .filter(p => {
        if (filter === 'all') return true;
        // A pack with no dates yet is still being written, so it belongs with
        // the upcoming ones rather than falling off the list entirely.
        const end = p.ends_on ?? p.starts_on;
        if (!end) return filter === 'upcoming';
        return filter === 'upcoming' ? end >= now : end < now;
      })
      // Scoped to whoever they are acting as, the way BattlePlan's store view
      // is. Both sides are checked because the selector offers clubs as well as
      // stores: a store's packs are the ones held THERE (location_id), but a
      // club's are the ones it HOSTS (host_location_id), wherever they happen.
      // Matching only location_id hides every pack a club runs at a venue it
      // does not own, which is most of them. The personal list is already
      // scoped to the person, so it is not filtered here.
      .filter(p => !viewingStore
        || p.location_id === storeId
        || p.host_location_id === storeId)
      .filter(p => !q || p.name.toLowerCase().includes(q) || (p.game_name ?? '').toLowerCase().includes(q))
      // The query comes soonest-first, which is right for what is coming up
      // and backwards for what has been: on the Past list the event you want
      // is the one that just happened, so it is turned round here. All keeps
      // the query's order, since it is both lists at once.
      .sort((a, b) => filter === 'past'
        ? (b.ends_on ?? b.starts_on ?? '').localeCompare(a.ends_on ?? a.starts_on ?? '')
        : 0);
  }, [packs, filter, search, storeId, viewingStore]);

  /**
   * Where a tap goes: the event, in the modal every app's event lists share
   * (its public page in a frame, or a preview of a draft). Your own events
   * carry Edit Event there and in the kebab.
   */
  const [viewing, setViewing] = useState<EventPreview | null>(null);
  const manages = (p: Row) => viewingStore || !p.relation || MANAGES.includes(p.relation);
  const open = (p: Row) => setViewing({
    id: p.id, name: p.name, slug: p.slug, status: p.status,
    banner_path: p.banner_path, game: { slug: p.game_slug, name: p.game_name },
    starts_on: p.starts_on, ends_on: p.ends_on,
    canEdit: manages(p),
  });
  const edit = (p: { id: string }) => navigate(`/app/${p.id}/edit`);

  /**
   * The Get Started checklist, kept with the store it is about so a switch of
   * store never shows one's progress under another's name. Null until known,
   * and for good where there is no checklist to show.
   */
  const [progress, setProgress] = useState<{ storeId: string; value: GetStartedProgress | null } | null>(null);
  const readProgress = useCallback(async () => {
    if (!storeId) return;
    const value = await getStartedProgress(storeId);
    setProgress({ storeId, value });
  }, [storeId]);
  useEffect(() => { void readProgress(); }, [readProgress]);

  const [editingProfile, setEditingProfile] = useState(false);
  const started = progress?.storeId === storeId ? progress.value : null;
  const steps = store && started
    ? getStartedSteps(started, packs.filter(p => p.location_id === storeId || p.host_location_id === storeId), store.kind, today())
    : [];
  // Waits for the packs, or the steps' buttons would appear a moment after it.
  const gettingStarted = !loading && showGetStarted(started, steps);

  // The checklist arrives after My Battlepacks, and a phone's snapping row
  // stays on the column it was already showing, which would leave the
  // checklist off screen to the left. So start from it, unless the reader has
  // already taken hold of the row at this store.
  const rowRef = useRef<HTMLDivElement>(null);
  const rowTouched = useRef(false);
  useLayoutEffect(() => { rowTouched.current = false; }, [storeId]);
  useLayoutEffect(() => {
    if (gettingStarted && !rowTouched.current && rowRef.current) rowRef.current.scrollLeft = 0;
  }, [gettingStarted, storeId]);

  const goTo = (target: GetStartedTarget) => {
    if (target.kind === 'profile') setEditingProfile(true);
    else if (target.kind === 'create') setCreating(true);
    else navigate(`/app/${target.packId}/edit?open=${target.open}`);
  };

  const emptyCopy = error ?? (
    packs.length === 0
      ? viewingStore
        ? `No packs at this store yet.${canCreate ? ' Start one with the button below.' : ''}`
        : canCreate
          ? 'Nothing here yet. Save an event, sign up to one, or start your own with the button below.'
          : 'Nothing here yet. Events you sign up to or save will show up here.'
      : 'Nothing matches that filter.'
  );

  return (
    // Same frame as the other apps' home screens: a fixed-height page that owns
    // its own scrolling, with the footer pinned outside <main>. The navbar must
    // be fixed={false} — it defaults to fixed, which pins it over the content
    // instead of sitting in the flow above it.
    // neutral-950, not gray-950: ColumnShell's panel is neutral-900 on
    // neutral-700, and the sibling home screens are neutral-950 around it. The
    // Figma says gray/950 here, but that is inherited from the BattleCards file
    // this frame was duplicated from, and following it would leave a blue-tinted
    // page behind an untinted column.
    <div className="h-dvh overflow-hidden flex flex-col bg-neutral-950">
      <AppNavbar
        fixed={false}
        venue={store && { ...store, role: 'admin' }}
        onVenueSaved={() => { refetchStores(); void readProgress(); }}
      >
        {/* Shown to everyone attached to a store, even single-store admins,
            because the picker is also how they get back to their own view.
            Somebody with no store has only that view and needs no picker. */}
        {myStores.length > 0 && (
          <StoreSelector
            locations={myStores}
            selectedId={storeId}
            onSelect={selectStore}
            emptyOption
            emptyLabel="Your Profile"
            headerLabel="Viewing"
          />
        )}
      </AppNavbar>

      {/* Their own year, or the store's or club's while one is selected. */}
      {!storesLoading && !viewingStore && <WrappedCard userId={userId} place="home" />}
      {store && <WrappedCard userId={userId} store={store} place="home" />}

      <main className="flex flex-1 min-h-0 items-stretch pt-3 md:pt-9 w-full">
        {/* Below lg the columns scroll horizontally and snap, so a second column
            can be added later without revisiting this. items-stretch is what
            makes the column full height — ColumnShell sizes itself from it. */}
        <div
          ref={rowRef}
          onPointerDown={() => { rowTouched.current = true; }}
          className={`${COLUMN_ROW} py-2 lg:py-0`}
        >
          {/* First while it lasts: on a phone the first column is the one you
              see, and this is the page's answer to "what do I do here?" */}
          {gettingStarted && store && (
            <GetStartedColumn
              key={store.id}
              steps={steps}
              noun={store.kind === 'club' ? 'club' : 'store'}
              onGo={goTo}
              onHide={async () => { await hideGetStarted(store.id); await readProgress(); }}
            />
          )}

          <ScrollColumn
            icon={<Shield className="w-12 h-12 text-primary-500" />}
            title="My Battlepacks"
            tabLabel="Packs"
            description={viewingStore
              ? "Events you've created, and their BattlePacks."
              : canCreate
                ? "Events you're running, helping run, going to, or have saved."
                : "Events you're going to, helping run, or have saved."}
            loading={loading || storesLoading}
            items={visible}
            getKey={p => p.id}
            empty={emptyCopy}
            beforeList={
              <div className="w-full flex flex-col gap-1.5">
                <Select
                  value={filter}
                  onChange={e => setFilter(e.target.value as Filter)}
                  options={FILTERS}
                />
                <Input
                  placeholder="Search"
                  leftIcon={<Magnifer className="w-4 h-4" />}
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </div>
            }
            renderItem={p => {
              const mine = manages(p);
              return (
                <BattlepackListItem
                  name={p.name}
                  gameName={p.game_name}
                  /* Shared artwork map first — games.icon is empty for most of
                     the catalogue, so reading it alone left every row blank. */
                  gameIcon={(p.game_slug && GAME_ICONS[p.game_slug]) || p.game_icon}
                  startsOn={p.starts_on}
                  endsOn={p.ends_on}
                  status={p.status}
                  bannerUrl={bannerUrl(p.banner_path)}
                  tag={!viewingStore && p.relation ? RELATION_TAG[p.relation] : undefined}
                  onOpen={() => open(p)}
                  /* Delete for an event that is yours to delete; "remove from
                     my list" for one you only saved. An event you are going to
                     is left or dropped from its own page, where the
                     consequences are explained. */
                  menu={(mine || p.relation === 'saved') && (
                    <Dropdown
                      align="right"
                      menuClassName="w-48"
                      trigger={
                        <button
                          type="button"
                          aria-label={`Actions for ${p.name}`}
                          className="p-1 rounded text-gray-400 hover:text-white cursor-pointer"
                        >
                          <MenuDots className="w-4 h-4" />
                        </button>
                      }
                    >
                      {mine && (
                        <DropdownItem icon={<Pen2 className="w-4 h-4" />} onClick={() => edit(p)}>
                          Edit Event
                        </DropdownItem>
                      )}
                      {mine ? (
                        <DropdownItem
                          icon={<TrashBinMinimalistic className="w-4 h-4" />}
                          className="text-red-400"
                          onClick={() => setPendingDelete(p)}
                        >
                          Delete
                        </DropdownItem>
                      ) : (
                        <DropdownItem
                          icon={<Bookmark className="w-4 h-4" />}
                          onClick={() => void removeSaved(p)}
                        >
                          Remove from my list
                        </DropdownItem>
                      )}
                    </Dropdown>
                  )}
                />
              );
            }}
            footer={canCreate && (
              <Button
                variant="outline"
                leftIcon={<AddCircle className="w-4 h-4" />}
                className="w-full"
                onClick={() => setCreating(true)}
              >
                New Battlepack
              </Button>
            )}
          />

          {/* What has changed in the app, the same column the other three apps
              carry. Second so the packs stay first: the work, then the news. */}
          <NewsColumn app="battlepack" appName="BattlePack" />
        </div>
      </main>

      <AppFooter className="shrink-0" appName="BattlePack" version={__APP_VERSION__} buildDate={__APP_BUILD_DATE__} />
      <ColumnTabBar />

      <EventPreviewModal event={viewing} onClose={() => setViewing(null)} onEdit={edit} />

      {/* Get Started's own way into the profile, the same editor as the user
          menu's. */}
      {store && (
        <EditLocationProfileModal
          open={editingProfile}
          onClose={() => setEditingProfile(false)}
          location={store}
          onSaved={() => { refetchStores(); void readProgress(); }}
        />
      )}

      <NewPackModal
        open={creating}
        onClose={() => setCreating(false)}
        stores={myStores}
        defaultStoreId={storeId}
        onCreated={id => navigate(`/app/${id}/edit`)}
      />

      {/* Always asked, unlike removing a category — that hides content it can
          give back, and this does not. Deleting takes the rounds, every section
          and the published URL with it. */}
      <Modal
        open={pendingDelete !== null}
        onClose={() => (deleting ? undefined : setPendingDelete(null))}
        className="max-w-sm"
      >
        <div className="flex flex-col gap-4 p-5">
          <h2 className="font-heading text-xl text-white">
            Delete {pendingDelete?.name ?? 'this pack'}?
          </h2>
          <p className="font-body text-sm text-gray-300">
            This removes the event and everything in it — the schedule, every
            section, and the whole document. It cannot be undone.
          </p>
          {pendingDelete?.status === 'published' && (
            <p className="font-body text-sm text-gray-300">
              It is published, so its public link will stop working. That address
              is retired for good and cannot be given to another pack.
            </p>
          )}
          {/* Only when there is somebody. A warning about emails that are not
              going to be sent teaches an organiser to ignore the ones that are. */}
          {deleteAudience > 0 && (
            <p className="font-body text-sm text-gray-300">
              <strong className="text-white">
                {deleteAudience === 1 ? '1 person has' : `${deleteAudience} people have`}
              </strong>{' '}
              this event in their calendar. Deleting emails{' '}
              {deleteAudience === 1 ? 'them' : 'all of them'} to say it is not going
              ahead — their calendar entry stays until they remove it themselves.
            </p>
          )}
          {deleteError && <p role="alert" className="font-body text-sm text-red-400">{deleteError}</p>}
          <ButtonPair>
            <Button color="danger" onClick={confirmDelete} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete'}
            </Button>
            <Button
              variant="outline"
              color="secondary"
              onClick={() => setPendingDelete(null)}
              disabled={deleting}
            >
              Keep it
            </Button>
          </ButtonPair>
        </div>
      </Modal>
    </div>
  );
}
