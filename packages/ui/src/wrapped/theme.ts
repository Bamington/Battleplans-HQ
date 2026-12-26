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

/** What users see this called. The code says "wrapped" either way. */
export const WRAPPED_NAME = 'Battleplan Wrapped';

export interface SlideColors {
  background: string;
  text: string;
  /** Headline accent. */
  accent: string;
  /** The small line at the foot of the slide. */
  footer: string;
}

export const BENCH_COLORS: SlideColors = {
  background: '#431407',
  text: '#ffffff',
  accent: '#fcd34d',
  footer: '#fde68a',
};
