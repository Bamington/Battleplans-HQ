/**
 * BookendSlides.tsx — the opening, and the two that end the story: what kind of
 * hobbyist you were, and the card that sums the year up.
 */

import WrappedSlide from '../WrappedSlide';
import type { SummaryStat, TypeBand } from '../buildWrapped';
import { Big, Face, GameIcon, Inset, Photo, fitSize, personName } from '../parts';
import { EDGE, NEUTRAL, u } from '../theme';
import type { SlideProps } from './types';

export const CoverSlide = ({ data, year, ref }: SlideProps<'cover'>) => (
  <WrappedSlide ref={ref} year={year} colors={NEUTRAL} label={`Your ${year}`}>
    {/* One stripe for each app, stretched to the slide's height. */}
    <svg viewBox="0 0 360 640" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 block w-full h-full">
      <path d="M0 0H360V150L0 236Z" fill="#7c3aed" />
      <path d="M0 236L360 150V230L0 316Z" fill="#22c55e" />
      <path d="M0 316L360 230V310L0 396Z" fill="#f59e0b" />
    </svg>
    <div className="relative flex-1 min-h-0 flex flex-col">
      <Inset top={52}><Big size={128} style={{ letterSpacing: '-0.015em' }}>{year}</Big></Inset>
      <div className="flex-1" />
      <Inset>
        <Big heading size={54}>After Action<br />Report</Big>
        <div style={{ marginTop: u(10) }}>{data.painterOnly ? 'Your year in paint' : 'Your year on the tabletop'}</div>
        <div className="flex items-center" style={{ gap: u(10), marginTop: u(10), fontWeight: 500 }}>
          <Face url={data.person.avatarUrl} name={personName(data.person)} size={30} />
          {data.person.handle && <span className="min-w-0 truncate">{personName(data.person)}</span>}
        </div>
      </Inset>
    </div>
  </WrappedSlide>
);

const TONES: Record<TypeBand['tone'], [background: string, color: string]> = {
  plan:       ['#7c3aed', '#ffffff'],
  planDark:   ['#4c1d95', '#ffffff'],
  win:        ['#4ade80', '#052e16'],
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
          <Face url={data.person.avatarUrl} name={personName(data.person)} size={48} />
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

/** One stat on the card. The first is bigger, and is always a number. */
const Stat = ({ stat, lead, hideNames, tint }: { stat: SummaryStat; lead: boolean; hideNames?: boolean; tint: string }) => {
  const hidden = stat.rival && hideNames;
  const value = hidden ? 'Top secret' : stat.value;
  const picture = !!stat.icon || (stat.rival && !hidden);
  return (
    <div className="min-w-0 flex items-center" style={{ gap: u(8) }}>
      {stat.icon && <GameIcon slug={stat.icon} size={34} />}
      {stat.rival && !hidden && <Face url={stat.avatarUrl ?? null} name={stat.value} size={34} background={tint} />}
      <div className="min-w-0">
        <Big size={fitSize(value, lead ? 44 : 24, picture ? 98 : 144, lead ? 1 : 2)} color={stat.win ? '#86efac' : undefined}>{value}</Big>
        <div style={{ marginTop: u(3), fontSize: u(13), fontWeight: 500, lineHeight: 1.2 }}>{stat.label}</div>
      </div>
    </div>
  );
};

const StatBlock = ({ stats, background, color, tint, hideNames }: { stats: SummaryStat[]; background: string; color: string; tint: string; hideNames?: boolean }) => (
  <div className="min-h-0 grid grid-cols-2" style={{
    // Taller with more in it, so rows stay the same height in either block.
    flex: `${Math.ceil(stats.length / 2)} 1 0px`, background, color, padding: `${u(10)} ${u(EDGE)}`, columnGap: u(12), alignContent: 'space-evenly',
  }}>
    {stats.map((stat, i) => <Stat key={stat.label} stat={stat} lead={i === 0} hideNames={hideNames} tint={tint} />)}
  </div>
);

export const SummarySlide = ({ data, year, hideNames, ref }: SlideProps<'summary'>) => (
  <WrappedSlide ref={ref} year={year} colors={NEUTRAL} label="Your year in one card">
    <Inset top={36} bottom={18}>
      <div className="flex items-center" style={{ gap: u(14) }}>
        <Face url={data.person.avatarUrl} name={personName(data.person)} size={68} />
        <div className="min-w-0">
          <Big heading size={50}>My {year}</Big>
          {data.person.handle && <div className="truncate" style={{ marginTop: u(4), fontWeight: 500, lineHeight: 1.2 }}>{personName(data.person)}</div>}
          <div style={{ fontWeight: 500, lineHeight: 1.2, color: NEUTRAL.footer }}>{data.type}</div>
        </div>
      </div>
    </Inset>
    <div className="flex-1 min-h-0 flex flex-col">
      {data.plan && <StatBlock stats={data.plan} background="#6d28d9" color="#ffffff" tint="#4c1d95" hideNames={hideNames} />}
      {data.photos.length > 0 && (
        <div className="min-h-0 flex" style={{ flex: '1.8 1 0px' }}>
          {data.photos.map(url => <Photo key={url} url={url} alt="" background="#27272a" className="flex-1 min-w-0" />)}
        </div>
      )}
      {data.bench && <StatBlock stats={data.bench} background="#f59e0b" color="#431407" tint="#b45309" />}
    </div>
  </WrappedSlide>
);
