/**
 * WrappedShareSheet.tsx — pick a slide, see exactly what will be shared, share it.
 *
 * The image is made as soon as the sheet opens, and again whenever a choice
 * changes, so it is ready by the time Share is tapped. It has to be: iPhones
 * only open the share menu straight after a tap (see exportSlide.ts).
 *
 * What is drawn is the preview in this sheet, not the slide behind it, so other
 * people's names can be hidden in the image while staying in the story.
 */

import { useEffect, useRef, useState } from 'react';
import Button from '../components/Button';
import Checkbox from '../components/Checkbox';
import Sheet from '../components/Sheet';
import Tabs from '../components/Tabs';
import CheckCircle from '../icons/CheckCircle';
import Copy from '../icons/Copy';
import { friendlyError } from '../lib/errors';
import { showsSomeoneElse, type WrappedStory } from './buildWrapped';
import { canCopySlides, copySlideImage, renderSlideImage, shareSlideImage } from './exportSlide';
import { SLIDE_HEIGHT, SLIDE_WIDTH } from './theme';
import WrappedSlideView from './WrappedSlideView';

export interface WrappedShareSheetProps {
  open: boolean;
  onClose: () => void;
  story: WrappedStory;
  /** The slide being looked at. */
  index: number;
}

/** Shown on the button itself, and read out. */
const COPIED = 'Copied';

const Contents = ({ onClose, story, index }: Omit<WrappedShareSheetProps, 'open'>) => {
  const { slides, year } = story;
  const summary = slides.length - 1;
  const [chosen, setChosen] = useState(index);
  const [hideNames, setHideNames] = useState(true);
  const [image, setImage] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const preview = useRef<HTMLDivElement>(null);

  const slide = slides[chosen];
  const hasOthers = showsSomeoneElse(slide);

  useEffect(() => {
    let stale = false;
    setImage(null); setError(null); setOutcome(null);
    // Let the sheet finish sliding up before the browser gets busy.
    const timer = setTimeout(async () => {
      if (!preview.current) return;
      try {
        const blob = await renderSlideImage(preview.current);
        if (!stale) setImage(blob);
      } catch (e) { if (!stale) setError(friendlyError(e, 'Couldn’t make the image.')); }
    }, 350);
    return () => { stale = true; clearTimeout(timer); };
  }, [chosen, hideNames, attempt]);

  const share = async () => {
    if (!image) return;
    setError(null); setOutcome(null);
    try {
      const result = await shareSlideImage(image, `battleplan-after-action-report-${year}-${slide.kind}.png`);
      setOutcome(result === 'shared' ? 'Shared.' : result === 'downloaded' ? 'Saved to your downloads.' : null);
    } catch (e) { setError(friendlyError(e, 'Couldn’t share the image.')); }
  };

  const copy = async () => {
    if (!image) return;
    setError(null); setOutcome(null);
    try {
      await copySlideImage(image);
      setOutcome(COPIED);
    } catch (e) {
      // The browser's own wording is about permissions policies and focus.
      console.error(e);
      setError('Couldn’t copy the image. Use Share or save instead.');
    }
  };

  const picture = (
    <div className="shrink-0 max-w-full mx-auto" style={{ width: 'min(236px, 19dvh)', aspectRatio: `${SLIDE_WIDTH} / ${SLIDE_HEIGHT}`, minWidth: 150 }}>
      <WrappedSlideView key={chosen} ref={preview} slide={slide} year={year} hideNames={hideNames} />
    </div>
  );

  return (
    <div className="flex flex-col items-center gap-4 px-5 pb-6 pt-2 lg:pt-6 lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
      <h2 className="font-heading text-3xl text-white self-start">Share your year</h2>
      {index === summary ? picture : (
        <Tabs
          variant="segmented" className="self-stretch" panelClassName="border-0 rounded-none !px-0 !pb-0 !bg-transparent"
          activeTab={chosen === summary ? 'summary' : 'slide'}
          onTabChange={id => setChosen(id === 'summary' ? summary : index)}
          tabs={[{ id: 'slide', label: 'This slide', content: picture }, { id: 'summary', label: 'Summary card', content: picture }]}
        />
      )}
      {hasOthers && (
        <div className="self-stretch">
          <Checkbox label="Hide other people’s names and profile pictures" checked={hideNames} onChange={e => setHideNames(e.target.checked)} />
        </div>
      )}
      <div className="self-stretch flex flex-col gap-2">
        {/* Above the buttons: below them, a short phone would have to scroll to it. */}
        <div className="font-body text-sm text-center" aria-live="polite">
          {error ? <span className="text-danger-400">{error}</span>
            : <span className={outcome === COPIED ? 'sr-only' : 'text-gray-300'}>{outcome}</span>}
        </div>
        {error && !image
          ? <Button size="lg" className="w-full" onClick={() => setAttempt(n => n + 1)}>Try again</Button>
          : <Button size="lg" className="w-full" onClick={share} loading={!image}>{image ? 'Share or save' : 'Making your image'}</Button>}
        {canCopySlides() && (
          <Button size="lg" className="w-full" variant="outline" color="secondary" leftIcon={outcome === COPIED ? <CheckCircle className="size-5" /> : <Copy className="size-5" />} onClick={copy} disabled={!image}>
            {outcome === COPIED ? 'Copied' : 'Copy image to clipboard'}
          </Button>
        )}
        <Button size="lg" className="w-full" variant="ghost" color="secondary" onClick={onClose}>Close</Button>
      </div>
    </div>
  );
};

const WrappedShareSheet = ({ open, ...rest }: WrappedShareSheetProps) => {
  // Starts afresh on each opening, and stays put while the sheet slides away.
  const [opening, setOpening] = useState(0);
  useEffect(() => { if (open) setOpening(n => n + 1); }, [open]);
  return (
    <Sheet open={open} onClose={rest.onClose} className="max-w-sm">
      <Contents key={opening} {...rest} />
    </Sheet>
  );
};

export default WrappedShareSheet;
