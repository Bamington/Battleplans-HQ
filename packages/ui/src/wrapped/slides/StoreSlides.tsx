/**
 * StoreSlides.tsx — a store's bookings and players, one component per slide.
 * Which ones a store gets, and every number in them, is decided in
 * buildStoreWrapped.ts. Its events use BattlePack's own slides.
 */

import CountUp from '../CountUp';
import { GAME_BANNERS, GAME_ICONS } from '../../lib/gameArt';
import WrappedSlide from '../WrappedSlide';
import { WEEKDAYS, single, weekdayOf } from '../buildStoreWrapped';
import { MONTHS, plural } from '../buildWrapped';
import { Big, Compared, Drawing, Face, GameIcon, Inset, boxPath, fitSize } from '../parts';
import { CONTENT_WIDTH, PLAN, u } from '../theme';
import { GamesBoard, Year } from './PlanSlides';
import type { SlideProps } from './types';

const SQUARE = 9, GAP = 2, ROW = 13, NAMES = 30;
/** One table, a few, plenty, packed: from the quarter of the busiest day it is in. */
const SHADES = ['#6d28d9', '#8b5cf6', '#c4b5fd', '#ffffff'];

export const StoreBookingsSlide = ({ data, year, ref }: SlideProps<'store-bookings'>) => {
  const most = Math.max(...data.days.flat());
  const paths = SHADES.map(() => ''), total = data.total.toLocaleString();
  let empty = '';
  data.days.forEach((days, month) => days.forEach((count, day) => {
    if (day >= new Date(Date.UTC(year, month + 1, 0)).getUTCDate()) return;
    const box = boxPath(NAMES + day * (SQUARE + GAP) * 0.8, month * ROW, SQUARE * 0.8, ROW - GAP, 1.5);
    if (count) paths[Math.ceil((count / most) * SHADES.length) - 1] += box; else empty += box;
  }));
  return (
    <WrappedSlide ref={ref} year={year} colors={PLAN.deep} label="Tables booked">
      <Inset top={50}>
        <div>Your tables were booked</div>
        <div role="heading" aria-level={2}>
          <Big size={fitSize(total, 190)} style={{ marginTop: u(4), letterSpacing: '-0.02em', lineHeight: 0.9 }}><CountUp to={data.total} /></Big>
          <Big size={46} style={{ marginTop: u(6) }}>times this year</Big>
        </div>
      </Inset>
      <Inset top={18} className="flex-1 min-h-0 flex flex-col">
        <Drawing width={CONTENT_WIDTH} height={ROW * 12} align="xMidYMid" label={`A square for every day of the year, brighter for more tables. Booked on ${data.open} days.`}>
          <path d={empty} fill="#3b1a7a" />
          {paths.map((d, i) => <path key={SHADES[i]} d={d} fill={SHADES[i]} />)}
          {MONTHS.map((m, i) => <text key={m} x="0" y={i * ROW + 9} fill={PLAN.deep.footer} fontSize="9.5" fontWeight="500">{m.slice(0, 3)}</text>)}
        </Drawing>
      </Inset>
      <Inset top={12} style={{ fontWeight: 500 }}>
        Somebody was playing on {data.open} different {plural(data.open, 'day', 'days')}. The brighter the square, the fuller the room.
      </Inset>
    </WrappedSlide>
  );
};

export const StoreMonthsSlide = ({ data, year, ref }: SlideProps<'store-months'>) => {
  const best = Math.max(...data.byMonth);
  const top = single(MONTHS, data.byMonth);
  return (
    <WrappedSlide ref={ref} year={year} colors={PLAN.light} label="Busiest months">
      <Inset top={50}>
        <div>Your busiest month was</div>
        <Big heading size={fitSize(top ?? 'A tie', 92, CONTENT_WIDTH * 0.86)} style={{ marginTop: u(4) }}>{top ?? 'A tie'}</Big>
      </Inset>
      <Inset top={18} className="flex-1 min-h-0 flex flex-col" style={{ gap: u(5) }}>
        {data.byMonth.map((count, i) => i >= data.from && (
          <div key={i} className="flex-1 min-h-0 flex items-center" style={{ gap: u(10), maxHeight: u(64) }}>
            <span className="shrink-0" style={{ width: u(34), fontSize: u(14), fontWeight: count === best ? 700 : 500 }}>{MONTHS[i].slice(0, 3)}</span>
            <div className="flex-1 min-w-0 h-full">
              <div className="h-full" style={{ width: `${(count / best) * 100}%`, minWidth: u(3), borderRadius: u(4), background: count === best ? '#5b21b6' : '#a78bfa' }} />
            </div>
            <Big size={24} style={{ width: u(42), textAlign: 'right' }}>{count.toLocaleString()}</Big>
          </div>
        ))}
      </Inset>
    </WrappedSlide>
  );
};

export const StoreWeekdaysSlide = ({ data, year, ref }: SlideProps<'store-weekdays'>) => {
  const best = Math.max(...data.days);
  const top = single(WEEKDAYS, data.days);
  const tied = WEEKDAYS.filter((_, i) => data.days[i] === best);
  const headline = top ? `${top} is game day` : tied.length === 2 ? `${tied.join(' and ')} are game days` : 'Too close to call';
  return (
    <WrappedSlide ref={ref} year={year} colors={PLAN.dark} label="Busiest days of the week">
      <Inset top={50}>
        <Big heading size={fitSize(headline, 68, CONTENT_WIDTH, 2)}>{headline}</Big>
      </Inset>
      <Inset top={22} className="flex-1 min-h-0 flex" style={{ gap: u(8) }}>
        {data.days.map((count, i) => (
          <div key={i} role="img" aria-label={`${WEEKDAYS[i]}: ${count}`} className="flex-1 min-w-0 min-h-0 flex flex-col text-center">
            <div className="flex-1 min-h-0 flex flex-col justify-end">
              <Big size={fitSize(best.toLocaleString(), 26, 32)} style={{ marginBottom: u(4) }}>{count.toLocaleString()}</Big>
              <div style={{ flex: `0 1 ${(count / best) * 100}%`, minHeight: u(3), borderRadius: `${u(4)} ${u(4)} 0 0`, background: count === best ? '#ffffff' : '#8b5cf6' }} />
            </div>
            <div className="shrink-0" style={{ marginTop: u(6), fontSize: u(13), fontWeight: count === best ? 700 : 500 }}>{WEEKDAYS[i].slice(0, 3)}</div>
          </div>
        ))}
      </Inset>
      <Inset top={16} style={{ fontWeight: 500, overflowWrap: 'anywhere' }}>
        {data.timeslot
          ? `Busiest session: ${data.timeslot.name}, with ${data.timeslot.count.toLocaleString()} of your ${data.timeslot.of.toLocaleString()} bookings.`
          : `${best.toLocaleString()} tables booked on ${top ? `${top}s` : 'your busiest days'}.`}
      </Inset>
    </WrappedSlide>
  );
};

/** Past this many the tiles are too small to make out, and the number says it. */
const MAX_TABLES = 18;

export const StoreBiggestDaySlide = ({ data, year, ref }: SlideProps<'store-biggest-day'>) => {
  const shown = Math.min(data.tables, MAX_TABLES);
  const columns = shown > 12 ? 6 : 4;
  const tile = (CONTENT_WIDTH - (columns - 1) * 10) / columns;
  return (
    <WrappedSlide ref={ref} year={year} colors={{ ...PLAN.deep, background: '#5b21b6' }} label="Busiest single day">
      <Inset top={44}>Your biggest day</Inset>
      <Inset top={12} className="flex-1 min-h-0 flex flex-col">
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col text-center" style={{ background: '#ffffff', color: '#2e1065', borderRadius: u(16), maxHeight: u(300) }}>
          <div className="shrink-0" style={{ background: '#2e1065', color: '#ffffff', padding: `${u(8)} 0`, fontWeight: 700 }}>{WEEKDAYS[weekdayOf(data.date)]}</div>
          <div role="heading" aria-level={2} className="flex-1 min-h-0 flex flex-col items-center justify-center">
            <Big size={150} style={{ lineHeight: 0.88 }}>{Number(data.date.slice(8, 10))}</Big>
            <Big size={40}>{MONTHS[Number(data.date.slice(5, 7)) - 1]}</Big>
          </div>
        </div>
      </Inset>
      <Inset top={18}>
        <Big size={48}>{data.tables} tables booked</Big>
        <div className="flex flex-wrap" style={{ gap: u(10), marginTop: u(12) }}>
          {Array.from({ length: shown }, (_, i) => {
            const slug = data.games[i];
            return slug && GAME_ICONS[slug]
              ? <GameIcon key={i} slug={slug} size={tile > 60 ? 56 : tile} />
              : <div key={i} aria-hidden="true" style={{ width: u(Math.min(tile, 56)), height: u(Math.min(tile, 56)), borderRadius: u(10), background: '#7c3aed' }} />;
          })}
        </div>
        {data.ties > 0 && <div style={{ marginTop: u(10), fontWeight: 500 }}>{data.ties === 1 ? 'And one other day just as busy.' : `One of ${data.ties + 1} days this busy.`}</div>}
      </Inset>
    </WrappedSlide>
  );
};

export const StoreGamesSlide = ({ data, year, ref }: SlideProps<'store-games'>) => {
  const [top] = data.games;
  return (
    <GamesBoard
      ref={ref} year={year} label="Most booked games" games={data.games}
      picture={(top.slug && GAME_BANNERS[top.slug]) || null}
      headline={data.tied ? 'Too close to call' : `${top.name} ruled your tables`}
      note={`${data.different} different games got a table.`}
    />
  );
};

export const StoreComparedSlide = ({ data, year, ref }: SlideProps<'store-compared'>) => {
  const most = Math.max(data.before, data.now);
  return (
    <WrappedSlide ref={ref} year={year} colors={PLAN.dark} label={`Bookings compared with ${data.against}`}>
      <Compared against={data.against} months={data.months} diff={data.diff} unit={['booking', 'bookings']} rows={data.rows} line="#7c3aed">
        <div className="flex-1 min-h-0 flex" style={{ gap: u(12) }}>
          {([[data.against, data.before], [year, data.now]] as const).map(([y, count]) => (
            <Year key={y} year={y} current={y === year}>
              <Big size={28} style={{ marginBottom: u(4) }}>{count.toLocaleString()}</Big>
              <div style={{ flex: `0 1 ${(count / most) * 100}%`, minHeight: u(3), borderRadius: `${u(4)} ${u(4)} 0 0`, background: y === year ? '#ffffff' : '#8b5cf6' }} />
            </Year>
          ))}
        </div>
      </Compared>
    </WrappedSlide>
  );
};

const PERSON = 'M9 .5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9zM2 21c0-7 3-10 7-10s7 3 7 10z';
const MAX_PEOPLE = 120;

export const StorePlayersSlide = ({ data, year, ref }: SlideProps<'store-players'>) => {
  const { total, returned, newcomers } = data;
  const shown = Math.min(total, MAX_PEOPLE);
  const cameBack = Math.round((returned / total) * shown);
  const perRow = shown > 60 ? 12 : shown > 24 ? 10 : 6;
  const number = total.toLocaleString();
  return (
    <WrappedSlide ref={ref} year={year} colors={PLAN.deep} label="Players">
      <Inset top={50}>
        <div>This year you made room for</div>
        <div role="heading" aria-level={2} className="flex items-end" style={{ gap: u(14), marginTop: u(4) }}>
          <Big size={fitSize(number, 130, 150)} style={{ lineHeight: 0.92, flexShrink: 0 }}><CountUp to={total} /></Big>
          <Big size={42} style={{ paddingBottom: u(8) }}>players</Big>
        </div>
      </Inset>
      <Inset top={20} className="flex-1 min-h-0 flex flex-col">
        <Drawing width={perRow * 18} height={Math.ceil(shown / perRow) * 24} align="xMidYMid" label={`${returned} of ${total} players booked on more than one day`}>
          {Array.from({ length: shown }, (_, i) => (
            <path key={i} d={PERSON} fill={i < cameBack ? '#ffffff' : '#7c3aed'} transform={`translate(${(i % perRow) * 18} ${Math.floor(i / perRow) * 24})`} />
          ))}
        </Drawing>
      </Inset>
      <Inset top={18}>
        <Big size={36} color={PLAN.deep.accent}>{returned === total ? 'All of them came back' : `${returned.toLocaleString()} came back for more`}</Big>
        {!!newcomers && <div style={{ marginTop: u(6), fontWeight: 500 }}>{newcomers.toLocaleString()} booked with you for the first time.</div>}
      </Inset>
    </WrappedSlide>
  );
};

export const StoreRegularsSlide = ({ data, year, hideNames, ref }: SlideProps<'store-regulars'>) => {
  const people = data.people.map((p, i) => (hideNames ? { ...p, name: `Regular no. ${i + 1}`, avatarUrl: null } : p));
  const [top, ...rest] = people;
  const face = (p: typeof top, size: number) => <Face url={p.avatarUrl} name={hideNames ? '?' : p.name} size={size} />;
  return (
    <WrappedSlide ref={ref} year={year} colors={PLAN.light} label="Most loyal regulars">
      <Inset top={46} className="flex-1 min-h-0 flex flex-col justify-center">
        <div>Your most loyal {rest[0]?.days === top.days ? 'regulars' : 'regular'}</div>
        <div className="flex items-center" style={{ gap: u(18), marginTop: u(14) }}>
          {face(top, 116)}
          <div className="min-w-0">
            <Big size={fitSize(String(top.days), 100, 150)} style={{ lineHeight: 0.9 }}><CountUp to={top.days} /></Big>
            <Big size={32}>days in</Big>
          </div>
        </div>
        <Big heading size={fitSize(top.name, 46)} color={PLAN.light.accent} style={{ marginTop: u(14) }}>{top.name}</Big>
      </Inset>
      <Inset top={16}>
        {rest.map((p, i) => (
          <div key={i} className="flex items-center" style={{ gap: u(12), height: u(56), borderTop: `${u(1)} solid #a78bfa` }}>
            {face(p, 38)}
            <span className="flex-1 min-w-0" style={{ fontWeight: 700, fontSize: u(fitSize(p.name, 17, 145)), lineHeight: 1.15, overflowWrap: 'anywhere' }}>{p.name}</span>
            <Big size={32}>{p.days}</Big>
          </div>
        ))}
      </Inset>
      <Inset top={10} style={{ fontWeight: 500 }}>Counting the days they booked a table.</Inset>
    </WrappedSlide>
  );
};
