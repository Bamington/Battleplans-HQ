/**
 * WrappedSlide.tsx — the frame every Wrapped slide is drawn in.
 *
 * Always exactly 360 × 640, whatever the screen: the same element is shown and
 * turned into the shared image, so the two can't disagree. To show it at
 * another size, scale a WRAPPER around it, never the slide.
 *
 * Pass `ref` to export it (see exportSlide.ts).
 *
 * USAGE:
 *   <WrappedSlide ref={slideRef} year={2026} colors={BENCH_COLORS} label="Finished miniatures">
 *     …absolutely positioned content…
 *   </WrappedSlide>
 */

import type { ReactNode, Ref } from 'react';
import { SLIDE_HEIGHT, SLIDE_WIDTH, WRAPPED_NAME, type SlideColors } from './theme';

export interface WrappedSlideProps {
  year: number;
  colors: SlideColors;
  /** What the slide is about, for screen readers. */
  label: string;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

const WrappedSlide = ({ year, colors, label, children, ref }: WrappedSlideProps) => (
  <div
    ref={ref}
    role="group"
    aria-label={label}
    className="relative shrink-0 overflow-hidden font-body text-base leading-snug"
    style={{ width: SLIDE_WIDTH, height: SLIDE_HEIGHT, background: colors.background, color: colors.text }}
  >
    {children}
    <div
      className="absolute inset-x-7 bottom-[22px] flex justify-between text-xs font-medium"
      style={{ color: colors.footer }}
    >
      <span>{WRAPPED_NAME} {year}</span>
      <span>battleplan.app</span>
    </div>
  </div>
);

export default WrappedSlide;
