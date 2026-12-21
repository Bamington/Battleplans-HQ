/**
 * themeCatalogue.ts — loads the `event_themes` rows into lib/themes.ts, and
 * writes them for the Theme Editor.
 *
 * Kept apart from themes.ts so the rules there stay plain functions with no
 * Supabase client behind them (and testable as such).
 *
 * WHO SEES WHAT is the database's call (20261222100000): everyone reads Public
 * themes and any theme an event uses, platform admins read drafts too. So the
 * one query below gives each reader exactly the list their pages need, and the
 * picker narrows it further (themesFor).
 */

import { useEffect, useSyncExternalStore } from 'react';
import { supabase } from './supabase';
import {
  getThemeCatalogue, pickDefaultTheme, pickStartingTheme, setThemeCatalogue, subscribeThemeCatalogue,
  type Theme, type ThemeColorKey, type ThemeStatus,
} from './themes';

const TEXTURE_BUCKET = 'theme-textures';

interface ThemeRow {
  key: string;
  name: string;
  description: string;
  texture_url: string | null;
  texture_scale: number | string;
  texture_rotation: number;
  default_color: ThemeColorKey;
  status: ThemeStatus;
  sort_order: number;
  event_theme_games: { game_id: string }[] | null;
}

const COLUMNS =
  'key, name, description, texture_url, texture_scale, texture_rotation, default_color, status, sort_order, event_theme_games(game_id)';

function fromRow(r: ThemeRow): Theme {
  return {
    key: r.key,
    name: r.name,
    description: r.description,
    texture: r.texture_url,
    // numeric comes back as a string.
    scale: Number(r.texture_scale),
    rotation: r.texture_rotation,
    defaultColor: r.default_color,
    games: (r.event_theme_games ?? []).map(g => g.game_id),
    status: r.status,
    sortOrder: r.sort_order,
  };
}

let loading: Promise<void> | null = null;

/**
 * Fetch the rows once per page load (again with `force`, after an edit). A
 * failure leaves the catalogue as it was: every event then shows Battlepack,
 * which is a fine way to be wrong.
 */
export function loadThemes(force = false): Promise<void> {
  if (loading && !force) return loading;
  loading = (async () => {
    const { data, error } = await supabase.from('event_themes').select(COLUMNS).order('sort_order');
    if (error) { console.error('Could not load event themes', error); loading = null; return; }
    setThemeCatalogue((data as unknown as ThemeRow[]).map(fromRow));
  })();
  return loading;
}

/**
 * The loaded themes, re-rendering the caller when they arrive or change. Every
 * page that themes anything calls this, so a page opened cold paints in its
 * theme the moment the rows land.
 */
export function useThemeCatalogue(): readonly Theme[] {
  const list = useSyncExternalStore(subscribeThemeCatalogue, getThemeCatalogue);
  useEffect(() => { void loadThemes(); }, []);
  return list;
}

/** What a new event in this game starts with — see pickDefaultTheme. */
export async function defaultThemeForGame(gameId: string | null | undefined) {
  await loadThemes();
  return pickDefaultTheme(getThemeCatalogue(), gameId);
}

/**
 * A new event's theme: its game's, else its hosts' (club first, then venue),
 * read from their profile pages. A page this person cannot read (a private
 * club they only organise for) simply doesn't count.
 */
export async function startingThemeFor(gameId: string | null | undefined, hostIds: readonly (string | null | undefined)[]) {
  await loadThemes();
  const ids = hostIds.filter((id): id is string => !!id);
  let hosts: { theme: string | null; theme_color: string | null }[] = [];
  if (ids.length && !pickDefaultTheme(getThemeCatalogue(), gameId).theme) {
    const { data } = await supabase.from('location_profiles').select('location_id, theme, theme_color').in('location_id', ids);
    const rows = (data ?? []) as { location_id: string; theme: string | null; theme_color: string | null }[];
    hosts = ids.map(id => rows.find(r => r.location_id === id)).filter((r): r is NonNullable<typeof r> => !!r);
  }
  return pickStartingTheme(getThemeCatalogue(), gameId, hosts);
}

// ── Writes (Theme Editor; platform admins only, by policy) ──────────────────

/** A theme's key, made from its name: lower-case words joined by hyphens. */
export function themeKeyFromName(name: string): string {
  return name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
}

/**
 * Upload a texture for a theme. A NEW object every time (`<key>/<stamp>.jpg`),
 * never an overwrite: a cached event page may still hold the old address.
 */
export async function uploadThemeTexture(key: string, blob: Blob): Promise<string> {
  const path = `${key}/${Date.now()}.jpg`;
  const { error } = await supabase.storage.from(TEXTURE_BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return supabase.storage.from(TEXTURE_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Insert or update one theme and replace its games. */
export async function saveTheme(t: Theme, isNew: boolean): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  const row = {
    key: t.key,
    name: t.name.trim(),
    description: t.description.trim(),
    texture_url: t.texture,
    texture_scale: t.scale,
    texture_rotation: t.rotation,
    default_color: t.defaultColor ?? 'green',
    status: t.status,
    sort_order: t.sortOrder,
    updated_at: new Date().toISOString(),
    updated_by: auth.user?.id ?? null,
  };
  const { error } = isNew
    ? await supabase.from('event_themes').insert(row)
    : await supabase.from('event_themes').update(row).eq('key', t.key);
  if (error) throw error;

  const { error: delError } = await supabase.from('event_theme_games').delete().eq('theme_key', t.key);
  if (delError) throw delError;
  if (t.games.length) {
    const { error: insError } = await supabase.from('event_theme_games')
      .insert(t.games.map(game_id => ({ theme_key: t.key, game_id })));
    if (insError) throw insError;
  }
  await loadThemes(true);
}

/** Delete a theme. Events naming it show Battlepack from then on. */
export async function deleteTheme(key: string): Promise<void> {
  const { error } = await supabase.from('event_themes').delete().eq('key', key);
  if (error) throw error;
  await loadThemes(true);
}

/** How many events use each theme, by key. */
export async function themeUsage(): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc('event_theme_usage');
  if (error) throw error;
  const out: Record<string, number> = {};
  for (const r of (data ?? []) as { theme_key: string; events: number }[]) out[r.theme_key] = Number(r.events);
  return out;
}

/** How many club and store pages wear each theme (admins only). */
export async function themePageUsage(): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc('event_theme_location_usage');
  if (error) throw error;
  const out: Record<string, number> = {};
  for (const r of (data ?? []) as { theme_key: string; locations: number }[]) out[r.theme_key] = Number(r.locations);
  return out;
}
