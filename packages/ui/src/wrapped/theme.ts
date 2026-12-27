/**
 * theme.ts — what every Wrapped slide agrees on: its size, the feature's name,
 * and each chapter's colours.
 *
 * Colours are fixed hex values, NOT `primary-*`. A slide belongs to the app its
 * stats came from, so BattleBench's slides stay amber when BattlePlan opens
 * them.
 */

/**
 * The shape a slide is DESIGNED and EXPORTED at. On screen it flexes to the
 * device between the two ratios below; the shared image is always this one.
 */
export const SLIDE_WIDTH = 360;
export const SLIDE_HEIGHT = 640;
/** 360 × 640 becomes 1080 × 1920, the size phones' story formats use. */
export const EXPORT_SCALE = 3;

/** Width ÷ height: the tallest and the widest a slide gets on screen. */
export const MIN_RATIO = 9 / 20;
export const MAX_RATIO = 2 / 3;

/** A length in slide units: u(28) is 28px on a 360 × 640 slide. */
export const u = (n: number) => `calc(var(--u) * ${n})`;

/** The gap between a slide's words and its left and right edges. */
export const EDGE = 28;
/** What that leaves for them. */
export const CONTENT_WIDTH = SLIDE_WIDTH - EDGE * 2;

/** What users see this called. The code says "wrapped" either way. */
export const WRAPPED_NAME = 'Battleplan After Action Report';

/** Winning is always green and losing always red. Nothing else is either. */
export const WIN = '#4ade80';
export const LOSS = '#f87171';

export interface SlideColors {
  background: string;
  text: string;
  /** Headline accent. */
  accent: string;
  /** The small line at the foot of the slide. */
  footer: string;
}

/** BattlePlan: violet, dark to light. */
export const PLAN = {
  deep:  { background: '#2e1065', text: '#ffffff', accent: '#c4b5fd', footer: '#ddd6fe' },
  dark:  { background: '#4c1d95', text: '#ffffff', accent: '#a78bfa', footer: '#ddd6fe' },
  light: { background: '#ddd6fe', text: '#2e1065', accent: '#5b21b6', footer: '#2e1065' },
} satisfies Record<string, SlideColors>;

/** BattlePack: emerald, dark to light. */
export const PACK = {
  deep:   { background: '#064e3b', text: '#ffffff', accent: '#6ee7b7', footer: '#a7f3d0' },
  bright: { background: '#34d399', text: '#022c22', accent: '#022c22', footer: '#022c22' },
  light:  { background: '#a7f3d0', text: '#022c22', accent: '#065f46', footer: '#022c22' },
} satisfies Record<string, SlideColors>;

/** BattleBench: amber, dark to light. */
export const BENCH = {
  deep:   { background: '#431407', text: '#ffffff', accent: '#fcd34d', footer: '#fde68a' },
  brown:  { background: '#78350f', text: '#ffffff', accent: '#fde68a', footer: '#fde68a' },
  amber:  { background: '#f59e0b', text: '#431407', accent: '#431407', footer: '#431407' },
  yellow: { background: '#fbbf24', text: '#431407', accent: '#431407', footer: '#431407' },
} satisfies Record<string, SlideColors>;

/** The opening and ending, which belong to no one app. */
export const NEUTRAL: SlideColors = { background: '#111113', text: '#ffffff', accent: '#ffffff', footer: '#d4d4d8' };
