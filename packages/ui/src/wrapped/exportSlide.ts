/**
 * exportSlide.ts — turn a slide on screen into a 1080 × 1920 PNG, and hand it
 * to the phone's share menu (or download it).
 *
 * TWO STEPS, TWO TAPS. renderSlideImage() can take a few seconds, and iPhones
 * only allow the share menu to open straight after a tap. So make the image
 * first, show it, and call shareSlideImage() from a second button. Awaiting one
 * and then the other in a single click fails on iPhone.
 *
 * WHAT CAN GO WRONG, and what is done about it:
 *   - Safari can draw the slide before its photos have decoded, which leaves
 *     holes. Every photo's area is checked afterwards and the slide redrawn if
 *     one is empty.
 *   - A phone photo can be 4000px wide. Each is shrunk to what the image needs
 *     before drawing, so six of them don't exhaust a phone's memory.
 *   - A photo that can't be fetched stops the export. A shared picture with a
 *     hole in it is worse than an error and another go.
 */

import { Capacitor } from '@capacitor/core';
import { EXPORT_SCALE, SLIDE_HEIGHT, SLIDE_WIDTH } from './theme';

const MAX_DRAWS = 4;
/** Longest edge a photo is embedded at: the exported slide's own height. */
const MAX_PHOTO = SLIDE_HEIGHT * EXPORT_SCALE;

/** How long to wait for a slide that isn't finished, in milliseconds. */
const MAX_WAIT = 15_000;

const PHOTO_FAILED = 'One of the photos didn’t load. Check your connection and try again.';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Fetch one image and return it as a data URL no larger than it needs to be. */
async function photoAsDataUrl(url: string): Promise<string> {
  let response = await fetch(url).catch(() => null);
  if (!response?.ok) {
    await wait(400);
    response = await fetch(url).catch(() => null);
  }
  if (!response?.ok) throw new Error(PHOTO_FAILED);
  const blob = await response.blob();

  // Through an <img> rather than createImageBitmap: it reads SVG, and it
  // honours the rotation phones store in a photo on every browser.
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = objectUrl;
    await img.decode();
    const longest = Math.max(img.naturalWidth, img.naturalHeight);
    if (longest <= MAX_PHOTO || blob.type === 'image/svg+xml') return await readAsDataUrl(blob);

    const ratio = MAX_PHOTO / longest;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * ratio);
    canvas.height = Math.round(img.naturalHeight * ratio);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    // Only a JPEG is certain to have no transparency to lose.
    return blob.type === 'image/jpeg' ? canvas.toDataURL('image/jpeg', 0.92) : canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** True when every image in the slide has something drawn where it sits. */
function photosDrawn(canvas: HTMLCanvasElement, slide: HTMLElement): boolean {
  const ctx = canvas.getContext('2d');
  if (!ctx) return true;
  const frame = slide.getBoundingClientRect();
  const scale = canvas.width / frame.width;

  return [...slide.querySelectorAll('img')].every(img => {
    const box = img.getBoundingClientRect();
    const x = Math.max(0, Math.round((box.left - frame.left) * scale));
    const y = Math.max(0, Math.round((box.top - frame.top) * scale));
    const w = Math.min(canvas.width - x, Math.round(box.width * scale));
    const h = Math.min(canvas.height - y, Math.round(box.height * scale));
    if (w < 2 || h < 2) return true;
    const { data } = ctx.getImageData(x, y, w, h);
    // One flat colour all over is an empty tile, not a photo. Step by a prime
    // number of pixels so the samples don't line up in columns.
    for (let i = 4 * 997; i < data.length; i += 4 * 997) {
      if (Math.abs(data[i] - data[0]) + Math.abs(data[i + 1] - data[1]) + Math.abs(data[i + 2] - data[2]) > 12) return true;
    }
    return false;
  });
}

/**
 * Draw a slide as a PNG. `slide` is the <WrappedSlide> element itself.
 * Throws an error whose message is fit to show; still pass it through
 * friendlyError().
 */
export async function renderSlideImage(slide: HTMLElement): Promise<Blob> {
  // A slide still putting its photos together says so. Past the limit it goes
  // out with plain dots, which is what it shows when they can't be loaded.
  for (let waited = 0; waited < MAX_WAIT && slide.querySelector('[data-pending]'); waited += 100) await wait(100);
  const { copy, remove } = await layOutForExport(slide);
  try { return await drawSlide(copy); }
  finally { remove(); }
}

/**
 * On screen a slide takes the device's shape; the image is always 9:16. So lay
 * a copy out at that size, off screen, and draw the copy.
 */
async function layOutForExport(slide: HTMLElement) {
  const holder = document.createElement('div');
  holder.setAttribute('aria-hidden', 'true');
  holder.style.cssText = 'position:fixed;top:0;left:-10000px;pointer-events:none';
  const copy = slide.cloneNode(true) as HTMLElement;
  // Animations would start over in the copy, from off the edge of the slide.
  copy.dataset.still = '';
  copy.style.width = `${SLIDE_WIDTH}px`;
  copy.style.height = `${SLIDE_HEIGHT}px`;
  holder.append(copy);
  document.body.append(holder);
  // Fetching each photo reports the ones that are really missing.
  await Promise.all([...copy.querySelectorAll('img')].map(img => img.decode().catch(() => {})));
  return { copy, remove: () => holder.remove() };
}

async function drawSlide(slide: HTMLElement): Promise<Blob> {
  // Loaded only when someone shares, so it costs nobody else a download.
  const { domToCanvas } = await import('modern-screenshot');
  await document.fonts.ready;

  // Kept across redraws so a retry doesn't fetch everything again.
  const photos = new Map<string, Promise<string>>();
  let photoError: unknown = null;
  const fetchFn = (url: string) => {
    let photo = photos.get(url);
    if (!photo) {
      photo = photoAsDataUrl(url).catch(e => { photoError = e; throw e; });
      photos.set(url, photo);
    }
    return photo;
  };

  for (let draw = 1; ; draw++) {
    const canvas = await domToCanvas(slide, {
      width: SLIDE_WIDTH,
      height: SLIDE_HEIGHT,
      scale: EXPORT_SCALE,
      fetchFn,
    });
    if (photoError) throw photoError;
    if (!photosDrawn(canvas, slide)) {
      if (draw === MAX_DRAWS) throw new Error(PHOTO_FAILED);
      await wait(200 * draw);
      continue;
    }
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Couldn’t make the image. Please try again.');
    return blob;
  }
}

/**
 * Whether this device can save or share a slide at all. The Android app can't
 * yet: its web view has neither a share menu nor downloads.
 */
export function canShareSlides(): boolean {
  return !Capacitor.isNativePlatform();
}

/** Whether this browser can put a picture on the clipboard. */
export function canCopySlides(): boolean {
  return typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function';
}

/** Copy the image, ready to paste into a message. Call it directly from a tap. */
export async function copySlideImage(image: Blob): Promise<void> {
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })]);
}

/**
 * Open the phone's share menu with the image, or download it on a computer or
 * where there is no such menu. Call it directly from a tap.
 */
export async function shareSlideImage(image: Blob, filename: string): Promise<'shared' | 'cancelled' | 'downloaded'> {
  const file = new File([image], filename, { type: 'image/png' });
  const isPhone = window.matchMedia('(pointer: coarse)').matches;
  if (isPhone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      throw e;
    }
  }

  const url = URL.createObjectURL(image);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Not straight away: Safari is still reading it when click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'downloaded';
}
