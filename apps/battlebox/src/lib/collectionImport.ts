/**
 * collectionImport.ts — Importing a whole collection: reading a list, or photos,
 * through the `collection-import` Edge Function, working out what still needs asking,
 * and adding the result.
 *
 * The draft is the single source of truth. Questions are never stored: they
 * are derived from the draft each time (buildQuestions), so answering one,
 * editing a row by hand, and coming back tomorrow all agree about what's left.
 *
 * Every field Claude fills carries a basis:
 *   stated    — the list says so. Never asked about.
 *   guessed   — worked out from the name or the rest of the list. Filled in,
 *               shown as a guess, and confirmed in one go with its neighbours.
 *   confirmed — the user said so.
 *   unknown   — blank. Asked about, and skippable.
 *
 * In an import of photos each photo stands in for a line (`lines` holds
 * "Photo 1", "Photo 2"…), so everything after reading works the same way.
 */

import { supabase, friendlyError } from '@battleplans/ui';
import { normaliseModelName } from './boxContents';
import { newImagePath, type ModelStatus } from '../hooks/useCollection';
import type { PreparedPhoto } from './photoFile';

// The function enforces these too (supabase/functions/collection-import).
export const MAX_LINES = 1500;
export const MAX_CHARS = 120_000;
const MAX_PART = 50;
/** Photos in one import. */
export const MAX_PHOTOS = 50;
/** Parts read at once, after the first. */
const PARALLEL = 3;

// ── Types ─────────────────────────────────────────────────────────────────────

export type Basis = 'stated' | 'guessed' | 'confirmed' | 'unknown';

export interface ImportItem {
  id: string;
  /** 1-based index into the draft's lines. */
  line: number;
  kind: 'model' | 'box';
  name: string;
  /** Our best guess at what a photo shows, rather than something written. */
  nameGuessed?: boolean;
  count: number;
  /** The list named a squad without saying how many, so it's the usual size. */
  countGuessed?: boolean;
  gameId: string | null;
  /** The game's name; with no gameId, a game the list named that we don't have. */
  gameName: string | null;
  gameBasis: Basis;
  collection: string | null;
  collectionBasis: Basis;
  /** A product you can buy, rather than the user's own grouping. */
  collectionIsProduct: boolean;
  /** Null until known; added as Unpainted if nobody says. */
  status: ModelStatus | null;
  purchaseDate: string | null;
  paintedDate: string | null;
  /** Its photo becomes its cover. */
  cover?: boolean;
  /** Unticked items stay in the draft but aren't added. */
  include: boolean;
}

/** `sure`: the context left Claude only one sensible meaning. */
export interface Shorthand { short: string; meaning: string; sure?: boolean }

export interface ImportDraft {
  lines: string[];
  /** For an import of photos: each one's key in model-images, in step with
   *  `lines`. */
  photos?: string[];
  items: ImportItem[];
  shorthand: Shorthand[];
  /** "kind:item id" (or "shorthand:sm") for questions already dealt with. */
  settled: string[];
}

/** Something the user already has, for spotting repeats. */
export interface Owned { id: string; kind: 'model' | 'box'; name: string; gameId: string | null }

export type QuestionKind = 'shorthand' | 'repeat' | 'owned' | 'game-guess' | 'game' | 'collection-guess' | 'status';

export interface ImportQuestion {
  key: string;
  kind: QuestionKind;
  items: ImportItem[];
  /** What's being suggested: a game, a collection, or a meaning. */
  guess?: string;
  guessId?: string;
  /** The abbreviation, or a game we don't have. */
  written?: string;
  /** Set when these items share a collection, to say so. */
  group?: string;
}

// ── Reading ───────────────────────────────────────────────────────────────────

interface ReadItem {
  line: number; kind: 'model' | 'box'; name: string; name_guessed?: boolean; count: number; count_guessed?: boolean; status: ModelStatus | null;
  purchase_date: string | null; painted_date: string | null;
  game_id: string | null; game_name: string | null; game_basis: Basis;
  collection: string | null; collection_basis: Basis; collection_is_product: boolean;
}

interface ReadPart { items: ReadItem[]; shorthand: Shorthand[] }

/** Lines we add to say which file or sheet the next ones came from. */
const isOurs = (line: string) => /^(File|Sheet): /.test(line);
/** How many of the user's own lines are in lines from..to (1-based). */
export const countLines = (lines: string[], from = 1, to = lines.length) => lines.slice(from - 1, to).filter(l => !isOurs(l)).length;

/** Ask the function to read something. It streams a JSON object per line: where
 *  it's up to, `{line}`, as it goes, then the items or an error. */
async function callRead(body: object, signal: AbortSignal, onLine: (line: number) => void = () => {}): Promise<ReadPart> {
  const url = import.meta.env.VITE_SUPABASE_URL as string;
  const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(`${url}/functions/v1/collection-import`, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${session?.access_token ?? anon}`,
      'apikey': anon,
    },
    body: JSON.stringify(body),
  });
  const fail = (message: string | undefined, retry: boolean) =>
    Object.assign(new Error(message ?? 'We couldn’t read all of that. Please try again.'), { retry });
  if (!res.ok || !res.body) {
    const said = await res.json().catch(() => ({}));
    throw fail(said.error, res.status >= 500 && res.status !== 503);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    text += decoder.decode(value, { stream: !done });
    const rows = text.split('\n');
    text = rows.pop()!;
    for (const row of rows.filter(Boolean)) {
      const said = JSON.parse(row) as { line?: number; error?: string } & Partial<ReadPart>;
      if (said.error) throw fail(said.error, true);
      if (said.items) return said as ReadPart;
      if (said.line) onLine(said.line);
    }
    // Cut off before the items arrived.
    if (done) throw fail(undefined, true);
  }
}

/** One more go at something that failed for a reason that may have passed. */
async function twice<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (e) {
    if (!(e as { retry?: boolean }).retry) throw e;
    return read();
  }
}

/** The parts already read, so "Try again" picks up where it stopped. */
export type ReadProgress = Map<number, ReadPart>;

/**
 * Read a whole list. Throws a sentence fit to show the user; whatever was read
 * before that is kept in `done`.
 */
export async function readList(lines: string[], done: ReadProgress, onProgress: (linesRead: number) => void, signal: AbortSignal): Promise<ImportDraft> {
  const starts: number[] = [];
  for (let from = 1; from <= lines.length; from += MAX_PART) starts.push(from);
  const waiting = starts.filter(from => !done.has(from));

  const end = (from: number) => Math.min(from + MAX_PART - 1, lines.length);
  /** The last line reached in each part. */
  const reached = new Map([...done.keys()].map(from => [from, end(from)]));
  let most = 0;
  const reach = (from: number, line: number) => {
    reached.set(from, Math.max(line, reached.get(from) ?? 0));
    // Never backwards, even when a part has to be read again.
    most = Math.max(most, [...reached].reduce((n, [f, l]) => n + countLines(lines, f, l), 0));
    onProgress(most);
  };
  for (const from of done.keys()) reach(from, end(from));

  const readOne = async (from: number) => {
    const to = end(from);
    const read = () => callRead({ action: 'read', lines, from, to }, signal, line => reach(from, Math.min(line, to)));
    done.set(from, await twice(read));
    reach(from, to);
  };

  // The first goes alone: it caches the list for the rest.
  const first = waiting.shift();
  if (first !== undefined) await readOne(first);
  const results = await Promise.allSettled(Array.from({ length: PARALLEL }, async () => {
    for (let from = waiting.shift(); from !== undefined; from = waiting.shift()) await readOne(from);
  }));
  const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failed) throw failed.reason;

  return toDraft(lines, starts.map(s => done.get(s)!));
}

// ── Reading photos ────────────────────────────────────────────────────────────

/** What's been done with each photo, by its id, so "Try again" carries on. */
export type PhotoProgress = Map<string, { part: ReadPart; path: string }>;

const base64 = (file: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve((reader.result as string).split(',')[1] ?? '');
  reader.onerror = () => reject(new Error('We couldn’t open one of those photos. Remove it and try again.'));
  reader.readAsDataURL(file);
});

/**
 * Read photos, each on its own, and keep a copy of each for the draft. Throws
 * a sentence fit to show the user; what was done before that is in `done`.
 */
export async function readPhotos(
  photos: PreparedPhoto[], userId: string, done: PhotoProgress, onProgress: (read: number) => void, signal: AbortSignal,
): Promise<ImportDraft> {
  const waiting = photos.filter(p => !done.has(p.id));
  const report = () => onProgress(photos.filter(p => done.has(p.id)).length);
  report();

  let stopped = false;
  const results = await Promise.allSettled(Array.from({ length: PARALLEL }, async () => {
    for (let p = waiting.shift(); p && !stopped; p = waiting.shift()) {
      try {
        const body = { action: 'read-photo', image: await base64(p.file), media_type: p.file.type };
        const part = await twice(() => callRead(body, signal));
        // Kept only once it's been read, so nothing is stored for nothing.
        const path = newImagePath(userId, p.file.name);
        const { error } = await supabase.storage.from('model-images').upload(path, p.file, { contentType: p.file.type, upsert: false });
        if (error) throw new Error(friendlyError(error, 'Couldn’t save your photos. Please try again.'));
        done.set(p.id, { part, path });
        if (signal.aborted) return;
        report();
      } catch (e) {
        stopped = true;
        throw e;
      }
    }
  }));
  signal.throwIfAborted();
  const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failed) throw failed.reason;

  const draft = toDraft(
    photos.map((_, i) => `Photo ${i + 1}`),
    photos.map((p, i) => ({ shorthand: [], items: done.get(p.id)!.part.items.map(it => ({ ...it, line: i + 1 })) })),
  );
  // A photo of one thing is its cover. One of a whole shelf isn't a good cover
  // for any of it, so that's left for them to choose.
  const shown = (line: number) => draft.items.filter(i => i.line === line).length;
  return { ...draft, photos: photos.map(p => done.get(p.id)!.path), items: draft.items.map(i => ({ ...i, cover: shown(i.line) === 1 })) };
}

/** Delete photos an import never used: exactly these, and nothing else. */
export async function removePhotos(paths: string[]): Promise<void> {
  if (paths.length) await supabase.storage.from('model-images').remove(paths);
}

export function toDraft(lines: string[], parts: ReadPart[]): ImportDraft {
  const shorthand = new Map<string, Shorthand>();
  for (const s of parts.flatMap(p => p.shorthand)) {
    if (!shorthand.has(s.short.toLowerCase())) shorthand.set(s.short.toLowerCase(), s);
  }
  return {
    lines,
    shorthand: [...shorthand.values()],
    settled: [],
    items: parts.flatMap(p => p.items).map((it, i) => ({
      id: `i${i + 1}`,
      line: it.line, kind: it.kind, name: it.name, nameGuessed: it.name_guessed, count: it.count, countGuessed: it.count_guessed,
      gameId: it.game_id, gameName: it.game_name, gameBasis: it.game_basis,
      collection: it.collection, collectionBasis: it.collection_basis, collectionIsProduct: it.collection_is_product,
      status: it.painted_date ? 'Painted' : it.status,
      purchaseDate: it.purchase_date, paintedDate: it.painted_date,
      include: true,
    })),
  };
}

// ── Questions ─────────────────────────────────────────────────────────────────

/** A collection this size with no game gets its own question; smaller ones
 *  are asked about together, so thirty small boxes aren't thirty questions. */
const OWN_QUESTION = 5;

const groupBy = (items: ImportItem[], key: (i: ImportItem) => string) => {
  const groups = new Map<string, ImportItem[]>();
  for (const it of items) groups.set(key(it), [...(groups.get(key(it)) ?? []), it]);
  // Biggest first: the most answered for the least effort.
  return [...groups.values()].sort((a, b) => b.length - a.length);
};

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Items whose line uses the shorthand and whose name has it spelt out. */
function usesShorthand(draft: ImportDraft, s: Shorthand): ImportItem[] {
  const word = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(s.short)}(?![\\p{L}\\p{N}])`, 'iu');
  return draft.items.filter(i => i.include
    && word.test(draft.lines[i.line - 1] ?? '')
    && i.name.toLowerCase().includes(s.meaning.toLowerCase()));
}

/** Something they already have: same kind and name, and no clash of games. */
export function ownedMatch(item: ImportItem, owned: Owned[]): Owned | null {
  const name = normaliseModelName(item.name);
  if (!name) return null;
  return owned.find(o => o.kind === item.kind && normaliseModelName(o.name) === name
    && (!o.gameId || !item.gameId || o.gameId === item.gameId)) ?? null;
}

/** The same thing in more than one photo: two of them, or its front and back? */
function repeats(items: ImportItem[]): ImportItem[][] {
  return groupBy(items, i => `${i.kind}:${normaliseModelName(i.name) || i.id}`)
    .filter(g => new Set(g.map(i => i.line)).size > 1);
}

/** Everything still worth asking, in the order to ask it. */
export function buildQuestions(draft: ImportDraft, owned: Owned[]): ImportQuestion[] {
  const settled = new Set(draft.settled);
  const included = draft.items.filter(i => i.include);
  const open = (kind: string) => (i: ImportItem) => !settled.has(`${kind}:${i.id}`);
  const key = (kind: string, group: ImportItem[]) => `${kind}:${group.map(i => i.id).join()}`;
  const questions: ImportQuestion[] = [];

  for (const s of draft.shorthand) {
    if (settled.has(`shorthand:${s.short.toLowerCase()}`)) continue;
    const used = usesShorthand(draft, s);
    // One Claude is certain of ("CP", beside six factions) isn't worth a question.
    if (used.length && !s.sure) questions.push({ key: key(`shorthand-${s.short}`, used), kind: 'shorthand', items: used, guess: s.meaning, written: s.short });
  }

  const twins = draft.photos ? repeats(included.filter(open('repeat'))) : [];
  for (const g of twins) questions.push({ key: key('repeat', g), kind: 'repeat', items: g });
  const items = included.filter(i => !twins.some(g => g.includes(i)));

  // One they already have is settled before its details are asked about.
  const have = items.filter(open('owned')).filter(i => ownedMatch(i, owned));
  if (have.length) questions.push({ key: key('owned', have), kind: 'owned', items: have });
  const rest = items.filter(i => !have.includes(i));

  for (const g of groupBy(rest.filter(i => i.gameBasis === 'guessed').filter(open('game')), i => i.gameId ?? '')) {
    questions.push({ key: key('game-guess', g), kind: 'game-guess', items: g, guess: g[0].gameName ?? '', guessId: g[0].gameId ?? undefined });
  }

  const noGame = rest.filter(i => !i.gameId && i.gameBasis !== 'guessed').filter(open('game'));
  for (const g of groupBy(noGame.filter(i => i.gameName), i => i.gameName!.toLowerCase())) {
    questions.push({ key: key('game', g), kind: 'game', items: g, written: g[0].gameName! });
  }
  const unnamed = groupBy(noGame.filter(i => !i.gameName), i => i.collection?.toLowerCase() ?? '');
  const big = unnamed.filter(g => g[0].collection && g.length >= OWN_QUESTION);
  for (const g of big) questions.push({ key: key('game', g), kind: 'game', items: g, group: g[0].collection! });
  const small = unnamed.filter(g => !big.includes(g)).flat();
  if (small.length) questions.push({ key: key('game', small), kind: 'game', items: small });

  for (const g of groupBy(rest.filter(i => i.collectionBasis === 'guessed').filter(open('collection')), i => i.collection?.toLowerCase() ?? '')) {
    questions.push({ key: key('collection-guess', g), kind: 'collection-guess', items: g, guess: g[0].collection ?? '' });
  }

  const noStatus = rest.filter(i => i.kind === 'model' && !i.status).filter(open('status'));
  if (noStatus.length) questions.push({ key: key('status', noStatus), kind: 'status', items: noStatus });

  return questions;
}

// ── Answers ───────────────────────────────────────────────────────────────────
// Each takes the draft and returns the next one. `ids` are the ticked items.

export type ImportAnswer =
  | { kind: 'shorthand'; meaning: string }
  /** `same`: it's one thing, photographed more than once. */
  | { kind: 'repeat'; same: boolean }
  | { kind: 'owned'; add: boolean; ids: string[] }
  | { kind: 'game'; gameId: string; gameName: string; ids: string[] }
  /** A game each, by item id. Any left out stay without one. */
  | { kind: 'games'; games: Record<string, { id: string; name: string }> }
  | { kind: 'collection'; name: string; ids: string[] }
  | { kind: 'status'; status: ModelStatus; ids: string[] }
  | { kind: 'skip' };

const settle = (draft: ImportDraft, keys: string[]): string[] => [...new Set([...draft.settled, ...keys])];
const patchItems = (draft: ImportDraft, fn: (i: ImportItem) => ImportItem): ImportItem[] => draft.items.map(fn);

/** What skipping a question settles. */
const SKIP_KEY: Record<Exclude<QuestionKind, 'shorthand'>, string> = {
  repeat: 'repeat', owned: 'owned', 'game-guess': 'game', game: 'game', 'collection-guess': 'collection', status: 'status',
};

export function answerQuestion(draft: ImportDraft, q: ImportQuestion, a: ImportAnswer): ImportDraft {
  const asked = new Set(q.items.map(i => i.id));
  const ticked = new Set('ids' in a ? a.ids : []);

  if (q.kind === 'shorthand') {
    const settled = settle(draft, [`shorthand:${q.written!.toLowerCase()}`]);
    if (a.kind !== 'shorthand') return { ...draft, settled };
    const meaning = a.meaning.trim();
    const was = new RegExp(escapeRegExp(q.guess!), 'giu');
    return {
      ...draft, settled,
      items: meaning && meaning !== q.guess
        ? patchItems(draft, i => (asked.has(i.id) ? { ...i, name: i.name.replace(was, () => meaning) } : i))
        : draft.items,
    };
  }

  switch (a.kind) {
    // Skipping keeps a guess as a guess: it's still filled in, and still marked.
    case 'skip':
      return { ...draft, settled: settle(draft, [...asked].map(id => `${SKIP_KEY[q.kind as keyof typeof SKIP_KEY]}:${id}`)) };

    case 'repeat': {
      // Keep the one with the best claim to a cover.
      const keep = q.items.find(i => i.cover) ?? q.items[0];
      return {
        ...draft,
        settled: settle(draft, [...asked].map(id => `repeat:${id}`)),
        items: patchItems(draft, i => (a.same && asked.has(i.id) && i.id !== keep.id ? { ...i, include: false } : i)),
      };
    }

    // Ticked items are skipped or added; the rest go the other way.
    case 'owned':
      return {
        ...draft,
        settled: settle(draft, [...asked].map(id => `owned:${id}`)),
        items: patchItems(draft, i => (asked.has(i.id) ? { ...i, include: ticked.has(i.id) === a.add } : i)),
      };

    // Unticking an item says the guess is wrong for it, so it goes back to
    // blank and is asked about with the others that have no game.
    case 'game':
      return {
        ...draft,
        items: patchItems(draft, i => {
          if (ticked.has(i.id)) return { ...i, gameId: a.gameId, gameName: a.gameName, gameBasis: 'confirmed' };
          return asked.has(i.id) && q.kind === 'game-guess' ? { ...i, gameId: null, gameName: null, gameBasis: 'unknown' } : i;
        }),
      };

    case 'games':
      return {
        ...draft,
        settled: settle(draft, [...asked].filter(id => !a.games[id]).map(id => `game:${id}`)),
        items: patchItems(draft, i => {
          const g = asked.has(i.id) ? a.games[i.id] : undefined;
          return g ? { ...i, gameId: g.id, gameName: g.name, gameBasis: 'confirmed' } : i;
        }),
      };

    case 'collection': {
      const name = a.name.trim();
      return {
        ...draft,
        items: patchItems(draft, i => {
          if (!asked.has(i.id)) return i;
          if (!ticked.has(i.id) || !name) return { ...i, collection: null, collectionBasis: 'unknown' };
          // A name they typed themselves is their own grouping, not our product.
          const same = name.toLowerCase() === q.guess?.toLowerCase();
          return { ...i, collection: name, collectionBasis: 'confirmed', collectionIsProduct: same && i.collectionIsProduct };
        }),
      };
    }

    case 'status':
      return { ...draft, items: patchItems(draft, i => (ticked.has(i.id) ? { ...i, status: a.status } : i)) };

    default:
      return draft;
  }
}

// ── Review ────────────────────────────────────────────────────────────────────

/** Worth a second look before adding: something on it is still our guess. */
export const isGuess = (i: ImportItem): boolean => !!i.nameGuessed || !!i.countGuessed || i.gameBasis === 'guessed' || i.collectionBasis === 'guessed';

/** Lines no item came from — headings, mostly, and anything we missed. */
export function unusedLines(draft: ImportDraft): { line: number; text: string }[] {
  const used = new Set(draft.items.map(i => i.line));
  return draft.lines.map((text, i) => ({ line: i + 1, text })).filter(l => !used.has(l.line) && !isOurs(l.text));
}

// ── Adding ────────────────────────────────────────────────────────────────────

interface BoxRow { key: string; name: string; type: 'Box' | 'Collection'; game_id: string | null; purchase_date: string | null; photo?: string }
interface ModelRow {
  name: string; game_id: string | null; count: number; status: ModelStatus;
  purchase_date: string | null; painted_date: string | null; box_key?: string; box_id?: string; photo?: string;
}

/** The draft as rows to create. A model's collection is, in order: a box in
 *  this import, one they already have, or a new one. */
export function buildRows(draft: ImportDraft, owned: Owned[]): { boxes: BoxRow[]; models: ModelRow[] } {
  const items = draft.items.filter(i => i.include && i.name.trim());
  const models = items.filter(i => i.kind === 'model');
  const photo = (i: ImportItem) => (i.cover ? draft.photos?.[i.line - 1] : undefined);
  const nameKey = (s: string) => normaliseModelName(s) || s.trim().toLowerCase();

  const boxes: BoxRow[] = [];
  const byName = new Map<string, BoxRow>();
  const oneGame = (name: string) => {
    const ids = new Set(models.filter(m => m.collection && nameKey(m.collection) === name).map(m => m.gameId));
    return ids.size === 1 ? [...ids][0] : null;
  };
  const addBox = (name: string, row: Omit<BoxRow, 'key'>) => {
    const box = { key: `b${boxes.length + 1}`, ...row };
    boxes.push(box);
    if (!byName.has(name)) byName.set(name, box);
  };

  // Two of the same box are two boxes; models named as being in it go in the first.
  for (const b of items.filter(i => i.kind === 'box')) {
    const name = nameKey(b.name);
    for (let n = 0; n < Math.min(b.count, 20); n++) {
      addBox(name, { name: b.name.trim(), type: 'Box', game_id: b.gameId ?? oneGame(name), purchase_date: b.purchaseDate, photo: photo(b) });
    }
  }

  const existing = new Map(owned.filter(o => o.kind === 'box').map(o => [nameKey(o.name), o.id]));
  const rows = models.map((m): ModelRow => {
    let place: Pick<ModelRow, 'box_key' | 'box_id'> = {};
    let boxDate: string | null = null;
    if (m.collection?.trim()) {
      const name = nameKey(m.collection);
      if (!byName.has(name) && !existing.has(name)) {
        addBox(name, { name: m.collection.trim(), type: m.collectionIsProduct ? 'Box' : 'Collection', game_id: oneGame(name), purchase_date: null });
      }
      const box = byName.get(name);
      place = box ? { box_key: box.key } : { box_id: existing.get(name)! };
      // A box is one purchase, so its models share its date (as in Add Model).
      boxDate = box?.purchase_date ?? null;
    }
    return {
      name: m.name.trim(), game_id: m.gameId, count: m.count, status: m.status ?? 'None',
      purchase_date: m.purchaseDate ?? boxDate,
      painted_date: m.status === 'Painted' ? m.paintedDate : null,
      ...place,
      photo: photo(m),
    };
  });
  return { boxes, models: rows };
}

/** `models` counts miniatures, so a squad of ten is ten. */
export interface ImportResult { models: number; boxes: { id: string; name: string; type: 'Box' | 'Collection'; empty: boolean }[] }

export async function addImport(importId: string, draft: ImportDraft, owned: Owned[]): Promise<{ result: ImportResult | null; error: string | null }> {
  const { boxes, models } = buildRows(draft, owned);
  const { data, error } = await supabase.rpc('add_collection_import', { p_import: importId, p_boxes: boxes, p_models: models });
  if (error) return { result: null, error: friendlyError(error, 'Couldn’t add your collection. Nothing was added, so you can try again.') };
  const made = data as { boxes: { key: string; id: string }[] };
  const ids = new Map(made.boxes.map(b => [b.key, b.id]));
  const filled = new Set(models.map(m => m.box_key));
  return {
    result: {
      models: models.reduce((n, m) => n + m.count, 0),
      boxes: boxes.map(b => ({ id: ids.get(b.key)!, name: b.name, type: b.type, empty: !filled.has(b.key) })),
    },
    error: null,
  };
}

export async function undoImport(importId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('undo_collection_import', { p_import: importId });
  return { error: error ? friendlyError(error, 'Couldn’t undo that import. Please try again.') : null };
}

// ── Drafts ────────────────────────────────────────────────────────────────────

export interface ImportSummary { id: string; title: string; status: 'draft' | 'added' | 'undone'; created_at: string; added_at: string | null }

export async function createDraft(title: string, draft: ImportDraft): Promise<{ id: string | null; error: string | null }> {
  const { data, error } = await supabase.from('collection_imports')
    .insert({ title: title.slice(0, 200), draft }).select('id').single();
  return { id: (data as { id: string } | null)?.id ?? null, error: error ? friendlyError(error, 'Couldn’t save your import.') : null };
}

export async function saveDraft(id: string, draft: ImportDraft): Promise<{ error: string | null }> {
  const { error } = await supabase.from('collection_imports').update({ draft }).eq('id', id).eq('status', 'draft');
  return { error: error ? friendlyError(error, 'Couldn’t save your progress.') : null };
}

/** An unfinished import, or null if it's gone or already added. */
export async function fetchDraft(id: string): Promise<{ draft: ImportDraft | null; error: string | null }> {
  const { data, error } = await supabase.from('collection_imports')
    .select('draft').eq('id', id).eq('status', 'draft').maybeSingle();
  if (error) return { draft: null, error: friendlyError(error, 'Couldn’t open that import.') };
  return { draft: (data as { draft: ImportDraft } | null)?.draft ?? null, error: null };
}

/** Unfinished imports, and the latest few that can still be undone. */
export async function fetchImports(): Promise<{ imports: ImportSummary[]; error: string | null }> {
  const { data, error } = await supabase.from('collection_imports')
    .select('id, title, status, created_at, added_at').in('status', ['draft', 'added'])
    .order('updated_at', { ascending: false }).limit(10);
  return { imports: (data as ImportSummary[]) ?? [], error: error ? friendlyError(error, 'Couldn’t load your earlier imports.') : null };
}

export async function deleteDraft(id: string): Promise<{ error: string | null }> {
  const { data, error } = await supabase.from('collection_imports').delete().eq('id', id).eq('status', 'draft').select('draft');
  // Never added, so nothing else uses its photos.
  await removePhotos((data as { draft: ImportDraft }[] | null)?.[0]?.draft.photos ?? []);
  return { error: error ? friendlyError(error, 'Couldn’t delete that import.') : null };
}

const PAGE = 1000;

/** Every model and box they have, a page at a time (the API caps a read). */
export async function fetchOwned(userId: string): Promise<{ owned: Owned[]; error: string | null }> {
  const all: Owned[] = [];
  for (const [table, kind] of [['models', 'model'], ['boxes', 'box']] as const) {
    for (let at = 0; ; at += PAGE) {
      const { data, error } = await supabase.from(table).select('id, name, game_id').eq('user_id', userId).order('id').range(at, at + PAGE - 1);
      if (error) return { owned: [], error: friendlyError(error, 'Couldn’t check what’s already in your collection.') };
      const rows = (data as { id: string; name: string; game_id: string | null }[]) ?? [];
      all.push(...rows.map(r => ({ id: r.id, kind, name: r.name, gameId: r.game_id })));
      if (rows.length < PAGE) break;
    }
  }
  return { owned: all, error: null };
}
