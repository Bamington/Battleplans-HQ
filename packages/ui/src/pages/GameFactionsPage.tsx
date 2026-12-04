/**
 * GameFactionsPage.tsx — the faction lists behind every game.
 *
 * A FACTION is a fact about a game, not about an event: "Space Marines" means
 * the same thing at every Warhammer 40,000 tournament ever run. So the lists
 * live on `game_factions`, keyed to a game and shared by every pack that uses
 * it, and this is the one place a platform admin tidies them. Teams — "Blue
 * Team", "Forces of Good" — are the other thing, belong to one event, and are
 * edited inside that event.
 *
 * Two ways a name gets on a list. Admins seed and curate here. Organisers may
 * ADD one from their event through `add_game_faction` — a missing army should
 * not stop a sign-up — and that is all they may do, which is why rename,
 * reorder and delete are admin-only policies and only appear on this page. An
 * organiser's addition lands at the bottom, where it can be spotted and tidied.
 *
 * Deleting is kept deliberately plain: `battlepack_participants.faction_id`
 * is ON DELETE SET NULL, so removing a faction clears it from anyone who had
 * picked it and nothing else breaks. The row says so before the bin is pressed.
 *
 * Shared, like Review Games: the catalogue is platform-wide. Mounted by
 * BattlePack today, because that is the app that asks players for a faction.
 */

import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { GAME_ICONS, registerGameArt } from '../lib/gameArt';
import AddCircle from '../icons/AddCircle';
import AltArrowLeft from '../icons/AltArrowLeft';
import Magnifer from '../icons/Magnifer';
import Shield from '../icons/Shield';
import Widget2 from '../icons/Widget2';
import Badge from '../components/Badge';
import Button from '../components/Button';
import Callout from '../components/Callout';
import EditableListItem from '../components/EditableListItem';
import Input from '../components/Input';
import Navbar from '../components/Navbar';
import type { Breadcrumb } from '../components/Navbar';
import { friendlyError } from '../lib/errors';

// ── Types ────────────────────────────────────────────────────────────────────

/** A supported game, as the catalogue view returns it. */
interface GameRow {
  id:    string;
  name:  string;
  slug:  string;
  icon:  string | null;
  image: string | null;
}

/** One row of `game_factions`. */
interface FactionRow {
  id:         string;
  game_id:    string;
  name:       string;
  sort_order: number;
  created_by: string | null;
}

export interface GameFactionsPageProps {
  logo?: React.ReactNode;
  /** Breadcrumb trail. Defaults to Home / Admin Tools / Game Factions. */
  breadcrumbs?: Breadcrumb[];
}

const DEFAULT_CRUMBS: Breadcrumb[] = [
  { label: 'Home',          href: '/app' },
  { label: 'Admin Tools',   href: '/app/admin' },
  { label: 'Game Factions' },
];

// ── Page ─────────────────────────────────────────────────────────────────────

export default function GameFactionsPage({ logo, breadcrumbs = DEFAULT_CRUMBS }: GameFactionsPageProps) {
  const navigate = useNavigate();

  const [games,    setGames]    = useState<GameRow[]>([]);
  const [counts,   setCounts]   = useState<Record<string, number>>({});
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState<string | null>(null);
  const [query,    setQuery]    = useState('');
  const [selected, setSelected] = useState<GameRow | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    const [supported, factions] = await Promise.all([
      supabase.from('game_catalogue').select('id, name, slug, icon, image').eq('supported', true).order('name'),
      supabase.from('game_factions').select('game_id'),
    ]);
    if (supported.error) { setError(friendlyError(supported.error)); setLoading(false); return; }
    if (factions.error)  { setError(friendlyError(factions.error));  setLoading(false); return; }
    const rows = (supported.data ?? []) as GameRow[];
    registerGameArt(rows);
    const tally: Record<string, number> = {};
    for (const f of (factions.data ?? []) as { game_id: string }[]) tally[f.game_id] = (tally[f.game_id] ?? 0) + 1;
    setGames(rows);
    setCounts(tally);
    setLoading(false);
  }

  useEffect(() => { void load(); }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return games;
    return games.filter(g => g.name.toLowerCase().includes(q) || g.slug.includes(q));
  }, [games, query]);

  const Art = ({ g }: { g: GameRow }) => {
    const src = GAME_ICONS[g.slug] ?? g.icon;
    return (
      <span className="size-10 shrink-0 rounded overflow-hidden bg-neutral-700 flex items-center justify-center">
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
            <Shield className="size-6 text-primary-400 shrink-0" />
            <h1 className="font-heading text-xl text-white">Game Factions</h1>
            {!loading && !selected && (
              <span className="font-body text-sm text-neutral-500 ml-auto">
                {games.filter(g => (counts[g.id] ?? 0) > 0).length} of {games.length} games have a list
              </span>
            )}
          </div>

          {selected ? (
            <FactionEditor
              game={selected}
              onBack={() => { setSelected(null); void load(); }}
            />
          ) : (
            <>
              <p className="font-body text-sm text-neutral-400 -mt-2">
                The armies, factions or affiliations players pick from when they
                sign up for an event in each game. A game with no list asks
                nobody anything. Organisers can add a missing faction from their
                event; it lands at the bottom of the list for tidying here.
              </p>

              <Input
                leftIcon={<Magnifer className="w-4 h-4" />}
                placeholder="Search supported games"
                value={query}
                onChange={e => setQuery(e.target.value)}
                aria-label="Search supported games"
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
                    {query.trim() ? `Nothing matches “${query.trim()}”.` : 'No supported games.'}
                  </div>
                )}
                {!loading && !error && shown.map(g => {
                  const n = counts[g.id] ?? 0;
                  return (
                    <div
                      key={g.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Edit factions for ${g.name}`}
                      onClick={() => setSelected(g)}
                      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(g); } }}
                      className="flex items-center gap-4 px-5 py-3.5 bg-neutral-900 hover:bg-neutral-800 transition-colors cursor-pointer focus:outline-none focus-visible:bg-neutral-800"
                    >
                      <Art g={g} />
                      <span className="flex-1 min-w-0 font-heading text-sm text-white truncate">{g.name}</span>
                      {n > 0
                        ? <Badge color="success" variant="solid" size="sm">{n} {n === 1 ? 'faction' : 'factions'}</Badge>
                        : <Badge color="gray" variant="solid" size="sm">No list</Badge>}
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
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── One game's list ──────────────────────────────────────────────────────────

/**
 * The editor for one game. Reads the rows itself and re-reads after every
 * write, because the database decides what a write changed — a rename to a
 * name already on the list is refused by the unique index, and the list
 * should show what is actually there rather than what was typed.
 */
function FactionEditor({ game, onBack }: { game: GameRow; onBack: () => void }) {
  const [rows,    setRows]    = useState<FactionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy,    setBusy]    = useState(false);
  const [error,   setError]   = useState<string | null>(null);
  const [newName, setNewName] = useState('');

  async function reload() {
    const { data, error: e } = await supabase
      .from('game_factions')
      .select('id, game_id, name, sort_order, created_by')
      .eq('game_id', game.id)
      .order('sort_order')
      .order('name');
    if (e) { setError(friendlyError(e)); return; }
    setRows((data ?? []) as FactionRow[]);
  }

  useEffect(() => {
    setLoading(true);
    void reload().finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.id]);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
      await reload();
    } catch (e) {
      setError(friendlyError(e, 'Could not save the list.'));
    } finally {
      setBusy(false);
    }
  }

  const add = () => {
    const name = newName.trim();
    if (!name) return;
    return run(async () => {
      const { data, error: e } = await supabase.rpc('add_game_faction', { game: game.id, faction_name: name });
      if (e) throw e;
      // The RPC hands back the existing row on a repeat name rather than
      // failing, so an organiser mid-sign-up is never stopped; here an admin
      // typing a name already on the list should be told, not left guessing.
      if (rows.some(r => r.id === data)) throw new Error(`“${name}” is already on the list.`);
      setNewName('');
    });
  };

  const rename = (row: FactionRow, name: string) =>
    run(async () => {
      const { error: e } = await supabase.from('game_factions').update({ name }).eq('id', row.id);
      if (e) throw new Error(e.code === '23505' ? `“${name}” is already on the list.` : friendlyError(e));
    });

  const remove = (row: FactionRow) =>
    run(async () => {
      const { error: e } = await supabase.from('game_factions').delete().eq('id', row.id);
      if (e) throw e;
    });

  const move = (index: number, delta: -1 | 1) => {
    const next = [...rows];
    const [row] = next.splice(index, 1);
    next.splice(index + delta, 0, row);
    return run(async () => {
      // Renumber from zero; only rows whose number changed are written.
      const writes = next
        .map((r, i) => ({ r, i }))
        .filter(({ r, i }) => r.sort_order !== i)
        .map(({ r, i }) => supabase.from('game_factions').update({ sort_order: i }).eq('id', r.id));
      for (const w of writes) {
        const { error: e } = await w;
        if (e) throw e;
      }
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <Button
          size="sm"
          variant="ghost"
          color="secondary"
          aria-label="Back to all games"
          onClick={onBack}
        >
          <AltArrowLeft className="size-4" />
        </Button>
        <span className="size-10 shrink-0 rounded overflow-hidden bg-neutral-700 flex items-center justify-center">
          {(GAME_ICONS[game.slug] ?? game.icon)
            ? <img src={GAME_ICONS[game.slug] ?? game.icon ?? undefined} alt="" className="w-full h-full object-cover" />
            : <Widget2 className="w-4 h-4 text-neutral-400" />}
        </span>
        <div className="flex-1 min-w-0 flex flex-col">
          <span className="font-heading text-base text-white truncate">{game.name}</span>
          <span className="font-body text-xs text-neutral-500">
            {loading ? 'Loading…' : rows.length === 0 ? 'No list yet' : `${rows.length} ${rows.length === 1 ? 'faction' : 'factions'}`}
          </span>
        </div>
      </div>

      <p className="font-body text-sm text-neutral-400">
        Players see this list in this order when they sign up. Removing a
        faction clears it from anyone who had picked it; their place at the
        event is untouched.
      </p>

      {error && <Callout flavour="bad" onDismiss={() => setError(null)}>{error}</Callout>}

      <div className="flex flex-col gap-2">
        {rows.map((row, i) => (
          <FactionItem
            key={row.id}
            row={row}
            index={i}
            count={rows.length}
            disabled={busy}
            onMove={delta => void move(i, delta)}
            onRemove={() => void remove(row)}
            onRename={name => void rename(row, name)}
          />
        ))}

        <div className="flex items-end gap-1.5">
          <div className="flex-1 min-w-0">
            <Input
              id="game-faction-new"
              label={rows.length > 0 ? 'Add another faction' : 'Add a faction'}
              placeholder="e.g. Space Marines"
              value={newName}
              disabled={busy || loading}
              onChange={e => setNewName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void add(); } }}
            />
          </div>
          <Button size="sm" disabled={busy || loading || !newName.trim()} onClick={() => void add()}>
            <AddCircle className="w-4 h-4" /> Add
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * One faction. The name IS the header, so a list of thirty stays thirty lines
 * tall; it saves on blur, and a cleared field snaps back rather than saving
 * an empty name the database would refuse anyway. `created_by` is not shown:
 * an admin adding from here goes through the same function an organiser does,
 * so the column cannot tell the two apart.
 */
function FactionItem({ row, index, count, disabled, onMove, onRemove, onRename }: {
  row: FactionRow;
  index: number;
  count: number;
  disabled: boolean;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
  onRename: (name: string) => void;
}) {
  const [name, setName] = useState(row.name);
  useEffect(() => { setName(row.name); }, [row.name]);

  const save = () => {
    const next = name.trim();
    if (!next) { setName(row.name); return; }
    if (next !== row.name) onRename(next);
  };

  return (
    <EditableListItem
      index={index}
      count={count}
      disabled={disabled}
      onMove={onMove}
      onRemove={onRemove}
      removeLabel={`Remove ${row.name}`}
      header={
        <Input
          size="sm"
          aria-label={`Name of faction ${index + 1}`}
          value={name}
          disabled={disabled}
          onChange={e => setName(e.target.value)}
          onBlur={save}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }}
        />
      }
    />
  );
}
