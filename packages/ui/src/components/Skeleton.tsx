/**
 * Skeleton.tsx — grey placeholders in the shape of a list that is on its way.
 *
 * Renders bare cards with no wrapper, so it drops into whatever stack or grid
 * the real items would fill. Column uses it for every loading list; use it
 * directly for a list that isn't a Column.
 *
 * It waits a beat before fading in, so a quick load (a filter, a search) shows
 * nothing rather than a flicker. Screen readers hear `label` instead.
 *
 * USAGE:
 *   {loading ? <Skeleton /> : rows}
 *   {loading ? <Skeleton shape="card" count={4} /> : cards}
 */

import type { ReactNode } from 'react';

export interface SkeletonProps {
  /** `row` is a picture beside two lines; `card` a picture above them. */
  shape?: 'row' | 'card';
  /** How many to draw. */
  count?: number;
  /** Row height in px, when the real rows have a fixed one. */
  height?: number;
  /** What a screen reader is told. */
  label?: ReactNode;
}

const Lines = () => (
  <div className="flex-1 min-w-0 flex flex-col justify-center gap-2.5 p-3">
    <div className="h-4 w-3/5 rounded bg-neutral-700" />
    <div className="h-3 w-2/5 rounded bg-neutral-700/70" />
  </div>
);

const Skeleton = ({ shape = 'row', count = 4, height = 96, label = 'Loading…' }: SkeletonProps) => (
  <>
    <span role="status" className="sr-only">{label}</span>
    {Array.from({ length: count }, (_, i) => (
      <div key={i} aria-hidden="true" className="w-full shrink-0 animate-skeleton-in">
        <div
          className={`motion-safe:animate-pulse overflow-hidden rounded-lg border border-neutral-700 bg-neutral-800 flex ${shape === 'card' ? 'flex-col' : ''}`}
          style={shape === 'row' ? { height } : undefined}
        >
          <div className={`shrink-0 bg-neutral-700/50 ${shape === 'card' ? 'h-[260px] w-full' : 'w-24 max-w-1/4'}`} />
          <Lines />
        </div>
      </div>
    ))}
  </>
);

export default Skeleton;
