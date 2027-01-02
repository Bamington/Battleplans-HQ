/**
 * PlanSlides.tsx — the BattlePlan chapter, one component per slide. Which ones
 * a person gets, and every number in them, is decided in buildWrapped.ts.
 */

import CountUp from '../CountUp';
import type { ReactNode, Ref } from 'react';
import WrappedSlide from '../WrappedSlide';
import { MONTHS, type BattlePhoto, type Tally } from '../buildWrapped';
import { Big, Compared, Drawing, Face, GameIcon, Inset, Photo, PhotoGrid, boxPath, circlePath, fitSize, personName } from '../parts';
import { CONTENT_WIDTH, EDGE, LOSS, PLAN, WIN, u } from '../theme';
import { GAME_BANNERS } from '../../lib/gameArt';
import type { SlideProps } from './types';

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** "Busiest month: August, with 6." */
function busiest(months: number[]): string {
  const best = Math.max(...months);
  const names = MONTHS.filter((_, i) => months[i] === best);
  if (names.length === 1) return `Busiest month: ${names[0]}, with ${best}.`;
  if (names.length === 2) return `Busiest months: ${names.join(' and ')}, with ${best} each.`;
  return `Your busiest months had ${best} ${plural(best, 'battle', 'battles')} each.`;
}

const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.28, 0.28], [0.72, 0.72]],
  3: [[0.26, 0.26], [0.5, 0.5], [0.74, 0.74]],
  4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]],
  5: [[0.26, 0.26], [0.74, 0.26], [0.5, 0.5], [0.26, 0.74], [0.74, 0.74]],
  6: [[0.28, 0.24], [0.72, 0.24], [0.28, 0.5], [0.72, 0.5], [0.28, 0.76], [0.72, 0.76]],
};
/** Which face each die shows, in turn. Fixed, so the export matches the screen. */
const FACES = [3, 6, 1, 5, 2, 4, 6, 3, 5, 1, 4, 2];

export const BattlesSlide = ({ data, year, ref }: SlideProps<'battles'>) => {
  const best = Math.max(...data.byMonth);
  const column = CONTENT_WIDTH / 12;
  const pitch = Math.min(24, 170 / best), die = pitch * 0.84;
  // Only as tall as the tallest month, so it never shrinks out of line with the labels.
  const height = best * pitch;
  let bodies = '', bestBodies = '', pips = '', rolled = 0;
  data.byMonth.forEach((count, month) => {
    const x = month * column + (column - die) / 2;
    for (let i = 0; i < count; i++) {
      const y = height - (i + 1) * pitch + (pitch - die) / 2;
      const box = boxPath(x, y, die, die, die * 0.2);
      if (count === best) bestBodies += box; else bodies += box;
      const face = PIPS[FACES[rolled++ % FACES.length]];
      if (die >= 8) for (const [px, py] of face) pips += circlePath(x + px * die, y + py * die, die * 0.09);
    }
  });
  const total = data.total.toLocaleString();

  return (
    <WrappedSlide ref={ref} year={year} colors={PLAN.dark} label="Battles played">
      <Inset top={52}>
        <div>You put models on a table</div>
        <div role="heading" aria-level={2}>
          <Big size={fitSize(total, 200 + Math.max(0, 7 - best) * 12)} style={{ marginTop: u(4), letterSpacing: '-0.02em', lineHeight: 0.9 }}><CountUp to={data.total} /></Big>
          <Big size={46} style={{ marginTop: u(6) }}>times this year</Big>
        </div>
      </Inset>
      <Inset top={16} className="flex-1 min-h-0 flex flex-col">
        <Drawing width={CONTENT_WIDTH} height={height} label={`Battles by month: ${data.byMonth.map((n, i) => `${MONTHS[i]} ${n}`).join(', ')}`}>
          <path d={bodies} fill={PLAN.dark.accent} />
          <path d={bestBodies} fill="#ffffff" />
          <path d={pips} fill="#2e1065" />
        </Drawing>
        <div aria-hidden="true" className="shrink-0 flex font-medium" style={{ marginTop: u(6), fontSize: u(12), color: PLAN.dark.footer }}>
          {MONTHS.map(m => <span key={m} className="flex-1 text-center">{m[0]}</span>)}
        </div>
      </Inset>
      <Inset top={12} style={{ fontWeight: 500 }}>{busiest(data.byMonth)}</Inset>
    </WrappedSlide>
  );
};

export const TopGamesSlide = ({ data, year, ref }: SlideProps<'top-games'>) => {
  const [top] = data.games;
  return (
    <GamesBoard
      ref={ref} year={year} label="Most played games" games={data.games}
      picture={data.photo ?? (top.slug ? GAME_BANNERS[top.slug] : null) ?? null}
      headline={data.tied ? 'Too close to call' : `${top.name} ran your year`}
      note={data.tied
        ? `${data.games.filter(g => g.count === top.count).length} games tied at the top.`
        : `${data.different} different games hit the table.`}
    />
  );
};

/** Up to five games under a picture, the first one biggest. */
export const GamesBoard = ({ games: [top, ...rest], picture, headline, note, label, year, ref }: {
  games: Tally[]; picture: string | null; headline: string; note: string; label: string; year: number; ref?: Ref<HTMLDivElement>;
}) => {
  return (
    <WrappedSlide ref={ref} year={year} colors={PLAN.light} label={label}>
      {picture
        ? <Photo url={picture} alt="" background="#c4b5fd" className="flex-1 min-h-0" />
        : <div className="shrink-0" style={{ height: u(36) }} />}
      <Inset top={18}>
        <Big heading size={fitSize(headline, 46, CONTENT_WIDTH, 2)}>{headline}</Big>
      </Inset>
      <Inset top={12} className="shrink-0 flex flex-col" style={{ gap: u(7) }}>
        {[top, ...rest].map((game, i) => (
          <div key={game.name} className="flex items-center" style={{ gap: u(14), minHeight: u(i ? 38 : 58) }}>
            <GameIcon slug={game.slug} size={i ? 36 : 56} />
            <div className="flex-1 min-w-0" style={{ fontWeight: 700, fontSize: u(i ? 15 : 18), lineHeight: 1.15 }}>{game.name}</div>
            <Big size={i ? 28 : 50}>{game.count}</Big>
          </div>
        ))}
      </Inset>
      {/* Without a picture this is what stretches. */}
      {!picture && <div className="flex-1" />}
      <Inset top={12} style={{ fontWeight: 500 }}>{note}</Inset>
    </WrappedSlide>
  );
};

export const HomeGroundSlide = ({ data, year, ref }: SlideProps<'home-ground'>) => (
  <WrappedSlide ref={ref} year={year} colors={PLAN.deep} label="Most played location">
    <Inset top={52} bottom={14}>Your home ground was</Inset>
    <div className="flex-1 min-h-0 flex items-center justify-center" style={{ background: '#5b21b6', padding: `${u(18)} ${u(EDGE)}`, minHeight: u(96), maxHeight: u(260) }}>
      {data.logo
        ? <img src={data.logo} alt="" crossOrigin="anonymous" draggable={false} className="block object-contain" style={{ maxWidth: '100%', width: u(250), height: '100%', maxHeight: u(140) }} />
        : <Big heading size={fitSize(data.name, 60, CONTENT_WIDTH, 2)} style={{ textAlign: 'center' }}>{data.name}</Big>}
    </div>
    <Inset top={20}>
      {data.logo && <Big heading size={fitSize(data.name, 38)}>{data.name}</Big>}
      <div className="flex items-end" style={{ gap: u(14), marginTop: u(data.logo ? 6 : 0) }}>
        <Big size={104}><CountUp to={data.count} /></Big>
        <Big size={30} color={PLAN.deep.accent} style={{ paddingBottom: u(8), lineHeight: 1 }}>
          of your<br />{data.located} {plural(data.located, 'battle', 'battles')}
        </Big>
      </div>
      {!data.everyBattleLocated && <div style={{ marginTop: u(4), fontSize: u(14), color: PLAN.deep.footer }}>Counting battles with a location</div>}
    </Inset>
    <Inset top={14}>
      {data.others.map(place => (
        <div key={place.name} className="flex items-center" style={{ height: u(42), borderTop: `${u(1)} solid #5b21b6`, gap: u(12) }}>
          {place.logo && <Logo url={place.logo} />}
          <span className="flex-1 min-w-0" style={{ fontWeight: 500, lineHeight: 1.15 }}>{place.name}</span>
          <Big size={26}>{place.count}</Big>
        </div>
      ))}
    </Inset>
    {data.others.length < 2 && <div className="flex-1" />}
  </WrappedSlide>
);

const Logo = ({ url }: { url: string }) => (
  // As wide as the logo is, so a square one sits as close to the name as a long one.
  <img src={url} alt="" crossOrigin="anonymous" draggable={false} className="block shrink-0 object-contain" style={{ width: 'auto', maxWidth: u(56), height: u(28) }} />
);

const SMALL = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const RESULT = { won: ['W', WIN], lost: ['L', LOSS], drew: ['D', '#ddd6fe'] } as const;

export const RivalSlide = ({ data, year, hideNames, ref }: SlideProps<'rival'>) => {
  const played = data.won + data.lost + data.drew;
  const last = data.results[data.results.length - 1];
  const they = hideNames ? 'They' : data.name;
  const theyWon = `${they} won`;
  // Beside the number when it fits there, on a line of its own when it doesn’t.
  const longName = they.length > 14 || they.split(/\s+/).some(word => word.length > 7);
  const closing = last === 'lost' ? `${hideNames ? 'They' : data.name} took the last one. Rematch?`
    : last === 'won' ? 'You took the last one. They’ll want a rematch.'
    : 'The last one was a draw. Settle it.';
  return (
    <WrappedSlide ref={ref} year={year} colors={{ ...PLAN.dark, background: '#5b21b6' }} label="Biggest rival">
      {/* The two halves of the slide, split on a slant whatever its height. */}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 block w-full h-full">
        <path d="M0 53L100 38V100H0Z" fill="#2e1065" />
      </svg>
      <div className="relative flex-1 min-h-0 flex flex-col">
        <Inset top={50}>
          <div role="heading" aria-level={2} style={{ fontWeight: 500 }}>{SMALL[played] ?? played} battles. One rival.</div>
        </Inset>
        <Inset className="flex-1 min-h-0 flex items-center" style={{ gap: u(14) }}>
          <Face url={data.me.avatarUrl} name={personName(data.me)} size={108} />
          <Big size={fitSize(String(data.won), 124, 96)} color={WIN} style={{ flexShrink: 0 }}>{data.won}</Big>
          <Big size={32} style={{ paddingTop: u(50), flexShrink: 0 }}>You<br />won</Big>
        </Inset>
        <Inset className="flex-1 min-h-0 flex flex-col justify-center" top={20}>
          <div className="flex items-center justify-end" style={{ gap: u(14) }}>
          {!longName && <Big size={fitSize(theyWon, 32, 60, 3)} style={{ paddingTop: u(50), minWidth: 0 }}>{theyWon}</Big>}
          <Big size={fitSize(String(data.lost), 124, 96)} color={LOSS} style={{ flexShrink: 0 }}>{data.lost}</Big>
          <Face url={hideNames ? null : data.avatarUrl} name={hideNames ? '?' : data.name} size={108} />
          </div>
          {longName && <Big size={fitSize(theyWon, 28)} style={{ marginTop: u(8), textAlign: 'right' }}>{theyWon}</Big>}
        </Inset>
        <Inset top={10}>
          {data.drew > 0 && <div style={{ marginBottom: u(8), fontSize: u(14), color: PLAN.dark.footer }}>And {data.drew} {plural(data.drew, 'draw', 'draws')}.</div>}
          <div className="flex" role="img" aria-label={`Latest results, oldest first: ${data.results.join(', ')}`} style={{ gap: u(4) }}>
            {data.results.map((result, i) => (
              <span key={i} className="flex-1 flex items-center justify-center" style={{ maxWidth: u(48), height: u(28), borderRadius: u(4), background: RESULT[result][1], color: '#111113', fontSize: u(13), fontWeight: 700 }}>
                {RESULT[result][0]}
              </span>
            ))}
          </div>
          <div style={{ marginTop: u(14), fontWeight: 500 }}>{closing}</div>
        </Inset>
      </div>
    </WrappedSlide>
  );
};

/** One band of the record, as tall as its share of the battles. */
const Band = ({ count, word, background, color, max }: { count: number; word: string; background: string; color: string; max: number }) => {
  const small = count === 0;
  return (
    <div className="min-h-0 flex justify-between items-start" style={{
      flex: `${count} 1 0px`, minHeight: u(small ? 62 : 104), background, color, padding: `${u(small ? 14 : 20)} ${u(EDGE)} 0`,
    }}>
      <Big size={small ? 38 : fitSize(String(count), max, 210)} style={{ lineHeight: 0.86 }}><CountUp to={count} /></Big>
      <Big size={small ? 34 : 40} style={{ lineHeight: 1 }}>{word}</Big>
    </div>
  );
};

export const RecordSlide = ({ data, year, ref }: SlideProps<'record'>) => {
  const { won, lost, drew, run } = data;
  const total = won + lost + drew;
  /** Tall bands can carry bigger numbers. */
  const sizeFor = (n: number) => Math.min(210, 70 + 250 * (n / total));
  const when = run && (run.fromMonth === run.toMonth ? `in ${MONTHS[run.fromMonth]}` : `from ${MONTHS[run.fromMonth]} to ${MONTHS[run.toMonth]}`);
  return (
    <WrappedSlide ref={ref} year={year} colors={PLAN.dark} label={`Win record: ${won} won, ${lost} lost, ${drew} drew`}>
      <div className="flex-1 min-h-0 flex flex-col">
        <Band count={won} word="Won" background={WIN} color="#052e16" max={sizeFor(won)} />
        <Band count={lost} word="Lost" background="#dc2626" color="#ffffff" max={sizeFor(lost)} />
        {drew > 0 && (
          <div className="shrink-0 flex justify-between items-center" style={{ height: u(46), padding: `0 ${u(EDGE)}`, background: '#ddd6fe', color: '#2e1065' }}>
            <Big size={34}>{drew}</Big><Big size={34}>Drew</Big>
          </div>
        )}
      </div>
      <Inset top={16} style={{ fontWeight: 500 }}>
        {run ? `Your best run was ${run.length} wins in a row, ${when}.`
          : won === 0 ? 'The dice owe you one.'
          : `You won ${Math.round((won / total) * 100)}% of your battles.`}
      </Inset>
    </WrappedSlide>
  );
};

const OUTCOME = { won: 'Won', lost: 'Lost', drew: 'Drew' } as const;

/** "Won vs @natehaig", "Lost vs Nathan H. +2", or just "Won". */
const outcome = ({ result, opponents: [first, ...rest] }: BattlePhoto, hideNames?: boolean) =>
  !first || hideNames ? OUTCOME[result] : `${OUTCOME[result]} vs ${first}${rest.length ? ` +${rest.length}` : ''}`;

export const BattlePhotosSlide = ({ data, year, hideNames, ref }: SlideProps<'battle-photos'>) => (
  <WrappedSlide ref={ref} year={year} colors={PLAN.deep} label="Battle photos">
    <PhotoGrid
      alt="One of your battles" background="#5b21b6"
      photos={data.photos.map(p => {
        const tag = outcome(p, hideNames);
        // Small enough that the longest username isn't split across lines.
        const longest = Math.max(...tag.split(' ').map(word => word.length));
        return { url: p.url, tag, tagStyle: { background: RESULT[p.result][1], color: '#111113', fontSize: u(Math.min(13, 215 / longest)) } };
      })}
    />
    <Inset top={20}>
      <Big heading size={60}>{data.total.toLocaleString()} photos</Big>
      <div style={{ marginTop: u(4), fontWeight: 500, color: PLAN.deep.footer }}>from {data.battles} of your battles</div>
    </Inset>
  </WrappedSlide>
);

export const BattlesComparedSlide = ({ data, year, ref }: SlideProps<'compared'>) => {
  const most = Math.max(...data.years.map(y => y.count));
  return (
    <WrappedSlide ref={ref} year={year} colors={PLAN.dark} label={`Battles compared with ${data.against}`}>
      <Compared against={data.against} diff={data.diff} unit={['battle', 'battles']} rows={data.rows} line="#7c3aed">
        <div className="flex-1 min-h-0 flex" style={{ gap: u(12) }}>
          {data.years.map(y => (
            <Year key={y.year} year={y.year} current={y.year === year}>
              <Big size={28} style={{ marginBottom: u(4) }}>{y.count.toLocaleString()}</Big>
              <div style={{
                flex: `0 1 ${(y.count / most) * 100}%`, minHeight: u(3), borderRadius: `${u(4)} ${u(4)} 0 0`,
                background: y.year === year ? '#ffffff' : '#8b5cf6',
              }} />
            </Year>
          ))}
        </div>
      </Compared>
    </WrappedSlide>
  );
};

/** One column of a comparison, with its bar standing on the label. */
export const Year = ({ year, current, children }: { year: number; current: boolean; children: ReactNode }) => (
  <div className="flex-1 min-w-0 min-h-0 flex flex-col text-center" style={{ maxWidth: u(110) }}>
    <div className="flex-1 min-h-0 flex flex-col justify-end">{children}</div>
    <div className="shrink-0" style={{ marginTop: u(6), fontSize: u(14), fontWeight: current ? 700 : 500 }}>{year}</div>
  </div>
);
