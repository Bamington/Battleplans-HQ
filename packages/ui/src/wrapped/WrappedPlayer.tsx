/**
 * WrappedPlayer.tsx — the story, one slide at a time. Fills its parent, which
 * must have a height.
 *
 * Moving about: tap the left third to go back and the rest to go on, swipe,
 * use the arrow keys, the Back and Next buttons, or a chapter's name.
 */

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import Button from '../components/Button';
import CloseCircle from '../icons/CloseCircle';
import type { Chapter, WrappedStory } from './buildWrapped';
import { canShareSlides } from './exportSlide';
import { WRAPPED_NAME } from './theme';
import WrappedShareSheet from './WrappedShareSheet';
import { SlideOnScreen } from './CountUp';
import WrappedSlideView from './WrappedSlideView';

export interface WrappedPlayerProps {
  story: WrappedStory;
  /** Shows a close button, and closes on Esc. */
  onClose?: () => void;
  /** Answer the arrow keys and Esc. Off when several players share a page. */
  keyboard?: boolean;
}

const CHAPTER_COLOR: Record<Chapter, string> = { Opening: '#ffffff', BattlePlan: '#a78bfa', BattlePack: '#34d399', BattleBench: '#fbbf24', Tables: '#a78bfa', Players: '#a78bfa', Events: '#34d399', Summary: '#ffffff' };
const SWIPE = 40;

const WrappedPlayer = ({ story, onClose, keyboard = true }: WrappedPlayerProps) => {
  const { slides, year, undated } = story;
  const [index, setIndex] = useState(0);
  const [sharing, setSharing] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; y: number } | null>(null);

  const last = slides.length - 1;
  const current = slides[index];
  const chapters = [...new Set(slides.map(s => s.chapter))].filter(c => c !== 'Opening');

  const go = (to: number) => {
    const next = Math.max(0, Math.min(last, to));
    if (next === index) return;
    setIndex(next);
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      stage.current?.animate(
        [{ transform: `translateX(${next > index ? 28 : -28}px)`, opacity: 0.4 }, { transform: 'none', opacity: 1 }],
        { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' },
      );
    }
  };
  const back = () => go(index - 1);
  const next = () => go(index === last ? 0 : index + 1);

  useEffect(() => {
    if (!keyboard || sharing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight' && index < last) next();
      else if (e.key === 'ArrowLeft') back();
      else if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const onRelease = (e: PointerEvent<HTMLDivElement>) => {
    const from = press.current;
    press.current = null;
    if (!from) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy)) { if (dx > 0) back(); else if (index < last) next(); return; }
    if (Math.hypot(dx, dy) > 10) return;
    const box = e.currentTarget.getBoundingClientRect();
    if (e.clientX - box.left < box.width / 3) back();
    // A tap at the end stays put; only the Replay button starts it over.
    else if (index < last) next();
  };

  return (
    <div className="w-full h-full flex flex-col bg-black text-white font-body select-none" role="region" aria-label={`${WRAPPED_NAME} ${year}`}>
      <div className="shrink-0 w-full max-w-xl mx-auto px-3 pt-3">
        <div className="flex gap-[3px]" aria-hidden="true">
          {slides.map((s, i) => (
            <span key={i} className="flex-1 h-1 rounded-full" style={{ background: i <= index ? CHAPTER_COLOR[s.chapter] : '#3f3f46' }} />
          ))}
        </div>
        <div className="flex items-center h-11">
          {chapters.map(chapter => {
            const on = current.chapter === chapter;
            return (
              <button
                key={chapter} type="button" aria-current={on ? 'step' : undefined}
                onClick={() => go(slides.findIndex(s => s.chapter === chapter))}
                className={`flex-auto h-full px-1 ${chapters.length > 3 ? 'text-xs sm:text-sm' : 'text-sm'} font-bold cursor-pointer focus-visible:outline-2 focus-visible:outline-white rounded`}
                style={{ color: on ? CHAPTER_COLOR[chapter] : '#a1a1aa' }}
              >
                {chapter}
              </button>
            );
          })}
          {onClose && (
            <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 w-11 h-11 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-white">
              <CloseCircle className="w-6 h-6" />
            </button>
          )}
        </div>
      </div>

      <div
        className="relative flex-1 min-h-0 overflow-hidden cursor-pointer"
        style={{ touchAction: 'pan-y pinch-zoom' }}
        onPointerDown={e => { press.current = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : null; }}
        onPointerUp={onRelease}
        onPointerCancel={() => { press.current = null; }}
      >
        <div ref={stage} className="absolute inset-0">
          {slides.map((slide, i) => Math.abs(i - index) <= 1 && (
            // The slides either side are ready and waiting, so their photos
            // have loaded by the time they are turned to.
            <div key={i} className="absolute inset-0" style={{ visibility: i === index ? 'visible' : 'hidden' }}>
              <SlideOnScreen value={i === index}><WrappedSlideView slide={slide} year={year} /></SlideOnScreen>
            </div>
          ))}
        </div>
      </div>
      <p className="sr-only" aria-live="polite">Slide {index + 1} of {slides.length}</p>

      <div className="shrink-0 w-full max-w-xl mx-auto px-3 py-3 pb-safe">
        {index === 0 && undated > 0 && (
          <p className="pb-3 text-center text-sm text-zinc-300">
            {undated.toLocaleString()} painted {undated === 1 ? 'model has' : 'models have'} no date, so {undated === 1 ? 'it isn’t' : 'they aren’t'} counted. Add dates in BattleBench.
          </p>
        )}
        <div className="flex gap-2 pb-3">
          <Button size="lg" color="dark" onClick={back} disabled={index === 0}>Back</Button>
          {canShareSlides()
            ? <Button size="lg" className="flex-1" onClick={() => setSharing(true)}>Share</Button>
            : <span className="flex-1" />}
          <Button size="lg" color="dark" onClick={next}>{index === last ? 'Replay' : 'Next'}</Button>
        </div>
      </div>

      <WrappedShareSheet open={sharing} onClose={() => setSharing(false)} story={story} index={index} />
    </div>
  );
};

export default WrappedPlayer;
