/**
 * BenchSlides.tsx — the BattleBench chapter, one component per slide. Which
 * ones a person gets, and every number in them, is decided in buildWrapped.ts.
 */

import WrappedSlide from '../WrappedSlide';
import { MONTHS } from '../buildWrapped';
import { Big, Compared, Drawing, GameIcon, Inset, Photo, PhotoGrid, boxPath, circlePath, fitSize } from '../parts';
import { BENCH, CONTENT_WIDTH, u } from '../theme';
import { Year } from './PlanSlides';
import type { SlideProps } from './types';

export const PaintedSlide = ({ data, year, ref }: SlideProps<'painted'>) => {
  const best = Math.max(...data.byMonth);
  const bestMonths = MONTHS.filter((_, i) => data.byMonth[i] === best);
  const total = data.total.toLocaleString();
  return (
    <WrappedSlide ref={ref} year={year} colors={BENCH.amber} label="Minis painted by month">
      <Inset top={48}>
        <div className="flex items-center justify-between" style={{ gap: u(10) }}>
          <Big size={fitSize(total, 150, data.photo ? 180 : CONTENT_WIDTH)} style={{ letterSpacing: '-0.02em', lineHeight: 0.9 }}>{total}</Big>
          {data.photo && <Photo url={data.photo} alt="A miniature you finished" background="#b45309" className="shrink-0" style={{ width: u(116), height: u(116), borderRadius: '50%', border: `${u(5)} solid #431407` }} />}
        </div>
        <Big heading size={46} style={{ marginTop: u(8) }}>minis painted</Big>
      </Inset>
      <Inset top={14} className="flex-1 min-h-0">
        <div className="h-full grid grid-cols-4 grid-rows-3">
          {data.byMonth.map((count, month) => {
            const size = count ? 22 + 42 * Math.sqrt(count / best) : 10;
            const top = count === best;
            return (
              <div key={month} role="img" aria-label={`${MONTHS[month]}: ${count}`} className="min-h-0 flex flex-col items-center justify-center">
                <div className="min-h-0 flex items-center justify-center" style={{ height: u(68) }}>
                  <div className="shrink-0 flex items-center justify-center" style={{
                    width: u(size), height: u(size), borderRadius: '50%', fontSize: u(15), fontWeight: 700,
                    background: top ? '#ffffff' : count ? '#431407' : '#b45309', color: top ? '#431407' : '#ffffff',
                  }}>
                    {count || null}
                  </div>
                </div>
                <div className="shrink-0 font-medium" style={{ fontSize: u(12) }}>{MONTHS[month].slice(0, 3)}</div>
              </div>
            );
          })}
        </div>
      </Inset>
      <Inset top={14} style={{ fontWeight: 500 }}>
        {bestMonths.length === 1 ? `${bestMonths[0]} was your best month.`
          : bestMonths.length === 2 ? `${bestMonths.join(' and ')} were your best months.`
          : `Your best months had ${best} ${best === 1 ? 'mini' : 'minis'} each.`}
      </Inset>
    </WrappedSlide>
  );
};

const SHADES = ['#fffbeb', '#fcd34d', '#f59e0b', '#c2620c'];
const OTHER_SHADE = '#8a4415';

export const PaintedByGameSlide = ({ data, year, ref }: SlideProps<'painted-by-game'>) => {
  const [top] = data.games;
  const headline = data.tied ? 'A bit of everything'
    : top.count / data.total > 0.5 ? `Mostly for ${top.name}`
    : `${top.name} got the most paint`;
  const groups = [
    ...data.games.map((g, i) => ({ ...g, shade: SHADES[i] })),
    ...(data.other ? [{ name: 'Everything else', count: data.other, slug: undefined, shade: OTHER_SHADE }] : []),
  ];

  const height = 226;
  const across = Math.max(8, Math.ceil(Math.sqrt((data.total * CONTENT_WIDTH) / height)));
  const pitch = CONTENT_WIDTH / across;
  let i = 0;
  const dots = groups.map(g => {
    let path = '';
    for (let n = 0; n < g.count; n++, i++) path += circlePath((i % across + 0.5) * pitch, (Math.floor(i / across) + 0.5) * pitch, pitch * 0.38);
    return <path key={g.name} d={path} fill={g.shade} />;
  });

  return (
    <WrappedSlide ref={ref} year={year} colors={BENCH.deep} label="Minis painted by game">
      <Inset top={48}><Big heading size={fitSize(headline, 42, CONTENT_WIDTH, 2)} color={BENCH.deep.accent}>{headline}</Big></Inset>
      <Inset top={16} className="flex-1 min-h-0 flex flex-col">
        <Drawing width={CONTENT_WIDTH} height={Math.ceil(data.total / across) * pitch} align="xMidYMid" label={`${data.total} dots, one for each mini, coloured by game`}>{dots}</Drawing>
      </Inset>
      <Inset top={16} className="shrink-0 flex flex-col" style={{ gap: u(7) }}>
        {groups.map(g => (
          <div key={g.name} className="flex items-center" style={{ gap: u(10), minHeight: u(32), lineHeight: 1.2 }}>
            <span className="shrink-0" style={{ width: u(16), height: u(16), borderRadius: '50%', background: g.shade }} />
            <GameIcon slug={g.slug} size={32} />
            <span className="flex-1 min-w-0">{g.name}</span>
            <Big size={24}>{g.count.toLocaleString()}</Big>
          </div>
        ))}
      </Inset>
    </WrappedSlide>
  );
};

export const FinishedMinisSlide = ({ data, year, ref }: SlideProps<'finished-minis'>) => (
  <WrappedSlide ref={ref} year={year} colors={BENCH.deep} label="Finished miniatures">
    <PhotoGrid photos={data.photos} alt="A finished miniature" background="#7c2d12" />
    <Inset top={24}>
      <Big heading size={44} color={BENCH.deep.accent}>Fresh off the desk</Big>
      <div style={{ marginTop: u(6), fontWeight: 500 }}>From the {data.total.toLocaleString()} minis you finished.</div>
    </Inset>
  </WrappedSlide>
);

const STACK = { width: CONTENT_WIDTH, height: 310, blocks: 18 };

/** A wobbly stack of blocks; the taller of the two stacks fills the drawing. */
function stack(x: number, count: number, most: number): [even: string, odd: string] {
  const block = STACK.height / STACK.blocks;
  const paths: [string, string] = ['', ''];
  const total = (count / most) * STACK.blocks;
  for (let i = 0; i < Math.ceil(total); i++) {
    const h = Math.min(1, total - i) * block;
    paths[i % 2] += boxPath(x + (i % 3) * 3, STACK.height - i * block - h, 118, Math.max(1.5, h - 2), 2);
  }
  return paths;
}

export const PileSlide = ({ data, year, ref }: SlideProps<'pile'>) => {
  const change = data.bought - data.painted;
  const most = Math.max(data.bought, data.painted);
  const [boughtA, boughtB] = stack(14, data.bought, most);
  const [paintedA, paintedB] = stack(166, data.painted, most);
  const amount = `${Math.abs(change).toLocaleString()} ${Math.abs(change) === 1 ? 'mini' : 'minis'}`;
  return (
    <WrappedSlide ref={ref} year={year} colors={BENCH.brown} label="Pile of shame">
      <Inset top={52}>
        <div>Your pile of shame {change < 0 ? 'shrank by' : change > 0 ? 'grew by' : 'ended the year'}</div>
        <Big heading size={change ? fitSize(amount, 84) : 62} color={BENCH.brown.accent} style={{ marginTop: u(4) }}>{change ? amount : 'exactly level'}</Big>
      </Inset>
      <Inset top={20} className="flex-1 min-h-0 flex flex-col">
        <Drawing width={STACK.width} height={STACK.height} label={`${data.bought} minis bought next to ${data.painted} painted`}>
          <path d={boughtA} fill="#d97706" /><path d={boughtB} fill="#b45309" />
          <path d={paintedA} fill="#fde68a" /><path d={paintedB} fill="#fcd34d" />
        </Drawing>
        <div className="shrink-0 flex justify-around text-center" style={{ marginTop: u(10), fontWeight: 500 }}>
          <span><b>{data.bought.toLocaleString()}</b> bought</span>
          <span><b>{data.painted.toLocaleString()}</b> painted</span>
        </div>
      </Inset>
      <Inset top={14} style={{ fontWeight: 500, color: BENCH.brown.accent }}>
        {change < 0 ? 'Nobody will believe you. Post this.'
          : change > 0 ? 'It’s not a pile. It’s a plan.'
          : 'One in, one out. That takes discipline.'}
      </Inset>
    </WrappedSlide>
  );
};

export const PaintedComparedSlide = ({ data, year, ref }: SlideProps<'compared'>) => {
  const most = Math.max(...data.years.map(y => y.count));
  const box = { width: 66, height: 170 };
  // Seven dots across, or more when the biggest year wouldn't fit the height.
  const across = Math.max(7, Math.ceil(Math.sqrt((most * box.width) / box.height)));
  const pitch = box.width / across;
  return (
    <WrappedSlide ref={ref} year={year} colors={BENCH.yellow} label={`Painting compared with ${data.against}`}>
      <Compared against={data.against} diff={data.diff} unit={['mini', 'minis']} rows={data.rows} line="#d97706">
        <div className="flex-1 min-h-0 flex justify-between" style={{ gap: u(10) }}>
          {data.years.map(y => {
            const height = Math.max(1, Math.ceil(y.count / across)) * pitch;
            let dots = '';
            for (let n = 0; n < y.count; n++) dots += circlePath((n % across + 0.5) * pitch, height - (Math.floor(n / across) + 0.5) * pitch, pitch * 0.42);
            return (
              <Year key={y.year} year={y.year} current={y.year === year}>
                <Big size={26} style={{ marginBottom: u(5) }}>{y.count.toLocaleString()}</Big>
                <svg viewBox={`0 0 ${box.width} ${height}`} aria-hidden="true" className="block mx-auto shrink-0" style={{ width: u(box.width), height: u(height) }}>
                  <path d={dots} fill={y.year === year ? '#431407' : '#a14a08'} />
                </svg>
              </Year>
            );
          })}
        </div>
      </Compared>
    </WrappedSlide>
  );
};
