import { useState, useEffect, useMemo, useRef, useCallback, type ChangeEvent, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase, AppFooter, Button, Modal, Input, Select, SearchSelect, Checkbox, ArrowRight, UserRounded, Widget2, NewsColumn, PaginatedColumn, ScrollColumn, ColumnShell, ColumnHeader, HR, Shield, RichTextEditor, ListCheck, Gallery, Callout, CheckCircle as CheckCircleIcon, CloseCircle, FriendsColumn, ColumnTabBar, useBookingShares, Dropdown, DropdownItem, TrashBinMinimalistic, MenuDots, ProfileModalProvider, HandleLink, Badge, Trophy, COLUMN_ROW, WrappedCard, inRegionOf, OpponentPicker, Pen2, openInApp, EventPreviewModal, useBattlePackApp, useCanCreatePacks } from '@battleplans/ui';
import type { IncomingBookingShare } from '@battleplans/ui';
import { BattleItem } from '../components/BattleItem';
import { BattleGridItem } from '../components/BattleGridItem';
import { BattleDetailsModal } from '../components/BattleDetailsModal';
import { useBattles, type BattleResult } from '../hooks/useBattles';
import { useOpponents, type SelectedOpponent } from '../hooks/useOpponents';
import { logBattle, opponentNames, type LoggedBattle } from '../lib/logBattle';
import { saveBookingOpponents } from '../lib/bookingOpponents';
import AppNavbar from '../components/AppNavbar';
import DatePickerInput from '../components/DatePickerInput';
import { StoreSelector } from '../components/StoreSelector';
import { useSelectedVenue } from '../hooks/useSelectedVenue';
import { BookingItem } from '../components/BookingItem';
import { VenueScopeHint } from '../components/VenueScopeHint';
import { BookingDetailModal, BookingInvitationModal } from '../components/BookingDetailModal';
import { GAME_ICONS } from '../components/gameIcons';
import {
  useGames, useAllGames, useLocations, useTimeslots, useUserBookings, useTableAvailability, useDayHasCapacity,
  useManagedLocations, useUpcomingBookings, useUserProfile, useSuggestedBattles,
  useRecentBookedGames, useBookingFee, useVenueEvents, useLocationHasApp,
  useIsOrganiser, useMyEvents, useDayBookable,
  formatTimeslotLabel, formatBookingTime, orgNoun, orgNounTitle,
} from '../hooks/useBookingData';
import type { Location, BattleSuggestion, UpcomingBooking, Booking, VenueEvent, LocationKind } from '../hooks/useBookingData';
import { friendlyError } from '@battleplans/ui';

declare const __APP_VERSION__: string;
declare const __APP_BUILD_DATE__: string;

// ── Icons ─────────────────────────────────────────────────────────────────────

const BoxIcon = () => (
  <svg className="w-12 h-12 text-primary-500" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="6" y="14" width="36" height="28" rx="3" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M6 20h36" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
    <path d="M2 14l6-8h32l6 8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M19 20v6h10v-6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

const AddCircleIcon = () => (
  <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5"/>
    <path d="M8 5v6M5 8h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
  </svg>
);

// Bar-chart icon for the My Battles "Stats" button (Figma statistic-chart).
const ChartIcon = () => (
  <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M2 14h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
    <path d="M4.5 14V8M8 14V3M11.5 14v-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
  </svg>
);

// ── Logo ──────────────────────────────────────────────────────────────────────

const BattlePlanLogo = () => (
  <span className="font-heading text-white text-base tracking-wide">BattlePlan</span>
);

// ── New Booking Modal ─────────────────────────────────────────────────────────

/** Someone resolved by the lookup_user_for_venue RPC. */
interface FoundCustomer {
  user_id:  string;
  handle:   string | null;
  username: string | null;
}

/** Good enough to tell an email apart from a @handle before we try to send to it. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function NewBookingModal({
  open, onClose, userId, onCreated, lockedLocationId, initialLocationId, initialDate,
}: {
  open: boolean;
  onClose: () => void;
  userId: string | null;
  onCreated: () => void;
  /** Opened from the store view: this venue, not switchable. */
  lockedLocationId?: string;
  /** Opened from a venue's profile page: this venue to start with, switchable. */
  initialLocationId?: string;
  /** With initialLocationId: the date to start on (YYYY-MM-DD) — an Opening Hours row. */
  initialDate?: string;
}) {
  const [name,       setName]       = useState('');
  const [gameId,     setGameId]     = useState('');
  const [locationId, setLocationId] = useState('');
  const [date,       setDate]       = useState('');
  const [timeslotId, setTimeslotId] = useState('');
  const [saving,     setSaving]     = useState(false);
  const [error,      setError]      = useState<string | null>(null);

  // Booking on someone else's behalf — venue admins and staff only.
  const [forSomeoneElse, setForSomeoneElse] = useState(false);
  const [identifier,     setIdentifier]     = useState('');
  const [found,          setFound]          = useState<FoundCustomer | null>(null);
  const [searched,       setSearched]       = useState(false);
  const [searching,      setSearching]      = useState(false);

  // Who they're playing. Optional, and only asked about your own booking.
  const [opponents,      setOpponents]      = useState<SelectedOpponent[]>([]);
  // Set once the booking is made but someone couldn't be invited to it.
  const [notInvited,     setNotInvited]     = useState<string[]>([]);
  const { opponents: roster, refetch: refetchRoster } = useOpponents(userId);

  const { games,     loading: gamesLoading }     = useGames();
  const { locations, loading: locationsLoading } = useLocations();
  const { username, preferredLocationId, region } = useUserProfile(userId);
  const { gameIds: recentGameIds }               = useRecentBookedGames(userId, 5);
  const { timeslots, loading: timeslotsLoading } = useTimeslots(locationId || null, date || null);
  const { kinds, available, loading: availLoading } = useTableAvailability(locationId || null, date || null, timeslotId || null);

  // Which kind of table. '' means the venue's tables are unlabelled, which is
  // stored as NULL — the same thing every booking made before labels existed.
  const [tableLabel, setTableLabel] = useState('');

  // Default to the first kind with something left, so the form opens on a
  // choice that can actually be submitted rather than one that cannot.
  useEffect(() => {
    if (!kinds || kinds.length === 0) { setTableLabel(''); return; }
    const stillOffered = kinds.some(k => (k.label ?? '') === tableLabel && k.available > 0);
    if (stillOffered) return;
    setTableLabel((kinds.find(k => k.available > 0) ?? kinds[0]).label ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kinds]);

  /** What's left of the kind actually chosen — the number the button obeys. */
  const chosenKindFree = kinds
    ? (kinds.find(k => (k.label ?? '') === tableLabel)?.available ?? available ?? 0)
    : (available ?? 0);
  // Answered as soon as a date is picked, so a closed day is called out before
  // the customer is asked for a time.
  const { hasCapacity: dayHasCapacity, loading: dayLoading } = useDayHasCapacity(locationId || null, date || null);
  // Same rule, asked of the calendar for every date it draws rather than of one
  // date after the fact.
  const isDayBookable = useDayBookable(locationId || null);
  const { fee }                                  = useBookingFee(locationId || null, date || null, timeslotId || null, tableLabel || null);
  const { roles: venueRoles }                    = useManagedLocations(userId);

  // You can only book for someone else at a venue you actually work at, so the
  // option appears once a venue you're attached to is chosen. The INSERT policy
  // enforces the same rule server-side.
  const canBookForOthers = !!locationId && !!venueRoles[locationId];

  const today = new Date().toISOString().slice(0, 10);

  // Pre-fill the name with the user's username when the modal opens, unless
  // they've already typed something. Not while booking for someone else — the
  // name field is the customer's then, not yours.
  useEffect(() => {
    if (!open || name || !username || forSomeoneElse) return;
    setName(username);
  }, [open, name, username, forSomeoneElse]);

  // Opened from the store view: that venue, fixed.
  useEffect(() => {
    if (!open || !lockedLocationId) return;
    setLocationId(lockedLocationId);
  }, [open, lockedLocationId]);

  // Opened from a venue's profile page: start on that venue, if it's bookable.
  useEffect(() => {
    if (!open || locationId || !initialLocationId || lockedLocationId) return;
    if (!locations.some(l => l.id === initialLocationId)) return;
    setLocationId(initialLocationId);
    if (initialDate) setDate(initialDate);
  }, [open, locationId, initialLocationId, initialDate, locations, lockedLocationId]);

  // Pre-select the user's preferred location when the modal opens, unless they've
  // already picked one. Guarded on the location still existing in the list.
  useEffect(() => {
    if (!open || locationId || !preferredLocationId || lockedLocationId) return;
    if (initialLocationId && locations.some(l => l.id === initialLocationId)) return;
    if (!locations.some(l => l.id === preferredLocationId)) return;
    setLocationId(preferredLocationId);
  }, [open, locationId, preferredLocationId, locations, lockedLocationId, initialLocationId]);

  // Losing the right to book for others (by switching venue) must not leave a
  // half-filled customer behind that the submit would still try to use.
  useEffect(() => {
    if (canBookForOthers) return;
    setForSomeoneElse(false);
    setIdentifier(''); setFound(null); setSearched(false);
  }, [canBookForOthers]);

  // Pre-select the game they last booked, unless they've already picked one.
  // Guarded on that game still being bookable.
  useEffect(() => {
    if (!open || gameId || recentGameIds.length === 0) return;
    const last = recentGameIds[0];
    if (!games.some(g => g.id === last)) return;
    setGameId(last);
  }, [open, gameId, recentGameIds, games]);

  /**
   * Their recent games first, then a divider, then everything else A–Z — so the
   * handful of games someone actually books are always a glance away.
   */
  const gameOptions = useMemo(() => {
    const recent = recentGameIds
      .map(id => games.find(g => g.id === id))
      .filter((g): g is NonNullable<typeof g> => Boolean(g));
    const recentIds = new Set(recent.map(g => g.id));
    const rest = games
      .filter(g => !recentIds.has(g.id))
      .sort((a, b) => a.name.localeCompare(b.name));

    return [...recent, ...rest].map((g, i) => {
      const icon = GAME_ICONS[g.slug];
      return {
        value: g.id,
        label: g.name,
        // First row after the recent block gets the divider.
        separatorBefore: recent.length > 0 && i === recent.length,
        icon: (
          <span className="size-6 rounded overflow-hidden bg-neutral-700 flex items-center justify-center">
            {icon
              ? <img src={icon} alt="" className="w-full h-full object-cover" />
              : <Widget2 className="w-3.5 h-3.5 text-neutral-400" />}
          </span>
        ),
      };
    });
  }, [games, recentGameIds]);

  // Reset downstream fields when upstream selection changes
  const handleLocationChange = (id: string) => { setLocationId(id); setDate(''); setTimeslotId(''); };
  const handleDateChange     = (d: string)  => { setDate(d); setTimeslotId(''); };

  // ── Which venues get offered ──────────────────────────────────────────────
  // Venues far from the user are hidden by default, not removed — someone
  // travelling interstate, or living either side of a border, still has to be
  // able to book. The toggle resets with each open so the default is what
  // people actually see.
  //
  // `region` is null for anyone who hasn't given us a postcode, and inRegionOf
  // returns everything in that case — so this is a no-op until onboarding has
  // asked. The already-chosen venue is always kept, or picking one and then
  // toggling the filter back on would blank the field the user just filled.
  const [showAllVenues, setShowAllVenues] = useState(false);
  useEffect(() => { if (open) setShowAllVenues(false); }, [open]);

  const offeredLocations = useMemo(() => {
    if (showAllVenues) return locations;
    const near = inRegionOf(locations, region);
    const chosen = locations.find(l => l.id === locationId);
    return chosen && !near.includes(chosen) ? [...near, chosen] : near;
  }, [locations, region, showAllVenues, locationId]);

  const hiddenVenueCount = locations.length - offeredLocations.length;

  const trimmedIdentifier = identifier.trim();
  const identifierIsEmail = EMAIL_RE.test(trimmedIdentifier);

  /**
   * Who this booking is for. Three outcomes:
   *   - an existing account  → attach it, they see it straight away
   *   - an unknown email     → a guest booking, and we invite them
   *   - an unknown @handle   → nothing we can do; handles aren't contactable
   */
  const customerResolved =
    !forSomeoneElse
      ? true
      : found !== null || (searched && identifierIsEmail);

  const tablesReady = locationId && date && timeslotId && !availLoading;
  // Gated on the CHOSEN kind, not the total. With benches free but every
  // wargaming table taken, the venue has capacity and this booking does not.
  const canSubmit   = name.trim() && locationId && date && timeslotId && tablesReady
                      && available !== null && chosenKindFree > 0 && customerResolved;

  const resetCustomer = () => {
    setForSomeoneElse(false); setIdentifier(''); setFound(null);
    setSearched(false); setSearching(false);
  };

  const handleClose = () => {
    if (saving) return;
    setName(''); setGameId(''); setLocationId(lockedLocationId ?? ''); setDate('');
    setTimeslotId(''); setError(null); setOpponents([]); setNotInvited([]);
    resetCustomer();
    onClose();
  };

  // A new search invalidates the last one, so a stale match can't be submitted.
  const handleIdentifierChange = (v: string) => {
    setIdentifier(v); setFound(null); setSearched(false); setError(null);
  };

  const handleFindCustomer = async () => {
    if (!trimmedIdentifier) return;
    setSearching(true);
    setError(null);
    setFound(null);
    const { data, error: rpcErr } = await supabase
      .rpc('lookup_user_for_venue', { identifier: trimmedIdentifier });
    setSearching(false);
    setSearched(true);
    if (rpcErr) { setError(friendlyError(rpcErr)); return; }
    const match = ((data as FoundCustomer[] | null) ?? [])[0] ?? null;
    setFound(match);
    // Their display name is a better default than whatever's in the box, but
    // it stays editable — the venue may know them by something else.
    if (match) setName(match.username?.trim() || (match.handle ? `@${match.handle}` : ''));
  };

  const handleConfirm = async () => {
    if (!canSubmit || !userId) return;
    setSaving(true);
    setError(null);
    // Snapshot the location + timeslot details as they are now, so later edits to
    // either don't rewrite what this booking shows.
    const loc = locations.find(l => l.id === locationId);
    const ts  = timeslots.find(t => t.id === timeslotId);

    // A guest booking (null user_id) is a real booking the venue holds; if that
    // address ever signs up, the database hands them the booking. See
    // 20260811040000.
    const bookingUserId = forSomeoneElse ? (found?.user_id ?? null) : userId;
    const bookingEmail  = forSomeoneElse && identifierIsEmail ? trimmedIdentifier : null;

    const insert = supabase.from('bookings').insert({
      user_id:    bookingUserId,
      user_name:  name.trim(),
      user_email: bookingEmail,
      game_id:    gameId || null,
      location_id: locationId,
      timeslot_id: timeslotId,
      // NULL when the venue's tables are unlabelled, which is what every
      // booking made before this existed also says.
      table_label: tableLabel || null,
      date,
      // Always recorded, so "who actually took this booking" is never guesswork.
      created_by_user_id:  userId,
      location_name:       loc?.name       ?? null,
      timeslot_name:       ts?.name         ?? null,
      timeslot_start_time: ts?.start_time   ?? null,
      timeslot_end_time:   ts?.end_time     ?? null,
    });

    const against = forSomeoneElse ? [] : opponents;
    const { data: booked, error: err } = against.length
      ? await insert.select('id').single()
      : await insert;
    if (err) { setSaving(false); setError(friendlyError(err, 'Couldn’t make the booking.')); return; }

    const failed = booked ? await saveBookingOpponents(userId, (booked as { id: string }).id, against) : [];
    setSaving(false);
    onCreated();
    if (against.length) refetchRoster();
    // The table is booked either way, so this is a note, not an error.
    if (failed.length) { setNotInvited(failed); return; }
    handleClose();
  };

  if (notInvited.length > 0) {
    return (
      <Modal open={open} onClose={handleClose} className="max-w-sm">
        <div className="flex flex-col gap-3 p-5">
          <h2 className="font-heading text-xl text-white">Your table is booked</h2>
          <p className="font-body text-base text-neutral-300">
            We couldn’t invite {notInvited.join(' or ')}. You can try again from Invite Friends on the booking.
          </p>
          <div className="flex justify-end pt-1">
            <Button color="primary" size="sm" onClick={handleClose}>Done</Button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open={open} onClose={handleClose}>
      <div className="flex flex-col gap-4 p-5">

        <div className="flex flex-col gap-1">
          <h2 className="font-heading text-xl text-white">New Booking</h2>
          <p className="font-body text-base text-neutral-300">
            {forSomeoneElse ? 'Book a table for a customer.' : 'Book a table at a nearby store.'}
          </p>
        </div>

        {canBookForOthers && (
          <Checkbox
            label="This booking is for someone else"
            checked={forSomeoneElse}
            onChange={e => {
              const on = e.target.checked;
              setForSomeoneElse(on);
              setIdentifier(''); setFound(null); setSearched(false);
              // Your own name is a bad default for a customer's booking, and
              // vice versa, so the name field starts clean either way.
              setName(on ? '' : (username ?? ''));
            }}
          />
        )}

        {forSomeoneElse && (
          <div className="flex flex-col gap-2 p-3 rounded-lg bg-neutral-800 border border-neutral-700">
            <Input
              label="Their Username or Email"
              type="text"
              placeholder="@their-handle or their@email.com"
              leftIcon={<UserRounded className="w-4 h-4" />}
              helperText="We'll check whether they already have a BattlePlan account."
              value={identifier}
              disabled={searching || saving}
              onChange={e => handleIdentifierChange(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleFindCustomer(); } }}
            />
            <Button
              variant="outline"
              color="primary"
              size="sm"
              className="self-start"
              loading={searching}
              disabled={!trimmedIdentifier || searching || saving}
              onClick={handleFindCustomer}
            >
              Find Customer
            </Button>

            {found && (
              <p className="font-body text-sm text-green-400">
                Found {found.username?.trim() || (found.handle ? `@${found.handle}` : 'their account')}
                {found.username?.trim() && found.handle ? ` (@${found.handle})` : ''} — this booking
                will appear in their app straight away.
              </p>
            )}

            {searched && !searching && !found && identifierIsEmail && (
              <p className="font-body text-sm text-neutral-300">
                No account with that email yet. The booking is still yours to keep — we'll
                email them an invite, and if they join with that address the booking
                will be waiting for them.
              </p>
            )}

            {searched && !searching && !found && !identifierIsEmail && (
              <p className="font-body text-sm text-yellow-400">
                No account with that username. Enter their email address instead so we
                can invite them.
              </p>
            )}
          </div>
        )}

        <Input
          label={forSomeoneElse ? 'Their Name' : 'Your Name'}
          type="text"
          placeholder={forSomeoneElse ? 'Customer name' : 'Your name'}
          leftIcon={<UserRounded className="w-4 h-4" />}
          helperText={forSomeoneElse
            ? 'Shown on the booking so you know whose table it is.'
            : 'The store will see this name in your booking.'}
          value={name}
          onChange={e => setName(e.target.value)}
        />

        <SearchSelect
          label="Game (Optional)"
          placeholder="Choose Game"
          searchPlaceholder="Search games…"
          value={gameId}
          onChange={setGameId}
          disabled={gamesLoading}
          emptyLabel="No games match your search."
          options={gameOptions}
        />

        {!forSomeoneElse && (
          <OpponentPicker
            label="Who are you playing? (Optional)"
            value={opponents}
            onChange={setOpponents}
            options={roster}
            helperText="Anyone with a BattlePlan account gets an invite. The venue doesn’t see this."
          />
        )}

        {/* Opened from the store view, the venue is already decided. */}
        {!lockedLocationId && (
        <div className="flex flex-col gap-1.5">
        <SearchSelect
          label="Location"
          placeholder="Choose a Venue"
          searchPlaceholder="Search venues…"
          value={locationId}
          onChange={handleLocationChange}
          disabled={locationsLoading}
          emptyLabel="No venues match your search."
          options={offeredLocations.map(l => {
            const isUrl = l.icon?.startsWith('http');
            return {
              value: l.id,
              label: l.name,
              icon: (
                <span className="size-6 rounded overflow-hidden bg-neutral-700 flex items-center justify-center">
                  {isUrl
                    ? <img src={l.icon} alt="" className="w-full h-full object-cover" />
                    : l.icon
                      ? <span className="text-base leading-none">{l.icon}</span>
                      : <span className="font-body text-xs font-bold text-primary-300 uppercase">{l.name[0]}</span>}
                </span>
              ),
            };
          })}
        />

        <VenueScopeHint
          region={region}
          hiddenCount={hiddenVenueCount}
          showingAll={showAllVenues}
          onToggle={() => setShowAllVenues(v => !v)}
        />
        </div>
        )}

        {locationId && (
          <DatePickerInput
            label="Date"
            value={date}
            min={today}
            // Crosses out days this place never opens — a weekday it doesn't
            // run, an off week for a fortnightly night, a closure. A full day
            // stays selectable; the form explains that one properly.
            isDateBookable={isDayBookable}
            onChange={handleDateChange}
          />
        )}

        {/* Answered on the DATE, before a time is asked for. The picker takes
            any date, so a customer can land on one the venue has closed — and
            used to have to choose a timeslot before anything said so. */}
        {/* Deliberately not "no tables available" — a day can fail because every
            table is blocked, OR because the venue simply does not open that
            weekday, and naming the wrong cause is worse than naming none. */}
        {locationId && date && !dayLoading && dayHasCapacity === false && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-900/40 border border-red-700">
            <span className="font-body text-sm text-red-300">
              Nothing available on this date. Try another day.
            </span>
          </div>
        )}

        {/* Hidden rather than disabled when the day is closed: there is no time
            to pick, and offering an empty control invites the click this change
            exists to save. */}
        {locationId && date && dayHasCapacity !== false && (
          <Select
            label="Time"
            value={timeslotId}
            onChange={e => setTimeslotId(e.target.value)}
            disabled={timeslotsLoading || dayLoading}
          >
            <option value="">{timeslotsLoading ? 'Loading…' : timeslots.length === 0 ? 'No timeslots available' : 'Select a timeslot'}</option>
            {timeslots.map(t => <option key={t.id} value={t.id}>{formatTimeslotLabel(t)}</option>)}
          </Select>
        )}

        {/* Only asked when there is a choice to make. A venue whose tables are
            all one kind never sees this, and the booking still records that
            kind so the counts stay comparable. */}
        {tablesReady && !availLoading && kinds && kinds.length > 1 && (
          <Select
            label="Table type"
            value={tableLabel}
            onChange={e => setTableLabel(e.target.value)}
          >
            {kinds.map(k => (
              <option key={k.label ?? ''} value={k.label ?? ''} disabled={k.available === 0}>
                {(k.label ?? 'Any table')} — {k.available === 0 ? 'none left' : `${k.available} free`}
              </option>
            ))}
          </Select>
        )}

        {tablesReady && !availLoading && available !== null && (
          chosenKindFree > 0 ? (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-green-900/40 border border-green-700">
              <span className="font-body text-sm text-green-300">
                {/* Says which kind once there is more than one, because "3
                    tables available" against a Table type of Painting bench
                    reads as three benches when it may be three of anything. */}
                {chosenKindFree} {chosenKindFree === 1 ? 'table' : 'tables'} available
                {kinds && kinds.length > 1 && tableLabel ? ` — ${tableLabel}` : ''} for this time
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-900/40 border border-red-700">
              <span className="font-body text-sm text-red-300">
                {kinds && kinds.length > 1 && tableLabel
                  ? `No ${tableLabel} tables available at this time`
                  : 'No tables available at this time'}
              </span>
            </div>
          )
        )}

        {/* The venue's booking fee. Shown as soon as a venue is picked so the
            cost isn't a surprise at the end, then narrowed if the chosen day or
            timeslot is priced differently. BattlePlan takes no payment — this
            is the store telling the player what to expect. */}
        {fee && (
          <Callout>
            {/* Deliberately static rather than derived from amount_cents. The
                store's message states its own figures, and a heading built
                from the amount could contradict them — "$10 booking fee" over
                wording that says $5. One voice, the venue's. */}
            {fee.amountCents > 0 && (
              <span className="font-medium text-white">This venue has a booking fee.</span>
            )}
            <span className={fee.amountCents > 0 ? 'block mt-1 text-neutral-300' : 'text-neutral-300'}>
              {fee.message}
            </span>
            {/* BattlePlan takes no payment, so say where it is actually taken —
                otherwise "booking fee" on a Confirm screen reads like something
                about to be charged here. */}
            {fee.amountCents > 0 && (
              <span className="block mt-1.5 text-xs text-neutral-400">
                This fee is paid in-person at the venue.
              </span>
            )}
          </Callout>
        )}

        {error && <p className="font-body text-sm text-red-400">{error}</p>}

        <div className="flex items-center justify-end gap-3 pt-1">
          <Button variant="ghost" color="danger" size="sm" disabled={saving} onClick={handleClose}>
            Cancel
          </Button>
          <Button
            color="primary"
            size="sm"
            loading={saving}
            disabled={!canSubmit}
            rightIcon={<ArrowRight className="w-4 h-4" />}
            onClick={handleConfirm}
          >
            Confirm Booking
          </Button>
        </div>

      </div>
    </Modal>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

// Row heights, in px. The columns fill the viewport and derive their page size
// from the space left over (see useAutoPageSize), so these must match the rows'
// rendered height. If you change a row's design, change the constant with it.
//
// My Battles and the two store booking columns scroll instead of paginating, so
// they need no fixed row height — the store columns carry group dividers, whose
// height a single per-row constant couldn't account for.
// NewsItem = 2 border + 26 padding + title 24 + rule 1 + clamped body 116
//            (5 lines of SM Regular, measured) + button ~38 + three 6px gaps.
//            Rounded up: a slightly high value costs a little whitespace, a low
//            one clips the last row.
// Suggestion card: 2 border + 26 padding + 56 text rows + 8 gap + 38 buttons.
const SUGGESTION_ITEM_H = 130;

const DAY_NAMES_SHORT = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
function bookingDateLabel(iso: string): string {
  const [y,m,d] = iso.split('-').map(Number);
  const dt = new Date(y, m-1, d);
  return `${DAY_NAMES_SHORT[dt.getDay()]} ${String(d).padStart(2,'0')}/${String(m).padStart(2,'0')}/${String(y).slice(2)}`;
}

/** A booking someone shared with you — dashed purple, with Accept / Decline. */
function InvitationCard({ share, busy, onAccept, onDecline, onOpen }: {
  share: IncomingBookingShare;
  busy: boolean;
  onAccept: () => void;
  onDecline: () => void;
  onOpen: () => void;
}) {
  const icon = share.gameSlug ? GAME_ICONS[share.gameSlug] : undefined;
  const time = share.timeslotStart
    ? formatBookingTime({ start_time: share.timeslotStart, end_time: share.timeslotEnd ?? '' })
    : '';
  return (
    <div
      className="bg-primary-950 border border-primary-600 border-dashed rounded-lg p-[13px] flex flex-col gap-1.5 shadow-md overflow-hidden w-full cursor-pointer"
      onClick={onOpen}
      role="button"
      tabIndex={0}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}
    >
      <div className="flex gap-3 items-center w-full">
        <div className="w-16 h-16 rounded-sm overflow-hidden shrink-0 bg-neutral-700 flex items-center justify-center self-center">
          {icon ? <img src={icon} alt="" className="w-full h-full object-cover" /> : <span className="font-heading text-white text-xs text-center px-1">{share.gameName ?? '?'}</span>}
        </div>
        <div className="flex flex-col flex-1 min-w-0 justify-center">
          <p className="font-heading text-primary-200 text-lg leading-6 line-clamp-2">
            {share.gameName ?? 'Booking'} with <HandleLink userId={share.sharer.id} handle={share.sharer.handle} avatarUrl={share.sharer.avatarUrl} />
          </p>
          <p className="font-body text-sm font-bold text-neutral-300 leading-5 opacity-50 truncate">{share.locationName}</p>
          <p className="font-body text-sm text-neutral-50 leading-5 truncate">{bookingDateLabel(share.date)}</p>
          <p className="font-body text-sm text-neutral-50 leading-5 truncate">{time}</p>
        </div>
      </div>
      {/* Buttons below the info, full-width. Decline (red) left, Accept (green) right. */}
      <div className="flex gap-2.5 items-center w-full" onClick={e => e.stopPropagation()}>
        <Button variant="outline" color="danger" size="sm" className="flex-1 justify-center" rightIcon={<CloseCircle className="w-4 h-4" />} disabled={busy} onClick={onDecline}>Decline</Button>
        <Button variant="outline" color="success" size="sm" className="flex-1 justify-center" rightIcon={<CheckCircleIcon className="w-4 h-4" />} disabled={busy} onClick={onAccept}>Accept</Button>
      </div>
    </div>
  );
}

/** A booking you accepted an invite to — a normal card titled "{game} with
 *  @{sharer}", tappable, with a Leave option. */
function AcceptedBookingCard({ share, busy, onOpen, onLeave }: {
  share: IncomingBookingShare;
  busy: boolean;
  onOpen: () => void;
  onLeave: () => void;
}) {
  const icon = share.gameSlug ? GAME_ICONS[share.gameSlug] : undefined;
  const time = share.timeslotStart
    ? formatBookingTime({ start_time: share.timeslotStart, end_time: share.timeslotEnd ?? '' })
    : '';
  return (
    <div
      className="bg-neutral-800 border border-neutral-700 rounded-lg p-[13px] flex gap-1.5 items-center shadow-md overflow-hidden cursor-pointer hover:border-neutral-600 transition-colors"
      onClick={onOpen}
      role="button"
      tabIndex={0}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}
    >
      <div className="w-16 h-16 rounded-sm overflow-hidden shrink-0 bg-neutral-700 flex items-center justify-center self-center">
        {icon ? <img src={icon} alt="" className="w-full h-full object-cover" /> : <span className="font-heading text-white text-xs text-center px-1">{share.gameName ?? '?'}</span>}
      </div>
      <div className="flex flex-col flex-1 min-w-0 justify-center">
        <span className="font-heading text-lg text-white leading-6 line-clamp-2">
          {share.gameName ?? 'Booking'} with <HandleLink userId={share.sharer.id} handle={share.sharer.handle} avatarUrl={share.sharer.avatarUrl} />
        </span>
        <span className="font-body text-sm font-bold text-neutral-300 leading-5 opacity-50 truncate">{share.locationName}</span>
        <span className="font-body text-sm text-neutral-50 leading-5 truncate">{bookingDateLabel(share.date)}</span>
        <span className="font-body text-sm text-neutral-50 leading-5 truncate">{time}</span>
      </div>
      <div className="self-start" onClick={e => e.stopPropagation()}>
        <Dropdown
          align="right"
          trigger={
            <button type="button" aria-label="Booking options" className="p-1 opacity-50 hover:opacity-100 transition-opacity shrink-0">
              <MenuDots className="w-4 h-4 text-white" />
            </button>
          }
        >
          <DropdownItem icon={<TrashBinMinimalistic className="w-4 h-4 text-red-400" />} disabled={busy} onClick={onLeave}>
            <span className="text-red-400">Leave Booking</span>
          </DropdownItem>
        </Dropdown>
      </div>
    </div>
  );
}

/** A booking to start from a venue's profile page. */
interface BookAt { locationId: string; date?: string }

function BookingCard({ userId, bookAt, onBookAtHandled }: {
  userId: string | null;
  /** Venue (and maybe date) to open New Booking on — from /app?book=<id>&date=<YYYY-MM-DD>. */
  bookAt?: BookAt | null;
  onBookAtHandled?: () => void;
}) {
  const [initialLocationId, setInitialLocationId] = useState<string | undefined>(undefined);
  const [initialDate, setInitialDate] = useState<string | undefined>(undefined);
  const [newBookingOpen, setNewBookingOpen] = useState(false);
  useEffect(() => {
    if (!bookAt) return;
    setInitialLocationId(bookAt.locationId);
    setInitialDate(bookAt.date);
    setNewBookingOpen(true);
    onBookAtHandled?.();
  }, [bookAt, onBookAtHandled]);
  const [viewing, setViewing] = useState<Booking | null>(null);
  const [invite,  setInvite]  = useState<IncomingBookingShare | null>(null);
  const { bookings, loading, refetch } = useUserBookings(userId);
  const { incoming, busy, respond, leave, refresh: refreshShares } = useBookingShares();

  const pendingInvites  = incoming.filter(s => s.status === 'pending');
  // Bookings you accepted an invite to sit in your bookings list, alongside your
  // own — one combined list, ordered by date.
  const acceptedShares  = incoming.filter(s => s.status === 'accepted');
  const yourBookings = useMemo(() => [
    ...bookings.map(b => ({ kind: 'own' as const, date: b.date, booking: b })),
    ...acceptedShares.map(s => ({ kind: 'shared' as const, date: s.date, share: s })),
  ].sort((a, b) => a.date.localeCompare(b.date)), [bookings, acceptedShares]);
  const isEmpty = yourBookings.length === 0 && pendingInvites.length === 0;

  return (
    <>
      <ColumnShell tabLabel="Bookings">
        <ColumnHeader
          icon={<BoxIcon />}
          title="Your Bookings"
          description="Tables you've booked at your favorite local game stores."
        />

        <div className="w-full flex-1 min-h-0 overflow-y-auto">
          <div className="flex flex-col gap-1.5">
            {loading ? (
              <p className="font-body text-sm text-neutral-500 text-center py-4">Loading…</p>
            ) : (
              <>
                {pendingInvites.length > 0 && (
                  <>
                    <HR variant="text" label="Invitations" spacing="none" />
                    {pendingInvites.map(s => (
                      <InvitationCard
                        key={s.shareId}
                        share={s}
                        busy={busy}
                        onAccept={() => respond(s.shareId, true)}
                        onDecline={() => respond(s.shareId, false)}
                        onOpen={() => setInvite(s)}
                      />
                    ))}
                  </>
                )}

                {yourBookings.length > 0 && (
                  <>
                    {pendingInvites.length > 0 && <HR variant="text" label="Your Bookings" spacing="none" />}
                    {yourBookings.map(row => row.kind === 'own' ? (
                      <BookingItem
                        key={row.booking.id}
                        bookingId={row.booking.id}
                        gameIcon={row.booking.game?.slug ? GAME_ICONS[row.booking.game.slug] : undefined}
                        gameName={row.booking.game?.name ?? 'No game'}
                        location={row.booking.location.name}
                        date={bookingDateLabel(row.booking.date)}
                        time={formatBookingTime(row.booking.timeslot)}
                        tableLabel={row.booking.tableLabel}
                        variant="user"
                        onDeleted={refetch}
                        onClick={() => setViewing(row.booking)}
                      />
                    ) : (
                      <AcceptedBookingCard
                        key={row.share.shareId}
                        share={row.share}
                        busy={busy}
                        onOpen={() => setInvite(row.share)}
                        onLeave={async () => { const ok = await leave(row.share.shareId); if (ok) refreshShares(); }}
                      />
                    ))}
                  </>
                )}

                {isEmpty && (
                  <p className="font-body text-sm text-neutral-500 text-center py-4">No upcoming bookings.</p>
                )}
              </>
            )}
          </div>
        </div>

        <Button variant="outline" color="primary" leftIcon={<AddCircleIcon />} className="w-full justify-center shrink-0" onClick={() => setNewBookingOpen(true)}>
          New Booking
        </Button>
      </ColumnShell>

      <NewBookingModal
        open={newBookingOpen}
        onClose={() => { setNewBookingOpen(false); setInitialLocationId(undefined); setInitialDate(undefined); }}
        userId={userId}
        onCreated={refetch}
        initialLocationId={initialLocationId}
        initialDate={initialDate}
      />

      <BookingDetailModal
        open={viewing !== null}
        booking={viewing}
        onClose={() => setViewing(null)}
        onCancelled={refetch}
      />

      <BookingInvitationModal
        open={invite !== null}
        share={invite}
        busy={busy}
        onClose={() => setInvite(null)}
        onRespond={async accept => {
          if (!invite) return;
          const ok = await respond(invite.shareId, accept);
          if (ok) { setInvite(null); refreshShares(); }
        }}
        onLeave={async () => {
          if (!invite) return;
          const ok = await leave(invite.shareId);
          if (ok) { setInvite(null); refreshShares(); }
        }}
      />
    </>
  );
}

/** Sentinel for "a venue that isn't one of ours" in the venue picker. */
const OTHER_VENUE = '__other__';

const RESULT_OPTIONS = [
  { value: '',     label: 'Select a result…' },
  { value: 'won',  label: 'Victory' },
  { value: 'lost', label: 'Defeat'  },
  { value: 'drew', label: 'Draw'    },
];

function NewBattleModal({
  open, onClose, userId, onCreated, initial,
}: {
  open: boolean;
  onClose: () => void;
  userId: string | null;
  onCreated: (logged: LoggedBattle) => void;
  /** Prefill values when opened from a suggestion. */
  initial?: { gameId?: string; venue?: string; date?: string; opponents?: SelectedOpponent[]; result?: BattleResult } | null;
}) {
  const today = new Date().toISOString().slice(0, 10);

  const [gameId,      setGameId]      = useState('');
  const [opponents,   setOpponents]   = useState<SelectedOpponent[]>([]);
  const [date,        setDate]        = useState(today);
  const [result,      setResult]      = useState('');
  const [venue,       setVenue]       = useState('');   // '' | location id | OTHER_VENUE
  const [customVenue, setCustomVenue] = useState('');
  const [notes,       setNotes]       = useState('');
  const [photoFile,   setPhotoFile]   = useState<File | null>(null);
  const [photoPreview,setPhotoPreview]= useState<string | null>(null);
  const [saving,      setSaving]      = useState(false);
  const [error,       setError]       = useState<string | null>(null);

  // Battles can be against any supported game, plus the user's own games.
  const { games,     loading: gamesLoading }     = useAllGames(userId);
  const { locations, loading: locationsLoading } = useLocations();
  const { region }                               = useUserProfile(userId);
  const { opponents: roster, refetch: refetchOpponents } = useOpponents(userId);

  // Same nearby-first treatment as the booking form. A battle is a record of
  // somewhere you already played, so the far-away venue is a real answer here
  // more often than it is when booking — but it stays one click away rather
  // than cluttering the list for everyone.
  const [showAllVenues, setShowAllVenues] = useState(false);
  useEffect(() => { if (open) setShowAllVenues(false); }, [open]);

  const offeredLocations = useMemo(() => {
    if (showAllVenues) return locations;
    const near = inRegionOf(locations, region);
    const chosen = locations.find(l => l.id === venue);
    return chosen && !near.includes(chosen) ? [...near, chosen] : near;
  }, [locations, region, showAllVenues, venue]);

  const hiddenVenueCount = locations.length - offeredLocations.length;

  // When opened from a suggestion, prefill what it knows. Runs when the modal
  // opens so each open reflects the current suggestion (or a blank manual add).
  useEffect(() => {
    if (!open) return;
    setGameId(initial?.gameId ?? '');
    setVenue(initial?.venue ?? '');
    setDate(initial?.date ?? today);
    setOpponents(initial?.opponents ?? []);
    setResult(initial?.result ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const canSubmit = gameId && opponents.length > 0 && date && result && !saving;

  const clearPhoto = () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(null);
    setPhotoPreview(null);
  };

  const handlePhotoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(file ? URL.createObjectURL(file) : null);
  };

  const handleClose = () => {
    if (saving) return;
    setGameId(''); setOpponents([]); setDate(today); setResult('');
    setVenue(''); setCustomVenue(''); setNotes(''); setError(null);
    clearPhoto();
    onClose();
  };

  const handleConfirm = async () => {
    if (!canSubmit || !userId) return;
    setSaving(true);
    setError(null);

    // Known venue -> snapshot its name AND link it. Free text -> name only.
    const known = locations.find(l => l.id === venue);
    const location_id   = known ? known.id : null;
    const location_name = known
      ? known.name
      : (venue === OTHER_VENUE ? (customVenue.trim() || null) : null);

    let logged: LoggedBattle;
    try {
      logged = await logBattle(userId, {
        gameId, opponents, date, result: result as BattleResult,
        locationId: location_id, locationName: location_name, notes: notes.trim() || null,
      });
    } catch (e) { setSaving(false); setError(friendlyError(e, 'Couldn’t save the battle.')); return; }
    refetchOpponents();

    // Attach the photo, if one was chosen. Uploaded to the owner's folder in the
    // battle-images bucket, then linked as the battle's primary photo. A photo
    // failure doesn't undo the saved battle — surface it but keep the battle.
    if (photoFile) {
      const ext  = photoFile.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = `${userId}/${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('battle-images')
        .upload(path, photoFile, { contentType: photoFile.type || undefined, upsert: false });
      if (upErr) {
        setSaving(false);
        setError(`Battle saved, but the photo failed to upload: ${friendlyError(upErr)}`);
        onCreated(logged);
        return;
      }
      await supabase.from('battle_images').insert({
        battle_id:  logged.id,
        user_id:    userId,
        image_path: path,
        is_primary: true,
      });
    }

    setSaving(false);
    onCreated(logged);
    handleClose();
  };

  return (
    <Modal open={open} onClose={handleClose}>
      <div className="flex flex-col gap-4 p-5">

        <div className="flex flex-col gap-1">
          <h2 className="font-heading text-xl text-white">New Battle</h2>
          <p className="font-body text-base text-neutral-300">Record a game you've played.</p>
        </div>

        <SearchSelect
          label="Game"
          placeholder="Choose Game"
          searchPlaceholder="Search games…"
          value={gameId}
          onChange={setGameId}
          disabled={gamesLoading}
          emptyLabel="No games match your search."
          options={games.map(g => {
            const icon = GAME_ICONS[g.slug];
            return {
              value: g.id,
              label: g.name,
              icon: (
                <span className="size-6 rounded overflow-hidden bg-neutral-700 flex items-center justify-center">
                  {icon
                    ? <img src={icon} alt="" className="w-full h-full object-cover" />
                    : <Widget2 className="w-3.5 h-3.5 text-neutral-400" />}
                </span>
              ),
            };
          })}
        />

        <OpponentPicker value={opponents} onChange={setOpponents} options={roster} />

        <DatePickerInput label="Date Played" value={date} onChange={setDate} />

        <Select
          label="Result"
          value={result}
          onChange={e => setResult(e.target.value)}
          options={RESULT_OPTIONS}
        />

        <div className="flex flex-col gap-1.5">
          <Select
            label="Venue (Optional)"
            value={venue}
            onChange={e => setVenue(e.target.value)}
            disabled={locationsLoading}
            options={[
              { value: '', label: 'No venue' },
              ...offeredLocations.map(l => ({ value: l.id, label: l.name })),
              { value: OTHER_VENUE, label: 'Somewhere else…' },
            ]}
          />
          <VenueScopeHint
            region={region}
            hiddenCount={hiddenVenueCount}
            showingAll={showAllVenues}
            onToggle={() => setShowAllVenues(v => !v)}
          />
        </div>

        {venue === OTHER_VENUE && (
          <Input
            label="Venue Name"
            type="text"
            placeholder="e.g. Paris' House"
            helperText="Saved as text — it won't link to one of your venues."
            value={customVenue}
            onChange={e => setCustomVenue(e.target.value)}
          />
        )}

        <div className="flex flex-col gap-2">
          <label className="block text-sm font-medium font-body text-white">Notes (Optional)</label>
          <RichTextEditor value={notes} onChange={setNotes} placeholder="How did it go?" />
        </div>

        <div className="flex flex-col gap-2">
          <label className="block text-sm font-medium font-body text-white">Photo (Optional)</label>
          {photoPreview ? (
            <div className="relative w-full h-32 rounded-lg overflow-hidden border border-neutral-700">
              <img src={photoPreview} alt="" className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={clearPhoto}
                className="absolute top-2 right-2 px-2 py-1 rounded-md bg-neutral-900/80 text-white font-body text-xs hover:bg-neutral-900"
              >
                Remove
              </button>
            </div>
          ) : (
            <label className="flex flex-col items-center justify-center gap-1.5 w-full h-24 rounded-lg border border-dashed border-neutral-600 cursor-pointer text-neutral-400 hover:bg-neutral-800 transition-colors">
              <Gallery className="w-6 h-6" />
              <span className="font-body text-sm">Add a photo of the battle</span>
              <input type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />
            </label>
          )}
        </div>

        {error && <p className="font-body text-sm text-red-400">{error}</p>}

        <div className="flex items-center justify-end gap-3 pt-1">
          <Button variant="ghost" color="danger" size="sm" disabled={saving} onClick={handleClose}>
            Cancel
          </Button>
          <Button
            color="primary"
            size="sm"
            loading={saving}
            disabled={!canSubmit}
            rightIcon={<ArrowRight className="w-4 h-4" />}
            onClick={handleConfirm}
          >
            Save Battle
          </Button>
        </div>

      </div>
    </Modal>
  );
}

function MyBattlesCard({ userId, logged, onLogged }: {
  userId: string | null;
  /** The battle just saved here or in Suggested Battles; confirmed in a dialog. */
  logged: LoggedBattle | null;
  onLogged: (logged: LoggedBattle | null) => void;
}) {
  const navigate = useNavigate();
  const { battles, loading, loadingMore, hasMore, loadMore, refetch } = useBattles(userId);
  const [newBattleOpen, setNewBattleOpen] = useState(false);

  // Refetch when a battle is logged, here or from a Suggested Battle.
  useEffect(() => {
    if (logged) refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logged]);
  // View switch in the header: compact list rows vs. photo-hero gallery cards.
  const [view, setView] = useState<'list' | 'gallery'>('list');
  // Which battle's details modal is open. Derived from the list by id so it
  // stays fresh after edits refetch.
  const [selectedId, setSelectedId] = useState<number | null>(null);

  // My Battles scrolls rather than paginating (unlike the booking/news columns);
  // ScrollColumn's infinite scroll loads a page at a time via loadMore/hasMore.
  const gallery = view === 'gallery';

  return (
    <>
      <ScrollColumn
        icon={<Shield className="w-12 h-12 text-primary-500" />}
        title="Your Battles"
        tabLabel="Battles"
        description="The games you've played, and how they went."
        toggle={{
          value: view,
          onChange: (v) => setView(v as 'list' | 'gallery'),
          options: [
            { id: 'list',    icon: <ListCheck className="w-4 h-4" />, label: 'List view' },
            { id: 'gallery', icon: <Gallery className="w-4 h-4" />,   label: 'Gallery view' },
          ],
        }}
        wide={gallery}
        items={battles}
        loading={loading}
        empty="No battles recorded yet."
        hasMore={hasMore}
        loadingMore={loadingMore}
        onLoadMore={loadMore}
        listClassName={gallery ? 'grid grid-cols-1 lg:grid-cols-2 gap-2.5' : 'flex flex-col gap-1.5'}
        getKey={b => b.id}
        renderItem={b => {
          const cardProps = {
            gameIcon:     b.game?.slug ? GAME_ICONS[b.game.slug] : undefined,
            gameName:     b.game?.name ?? 'No game',
            oppName:      b.opp_name,
            datePlayed:   b.date_played,
            locationName: b.location_name,
            result:       b.result,
            photoUrl:     b.photoUrl,
            onClick:      () => setSelectedId(b.id),
          };
          return gallery ? <BattleGridItem {...cardProps} /> : <BattleItem {...cardProps} />;
        }}
        footer={
          // Add Battle + Stats sit side by side (Figma 1014:22867). Stats is a
          // placeholder — its behaviour is still to be specified (V1.1).
          <div className="flex gap-3 w-full shrink-0">
            <Button variant="outline" color="primary" leftIcon={<AddCircleIcon />} className="flex-1 justify-center" onClick={() => setNewBattleOpen(true)}>
              Add Battle
            </Button>
            <Button variant="outline" color="primary" leftIcon={<ChartIcon />} className="flex-1 justify-center" onClick={() => navigate('/app/stats')}>
              Stats
            </Button>
          </div>
        }
      />

      <NewBattleModal
        open={newBattleOpen}
        onClose={() => setNewBattleOpen(false)}
        userId={userId}
        onCreated={onLogged}
      />

      <Modal open={logged !== null} onClose={() => onLogged(null)} className="max-w-sm">
        <div className="flex flex-col gap-3 p-5">
          <Shield className="w-8 h-8 text-primary-500" />
          <h2 className="font-heading text-xl text-white">Battle logged</h2>
          <p className="font-body text-base text-neutral-300">{logged?.record ?? 'It’s in Your Battles.'}</p>
          <div className="flex items-center justify-end gap-3 pt-1">
            {/* Only when it's in the loaded list: an old date can land further down. */}
            {battles.some(b => b.id === logged?.id) && (
              <Button variant="ghost" size="sm" onClick={() => { setSelectedId(logged!.id); onLogged(null); }}>View or edit</Button>
            )}
            <Button color="primary" size="sm" onClick={() => onLogged(null)}>Done</Button>
          </div>
        </div>
      </Modal>

      <BattleDetailsModal
        battle={battles.find(b => b.id === selectedId) ?? null}
        open={selectedId !== null}
        onClose={() => setSelectedId(null)}
        onChanged={refetch}
        userId={userId}
      />
    </>
  );
}

// ── Suggested Battles ─────────────────────────────────────────────────────────

const LightbulbIcon = () => (
  <svg className="w-12 h-12 text-primary-500" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M24 6a14 14 0 0 0-9 24.7c1.6 1.3 2.5 3.2 2.5 5.3H30.5c0-2.1.9-4 2.5-5.3A14 14 0 0 0 24 6Z" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round"/>
    <path d="M19 40h10M21 44h6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
  </svg>
);

const SUGGESTION_RESULTS: { result: BattleResult; label: string }[] = [
  { result: 'won',  label: 'Won' },
  { result: 'lost', label: 'Lost' },
  { result: 'drew', label: 'Drew' },
];

function SuggestionItem({ suggestion, busy, onResult, onDismiss }: {
  suggestion: BattleSuggestion;
  busy:       boolean;
  onResult:   (result: BattleResult) => void;
  onDismiss:  () => void;
}) {
  const against = opponentNames(suggestion.opponents);
  const icon = suggestion.game?.slug ? GAME_ICONS[suggestion.game.slug] : undefined;
  return (
    <div className="bg-neutral-800 border border-neutral-700 rounded-lg p-[13px] flex flex-col gap-2 shadow-md w-full">
      <div className="flex items-start gap-2.5">
        <div className="w-10 h-10 shrink-0 rounded-md bg-neutral-700 flex items-center justify-center overflow-hidden">
          {icon
            ? <img src={icon} alt="" className="w-full h-full object-cover" />
            : <Shield className="w-5 h-5 text-neutral-400" />}
        </div>
        <div className="flex flex-col min-w-0 flex-1">
          <span className="font-heading text-white leading-5 truncate">{suggestion.game?.name ?? 'A game'}</span>
          {/* Name first: a narrow card cuts the end off. */}
          <span className="text-sm text-neutral-300 truncate">{against ? `Against ${against}. How did it go?` : 'How did it go?'}</span>
          <span className="text-xs text-neutral-400 truncate">{formatBookingDate(suggestion.date)} · {suggestion.location.name || 'Unknown venue'}</span>
        </div>
        <button
          type="button"
          aria-label="Dismiss suggestion"
          onClick={onDismiss}
          className="text-neutral-500 hover:text-white shrink-0"
        >
          <CloseCircle className="w-5 h-5" />
        </button>
      </div>
      <div className="flex gap-2">
        {SUGGESTION_RESULTS.map(r => (
          <Button key={r.result} variant="outline" color="primary" size="sm" className="flex-1 justify-center" disabled={busy} onClick={() => onResult(r.result)}>
            {r.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

function SuggestedBattlesCard({ userId, onLogged }: { userId: string | null; onLogged: (logged: LoggedBattle) => void }) {
  const { suggestions, refetch, dismiss } = useSuggestedBattles(userId);
  const { opponents: roster } = useOpponents(userId);
  const [logging, setLogging] = useState<{ suggestion: BattleSuggestion; result: BattleResult } | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Someone known only by @username goes by the name you already use for them.
  const named = (s: BattleSuggestion): BattleSuggestion => ({
    ...s,
    opponents: s.opponents.map(o => {
      const known = !o.id && o.linkedUserId ? roster.find(r => r.linkedUserId === o.linkedUserId) : undefined;
      return known ? { id: known.id, name: known.name, linkedUserId: known.linkedUserId, handle: known.handle } : o;
    }),
  });

  // One known opponent and a game is a whole battle, so a tap saves it.
  // Anything less opens the form with the answer filled in.
  const answer = async (s: BattleSuggestion, result: BattleResult) => {
    setError(null);
    if (!userId || !s.game || s.opponents.length !== 1) { setLogging({ suggestion: s, result }); return; }
    setSavingId(s.bookingId);
    try {
      const logged = await logBattle(userId, {
        gameId: s.game.id, opponents: s.opponents, date: s.date, result,
        locationId: s.location.id || null, locationName: s.location.name || null, notes: null,
      });
      refetch();
      onLogged(logged);
    } catch (e) {
      setError(friendlyError(e, 'Couldn’t save the battle.'));
    }
    setSavingId(null);
  };

  // The column only exists when there's something to suggest.
  // Not hidden while it reloads, or the form would close under the person.
  if (suggestions.length === 0) return null;

  return (
    <>
      <PaginatedColumn
        icon={<LightbulbIcon />}
        title="Suggested Battles"
        tabLabel="Suggested"
        description={error ? <span className="text-red-400">{error}</span> : 'Games we think you played, from your bookings. Log them in a tap.'}
        items={suggestions.map(named)}
        itemHeight={SUGGESTION_ITEM_H}
        loading={false}
        empty=""
        getKey={s => s.bookingId}
        renderItem={s => (
          <SuggestionItem
            suggestion={s}
            busy={savingId !== null}
            onResult={r => answer(s, r)}
            onDismiss={() => dismiss(s.bookingId)}
          />
        )}
      />

      <NewBattleModal
        open={logging !== null}
        onClose={() => setLogging(null)}
        userId={userId}
        initial={logging ? {
          gameId: logging.suggestion.game?.id, venue: logging.suggestion.location.id || undefined, date: logging.suggestion.date,
          opponents: logging.suggestion.opponents, result: logging.result,
        } : null}
        onCreated={logged => { refetch(); onLogged(logged); }}
      />
    </>
  );
}

// ── Today's Bookings ──────────────────────────────────────────────────────────

const CalendarIcon = () => (
  <svg className="w-12 h-12 text-primary-500" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="6" y="10" width="36" height="32" rx="3" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M6 20h36" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
    <path d="M16 6v8M32 6v8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
    <circle cx="16" cy="30" r="2" fill="currentColor"/>
    <circle cx="24" cy="30" r="2" fill="currentColor"/>
    <circle cx="32" cy="30" r="2" fill="currentColor"/>
  </svg>
);



function formatBookingDate(iso: string): string {
  const DAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${DAY_NAMES[dt.getDay()]} ${String(d).padStart(2,'0')}/${String(m).padStart(2,'0')}/${String(y).slice(2)}`;
}

const TodayIcon = () => (
  <svg className="w-12 h-12 text-primary-500" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="6" y="10" width="36" height="32" rx="3" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round"/>
    <path d="M6 20h36" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
    <path d="M16 6v8M32 6v8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
    <circle cx="24" cy="31" r="5" fill="currentColor"/>
  </svg>
);

/** 'Monday, 20/07' — the label above a day's bookings. */
function formatDayDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  return `${DAYS[dt.getDay()]}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}

/**
 * A booking list flattened into rows, with a divider wherever the group changes.
 *
 * These lists scroll rather than paginate: a page size derived from one fixed
 * row height can't account for dividers, and a date's bookings splitting across
 * a page boundary would defeat the grouping anyway.
 */
type BookingRow =
  | { kind: 'divider'; key: string; label: string }
  | { kind: 'booking'; key: string; booking: UpcomingBooking };

/** Assumes `bookings` is already ordered so grouped rows sit together. */
function groupRows(bookings: UpcomingBooking[], labelOf: (b: UpcomingBooking) => string): BookingRow[] {
  const rows: BookingRow[] = [];
  let current: string | null = null;
  for (const b of bookings) {
    const label = labelOf(b);
    if (label !== current) {
      rows.push({ kind: 'divider', key: `divider:${label}`, label });
      current = label;
    }
    rows.push({ kind: 'booking', key: b.id, booking: b });
  }
  return rows;
}

function BookingDivider({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 pt-1.5 first:pt-0">
      <span className="shrink-0 font-body text-xs uppercase tracking-wider text-neutral-500">{label}</span>
      <span className="flex-1 border-t border-neutral-700" />
    </div>
  );
}

/** Shared row renderer for both store booking columns. */
function renderBookingRow(row: BookingRow, onDeleted: () => void, onOpen: (b: UpcomingBooking) => void) {
  if (row.kind === 'divider') return <BookingDivider label={row.label} />;
  const b = row.booking;
  return (
    <BookingItem
      bookingId={b.id}
      gameIcon={b.game?.slug ? GAME_ICONS[b.game.slug] : undefined}
      gameName={b.game?.name ?? 'No game'}
      location={b.location.name}
      date={formatBookingDate(b.date)}
      time={formatBookingTime(b.timeslot)}
      customerName={b.user_name ?? undefined}
      tableLabel={b.tableLabel}
      variant="store"
      onDeleted={onDeleted}
      onClick={() => onOpen(b)}
    />
  );
}

interface StoreColumnProps {
  bookings: UpcomingBooking[];
  loading:  boolean;
  refetch:  () => void;
  /** Today, as YYYY-MM-DD. Passed in so both columns split on the same day. */
  todayIso: string;
  /** Opens the booking modal for a tapped booking. */
  onOpen:   (b: UpcomingBooking) => void;
}

function TodaysBookingsCard({ bookings, loading, refetch, todayIso, onOpen, onTakeBooking }: StoreColumnProps & {
  /** Opens the booking modal for this venue. Absent when no single venue is selected. */
  onTakeBooking?: () => void;
}) {
  // Grouped by timeslot, earliest first — the order a venue works through a day.
  const rows = useMemo(() => {
    const mine = bookings
      .filter(b => b.date === todayIso)
      .sort((a, b) => (a.timeslot.start_time ?? '').localeCompare(b.timeslot.start_time ?? ''));
    return groupRows(mine, b => `${b.timeslot.name} · ${formatBookingTime(b.timeslot)}`);
  }, [bookings, todayIso]);

  return (
    <ScrollColumn
      icon={<TodayIcon />}
      title="Today's Bookings"
      tabLabel="Today"
      description={formatDayDate(todayIso)}
      items={rows}
      loading={loading}
      empty="No bookings today."
      getKey={r => r.key}
      renderItem={r => renderBookingRow(r, refetch, onOpen)}
      footer={onTakeBooking ? (
        <Button
          variant="outline"
          color="primary"
          leftIcon={<AddCircleIcon />}
          className="w-full justify-center shrink-0"
          onClick={onTakeBooking}
        >
          New Booking
        </Button>
      ) : undefined}
    />
  );
}

function UpcomingBookingsCard({ bookings, loading, refetch, todayIso, onOpen, isVenueAdmin, kind }: StoreColumnProps & {
  /**
   * Both footer actions are an owner's tools — venue settings and venue
   * analytics. Staff get the bookings themselves and no footer at all.
   */
  isVenueAdmin: boolean;
  /** Words the Manage button for a club rather than a shop. */
  kind?: LocationKind;
}) {
  const navigate = useNavigate();

  // Today's bookings live in their own column, so this starts from tomorrow.
  //
  // The hook orders by timeslot_id, which isn't chronological — harmless as a
  // flat list, but under a date heading an evening slot above an afternoon one
  // reads as a bug. Sort by date then start time so each day runs in order.
  const rows = useMemo(() => {
    const ordered = bookings
      .filter(b => b.date > todayIso)
      .sort((a, b) =>
        a.date.localeCompare(b.date) ||
        (a.timeslot.start_time ?? '').localeCompare(b.timeslot.start_time ?? ''));
    return groupRows(ordered, b => formatDayDate(b.date));
  }, [bookings, todayIso]);

  return (
    <ScrollColumn
      icon={<CalendarIcon />}
      title="Upcoming Bookings"
      tabLabel="Upcoming"
      description="Table bookings from tomorrow onwards."
      items={rows}
      loading={loading}
      empty="No upcoming bookings."
      getKey={r => r.key}
      renderItem={r => renderBookingRow(r, refetch, onOpen)}
      footer={isVenueAdmin ? (
        <div className="flex gap-3 w-full shrink-0">
          <Button variant="outline" color="primary" className="flex-1 justify-center" onClick={() => navigate('/app/manage-store')}>
            Manage {orgNounTitle(kind)}
          </Button>
          <Button variant="outline" color="primary" leftIcon={<ChartIcon />} className="flex-1 justify-center" onClick={() => navigate('/app/store-stats')}>
            Stats
          </Button>
        </div>
      ) : undefined}
    />
  );
}

// ── Upcoming Events ───────────────────────────────────────────────────────────
//
// The BattlePack half of the store view: the events running at this venue.
//
// Read-only, and only for venue people. A venue's staff cannot edit a pack —
// they work the counter on the day it fills the shop, and this is how they find
// out it is coming. Customers see nothing here.

/** 'Saturday 22/08/26', or 'Sat 22/08 – Sun 23/08' when it runs over days. */
function formatEventDates(starts: string | null, ends: string | null): string {
  if (!starts) return 'Date not set';
  if (!ends || ends === starts) return formatBookingDate(starts);
  const short = (iso: string) => {
    const [, m, d] = iso.split('-');
    return `${d}/${m}`;
  };
  return `${formatBookingDate(starts)} – ${short(ends)}`;
}

/**
 * What the event takes out of the venue, in the words a counter needs.
 *
 * "No tables held" is said out loud rather than left blank. An event at the
 * shop that has NOT closed any tables is the case where someone can still walk
 * in and book into the middle of it, and silence would read as "not checked".
 */
function formatEventHold(hold: VenueEvent['hold']): string {
  if (!hold) return 'No tables held';
  if (hold.scope === 'all') return 'All tables held';
  if (hold.tableNames.length === 0) return 'Tables held';
  return `${hold.tableNames.join(', ')} held`;
}

function EventItem({ event, venueName, onOpen, menu }: {
  event: VenueEvent;
  /** Opens the event's page (or its preview) in a modal. */
  onOpen?: () => void;
  /** The kebab, when there is anything in it. */
  menu?: ReactNode;
  /**
   * Where it runs. Passed only by the organiser's own column, which spans
   * venues; the venue's column omits it because everything in it is already
   * at the venue you are looking at — except an event it is running somewhere
   * else, which carries its own `heldAt` and says so beside the game.
   */
  venueName?: string | null;
}) {
  const icon = event.game?.slug ? GAME_ICONS[event.game.slug] : undefined;
  const isDraft = event.status !== 'published';
  // The event's own banner only — not the game's art — like a battle's photo.
  const banner = event.banner_path
    ? supabase.storage.from('pack-banners').getPublicUrl(event.banner_path).data.publicUrl
    : null;

  return (
    <div
      className={`relative bg-neutral-800 border border-neutral-700 rounded-lg p-[13px] flex gap-1.5 items-center shadow-md overflow-hidden${onOpen ? ' cursor-pointer hover:border-neutral-600 transition-colors' : ''}`}
      onClick={onOpen}
      role={onOpen ? 'button' : undefined}
      tabIndex={onOpen ? 0 : undefined}
      onKeyDown={onOpen ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } } : undefined}
    >

      {/* The event's banner, faded into the card colour so the text stays
          readable — the same treatment as a battle's photo (BattleItem). */}
      {banner && (
        <div className="absolute inset-[-1px] pointer-events-none" aria-hidden="true">
          <img src={banner} alt="" className="absolute inset-0 w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-r from-neutral-800/85 to-neutral-800 to-[74.519%]" />
          <div className="absolute inset-0 shadow-[inset_0px_0px_12px_6px_#1f2937]" />
        </div>
      )}

      {/* Same thumbnail as a booking row — the two columns sit side by side. */}
      <div className="relative w-16 h-16 rounded-sm overflow-hidden shrink-0 bg-neutral-700 flex items-center justify-center self-center">
        {icon
          ? <img src={icon} alt={event.game?.name ?? ''} className="w-full h-full object-cover" />
          : <Trophy className="w-7 h-7 text-neutral-500" />
        }
      </div>

      <div className="relative flex flex-col flex-1 min-w-0 justify-center">
        <span className="font-heading text-lg text-white leading-6 line-clamp-2">{event.name}</span>
        <span className="font-body text-sm font-bold text-neutral-300 leading-5 opacity-50 truncate">
          {event.heldAt
            // 'Other' is the catch-all for a game that isn't listed: say nothing.
            ? [event.game?.slug === 'other' ? null : event.game?.name, `at ${event.heldAt}`].filter(Boolean).join(' · ')
            : venueName ?? event.game?.name ?? 'No game'}
        </span>
        <span className="font-body text-sm text-neutral-50 leading-5 truncate">
          {formatEventDates(event.starts_on, event.ends_on)}
        </span>
        {/* The tables an event takes are its venue's. Held elsewhere, there
            is nothing of this location's to report. */}
        {!event.heldAt && (
          <span className="font-body text-sm text-neutral-50 leading-5 truncate">
            {formatEventHold(event.hold)}
          </span>
        )}
      </div>

      {/* Only drafts are marked. A published event is the normal case and needs
          no label; a draft is the one a staff member should not act on yet. */}
      {isDraft && (
        <div className="relative self-start shrink-0">
          <Badge variant="outline" color="gray">Draft</Badge>
        </div>
      )}

      {/* Stops the click here so choosing from the menu doesn't also open the event. */}
      {menu && <div className="relative self-start shrink-0" onClick={e => e.stopPropagation()}>{menu}</div>}

    </div>
  );
}

/** The kebab on an event row. Only rendered for someone who may edit it. */
function EventMenu({ event, onEdit }: { event: VenueEvent; onEdit: () => void }) {
  return (
    <Dropdown
      align="right"
      trigger={
        <button type="button" aria-label={`Options for ${event.name}`} className="p-1 opacity-50 hover:opacity-100 transition-opacity shrink-0">
          <MenuDots className="w-4 h-4 text-white" />
        </button>
      }
    >
      <DropdownItem icon={<Pen2 className="w-4 h-4" />} onClick={onEdit}>Edit Event</DropdownItem>
    </Dropdown>
  );
}

/**
 * What both event columns share: the event that's open, and the way into the
 * editor. Edit goes through openInApp, which carries the session across on the
 * web and swaps the mounted app inside HQ.
 */
function useEventActions() {
  const navigate = useNavigate();
  const battlepack = useBattlePackApp();
  const [viewing, setViewing] = useState<VenueEvent | null>(null);

  const edit = (e: { id: string }) => { if (battlepack) void openInApp(battlepack, navigate, `/app/${e.id}/edit`); };

  const renderItem = (e: VenueEvent, venueName?: string | null) => (
    <EventItem
      event={e}
      venueName={venueName}
      onOpen={() => setViewing(e)}
      menu={e.canEdit && battlepack ? <EventMenu event={e} onEdit={() => edit(e)} /> : undefined}
    />
  );

  const modal = (
    <EventPreviewModal event={viewing} onClose={() => setViewing(null)} onEdit={battlepack ? edit : undefined} />
  );

  return { battlepack, navigate, renderItem, modal };
}

/**
 * The events this person is running, wherever they run them.
 *
 * A personal column, so it sits with My Bookings and My Battles rather than in
 * the store view — an organiser is not attached to one venue the way staff are.
 * Shown to anyone nominated as an organiser anywhere, even before they have
 * written a single pack: an empty column that explains itself is how somebody
 * just nominated finds out the feature is theirs.
 *
 * Scoped by OWNER, not by venue. The venue's column answers "what is coming to
 * my room"; this answers "what am I running", which is why every row names its
 * venue and the venue's column does not.
 */
function MyEventsCard({ userId }: { userId: string | null }) {
  const isOrganiser = useIsOrganiser(userId);
  // Don't go looking until we know they are one.
  const { events, loading } = useMyEvents(isOrganiser ? userId : null);
  const { renderItem, modal } = useEventActions();

  if (!isOrganiser) return null;

  return (
    <>
    <ScrollColumn
      icon={<Trophy className="w-12 h-12 text-primary-500" />}
      title="Your Events"
      tabLabel="Events"
      description="BattlePacks you're running."
      items={events}
      loading={loading}
      empty="Nothing yet. Events you create in BattlePack show up here."
      getKey={e => e.id}
      renderItem={e => renderItem(e, e.venueName)}
    />
    {modal}
    </>
  );
}

/**
 * Shown only at venues BattlePack has been switched on for.
 *
 * The same `location_apps` row decides this and whether the venue's admins get
 * BattlePack in their switcher, so the two can't disagree — a shop never ends up
 * with the column but no app, or the app but no column.
 *
 * The column stays even with nothing in it. A venue that has just been given
 * BattlePack has no events yet by definition, and an empty column that explains
 * itself is how they find out the feature is theirs.
 */
function UpcomingEventsCard({ locationId, userId, kind }: { locationId: string; userId: string | null; kind?: LocationKind }) {
  const enabled = useLocationHasApp(locationId, 'battlepack');
  // Don't go looking for a venue's events until we know it is meant to have any.
  const { events, loading } = useVenueEvents(enabled ? [locationId] : [], userId);
  const { battlepack, navigate, renderItem, modal } = useEventActions();
  const canCreate = useCanCreatePacks();

  // null while the answer is still unknown, so a venue that does have the app
  // doesn't watch its column appear a moment after everything else.
  if (!enabled) return null;

  // Straight into BattlePack's creator with this venue already chosen. Offered
  // to anyone who may create events; whether they may put one HERE is
  // the creator's question, and it only lists places they may.
  const newEvent = () => {
    if (battlepack) void openInApp(battlepack, navigate, `/app?new=1&location=${encodeURIComponent(locationId)}`);
  };

  return (
    <>
    <ScrollColumn
      icon={<Trophy className="w-12 h-12 text-primary-500" />}
      title="Upcoming Events"
      tabLabel="Events"
      description={kind === 'club' ? 'BattlePacks your club is running.' : `BattlePacks running at your ${orgNoun(kind)}.`}
      items={events}
      loading={loading}
      empty="Nothing booked in yet. Events you publish in BattlePack show up here."
      getKey={e => e.id}
      renderItem={e => renderItem(e)}
      footer={battlepack && canCreate ? (
        <Button
          variant="outline"
          color="primary"
          leftIcon={<AddCircleIcon />}
          className="w-full justify-center shrink-0"
          onClick={newEvent}
        >
          New Event
        </Button>
      ) : undefined}
    />
    {modal}
    </>
  );
}

/**
 * The store view's two booking columns. One fetch feeds both, so they can't
 * disagree and a change refreshes them together.
 */
function StoreBookingColumns({ locations, selectedId, isVenueAdmin, userId, kind }: {
  locations: Location[];
  selectedId: string;
  isVenueAdmin: boolean;
  userId: string | null;
  kind?: LocationKind;
}) {
  // selectedId is chosen from the navbar venue picker; '' = all of this user's
  // venues, otherwise a single venue.
  const activeLocationIds = selectedId ? [selectedId] : locations.map(l => l.id);
  const { bookings, loading, refetch } = useUpcomingBookings(activeLocationIds);
  const [viewing, setViewing] = useState<UpcomingBooking | null>(null);
  const [takingBooking, setTakingBooking] = useState(false);

  // One definition of "today" for both columns, so a booking can never fall
  // into both (or neither) if the day ticks over between two renders.
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const shared = { bookings, loading, refetch, todayIso, onOpen: setViewing };

  // Taking a booking needs one venue in mind. With "all venues" selected there
  // is nothing to pre-fill, so the action waits until a venue is chosen.
  const canTakeBooking = !!selectedId;

  return (
    <>
      <TodaysBookingsCard
        {...shared}
        onTakeBooking={canTakeBooking ? () => setTakingBooking(true) : undefined}
      />
      <UpcomingBookingsCard {...shared} isVenueAdmin={isVenueAdmin} kind={kind} />

      {/* Store mode: Details + cancel, no Invite Friends — this booking is a
          customer's, not the admin's to share. */}
      <BookingDetailModal
        open={viewing !== null}
        booking={viewing}
        mode="store"
        customerName={viewing?.user_name ?? undefined}
        onClose={() => setViewing(null)}
        onCancelled={() => { refetch(); setViewing(null); }}
      />

      {/* The counter workflow: same modal, venue already decided. */}
      <NewBookingModal
        open={takingBooking}
        onClose={() => setTakingBooking(false)}
        userId={userId}
        lockedLocationId={selectedId}
        onCreated={refetch}
      />
    </>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function HomePage() {
  const [userId, setUserId] = useState<string | null>(null);
  // The battle just logged, from either column. My Battles refetches to show it
  // and confirms it.
  const [loggedBattle, setLoggedBattle] = useState<LoggedBattle | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUserId(session?.user?.id ?? null);
    });
  }, []);

  // Venues this user is attached to — as an admin, or as staff who work there.
  const { locations: venueLocations, roles: venueRoles, refetch: refetchVenues } = useManagedLocations(userId);
  const hasVenue = venueLocations.length > 0;

  // What the navbar picker is pointed at. '' = "Your Profile" (the personal
  // view); anything else is one of the venues this user is attached to.
  // Shared with Manage Store and Store Stats, so a choice here survives the
  // trip. null means nothing has ever been chosen; '' means Your Profile,
  // which is a choice worth keeping.
  const [storedVenueId, selectVenue] = useSelectedVenue();
  const selectedVenueId = storedVenueId ?? '';

  // Store admins open on their first venue rather than their profile — but only
  // when they have never chosen. This runs once, when the venues first arrive;
  // a ref rather than a `selectedVenueId` check, so that later choosing "Your
  // Profile" (which sets '') isn't immediately undone by this effect.
  const venueDefaulted = useRef(false);
  useEffect(() => {
    if (venueDefaulted.current || venueLocations.length === 0) return;
    venueDefaulted.current = true;
    // A stored choice wins, including "Your Profile". Only a venue that no
    // longer exists — or a first-ever visit — falls through to the default.
    if (storedVenueId !== null && (storedVenueId === '' || venueLocations.some(l => l.id === storedVenueId))) return;
    selectVenue(venueLocations[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venueLocations]);

  // /app?book=<location id> — "Book a table" on a venue's profile page. That
  // is a personal booking, so a venue person is switched to Your Profile first;
  // otherwise the store view would replace the column that opens New Booking.
  // Held here rather than in BookingCard because BookingCard can mount and
  // unmount while the venue list loads. The parameter is dropped once used so a
  // refresh or the back button doesn't open it again.
  const [searchParams, setSearchParams] = useSearchParams();
  const [bookAt, setBookAt] = useState<BookAt | null>(null);
  useEffect(() => {
    const id = searchParams.get('book');
    if (!id) return;
    // &date= comes from an Opening Hours row; anything malformed is ignored.
    const date = searchParams.get('date');
    setBookAt({ locationId: id, date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined });
    selectVenue('');
    setSearchParams(p => { p.delete('book'); p.delete('date'); return p; }, { replace: true });
  }, [searchParams, setSearchParams, selectVenue]);
  const clearBookAt = useCallback(() => setBookAt(null), []);

  // Venue people can switch between their personal view and a single venue.
  // Everyone else only ever has the personal view.
  const viewingStore = hasVenue && selectedVenueId !== '';

  // Manage Store and Stats are both owner's tools. With a venue selected that's
  // simply its role; with "all venues" selected, offer them if they own any.
  const isVenueAdmin = selectedVenueId
    ? venueRoles[selectedVenueId] === 'admin'
    : venueLocations.some(l => venueRoles[l.id] === 'admin');

  // A club and a shop get the same screens; only the standalone words differ.
  const selectedVenue = viewingStore ? venueLocations.find(l => l.id === selectedVenueId) : undefined;
  const selectedKind = selectedVenue?.kind;

  return (
    <ProfileModalProvider resolveGameIcon={slug => GAME_ICONS[slug]}>
    <div className="h-dvh overflow-hidden flex flex-col bg-neutral-950">

      <AppNavbar
        fixed={false}
        logo={<BattlePlanLogo />}
        venue={selectedVenue ? { ...selectedVenue, slug: selectedVenue.slug ?? null, icon: selectedVenue.icon || null, role: venueRoles[selectedVenue.id] } : null}
        onVenueSaved={refetchVenues}
      >
        {/* Shown to everyone attached to a venue, even single-venue ones,
            because the picker is also how they get back to their personal view. */}
        {hasVenue && (
          <StoreSelector
            locations={venueLocations}
            selectedId={selectedVenueId}
            onSelect={selectVenue}
            emptyOption
            emptyLabel="Your Profile"
            headerLabel="Viewing"
          />
        )}
      </AppNavbar>

      {/* Their own year, or the venue's while one they administer is selected. */}
      {!viewingStore && <WrappedCard userId={userId} place="home" />}
      {selectedVenue && venueRoles[selectedVenue.id] === 'admin' && <WrappedCard userId={userId} store={selectedVenue} place="home" />}

      <main className="flex flex-1 min-h-0 items-stretch pt-3 md:pt-9 w-full">
        <div className={`${COLUMN_ROW} py-2 lg:py-0`}>
          {viewingStore ? (
            <>
              <StoreBookingColumns locations={venueLocations} selectedId={selectedVenueId} isVenueAdmin={isVenueAdmin} userId={userId} kind={selectedKind} />
              {/* Staff as well as admins — see useVenueEvents. Renders nothing
                  unless this venue has BattlePack switched on. `viewingStore`
                  guarantees a single venue is selected. */}
              <UpcomingEventsCard locationId={selectedVenueId} userId={userId} kind={selectedKind} />
            </>
          ) : (
            <>
              <BookingCard userId={userId} bookAt={bookAt} onBookAtHandled={clearBookAt} />
              {/* Renders nothing unless this person has been nominated as an
                  organiser somewhere. */}
              <MyEventsCard userId={userId} />
              <SuggestedBattlesCard userId={userId} onLogged={setLoggedBattle} />
              <MyBattlesCard userId={userId} logged={loggedBattle} onLogged={setLoggedBattle} />
              {/* Personal, so it belongs with the other personal columns — a
                  store admin sees it under "Your Profile", not while they have
                  a venue selected. */}
              <FriendsColumn resolveGameIcon={slug => GAME_ICONS[slug]} />
            </>
          )}
          <NewsColumn app="battleplan" appName="BattlePlan" />
        </div>
      </main>

      <AppFooter className="shrink-0" appName="BattlePlan" version={__APP_VERSION__} buildDate={__APP_BUILD_DATE__} />
      <ColumnTabBar />

    </div>
    </ProfileModalProvider>
  );
}
