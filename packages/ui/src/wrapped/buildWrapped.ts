/**
 * buildWrapped.ts — one person's battles, events and minis in, their Wrapped story out:
 * the list of slides, each with the numbers it shows. No React, no Supabase.
 * Tests: apps/battlepack/src/lib/wrapped.test.ts.
 *
 * A slide is left out when there isn't enough data for it, and a chapter when
 * there isn't enough for the chapter. Somebody with no chapter gets null.
 *
 * What is counted:
 *   - Battles use the same functions as BattlePlan's stats page.
 *   - "Painted" is minis YOU painted, including ones painted for somebody else.
 *     Minis a friend painted for you are out. Undated minis can't be placed in
 *     a year, so they are out too, and `undated` says how many.
 *   - The pile, and what you bought, is only minis you own, whoever painted them.
 *   - Rivals come from one-on-one battles. With several opponents, your loss
 *     isn't necessarily a win for any one of them.
 *   - Events count in the year they start. Every sign-up is a seat, except
 *     the waitlist. There is no comparison: BattlePack opened in 2026.
 *   - Slides get posted, so nobody else's full name is ever on one: it is their
 *     username, or "Nathan H." for somebody without an account (publicName).
 */

import {
  gameGroups, locationGroups, opponentGroups, rankMostPlayed, toRecord, winStreak,
  type BattleResult, type StatBattle,
} from '../battles/battleStats';
import type { StoreSlideData } from './buildStoreWrapped';

// ── What goes in ──────────────────────────────────────────────────────────────

export interface WrappedBattle extends StatBattle {
  /** The location's logo, when it has one the user may see. */
  locationLogo: string | null;
  /** `handle` is their username, when they have an account we know of. */
  opponents: { id: string; name: string; handle: string | null; avatarUrl: string | null }[];
  /** Photo URLs, the primary one first. */
  photos: string[];
}

export interface WrappedModel {
  name: string;
  /** Minis in this row. */
  count: number;
  painted: boolean;
  paintedDate: string | null;
  purchaseDate: string | null;
  paintedByMe: boolean;
  paintedForSomeoneElse: boolean;
  favourite: boolean;
  game: { id: string; name: string; slug: string } | null;
  /** A photo of it finished. */
  photo: string | null;
}

/** A BattlePack event they entered, ran, or both. */
export interface WrappedEvent {
  id: string;
  name: string;
  /** The day it started. */
  date: string;
  game: { id: string; name: string; slug: string } | null;
  /** Its own banner, never a game's artwork. */
  banner: string | null;
  entered: boolean;
  hosted: boolean;
  /** Who signed up, by id. Only filled in for events they ran. */
  players: string[];
  /** Null unless it is over and its results are public. */
  finish: { place: number; field: number; record: { won: number; lost: number; drew: number } | null } | null;
}

/** Whose report it is. `name` is only set for a store or club, whose `avatarUrl` is its logo. */
export interface WrappedPerson { handle: string | null; avatarUrl: string | null; name?: string }

export interface WrappedInput {
  year: number;
  person: WrappedPerson;
  /** This year's and the COMPARE_YEARS before it. Others are ignored. */
  battles: WrappedBattle[];
  /** This year's only. */
  events: WrappedEvent[];
  models: WrappedModel[];
  /** Painted minis with no painted date. */
  undated: number;
}

// ── What comes out ────────────────────────────────────────────────────────────

export interface Tally { name: string; count: number; slug?: string }
/** One for each mini in the group, null where there is no photo of it. */
export type MiniPhotos = (string | null)[];
export interface DatedPhoto { url: string; date: string }
/** `opponents` are public names, and empty when nobody was recorded. */
export interface BattlePhoto { url: string; result: BattleResult; opponents: string[] }
export interface PaintedMini { name: string; date: string; photo: string | null; game: { name: string; slug: string } | null }
/** The last three before Summary are a store's. */
export type Chapter = 'Opening' | 'BattlePlan' | 'BattlePack' | 'BattleBench' | 'Tables' | 'Players' | 'Events' | 'Summary';
export type ChapterApp = 'BattlePlan' | 'BattleBench';

export interface CompareRow {
  label: string; before: string; now: string;
  /** Shown in green. Only ever a better win rate: a lower number isn't a loss. */
  better?: boolean;
}

/** A stat on the summary card. `win` is shown in green; `wide` has a row to itself. */
export interface SummaryStat {
  value: string; label: string; icon?: string; win?: boolean; wide?: boolean;
  /** Set on the rival, and only on them. */
  rival?: { avatarUrl: string | null; won: number; lost: number; drew: number };
}

export interface TypeBand { value: number; label: string; tone: 'plan' | 'planDark' | 'planLight' | 'win' | 'pack' | 'packDark' | 'packLight' | 'bench' | 'benchDark' | 'benchLight'; photo: string | null }

export type WrappedSlideData =
  | StoreSlideData
  | { kind: 'cover'; chapter: 'Opening'; person: WrappedPerson; painterOnly: boolean; /** Under the title, instead of the usual. */ line?: string }
  | { kind: 'battles'; chapter: 'BattlePlan'; total: number; byMonth: number[] }
  | { kind: 'top-games'; chapter: 'BattlePlan'; games: Tally[]; different: number; tied: boolean; photo: string | null }
  | { kind: 'home-ground'; chapter: 'BattlePlan'; name: string; logo: string | null; count: number;
      /** Battles that name a location, and whether that is all of them. */
      located: number; everyBattleLocated: boolean; others: (Tally & { logo: string | null })[] }
  | { kind: 'rival'; chapter: 'BattlePlan'; name: string; avatarUrl: string | null; me: WrappedPerson;
      won: number; lost: number; drew: number; /** Oldest first, the latest RIVAL_RESULTS. */ results: BattleResult[] }
  | { kind: 'record'; chapter: 'BattlePlan'; won: number; lost: number; drew: number;
      run: { length: number; fromMonth: number; toMonth: number } | null }
  | { kind: 'battle-photos'; chapter: 'BattlePlan'; photos: BattlePhoto[]; total: number; battles: number }
  | { kind: 'compared'; chapter: ChapterApp; against: number; diff: number;
      years: { year: number; count: number }[]; rows: CompareRow[] }
  | { kind: 'events'; chapter: 'BattlePack'; total: number; games: Tally[]; other: number; photo: string | null }
  | { kind: 'best-finish'; chapter: 'BattlePack'; name: string; game: { name: string; slug: string } | null; photo: string | null;
      person: WrappedPerson } & NonNullable<WrappedEvent['finish']>
  | { kind: 'hosted'; chapter: 'BattlePack' | 'Events'; /** For the store it was held at, which needn't have run it. */ atVenue?: boolean; total: number; seats: number; people: number; byMonth: number[];
      /** The fullest first. Empty when nobody signed up here. */
      fullest: { name: string; players: number; photo: string | null; slug?: string }[] }
  | { kind: 'posters'; chapter: 'BattlePack' | 'Events'; atVenue?: boolean; photos: string[]; total: number }
  | { kind: 'painted'; chapter: 'BattleBench'; total: number; byMonth: number[]; photo: string | null }
  | { kind: 'painted-by-game'; chapter: 'BattleBench'; total: number; games: (Tally & { photos: MiniPhotos })[];
      other: number; otherPhotos: MiniPhotos; tied: boolean }
  | { kind: 'first-last'; chapter: 'BattleBench'; first: PaintedMini; last: PaintedMini }
  | { kind: 'finished-minis'; chapter: 'BattleBench'; photos: DatedPhoto[]; total: number }
  | { kind: 'pile'; chapter: 'BattleBench'; bought: number; painted: number }
  | { kind: 'bought-by-game'; chapter: 'BattleBench'; total: number; games: Tally[]; other: number; tied: boolean }
  | { kind: 'type'; chapter: 'Summary'; person: WrappedPerson; name: string; line: string; bands: TypeBand[] }
  | { kind: 'summary'; chapter: 'Summary'; person: WrappedPerson; type: string;
      plan: SummaryStat[] | null; pack: SummaryStat[] | null; bench: SummaryStat[] | null; photos: string[] };

export interface WrappedStory {
  year: number;
  slides: WrappedSlideData[];
  /** Painted minis left out because they have no painted date. */
  undated: number;
}

// ── How much data each slide needs ────────────────────────────────────────────

/** How many earlier years a comparison goes back. */
export const COMPARE_YEARS = 3;

/** What a year needs before a slide, or a whole chapter, is worth showing. */
export const MIN = {
  battles: 3,
  /** One event is worth a chapter beside another app's, but isn't a report by itself. */
  events: 1,
  eventsAlone: 2,
  /** Third of three isn't a finish to post. */
  field: 4,
  posters: 3,
  painted: 3,
  games: 2,
  homeGround: 3,
  rival: 3,
  battlePhotos: 3,
  miniPhotos: 2,
  /** A run of one is just a win. */
  run: 2,
};

const MAX_PHOTOS = 6;
const RIVAL_RESULTS = 12;
const MAX_BOUGHT_GAMES = 6;

// ── Helpers ───────────────────────────────────────────────────────────────────

export const yearOf = (date: string) => Number(date.slice(0, 4));
/** 0 for January. Read from the text, so no time zone can move it. */
export const monthOf = (date: string) => Number(date.slice(5, 7)) - 1;
const minis = (models: WrappedModel[]) => models.reduce((n, m) => n + (m.count > 0 ? m.count : 1), 0);
const signed = (n: number) => (n > 0 ? `+${n.toLocaleString()}` : n < 0 ? `−${Math.abs(n).toLocaleString()}` : '0');
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "1st", "22nd", "113th". */
export function ordinal(n: number): string {
  const teen = n % 100 > 10 && n % 100 < 14;
  return `${n.toLocaleString()}${(!teen && ['th', 'st', 'nd', 'rd'][n % 10]) || 'th'}`;
}

/** What a slide calls somebody else: "@natehaig", or "Nathan H." without an account. */
export function publicName({ name, handle }: { name: string; handle: string | null }): string {
  if (handle) return `@${handle}`;
  const words = name.trim().split(/\s+/);
  return words.length > 1 ? `${words[0]} ${words[words.length - 1][0].toUpperCase()}.` : words[0];
}

export function byMonth<T>(items: T[], date: (item: T) => string, size: (item: T) => number): number[] {
  const months = Array<number>(12).fill(0);
  for (const item of items) months[monthOf(date(item))] += size(item);
  return months;
}

const oldestFirst = (a: StatBattle, b: StatBattle) => a.date_played.localeCompare(b.date_played) || a.id - b.id;

/** "October", or null when two months share the top spot. */
function singleBestMonth(months: number[]): string | null {
  const best = Math.max(...months);
  return months.filter(n => n === best).length === 1 ? MONTHS[months.indexOf(best)] : null;
}

/** The latest earlier year with anything in it, and every year since the first one. */
function comparison(year: number, countIn: (y: number) => number) {
  const window = Array.from({ length: COMPARE_YEARS + 1 }, (_, i) => year - COMPARE_YEARS + i)
    .map(y => ({ year: y, count: countIn(y) }));
  const against = window.filter(y => y.year < year && y.count > 0).pop();
  if (!against) return null;
  const first = window.findIndex(y => y.count > 0);
  return { against: against.year, before: against.count, years: window.slice(first) };
}

// ── The BattlePlan chapter ────────────────────────────────────────────────────

/** Up to six photos: one from each battle, newest first, then their others. */
function pickBattlePhotos(battles: WrappedBattle[]): BattlePhoto[] {
  const withPhotos = [...battles].sort(oldestFirst).reverse().filter(b => b.photos.length);
  const of = (b: WrappedBattle, urls: string[]) => urls.map(url => ({ url, result: b.result, opponents: b.opponents.map(publicName) }));
  return [...withPhotos.flatMap(b => of(b, b.photos.slice(0, 1))), ...withPhotos.flatMap(b => of(b, b.photos.slice(1)))].slice(0, MAX_PHOTOS);
}

function planChapter(input: WrappedInput) {
  const inYear = (y: number) => input.battles.filter(b => yearOf(b.date_played) === y);
  const battles = inYear(input.year).sort(oldestFirst);
  if (battles.length < MIN.battles) return null;

  const slides: WrappedSlideData[] = [];
  const chapter = 'BattlePlan' as const;
  const tally = (g: { name: string; played: number; slug?: string }): Tally => ({ name: g.name, count: g.played, slug: g.slug });

  slides.push({ kind: 'battles', chapter, total: battles.length, byMonth: byMonth(battles, b => b.date_played, () => 1) });

  const games = rankMostPlayed(gameGroups(battles));
  if (games.length >= MIN.games) {
    const ofTopGame = battles.filter(b => b.game?.id === games[0].key);
    slides.push({
      kind: 'top-games', chapter, games: games.slice(0, 5).map(tally), different: games.length,
      tied: games[0].played === games[1].played,
      photo: pickBattlePhotos(ofTopGame)[0]?.url ?? null,
    });
  }

  const located = battles.filter(b => b.location_name?.trim());
  const places = rankMostPlayed(locationGroups(battles));
  const logoOf = (name: string) => located.find(b => b.location_name!.trim() === name && b.locationLogo)?.locationLogo ?? null;
  const home = places[0]?.played >= MIN.homeGround ? places[0] : null;
  if (home) {
    slides.push({
      kind: 'home-ground', chapter, name: home.name, logo: logoOf(home.name), count: home.played,
      located: located.length, everyBattleLocated: located.length === battles.length,
      others: places.slice(1, 4).map(p => ({ ...tally(p), logo: logoOf(p.name) })),
    });
  }

  const duels = battles.filter(b => b.opponents.length === 1);
  const topRival = rankMostPlayed(opponentGroups(duels))[0];
  const rival = topRival?.played >= MIN.rival ? topRival : null;
  const rivalPerson = rival && duels.find(b => b.opponents[0].id === rival.key)!.opponents[0];
  const rivalStat = rival && rivalPerson && {
    name: publicName(rivalPerson), avatarUrl: rivalPerson.avatarUrl, won: rival.won, lost: rival.lost, drew: rival.drew,
  };
  if (rival && rivalStat) {
    slides.push({
      kind: 'rival', chapter, ...rivalStat, me: input.person,
      results: duels.filter(b => b.opponents[0].id === rival.key).map(b => b.result).slice(-RIVAL_RESULTS),
    });
  }

  const record = toRecord(battles);
  const streak = winStreak(battles);
  slides.push({
    kind: 'record', chapter, won: record.won, lost: record.lost, drew: record.drew,
    run: streak.longest >= MIN.run
      ? { length: streak.longest, fromMonth: monthOf(streak.longestFrom!), toMonth: monthOf(streak.longestTo!) }
      : null,
  });

  const photos = pickBattlePhotos(battles);
  if (photos.length >= MIN.battlePhotos) {
    slides.push({
      kind: 'battle-photos', chapter, photos,
      total: battles.reduce((n, b) => n + b.photos.length, 0),
      battles: battles.filter(b => b.photos.length).length,
    });
  }

  const past = comparison(input.year, y => inYear(y).length);
  if (past) {
    const before = inYear(past.against);
    const rate = (r: { winRate: number }) => Math.round(r.winRate * 100);
    const rateBefore = rate(toRecord(before)), rateNow = rate(record);
    const rows: CompareRow[] = [
      { label: 'Win rate', before: `${rateBefore}%`, now: `${rateNow}%`, better: rateNow > rateBefore },
      { label: 'Different games', before: String(gameGroups(before).length), now: String(games.length) },
    ];
    const placesBefore = locationGroups(before).length;
    if (placesBefore || places.length) rows.push({ label: 'Locations', before: String(placesBefore), now: String(places.length) });
    slides.push({ kind: 'compared', chapter, against: past.against, diff: battles.length - past.before, years: past.years, rows });
  }

  return { slides, battles, record, streak, games, home, rival: rivalStat, photos: photos.map(p => p.url), up: past ? battles.length - past.before : 0 };
}

// ── The BattlePack chapter ────────────────────────────────────────────────────

const MAX_EVENT_GAMES = 4;
const MAX_POSTERS = 10;

export function packChapter(input: WrappedInput) {
  const events = input.events.filter(e => yearOf(e.date) === input.year).sort((a, b) => a.date.localeCompare(b.date));
  const entered = events.filter(e => e.entered), hosted = events.filter(e => e.hosted);
  if (events.length < MIN.events) return null;

  const slides: WrappedSlideData[] = [];
  const chapter = 'BattlePack' as const;
  const gamesOf = (list: WrappedEvent[]): Tally[] => {
    const games = new Map<string, Tally>();
    for (const { game } of list) {
      if (!game) continue;
      const tally = games.get(game.id) ?? { name: game.name, slug: game.slug, count: 0 };
      tally.count += 1;
      games.set(game.id, tally);
    }
    return [...games.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  };
  const latestBanner = (list: WrappedEvent[]) => [...list].reverse().find(e => e.banner)?.banner ?? null;

  if (entered.length) {
    const games = gamesOf(entered).slice(0, MAX_EVENT_GAMES);
    slides.push({
      kind: 'events', chapter, total: entered.length, games,
      other: entered.length - games.reduce((n, g) => n + g.count, 0), photo: latestBanner(entered),
    });
  }

  // The highest place; between two of those, the one with more people to beat.
  const [best] = entered.filter(e => e.finish && e.finish.field >= MIN.field)
    .sort((a, b) => a.finish!.place - b.finish!.place || b.finish!.field - a.finish!.field);
  if (best) {
    slides.push({
      kind: 'best-finish', chapter, name: best.name, game: best.game && { name: best.game.name, slug: best.game.slug },
      photo: best.banner, person: input.person, ...best.finish!,
    });
  }

  const seats = hosted.reduce((n, e) => n + e.players.length, 0);
  if (hosted.length) {
    slides.push({
      kind: 'hosted', chapter, total: hosted.length, seats, people: new Set(hosted.flatMap(e => e.players)).size,
      byMonth: byMonth(hosted, e => e.date, () => 1),
      fullest: [...hosted].filter(e => e.players.length).sort((a, b) => b.players.length - a.players.length).slice(0, 4)
        .map(e => ({ name: e.name, players: e.players.length, photo: e.banner, slug: e.game?.slug })),
    });
  }

  // Events that share a banner get one poster between them.
  const posters = [...new Set(hosted.flatMap(e => e.banner ?? []))];
  if (posters.length >= MIN.posters) {
    slides.push({ kind: 'posters', chapter, photos: posters.slice(-MAX_POSTERS), total: hosted.length });
  }

  const photos = [...new Set([...events].reverse().flatMap(e => e.banner ?? []))].slice(0, MAX_PHOTOS);
  return { slides, events, entered: entered.length, hosted: hosted.length, seats, best: best?.finish ?? null, hostedGames: gamesOf(hosted), photos };
}

// ── The BattleBench chapter ───────────────────────────────────────────────────

/**
 * The first and last things finished, or null when everything was finished on
 * one day. Of several on the same day, one with a photo wins, then a favourite.
 */
function firstAndLast(painted: WrappedModel[]): { first: PaintedMini; last: PaintedMini } | null {
  const dates = painted.map(m => m.paintedDate!).sort();
  const [from, to] = [dates[0], dates[dates.length - 1]];
  if (from === to) return null;
  const pick = (date: string): PaintedMini => {
    const [m] = painted.filter(p => p.paintedDate === date)
      .sort((a, b) => Number(!!b.photo) - Number(!!a.photo) || Number(b.favourite) - Number(a.favourite));
    return { name: m.name, date, photo: m.photo, game: m.game && { name: m.game.name, slug: m.game.slug } };
  };
  return { first: pick(from), last: pick(to) };
}

function benchChapter(input: WrappedInput) {
  const paintedIn = (y: number) => input.models.filter(m => m.painted && m.paintedDate && yearOf(m.paintedDate) === y);
  const mineIn = (y: number) => paintedIn(y).filter(m => m.paintedByMe);
  const boughtIn = (y: number) => input.models.filter(m => !m.paintedForSomeoneElse && m.purchaseDate && yearOf(m.purchaseDate) === y);
  const pileIn = (y: number) => ({
    bought: minis(boughtIn(y)),
    painted: minis(paintedIn(y).filter(m => !m.paintedForSomeoneElse)),
  });
  const gamesOf = (models: WrappedModel[]): Tally[] => {
    const games = new Map<string, Tally>();
    for (const m of models) {
      if (!m.game) continue;
      const game = games.get(m.game.id) ?? { name: m.game.name, slug: m.game.slug, count: 0 };
      game.count += minis([m]);
      games.set(m.game.id, game);
    }
    return [...games.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  };
  const monthsOf = (models: WrappedModel[]) => byMonth(models, m => m.paintedDate!, m => minis([m]));

  const painted = mineIn(input.year);
  const total = minis(painted);
  if (total < MIN.painted) return null;

  const slides: WrappedSlideData[] = [];
  const chapter = 'BattleBench' as const;
  const months = monthsOf(painted);
  // Favourites first, then the most recently finished. A set stays one photo.
  const dated = new Map<string, DatedPhoto>();
  for (const m of [...painted].sort((a, b) => Number(b.favourite) - Number(a.favourite) || b.paintedDate!.localeCompare(a.paintedDate!))) {
    if (m.photo && !dated.has(m.photo)) dated.set(m.photo, { url: m.photo, date: m.paintedDate! });
  }
  const best = [...dated.values()].slice(0, MAX_PHOTOS);
  const photos = best.map(p => p.url);

  slides.push({ kind: 'painted', chapter, total, byMonth: months, photo: photos[0] ?? null });

  const games = gamesOf(painted);
  if (games.length >= MIN.games) {
    const shown = games.slice(0, 4);
    // Every mini in a set gets the set's one photo. Ones without go last.
    const photosOf = (models: WrappedModel[]): MiniPhotos =>
      models.flatMap(m => Array<string | null>(minis([m])).fill(m.photo)).sort((a, b) => Number(!a) - Number(!b));
    const isShown = (m: WrappedModel) => shown.some(g => g.name === m.game?.name);
    slides.push({
      kind: 'painted-by-game', chapter, total,
      games: shown.map(g => ({ ...g, photos: photosOf(painted.filter(m => m.game?.name === g.name)) })),
      other: total - shown.reduce((n, g) => n + g.count, 0),
      otherPhotos: photosOf(painted.filter(m => !isShown(m))),
      tied: games[0].count === games[1].count,
    });
  }

  const ends = firstAndLast(painted);
  if (ends) slides.push({ kind: 'first-last', chapter, ...ends });

  if (photos.length >= MIN.miniPhotos) slides.push({ kind: 'finished-minis', chapter, photos: best, total });

  const pile = pileIn(input.year);
  if (pile.bought && pile.painted) slides.push({ kind: 'pile', chapter, ...pile });

  const boughtGames = gamesOf(boughtIn(input.year));
  if (boughtGames.length >= MIN.games) {
    const shown = boughtGames.slice(0, MAX_BOUGHT_GAMES);
    slides.push({
      kind: 'bought-by-game', chapter, total: pile.bought, games: shown,
      other: pile.bought - shown.reduce((n, g) => n + g.count, 0),
      tied: boughtGames[0].count === boughtGames[1].count,
    });
  }

  const past = comparison(input.year, y => minis(mineIn(y)));
  if (past) {
    const before = mineIn(past.against);
    const pileBefore = pileIn(past.against);
    const rows: CompareRow[] = [
      { label: 'Best month', before: Math.max(...monthsOf(before)).toLocaleString(), now: Math.max(...months).toLocaleString() },
      { label: 'Games painted for', before: String(gamesOf(before).length), now: String(games.length) },
    ];
    // Without purchase dates in both years the change would only be "painted".
    if (pile.bought && pileBefore.bought) {
      rows.push({ label: 'Pile of opportunity', before: signed(pileBefore.bought - pileBefore.painted), now: signed(pile.bought - pile.painted) });
    }
    slides.push({ kind: 'compared', chapter, against: past.against, diff: total - past.before, years: past.years, rows });
  }

  return { slides, total, months, games, photos, pile, up: past ? total - past.before : 0 };
}

// ── The ending ────────────────────────────────────────────────────────────────

type Plan = NonNullable<ReturnType<typeof planChapter>>;
type Pack = NonNullable<ReturnType<typeof packChapter>>;
type Bench = NonNullable<ReturnType<typeof benchChapter>>;
export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

function playerType(plan: Plan | null, pack: Pack | null, bench: Bench | null): { name: string; line: string } {
  // Running events outranks the rest: it is the rarest thing anyone does here.
  if (pack?.hosted) return plan && bench
    ? { name: 'The Warlord', line: 'You play it, you paint it, and when there’s nothing on, you run it yourself.' }
    : { name: 'The Organiser', line: 'Everyone else waits for something to be on. You put it on.' };
  if (plan && bench) return { name: 'The Veteran', line: 'You paint it, then you put it on the table. The way it’s meant to be done.' };
  if (plan) {
    const { battles, games, record } = plan;
    if (games.length === 1) return { name: 'The Loyalist', line: `Every battle this year was ${games[0].name}. You know what you like.` };
    if (battles.length >= 10 && record.winRate >= 0.6) return { name: 'The Conqueror', line: 'You turn up, you win, you shake hands, and then you do it all again.' };
    if (games.length >= 5) return { name: 'The Adventurer', line: `${games.length} different games in one year. If it has dice, you’re in.` };
    return { name: 'The Regular', line: 'You turned up, set up and rolled. That’s what keeps the tables full.' };
  }
  if (!bench) return { name: 'The Contender', line: `${pack!.entered} events in one year. If there’s a sign-up sheet, you’re on it.` };
  const { total, games } = bench;
  if (games.length === 1) return { name: 'The Specialist', line: `Every mini you finished was for ${games[0].name}. That’s focus.` };
  if (total >= 50) return { name: 'The Production Line', line: `${total.toLocaleString()} minis in one year. Your brushes deserve a holiday.` };
  return { name: 'The Artisan', line: 'One mini at a time, until the shelf is full.' };
}

/** Leaves out any that would only repeat the one above: one game, one month. */
function typeBands(plan: Plan | null, pack: Pack | null, bench: Bench | null): TypeBand[] {
  // With two apps or more, one band for each.
  if ([plan, pack, bench].filter(Boolean).length > 1) return ([
    plan && { value: plan.battles.length, label: 'battles played', tone: 'plan', photo: plan.photos[0] ?? null },
    pack && (pack.hosted
      ? { value: pack.hosted, label: plural(pack.hosted, 'event run', 'events run'), tone: 'pack', photo: pack.photos[0] ?? null }
      : { value: pack.entered, label: plural(pack.entered, 'event entered', 'events entered'), tone: 'pack', photo: pack.photos[0] ?? null }),
    bench && { value: bench.total, label: 'minis painted', tone: 'bench', photo: bench.photos[0] ?? null },
  ] as (TypeBand | null)[]).filter((b): b is TypeBand => !!b);
  if (pack) return ([
    { value: pack.entered, label: plural(pack.entered, 'event entered', 'events entered'), tone: 'pack', photo: pack.photos[0] ?? null },
    { value: pack.hosted, label: plural(pack.hosted, 'event run', 'events run'), tone: 'packDark', photo: pack.photos[1] ?? null },
    { value: pack.seats, label: plural(pack.seats, 'seat filled', 'seats filled'), tone: 'packLight', photo: pack.photos[2] ?? null },
    { value: !pack.seats && pack.hostedGames.length > 1 ? pack.hostedGames.length : 0, label: 'games on the bill', tone: 'packLight', photo: pack.photos[2] ?? null },
  ] satisfies TypeBand[]).filter(b => b.value > 0);
  if (plan) return [
    { value: plan.battles.length, label: 'battles played', tone: 'plan', photo: plan.photos[0] ?? null },
    { value: plan.record.won, label: plural(plan.record.won, 'battle won', 'battles won'), tone: 'win', photo: plan.photos[1] ?? null },
    { value: plan.games.length > 1 ? plan.games.length : 0, label: 'different games', tone: 'planDark', photo: plan.photos[2] ?? null },
  ].filter(b => b.value > 0) as TypeBand[];
  return [
    { value: bench!.total, label: 'minis painted', tone: 'bench', photo: bench!.photos[0] ?? null },
    { value: Math.max(...bench!.months) < bench!.total ? Math.max(...bench!.months) : 0, label: 'in your best month', tone: 'benchLight', photo: bench!.photos[1] ?? null },
    { value: bench!.games.length > 1 ? bench!.games.length : 0, label: 'games painted for', tone: 'benchDark', photo: bench!.photos[2] ?? null },
  ].filter(b => b.value > 0) as TypeBand[];
}

const upBy = (n: number) => (n > 0 ? `, up ${n.toLocaleString()}` : '');

/** The first four beside another chapter, all of them when it has the card to itself. */
function planStats({ battles, record, streak, games, home, rival, up }: Plan, alone: boolean): SummaryStat[] {
  const stats: (SummaryStat | false | null | undefined)[] = [
    { value: battles.length.toLocaleString(), label: `battles${upBy(up)}` },
    record.won > 0 && { value: `${record.won} ${plural(record.won, 'win', 'wins')}`, label: streak.longest >= MIN.run ? `${streak.longest} in a row` : `${Math.round(record.winRate * 100)}% win rate`, win: true },
    games[0] && { value: games[0].name, label: 'most played', icon: games[0].slug, wide: true },
    rival && { value: rival.name, label: 'biggest rival', rival, wide: true },
    home && { value: home.name, label: 'home ground' },
    games.length > 1 && { value: String(games.length), label: 'different games' },
  ];
  const shown = stats.filter((s): s is SummaryStat => !!s);
  return alone ? shown : shown.slice(0, 4);
}

/** The first is always a count, because the card shows it largest. */
function packStats({ entered, hosted, seats, best, hostedGames }: Pack): SummaryStat[] {
  const stats: (SummaryStat | false | null | undefined)[] = [
    entered > 0 && { value: String(entered), label: plural(entered, 'event entered', 'events entered') },
    hosted > 0 && (entered
      ? { value: `${hosted} ${plural(hosted, 'event', 'events')}`, label: 'run by me' }
      : { value: String(hosted), label: plural(hosted, 'event run', 'events run') }),
    best && { value: `${ordinal(best.place)} of ${best.field.toLocaleString()}`, label: 'best finish' },
    seats > 0 && { value: `${seats.toLocaleString()} ${plural(seats, 'seat', 'seats')}`, label: 'filled' },
    // Said another way for somebody whose events had no sign-ups here.
    !seats && hostedGames.length > 1 && { value: `${hostedGames.length} games`, label: 'on the bill' },
  ];
  return stats.filter((s): s is SummaryStat => !!s);
}

function benchStats({ total, months, games, up }: Bench, alone: boolean): SummaryStat[] {
  const most = Math.max(...months).toLocaleString();
  const bestMonth = singleBestMonth(months);
  const stats: (SummaryStat | false | null | undefined)[] = [
    { value: total.toLocaleString(), label: `minis${upBy(up)}` },
    bestMonth
      ? { value: bestMonth, label: `most painted (${most})` }
      : { value: most, label: 'most painted in a month' },
    games[0] && { value: games[0].name, label: 'most painted game', icon: games[0].slug, wide: true },
    alone && games.length > 1 && { value: String(games.length), label: 'games painted for' },
  ];
  return stats.filter((s): s is SummaryStat => !!s);
}

// ── The story ─────────────────────────────────────────────────────────────────

export function buildWrapped(input: WrappedInput): WrappedStory | null {
  const plan = planChapter(input);
  const bench = benchChapter(input);
  const events = packChapter(input);
  const pack = plan || bench || (events && events.events.length >= MIN.eventsAlone) ? events : null;
  if (!plan && !pack && !bench) return null;

  const { person, year, undated } = input;
  const type = playerType(plan, pack, bench);
  // Finished minis lead, then battle photos, then event banners. All three
  // chapters fill the card by themselves.
  const photos = [...(bench?.photos ?? []), ...(plan?.photos ?? []), ...(pack?.photos ?? [])].slice(0, 3);

  return {
    year,
    undated,
    slides: [
      { kind: 'cover', chapter: 'Opening', person, painterOnly: !plan && !pack },
      ...(plan?.slides ?? []),
      ...(pack?.slides ?? []),
      ...(bench?.slides ?? []),
      { kind: 'type', chapter: 'Summary', person, ...type, bands: typeBands(plan, pack, bench) },
      {
        kind: 'summary', chapter: 'Summary', person, type: type.name,
        plan: plan && planStats(plan, !bench && !pack),
        pack: pack && packStats(pack),
        bench: bench && benchStats(bench, !plan && !pack),
        photos: photos.length === 3 && !(plan && pack && bench) ? photos : [],
      },
    ],
  };
}

/** Whether a slide names or pictures somebody other than its owner. */
export const showsSomeoneElse = (slide: WrappedSlideData) =>
  slide.kind === 'rival' || slide.kind === 'store-regulars' || (slide.kind === 'battle-photos' && slide.photos.some(p => p.opponents.length > 0))
  || (slide.kind === 'summary' && !!slide.plan?.some(s => s.rival));
