/**
 * FinishedMinisSlide.tsx — photos of what you finished painting this year.
 *
 * Takes two to six photos and fills the same block whichever it gets; any
 * beyond six are ignored. The photos take all the height the words don't need,
 * so they are what grows on a taller screen. A photo that won't load leaves
 * its tile coloured rather than showing a broken image.
 */

import { useState, type Ref } from 'react';
import WrappedSlide from '../WrappedSlide';
import { BENCH_COLORS, u } from '../theme';

export interface FinishedMinisSlideProps {
  year: number;
  /** Photo URLs, best first. Two to six. */
  photos: string[];
  /** Minis painted this year, not photos. */
  total: number;
  ref?: Ref<HTMLDivElement>;
}

/** Rows per photo count: how many photos each holds, and its share of the height. */
const LAYOUTS: Record<number, { photos: number; share: number }[]> = {
  2: [{ photos: 1, share: 1 }, { photos: 1, share: 1 }],
  3: [{ photos: 1, share: 1.2 }, { photos: 2, share: 1 }],
  4: [{ photos: 2, share: 1 }, { photos: 2, share: 1 }],
  5: [{ photos: 1, share: 1.3 }, { photos: 2, share: 1 }, { photos: 2, share: 1 }],
  6: [{ photos: 2, share: 1.15 }, { photos: 2, share: 1 }, { photos: 2, share: 1 }],
};

const Tile = ({ url }: { url: string }) => {
  const [failed, setFailed] = useState(false);
  return (
    <div className="relative flex-1 min-w-0 overflow-hidden" style={{ background: '#7c2d12' }}>
      {!failed && (
        // crossOrigin so the copy the browser caches is one the export may read.
        <img
          src={url}
          alt="A finished miniature"
          crossOrigin="anonymous"
          draggable={false}
          onError={() => setFailed(true)}
          className="absolute inset-0 block w-full h-full object-cover"
        />
      )}
    </div>
  );
};

const FinishedMinisSlide = ({ year, photos, total, ref }: FinishedMinisSlideProps) => {
  const shown = photos.slice(0, 6);
  const layout = LAYOUTS[shown.length];
  if (!layout) return null;

  let next = 0;
  const rows = layout.map(row => ({ share: row.share, urls: shown.slice(next, next += row.photos) }));

  return (
    <WrappedSlide ref={ref} year={year} colors={BENCH_COLORS} label="Finished miniatures">
      <div className="flex-1 min-h-0 flex flex-col" style={{ gap: u(4) }}>
        {rows.map(row => (
          <div key={row.urls[0]} className="min-h-0 flex" style={{ flex: `${row.share} 1 0px`, gap: u(4) }}>
            {row.urls.map(url => <Tile key={url} url={url} />)}
          </div>
        ))}
      </div>
      <div className="shrink-0" style={{ padding: `${u(24)} ${u(28)} ${u(14)}` }}>
        <div
          role="heading"
          aria-level={2}
          className="font-heading"
          style={{ color: BENCH_COLORS.accent, fontSize: u(44), lineHeight: 1 }}
        >
          Fresh off the desk
        </div>
        <div className="font-medium" style={{ marginTop: u(6) }}>
          From the {total.toLocaleString()} minis you finished.
        </div>
      </div>
    </WrappedSlide>
  );
};

export default FinishedMinisSlide;
