/**
 * WrappedSlide.tsx — the frame every Wrapped slide is drawn in.
 *
 * SIZE. It fills whatever box its parent gives it, staying a portrait between
 * MIN_RATIO (a tall phone) and MAX_RATIO (a tablet), centred if the box is
 * outside that range. So the parent must have a height.
 *
 * WRITING A SLIDE. Two rules keep it working at every shape:
 *   1. Size everything with u(). One unit is 1/360 of a normal phone's width
 *      and grows with the slide, so type and spacing keep their proportions.
 *      Never px, never Tailwind text or spacing sizes.
 *   2. Let content flow. It sits in a flex column above the footer; give the
 *      part that can stretch (photos, a chart) `flex-1 min-h-0`, and it takes
 *      up the difference between a short phone and a tall one. Don't place
 *      things at fixed heights: that is how text ends up overlapping.
 *
 * And one for the shared image: use <div role="heading"> and <div>, not <h2>
 * and <p>. The export copies each element's styles but on some phones loses
 * "no margin", and the browser's own heading and paragraph margins come back.
 *
 * Pass `ref` to export it (see exportSlide.ts).
 */

import type { CSSProperties, ReactNode, Ref } from 'react';
import { MAX_RATIO, MIN_RATIO, SLIDE_HEIGHT, SLIDE_WIDTH, WRAPPED_NAME, u, type SlideColors } from './theme';

export interface WrappedSlideProps {
  year: number;
  colors: SlideColors;
  /** What the slide is about, for screen readers. */
  label: string;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

const WrappedSlide = ({ year, colors, label, children, ref }: WrappedSlideProps) => (
  // Measures the space on offer, so the slide inside can fit it.
  <div className="w-full h-full flex items-center justify-center" style={{ containerType: 'size' }}>
    <div
      ref={ref}
      role="group"
      aria-label={label}
      className="relative shrink-0 overflow-hidden font-body"
      style={{
        containerType: 'size',
        width: `min(100cqw, 100cqh * ${MAX_RATIO})`,
        height: `min(100cqh, 100cqw / ${MIN_RATIO})`,
        background: colors.background,
        color: colors.text,
      }}
    >
      <div
        className="w-full h-full flex flex-col"
        style={{
          '--u': `min(100cqw / ${SLIDE_WIDTH}, 100cqh / ${SLIDE_HEIGHT})`,
          fontSize: u(16),
          lineHeight: 1.35,
          textWrap: 'balance',
        } as CSSProperties}
      >
        <div className="flex-1 min-h-0 flex flex-col">{children}</div>
        <div
          // relative: stays above a slide's full-height background shapes.
          className="relative shrink-0 flex justify-between font-medium"
          style={{ color: colors.footer, fontSize: u(12), padding: `${u(16)} ${u(28)} ${u(22)}` }}
        >
          <span>{WRAPPED_NAME} {year}</span>
          <span>battleplan.app</span>
        </div>
      </div>
    </div>
  </div>
);

export default WrappedSlide;
