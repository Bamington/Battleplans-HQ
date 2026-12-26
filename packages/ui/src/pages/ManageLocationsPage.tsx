/**
 * ManageLocationsPage.tsx — every store, club and space, for platform admins.
 *
 * Shared, like Manage Users: a location belongs to the platform, not to the app
 * you happen to be in. Mounted everywhere by adminRoutes.
 *
 * ALLOW STRIPE PAYMENTS is read and written apart from the rest of the row, so
 * that a database without the payments migration still has a working page and
 * simply no switch. Once that is in production the two can be one.
 */

import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { friendlyError } from '../lib/errors';
import { normaliseHandle, validateHandle } from '../lib/handles';
import { COUNTRIES, normalisePostcode, regionFor, regionLabel, validatePostcode } from '../lib/regions';
import AltArrowLeft from '../icons/AltArrowLeft';
import Home from '../icons/Home';
import Letter from '../icons/Letter';
import MenuDots from '../icons/MenuDots';
import Pen2 from '../icons/Pen2';
import TrashBinMinimalistic from '../icons/TrashBinMinimalistic';
import UploadMinimalistic from '../icons/UploadMinimalistic';
import UsersGroupRounded from '../icons/UsersGroupRounded';
import Badge from '../components/Badge';
import Button from '../components/Button';
import Checkbox from '../components/Checkbox';
import Dropdown, { DropdownDivider, DropdownItem } from '../components/Dropdown';
import Input from '../components/Input';
import Modal from '../components/Modal';
import Navbar from '../components/Navbar';
import type { Breadcrumb } from '../components/Navbar';
import SearchSelect from '../components/SearchSelect';
import Select from '../components/Select';

/** 'venue' is a shop, 'club' a group of people, 'space' a borrowed room. */
type LocationKind = 'venue' | 'club' | 'space';

type LocationRow = {
  id: string;
  name: string;
  /** Its profile page's @name (/@slug), shared with user handles. Null for a
   *  space. A new venue or club is given one from its name by the database. */
  slug: string | null;
  /** Null for a club — see locations_address_required_unless_club. */
  address: string | null;
  /**
   * ISO 3166-1 alpha-2, and the postcode beside it. Together they decide who
   * gets offered this venue — see packages/ui/src/lib/regions.ts. A venue
   * missing either is offered to EVERYONE, which is why the form requires them
   * wherever it requires an address.
   */
  country: string | null;
  postcode: string | null;
  icon: string | null;
  store_email: string | null;
  admins: string[] | null;
  kind: LocationKind;
  owner_location_id: string | null;
  /** For a club, the space it meets at — its address. */
  meets_at_id: string | null;
  /** Hidden from the public. See the read policies in 20260811030000. */
  is_test: boolean;
};

const KIND_OPTIONS = [
  { value: 'venue', label: 'Venue — a shop, listed publicly' },
  { value: 'club',  label: 'Club — a group of people, no address' },
  { value: 'space', label: 'Space — a borrowed room, never public' },
];

/** A club has no address of its own; everything else must have one. */
function needsAddress(kind: LocationKind): boolean {
  return kind !== 'club';
}

/** Shape returned by the admin_list_users RPC. */
type UserRow = {
  id:    string;
  email: string;
};

/**
 * An app a venue can be given.
 *
 * Only apps granted to the `store_admin` pseudo-role appear — those are the
 * ones where a `location_apps` row actually does something. Offering a switch
 * for BattlePlan or BattleCards would be a control that changes nothing.
 */
type StoreApp = {
  slug: string;
  name: string;
};

type LocationFormState = {
  name: string;
  address: string;    // required unless this is a club
  country: string;    // required wherever an address is
  postcode: string;   // required wherever an address is
  icon: string;       // URL or empty string
  store_email: string;
  admins: string[];   // user ids
  apps: string[];     // app slugs switched on for this venue
  kind: LocationKind;
  /** Required for a space, meaningless otherwise. */
  owner_location_id: string;
  /** For a club only. '' = none chosen. */
  meets_at_id: string;
  is_test: boolean;
  /** May charge for entry to its events. See payments_enabled. */
  payments: boolean;
};

const EMPTY_FORM: LocationFormState = {
  name: '', address: '', country: 'AU', postcode: '', icon: '', store_email: '',
  admins: [], apps: [], kind: 'venue', owner_location_id: '', meets_at_id: '',
  is_test: false, payments: false,
};

export interface ManageLocationsPageProps {
  logo?: React.ReactNode;
  /** Breadcrumb trail. Defaults to Home / Admin Tools / Manage Locations. */
  breadcrumbs?: Breadcrumb[];
}

const DEFAULT_CRUMBS: Breadcrumb[] = [
  { label: 'Home', href: '/app' },
  { label: 'Admin Tools', href: '/app/admin' },
  { label: 'Manage Locations' },
];

// ── Icon upload widget ──────────────────────────────────────────────────────

interface IconUploadProps {
  name: string;
  value: string;
  onChange: (url: string) => void;
  disabled?: boolean;
}

function IconUpload({ name, value, onChange, disabled }: IconUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const isUrl = value.startsWith('http');
  const preview = isUrl ? value : null;
  const initial = name?.[0]?.toUpperCase() ?? '?';

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError(null);

    const ext = file.name.split('.').pop() ?? 'jpg';
    const path = `${crypto.randomUUID()}.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from('location-icons')
      .upload(path, file, { upsert: true });

    if (uploadErr) {
      setUploadError(friendlyError(uploadErr));
      setUploading(false);
      return;
    }

    const { data } = supabase.storage.from('location-icons').getPublicUrl(path);
    onChange(data.publicUrl);
    setUploading(false);
    // Reset so the same file can be re-selected if needed
    e.target.value = '';
  }

  return (
    <div className="flex flex-col gap-1">
      <p className="font-body text-xs text-neutral-500 uppercase tracking-wider">Icon</p>
      <div className="flex items-center gap-4 mt-1">
        {/* Preview */}
        <div className="shrink-0 size-16 rounded-xl overflow-hidden bg-neutral-800 flex items-center justify-center">
          {preview ? (
            <img src={preview} alt={name} className="w-full h-full object-cover" />
          ) : (
            <span className="font-heading text-xl text-primary-300">{initial}</span>
          )}
        </div>

        {/* Upload button + error */}
        <div className="flex flex-col gap-1.5">
          <Button
            type="button"
            variant="outline"
            color="secondary"
            size="sm"
            leftIcon={<UploadMinimalistic className="size-3.5" />}
            loading={uploading}
            disabled={disabled || uploading}
            onClick={() => inputRef.current?.click()}
          >
            {preview ? 'Replace image' : 'Upload image'}
          </Button>
          <p className="font-body text-xs text-neutral-600">JPG, PNG or WebP · max 2 MB</p>
          {uploadError && (
            <p className="font-body text-xs text-red-400">{uploadError}</p>
          )}
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={handleFile}
          disabled={disabled || uploading}
        />
      </div>
    </div>
  );
}

// ── Apps switch ─────────────────────────────────────────────────────────────

/**
 * Which of the platform's apps this venue gets.
 *
 * Ticking one is what lets the venue's admins and organisers create in it AND
 * the matching surfaces inside BattlePlan — the Upcoming Events column for
 * BattlePack. Both read the same `location_apps` row, so they cannot disagree.
 *
 * Renders nothing when no app is granted to store admins, rather than an empty
 * heading over a blank space.
 */
function AppsField({ apps, value, onChange, disabled }: {
  apps: StoreApp[];
  value: string[];
  onChange: (slugs: string[]) => void;
  disabled?: boolean;
}) {
  if (apps.length === 0) return null;

  return (
    <div className="flex flex-col gap-1">
      <p className="font-body text-xs text-neutral-500 uppercase tracking-wider">Apps</p>
      <div className="flex flex-col gap-2 mt-1">
        {apps.map(app => (
          <Checkbox
            key={app.slug}
            label={app.name}
            checked={value.includes(app.slug)}
            disabled={disabled}
            onChange={e => onChange(
              e.target.checked
                ? [...value, app.slug]
                : value.filter(s => s !== app.slug),
            )}
          />
        ))}
      </div>
      <p className="font-body text-xs text-neutral-600 mt-1">
        Its admins and organisers can create events with it, and see them inside BattlePlan.
      </p>
    </div>
  );
}

/**
 * Whether this store or club may take money through Stripe.
 *
 * It only opens the door: its own admins then connect an account from the
 * Payments tab of its profile editor. Turning it off stops new payments and
 * leaves the account, and anything already paid, alone.
 */
function PaymentsField({ form, onChange, disabled }: {
  form: LocationFormState;
  onChange: (patch: { payments?: boolean; country?: string }) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <p className="font-body text-xs text-neutral-500 uppercase tracking-wider">Payments</p>
      <div className="mt-1">
        <Checkbox
          label="Allow Stripe Payments"
          helperText="Its admins can connect a Stripe account from its profile, and charge for entry to its events."
          checked={form.payments}
          disabled={disabled}
          onChange={e => onChange({ payments: e.target.checked })}
        />
      </div>
      {/* Stripe opens an account in a country. A store gives one with its
          address; a club has no address, so it is asked here. */}
      {form.payments && !needsAddress(form.kind) && (
        <div className="mt-2">
          <Select
            label="Country of its Stripe account"
            options={COUNTRIES.map(c => ({ value: c.code, label: c.name }))}
            value={form.country}
            onChange={e => onChange({ country: e.target.value })}
            disabled={disabled}
          />
        </div>
      )}
    </div>
  );
}

// ── Region ──────────────────────────────────────────────────────────────────

/**
 * Country + postcode — what decides which players are offered this venue.
 *
 * Follows the same local-helper shape as KindField and AppsField below, so the
 * Add and Edit dialogs share one definition of the pair instead of two copies
 * that can drift.
 *
 * The derived region is echoed back under the postcode ("Offered to players in
 * Victoria") because the mapping from postcode to state is invisible otherwise
 * — an admin typing a postcode has no other way to see whether it landed where
 * they meant.
 */
function RegionField({ country, postcode, onChange, disabled }: {
  country: string;
  postcode: string;
  onChange: (patch: { country?: string; postcode?: string }) => void;
  disabled?: boolean;
}) {
  const region  = regionFor(country, postcode);
  const problem = country ? validatePostcode(country, postcode) : null;

  return (
    <div className="flex flex-col gap-1">
      <p className="font-body text-xs text-neutral-500 uppercase tracking-wider">Region</p>
      <div className="flex flex-col gap-3 mt-1">
        <Select
          options={COUNTRIES.map(c => ({ value: c.code, label: c.name }))}
          value={country}
          onChange={e => onChange({ country: e.target.value })}
          disabled={disabled}
        />
        <Input
          label="Postcode"
          value={postcode}
          onChange={e => onChange({ postcode: e.target.value })}
          placeholder={country === 'GB' ? 'e.g. SW1A 1AA' : 'e.g. 3065'}
          state={postcode && problem ? 'error' : 'default'}
          helperText={
            postcode && problem ? problem
            : region        ? `Offered to players in ${regionLabel(region)}.`
            : 'Decides which players are offered this venue.'
          }
          disabled={disabled}
        />
      </div>
    </div>
  );
}

// ── Kind ────────────────────────────────────────────────────────────────────

/**
 * What this row is, and — for a space — who looks after it.
 *
 * A SPACE MUST HAVE AN OWNER. Reading a space is granted either by being in its
 * own `admins` or by administering its owner; a space with neither is a row
 * nobody can see, edit or delete. Platform admins are not stopped by the
 * insert policy the way a venue admin is, so the form is what enforces it here.
 */
function KindField({ value, owner, owners, meetsAt, spaces, isTest, onChange, disabled }: {
  value: LocationKind;
  owner: string;
  /** Candidate owners — anything that is not itself a space. */
  owners: LocationRow[];
  /** For a club: the space it meets at. */
  meetsAt: string;
  /** The rooms this club owns, to choose from. Empty on a club being created. */
  spaces: LocationRow[];
  isTest: boolean;
  onChange: (patch: { kind?: LocationKind; owner_location_id?: string; meets_at_id?: string; is_test?: boolean }) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <p className="font-body text-xs text-neutral-500 uppercase tracking-wider">Kind</p>
      <div className="flex flex-col gap-3 mt-1">
        <Select
          options={KIND_OPTIONS}
          value={value}
          onChange={e => onChange({ kind: e.target.value as LocationKind })}
          disabled={disabled}
        />

        {value === 'space' && (
          <SearchSelect
            placeholder="Choose an owner"
            searchPlaceholder="Search venues…"
            helperText="The venue or club that meets here and looks after this room."
            emptyLabel="No venues match that search."
            options={owners.map(o => ({ value: o.id, label: o.name }))}
            value={owner}
            onChange={id => onChange({ owner_location_id: id })}
            disabled={disabled}
          />
        )}

        {value === 'space' && (
          <p className="font-body text-xs text-neutral-600">
            Never appears publicly, and never in a booking or venue picker.
          </p>
        )}

        {/* A club's tables and timeslots are its own; this is only the address
            members turn up to. */}
        {value === 'club' && (
          spaces.length > 0 ? (
            <SearchSelect
              placeholder="Nowhere set"
              searchPlaceholder="Search rooms…"
              helperText="The room this club meets in. Its tables and timeslots stay on the club."
              emptyLabel="No rooms match that search."
              options={[
                { value: '', label: 'Nowhere set' },
                ...spaces.map(s => ({ value: s.id, label: s.name })),
              ]}
              value={meetsAt}
              onChange={id => onChange({ meets_at_id: id })}
              disabled={disabled}
            />
          ) : (
            <p className="font-body text-xs text-neutral-600">
              To set where this club meets, first add a Space owned by it.
            </p>
          )
        )}

        {/* Hides it from the public without deleting it, which is how Test
            Venue and Burrow Games already work. Kept with Kind because both
            answer the same question: what this row is for. */}
        <div className="pt-1">
          <Checkbox
            label="For testing"
            helperText="Hidden from everyone except its own admins and staff. Bookings, tables and events all still work."
            checked={isTest}
            disabled={disabled}
            onChange={e => onChange({ is_test: e.target.checked })}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * Whether the form can be saved. A space needs an owner on top of the usual
 * name and address.
 */
/**
 * The country to store. A club is only asked for one when it may take payments;
 * otherwise what it already had is kept, so an unrelated edit never clears the
 * country its Stripe account was opened in.
 */
function countryColumn(f: LocationFormState, was: string | null): string | null {
  return needsAddress(f.kind) || f.payments ? f.country : was;
}

function formIsValid(f: LocationFormState): boolean {
  if (!f.name.trim()) return false;
  // Mirrors locations_address_required_unless_club — saving without this would
  // be refused by the database rather than by the form.
  if (needsAddress(f.kind) && !f.address.trim()) return false;
  // Nothing in the database enforces this one; the form is the only thing
  // standing between an English shop with no postcode and every Australian
  // player being offered it.
  //
  // Clubs are exempt, and safely so: a club has no address of its own to take a
  // postcode from, and it is already invisible to anyone not attached to it —
  // 20260814020000 limits the public read branch to `kind = 'venue'`. The
  // region filter has nothing left to protect there.
  if (needsAddress(f.kind)) {
    if (!f.country) return false;
    if (validatePostcode(f.country, f.postcode)) return false;
  }
  if (f.kind === 'space' && !f.owner_location_id) return false;
  return true;
}

// ── Main component ──────────────────────────────────────────────────────────

export default function ManageLocationsPage({ logo, breadcrumbs = DEFAULT_CRUMBS }: ManageLocationsPageProps) {
  const navigate = useNavigate();
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [storeApps, setStoreApps] = useState<StoreApp[]>([]);
  const [appsByLocation, setAppsByLocation] = useState<Map<string, string[]>>(new Map());
  /** Who may take payments. Null when the database can't say: no switch is shown. */
  const [paymentsOn, setPaymentsOn] = useState<Set<string> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // ── Add modal ───────────────────────────────────────────────────────────────
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState<LocationFormState>(EMPTY_FORM);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // ── Edit modal ──────────────────────────────────────────────────────────────
  const [editTarget, setEditTarget] = useState<LocationRow | null>(null);
  const [editForm, setEditForm] = useState<LocationFormState>(EMPTY_FORM);
  // Edit only: a new location is named by the database (locations_default_slug).
  const [editSlug, setEditSlug] = useState('');
  const slugProblem = editForm.kind !== 'space' && editSlug
    ? validateHandle(editSlug)?.replace(/Usernames?/g, 'Profile names') ?? null
    : null;
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // ── Delete modal ────────────────────────────────────────────────────────────
  const [deleteTarget, setDeleteTarget] = useState<LocationRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => { fetchLocations(); fetchUsers(); fetchStoreApps(); fetchLocationApps(); fetchPayments(); }, []);

  async function fetchPayments() {
    const { data, error } = await supabase.from('locations').select('id').eq('payments_enabled', true);
    if (!error) setPaymentsOn(new Set((data ?? []).map(r => r.id as string)));
  }

  /** The part of a save that says whether it may take payments, if we know. A space never may. */
  const paymentsColumn = (f: LocationFormState) =>
    paymentsOn ? { payments_enabled: f.kind !== 'space' && f.payments } : {};
  const rememberPayments = (id: string, f: LocationFormState) => setPaymentsOn(prev => {
    if (!prev) return prev;
    const next = new Set(prev);
    if (f.kind !== 'space' && f.payments) next.add(id); else next.delete(id);
    return next;
  });

  /**
   * The apps a venue can be given: those granted to the 'store_admin'
   * pseudo-role. Read from the grant table rather than hardcoded, so granting a
   * second app to store admins makes its switch appear here on its own.
   */
  async function fetchStoreApps() {
    const { data, error } = await supabase
      .from('platform_app_roles')
      .select('app_slug, app:platform_apps(slug, name)')
      .eq('role', 'store_admin');
    if (error) return;
    const rows = (data ?? []) as unknown as { app: { slug: string; name: string } | null }[];
    setStoreApps(
      rows.map(r => r.app).filter((a): a is StoreApp => !!a)
          .sort((a, b) => a.name.localeCompare(b.name)),
    );
  }

  /** Which apps each venue currently has, keyed by venue. */
  async function fetchLocationApps() {
    const { data, error } = await supabase.from('location_apps').select('location_id, app_slug');
    if (error) return;
    const map = new Map<string, string[]>();
    for (const row of ((data ?? []) as { location_id: string; app_slug: string }[])) {
      map.set(row.location_id, [...(map.get(row.location_id) ?? []), row.app_slug]);
    }
    setAppsByLocation(map);
  }

  /**
   * Make a venue's rows match `next`.
   *
   * Written as an add/remove diff rather than delete-then-insert: this table is
   * what decides whether a venue admin can open the app at all, and a failed
   * insert after a successful delete would quietly take it away from them.
   */
  async function syncLocationApps(locationId: string, next: string[]) {
    const current = appsByLocation.get(locationId) ?? [];
    const toAdd    = next.filter(s => !current.includes(s));
    const toRemove = current.filter(s => !next.includes(s));

    if (toAdd.length) {
      const { error } = await supabase
        .from('location_apps')
        .insert(toAdd.map(app_slug => ({ location_id: locationId, app_slug })));
      if (error) throw error;
    }
    if (toRemove.length) {
      const { error } = await supabase
        .from('location_apps')
        .delete()
        .eq('location_id', locationId)
        .in('app_slug', toRemove);
      if (error) throw error;
    }
    setAppsByLocation(prev => new Map(prev).set(locationId, next));
  }

  /**
   * Venue admins are picked from the full user list. RLS on user_profiles is
   * select-own, so this has to go through the admin_list_users security-definer
   * RPC — the same one Manage Users uses.
   */
  async function fetchUsers() {
    const { data, error } = await supabase.rpc('admin_list_users');
    if (!error) setUsers(((data ?? []) as UserRow[]).slice().sort((a, b) => a.email.localeCompare(b.email)));
  }

  async function fetchLocations() {
    setLoading(true);
    const { data, error } = await supabase
      .from('locations')
      // Every kind, unfiltered — this is the one screen where a space is
      // supposed to be visible.
      .select('id, name, slug, address, country, postcode, icon, store_email, admins, kind, owner_location_id, meets_at_id, is_test')
      .order('name');
    if (error) setError(friendlyError(error));
    else setLocations((data ?? []) as LocationRow[]);
    setLoading(false);
  }

  // ── Add ─────────────────────────────────────────────────────────────────────

  function openAdd() {
    setAddForm(EMPTY_FORM);
    setAddError(null);
    setAddOpen(true);
  }

  async function handleAdd() {
    // Same rule the button is disabled by. Two copies of it drifted apart once
    // already — a club passed formIsValid, enabled the button, and was then
    // silently dropped here for having no address.
    if (!formIsValid(addForm)) return;
    setAdding(true);
    setAddError(null);
    const { data, error } = await supabase
      .from('locations')
      .insert({
        name: addForm.name.trim(),
        // NULL rather than '' for a club. An empty string would satisfy the
        // database check while still being an address nobody typed.
        address: needsAddress(addForm.kind) ? addForm.address.trim() : null,
        // A club has no place of its own, so no postcode, and a country only
        // when it may take payments.
        country:  countryColumn(addForm, null),
        postcode: needsAddress(addForm.kind) ? normalisePostcode(addForm.postcode) : null,
        icon: addForm.icon || null,
        store_email: addForm.store_email.trim() || null,
        kind: addForm.kind,
        // An ownerless space is readable by nobody, so it would sit there
        // unseeable and undeletable. The form requires an owner for a space.
        owner_location_id: addForm.kind === 'space' ? addForm.owner_location_id : null,
        is_test: addForm.is_test,
        ...paymentsColumn(addForm),
      })
      .select()
      .single();
    if (error) { setAddError(friendlyError(error)); setAdding(false); return; }

    // After the insert, because the rows are keyed by an id that did not exist
    // until now. The venue is already saved at this point, so a failure here is
    // reported without discarding it — the switches can be set from Edit.
    const created = data as LocationRow;
    rememberPayments(created.id, addForm);
    if (addForm.apps.length > 0) {
      try {
        await syncLocationApps(created.id, addForm.apps);
      } catch (e) {
        setAddError(`Location saved, but its apps could not be set. ${friendlyError(e)}`);
        setAdding(false);
        setLocations(prev => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
        return;
      }
    }

    setLocations(prev => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
    setAdding(false);
    setAddOpen(false);
  }

  // ── Edit ────────────────────────────────────────────────────────────────────

  function openEdit(loc: LocationRow) {
    setEditTarget(loc);
    setEditForm({
      name: loc.name,
      address: loc.address ?? '',
      // Falls back to AU so an older row edited today gets a real country
      // rather than an empty select the admin has to notice.
      country: loc.country ?? 'AU',
      postcode: loc.postcode ?? '',
      icon: loc.icon ?? '',
      store_email: loc.store_email ?? '',
      admins: loc.admins ?? [],
      apps: appsByLocation.get(loc.id) ?? [],
      kind: loc.kind,
      owner_location_id: loc.owner_location_id ?? '',
      meets_at_id: loc.meets_at_id ?? '',
      is_test: loc.is_test,
      payments: paymentsOn?.has(loc.id) ?? false,
    });
    setEditSlug(loc.slug ?? '');
    setEditError(null);
  }

  async function handleSaveEdit() {
    if (!editTarget || !formIsValid(editForm) || slugProblem) return;
    setSaving(true);
    setEditError(null);
    const next = {
      name: editForm.name.trim(),
      address: needsAddress(editForm.kind) ? editForm.address.trim() : null,
      country:  countryColumn(editForm, editTarget.country),
      postcode: needsAddress(editForm.kind) ? normalisePostcode(editForm.postcode) : null,
      icon: editForm.icon || null,
      store_email: editForm.store_email.trim() || null,
      admins: editForm.admins,
      kind: editForm.kind,
      owner_location_id: editForm.kind === 'space' ? editForm.owner_location_id : null,
      // Clubs only — locations_meets_at_clubs_only refuses it on anything else.
      meets_at_id: editForm.kind === 'club' ? (editForm.meets_at_id || null) : null,
      is_test: editForm.is_test,
      // Spaces never have a page. Clearing it takes the page down.
      slug: editForm.kind === 'space' ? null : (editSlug || null),
    };
    const { error } = await supabase
      .from('locations')
      .update({ ...next, ...paymentsColumn(editForm) })
      .eq('id', editTarget.id);
    if (error) {
      // 23505: a user or another location already goes by it.
      setEditError(error.code === '23505' ? `@${editSlug} is already taken.` : friendlyError(error));
      setSaving(false);
      return;
    }

    rememberPayments(editTarget.id, editForm);

    try {
      await syncLocationApps(editTarget.id, editForm.apps);
    } catch (e) {
      setEditError(`Details saved, but the apps could not be updated. ${friendlyError(e)}`);
      setSaving(false);
      return;
    }

    setLocations(prev =>
      prev.map(l => l.id === editTarget.id ? { ...l, ...next } : l)
          .sort((a, b) => a.name.localeCompare(b.name))
    );
    setSaving(false);
    setEditTarget(null);
  }

  // ── Delete ──────────────────────────────────────────────────────────────────

  function openDelete(loc: LocationRow) {
    setDeleteTarget(loc);
    setDeleteError(null);
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    const { error } = await supabase.from('locations').delete().eq('id', deleteTarget.id);
    if (error) { setDeleteError(friendlyError(error)); setDeleting(false); return; }
    setLocations(prev => prev.filter(l => l.id !== deleteTarget.id));
    setDeleting(false);
    setDeleteTarget(null);
  }

  return (
    <div className="min-h-screen flex flex-col bg-neutral-950">
      <Navbar fixed={false} logo={logo} breadcrumbs={breadcrumbs} />

      <div className="flex-1 flex flex-col items-center p-8 pt-10">
        <div className="w-full max-w-2xl flex flex-col gap-6">

          <div className="flex items-center gap-3">
            <h1 className="font-heading text-xl text-white">Manage Locations</h1>
            <div className="ml-auto flex items-center gap-3">
              {!loading && (
                <span className="font-body text-sm text-neutral-500">
                  {locations.length} {locations.length === 1 ? 'location' : 'locations'}
                </span>
              )}
              <Button color="primary" size="sm" onClick={openAdd}>Add Location</Button>
            </div>
          </div>

          <div className="flex flex-col divide-y divide-neutral-800 border border-neutral-800 rounded-xl overflow-hidden">
            {loading && (
              <div className="px-5 py-8 text-center font-body text-sm text-neutral-500">Loading…</div>
            )}
            {!loading && error && (
              <div className="px-5 py-8 text-center font-body text-sm text-red-400">{error}</div>
            )}
            {!loading && !error && locations.length === 0 && (
              <div className="px-5 py-8 text-center font-body text-sm text-neutral-500">No locations yet.</div>
            )}
            {!loading && !error && locations.map(loc => {
              const isUrl = loc.icon?.startsWith('http');
              return (
                <div key={loc.id} className="flex items-center gap-4 px-5 py-4 bg-neutral-900 hover:bg-neutral-800 transition-colors">

                  {isUrl ? (
                    <img src={loc.icon!} alt={loc.name} className="shrink-0 size-10 rounded-lg object-cover bg-neutral-800" />
                  ) : loc.icon ? (
                    <div className="shrink-0 size-10 rounded-lg bg-neutral-800 flex items-center justify-center text-xl">{loc.icon}</div>
                  ) : (
                    <div className="shrink-0 size-10 rounded-lg bg-primary-900 flex items-center justify-center">
                      <span className="font-body font-bold text-sm text-primary-300 uppercase">{loc.name[0]}</span>
                    </div>
                  )}

                  <div className="flex-1 min-w-0 flex flex-col gap-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <p className="font-body text-sm font-medium text-white leading-none truncate">{loc.name}</p>
                      {/* Venues are the norm and go unlabelled; anything else is
                          worth calling out, because a space is invisible
                          everywhere but this screen. */}
                      {loc.kind !== 'venue' && (
                        <Badge variant="outline" color="gray">
                          {loc.kind === 'space' ? 'Space' : 'Club'}
                        </Badge>
                      )}
                      {/* Worth calling out in warning colour: a test location
                          looks completely normal to you and is invisible to
                          everyone else, which is easy to forget. */}
                      {loc.is_test && (
                        <Badge variant="outline" color="warning">Test</Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      {loc.address && (
                        <span className="flex items-center gap-1 font-body text-xs text-neutral-400 truncate">
                          <Home className="size-3 shrink-0" />
                          {loc.address}
                        </span>
                      )}
                      {loc.store_email && (
                        <span className="flex items-center gap-1 font-body text-xs text-neutral-400 truncate">
                          <Letter className="size-3 shrink-0" />
                          {loc.store_email}
                        </span>
                      )}
                      {loc.admins && loc.admins.length > 0 && (
                        <span className="flex items-center gap-1 font-body text-xs text-neutral-500">
                          <UsersGroupRounded className="size-3 shrink-0" />
                          {loc.admins.length} {loc.admins.length === 1 ? 'admin' : 'admins'}
                        </span>
                      )}
                      {!loc.address && !loc.store_email && (!loc.admins || loc.admins.length === 0) && (
                        <span className="font-body text-xs text-neutral-600">No details set</span>
                      )}
                      {/* A club has no address of its own, so say where it meets
                          — otherwise its row reads as having no details at all. */}
                      {loc.kind === 'club' && loc.meets_at_id && (
                        <span className="flex items-center gap-1 font-body text-xs text-neutral-400 truncate">
                          <Home className="size-3 shrink-0" />
                          Meets at {locations.find(l => l.id === loc.meets_at_id)?.name ?? 'a room'}
                        </span>
                      )}
                      {/* Which apps this venue has been given. Rolling it out one
                          shop at a time only works if the list says who has it. */}
                      {(appsByLocation.get(loc.id) ?? []).map(slug => (
                        <Badge key={slug} variant="outline" color="primary">
                          {storeApps.find(a => a.slug === slug)?.name ?? slug}
                        </Badge>
                      ))}
                      {paymentsOn?.has(loc.id) && <Badge variant="outline" color="success">Payments</Badge>}
                    </div>
                  </div>

                  <div onClick={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}>
                    <Dropdown
                      align="right"
                      menuClassName="w-44"
                      trigger={
                        <button
                          type="button"
                          aria-label={`${loc.name} options`}
                          className="p-1 opacity-50 hover:opacity-100 transition-opacity text-neutral-300 hover:text-white"
                        >
                          <MenuDots className="size-4" />
                        </button>
                      }
                    >
                      <DropdownItem icon={<Pen2 className="size-4" />} onClick={() => openEdit(loc)}>
                        Edit Location
                      </DropdownItem>
                      <DropdownDivider />
                      <DropdownItem
                        icon={<TrashBinMinimalistic className="size-4" />}
                        onClick={() => openDelete(loc)}
                        className="!text-red-400 hover:!text-red-300"
                      >
                        Delete Location
                      </DropdownItem>
                    </Dropdown>
                  </div>

                </div>
              );
            })}
          </div>

          <div className="flex">
            <Button
              variant="outline"
              color="secondary"
              leftIcon={<AltArrowLeft className="size-4" />}
              onClick={() => navigate('/app/admin')}
            >
              Back to Admin Tools
            </Button>
          </div>

        </div>
      </div>

      {/* ── Add Location modal ─────────────────────────────────────────────── */}
      <Modal open={addOpen} onClose={() => !adding && setAddOpen(false)} className="max-w-sm">
        <div className="flex flex-col gap-5 p-5">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-heading text-base text-white">Add Location</h2>
            <p className="font-body text-sm text-neutral-400">Fill in the details, then choose what kind it is.</p>
          </div>

          <div className="flex flex-col gap-1">
            <p className="font-body text-xs text-neutral-500 uppercase tracking-wider">Details</p>
            <div className="flex flex-col gap-3 mt-1">
              <Input
                label="Name"
                value={addForm.name}
                onChange={e => setAddForm(f => ({ ...f, name: e.target.value }))}
                placeholder="e.g. The Dice Den"
                disabled={adding}
              />
              {needsAddress(addForm.kind) && (
              <Input
                label="Address"
                value={addForm.address}
                onChange={e => setAddForm(f => ({ ...f, address: e.target.value }))}
                placeholder="e.g. 12 Main Street, Werribee VIC"
                disabled={adding}
              />
              )}
              {needsAddress(addForm.kind) && (
                <RegionField
                  country={addForm.country}
                  postcode={addForm.postcode}
                  onChange={patch => setAddForm(f => ({ ...f, ...patch }))}
                  disabled={adding}
                />
              )}
              <Input
                label="Store Email"
                type="email"
                value={addForm.store_email}
                onChange={e => setAddForm(f => ({ ...f, store_email: e.target.value }))}
                placeholder="hello@venue.com"
                disabled={adding}
              />
            </div>
          </div>

          <IconUpload
            name={addForm.name}
            value={addForm.icon}
            onChange={url => setAddForm(f => ({ ...f, icon: url }))}
            disabled={adding}
          />

          <KindField
            value={addForm.kind}
            owner={addForm.owner_location_id}
            owners={locations.filter(l => l.kind !== 'space')}
            meetsAt={addForm.meets_at_id}
            // A club being created owns nothing yet, so there is nowhere to
            // point at — the field explains that rather than showing an empty list.
            spaces={[]}
            isTest={addForm.is_test}
            onChange={patch => setAddForm(f => ({ ...f, ...patch }))}
            disabled={adding}
          />

          {/* A space has no staff, no apps and no store email — it is a room. */}
          {addForm.kind !== 'space' && (
            <AppsField
              apps={storeApps}
              value={addForm.apps}
              onChange={slugs => setAddForm(f => ({ ...f, apps: slugs }))}
              disabled={adding}
            />
          )}

          {paymentsOn && addForm.kind !== 'space' && (
            <PaymentsField
              form={addForm}
              onChange={patch => setAddForm(f => ({ ...f, ...patch }))}
              disabled={adding}
            />
          )}

          {addError && <p className="font-body text-sm text-red-400">{addError}</p>}

          <div className="flex items-center justify-end gap-3">
            <Button variant="ghost" color="secondary" disabled={adding} onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button color="primary" loading={adding} disabled={!formIsValid(addForm)} onClick={handleAdd}>
              Add Location
            </Button>
          </div>
        </div>
      </Modal>

      {/* ── Edit Location modal ────────────────────────────────────────────── */}
      <Modal open={editTarget !== null} onClose={() => !saving && setEditTarget(null)} className="max-w-sm">
        {editTarget && (
          <div className="flex flex-col gap-5 p-5">
            <div className="flex flex-col gap-0.5">
              <h2 className="font-heading text-base text-white">Edit Location</h2>
              <p className="font-body text-sm text-neutral-400 truncate">{editTarget.name}</p>
            </div>

            <div className="flex flex-col gap-1">
              <p className="font-body text-xs text-neutral-500 uppercase tracking-wider">Details</p>
              <div className="flex flex-col gap-3 mt-1">
                <Input
                  label="Name"
                  value={editForm.name}
                  onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))}
                  disabled={saving}
                />
                {editForm.kind !== 'space' && (
                  <Input
                    label="Profile name"
                    value={editSlug}
                    onChange={e => setEditSlug(normaliseHandle(e.target.value))}
                    placeholder="e.g. guf-werribee"
                    state={slugProblem ? 'error' : 'default'}
                    helperText={slugProblem ?? (editSlug ? `Profile page at /@${editSlug}` : 'Empty: no profile page.')}
                    disabled={saving}
                  />
                )}
                {/* A club has nowhere of its own — it meets at a space or at
                    somebody else's shop. */}
                {needsAddress(editForm.kind) && (
                  <Input
                    label="Address"
                    value={editForm.address}
                    onChange={e => setEditForm(f => ({ ...f, address: e.target.value }))}
                    disabled={saving}
                  />
                )}
                {needsAddress(editForm.kind) && (
                  <RegionField
                    country={editForm.country}
                    postcode={editForm.postcode}
                    onChange={patch => setEditForm(f => ({ ...f, ...patch }))}
                    disabled={saving}
                  />
                )}
                <Input
                  label="Store Email"
                  type="email"
                  value={editForm.store_email}
                  onChange={e => setEditForm(f => ({ ...f, store_email: e.target.value }))}
                  disabled={saving}
                />
              </div>
            </div>

            <IconUpload
              name={editForm.name}
              value={editForm.icon}
              onChange={url => setEditForm(f => ({ ...f, icon: url }))}
              disabled={saving}
            />

            {/* Venue admins — searchable multi-select, keyed by user id so
                nothing depends on email strings staying unique. */}
            <div className="flex flex-col gap-1">
              <p className="font-body text-xs text-neutral-500 uppercase tracking-wider">Venue Admins</p>
              <SearchSelect
                multiple
                placeholder="No venue admins"
                searchPlaceholder="Search users…"
                helperText="These users can manage bookings and tables for this venue."
                emptyLabel="No users match that search."
                options={users.map(u => ({ value: u.id, label: u.email }))}
                value={editForm.admins}
                onChange={ids => setEditForm(f => ({ ...f, admins: ids }))}
                disabled={saving}
              />
            </div>

            <KindField
              value={editForm.kind}
              owner={editForm.owner_location_id}
              // Never itself, or a space could end up owning itself and become
              // unreachable through the owner branch.
              owners={locations.filter(l => l.kind !== 'space' && l.id !== editTarget.id)}
              meetsAt={editForm.meets_at_id}
              spaces={locations.filter(l => l.kind === 'space' && l.owner_location_id === editTarget.id)}
              isTest={editForm.is_test}
              onChange={patch => setEditForm(f => ({ ...f, ...patch }))}
              disabled={saving}
            />

            {editForm.kind !== 'space' && (
              <AppsField
                apps={storeApps}
                value={editForm.apps}
                onChange={slugs => setEditForm(f => ({ ...f, apps: slugs }))}
                disabled={saving}
              />
            )}

            {paymentsOn && editForm.kind !== 'space' && (
              <PaymentsField
                form={editForm}
                onChange={patch => setEditForm(f => ({ ...f, ...patch }))}
                disabled={saving}
              />
            )}

            {editError && <p className="font-body text-sm text-red-400">{editError}</p>}

            <div className="flex items-center justify-end gap-3">
              <Button variant="ghost" color="secondary" disabled={saving} onClick={() => setEditTarget(null)}>
                Cancel
              </Button>
              <Button color="primary" loading={saving} disabled={!formIsValid(editForm) || !!slugProblem} onClick={handleSaveEdit}>
                Save
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Delete confirmation modal ──────────────────────────────────────── */}
      <Modal open={deleteTarget !== null} onClose={() => !deleting && setDeleteTarget(null)} className="max-w-xs">
        {deleteTarget && (
          <div className="flex flex-col gap-3 p-5">
            <div className="flex flex-col gap-1">
              <h2 className="font-heading text-base text-white">Delete Location?</h2>
              <p className="font-body text-sm text-neutral-300">
                This will permanently delete{' '}
                <span className="text-white">{deleteTarget.name}</span> and all
                associated data. This cannot be undone.
              </p>
            </div>
            {deleteError && <p className="font-body text-sm text-red-400">{deleteError}</p>}
            <div className="flex items-center gap-3 pt-1">
              <Button variant="ghost" color="secondary" disabled={deleting} onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button color="danger" loading={deleting} onClick={handleConfirmDelete}>
                Delete
              </Button>
            </div>
          </div>
        )}
      </Modal>

    </div>
  );
}
