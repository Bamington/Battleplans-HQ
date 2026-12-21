/**
 * PackBoard.tsx — the event on the wall
 *
 * battlepack.app/<slug>/board: the page for the TV or projector in the room.
 * Which table everyone is on this round, and where everyone stands, in type a
 * room reads from six metres. Dark, full-bleed, nothing to click: it refreshes
 * itself and turns its own pages. The organiser opens it once on the venue
 * laptop and does not touch it again.
 *
 * It is NOT a second public page. It reads `battlepack_by_slug` exactly as
 * PublicPack does, so it shows what any reader may see and nothing more: with
 * "Show pairings and standings on the event page" off, the board says so and
 * shows nothing. No switch of its own — a board on a wall is the most public
 * thing an event does, and if the organiser is happy to project it they are
 * happy for the page to show it.
 *
 * Pages: Pairings for the live round — the latest with a match on the board,
 * or `?round=N` — then Standings, then Team standings. A page with more rows
 * than fit splits into screens, N rows each with N from the viewport height,
 * and the board steps through every screen in turn, DWELL_MS each. When the
 * live round is fully confirmed the lull between rounds is when people want to
 * know where they stand, so Standings leads; otherwise Pairings does.
 * `?view=pairings|standings|teams` pins one page.
 *
 * Nothing scrolls and nothing shrinks below readable — projected text that
 * moves cannot be read; a screen that turns can.
 *
 * Keys, for the laptop it runs on: ← → step, Space pauses, F fullscreen. The
 * cursor hides after IDLE_MS still.
 *
 * Polling, not realtime: one public RPC every POLL_MS, the same read the event
 * page makes once. A failed poll keeps the last good data and the "Updated"
 * time stops advancing, so a dead Wi-Fi is visible without a modal in the
 * room's face.
 */

import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  SITE, TIEBREAKERS, bracketLabel, bracketStage, byTable, getPublicPack, labelFor, outcomeLabel, publicUrl,
  schemeTiebreakers, scoringRounds, standings, teamStandings, tiebreakValue,
} from '../lib/packs';
import type { PublicMatch, PublicPack, Scheme, ScoringRound, Standing, Tiebreaker } from '../lib/packs';
import { TEXTURE_CLASS, textureLayerStyle, themeColorVars } from '../lib/themes';
import { useThemeCatalogue } from '../lib/themeCatalogue';

/** How long a screen stays up before the board turns. */
const DWELL_MS = 15_000;
/** How often the board re-reads the event. */
const POLL_MS = 20_000;
/** How long the mouse must sit still before the cursor hides. */
const IDLE_MS = 3_000;

type View = 'pairings' | 'standings' | 'teams';
const VIEWS: View[] = ['pairings', 'standings', 'teams'];

type Row =
  | { kind: 'match'; m: PublicMatch; done: boolean }
  | { kind: 'standing'; rank: number | null; s: Standing; team: string | null }
  | { kind: 'team'; name: string; total: number };

/** One screenful. A page with more rows than fit is several of these. */
interface Screen {
  view: View;
  /** The heading's second line — "Round 3 · Pairings · Quarter-finals". */
  title: string;
  /** Which screen of its page this is, for "2 / 3" when there are several. */
  index: number;
  count: number;
  rows: Row[];
}

/** Everything the screens need that is not a row: the scheme and its first tiebreaker. */
interface Board {
  screens: Screen[];
  scheme: Scheme | null;
  tiebreak: Tiebreaker | null;
  /** Labels that are walk-ins' names, drawn without the `@`. */
  guests: Set<string>;
}

/** Integers plain, decimals trimmed — the same shape packBody uses. */
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, ''));

/**
 * The row type, from the room's screen: a 27th of its height, or a 34th of its
 * width when that is less so a 4:3 projector does not cut names short. A 1080p
 * screen gets 40px, 1024×768 gets 28px — the same share of the picture.
 */
const fontFor = (width: number, height: number) => Math.round(Math.min(height / 27, width / 34));
/** How many rows of that type fit in the body: never fewer than five nor more than twelve. */
const rowsFor = (bodyPx: number, fontPx: number) => Math.max(5, Math.min(12, Math.floor(bodyPx / (fontPx * 1.8))));

/**
 * Turn the public read into screens.
 *
 * Standings has a header row, so it fits one row fewer a screen. Dropped
 * players sit last, unranked — or not at all when the organiser has
 * `dropped_public` off; the board is always a reader.
 */
function buildBoard(data: PublicPack, perScreen: number, pinView: View | null, pinRound: number | null): Board {
  const pack     = data.pack!;
  const rounds   = scoringRounds(pack, data.segments ?? [], data.schedule ?? []);
  const scheme   = pack.scoring_scheme;
  const matches  = data.matches ?? [];
  const scores   = data.scores ?? [];
  const teams    = pack.team_mode !== 'none' ? (data.teams ?? []) : [];
  const teamName = (id: string | null) => (id ? teams.find(t => t.id === id)?.name ?? null : null);

  // The live round: pinned by ?round=N (in play order), else the latest with
  // a match on the board. Pair Round 4 and the board moves to it on its next
  // read; until then it shows Round 3's results.
  let live: ScoringRound | null = null;
  if (pinRound != null && rounds[pinRound - 1]) live = rounds[pinRound - 1];
  else for (let i = rounds.length - 1; i >= 0; i--) {
    if (matches.some(m => m.round_id === rounds[i].id)) { live = rounds[i]; break; }
  }
  const liveMatches = live ? matches.filter(m => m.round_id === live!.id).sort(byTable) : [];
  const done = (m: PublicMatch) => m.status === 'confirmed' && !!m.outcome_a;
  const settled = liveMatches.length > 0 && liveMatches.every(done);

  const pages: { view: View; title: string; rows: Row[]; per: number }[] = [];
  if (live && liveMatches.length > 0) {
    const st = bracketStage(pack, rounds, live.id);
    pages.push({
      view: 'pairings',
      title: `${live.label} · Pairings${st ? ` · ${bracketLabel(st.size)}` : ''}`,
      rows: liveMatches.map(m => ({ kind: 'match', m, done: done(m) })),
      per: perScreen,
    });
  }
  if (scores.length > 0) {
    const rows       = standings(scores, scheme ? matches : undefined, scheme);
    const droppedSet = new Set(data.dropped ?? []);
    const active     = rows.filter(r => !droppedSet.has(r.handle));
    const dropped    = pack.dropped_public ? rows.filter(r => droppedSet.has(r.handle)) : [];
    pages.push({
      view: 'standings',
      title: 'Standings',
      rows: [
        ...active.map((s, i): Row => ({ kind: 'standing', rank: i + 1, s, team: teamName(s.team_id) })),
        ...dropped.map((s): Row => ({ kind: 'standing', rank: null, s, team: teamName(s.team_id) })),
      ],
      per: Math.max(1, perScreen - 1),
    });
    if (teams.length > 0) {
      pages.push({
        view: 'teams',
        title: 'Team standings',
        rows: teamStandings(rows, teams).map(ts => ({ kind: 'team', name: teamName(ts.team_id) ?? 'Team', total: ts.total })),
        per: perScreen,
      });
    }
  }
  // Between rounds — every live match confirmed — the standings are what the
  // room is waiting for, so they go first.
  if (settled && pages[0]?.view === 'pairings') pages.push(pages.shift()!);

  const chosen  = pinView ? pages.filter(p => p.view === pinView) : pages;
  const screens = chosen.flatMap(p => {
    // Split evenly: twelve rows over two screens is six and six, not nine
    // and three.
    const count = Math.max(1, Math.ceil(p.rows.length / p.per));
    const per   = Math.max(1, Math.ceil(p.rows.length / count));
    return Array.from({ length: count }, (_, i): Screen => ({
      view: p.view, title: p.title, index: i, count, rows: p.rows.slice(i * per, (i + 1) * per),
    }));
  });
  return { screens, scheme, tiebreak: scheme ? schemeTiebreakers(scheme)[0] ?? null : null, guests: new Set(data.guests ?? []) };
}

export default function PackBoard() {
  useThemeCatalogue();
  const { slug = '' } = useParams();
  const [params] = useSearchParams();
  const pinView  = VIEWS.find(v => v === params.get('view')) ?? null;
  const pinRound = Math.floor(Number(params.get('round'))) || null;

  // ── The read, repeated ─────────────────────────────────────────────────
  const [data, setData]           = useState<PublicPack | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [offline, setOffline]     = useState(false);

  useEffect(() => {
    let dead = false;
    const read = async () => {
      const d = await getPublicPack(slug);
      if (dead) return;
      // `unknown` is both "no such pack" and "the read failed" — getPublicPack
      // swallows errors. Once we have shown a pack, keep showing it and say
      // the board is behind; a withdrawn pack comes back as its own state.
      setData(prev => (d.state === 'unknown' && prev?.state === 'published' ? prev : d));
      if (d.state === 'published') { setUpdatedAt(new Date()); setOffline(false); }
      else if (d.state === 'unknown') setOffline(true);
    };
    void read();
    const t = setInterval(read, POLL_MS);
    return () => { dead = true; clearInterval(t); };
  }, [slug]);

  const pack = data?.state === 'published' ? data.pack ?? null : null;
  useEffect(() => {
    if (pack) document.title = `${pack.name} · Board`;
  }, [pack]);

  // ── The room's screen ──────────────────────────────────────────────────
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  /** The body's share of the height; the type; how many rows of it a screen holds. */
  const bodyPx    = size.h * 0.68;
  const fontPx    = fontFor(size.w, size.h);
  const perScreen = rowsFor(bodyPx, fontPx);

  const board = useMemo(
    () => (data && pack && pack.scores_public ? buildBoard(data, perScreen, pinView, pinRound) : null),
    [data, pack, perScreen, pinView, pinRound],
  );
  const screens = board?.screens ?? [];

  // ── The cycle ──────────────────────────────────────────────────────────
  const [at, setAt]         = useState(0);
  const [paused, setPaused] = useState(false);
  const cur = screens.length > 0 ? screens[Math.min(at, screens.length - 1)] : null;
  const step = (d: number) => setAt(i => (screens.length === 0 ? 0 : (((i + d) % screens.length) + screens.length) % screens.length));

  useEffect(() => {
    if (paused || screens.length < 2) return;
    const t = setTimeout(() => setAt(i => (i + 1) % screens.length), DWELL_MS);
    return () => clearTimeout(t);
  }, [at, paused, screens.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') { step(1); e.preventDefault(); }
      else if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); }
      else if (e.key === ' ') { setPaused(p => !p); e.preventDefault(); }
      else if (e.key === 'f' || e.key === 'F') {
        if (document.fullscreenElement) void document.exitFullscreen?.();
        else void document.documentElement.requestFullscreen?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // step closes over screens.length through setAt's updater, so this is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screens.length]);

  // ── The idle cursor ────────────────────────────────────────────────────
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let t = setTimeout(() => setIdle(true), IDLE_MS);
    const onMove = () => { setIdle(false); clearTimeout(t); t = setTimeout(() => setIdle(true), IDLE_MS); };
    window.addEventListener('mousemove', onMove);
    return () => { clearTimeout(t); window.removeEventListener('mousemove', onMove); };
  }, []);

  // ── The QR code, for a player without the link ─────────────────────────
  const displaySlug = data?.display_slug ?? slug;
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    if (!pack) return;
    let dead = false;
    // Dark modules on a white tile: every phone camera reads that; some
    // refuse the inverse.
    QRCode.toDataURL(publicUrl(displaySlug), { margin: 1, width: 360, errorCorrectionLevel: 'M', color: { dark: '#030712', light: '#ffffff' } })
      .then(url => { if (!dead) setQr(url); })
      .catch(() => { if (!dead) setQr(null); });
    return () => { dead = true; };
  }, [pack, displaySlug]);

  // ── Drawing ────────────────────────────────────────────────────────────
  const hhmm = updatedAt ? updatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null;
  const status = [
    hhmm ? `Updated ${hhmm}` : null,
    offline ? 'Not updating' : null,
    paused ? 'Paused' : null,
  ].filter(Boolean).join(' · ');

  /** The subtitle: the screen's title, with its place in the page when the page is several screens. */
  const subtitle = cur ? `${cur.title}${cur.count > 1 ? ` · ${cur.index + 1} / ${cur.count}` : ''}` : '';

  let body: ReactNode;
  if (!data) {
    body = null;
  } else if (!pack) {
    body = <Notice title="Nothing to show" text="There is no published event at this address." />;
  } else if (!pack.scores_public) {
    body = <Notice text="The organiser has not published the standings." />;
  } else if (!cur) {
    body = <Notice text={pinView ? 'Nothing on the board for that page yet.' : 'Nothing on the board yet.'} />;
  } else {
    body = <Rows screen={cur} board={board!} fontPx={fontPx} rowPx={bodyPx / perScreen} />;
  }

  const boardTexture = textureLayerStyle(pack?.theme);

  return (
    // The event's colour and texture, as on its page (lib/themes.ts).
    <div
      className={`fixed inset-0 isolate bg-gray-950 text-white flex flex-col overflow-hidden select-none px-[4vw] pt-[3vh] pb-[2vh]${idle ? ' cursor-none' : ''}`}
      style={themeColorVars(pack?.theme_color)}
    >
      {boardTexture && (
        <div aria-hidden="true" className={`${TEXTURE_CLASS} pointer-events-none absolute inset-0 -z-10`} style={boardTexture} />
      )}
      <style>{`@keyframes board-dwell { from { width: 0 } to { width: 100% } }`}</style>

      <header className="shrink-0 flex items-end justify-between gap-[3vw]">
        <div className="min-w-0">
          <h1 className="font-heading leading-none truncate" style={{ fontSize: 'clamp(28px, 5vh, 72px)' }}>
            {pack?.name ?? ''}
          </h1>
          {subtitle && (
            <p className="font-body text-gray-400 mt-[1vh] truncate" style={{ fontSize: 'clamp(16px, 2.8vh, 40px)' }}>{subtitle}</p>
          )}
        </div>
        {status && (
          <p className="font-body text-gray-500 shrink-0 tabular-nums" style={{ fontSize: 'clamp(13px, 1.8vh, 26px)' }}>{status}</p>
        )}
      </header>

      <main className="flex-1 min-h-0 flex flex-col justify-center mt-[2vh]">
        {body}
      </main>

      <footer className="shrink-0 flex items-end justify-between gap-[3vw] mt-[1vh]">
        <p className="font-body text-gray-500 tabular-nums truncate" style={{ fontSize: 'clamp(13px, 2vh, 28px)' }}>
          {pack ? <>{SITE}/<span className="text-gray-300">{displaySlug}</span></> : null}
        </p>
        {qr && (
          <img
            src={qr}
            alt="QR code for the event page"
            className="shrink-0 rounded-md bg-white"
            style={{ width: 'clamp(64px, 13vh, 200px)', height: 'clamp(64px, 13vh, 200px)' }}
          />
        )}
      </footer>

      {screens.length > 1 && (
        <div className="absolute left-0 right-0 bottom-0 h-[0.6vh] bg-gray-900" aria-hidden="true">
          <div
            key={at}
            className="h-full bg-primary-500"
            style={{ animation: `board-dwell ${DWELL_MS}ms linear forwards`, animationPlayState: paused ? 'paused' : 'running' }}
          />
        </div>
      )}
    </div>
  );
}

/** A sentence in the middle of the screen, for when there is nothing else to put there. */
function Notice({ title, text }: { title?: string; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center text-center gap-[2vh]">
      {title && <p className="font-heading leading-none" style={{ fontSize: 'clamp(28px, 6vh, 80px)' }}>{title}</p>}
      <p className="font-body text-gray-400" style={{ fontSize: 'clamp(18px, 3.2vh, 44px)' }}>{text}</p>
    </div>
  );
}

/**
 * One screen's rows. The grid has exactly as many rows as the screen, each at
 * most half again the standard row, centred: a full screen fills the height,
 * a short one spreads a little and sits in the middle rather than leaving
 * blank slots under it. The standings screen spends its first row on column
 * headings.
 */
function Rows({ screen, board, fontPx, rowPx }: { screen: Screen; board: Board; fontPx: number; rowPx: number }) {
  const { scheme, tiebreak, guests } = board;
  const vp = scheme?.game_points === 'vp';
  const small = Math.round(fontPx * 0.6);
  const tb = tiebreak ? TIEBREAKERS.find(x => x.key === tiebreak) ?? null : null;
  /** "2–0–1" in the scheme's own order. */
  const record = (rec: Record<string, number> | undefined) => (scheme ? scheme.outcomes.map(o => rec?.[o.key] ?? 0).join('–') : '');
  const result = (outcome: string | null, gp: number | null) =>
    `${outcomeLabel(scheme, outcome)}${vp && gp != null ? ` · ${fmt(gp)}` : ''}`;

  const standingCols = `${fontPx * 1.6}px minmax(0, 1fr)${scheme ? ' auto' : ''} auto${tb ? ' auto' : ''}`;
  const n = screen.rows.length + (screen.view === 'standings' ? 1 : 0);

  return (
    <ol
      className="grid items-center font-body tabular-nums"
      style={{ gridTemplateRows: `repeat(${n}, minmax(0, 1fr))`, maxHeight: n * rowPx * 1.5, height: '100%', fontSize: fontPx }}
    >
      {screen.view === 'standings' && (
        <li className="grid items-center gap-[2vw] uppercase tracking-[0.08em] text-gray-500 border-b border-gray-800"
            style={{ gridTemplateColumns: standingCols, fontSize: small }}>
          <span>#</span>
          <span>Player</span>
          {scheme && <span className="text-right">Record</span>}
          <span className="text-right">Total</span>
          {tb && <span className="text-right" title={tb.label}>{tb.short}</span>}
        </li>
      )}
      {screen.rows.map((row, i) => {
        if (row.kind === 'match') {
          const { m, done } = row;
          return (
            <li key={m.id} className="grid items-center gap-[2vw] border-b border-gray-900"
                style={{ gridTemplateColumns: `${fontPx * 4.2}px minmax(0, 1fr) auto minmax(0, 1fr)` }}>
              <span className="text-gray-500 truncate">{m.table_label ?? ''}</span>
              <span className="min-w-0 flex items-baseline gap-[1vw] justify-end text-right">
                {done && <span className="text-primary-400 shrink-0" style={{ fontSize: small }}>{result(m.outcome_a, m.game_points_a)}</span>}
                <span className="truncate">{labelFor(m.a, guests)}</span>
              </span>
              <span className="text-gray-600" style={{ fontSize: small }}>vs</span>
              <span className="min-w-0 flex items-baseline gap-[1vw]">
                {m.b ? (
                  <>
                    <span className="truncate">{labelFor(m.b, guests)}</span>
                    {done && <span className="text-primary-400 shrink-0" style={{ fontSize: small }}>{result(m.outcome_b, m.game_points_b)}</span>}
                  </>
                ) : (
                  <span className="italic text-gray-500">Bye</span>
                )}
              </span>
            </li>
          );
        }
        if (row.kind === 'standing') {
          const { s, rank, team } = row;
          const out = rank == null;
          return (
            <li key={s.handle} className={`grid items-center gap-[2vw] border-b border-gray-900${out ? ' text-gray-600' : ''}`}
                style={{ gridTemplateColumns: standingCols }}>
              <span className="text-gray-500">{out ? '–' : rank}</span>
              <span className="min-w-0 flex items-baseline gap-[1vw]">
                <span className="truncate">{labelFor(s.handle, guests)}</span>
                {team && <span className="text-gray-500 truncate" style={{ fontSize: small }}>{team}</span>}
                {out && <span className="text-gray-600 uppercase tracking-[0.08em] shrink-0" style={{ fontSize: small }}>Dropped</span>}
              </span>
              {scheme && <span className={`text-right ${out ? '' : 'text-gray-300'}`}>{record(s.record)}</span>}
              <span className={`text-right font-medium ${out ? '' : 'text-white'}`}>{fmt(s.total)}</span>
              {tb && <span className="text-right text-gray-500">{tb.key === 'sos' ? tiebreakValue(s, tb.key).toFixed(2) : fmt(tiebreakValue(s, tb.key))}</span>}
            </li>
          );
        }
        return (
          <li key={`${row.name}-${i}`} className="grid items-center gap-[2vw] border-b border-gray-900" style={{ gridTemplateColumns: 'minmax(0, 1fr) auto' }}>
            <span className="font-heading truncate">{row.name}</span>
            <span className="text-right font-medium">{fmt(row.total)}</span>
          </li>
        );
      })}
    </ol>
  );
}
