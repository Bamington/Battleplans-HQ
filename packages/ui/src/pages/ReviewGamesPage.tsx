/**
 * ReviewGamesPage.tsx — where a game an organiser typed becomes a real one.
 *
 * `battlepack_add_game` lets an organiser name a system the catalogue has not
 * got. It lands unsupported: visible to them, in their own events, and nowhere
 * else. This is the other half — a platform admin looks at it and either
 * PROMOTES it to supported or MERGES it into the game it already was.
 *
 * THE CHECKLIST IS THE POINT. "Supported" was never defined anywhere; it was
 * just true of all 75 supported games that each had a chosen name, a square
 * icon, a wide banner, and a decision about venue tables. Those four are the
 * prerequisites here, and the database refuses the promotion without the art
 * (20261203000000) — so the screen is not the only thing standing between a
 * typo and the catalogue.
 *
 * The duplicate check is the lesson from the old BattlePlan's import, where
 * anyone could add a game and "Warhammer 40,000" arrived three ways. Matches
 * are suggested from the supported catalogue; the admin must say "no, this is
 * different" before promoting, or pick one and merge.
 *
 * Shared, like Manage Users: the catalogue is platform-wide, and the app that
 * ADDS games (BattlePack) had no Manage Games at all.
 */

import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { GAME_ICONS, registerGameArt } from '../lib/gameArt';
import AltArrowLeft from '../icons/AltArrowLeft';
import CheckCircle from '../icons/CheckCircle';
import DangerCircle from '../icons/DangerCircle';
import Flag from '../icons/Flag';
import Magnifer from '../icons/Magnifer';
import Widget2 from '../icons/Widget2';
import AvatarPicker from '../components/AvatarPicker';
import Badge from '../components/Badge';
import BannerPicker from '../components/BannerPicker';
import type { PendingBanner } from '../components/BannerPicker';
import Button from '../components/Button';
import Callout from '../components/Callout';
import Checkbox from '../components/Checkbox';
import Input from '../components/Input';
import Modal from '../components/Modal';
import Navbar from '../components/Navbar';
import type { Breadcrumb } from '../components/Navbar';
import { friendlyError } from '../lib/errors';

// ── Types ────────────────────────────────────────────────────────────────────

/** One row of `games_awaiting_review()`. */
interface ReviewRow {
  id:                 string;
  name:               string;
  slug:               string;
  icon:               string | null;
  image:              string | null;
  enabled_battleplan: boolean;
  created_at:         string;
  added_by:           string | null;
  added_by_handle:    string | null;
  packs:              number;
  battles:            number;
  bookings:           number;
  models:             number;
  boxes:              number;
}

/** A supported game, as a merge target and a duplicate candidate. */
interface CatalogueRow {
  id:    string;
  name:  string;
  slug:  string;
  icon:  string | null;
  image: string | null;
}

export interface ReviewGamesPageProps {
  logo?: React.ReactNode;
  /** Breadcrumb trail. Defaults to Home / Admin Tools / Review Games. */
  breadcrumbs?: Breadcrumb[];
}

const DEFAULT_CRUMBS: Breadcrumb[] = [
  { label: 'Home',        href: '/app' },
  { label: 'Admin Tools', href: '/app/admin' },
  { label: 'Review Games' },
];

const ART_BUCKET = 'game-art';

// ── Duplicate detection ──────────────────────────────────────────────────────
//
// A prompt, not a gate: it exists to put "Warhammer 40,000" in front of
// somebody reviewing "warhammer 40000". Two names are alike when they collapse
// to the same letters, when one is inside the other, or when they share half
// their meaningful words. Over-matching costs a glance; under-matching costs
// a duplicate in the catalogue.

const STOP = new Set(['the', 'of', 'and', 'a', 'game', 'games', 'miniatures', 'miniature', 'tabletop', 'edition']);

const collapse = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');
const words    = (s: string) => new Set(
  s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w.length > 1 && !STOP.has(w)),
);

function alike(a: string, b: string): boolean {
  const ca = collapse(a), cb = collapse(b);
  if (!ca || !cb) return false;
  if (ca === cb) return true;
  if (ca.length >= 5 && cb.length >= 5 && (ca.includes(cb) || cb.includes(ca))) return true;
  const wa = words(a), wb = words(b);
  if (wa.size === 0 || wb.size === 0) return false;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared++;
  return shared / new Set([...wa, ...wb]).size >= 0.5;
}

// ── Storage ──────────────────────────────────────────────────────────────────

/** Upload one piece of art and return its public URL — which is what the row stores. */
async function uploadArt(gameId: string, kind: 'icon' | 'banner', blob: Blob): Promise<string> {
  const path = `${gameId}/${kind}-${Date.now()}.jpg`;
  const { error } = await supabase.storage
    .from(ART_BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return supabase.storage.from(ART_BUCKET).getPublicUrl(path).data.publicUrl;
}

/**
 * The object key inside a public URL this screen wrote, or null for anything
 * else — so a delete can only ever name a file this bucket holds.
 */
function artKey(url: string | null): string | null {
  if (!url) return null;
  const marker = `/object/public/${ART_BUCKET}/`;
  const at = url.indexOf(marker);
  return at === -1 ? null : decodeURI(url.slice(at + marker.length));
}

/** Remove exactly one object, by the key its URL names. Never by prefix. */
async function removeArt(url: string | null): Promise<void> {
  const key = artKey(url);
  if (key) await supabase.storage.from(ART_BUCKET).remove([key]);
}

const usage = (g: ReviewRow): string[] => {
  const parts: string[] = [];
  const add = (n: number, one: string, many: string) => { if (n > 0) parts.push(`${n} ${n === 1 ? one : many}`); };
  add(g.packs,    'event',   'events');
  add(g.battles,  'battle',  'battles');
  add(g.bookings, 'booking', 'bookings');
  add(g.models,   'model',   'models');
  add(g.boxes,    'box',     'boxes');
  return parts;
};

const shortDate = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

// ── Page ─────────────────────────────────────────────────────────────────────

export default function ReviewGamesPage({ logo, breadcrumbs = DEFAULT_CRUMBS }: ReviewGamesPageProps) {
  const navigate = useNavigate();

  const [rows,      setRows]      = useState<ReviewRow[]>([]);
  const [catalogue, setCatalogue] = useState<CatalogueRow[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [error,     setError]     = useState<string | null>(null);
  const [query,     setQuery]     = useState('');

  async function load() {
    setLoading(true);
    setError(null);
    const [review, supported] = await Promise.all([
      supabase.rpc('games_awaiting_review'),
      supabase.from('game_catalogue').select('id, name, slug, icon, image').eq('supported', true).order('name'),
    ]);
    if (review.error)    { setError(friendlyError(review.error)); setLoading(false); return; }
    if (supported.error) { setError(friendlyError(supported.error)); setLoading(false); return; }
    const cat = (supported.data ?? []) as CatalogueRow[];
    // Uploaded art for already-reviewed games, so merge targets show their icon.
    registerGameArt(cat);
    setRows((review.data ?? []) as ReviewRow[]);
    setCatalogue(cat);
    setLoading(false);
  }

  useEffect(() => { void load(); }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(r =>
      r.name.toLowerCase().includes(q)
      || r.slug.includes(q)
      || (r.added_by_handle ?? '').toLowerCase().includes(q));
  }, [rows, query]);

  // ── The review itself ──────────────────────────────────────────────────────

  const [target,   setTarget]   = useState<ReviewRow | null>(null);
  const [name,     setName]     = useState('');
  const [tables,   setTables]   = useState(true);
  const [distinct, setDistinct] = useState(false);
  const [busy,     setBusy]     = useState<'' | 'icon' | 'banner' | 'promote' | 'merge'>('');
  const [formErr,  setFormErr]  = useState<string | null>(null);
  const [mergeInto, setMergeInto] = useState<CatalogueRow | null>(null);
  const [done,     setDone]     = useState<string | null>(null);

  function open(g: ReviewRow) {
    setTarget(g);
    setName(g.name);
    // Default to bookable: the review exists because somebody organised a
    // tabletop event for this. A board game gets unticked by hand.
    setTables(true);
    setDistinct(false);
    setFormErr(null);
    setMergeInto(null);
  }

  function close() {
    if (busy) return;
    setTarget(null);
  }

  /** Candidates are matched on the name AS TYPED NOW, so correcting it re-checks. */
  const candidates = useMemo(
    () => (target ? catalogue.filter(c => c.id !== target.id && alike(name || target.name, c.name)) : []),
    [target, catalogue, name],
  );

  // Keep the open row in step with the list after an upload.
  function patchTarget(patch: Partial<ReviewRow>) {
    setTarget(t => (t ? { ...t, ...patch } : t));
    setRows(rs => rs.map(r => (target && r.id === target.id ? { ...r, ...patch } : r)));
  }

  async function writeArt(kind: 'icon' | 'banner', blob: Blob | null) {
    if (!target) return;
    const column   = kind === 'icon' ? 'icon' : 'image';
    const previous = target[column];
    setBusy(kind);
    setFormErr(null);
    try {
      const url = blob ? await uploadArt(target.id, kind, blob) : null;
      const { data, error } = await supabase.from('games').update({ [column]: url }).eq('id', target.id).select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('The change was not saved — you may not have permission to edit games.');
      patchTarget({ [column]: url } as Partial<ReviewRow>);
      // Only once the row points elsewhere. The old file is this screen's own
      // upload, named exactly; nothing else is touched.
      await removeArt(previous).catch(() => {});
    } catch (e) {
      setFormErr(friendlyError(e, `Could not save the ${kind}.`));
    } finally {
      setBusy('');
    }
  }

  const onIcon   = (blob: Blob | null)           => { void writeArt('icon', blob); };
  const onBanner = (value: PendingBanner | null) => { void writeArt('banner', value?.blob ?? null); };

  const nameOk   = name.trim().length > 0;
  const dupOk    = candidates.length === 0 || distinct;
  const iconOk   = !!target?.icon;
  const bannerOk = !!target?.image;
  const ready    = nameOk && dupOk && iconOk && bannerOk && !busy;

  async function promote() {
    if (!target || !ready) return;
    setBusy('promote');
    setFormErr(null);
    const { error } = await supabase.rpc('promote_game', {
      game: target.id, new_name: name.trim(), playable_at_tables: tables,
    });
    setBusy('');
    if (error) { setFormErr(friendlyError(error)); return; }
    setDone(`${name.trim()} is now a supported game.`);
    setTarget(null);
    void load();
  }

  async function merge() {
    if (!target || !mergeInto) return;
    setBusy('merge');
    setFormErr(null);
    const { data, error } = await supabase.rpc('merge_game', { duplicate: target.id, keep: mergeInto.id });
    if (error) { setBusy(''); setFormErr(friendlyError(error)); return; }
    // The row is gone; its art is ours to remove, by name.
    await Promise.all([removeArt(target.icon), removeArt(target.image)]).catch(() => {});
    const moved = Object.entries((data ?? {}) as Record<string, number>)
      .filter(([, n]) => n > 0)
      .map(([t, n]) => `${n} ${t === 'battlepacks' ? 'event' : t.replace(/s$/, '')}${n === 1 ? '' : 's'}`);
    setBusy('');
    setDone(moved.length > 0
      ? `Merged into ${mergeInto.name} — ${moved.join(', ')} now point there.`
      : `Merged into ${mergeInto.name}. Nothing was pointing at it.`);
    setMergeInto(null);
    setTarget(null);
    void load();
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  const Tick = ({ ok, children }: { ok: boolean; children: React.ReactNode }) => (
    <li className="flex items-start gap-2 font-body text-sm">
      {ok
        ? <CheckCircle  className="w-4 h-4 mt-0.5 shrink-0 text-success-500" />
        : <DangerCircle className="w-4 h-4 mt-0.5 shrink-0 text-neutral-500" />}
      <span className={ok ? 'text-neutral-300' : 'text-neutral-400'}>{children}</span>
    </li>
  );

  const Art = ({ g, size = 'size-10' }: { g: { slug: string; icon: string | null }; size?: string }) => {
    const src = GAME_ICONS[g.slug] ?? g.icon;
    return (
      <span className={`${size} shrink-0 rounded overflow-hidden bg-neutral-700 flex items-center justify-center`}>
        {src
          ? <img src={src} alt="" className="w-full h-full object-cover" />
          : <Widget2 className="w-4 h-4 text-neutral-400" />}
      </span>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-neutral-950">
      <Navbar fixed={false} logo={logo} breadcrumbs={breadcrumbs} />

      <div className="flex-1 flex flex-col items-center p-8 pt-10">
        <div className="w-full max-w-2xl flex flex-col gap-6">

          <div className="flex items-center gap-3">
            <Flag className="size-6 text-primary-400 shrink-0" />
            <h1 className="font-heading text-xl text-white">Review Games</h1>
            {!loading && (
              <span className="font-body text-sm text-neutral-500 ml-auto">
                {rows.length} awaiting review
              </span>
            )}
          </div>

          <p className="font-body text-sm text-neutral-400 -mt-2">
            Games people added that the catalogue does not yet stand behind. An
            unsupported game is visible only to whoever added it, in their own
            events. Newest first.
          </p>

          {done && <Callout flavour="good" onDismiss={() => setDone(null)}>{done}</Callout>}

          <Input
            leftIcon={<Magnifer className="w-4 h-4" />}
            placeholder="Search by name, slug or who added it"
            value={query}
            onChange={e => setQuery(e.target.value)}
            aria-label="Search games awaiting review"
          />

          <div className="flex flex-col divide-y divide-neutral-800 border border-neutral-800 rounded-xl overflow-hidden">
            {loading && (
              <div className="px-5 py-8 text-center font-body text-sm text-neutral-500">Loading…</div>
            )}
            {!loading && error && (
              <div className="px-5 py-8 text-center font-body text-sm text-red-400">{error}</div>
            )}
            {!loading && !error && shown.length === 0 && (
              <div className="px-5 py-8 text-center font-body text-sm text-neutral-500">
                {query.trim() ? `Nothing matches “${query.trim()}”.` : 'Nothing awaiting review.'}
              </div>
            )}
            {!loading && !error && shown.map(g => {
              const used = usage(g);
              return (
                <div
                  key={g.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Review ${g.name}`}
                  onClick={() => open(g)}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(g); } }}
                  className="flex items-center gap-4 px-5 py-3.5 bg-neutral-900 hover:bg-neutral-800 transition-colors cursor-pointer focus:outline-none focus-visible:bg-neutral-800"
                >
                  <Art g={g} />
                  <div className="flex-1 min-w-0 flex flex-col">
                    <span className="font-heading text-sm text-white truncate">{g.name}</span>
                    <span className="font-body text-xs text-neutral-500 truncate">
                      {g.added_by_handle ? `Added by @${g.added_by_handle}` : 'Imported'}
                      {g.created_at ? ` · ${shortDate(g.created_at)}` : ''}
                      {used.length > 0 ? ` · ${used.join(', ')}` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {g.icon && g.image
                      ? <Badge color="success" variant="solid" size="sm">Art ready</Badge>
                      : <Badge color="gray" variant="solid" size="sm">Needs art</Badge>}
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

      {/* ── Review modal ─────────────────────────────────────────────────── */}
      <Modal open={target !== null && mergeInto === null} onClose={close} className="max-w-lg">
        {target && (
          <div className="flex flex-col gap-5 p-5">
            <div className="flex items-start gap-3">
              <Art g={target} size="size-12" />
              <div className="flex flex-col gap-0.5 min-w-0">
                <h2 className="font-heading text-base text-white">Review game</h2>
                <p className="font-body text-sm text-neutral-400 truncate">
                  <span className="font-mono text-xs">{target.slug}</span>
                  {target.added_by_handle ? ` · added by @${target.added_by_handle}` : ''}
                </p>
              </div>
            </div>

            {/* 1. Name */}
            <Input
              id="review-game-name"
              label="Name"
              value={name}
              disabled={!!busy}
              onChange={e => { setName(e.target.value); setDistinct(false); }}
              helperText="Shown everywhere the game is. Fix capitalisation and punctuation here; the slug stays as it is."
            />

            {/* 2. Duplicates */}
            <div className="flex flex-col gap-2">
              <p className="font-body text-sm font-medium text-neutral-200">Already in the catalogue?</p>
              {candidates.length === 0 ? (
                <p className="font-body text-sm text-neutral-500">No supported game has a similar name.</p>
              ) : (
                <>
                  <div className="flex flex-col divide-y divide-neutral-800 border border-neutral-800 rounded-lg overflow-hidden">
                    {candidates.map(c => (
                      <div key={c.id} className="flex items-center gap-3 px-3 py-2 bg-neutral-900">
                        <Art g={c} size="size-8" />
                        <span className="flex-1 min-w-0 font-body text-sm text-neutral-200 truncate">{c.name}</span>
                        <Button size="xs" variant="outline" color="secondary" disabled={!!busy} onClick={() => setMergeInto(c)}>
                          It&apos;s this one
                        </Button>
                      </div>
                    ))}
                  </div>
                  <Checkbox
                    label="No — this is a different game"
                    checked={distinct}
                    disabled={!!busy}
                    onChange={e => setDistinct(e.target.checked)}
                  />
                </>
              )}
            </div>

            {/* 3 + 4. Art — saved the moment it is picked. */}
            <div className="flex flex-col gap-4">
              <AvatarPicker
                label="Icon"
                currentUrl={target.icon}
                initials={target.name.slice(0, 2).toUpperCase()}
                disabled={busy === 'icon' || busy === 'promote' || busy === 'merge'}
                onChange={onIcon}
              />
              <BannerPicker
                label="Banner"
                currentUrl={target.image}
                hint="Wide artwork or a logo — this fills the event page and the social preview."
                disabled={busy === 'banner' || busy === 'promote' || busy === 'merge'}
                onChange={onBanner}
              />
              {(busy === 'icon' || busy === 'banner') && (
                <p className="font-body text-xs text-neutral-500">Uploading…</p>
              )}
            </div>

            {/* 5. Tables */}
            <Checkbox
              label="Bookable at venue tables"
              helperText="Shows in BattlePlan's game picker when booking a table. Leave off for board and card games."
              checked={tables}
              disabled={!!busy}
              onChange={e => setTables(e.target.checked)}
            />

            {/* The checklist */}
            <ul className="flex flex-col gap-1.5 rounded-lg bg-neutral-900 border border-neutral-800 px-4 py-3">
              <Tick ok={nameOk}>A name</Tick>
              <Tick ok={dupOk}>{candidates.length === 0 ? 'Not already in the catalogue' : 'Confirmed as a different game'}</Tick>
              <Tick ok={iconOk}>An icon</Tick>
              <Tick ok={bannerOk}>A banner</Tick>
            </ul>

            {formErr && <Callout flavour="bad" onDismiss={() => setFormErr(null)}>{formErr}</Callout>}

            <div className="flex items-center justify-end gap-3 pt-1">
              <Button variant="ghost" color="secondary" disabled={!!busy} onClick={close}>
                Close
              </Button>
              <Button color="primary" disabled={!ready} loading={busy === 'promote'} onClick={() => void promote()}>
                Mark as supported
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Merge confirmation ───────────────────────────────────────────── */}
      <Modal open={target !== null && mergeInto !== null} onClose={() => !busy && setMergeInto(null)} className="max-w-sm">
        {target && mergeInto && (
          <div className="flex flex-col gap-3 p-5">
            <div className="flex flex-col gap-1">
              <h2 className="font-heading text-base text-white">Merge into {mergeInto.name}?</h2>
              <p className="font-body text-sm text-neutral-300">
                <span className="text-white">{target.name}</span> is deleted, and
                {usage(target).length > 0
                  ? ` the ${usage(target).join(', ')} that name it point at ${mergeInto.name} instead.`
                  : ` nothing was pointing at it.`}
                {' '}This cannot be undone.
              </p>
            </div>

            {formErr && <p className="font-body text-sm text-red-400">{formErr}</p>}

            <div className="flex items-center gap-3 pt-1">
              <Button variant="ghost" color="secondary" disabled={!!busy} onClick={() => setMergeInto(null)}>
                Cancel
              </Button>
              <Button color="danger" loading={busy === 'merge'} onClick={() => void merge()}>
                Merge
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
