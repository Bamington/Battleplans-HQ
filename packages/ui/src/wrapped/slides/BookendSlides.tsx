/**
 * BookendSlides.tsx — the opening, and the two that end the story: what kind of
 * hobbyist you were, and the card that sums the year up.
 */

import WrappedSlide from '../WrappedSlide';
import type { SummaryStat, TypeBand } from '../buildWrapped';
import { Big, Face, GameIcon, Inset, Photo, fitSize, personName } from '../parts';
import { EDGE, LOSS, NEUTRAL, WIN, u } from '../theme';
import type { SlideProps } from './types';

/**
 * The stripes slide in one after another, the words rise, and light keeps
 * crossing the stripes. The aar-* animations are in packages/ui's index.css;
 * without them, as in the shared image, everything is simply in its place.
 */
const STRIPES = [
  ['M0 0H360V150L0 236Z', '#7c3aed'],
  ['M0 236L360 150V230L0 316Z', '#22c55e'],
  ['M0 316L360 230V310L0 396Z', '#f59e0b'],
];
const delay = (seconds: number) => ({ animationDelay: `${seconds}s` });

export const CoverSlide = ({ data, year, ref }: SlideProps<'cover'>) => (
  <WrappedSlide ref={ref} year={year} colors={NEUTRAL} label={`Your ${year}`}>
    {/* One stripe for each app, stretched to the slide's height. */}
    <svg viewBox="0 0 360 640" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 block w-full h-full">
      {STRIPES.map(([d, fill], i) => <path key={fill} d={d} fill={fill} className={i % 2 ? 'aar-from-right' : 'aar-from-left'} style={delay(i * 0.12)} />)}
      <clipPath id="aar-stripes"><path d="M0 0H360V310L0 396Z" /></clipPath>
      <g clipPath="url(#aar-stripes)">
        <path d="M0 0H70L-60 640H-130Z" fill="#ffffff" opacity="0" className="aar-shine" />
      </g>
    </svg>
    <div className="relative flex-1 min-h-0 flex flex-col">
      <Inset top={52}><div className="aar-pop" style={delay(0.45)}><Big size={128} style={{ letterSpacing: '-0.015em' }}>{year}</Big></div></Inset>
      <div className="flex-1" />
      <Inset>
        <div className="aar-rise" style={delay(0.7)}><Big heading size={54}>After Action<br />Report</Big></div>
        <div className="aar-rise" style={{ marginTop: u(10), ...delay(0.85) }}>{data.line ?? (data.painterOnly ? 'Your year in paint' : 'Your year on the tabletop')}</div>
        <div className="aar-rise flex items-center" style={{ gap: u(10), marginTop: u(10), fontWeight: 500, ...delay(1) }}>
          <Face url={data.person.avatarUrl} name={personName(data.person)} size={30} logo={!!data.person.name} />
          {(data.person.handle || data.person.name) && <span className="min-w-0 truncate">{personName(data.person)}</span>}
        </div>
      </Inset>
    </div>
  </WrappedSlide>
);

const TONES: Record<TypeBand['tone'], [background: string, color: string]> = {
  plan:       ['#7c3aed', '#ffffff'],
  planDark:   ['#4c1d95', '#ffffff'],
  planLight:  ['#ddd6fe', '#2e1065'],
  win:        ['#4ade80', '#052e16'],
  pack:       ['#34d399', '#022c22'],
  packDark:   ['#065f46', '#ffffff'],
  packLight:  ['#a7f3d0', '#022c22'],
  bench:      ['#f59e0b', '#431407'],
  benchLight: ['#fcd34d', '#431407'],
  benchDark:  ['#92400e', '#ffffff'],
};

export const TypeSlide = ({ data, year, ref }: SlideProps<'type'>) => {
  // Every band or none: a photo beside only some of them looks like a mistake.
  const pictures = data.bands.every(b => b.photo);
  return (
    <WrappedSlide ref={ref} year={year} colors={NEUTRAL} label={`You’re ${data.name}`}>
      <Inset top={48}>
        <div className="flex items-center" style={{ gap: u(12) }}>
          <Face url={data.person.avatarUrl} name={personName(data.person)} size={48} logo={!!data.person.name} />
          <span>You’re</span>
        </div>
        <Big heading size={fitSize(data.name, 62)} style={{ marginTop: u(12) }}>{data.name}</Big>
        <div style={{ marginTop: u(10), fontSize: u(17) }}>{data.line}</div>
      </Inset>
      <div className="flex-1 min-h-0 flex flex-col" style={{ marginTop: u(22) }}>
        {data.bands.map(band => {
          const value = band.value.toLocaleString();
          const [background, color] = TONES[band.tone];
          return (
            <div key={band.label} className="flex-1 min-h-0 flex items-center" style={{ background, color, gap: u(16), paddingLeft: pictures ? 0 : u(EDGE), paddingRight: u(16) }}>
              {pictures && <Photo url={band.photo} alt="" background={background} className="shrink-0 h-full" style={{ width: u(120) }} />}
              <Big size={fitSize(value, 60, 92)} style={{ width: u(92), flexShrink: 0 }}>{value}</Big>
              <span className="flex-1 min-w-0" style={{ fontWeight: 700, lineHeight: 1.2 }}>{band.label}</span>
            </div>
          );
        })}
      </div>
    </WrappedSlide>
  );
};

const Results = ({ won, lost, drew }: { won: number; lost: number; drew: number }) => (
  <span className="flex" role="img" aria-label={`${won} won, ${lost} lost, ${drew} drew`} style={{ gap: u(4) }}>
    {([[won, 'W', WIN], [lost, 'L', LOSS], [drew, 'D', '#ddd6fe']] as const).filter(([count, letter]) => count > 0 || letter !== 'D').map(([count, letter, background]) => (
      <span key={letter} style={{ background, color: '#111113', borderRadius: u(4), padding: `${u(1)} ${u(7)}`, fontWeight: 700 }}>{count}{letter}</span>
    ))}
  </span>
);

/** One stat on the card. The first is bigger, and is always a number. `dense` is for a card with all three apps on it. */
const Stat = ({ stat, lead, dense, hideNames, tint }: { stat: SummaryStat; lead: boolean; dense: boolean; hideNames?: boolean; tint: string }) => {
  const hidden = stat.rival && hideNames;
  const value = hidden ? 'Top secret' : stat.value;
  const pictureSize = stat.wide && !dense ? 44 : 34;
  const width = stat.wide ? 248 : 144;
  return (
    <div className={`min-w-0 flex items-center ${stat.wide ? 'col-span-2' : ''}`} style={{ gap: u(stat.wide ? 12 : 8) }}>
      {stat.icon && <GameIcon slug={stat.icon} size={pictureSize} />}
      {stat.rival && <Face url={hidden ? null : stat.rival.avatarUrl} name={hidden ? '?' : stat.value} size={pictureSize} background={tint} />}
      <div className="min-w-0">
        <Big size={fitSize(value, lead ? (dense ? 34 : 44) : stat.wide && !dense ? 28 : 24, width, lead || stat.wide ? 1 : 2)} color={stat.win ? '#86efac' : undefined}>{value}</Big>
        <div className="flex items-center" style={{ gap: u(10), marginTop: u(dense ? 1 : 3), fontSize: u(13), fontWeight: 500, lineHeight: 1.2 }}>
          {stat.label}
          {stat.rival && <Results {...stat.rival} />}
        </div>
      </div>
    </div>
  );
};

const rowsOf = (stats: SummaryStat[]) => {
  const wide = stats.filter(s => s.wide).length;
  return wide + Math.ceil((stats.length - wide) / 2);
};

const StatBlock = ({ stats, dense, background, color, tint, hideNames }: { stats: SummaryStat[]; dense: boolean; background: string; color: string; tint: string; hideNames?: boolean }) => (
  <div className="min-h-0 grid grid-cols-2" style={{
    // Taller with more in it, so rows stay the same height in either block.
    flex: `${rowsOf(stats)} 1 0px`, background, color, padding: `${u(10)} ${u(EDGE)}`, columnGap: u(12), alignContent: 'space-evenly',
  }}>
    {stats.map((stat, i) => <Stat key={stat.label} stat={stat} lead={i === 0} dense={dense} hideNames={hideNames} tint={tint} />)}
  </div>
);

export const SummarySlide = ({ data, year, hideNames, ref }: SlideProps<'summary'>) => {
  const dense = !!(data.plan && data.pack && data.bench);
  return (
    <WrappedSlide ref={ref} year={year} colors={NEUTRAL} label="Your year in one card">
      <Inset top={36} bottom={18}>
        <div className="flex items-center" style={{ gap: u(14) }}>
          <Face url={data.person.avatarUrl} name={personName(data.person)} size={68} logo={!!data.person.name} />
          <div className="min-w-0">
            <Big heading size={50}>{data.person.name ? 'Our' : 'My'} {year}</Big>
            {(data.person.handle || data.person.name) && <div className="truncate" style={{ marginTop: u(4), fontWeight: 500, lineHeight: 1.2 }}>{personName(data.person)}</div>}
            <div style={{ fontWeight: 500, lineHeight: 1.2, color: NEUTRAL.footer }}>{data.type}</div>
          </div>
        </div>
      </Inset>
      <div className="flex-1 min-h-0 flex flex-col">
        {data.plan && <StatBlock stats={data.plan} dense={dense} background="#6d28d9" color="#ffffff" tint="#4c1d95" hideNames={hideNames} />}
        {data.pack && <StatBlock stats={data.pack} dense={dense} background="#34d399" color="#022c22" tint="#065f46" />}
        {data.photos.length > 0 && (
          <div className="min-h-0 flex" style={{ flex: '1.6 1 0px' }}>
            {data.photos.map(url => <Photo key={url} url={url} alt="" background="#27272a" className="flex-1 min-w-0" />)}
          </div>
        )}
        {data.bench && <StatBlock stats={data.bench} dense={dense} background="#f59e0b" color="#431407" tint="#b45309" />}
      </div>
    </WrappedSlide>
  );
};
