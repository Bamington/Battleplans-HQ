/**
 * themes.ts — an event's colour and look.
 *
 * Two choices on the pack (20261221100000), both nullable:
 *
 * - `theme_color`, one of THEME_COLORS. Null is Battlepack Green. Every
 *   BattlePack component is coloured from the `--color-primary-*` scale, so a
 *   colour is applied by setting that scale on the element around the event
 *   (themeStyle) and everything inside follows. The app's own chrome — the
 *   navbar, the logo — sits outside that element and stays green: the theme is
 *   the event's, not the app's.
 * - `theme`, a theme's key. Null, or a key with no theme behind it, is the
 *   plain Battlepack theme. Every other theme is a row in `event_themes`
 *   (20261222100000), made in the Theme Editor, and may bring a background
 *   texture, drawn behind the event card at TEXTURE_OPACITY.
 *
 * The colour is a separate choice on every theme, textured or not.
 *
 * THEME_COLORS and the database CHECK `battlepacks_theme_color_check` have to
 * agree; the CHECK learns a new colour first. A new theme needs no code at
 * all: it is a row. This file holds the rules; lib/themeCatalogue.ts loads the
 * rows into it.
 *
 * Red is deliberately absent for now: it reads as the danger colour, and a red
 * event would make "Leave event" look like decoration (Chris, 2026-12-21).
 */

import type { CSSProperties } from 'react';

// ── Colours ─────────────────────────────────────────────────────────────────

/** The primary scale, 50 → 950, as Tailwind names its shades. */
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
type Scale = readonly [string, string, string, string, string, string, string, string, string, string, string];

export type ThemeColorKey = 'green' | 'orange' | 'yellow' | 'sky' | 'blue' | 'violet' | 'pink';

export interface ThemeColor {
  key: ThemeColorKey;
  /** What the organiser reads under the swatch. */
  name: string;
  scale: Scale;
}

/**
 * In the order the picker shows them. The first is the default, and its scale
 * is the one in apps/battlepack/src/index.css — keep the two the same.
 */
export const THEME_COLORS: readonly ThemeColor[] = [
  { key: 'green',  name: 'Battlepack Green', scale: ['#f0fdf4', '#dcfce7', '#bbf7d0', '#86efac', '#4ade80', '#22c55e', '#16a34a', '#15803d', '#166534', '#14532d', '#052e16'] },
  { key: 'orange', name: 'Ember',  scale: ['#fff7ed', '#ffedd5', '#fed7aa', '#fdba74', '#fb923c', '#f97316', '#ea580c', '#c2410c', '#9a3412', '#7c2d12', '#431407'] },
  { key: 'yellow', name: 'Gold',   scale: ['#fefce8', '#fef9c3', '#fef08a', '#fde047', '#facc15', '#eab308', '#ca8a04', '#a16207', '#854d0e', '#713f12', '#422006'] },
  { key: 'sky',    name: 'Frost',  scale: ['#f0f9ff', '#e0f2fe', '#bae6fd', '#7dd3fc', '#38bdf8', '#0ea5e9', '#0284c7', '#0369a1', '#075985', '#0c4a6e', '#082f49'] },
  { key: 'blue',   name: 'Cobalt', scale: ['#eff6ff', '#dbeafe', '#bfdbfe', '#93c5fd', '#60a5fa', '#3b82f6', '#2563eb', '#1d4ed8', '#1e40af', '#1e3a8a', '#172554'] },
  { key: 'violet', name: 'Warp',   scale: ['#f5f3ff', '#ede9fe', '#ddd6fe', '#c4b5fd', '#a78bfa', '#8b5cf6', '#7c3aed', '#6d28d9', '#5b21b6', '#4c1d95', '#2e1065'] },
  { key: 'pink',   name: 'Rose',   scale: ['#fdf2f8', '#fce7f3', '#fbcfe8', '#f9a8d4', '#f472b6', '#ec4899', '#db2777', '#be185d', '#9d174d', '#831843', '#500724'] },
];

export const DEFAULT_THEME_COLOR: ThemeColor = THEME_COLORS[0];

/** The colour a pack names, or the default for null and anything unknown. */
export function themeColor(key: string | null | undefined): ThemeColor {
  return THEME_COLORS.find(c => c.key === key) ?? DEFAULT_THEME_COLOR;
}

/**
 * The `--color-primary-*` scale for a colour, as inline style for the element
 * around the event. Empty for the default, so a green event renders exactly as
 * every event did before themes — inheriting the app's own scale.
 *
 * `{ explicit: true }` is for a club or store page, which every app shows:
 * there null is the app's own accent and only a written 'green' is green.
 */
export function themeColorVars(key: string | null | undefined, opts: { explicit?: boolean } = {}): CSSProperties {
  if (opts.explicit && !key) return {};
  const color = themeColor(key);
  if (color.key === DEFAULT_THEME_COLOR.key && !(opts.explicit && key === color.key)) return {};
  const vars: Record<string, string> = {};
  SHADES.forEach((shade, i) => { vars[`--color-primary-${shade}`] = color.scale[i]; });
  return vars as CSSProperties;
}

// ── Themes ──────────────────────────────────────────────────────────────────

export type ThemeStatus = 'draft' | 'public';

export interface Theme {
  /** Stored in `battlepacks.theme`. Made from the name on first save; never changes. */
  key: string;
  name: string;
  /** One line under the name in the picker. */
  description: string;
  /** The background texture's public URL, or null for none. Drawn at TEXTURE_OPACITY. */
  texture: string | null;
  /** Multiplies the TEXTURE_TILE_PX tile: 0.25 to 4. */
  scale: number;
  /** Turns the whole tiled layer, in degrees, 0 to 359. */
  rotation: number;
  /**
   * The colour picking this theme switches the event to. The organiser can
   * change it straight after. Absent (Battlepack only): picking the theme
   * leaves the colour as it was, so switching back loses nobody's colour.
   */
  defaultColor?: ThemeColorKey;
  /**
   * The games (by id) this theme is made for. The picker lists a pack's
   * game's themes first, and a NEW event in one of them starts in it.
   */
  games: readonly string[];
  /** Public: offered to everyone. Draft: offered to platform admins only. */
  status: ThemeStatus;
  sortOrder: number;
}

/**
 * The texture is drawn at this opacity, at runtime, over the page's own dark
 * background. Texture files are therefore made at full strength.
 */
export const TEXTURE_OPACITY = 0.1;
/** One tile's width at scale 1. */
export const TEXTURE_TILE_PX = 400;

export const DEFAULT_THEME_KEY = 'battlepack';

/**
 * The plain theme. NOT A ROW: it is what every event shows when it names no
 * theme, or one that has gone, so it cannot be edited, drafted or deleted.
 */
export const BATTLEPACK_THEME: Theme = {
  key: DEFAULT_THEME_KEY,
  name: 'Battlepack',
  description: 'Plain and clean — just your colour.',
  texture: null,
  scale: 1,
  rotation: 0,
  games: [],
  status: 'public',
  sortOrder: -1,
};

// ── The catalogue ───────────────────────────────────────────────────────────
//
// The rows, held here once loaded (lib/themeCatalogue.ts) so that theme(key)
// stays a plain synchronous lookup for every page. Until they arrive every
// key reads as Battlepack; pages subscribe (useThemeCatalogue) and re-render
// when they land.
//
// WHITE-LABELLED, always: a theme is named for the feel, never for the game
// or its maker, and carries no official fonts, logos or art.

let catalogue: readonly Theme[] = [];
const listeners = new Set<() => void>();

export function setThemeCatalogue(list: readonly Theme[]): void {
  catalogue = [...list].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  listeners.forEach(l => l());
}
export function getThemeCatalogue(): readonly Theme[] { return catalogue; }
export function subscribeThemeCatalogue(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The theme a pack names, or Battlepack for null and anything unknown. */
export function theme(key: string | null | undefined): Theme {
  return catalogue.find(t => t.key === key) ?? BATTLEPACK_THEME;
}

/**
 * What a NEW event in this game starts with: the first PUBLIC theme made for
 * the game, in that theme's colour. Battlepack (both null) for a game with no
 * theme, or no game. Only createPack asks — an existing event keeps whatever
 * it has, and the organiser can change either straight away.
 */
export function pickDefaultTheme(list: readonly Theme[], gameId: string | null | undefined): {
  theme: string | null; theme_color: ThemeColorKey | null;
} {
  const t = gameId
    ? [...list].sort((a, b) => a.sortOrder - b.sortOrder).find(x => x.status === 'public' && x.games.includes(gameId))
    : undefined;
  if (!t) return { theme: null, theme_color: null };
  return {
    theme: t.key,
    theme_color: t.defaultColor && t.defaultColor !== DEFAULT_THEME_COLOR.key ? t.defaultColor : null,
  };
}

/**
 * What a NEW event starts with, all told (Chris, 2026-12-21): its game's
 * theme first; failing that, its host's — the club running it, else the
 * venue — as that club or store page wears it; failing both, Battlepack.
 * A host's theme that has since been deleted is skipped. A page's 'green' is
 * an event's null, since green IS BattlePack's own accent.
 */
export function pickStartingTheme(
  list: readonly Theme[],
  gameId: string | null | undefined,
  hosts: readonly ({ theme: string | null; theme_color: string | null } | null | undefined)[] = [],
): { theme: string | null; theme_color: ThemeColorKey | null } {
  const fromGame = pickDefaultTheme(list, gameId);
  if (fromGame.theme) return fromGame;
  for (const h of hosts) {
    if (!h) continue;
    const key = h.theme && list.some(t => t.key === h.theme) ? h.theme : null;
    const color = THEME_COLORS.find(c => c.key === h.theme_color)?.key ?? null;
    if (!key && !color) continue;
    return { theme: key, theme_color: color && color !== DEFAULT_THEME_COLOR.key ? color : null };
  }
  return fromGame;
}

/**
 * The themes the picker offers, in order: Battlepack, then the ones made for
 * this game, then the rest. Drafts only for platform admins — but always the
 * pack's current theme, even a draft, so its tile is never missing.
 */
export function themesFor(
  gameId: string | null | undefined,
  { includeDrafts = false, current }: { includeDrafts?: boolean; current?: string | null } = {},
  list: readonly Theme[] = catalogue,
): Theme[] {
  const offered = list.filter(t => t.status === 'public' || includeDrafts || t.key === current);
  const forGame = gameId ? offered.filter(t => t.games.includes(gameId)) : [];
  return [BATTLEPACK_THEME, ...forGame, ...offered.filter(t => !forGame.includes(t))];
}

// ── The texture layer ───────────────────────────────────────────────────────

/** Opaque at the bottom, clear at the top. */
const TEXTURE_FADE = 'linear-gradient(to top, black, transparent)';

/** The class that draws the texture: see `.theme-texture` in index.css. */
export const TEXTURE_CLASS = 'theme-texture';

/**
 * Style for the texture layer — an absolutely positioned, pointer-events-none
 * element with TEXTURE_CLASS, as the first child of the themed area. Null when
 * the theme has no texture, so the caller draws nothing. Takes a key, or a
 * Theme itself for the editor's unsaved preview.
 *
 * Two layers, because CSS cannot rotate a tiled background: THIS element holds
 * still and carries the opacity and the fade (bottom to top, as the Figma
 * example masks it), and its ::before carries the tiles, oversized and rotated
 * so the corners stay covered at any angle. The values reach ::before as CSS
 * variables.
 */
export function textureLayerStyle(t: Theme | string | null | undefined): CSSProperties | null {
  const th = typeof t === 'object' && t !== null ? t : theme(t);
  if (!th.texture) return null;
  return {
    '--tex-url': `url("${th.texture}")`,
    '--tex-size': `${Math.round(TEXTURE_TILE_PX * th.scale)}px`,
    '--tex-rot': `${th.rotation}deg`,
    opacity: TEXTURE_OPACITY,
    maskImage: TEXTURE_FADE,
    WebkitMaskImage: TEXTURE_FADE,
  } as CSSProperties;
}
