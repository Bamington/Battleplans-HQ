/**
 * gameAdmin.ts — what the admin screens for games share.
 *
 * Review Games and Game Systems both spot duplicates, upload art and say what
 * uses a game. One copy, so they can't disagree about any of it.
 */

import { supabase } from './supabase';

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

export function gameNamesAlike(a: string, b: string): boolean {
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

const ART_BUCKET = 'game-art';

/** Upload one piece of art and return its public URL — which is what the row stores. */
export async function uploadGameArt(gameId: string, kind: 'icon' | 'banner', blob: Blob): Promise<string> {
  const png  = blob.type === 'image/png';
  const path = `${gameId}/${kind}-${Date.now()}.${png ? 'png' : 'jpg'}`;
  const { error } = await supabase.storage
    .from(ART_BUCKET)
    .upload(path, blob, { contentType: png ? 'image/png' : 'image/jpeg', upsert: false });
  if (error) throw error;
  return supabase.storage.from(ART_BUCKET).getPublicUrl(path).data.publicUrl;
}

/**
 * The object key inside a public URL these screens wrote, or null for anything
 * else — so a delete can only ever name a file this bucket holds.
 */
function artKey(url: string | null): string | null {
  if (!url) return null;
  const marker = `/object/public/${ART_BUCKET}/`;
  const at = url.indexOf(marker);
  return at === -1 ? null : decodeURI(url.slice(at + marker.length));
}

/** Remove exactly one object, by the key its URL names. Never by prefix. */
export async function removeGameArt(url: string | null): Promise<void> {
  const key = artKey(url);
  if (key) await supabase.storage.from(ART_BUCKET).remove([key]);
}

// ── What uses a game ─────────────────────────────────────────────────────────

export interface GameUsage {
  packs:    number;
  battles:  number;
  bookings: number;
  models:   number;
  boxes:    number;
  /** What "Suggest contents" has found for boxes of this game. */
  box_contents?: number;
}

/** ["3 events", "1 battle"], skipping what there is none of. */
export function gameUsage(g: GameUsage): string[] {
  const parts: string[] = [];
  const add = (n: number, one: string, many: string) => { if (n > 0) parts.push(`${n} ${n === 1 ? one : many}`); };
  add(g.packs,    'event',   'events');
  add(g.battles,  'battle',  'battles');
  add(g.bookings, 'booking', 'bookings');
  add(g.models,   'model',   'models');
  add(g.boxes,    'box',     'boxes');
  add(g.box_contents ?? 0, 'suggested box list', 'suggested box lists');
  return parts;
}
