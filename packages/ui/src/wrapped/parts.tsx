/**
 * parts.tsx — the pieces Wrapped slides are built from. All sized in slide
 * units, so none of them is any use outside a <WrappedSlide>.
 */

import { useState, type CSSProperties, type ReactNode } from 'react';
import { GAME_ICONS } from '../lib/gameArt';
import CountUp from './CountUp';
import type { CompareRow, WrappedPerson } from './buildWrapped';
import { CONTENT_WIDTH, EDGE, WIN, u } from './theme';

/** Tanker's average letter, as a share of its size. On the generous side. */
const LETTER = 0.43;

/**
 * The largest size, up to `max`, at which `text` fits `width` in `lines` lines.
 * Names are anything a user typed, so no headline containing one can have a
 * fixed size.
 */
export function fitSize(text: string, max: number, width = CONTENT_WIDTH, lines = 1): number {
  // The two wide characters in a username take about twice the room.
  const length = (s: string) => s.length + (s.match(/[@_]/g)?.length ?? 0);
  const longestWord = Math.max(...text.split(/\s+/).map(length), 1);
  // Lines break at words, so more than one never fills right to the edge.
  const whole = (width * lines * (lines > 1 ? 0.85 : 1)) / (Math.max(length(text), 1) * LETTER);
  return Math.max(12, Math.min(max, whole, width / (longestWord * LETTER)));
}

/** Heading type. `heading` marks the slide's one headline for screen readers. */
export const Big = ({ children, size, heading, color, style }: {
  children: ReactNode; size: number; heading?: boolean; color?: string; style?: CSSProperties;
}) => (
  <div
    role={heading ? 'heading' : undefined}
    aria-level={heading ? 2 : undefined}
    className="font-heading"
    style={{ fontSize: u(size), lineHeight: 0.95, color, overflowWrap: 'anywhere', ...style }}
  >
    {children}
  </div>
);

/** Content inside the slide's side margins. */
export const Inset = ({ children, top = 0, bottom = 0, className = 'shrink-0', style }: {
  children: ReactNode; top?: number; bottom?: number; className?: string; style?: CSSProperties;
}) => (
  <div className={className} style={{ padding: `${u(top)} ${u(EDGE)} ${u(bottom)}`, ...style }}>{children}</div>
);

/**
 * An image that covers its box. One that won't load leaves the box coloured
 * rather than showing a broken image. crossOrigin so the copy the browser
 * caches is one the export may read.
 */
export const Photo = ({ url, alt, background, className = '', style }: {
  url: string | null; alt: string; background: string; className?: string; style?: CSSProperties;
}) => {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <div className={`relative overflow-hidden ${className}`} style={{ background, ...style }}>
      {url && failed !== url && (
        <img
          src={url} alt={alt} crossOrigin="anonymous" draggable={false} onError={() => setFailed(url)}
          className="absolute inset-0 block w-full h-full object-cover"
        />
      )}
    </div>
  );
};

/** Rows per photo count: how many photos each holds, and its share of the height. */
const LAYOUTS: Record<number, { photos: number; share: number }[]> = {
  2: [{ photos: 1, share: 1 }, { photos: 1, share: 1 }],
  3: [{ photos: 1, share: 1.2 }, { photos: 2, share: 1 }],
  4: [{ photos: 2, share: 1 }, { photos: 2, share: 1 }],
  5: [{ photos: 1, share: 1.3 }, { photos: 2, share: 1 }, { photos: 2, share: 1 }],
  6: [{ photos: 2, share: 1.15 }, { photos: 2, share: 1 }, { photos: 2, share: 1 }],
  7: [{ photos: 1, share: 1.6 }, ...Array(3).fill({ photos: 2, share: 1 })],
  // Five rows are about the shape of a banner. The odd one out gets a row to itself.
  8: Array(4).fill({ photos: 2, share: 1 }),
  9: [{ photos: 1, share: 1.6 }, ...Array(4).fill({ photos: 2, share: 1 })],
  10: Array(5).fill({ photos: 2, share: 1 }),
};

/** Two to ten photos filling all the height on offer. Any beyond ten are ignored. A `tag` is a pill in its corner, black unless `tagStyle` says otherwise. */
export const PhotoGrid = ({ photos, alt, background }: { photos: (string | { url: string; tag: string; tagStyle?: CSSProperties })[]; alt: string; background: string }) => {
  const shown = photos.slice(0, 10).map(p => (typeof p === 'string' ? { url: p, tag: null, tagStyle: undefined } : p));
  let next = 0;
  const rows = (LAYOUTS[shown.length] ?? []).map(row => ({ share: row.share, photos: shown.slice(next, next += row.photos) }));
  return (
    <div className="flex-1 min-h-0 flex flex-col" style={{ gap: u(4) }}>
      {rows.map(row => (
        <div key={row.photos[0].url} className="min-h-0 flex" style={{ flex: `${row.share} 1 0px`, gap: u(4) }}>
          {row.photos.map(({ url, tag, tagStyle }) => (
            <div key={url} className="relative flex-1 min-w-0">
              <Photo url={url} alt={alt} background={background} className="w-full h-full" />
              {tag && <Pill style={{ position: 'absolute', left: u(8), bottom: u(8), maxWidth: `calc(100% - ${u(16)})`, overflowWrap: 'anywhere', ...tagStyle }}>{tag}</Pill>}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
};

/** A small label that reads over a photo. */
export const Pill = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => (
  <div style={{ background: '#111113', color: '#ffffff', borderRadius: u(20), padding: `${u(3)} ${u(9)}`, fontSize: u(13), fontWeight: 700, lineHeight: 1.3, ...style }}>{children}</div>
);

/** "2026-03-04" to "04/03". */
export const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** A game's icon, or nothing when it has none. */
export const GameIcon = ({ slug, size }: { slug?: string; size: number }) => {
  const url = slug ? GAME_ICONS[slug] : undefined;
  return url
    ? <img src={url} alt="" crossOrigin="anonymous" draggable={false} className="block shrink-0 object-cover" style={{ width: u(size), height: u(size), borderRadius: u(size / 5) }} />
    : null;
};

/** A round profile picture, or an initial on a coloured disc. A `logo` is shown whole, not cropped to the circle. */
export const Face = ({ url, name, size, background = '#7c3aed', color = '#ffffff', logo }: {
  url: string | null; name: string; size: number; background?: string; color?: string; logo?: boolean;
}) => {
  const [failed, setFailed] = useState<string | null>(null);
  const box = { width: u(size), height: u(size), borderRadius: '50%' };
  return url && failed !== url ? (
    <img src={url} alt="" crossOrigin="anonymous" draggable={false} onError={() => setFailed(url)} className={`block shrink-0 ${logo ? 'object-contain' : 'object-cover'}`} style={logo ? { ...box, borderRadius: u(size / 8) } : box} />
  ) : (
    <div aria-hidden="true" className="font-heading shrink-0 flex items-center justify-center" style={{ ...box, background, color, fontSize: u(size * 0.52), lineHeight: 1 }}>
      {(name.replace(/^@/, '')[0] ?? '?').toUpperCase()}
    </div>
  );
};

export const personName = (person: WrappedPerson) => person.name ?? (person.handle ? `@${person.handle}` : 'Me');

/** The headline change and the bars or dots under "Compared with 2025". */
export const Compared = ({ against, months, diff, unit, children, rows, line }: {
  against: number; /** Which months, when it isn't the whole year. */ months?: string | null; diff: number; unit: [one: string, many: string]; children: ReactNode; rows: CompareRow[]; line: string;
}) => {
  const amount = Math.abs(diff).toLocaleString();
  const number = `${diff > 0 ? '+' : '−'}${amount}`;
  return (
    <>
      <Inset top={52}>
        <div>{months ? `${months}, compared with ${against}` : `Compared with ${against}`}</div>
        {diff === 0 ? (
          <Big heading size={64} style={{ marginTop: u(10) }}>Dead level</Big>
        ) : (
          <div role="heading" aria-level={2} aria-label={`${amount} ${diff > 0 ? 'more' : 'fewer'} ${unit[1]}`} className="flex items-end" style={{ gap: u(14), marginTop: u(6) }}>
            <Big size={fitSize(number, 124, 175)} style={{ flexShrink: 0 }}>{diff > 0 ? '+' : '−'}<CountUp to={Math.abs(diff)} /></Big>
            <Big size={fitSize(unit[1], 40, 112)} style={{ paddingBottom: u(8) }}>{unit[Math.abs(diff) === 1 ? 0 : 1]}</Big>
          </div>
        )}
      </Inset>
      <Inset top={18} className="flex-1 min-h-0 flex flex-col">{children}</Inset>
      <Inset top={14}>
        {rows.map(row => (
          <div key={row.label} className="flex items-center" style={{ height: u(38), borderTop: `${u(1)} solid ${line}` }}>
            <span className="flex-1">{row.label}</span>
            <span className="text-right" style={{ width: u(58), opacity: 0.85 }}>{row.before}</span>
            <Big size={27} color={row.better ? WIN : undefined} style={{ width: u(78), textAlign: 'right' }}>{row.now}</Big>
          </div>
        ))}
      </Inset>
    </>
  );
};

// ── Drawing ───────────────────────────────────────────────────────────────────
// Dots, dice and blocks are drawn as one path per colour. A year can hold
// hundreds, and the export copies every element's styles one by one.

const n1 = (n: number) => Number(n.toFixed(2));

export const circlePath = (cx: number, cy: number, r: number) =>
  `M${n1(cx - r)} ${n1(cy)}a${n1(r)} ${n1(r)} 0 1 0 ${n1(r * 2)} 0a${n1(r)} ${n1(r)} 0 1 0 ${n1(-r * 2)} 0z`;

export const boxPath = (x: number, y: number, w: number, h: number, radius: number) => {
  const r = n1(Math.min(radius, w / 2, h / 2));
  return `M${n1(x + r)} ${n1(y)}h${n1(w - r * 2)}a${r} ${r} 0 0 1 ${r} ${r}v${n1(h - r * 2)}a${r} ${r} 0 0 1 ${-r} ${r}h${n1(r * 2 - w)}a${r} ${r} 0 0 1 ${-r} ${-r}v${n1(r * 2 - h)}a${r} ${r} 0 0 1 ${r} ${-r}z`;
};

/** A drawing that takes the space it is given and sits at the foot of it. */
export const Drawing = ({ width, height, label, align = 'xMidYMax', children }: {
  width: number; height: number; label: string; align?: 'xMidYMax' | 'xMidYMin' | 'xMidYMid'; children: ReactNode;
}) => (
  <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio={`${align} meet`} role="img" aria-label={label} className="block flex-1 min-h-0 w-full">
    {children}
  </svg>
);
