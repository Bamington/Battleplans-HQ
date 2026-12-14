import { useEffect, useState } from 'react';
/**
 * locationContent.ts — what a store or club writes for its profile.
 *
 * One table, `location_content`, holds news posts (kind 'post') and
 * free-standing pages (kind 'page'). Everything here takes a `kind`.
 *
 * The two differ in three ways, none of them in the shape of the row:
 *   - a post is dated and listed newest first; a page has an order its admin
 *     chooses (moveLocationContent) and shows no date
 *   - a post lives at /@name/news/<slug>; a page at /@name/<slug>
 *   - posts are previewed on the profile as cards; pages as a row of links
 *
 * Reads go through get_location_posts / get_location_post, which answer
 * exactly when the location's profile is visible to the caller. Writes go
 * through save_location_content / delete_location_content, the only way into
 * the table: the slug is made there and never changes, because it is the
 * address people shared.
 *
 * Functions here THROW the Supabase error as-is. Callers show it with
 * friendlyError(), which passes the database's own plain sentences through.
 */

import { supabase } from './supabase';

export type LocationContentKind = 'post' | 'page';

/** The most a post or page may hold. The database checks the same number. */
export const CONTENT_MAX_WORDS = 5000;
export const CONTENT_TITLE_MAX = 120;

/** One item as a list shows it. `excerpt` is the start of the markdown body. */
export interface LocationContentSummary {
  id: string;
  slug: string;
  kind: LocationContentKind;
  title: string;
  excerpt: string;
  cover_url: string | null;
  /** Width ÷ height, so the page can hold the space before the image loads. */
  cover_aspect: number | null;
  published: boolean;
  /**
   * Whether a published item is linked from the profile. False on a published
   * page is "Hidden": its address works and nothing points at it. Missing
   * means true.
   */
  listed?: boolean;
  published_at: string | null;
}

/**
 * The three things a page can be. A post only ever uses the outer two.
 *   draft   only the location's admins can open it
 *   hidden  anyone with the address can read it; the profile doesn't link it
 *   public  linked from the profile
 */
export type ContentStatus = 'draft' | 'hidden' | 'public';

export const contentStatus = (item: { published: boolean; listed?: boolean }): ContentStatus =>
  !item.published ? 'draft' : item.listed === false ? 'hidden' : 'public';

/** One item in full. */
export interface LocationContentItem extends LocationContentSummary {
  body: string;
  updated_at?: string;
}

/** get_location_posts(handle), as returned. */
export interface LocationPostsPayload {
  location: { id: string; slug: string; name: string; kind: 'venue' | 'club'; icon: string | null };
  total: number;
  items: LocationContentSummary[];
}

/** get_location_post(handle, slug), as returned. */
export interface LocationPostPayload {
  location: { id: string; slug: string; name: string; kind: 'venue' | 'club'; icon: string | null };
  viewer: { can_manage: boolean };
  post: LocationContentItem;
}

export interface LocationContentDraft {
  title: string;
  body: string;
  cover_url: string | null;
  cover_aspect: number | null;
  published: boolean;
  /** Linked from the profile once published. Left out, the stored answer stands. */
  listed?: boolean;
  /** YYYY-MM-DD, or '' to let publishing stamp today. */
  published_on: string;
}

const COVER_BUCKET = 'location-icons';
const FILE_BUCKET  = 'location-files';

/** What a post or page may attach. The bucket enforces both; the editor checks first. */
export const CONTENT_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const CONTENT_FILE_ACCEPT    = 'application/pdf,.pdf';

/**
 * Where an attached file's link points until the post is saved. Nothing is
 * uploaded before Save, so the editor links a chosen file here and the save
 * swaps each one still in the text for the real address.
 */
export const PENDING_FILE_PREFIX = 'https://pending-upload.invalid/';

/** Why this file can't be attached, as a sentence — or null when it can. */
export function locationFileProblem(file: { name: string; type: string; size: number }): string | null {
  const isPdf = file.type === 'application/pdf' || (!file.type && /\.pdf$/i.test(file.name));
  if (!isPdf) return 'Only PDF files can be attached. Save your document as a PDF and try again.';
  if (file.size > CONTENT_FILE_MAX_BYTES) {
    return `That file is ${(file.size / 1024 / 1024).toFixed(1)} MB. Attachments can be up to ${CONTENT_FILE_MAX_BYTES / 1024 / 1024} MB.`;
  }
  if (file.size === 0) return 'That file is empty.';
  return null;
}

/** The public news index and post addresses, under the location's profile. */
export const locationNewsPath = (handle: string) => `/@${handle}/news`;
export const locationPostPath = (handle: string, slug: string) => `/@${handle}/news/${slug}`;
/**
 * A page's address: straight under the profile. The database keeps a page's
 * slug clear of the other words that follow /@name/ ("news", and the ones we
 * are likely to want), so this can never land on something else.
 */
export const locationPagePath = (handle: string, slug: string) => `/@${handle}/${slug}`;

/**
 * Markdown to one run of plain text, for excerpts and previews. The same rules
 * as the link-preview functions use, so a card and a share preview agree.
 */
export function markdownToPlain(md: string | null | undefined): string {
  return (md ?? '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`{1,3}[^`]*`{1,3}/g, '')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/[*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A plain-text excerpt cut at a word, with an ellipsis when it was cut. */
export function excerptOf(md: string | null | undefined, limit = 180): string {
  const text = markdownToPlain(md);
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > limit * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** '5 Dec 2026' in the reader's locale; '' for a draft with no date. */
export function formatContentDate(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Published items for a profile, newest first. Null when the profile isn't visible. */
export async function listLocationPosts(
  handle: string,
  opts: { kind?: LocationContentKind; limit?: number; offset?: number } = {},
): Promise<LocationPostsPayload | null> {
  const { data, error } = await supabase.rpc('get_location_posts', {
    p_handle: handle, p_kind: opts.kind ?? 'post', p_limit: opts.limit ?? 20, p_offset: opts.offset ?? 0,
  });
  if (error) throw error;
  return (data as LocationPostsPayload | null) ?? null;
}

/** One item with its location. Null when missing, unpublished, or not visible. */
export async function getLocationPost(
  handle: string, slug: string, kind: LocationContentKind = 'post',
): Promise<LocationPostPayload | null> {
  const { data, error } = await supabase.rpc('get_location_post', { p_handle: handle, p_slug: slug, p_kind: kind });
  if (error) throw error;
  return (data as LocationPostPayload | null) ?? null;
}

/** Everything a location has written of one kind, drafts included. Admins only (RLS). */
export async function listLocationContentForAdmin(
  locationId: string, kind: LocationContentKind = 'post',
): Promise<LocationContentItem[]> {
  const query = supabase
    .from('location_content')
    .select('id, slug, kind, title, body, cover_url, cover_aspect, published, listed, published_at, updated_at')
    .eq('location_id', locationId)
    .eq('kind', kind);
  const { data, error } = await (kind === 'page'
    // Pages: the order their admin put them in.
    ? query.order('sort_order', { ascending: true }).order('created_at', { ascending: true })
    // Posts: undated drafts first, then newest.
    : query.order('published_at', { ascending: false, nullsFirst: true }).order('updated_at', { ascending: false }));
  if (error) throw error;
  return ((data ?? []) as Omit<LocationContentItem, 'excerpt'>[]).map(r => ({ ...r, excerpt: r.body.slice(0, 600) }));
}

/** Upload a cover into the location's own folder — the one place its admins may write. */
export async function uploadLocationContentCover(locationId: string, blob: Blob): Promise<string> {
  const path = `${locationId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage
    .from(COVER_BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return supabase.storage.from(COVER_BUCKET).getPublicUrl(path).data.publicUrl;
}

/**
 * Upload a PDF into the location's own folder and return its public address.
 * The file keeps a readable name, so what someone downloads isn't a string of
 * digits; the stamp in front keeps two uploads of "rules.pdf" apart.
 */
export async function uploadLocationFile(locationId: string, file: File): Promise<string> {
  const base = file.name.replace(/\.pdf$/i, '').toLowerCase()
    .normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'file';
  const path = `${locationId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${base}.pdf`;
  const { error } = await supabase.storage
    .from(FILE_BUCKET)
    .upload(path, file, { contentType: 'application/pdf', upsert: false });
  if (error) throw error;
  return supabase.storage.from(FILE_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Create (id null) or update. Returns the row's id and its permanent slug. */
export async function saveLocationContent(
  locationId: string,
  id: string | null,
  draft: LocationContentDraft,
  kind: LocationContentKind = 'post',
): Promise<{ id: string; slug: string; published: boolean }> {
  const { data, error } = await supabase.rpc('save_location_content', {
    p_location: locationId,
    p_id: id,
    p_content: {
      kind,
      title: draft.title.trim(),
      body: draft.body,
      cover_url: draft.cover_url ?? '',
      cover_aspect: draft.cover_aspect,
      published: draft.published,
      ...(draft.listed === undefined ? {} : { listed: draft.listed }),
      // Midday, so the date reads the same in any time zone nearby.
      published_at: draft.published_on ? `${draft.published_on}T12:00:00` : '',
    },
  });
  if (error) throw error;
  return data as { id: string; slug: string; published: boolean };
}

/** Move one place up or down among its location's content of the same kind. */
export async function moveLocationContent(id: string, up: boolean): Promise<void> {
  const { error } = await supabase.rpc('move_location_content', { p_id: id, p_up: up });
  if (error) throw error;
}

export async function deleteLocationContent(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_location_content', { p_id: id });
  if (error) throw error;
}

/**
 * A store or club's address WITHOUT the "@": battleplan.app/mini-myths.
 *
 * The "@" address stays the real one. A bare name is a second way in, for an
 * address read out loud or printed on a flyer, and it lands on "/@name" — so
 * there is still one address per page for links, previews and the canonical
 * tag. Three things keep it narrow:
 *
 *   - Only a STORE OR CLUB answers. A player's page is "/@handle" and nothing
 *     else: a bare word is never looked up as a person.
 *   - Every route an app declares wins. This is asked only by the catch-all,
 *     about a word nothing else claimed (and, in BattlePack, after the word
 *     turned out not to be an event's address).
 *   - A profile the reader may not see answers exactly as a name nobody has.
 *
 * Returns undefined while asking, the location's slug when there is one, and
 * null when there is not. Pass null to ask nothing.
 */
export function useBareLocation(name: string | null): string | null | undefined {
  const askable = !!name && /^[a-z0-9][a-z0-9-]{0,63}$/i.test(name);
  // The answer is kept WITH the name it answers, so a name that has just
  // changed reads as "asking" on that very render rather than showing the
  // last name's answer for a frame.
  const [answer, setAnswer] = useState<{ name: string; slug: string | null } | null>(null);
  useEffect(() => {
    if (!askable || !name) return;
    let cancelled = false;
    supabase.rpc('get_location_profile', { p_handle: name })
      .then(({ data }) => {
        if (cancelled) return;
        const found = (data as { location?: { slug?: string | null } } | null)?.location?.slug;
        setAnswer({ name, slug: found || null });
      }, () => { if (!cancelled) setAnswer({ name, slug: null }); });
    return () => { cancelled = true; };
  }, [askable, name]);
  if (!askable) return null;
  return answer?.name === name ? answer.slug : undefined;
}
