/**
 * WrappedSections.tsx — the gallery's Wrapped page: the slide frame, each
 * slide, and a working export.
 *
 * The export demo is also how the image is checked on a real phone, so it
 * shows the finished picture with its size and how long it took. "Use my
 * photos" reads the signed-in user's own painted models, which is the only way
 * to try photos from our storage; signed out, bundled game banners stand in.
 */

import { useEffect, useRef, useState } from 'react';
import { GalleryNote, GallerySection } from './GalleryShell';
import Button from '../components/Button';
import Select from '../components/Select';
import { modelCarouselImages, type ModelImageRow } from '../bench/types';
import { friendlyError } from '../lib/errors';
import { GAME_BANNERS } from '../lib/gameArt';
import { supabase } from '../lib/supabase';
import WrappedSlide from '../wrapped/WrappedSlide';
import FinishedMinisSlide from '../wrapped/slides/FinishedMinisSlide';
import { canShareSlides, renderSlideImage, shareSlideImage } from '../wrapped/exportSlide';
import { BENCH_COLORS, u } from '../wrapped/theme';

async function myFinishedPhotos(): Promise<string[]> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in first, then come back to this page.');
  const { data, error } = await supabase.from('models')
    .select('image_path, model_images ( image_path, is_primary, display_order, is_progress, created_at )')
    .eq('user_id', session.user.id).eq('status', 'Painted')
    .order('painted_date', { ascending: false, nullsFirst: false }).limit(40);
  if (error) throw error;
  const urls = (data as { image_path: string | null; model_images: ModelImageRow[] | null }[])
    .map(r => modelCarouselImages(r.model_images, r.image_path)[0]).filter(Boolean).slice(0, 6);
  if (urls.length < 2) throw new Error('You need at least two painted models with photos.');
  return urls;
}

/** Screens to try a slide on: width, height. The last two are past the limits. */
const SHAPES = {
  'Small phone, 320 × 568': [320, 568],
  'Phone with browser bars, 390 × 664': [390, 664],
  'Tall phone, 412 × 915': [412, 915],
  'Tablet, 560 × 840': [560, 840],
  'Too tall, 300 × 800': [300, 800],
  'Too wide, 640 × 560': [640, 560],
} as const;
type Shape = keyof typeof SHAPES;

const ExportDemo = () => {
  const slideRef = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState<string[]>(() => Object.values(GAME_BANNERS).slice(0, 6));
  const [count, setCount] = useState('6');
  const [shape, setShape] = useState<Shape>('Phone with browser bars, 390 × 664');
  const [busy, setBusy] = useState<'photos' | 'image' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ blob: Blob; url: string; note: string } | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);

  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  const loadMine = async () => {
    setBusy('photos'); setError(null); setResult(null);
    try { setSource(await myFinishedPhotos()); }
    catch (e) { setError(friendlyError(e, 'Couldn’t load your photos.')); }
    setBusy(null);
  };

  const make = async () => {
    if (!slideRef.current) return;
    setBusy('image'); setError(null); setResult(null); setOutcome(null);
    const start = performance.now();
    try {
      const blob = await renderSlideImage(slideRef.current);
      const seconds = ((performance.now() - start) / 1000).toFixed(1);
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.src = url;
      await img.decode();
      setResult({ blob, url, note: `${img.naturalWidth} × ${img.naturalHeight}, ${(blob.size / 1048576).toFixed(1)} MB, ${seconds} seconds` });
    } catch (e) { setError(friendlyError(e, 'Couldn’t make the image.')); }
    setBusy(null);
  };

  const share = async () => {
    if (!result) return;
    setError(null);
    try { setOutcome(await shareSlideImage(result.blob, 'battleplan-wrapped-finished-minis.png')); }
    catch (e) { setError(friendlyError(e, 'Couldn’t share the image.')); }
  };

  return (
    <div className="flex flex-wrap items-start gap-6 max-w-full">
      {/* Never wider than the page, so a phone shows the slide at its own width. */}
      <div className="max-w-full bg-gray-900" style={{ width: SHAPES[shape][0], height: SHAPES[shape][1] }}>
        <FinishedMinisSlide ref={slideRef} year={2026} photos={source.slice(0, Number(count))} total={143} />
      </div>
      <div className="flex flex-col items-start gap-3 w-full max-w-xs">
        <Select
          label="Screen"
          value={shape}
          onChange={e => setShape(e.target.value as Shape)}
          options={Object.keys(SHAPES).map(s => ({ value: s, label: s }))}
        />
        <Select
          label="Photos"
          value={count}
          onChange={e => { setCount(e.target.value); setResult(null); }}
          options={['2', '3', '4', '5', '6'].map(n => ({ value: n, label: n }))}
        />
        <Button variant="outline" onClick={loadMine} loading={busy === 'photos'} disabled={!!busy}>Use my photos</Button>
        <Button onClick={make} loading={busy === 'image'} disabled={!!busy}>Make image</Button>
        {error && <p role="alert" className="font-body text-sm text-danger-400">{error}</p>}
        {result && (
          <>
            <img src={result.url} alt="The exported slide" className="w-[180px]" data-testid="wrapped-export" />
            <p className="font-body text-sm text-gray-400">{result.note}</p>
            {canShareSlides() && <Button onClick={share}>Share or save</Button>}
          </>
        )}
        {outcome && <p className="font-body text-sm text-gray-400">Result: {outcome}</p>}
      </div>
    </div>
  );
};

const WrappedSections = () => (
  <>
    <GallerySection id="nav-wrapped-slide" title="Wrapped Slide / Empty frame">
      <div style={{ width: 270, height: 480 }}>
        <WrappedSlide year={2026} colors={BENCH_COLORS} label="An empty slide">
          <div style={{ padding: `${u(56)} ${u(28)}` }}>Slide content goes here.</div>
        </WrappedSlide>
      </div>
    </GallerySection>

    <GallerySection id="nav-wrapped-finished-minis" title="Finished Minis Slide / With image export">
      <GalleryNote>
        Fits the screen it is on, from a tall phone to a tablet. The exported image is always 1080 × 1920. Two to six photos; the grid adapts.
      </GalleryNote>
      <ExportDemo />
    </GallerySection>
  </>
);

export default WrappedSections;
