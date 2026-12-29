/**
 * WrappedSections.tsx — the gallery's After Action Report page: the home screen
 * card, the player with sample
 * years, every slide side by side, and the empty frame. Sharing works here
 * too, which is how the image is checked on a real phone.
 */

import { useState } from 'react';
import { GalleryNote, GallerySection } from './GalleryShell';
import { WRAPPED_SAMPLES } from './wrappedSamples';
import Select from '../components/Select';
import { WrappedCardView } from '../wrapped/WrappedCard';
import WrappedPlayer from '../wrapped/WrappedPlayer';
import WrappedSlide from '../wrapped/WrappedSlide';
import WrappedSlideView from '../wrapped/WrappedSlideView';
import { BENCH, u } from '../wrapped/theme';

/** Screens to try a slide on: width, height. The last two are past the limits. */
const SHAPES = {
  'Story, 360 × 640': [360, 640],
  'Small phone, 320 × 440': [320, 440],
  'Phone with browser bars, 390 × 664': [390, 664],
  'Tall phone, 412 × 915': [412, 915],
  'Tablet, 560 × 840': [560, 840],
  'Too tall, 300 × 800': [300, 800],
  'Too wide, 640 × 560': [640, 560],
} as const;
type Shape = keyof typeof SHAPES;

const options = (keys: string[]) => keys.map(k => ({ value: k, label: k }));

const Demo = () => {
  const [sample, setSample] = useState(Object.keys(WRAPPED_SAMPLES)[0]);
  const [shape, setShape] = useState<Shape>('Story, 360 × 640');
  const [hideNames, setHideNames] = useState('no');
  const story = WRAPPED_SAMPLES[sample];
  const [width, height] = SHAPES[shape];
  return (
    <>
      <div className="w-full max-w-xs flex flex-col gap-3">
        <Select label="Sample year" value={sample} onChange={e => setSample(e.target.value)} options={options(Object.keys(WRAPPED_SAMPLES))} />
      </div>
      <GallerySection id="nav-wrapped-player" title="Wrapped Player / With sharing">
        <GalleryNote>
          Tap, swipe or use the buttons. Share makes a 1080 × 1920 image. Your own year is at /app/after-action-report/2026.
        </GalleryNote>
        <div className="w-full max-w-[412px]" style={{ height: 'min(844px, 88dvh)' }}>
          <WrappedPlayer key={sample} story={story} keyboard={false} />
        </div>
      </GallerySection>
      <GallerySection id="nav-wrapped-slides" title="Wrapped Slides / Every slide">
        <div className="w-full flex flex-wrap gap-3">
          <Select label="Screen" value={shape} onChange={e => setShape(e.target.value as Shape)} options={options(Object.keys(SHAPES))} />
          <Select label="Hide other people’s names" value={hideNames} onChange={e => setHideNames(e.target.value)} options={[{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }]} />
        </div>
        <div className="w-full flex flex-wrap gap-4">
          {story.slides.map((slide, i) => (
            <div key={`${sample}-${i}`} data-testid="wrapped-slide" className="max-w-full bg-gray-900" style={{ width, height }}>
              <WrappedSlideView slide={slide} year={story.year} hideNames={hideNames === 'yes'} />
            </div>
          ))}
        </div>
      </GallerySection>
    </>
  );
};

const WrappedSections = () => (
  <>
    <GallerySection id="nav-wrapped-card" title="Wrapped Card / Your own, A store’s, A club’s">
      <WrappedCardView year={2026} onOpen={() => {}} />
      <WrappedCardView year={2026} kind="venue" onOpen={() => {}} />
      <WrappedCardView year={2026} kind="club" onOpen={() => {}} />
    </GallerySection>
    <Demo />
    <GallerySection id="nav-wrapped-slide" title="Wrapped Slide / Empty frame">
      <div style={{ width: 270, height: 480 }}>
        <WrappedSlide year={2026} colors={BENCH.deep} label="An empty slide">
          <div style={{ padding: `${u(56)} ${u(28)}` }}>Slide content goes here.</div>
        </WrappedSlide>
      </div>
    </GallerySection>
  </>
);

export default WrappedSections;
