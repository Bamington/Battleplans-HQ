/**
 * GameScoringPage.tsx — which scoring ruleset each game uses by default.
 *
 * A RULESET is how a match is scored: the outcomes a result can be, what each
 * is worth, what a bye scores, whether game points are recorded. Three exist
 * today — Win 3 · Draw 1 · Loss 0, the plain win–loss record, and Age of
 * Sigmar's major and minor wins — and they are rows in `scoring_rulesets`
 * rather than a constant in BattlePack, so a game can point at one as its
 * DEFAULT. Marvel: Crisis Protocol uses the standard scheme; Warhammer 40,000
 * ranks on record; Age of Sigmar wants major/minor. The pack editor offers
 * the game's default first and starts a Matches event from it.
 *
 * This page sets that pointer, one Select per supported game, through
 * `set_game_default_ruleset` — `games` has no client UPDATE path and should
 * not grow one for a single column. The rulesets themselves are listed with
 * their name, their summary and the numbers inside them, but not edited here:
 * three rows are edited by SQL until there are enough to deserve a form.
 *
 * A pack's `scoring_scheme` is a COPY of the ruleset it started from. Changing
 * a game's default, or a ruleset's numbers, never re-scores an event.
 *
 * Shared, like Game Factions: the catalogue is platform-wide. Mounted by
 * BattlePack today, because that is the app that scores matches.
 */

import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { GAME_ICONS, registerGameArt } from '../lib/gameArt';
import AltArrowLeft from '../icons/AltArrowLeft';
import Magnifer from '../icons/Magnifer';
import Trophy from '../icons/Trophy';
import Widget2 from '../icons/Widget2';
import Badge from '../components/Badge';
import Button from '../components/Button';
import Callout from '../components/Callout';
import Input from '../components/Input';
import Navbar from '../components/Navbar';
import Select from '../components/Select';
import type { Breadcrumb } from '../components/Navbar';
import { friendlyError } from '../lib/errors';

// ── Types ────────────────────────────────────────────────────────────────────

/** A supported game, as the catalogue view returns it. */
interface GameRow {
  id:                 string;
  name:               string;
  slug:               string;
  icon:               string | null;
  image:              string | null;
  default_ruleset_id: string | null;
}

/** The parts of a scheme this page reads back to the admin. */
interface SchemeShape {
  outcomes:    { key: string; label: string; points: number; opposite: string; min_margin?: number | null }[];
  bye?:        { outcome?: string | null; game_points?: number | null } | null;
  game_points?: 'none' | 'vp';
}

/** One row of `scoring_rulesets`. */
interface RulesetRow {
  id:         string;
  slug:       string;
  name:       string;
  summary:    string;
  scheme:     SchemeShape;
  sort_order: number;
}

export interface GameScoringPageProps {
  logo?: React.ReactNode;
  /** Breadcrumb trail. Defaults to Home / Admin Tools / Game Scoring. */
  breadcrumbs?: Breadcrumb[];
}

const DEFAULT_CRUMBS: Breadcrumb[] = [
  { label: 'Home',         href: '/app' },
  { label: 'Admin Tools',  href: '/app/admin' },
  { label: 'Game Scoring' },
];

/** "Win 3 · Draw 1 · Loss 0 · bye counts as a win" — the numbers, in one line. */
function describe(scheme: SchemeShape): string {
  const parts = scheme.outcomes.map(o => {
    const margin = o.min_margin != null ? ` (by ${o.min_margin}+)` : '';
    return `${o.label} ${o.points}${margin}`;
  });
  const bye = scheme.bye?.outcome
    ? scheme.outcomes.find(o => o.key === scheme.bye?.outcome)?.label ?? scheme.bye.outcome
    : null;
  return [
    parts.join(' · '),
    bye ? `bye counts as a ${bye.toLowerCase()}` : 'no bye result',
    scheme.game_points === 'vp' ? 'game points recorded' : 'no game points',
  ].join(' — ');
}

// ── Page ─────────────────────────────────────────────────────────────────────

export default function GameScoringPage({ logo, breadcrumbs = DEFAULT_CRUMBS }: GameScoringPageProps) {
  const navigate = useNavigate();

  const [games,    setGames]    = useState<GameRow[]>([]);
  const [rulesets, setRulesets] = useState<RulesetRow[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState<string | null>(null);
  const [query,    setQuery]    = useState('');
  /** The game whose default is being written, so its Select waits. */
  const [busy,     setBusy]     = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    const [supported, rules] = await Promise.all([
      supabase.from('game_catalogue').select('id, name, slug, icon, image, default_ruleset_id').eq('supported', true).order('name'),
      supabase.from('scoring_rulesets').select('id, slug, name, summary, scheme, sort_order').order('sort_order').order('name'),
    ]);
    if (supported.error) { setError(friendlyError(supported.error)); setLoading(false); return; }
    if (rules.error)     { setError(friendlyError(rules.error));     setLoading(false); return; }
    const rows = (supported.data ?? []) as GameRow[];
    registerGameArt(rows);
    setGames(rows);
    setRulesets((rules.data ?? []) as RulesetRow[]);
    setLoading(false);
  }

  useEffect(() => { void load(); }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return games;
    return games.filter(g => g.name.toLowerCase().includes(q) || g.slug.includes(q));
  }, [games, query]);

  /** How many games point at each ruleset. */
  const uses = useMemo(() => {
    const tally: Record<string, number> = {};
    for (const g of games) if (g.default_ruleset_id) tally[g.default_ruleset_id] = (tally[g.default_ruleset_id] ?? 0) + 1;
    return tally;
  }, [games]);

  const options = useMemo(
    () => [{ value: '', label: 'No default' }, ...rulesets.map(r => ({ value: r.id, label: r.name }))],
    [rulesets],
  );

  /**
   * Write the default, then show what the database has. Optimistic so the
   * Select does not snap back while the round trip runs; a refusal reloads.
   */
  async function setDefault(game: GameRow, rulesetId: string) {
    const next = rulesetId || null;
    if (next === game.default_ruleset_id) return;
    setBusy(game.id);
    setError(null);
    setGames(gs => gs.map(g => (g.id === game.id ? { ...g, default_ruleset_id: next } : g)));
    const { error: e } = await supabase.rpc('set_game_default_ruleset', { game: game.id, ruleset: next });
    if (e) {
      setError(friendlyError(e));
      await load();
    }
    setBusy(null);
  }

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
            <Trophy className="size-6 text-primary-400 shrink-0" />
            <h1 className="font-heading text-xl text-white">Game Scoring</h1>
            {!loading && (
              <span className="font-body text-sm text-neutral-500 ml-auto">
                {games.filter(g => g.default_ruleset_id).length} of {games.length} games have a default
              </span>
            )}
          </div>

          <p className="font-body text-sm text-neutral-400 -mt-2">
            How a match is scored in each game, by default. An organiser running
            an event in the game sees this ruleset first and starts from it when
            they switch the event to Matches; they can still pick another or
            change any number. Changing a default never re-scores an event.
          </p>

          {error && <Callout flavour="bad" onDismiss={() => setError(null)}>{error}</Callout>}

          <section className="flex flex-col gap-2" aria-labelledby="rulesets-heading">
            <h2 id="rulesets-heading" className="font-heading text-sm text-white">Rulesets</h2>
            <div className="flex flex-col divide-y divide-neutral-800 border border-neutral-800 rounded-xl overflow-hidden">
              {loading && (
                <div className="px-5 py-6 text-center font-body text-sm text-neutral-500">Loading…</div>
              )}
              {!loading && rulesets.length === 0 && (
                <div className="px-5 py-6 text-center font-body text-sm text-neutral-500">No rulesets yet.</div>
              )}
              {!loading && rulesets.map(r => {
                const n = uses[r.id] ?? 0;
                return (
                  <div key={r.id} className="flex flex-col gap-1 px-5 py-3.5 bg-neutral-900">
                    <div className="flex items-center gap-3">
                      <span className="flex-1 min-w-0 font-heading text-sm text-white truncate">{r.name}</span>
                      {n > 0
                        ? <Badge color="success" variant="solid" size="sm">Default for {n} {n === 1 ? 'game' : 'games'}</Badge>
                        : <Badge color="gray" variant="solid" size="sm">Not a default</Badge>}
                    </div>
                    {r.summary && <p className="font-body text-sm text-neutral-400">{r.summary}</p>}
                    <p className="font-body text-xs text-neutral-500">{describe(r.scheme)}</p>
                  </div>
                );
              })}
            </div>
            <p className="font-body text-xs text-neutral-500">
              Rulesets are edited in the database for now. Ask for a new one rather than bending an existing one to fit.
            </p>
          </section>

          <section className="flex flex-col gap-3" aria-labelledby="games-heading">
            <h2 id="games-heading" className="font-heading text-sm text-white">Games</h2>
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
              {!loading && shown.length === 0 && (
                <div className="px-5 py-8 text-center font-body text-sm text-neutral-500">
                  {query.trim() ? `Nothing matches “${query.trim()}”.` : 'No supported games.'}
                </div>
              )}
              {!loading && shown.map(g => (
                <div key={g.id} className="flex items-center gap-4 px-5 py-3 bg-neutral-900">
                  <Art g={g} />
                  <span className="flex-1 min-w-0 font-heading text-sm text-white truncate">{g.name}</span>
                  <div className="w-52 shrink-0">
                    <Select
                      size="sm"
                      aria-label={`Default ruleset for ${g.name}`}
                      options={options}
                      value={g.default_ruleset_id ?? ''}
                      disabled={busy === g.id || rulesets.length === 0}
                      onChange={e => void setDefault(g, e.target.value)}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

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
    </div>
  );
}
