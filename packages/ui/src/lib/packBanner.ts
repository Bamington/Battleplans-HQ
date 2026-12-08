/**
 * packBanner.ts — the public address of a BattlePack event's banner.
 *
 * A pack stores its banner as an object key in the public `pack-banners`
 * bucket (battlepacks.banner_path). Anything outside BattlePack that shows an
 * event — a store or club's profile — turns the key into an address here.
 */

import { supabase } from './supabase';

const BANNER_BUCKET = 'pack-banners';

/** Null for no banner. An address is passed through, so demos can hand one in. */
export function packBannerUrl(path?: string | null): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return supabase.storage.from(BANNER_BUCKET).getPublicUrl(path).data.publicUrl;
}
