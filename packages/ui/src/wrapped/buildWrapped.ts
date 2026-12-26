/**
 * buildWrapped.ts — one person's battles and minis in, their Wrapped story out:
 * the list of slides, each with the numbers it shows. No React, no Supabase.
 * Tests: apps/battlepack/src/lib/wrapped.test.ts.
 *
 * A slide is left out when there isn't enough data for it, and a chapter when
 * there isn't enough for the chapter. Somebody with neither chapter gets null.
 *
 * What is counted:
 *   - Battles use the same functions as BattlePlan's stats page.
 *   - "Painted" is minis YOU painted, including ones painted for somebody else.
 *     Minis a friend painted for you are out. Undated minis can't be placed in
 *     a year, so they are out too, and `undated` says how many.
 *   - The pile of shame is only minis you own, whoever painted them.
 *   - Rivals come from one-on-one battles. With several opponents, your loss
 *     isn't necessarily a win for any one of them.
 */

import {
  gameGroups, locationGroups, opponentGroups, rankMostPlayed, toRecord, winStreak,
  type BattleResult, type StatBattle,
} from '../battles/battleStats';

// ── What goes in ──────────────────────────────────────────────────────────────

export interface WrappedBattle extends StatBattle {
  /** The location's logo, when it has one the user may see. */
  locationLogo: string | null;
  opponents: { id: string; name: string; avatarUrl: string | null }[];
  /** Photo URLs, the primary one first. */
  photos: string[];
}

export interface WrappedModel {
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

export interface WrappedPerson { handle: string | null; avatarUrl: string | null }

export interface WrappedInput {
  year: number;
  person: WrappedPerson;
  /** This year's and the COMPARE_YEARS before it. Others are ignored. */
  battles: WrappedBattle[];
  models: WrappedModel[];
  /** Painted minis with no painted date. */
  undated: number;
}

// ── What comes out ────────────────────────────────────────────────────────────

export interface Tally { name: string; count: number; slug?: string }
export type Chapter = 'Opening' | 'BattlePlan' | 'BattleBench' | 'Summary';
export type ChapterApp = 'BattlePlan' | 'BattleBench';

export interface CompareRow {
  label: string; before: string; now: string;
  /** Shown in green. Only ever a better win rate: a lower number isn't a loss. */
  better?: boolean;
}

/** A stat on the summary card. `win` is shown in green. */
export interface SummaryStat { value: string; label: string; icon?: string; win?: boolean; rival?: boolean; avatarUrl?: string | null }

export interface TypeBand { value: number; label: string; tone: 'plan' | 'planDark' | 'win' | 'bench' | 'benchDark' | 'benchLight'; photo: string | null }

export type WrappedSlideData =
  | { kind: 'cover'; chapter: 'Opening'; person: WrappedPerson; painterOnly: boolean }
  | { kind: 'battles'; chapter: 'BattlePlan'; total: number; byMonth: number[] }
  | { kind: 'top-games'; chapter: 'BattlePlan'; games: Tally[]; different: number; tied: boolean; photo: string | null }
  | { kind: 'home-ground'; chapter: 'BattlePlan'; name: string; logo: string | null; count: number;
      /** Battles that name a location, and whether that is all of them. */
      located: number; everyBattleLocated: boolean; others: (Tally & { logo: string | null })[] }
  | { kind: 'rival'; chapter: 'BattlePlan'; name: string; avatarUrl: string | null; me: WrappedPerson;
      won: number; lost: number; drew: number; /** Oldest first, the latest RIVAL_RESULTS. */ results: BattleResult[] }
  | { kind: 'record'; chapter: 'BattlePlan'; won: number; lost: number; drew: number;
      run: { length: number; fromMonth: number; toMonth: number } | null }
  | { kind: 'battle-photos'; chapter: 'BattlePlan'; photos: string[]; total: number; battles: number }
  | { kind: 'compared'; chapter: ChapterApp; against: number; diff: number;
      years: { year: number; count: number }[]; rows: CompareRow[] }
  | { kind: 'painted'; chapter: 'BattleBench'; total: number; byMonth: number[]; photo: string | null }
  | { kind: 'painted-by-game'; chapter: 'BattleBench'; total: number; games: Tally[]; other: number; tied: boolean }
  | { kind: 'finished-minis'; chapter: 'BattleBench'; photos: string[]; total: number }
  | { kind: 'pile'; chapter: 'BattleBench'; bought: number; painted: number }
  | { kind: 'type'; chapter: 'Summary'; person: WrappedPerson; name: string; line: string; bands: TypeBand[] }
  | { kind: 'summary'; chapter: 'Summary'; person: WrappedPerson; type: string;
      plan: SummaryStat[] | null; bench: SummaryStat[] | null; photos: string[] };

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

// ── Helpers ───────────────────────────────────────────────────────────────────

const yearOf = (date: string) => Number(date.slice(0, 4));
/** 0 for January. Read from the text, so no time zone can move it. */
const monthOf = (date: string) => Number(date.slice(5, 7)) - 1;
const minis = (models: WrappedModel[]) => models.reduce((n, m) => n + (m.count > 0 ? m.count : 1), 0);
const signed = (n: number) => (n > 0 ? `+${n.toLocaleString()}` : n < 0 ? `−${Math.abs(n).toLocaleString()}` : '0');
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function byMonth<T>(items: T[], date: (item: T) => string, size: (item: T) => number): number[] {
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
function pickBattlePhotos(battles: WrappedBattle[]): string[] {
  const withPhotos = [...battles].sort(oldestFirst).reverse().filter(b => b.photos.length);
  return [...withPhotos.map(b => b.photos[0]), ...withPhotos.flatMap(b => b.photos.slice(1))].slice(0, MAX_PHOTOS);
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
      photo: pickBattlePhotos(ofTopGame)[0] ?? null,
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
  const rivalAvatar = rival && duels.find(b => b.opponents[0].id === rival.key)!.opponents[0].avatarUrl;
  if (rival) {
    slides.push({
      kind: 'rival', chapter, name: rival.name, avatarUrl: rivalAvatar, me: input.person,
      won: rival.won, lost: rival.lost, drew: rival.drew,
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

  return { slides, battles, record, streak, games, home, rival, rivalAvatar, photos, up: past ? battles.length - past.before : 0 };
}

// ── The BattleBench chapter ───────────────────────────────────────────────────

function benchChapter(input: WrappedInput) {
  const paintedIn = (y: number) => input.models.filter(m => m.painted && m.paintedDate && yearOf(m.paintedDate) === y);
  const mineIn = (y: number) => paintedIn(y).filter(m => m.paintedByMe);
  const pileIn = (y: number) => ({
    bought: minis(input.models.filter(m => !m.paintedForSomeoneElse && m.purchaseDate && yearOf(m.purchaseDate) === y)),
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
  const photos = [...new Set([...painted]
    .sort((a, b) => Number(b.favourite) - Number(a.favourite) || b.paintedDate!.localeCompare(a.paintedDate!))
    .flatMap(m => m.photo ?? []))].slice(0, MAX_PHOTOS);

  slides.push({ kind: 'painted', chapter, total, byMonth: months, photo: photos[0] ?? null });

  const games = gamesOf(painted);
  if (games.length >= MIN.games) {
    const shown = games.slice(0, 4);
    slides.push({
      kind: 'painted-by-game', chapter, total, games: shown,
      other: total - shown.reduce((n, g) => n + g.count, 0),
      tied: games[0].count === games[1].count,
    });
  }

  if (photos.length >= MIN.miniPhotos) slides.push({ kind: 'finished-minis', chapter, photos, total });

  const pile = pileIn(input.year);
  if (pile.bought && pile.painted) slides.push({ kind: 'pile', chapter, ...pile });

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
      rows.push({ label: 'Pile of shame', before: signed(pileBefore.bought - pileBefore.painted), now: signed(pile.bought - pile.painted) });
    }
    slides.push({ kind: 'compared', chapter, against: past.against, diff: total - past.before, years: past.years, rows });
  }

  return { slides, total, months, games, photos, pile, up: past ? total - past.before : 0 };
}

// ── The ending ────────────────────────────────────────────────────────────────

type Plan = NonNullable<ReturnType<typeof planChapter>>;
type Bench = NonNullable<ReturnType<typeof benchChapter>>;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

function playerType(plan: Plan | null, bench: Bench | null): { name: string; line: string } {
  if (plan && bench) return { name: 'The Veteran', line: 'You paint it, then you put it on the table. The way it’s meant to be done.' };
  if (plan) {
    const { battles, games, record } = plan;
    if (games.length === 1) return { name: 'The Loyalist', line: `Every battle this year was ${games[0].name}. You know what you like.` };
    if (battles.length >= 10 && record.winRate >= 0.6) return { name: 'The Conqueror', line: 'You turn up, you win, you shake hands, and then you do it all again.' };
    if (games.length >= 5) return { name: 'The Adventurer', line: `${games.length} different games in one year. If it has dice, you’re in.` };
    return { name: 'The Regular', line: 'You turned up, set up and rolled. That’s what keeps the tables full.' };
  }
  const { total, games } = bench!;
  if (games.length === 1) return { name: 'The Specialist', line: `Every mini you finished was for ${games[0].name}. That’s focus.` };
  if (total >= 50) return { name: 'The Production Line', line: `${total.toLocaleString()} minis in one year. Your brushes deserve a holiday.` };
  return { name: 'The Artisan', line: 'One mini at a time, until the shelf is full.' };
}

/** Leaves out any that would only repeat the one above: one game, one month. */
function typeBands(plan: Plan | null, bench: Bench | null): TypeBand[] {
  if (plan && bench) return [
    { value: plan.battles.length, label: 'battles played', tone: 'plan', photo: plan.photos[0] ?? null },
    { value: bench.total, label: 'minis painted', tone: 'bench', photo: bench.photos[0] ?? null },
  ];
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

/** Four stats beside another chapter, six when it has the card to itself. */
function planStats({ battles, record, streak, games, home, rival, rivalAvatar, up }: Plan, alone: boolean): SummaryStat[] {
  const stats: (SummaryStat | false | null | undefined)[] = [
    { value: battles.length.toLocaleString(), label: `battles${upBy(up)}` },
    record.won > 0 && { value: `${record.won} ${plural(record.won, 'win', 'wins')}`, label: streak.longest >= MIN.run ? `${streak.longest} in a row` : `${Math.round(record.winRate * 100)}% win rate`, win: true },
    games[0] && { value: games[0].name, label: 'most played', icon: games[0].slug },
    rival && { value: rival.name, label: 'biggest rival', rival: true, avatarUrl: rivalAvatar },
    home && { value: home.name, label: 'home ground' },
    games.length > 1 && { value: String(games.length), label: 'different games' },
  ];
  return stats.filter((s): s is SummaryStat => !!s).slice(0, alone ? 6 : 4);
}

function benchStats({ total, months, games, pile, up }: Bench, alone: boolean): SummaryStat[] {
  const change = pile.bought - pile.painted;
  const bestMonth = singleBestMonth(months);
  const stats: (SummaryStat | false | null | undefined)[] = [
    { value: total.toLocaleString(), label: `minis${upBy(up)}` },
    bestMonth
      ? { value: bestMonth, label: 'best month' }
      : { value: String(Math.max(...months)), label: 'in my best months' },
    games[0] && { value: games[0].name, label: 'most painted', icon: games[0].slug },
    pile.bought > 0 && change !== 0 && { value: `${Math.abs(change).toLocaleString()} ${change < 0 ? 'fewer' : 'more'}`, label: 'on the pile' },
    games.length > 1 && { value: String(games.length), label: 'games painted for' },
  ];
  return stats.filter((s): s is SummaryStat => !!s).slice(0, alone ? 6 : 4);
}

// ── The story ─────────────────────────────────────────────────────────────────

export function buildWrapped(input: WrappedInput): WrappedStory | null {
  const plan = planChapter(input);
  const bench = benchChapter(input);
  if (!plan && !bench) return null;

  const { person, year, undated } = input;
  const type = playerType(plan, bench);
  // Finished minis lead; battle photos fill any gaps.
  const photos = [...(bench?.photos ?? []), ...(plan?.photos ?? [])].slice(0, 3);

  return {
    year,
    undated,
    slides: [
      { kind: 'cover', chapter: 'Opening', person, painterOnly: !plan },
      ...(plan?.slides ?? []),
      ...(bench?.slides ?? []),
      { kind: 'type', chapter: 'Summary', person, ...type, bands: typeBands(plan, bench) },
      {
        kind: 'summary', chapter: 'Summary', person, type: type.name,
        plan: plan && planStats(plan, !bench),
        bench: bench && benchStats(bench, !plan),
        photos: photos.length === 3 ? photos : [],
      },
    ],
  };
}

/** Whether a slide names or pictures somebody other than its owner. */
export const showsSomeoneElse = (slide: WrappedSlideData) =>
  slide.kind === 'rival' || (slide.kind === 'summary' && !!slide.plan?.some(s => s.rival));
