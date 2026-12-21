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
 * - `theme`, one of THEMES by key. Null, or a key this build does not know, is
 *   the plain Battlepack theme. A theme other than that brings a background
 *   texture, drawn behind the event card at TEXTURE_OPACITY.
 *
 * The colour is a separate choice on every theme, textured or not.
 *
 * THEME_COLORS and the database CHECK `battlepacks_theme_color_check` have to
 * agree; the CHECK learns a new colour first. THEMES needs no migration.
 *
 * Red is deliberately absent for now: it reads as the danger colour, and a red
 * event would make "Leave event" look like decoration (Chris, 2026-12-21).
 */

import type { CSSProperties } from 'react';
import grimdarkFuture from '../assets/themes/grimdark-future.jpg';
import grimdarkPast from '../assets/themes/grimdark-past.jpg';
import sportsball from '../assets/themes/sportsball.jpg';
import galaxyAtWar from '../assets/themes/galaxy-at-war.jpg';
import steelGiants from '../assets/themes/steel-giants.jpg';
import capesAndCowls from '../assets/themes/capes-and-cowls.jpg';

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
 */
export function themeColorVars(key: string | null | undefined): CSSProperties {
  const color = themeColor(key);
  if (color.key === DEFAULT_THEME_COLOR.key) return {};
  const vars: Record<string, string> = {};
  SHADES.forEach((shade, i) => { vars[`--color-primary-${shade}`] = color.scale[i]; });
  return vars as CSSProperties;
}

// ── Themes ──────────────────────────────────────────────────────────────────

export interface Theme {
  /** Stored in `battlepacks.theme`. Never changes once a pack can hold it. */
  key: string;
  name: string;
  /** One line under the name in the picker. */
  description: string;
  /** The background texture, or null for none. Drawn at TEXTURE_OPACITY. */
  texture: string | null;
  /** CSS background-size for one tile, e.g. '64px' — or 'cover' for one image. */
  textureSize?: string;
  /**
   * The games (by slug) this theme is made for. The picker lists a pack's
   * game's themes first; an empty list suits any game.
   */
  games: readonly string[];
  /**
   * The colour picking this theme switches the event to. The organiser can
   * change it straight after. Absent: picking the theme leaves the colour as
   * it was (Battlepack itself, so switching back loses nobody's colour).
   */
  defaultColor?: ThemeColorKey;
}

/**
 * The texture is drawn at this opacity, at runtime, over the page's own dark
 * background. Texture files are therefore made at full strength.
 */
export const TEXTURE_OPACITY = 0.1;

export const DEFAULT_THEME_KEY = 'battlepack';

export const THEMES: readonly Theme[] = [
  {
    key: DEFAULT_THEME_KEY,
    name: 'Battlepack',
    description: 'Plain and clean — just your colour.',
    texture: null,
    games: [],
  },

  // ── Game themes ──
  // WHITE-LABELLED, always: a theme is named for the feel, never for the game
  // or its maker, and carries no official fonts, logos or art. The game
  // slugs below only decide which themes the picker offers first.
  //
  // Textures come from the licensed set in Chris's Drive (08. Assets), each a
  // 4096px seamless PNG shrunk to a 1024px JPEG (quality 80) and shown as a
  // 400px tile: Sci-Fi Panels (10), Aged Wood Planks (9), Stylized Grass (2),
  // Sci-Fi Panels (16), (4) and (12), in the order below. Pick even textures with no
  // one-off feature, or the repeat shows at every tile.
  //
  // MOST OF THE SET HAS LIGHTING BAKED IN — darker edges, a brighter side —
  // and a tiled page shows that as a grid. The wood and the grass were fixed
  // before saving: a 30px border trimmed off a 1200px copy, the last 110px
  // cross-faded into the first on both axes, then the brightness evened out
  // by dividing by an 8×8 blurred copy. Stone with mortar lines ghosts at
  // the cross-fade, which is why Grimdark Past is wood.
  {
    key: 'grimdark-future',
    name: 'Grimdark Future',
    description: 'Gothic war among the stars.',
    texture: grimdarkFuture,
    textureSize: '400px',
    games: [
      'warhammer-40-000', 'kill-team', 'horus-heresy', 'necromunda',
      'halo-flashpoint', 'starcraft',
    ],
    defaultColor: 'yellow',
  },
  {
    key: 'grimdark-past',
    name: 'Grimdark Past',
    description: 'Rough timber and endless battle.',
    texture: grimdarkPast,
    textureSize: '400px',
    games: [
      'age-of-sigmar', 'warcry', 'warhammer-old-world', 'warhammer-underworlds',
      'warcrow', 'warcrow-adventures', 'bolt-action',
    ],
    defaultColor: 'orange',
  },
  {
    key: 'sportsball',
    name: 'Sportsball',
    description: 'Fantasy football, with casualties.',
    texture: sportsball,
    textureSize: '400px',
    games: ['blood-bowl'],
    defaultColor: 'green',
  },
  {
    key: 'galaxy-at-war',
    name: 'Galaxy at War',
    description: 'Blasters and starfighters across the stars.',
    texture: galaxyAtWar,
    textureSize: '400px',
    games: [
      'star-wars-legion', 'star-wars-shatterpoint', 'star-wars-x-wing',
      'star-wars-unlimited', 'star-wars-the-deck-building-game',
    ],
    defaultColor: 'sky',
  },
  {
    key: 'steel-giants',
    name: 'Steel Giants',
    description: 'Towering war machines, toe to toe.',
    texture: steelGiants,
    textureSize: '400px',
    games: ['battletech', 'gundam-assemble', 'gundam-tcg', 'titanicus'],
    defaultColor: 'orange',
  },
  {
    key: 'capes-and-cowls',
    name: 'Capes & Cowls',
    description: 'Super-powered brawls on city streets.',
    texture: capesAndCowls,
    textureSize: '400px',
    games: [
      'marvel-crisis-protocol', 'marvel-united', 'marvel-champions',
      'marvel-dice-throne', 'marvel-splendour',
    ],
    defaultColor: 'blue',
  },
];

/** The theme a pack names, or Battlepack for null and anything unknown. */
export function theme(key: string | null | undefined): Theme {
  return THEMES.find(t => t.key === key) ?? THEMES[0];
}

/**
 * What a NEW event in this game starts with: the first theme made for the
 * game, and that theme's colour. Battlepack (both null) for a game with no
 * theme, or no game. Only createPack asks — an existing event keeps whatever
 * it has, and the organiser can change either straight away.
 */
export function defaultThemeFor(gameSlug: string | null | undefined): {
  theme: string | null; theme_color: ThemeColorKey | null;
} {
  const t = gameSlug ? THEMES.find(x => x.games.includes(gameSlug)) : undefined;
  if (!t) return { theme: null, theme_color: null };
  return {
    theme: t.key,
    theme_color: t.defaultColor && t.defaultColor !== DEFAULT_THEME_COLOR.key ? t.defaultColor : null,
  };
}

/**
 * THEMES in the order the picker offers them: Battlepack first, then the
 * themes made for this game, then the rest.
 */
export function themesFor(gameSlug: string | null | undefined): Theme[] {
  const [plain, ...rest] = THEMES;
  const forGame = gameSlug ? rest.filter(t => t.games.includes(gameSlug)) : [];
  return [plain, ...forGame, ...rest.filter(t => !forGame.includes(t))];
}

/**
 * Style for the texture layer: an absolutely positioned, pointer-events-none
 * element as the first child of the themed area. Null when the theme has no
 * texture, so the caller draws nothing.
 *
 * The texture FADES: full strength (TEXTURE_OPACITY) at the bottom of the
 * themed area, nothing at the top, as the Figma example masks it. A mask,
 * not a gradient over the image, so it works whatever the page colour.
 */
/** Opaque at the bottom, clear at the top. */
const TEXTURE_FADE = 'linear-gradient(to top, black, transparent)';

export function textureLayerStyle(key: string | null | undefined): CSSProperties | null {
  const t = theme(key);
  if (!t.texture) return null;
  return {
    backgroundImage: `url("${t.texture}")`,
    backgroundRepeat: t.textureSize === 'cover' ? 'no-repeat' : 'repeat',
    backgroundSize: t.textureSize ?? 'auto',
    backgroundPosition: 'center top',
    opacity: TEXTURE_OPACITY,
    maskImage: TEXTURE_FADE,
    WebkitMaskImage: TEXTURE_FADE,
  };
}
