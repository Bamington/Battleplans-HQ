/**
 * GameSystemsPage — every game in the catalogue: rename it, change its art, add
 * one, delete one.
 *
 * Review Games judges what other people added. This is the admin's own way in.
 * Both end at `promote_game`, so a game added here needs what every supported
 * game needs: a name, an icon, a banner and a yes or no about venue tables.
 * Added without the art, it waits in Review Games like any other.
 *
 * Most games' art is bundled with the apps. An upload here covers it, and can be
 * taken away again to get the bundled one back (see lib/gameArt.ts).
 *
 * A game people have used is never simply deleted: everything that names it
 * moves to a game the admin picks (`admin_delete_game`, 20270102100000).
 */

import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { BUNDLED_GAME_BANNERS, BUNDLED_GAME_ICONS, GAME_ICONS, registerGameArt } from '../lib/gameArt';
import { friendlyError } from '../lib/errors';
import { gameNamesAlike, gameUsage, removeGameArt, uploadGameArt, type GameUsage } from '../lib/gameAdmin';
import AddCircle from '../icons/AddCircle';
import AltArrowLeft from '../icons/AltArrowLeft';
import Magnifer from '../icons/Magnifer';
import TrashBinMinimalistic from '../icons/TrashBinMinimalistic';
import Widget2 from '../icons/Widget2';
import AvatarPicker from '../components/AvatarPicker';
import Badge from '../components/Badge';
import BannerPicker from '../components/BannerPicker';
import Button from '../components/Button';
import Callout from '../components/Callout';
import Checkbox from '../components/Checkbox';
import Input from '../components/Input';
import Modal from '../components/Modal';
import Navbar from '../components/Navbar';
import type { Breadcrumb } from '../components/Navbar';
import SearchSelect from '../components/SearchSelect';

const NAME_MAX = 80;

/** One row of `admin_list_games()`. */
interface GameRow extends GameUsage {
  id:                 string;
  name:               string;
  slug:               string;
  icon:               string | null;
  image:              string | null;
  supported:          boolean;
  enabled_battleplan: boolean;
  box_contents:       number;
  factions:           number;
  has_cards:          boolean;
}

/** undefined = untouched, Blob = upload it, null = go back to the bundled one. */
type PendingArt = Blob | null | undefined;

export interface GameSystemsPageProps {
  logo?: React.ReactNode;
  /** Breadcrumb trail. Defaults to Home / Admin Tools / Game Systems. */
  breadcrumbs?: Breadcrumb[];
}

const DEFAULT_CRUMBS: Breadcrumb[] = [
  { label: 'Home',        href: '/app' },
  { label: 'Admin Tools', href: '/app/admin' },
  { label: 'Game Systems' },
];

function GameArt({ game, size = 'size-10' }: { game: GameRow; size?: string }) {
  const src = game.icon ?? GAME_ICONS[game.slug];
  return (
    <span className={`${size} shrink-0 rounded overflow-hidden bg-neutral-700 flex items-center justify-center`}>
      {src
        ? <img src={src} alt="" className="w-full h-full object-cover" />
        : <Widget2 className="w-4 h-4 text-neutral-400" />}
    </span>
  );
}

export default function GameSystemsPage({ logo, breadcrumbs = DEFAULT_CRUMBS }: GameSystemsPageProps) {
  const navigate = useNavigate();

  const [games,   setGames]   = useState<GameRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);
  const [query,   setQuery]   = useState('');
  const [done,    setDone]    = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  async function load(): Promise<GameRow[]> {
    const { data, error } = await supabase.rpc('admin_list_games');
    setLoading(false);
    if (error) { setError(friendlyError(error, 'Couldn’t load the games.')); return []; }
    const rows = (data ?? []) as GameRow[];
    // So the rest of the app shows new art without a refresh.
    registerGameArt(rows);
    setError(null);
    setGames(rows);
    return rows;
  }

  useEffect(() => { void load(); }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? games.filter(g => g.name.toLowerCase().includes(q) || g.slug.includes(q)) : games;
  }, [games, query]);

  // ── Add and edit: one form ─────────────────────────────────────────────────

  const [editing,  setEditing]  = useState<GameRow | 'new' | null>(null);
  const [name,     setName]     = useState('');
  const [icon,     setIcon]     = useState<PendingArt>(undefined);
  const [banner,   setBanner]   = useState<PendingArt>(undefined);
  const [tables,   setTables]   = useState(true);
  const [distinct, setDistinct] = useState(false);
  const [saving,   setSaving]   = useState(false);
  const [formErr,  setFormErr]  = useState<string | null>(null);
  // Remounts the pickers, which hold their own preview of what was chosen.
  const [artKey,   setArtKey]   = useState(0);

  const game = editing === 'new' ? null : editing;

  function open(target: GameRow | 'new') {
    setEditing(target);
    setName(target === 'new' ? '' : target.name);
    setIcon(undefined);
    setBanner(undefined);
    setTables(true);
    setDistinct(false);
    setFormErr(null);
    setDone(null);
    setWarning(null);
    setArtKey(k => k + 1);
  }

  const cleanName = name.trim();
  const similar   = useMemo(
    () => (editing === 'new' && cleanName ? games.filter(g => gameNamesAlike(cleanName, g.name)) : []),
    [editing, cleanName, games],
  );
  const complete = !!icon && !!banner;
  const changed  = !!game && (cleanName !== game.name || icon !== undefined || banner !== undefined);
  const canSave  = !!cleanName && !saving && (editing === 'new' ? similar.length === 0 || distinct : changed);

  async function saveExisting(target: GameRow) {
    const uploaded: string[] = [];
    const art = async (kind: 'icon' | 'banner', pending: PendingArt, current: string | null) => {
      if (pending === undefined) return current;
      if (pending === null) return null;
      const url = await uploadGameArt(target.id, kind, pending);
      uploaded.push(url);
      return url;
    };
    try {
      const newIcon  = await art('icon', icon, target.icon);
      const newImage = await art('banner', banner, target.image);
      const { error } = await supabase.rpc('admin_update_game', {
        game: target.id, new_name: cleanName, new_icon: newIcon, new_image: newImage,
      });
      if (error) throw error;
      // Only once the row points elsewhere, and only the exact files it replaced.
      if (newIcon  !== target.icon)  await removeGameArt(target.icon).catch(() => {});
      if (newImage !== target.image) await removeGameArt(target.image).catch(() => {});
    } catch (e) {
      // Nothing points at these, so they would be orphans.
      await Promise.all(uploaded.map(removeGameArt)).catch(() => {});
      throw e;
    }
  }

  async function save() {
    if (!canSave || !editing) return;
    setSaving(true);
    setFormErr(null);

    if (editing !== 'new') {
      try {
        await saveExisting(editing);
        await load();
        setEditing(null);
        setDone(`${cleanName} saved.`);
      } catch (e) {
        setFormErr(friendlyError(e, 'Couldn’t save the game.'));
      }
      setSaving(false);
      return;
    }

    let id: string | null = null;
    try {
      const added = await supabase.rpc('admin_add_game', { game_name: cleanName });
      if (added.error) throw added.error;
      id = added.data as string;
      const newIcon  = icon   ? await uploadGameArt(id, 'icon',   icon)   : null;
      const newImage = banner ? await uploadGameArt(id, 'banner', banner) : null;
      if (newIcon || newImage) {
        const { error } = await supabase.rpc('admin_update_game', {
          game: id, new_name: cleanName, new_icon: newIcon, new_image: newImage,
        });
        if (error) throw error;
      }
      if (complete) {
        const { error } = await supabase.rpc('promote_game', {
          game: id, new_name: cleanName, playable_at_tables: tables,
        });
        if (error) throw error;
      }
      await load();
      setEditing(null);
      setDone(complete
        ? `${cleanName} is now a supported game.`
        : `${cleanName} was added. It needs an icon and a banner in Review Games before everyone can see it.`);
    } catch (e) {
      const message = friendlyError(e, 'Couldn’t add the game.');
      if (id) {
        // The game exists now, so trying again must not add it twice.
        await load();
        setEditing(null);
        setError(null);
        setDone(null);
        setWarning(`${cleanName} was added but not finished: ${message} Finish it in Review Games.`);
      } else {
        setFormErr(message);
      }
    }
    setSaving(false);
  }

  // ── Delete ─────────────────────────────────────────────────────────────────

  const [deleting, setDeleting] = useState<GameRow | null>(null);
  const [moveTo,   setMoveTo]   = useState('');
  const [busy,     setBusy]     = useState(false);
  const [delErr,   setDelErr]   = useState<string | null>(null);

  function askDelete(target: GameRow) {
    setEditing(null);
    setDeleting(target);
    setMoveTo('');
    setDelErr(null);
  }

  const used       = deleting ? gameUsage(deleting) : [];
  const moveTarget = games.find(g => g.id === moveTo);
  const blocked    = !deleting ? null
    : deleting.slug === 'other' ? 'The apps use this for “no particular game”, so it can’t be deleted.'
    : deleting.has_cards        ? 'This game has BattleCards content written for it, so it can’t be deleted.'
    : null;

  async function confirmDelete() {
    if (!deleting || blocked || (used.length > 0 && !moveTo)) return;
    setBusy(true);
    setDelErr(null);
    const { error } = await supabase.rpc('admin_delete_game', { game: deleting.id, move_to: moveTo || null });
    if (error) { setBusy(false); setDelErr(friendlyError(error, 'Couldn’t delete the game.')); return; }
    await Promise.all([removeGameArt(deleting.icon), removeGameArt(deleting.image)]).catch(() => {});
    await load();
    setBusy(false);
    setDone(moveTarget
      ? `${deleting.name} deleted. Everything that used it is now under ${moveTarget.name}.`
      : `${deleting.name} deleted.`);
    setDeleting(null);
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  const bundledIcon   = game ? BUNDLED_GAME_ICONS[game.slug]   ?? null : null;
  const bundledBanner = game ? BUNDLED_GAME_BANNERS[game.slug] ?? null : null;
  const bannerUrl     = banner === null ? bundledBanner : game?.image ?? bundledBanner;
  const iconCovers    = !!bundledIcon   && (icon   === undefined ? !!game?.icon  : icon   !== null);
  const bannerCovers  = !!bundledBanner && (banner === undefined ? !!game?.image : banner !== null);

  // A saved banner's shape isn't stored, and without it the frame crops a wide
  // logo. So read it off the picture.
  const [bannerShape, setBannerShape] = useState<{ url: string; aspect: number } | null>(null);
  useEffect(() => {
    if (!bannerUrl) return;
    const img = new Image();
    img.onload = () => {
      if (img.naturalHeight) setBannerShape({ url: bannerUrl, aspect: img.naturalWidth / img.naturalHeight });
    };
    img.src = bannerUrl;
    return () => { img.onload = null; };
  }, [bannerUrl]);

  return (
    <div className="min-h-screen flex flex-col bg-neutral-950">
      <Navbar fixed={false} logo={logo} breadcrumbs={breadcrumbs} />

      <div className="flex-1 flex flex-col items-center p-8 pt-10">
        <div className="w-full max-w-2xl flex flex-col gap-6">

          <div className="flex items-center gap-3">
            <h1 className="font-heading text-xl text-white">Game Systems</h1>
            {!loading && !error && (
              <span className="font-body text-sm text-neutral-500">{games.length} games</span>
            )}
            <div className="ml-auto">
              <Button size="sm" leftIcon={<AddCircle className="size-4" />} disabled={loading || !!error} onClick={() => open('new')}>
                Add game
              </Button>
            </div>
          </div>

          {done    && <Callout flavour="good"    onDismiss={() => setDone(null)}>{done}</Callout>}
          {warning && <Callout flavour="warning" onDismiss={() => setWarning(null)}>{warning}</Callout>}

          <Input
            leftIcon={<Magnifer className="w-4 h-4" />}
            placeholder="Search games"
            value={query}
            onChange={e => setQuery(e.target.value)}
            aria-label="Search games"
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
                {query.trim() ? `Nothing matches “${query.trim()}”.` : 'No games yet.'}
              </div>
            )}
            {!loading && !error && shown.map(g => (
              <button
                key={g.id}
                type="button"
                aria-label={`Edit ${g.name}`}
                onClick={() => open(g)}
                className="flex items-center gap-4 px-5 py-3.5 bg-neutral-900 hover:bg-neutral-800 transition-colors text-left focus:outline-none focus-visible:bg-neutral-800"
              >
                <GameArt game={g} />
                <span className="flex-1 min-w-0 flex flex-col">
                  <span className="font-heading text-sm text-white truncate">{g.name}</span>
                  <span className="font-body text-xs text-neutral-500 truncate">
                    {gameUsage(g).join(', ') || 'Not used yet'}
                  </span>
                </span>
                {!g.supported && <Badge color="gray" variant="solid" size="sm">Awaiting review</Badge>}
              </button>
            ))}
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

      {/* ── Add / edit ───────────────────────────────────────────────────── */}
      <Modal open={editing !== null} onClose={() => { if (!saving) setEditing(null); }} className="max-w-lg">
        {editing && (
          <div className="flex flex-col gap-5 p-5">
            <h2 className="font-heading text-base text-white">{game ? 'Edit game' : 'Add a game'}</h2>

            <Input
              id="game-system-name"
              label="Name"
              value={name}
              maxLength={NAME_MAX}
              disabled={saving}
              onChange={e => { setName(e.target.value); setDistinct(false); }}
              helperText={`${name.length} of ${NAME_MAX} characters`}
            />

            {similar.length > 0 && (
              <div className="flex flex-col gap-2">
                <Callout flavour="warning">
                  Already here: {similar.map(g => g.name).join(', ')}.
                </Callout>
                <Checkbox
                  label="This is a different game"
                  checked={distinct}
                  disabled={saving}
                  onChange={e => setDistinct(e.target.checked)}
                />
              </div>
            )}

            <div key={`icon-${artKey}`} className="flex flex-col items-start gap-2">
              <AvatarPicker
                label="Icon"
                currentUrl={icon === null ? bundledIcon : game?.icon ?? bundledIcon}
                initials={cleanName.slice(0, 2).toUpperCase()}
                keepTransparency
                removable={!game}
                disabled={saving}
                onChange={blob => setIcon(blob ?? undefined)}
              />
              {iconCovers && (
                <Button size="xs" variant="ghost" color="secondary" disabled={saving}
                  onClick={() => { setIcon(game?.icon ? null : undefined); setArtKey(k => k + 1); }}>
                  Use the original icon
                </Button>
              )}
            </div>

            <div key={`banner-${artKey}`} className="flex flex-col items-start gap-2 [&>*:first-child]:w-full">
              <BannerPicker
                label="Banner"
                currentUrl={bannerUrl}
                currentAspect={bannerShape?.url === bannerUrl ? bannerShape?.aspect : null}
                hint="Wide artwork or a logo. It fills event pages and link previews."
                removable={!game}
                disabled={saving}
                onChange={value => setBanner(value?.blob ?? undefined)}
              />
              {bannerCovers && (
                <Button size="xs" variant="ghost" color="secondary" disabled={saving}
                  onClick={() => { setBanner(game?.image ? null : undefined); setArtKey(k => k + 1); }}>
                  Use the original banner
                </Button>
              )}
            </div>

            {!game && (
              <>
                <Checkbox
                  label="Bookable at venue tables"
                  helperText="Shows in BattlePlan’s game picker when booking a table."
                  checked={tables}
                  disabled={saving || !complete}
                  onChange={e => setTables(e.target.checked)}
                />
                {!complete && (
                  <p className="font-body text-sm text-neutral-400">
                    Everyone sees the game once it has an icon and a banner. Without both, it waits in Review Games.
                  </p>
                )}
              </>
            )}

            {formErr && <Callout flavour="bad" onDismiss={() => setFormErr(null)}>{formErr}</Callout>}

            <div className="flex items-center gap-3 pt-1">
              {game && (
                <Button variant="ghost" color="danger" disabled={saving}
                  leftIcon={<TrashBinMinimalistic className="size-4" />} onClick={() => askDelete(game)}>
                  Delete
                </Button>
              )}
              <div className="ml-auto flex items-center gap-3">
                <Button variant="ghost" color="secondary" disabled={saving} onClick={() => setEditing(null)}>Cancel</Button>
                <Button disabled={!canSave} loading={saving} onClick={() => void save()}>
                  {game ? 'Save' : 'Add game'}
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Delete ───────────────────────────────────────────────────────── */}
      <Modal open={deleting !== null} onClose={() => { if (!busy) setDeleting(null); }} className="max-w-md">
        {deleting && (
          <div className="flex flex-col gap-4 p-5">
            <div className="flex items-center gap-3">
              <GameArt game={deleting} />
              <h2 className="font-heading text-base text-white">Delete {deleting.name}?</h2>
            </div>

            {blocked ? (
              <p className="font-body text-sm text-neutral-300">{blocked}</p>
            ) : (
              <>
                {used.length > 0 && (
                  <>
                    <p className="font-body text-sm text-neutral-300">
                      People have used this game: {used.join(', ')}. Choose where those go.
                    </p>
                    <SearchSelect
                      label="Move everything to"
                      placeholder="Choose a game"
                      searchPlaceholder="Search games"
                      value={moveTo}
                      onChange={setMoveTo}
                      disabled={busy}
                      options={games
                        .filter(g => g.supported && g.id !== deleting.id)
                        .map(g => ({ value: g.id, label: g.name, icon: <GameArt game={g} size="size-6" /> }))}
                    />
                  </>
                )}
                {deleting.factions > 0 && (
                  <p className="font-body text-sm text-neutral-300">
                    Its {deleting.factions} {deleting.factions === 1 ? 'faction is' : 'factions are'} deleted too
                    {deleting.packs > 0 ? ', and players in its events lose the faction they picked.' : '.'}
                  </p>
                )}
                <p className="font-body text-sm text-neutral-300">This can’t be undone.</p>
              </>
            )}

            {delErr && <Callout flavour="bad" onDismiss={() => setDelErr(null)}>{delErr}</Callout>}

            <div className="flex items-center justify-end gap-3 pt-1">
              <Button variant="ghost" color="secondary" disabled={busy} onClick={() => setDeleting(null)}>
                {blocked ? 'Close' : 'Cancel'}
              </Button>
              {!blocked && (
                <Button color="danger" loading={busy} disabled={busy || (used.length > 0 && !moveTo)} onClick={() => void confirmDelete()}>
                  {used.length > 0 ? 'Move and delete' : 'Delete'}
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
