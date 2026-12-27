/**
 * MiniMosaic.tsx — a circle for every mini painted, each holding its photo and
 * ringed in its game's colour. Minis with no photo are plain dots.
 *
 * It is drawn once into a single picture. A big year is a thousand minis, which
 * is far too many images for a phone to hold or for the export to copy. The
 * photos themselves are fetched already shrunk (thumbnail), because the
 * originals can be several megabytes each.
 *
 * Until the picture is ready, plain dots stand in and data-pending tells the
 * export to wait. A photo that won't load stays a plain dot.
 */

import { useEffect, useState } from 'react';
import type { MiniPhotos } from './buildWrapped';
import { Drawing, circlePath } from './parts';
import { EXPORT_SCALE } from './theme';

interface Group { name: string; shade: string; photos: MiniPhotos }

export interface MiniMosaicProps {
  groups: Group[];
  /** In slide units. `height` is what the circles are sized to fit. */
  width: number;
  height: number;
  label: string;
}

const LOADS_AT_ONCE = 8;

/** Ask storage for a small square copy. Anything not in our storage is left alone. */
function thumbnail(url: string, size: number): string {
  const stored = '/storage/v1/object/public/';
  return url.includes(stored)
    ? `${url.replace(stored, '/storage/v1/render/image/public/')}?width=${size}&height=${size}&resize=cover`
    : url;
}

async function loadImage(url: string): Promise<HTMLImageElement | null> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  try { await img.decode(); return img; } catch { return null; }
}

function layOut(groups: Group[], width: number, height: number) {
  const minis = groups.flatMap(g => g.photos.map(photo => ({ photo, shade: g.shade })));
  const across = Math.max(3, Math.ceil(Math.sqrt((minis.length * width) / height)));
  const pitch = width / across;
  return {
    pitch, height: Math.ceil(minis.length / across) * pitch,
    minis: minis.map((m, i) => ({ ...m, x: (i % across + 0.5) * pitch, y: (Math.floor(i / across) + 0.5) * pitch })),
  };
}
type Layout = ReturnType<typeof layOut>;

const RING = 0.46, PHOTO = 0.4;

async function drawMosaic({ minis, pitch, height }: Layout, width: number): Promise<string | null> {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * EXPORT_SCALE);
  canvas.height = Math.round(height * EXPORT_SCALE);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(EXPORT_SCALE, EXPORT_SCALE);
  const circle = (x: number, y: number, r: number) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); };
  for (const m of minis) { ctx.fillStyle = m.shade; circle(m.x, m.y, pitch * RING); ctx.fill(); }

  const r = pitch * PHOTO;
  const size = [96, 192, 384].find(s => s >= r * 2 * EXPORT_SCALE) ?? 384;
  const waiting = [...new Set(minis.flatMap(m => m.photo ?? []))];
  let drawn = 0;
  const worker = async () => {
    for (let url = waiting.pop(); url; url = waiting.pop()) {
      const img = await loadImage(thumbnail(url, size));
      if (!img) continue;
      drawn++;
      // Cover the circle, from the middle of the photo.
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const sx = (img.naturalWidth - side) / 2, sy = (img.naturalHeight - side) / 2;
      for (const m of minis) {
        if (m.photo !== url) continue;
        ctx.save();
        circle(m.x, m.y, r);
        ctx.clip();
        ctx.drawImage(img, sx, sy, side, side, m.x - r, m.y - r, r * 2, r * 2);
        ctx.restore();
      }
    }
  };
  await Promise.all(Array.from({ length: LOADS_AT_ONCE }, worker));
  return drawn ? canvas.toDataURL('image/png') : null;
}

/** The last few, so the share sheet's copy of the slide doesn't start again. */
const made = new Map<string, Promise<string | null>>();
const KEEP = 3;

function mosaic(key: string, layout: Layout, width: number) {
  let picture = made.get(key);
  if (!picture) {
    picture = drawMosaic(layout, width).catch(() => null);
    made.set(key, picture);
    if (made.size > KEEP) made.delete(made.keys().next().value!);
  }
  return picture;
}

const MiniMosaic = ({ groups, width, height, label }: MiniMosaicProps) => {
  const key = JSON.stringify([width, height, groups]);
  const hasPhotos = groups.some(g => g.photos.some(Boolean));
  const [picture, setPicture] = useState<{ key: string; url: string | null } | null>(null);

  useEffect(() => {
    if (!hasPhotos) return;
    let stale = false;
    const [w, h, from] = JSON.parse(key) as [number, number, Group[]];
    mosaic(key, layOut(from, w, h), w).then(url => { if (!stale) setPicture({ key, url }); });
    return () => { stale = true; };
  }, [key, hasPhotos]);

  const ready = picture?.key === key;
  if (ready && picture.url) {
    return <img src={picture.url} alt={label} draggable={false} className="block flex-1 min-h-0 w-full object-contain" />;
  }

  const layout = layOut(groups, width, height);
  return (
    <div data-pending={hasPhotos && !ready ? '' : undefined} className="flex-1 min-h-0 flex flex-col">
      <Drawing width={width} height={layout.height} align="xMidYMid" label={label}>
        {groups.map(g => (
          <path key={g.name} fill={g.shade} d={layout.minis.filter(m => m.shade === g.shade).map(m => circlePath(m.x, m.y, layout.pitch * RING)).join('')} />
        ))}
      </Drawing>
    </div>
  );
};

export default MiniMosaic;
