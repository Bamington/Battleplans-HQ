/**
 * FinishedMinisSlide.tsx — photos of what you finished painting this year.
 *
 * Takes two to six photos and fills the same block whichever it gets; any
 * beyond six are ignored. A photo that won't load leaves its tile coloured
 * rather than showing a broken image.
 */

import { useState, type Ref } from 'react';
import WrappedSlide from '../WrappedSlide';
import { BENCH_COLORS } from '../theme';

export interface FinishedMinisSlideProps {
  year: number;
  /** Photo URLs, best first. Two to six. */
  photos: string[];
  /** Minis painted this year, not photos. */
  total: number;
  ref?: Ref<HTMLDivElement>;
}

const GAP = 4;
const FULL = 360;
const HALF = (FULL - GAP) / 2;

/** Tiles per photo count, in order. Every layout is 476px tall. */
const LAYOUTS: Record<number, [width: number, height: number][]> = {
  2: [[FULL, 236], [FULL, 236]],
  3: [[FULL, 260], [HALF, 212], [HALF, 212]],
  4: [[HALF, 236], [HALF, 236], [HALF, 236], [HALF, 236]],
  5: [[FULL, 188], [HALF, 140], [HALF, 140], [HALF, 140], [HALF, 140]],
  6: [[HALF, 172], [HALF, 172], [HALF, 148], [HALF, 148], [HALF, 148], [HALF, 148]],
};

const Tile = ({ url, width, height }: { url: string; width: number; height: number }) => {
  const [failed, setFailed] = useState(false);
  return (
    <div className="shrink-0 overflow-hidden" style={{ width, height, background: '#7c2d12' }}>
      {!failed && (
        // crossOrigin so the copy the browser caches is one the export may read.
        <img
          src={url}
          alt="A finished miniature"
          crossOrigin="anonymous"
          draggable={false}
          onError={() => setFailed(true)}
          className="block w-full h-full object-cover"
        />
      )}
    </div>
  );
};

const FinishedMinisSlide = ({ year, photos, total, ref }: FinishedMinisSlideProps) => {
  const shown = photos.slice(0, 6);
  const layout = LAYOUTS[shown.length];
  if (!layout) return null;

  return (
    <WrappedSlide ref={ref} year={year} colors={BENCH_COLORS} label="Finished miniatures">
      <div className="absolute inset-x-0 top-0 flex flex-wrap" style={{ gap: GAP }}>
        {shown.map((url, i) => <Tile key={url} url={url} width={layout[i][0]} height={layout[i][1]} />)}
      </div>
      <h2
        className="absolute inset-x-7 top-[496px] font-heading text-[44px] leading-[0.95]"
        style={{ color: BENCH_COLORS.accent }}
      >
        Fresh off the desk
      </h2>
      <p className="absolute inset-x-7 top-[546px] font-medium">
        From the {total.toLocaleString()} minis you finished.
      </p>
    </WrappedSlide>
  );
};

export default FinishedMinisSlide;
