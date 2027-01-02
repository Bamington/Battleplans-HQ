/**
 * PackSlides.tsx — the BattlePack chapter, one component per slide. Which ones
 * a person gets, and every number in them, is decided in buildWrapped.ts.
 */

import CountUp from '../CountUp';
import { GAME_BANNERS } from '../../lib/gameArt';
import WrappedSlide from '../WrappedSlide';
import { MONTHS, ordinal } from '../buildWrapped';
import { Big, Face, GameIcon, Inset, Photo, PhotoGrid, fitSize, personName } from '../parts';
import { CONTENT_WIDTH, PACK, u } from '../theme';
import type { SlideProps } from './types';

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** An event's banner, or its game's artwork when it has none. */
const pictureOf = (banner: string | null, slug?: string) => banner ?? (slug ? GAME_BANNERS[slug] : null) ?? null;

/** How many of a game's icons fit in a row; past that the number says it. */
const ICONS = 3;

export const EventsSlide = ({ data, year, ref }: SlideProps<'events'>) => {
  const picture = pictureOf(data.photo, data.games[0]?.slug);
  const total = data.total.toLocaleString();
  return (
    <WrappedSlide ref={ref} year={year} colors={PACK.deep} label="Events entered">
      {picture
        ? <Photo url={picture} alt="" background="#065f46" className="flex-1 min-h-0" />
        : <div className="flex-1" />}
      <Inset top={18}>
        <div role="heading" aria-level={2} className="flex items-end" style={{ gap: u(16) }}>
          <Big size={fitSize(total, 150, 150)} color={PACK.deep.accent} style={{ lineHeight: 0.9 }}><CountUp to={data.total} /></Big>
          <Big size={44} style={{ paddingBottom: u(8) }}>{plural(data.total, 'event', 'events')}<br />entered</Big>
        </div>
      </Inset>
      <Inset top={18} className="shrink-0 flex flex-col" style={{ gap: u(10) }}>
        {data.games.map(game => (
          <div key={game.name} className="flex items-center" style={{ gap: u(12), minHeight: u(40) }}>
            {data.total > 1 && (
              <div className="shrink-0 flex justify-end" style={{ width: u(Math.min(ICONS, data.games[0].count) * 45 - 5), gap: u(5) }}>
                {Array.from({ length: Math.min(ICONS, game.count) }, (_, i) => <GameIcon key={i} slug={game.slug} size={40} />)}
              </div>
            )}
            <div className="flex-1 min-w-0" style={{ fontWeight: 700, lineHeight: 1.15 }}>{game.name}</div>
            {data.total > 1 && <Big size={30}>{game.count}</Big>}
          </div>
        ))}
        {data.other > 0 && data.games.length > 0 && <div style={{ fontWeight: 500, color: PACK.deep.footer }}>And {data.other} more</div>}
      </Inset>
    </WrappedSlide>
  );
};

/** "3 wins, 1 loss and 1 draw". */
function tally({ won, lost, drew }: { won: number; lost: number; drew: number }): string {
  const parts = [
    `${won} ${plural(won, 'win', 'wins')}`,
    lost > 0 && `${lost} ${plural(lost, 'loss', 'losses')}`,
    drew > 0 && `${drew} ${plural(drew, 'draw', 'draws')}`,
  ].filter(Boolean);
  return parts.length === 3 ? `${parts[0]}, ${parts[1]} and ${parts[2]}` : parts.join(' and ');
}

/** Bars past this are too thin to see, so a bigger field is drawn to scale. */
const MAX_BARS = 48;

export const BestFinishSlide = ({ data, year, ref }: SlideProps<'best-finish'>) => {
  const { place, field } = data;
  const picture = pictureOf(data.photo, data.game?.slug);
  const bars = Math.min(field, MAX_BARS);
  // First stays first and last stays last, whatever the scale.
  const mine = Math.round(((place - 1) / (field - 1)) * (bars - 1));
  const width = (i: number) => `${100 - (i / (bars - 1)) * 62}%`;
  const headline = ordinal(place);
  return (
    <WrappedSlide ref={ref} year={year} colors={PACK.bright} label="Best finish">
      {picture
        ? <Photo url={picture} alt="" background="#065f46" className="shrink-0" style={{ height: u(150) }} />
        : <div className="shrink-0" style={{ height: u(36) }} />}
      <Inset top={16}>
        <div role="heading" aria-level={2} className="flex items-end" style={{ gap: u(14) }}>
          <Big size={fitSize(headline, 116, 200)} style={{ lineHeight: 0.92 }}>{headline}</Big>
          <Big size={38} style={{ paddingBottom: u(6) }}>of {field.toLocaleString()}</Big>
        </div>
        <Big size={fitSize(data.name, 28, CONTENT_WIDTH, 2)} style={{ marginTop: u(8) }}>{data.name}</Big>
        <div style={{ marginTop: u(4), fontWeight: 500, lineHeight: 1.25 }}>
          {[data.game?.name, data.record && tally(data.record)].filter(Boolean).join(', ')}
        </div>
      </Inset>
      <Inset top={16} className="flex-1 min-h-0 flex flex-col">
        <div role="img" aria-label={`Your place, ${headline}, in a field of ${field}`} className="flex-1 min-h-0 flex flex-col" style={{ gap: u(bars > 24 ? 1.5 : 3) }}>
          {Array.from({ length: bars }, (_, i) => (i === mine ? (
            <div key={i} className="shrink-0 flex items-center" style={{ width: width(i), minWidth: u(110), height: u(34), borderRadius: u(17), background: '#022c22', color: PACK.bright.background, gap: u(10), fontWeight: 700 }}>
              <Face url={data.person.avatarUrl} name={personName(data.person)} size={34} background="#065f46" />
              <span>You</span>
            </div>
          ) : (
            <div key={i} className="flex-1 min-h-0" style={{ width: width(i), maxHeight: u(24), borderRadius: u(2), background: '#059669' }} />
          )))}
        </div>
      </Inset>
    </WrappedSlide>
  );
};

/** Three rows of four months, each a page off the wall. */
const Calendar = ({ byMonth }: { byMonth: number[] }) => {
  const best = Math.max(...byMonth);
  return (
    <div className="flex-1 min-h-0 grid grid-cols-4 grid-rows-3" style={{ gap: u(8) }}>
      {byMonth.map((count, month) => {
        const top = count === best;
        return (
          <div key={month} role="img" aria-label={`${MONTHS[month]}: ${count}`} className="min-h-0 overflow-hidden flex flex-col text-center" style={{ borderRadius: u(8), background: count ? '#ffffff' : '#6ee7b7' }}>
            <div className="shrink-0" style={{ padding: `${u(3)} 0`, fontSize: u(12), fontWeight: 700, background: count ? (top ? '#022c22' : '#047857') : 'transparent', color: count ? '#ffffff' : '#065f46' }}>
              {MONTHS[month].slice(0, 3)}
            </div>
            <div className="flex-1 min-h-0 flex items-center justify-center">{count > 0 && <Big size={42}>{count}</Big>}</div>
          </div>
        );
      })}
    </div>
  );
};

const PERSON = 'M9 .5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9zM2 21c0-7 3-10 7-10s7 3 7 10z';
const PER_ROW = 12, MAX_PEOPLE = 24;

/** A figure for each player, two rows at most. The number beside the name is the full count. */
const Crowd = ({ count }: { count: number }) => {
  const shown = Math.min(count, MAX_PEOPLE);
  return (
    <svg viewBox={`0 0 ${PER_ROW * 18} ${Math.ceil(shown / PER_ROW) * 24}`} aria-hidden="true" className="block w-full">
      {Array.from({ length: shown }, (_, i) => (
        <path key={i} d={PERSON} fill="#065f46" transform={`translate(${(i % PER_ROW) * 18} ${Math.floor(i / PER_ROW) * 24})`} />
      ))}
    </svg>
  );
};

export const HostedSlide = ({ data, year, ref }: SlideProps<'hosted'>) => {
  const { total, seats, people, byMonth, fullest, atVenue } = data;
  const ran = atVenue ? 'hosted' : 'ran';
  const best = Math.max(...byMonth);
  const busiest = MONTHS.filter((_, i) => byMonth[i] === best);
  const number = (seats || total).toLocaleString();
  // Names that wrap need the fourth row's space.
  const rows = fullest.some(e => e.name.length > 26) ? fullest.slice(0, 3) : fullest;
  return (
    <WrappedSlide ref={ref} year={year} colors={PACK.light} label={`Events you ${ran}`}>
      <Inset top={50}>
        <div>{seats ? `You ${ran} ${total} ${plural(total, 'event', 'events')} and filled` : `This year you ${ran}`}</div>
        <div role="heading" aria-level={2} className="flex items-end" style={{ gap: u(14), marginTop: u(4) }}>
          <Big size={fitSize(number, 130, 180)} style={{ lineHeight: 0.92 }}><CountUp to={seats || total} /></Big>
          <Big size={42} style={{ paddingBottom: u(8) }}>{seats ? plural(seats, 'seat', 'seats') : plural(total, 'event', 'events')}</Big>
        </div>
      </Inset>
      {seats ? (
        <Inset top={18} className="flex-1 min-h-0 flex flex-col justify-around">
          {rows.map((event, i) => {
            const picture = pictureOf(event.photo, event.slug);
            return (
              <div key={i} className="flex items-center" style={{ gap: u(12) }}>
                <Photo url={picture} alt="" background="#047857" className="shrink-0" style={{ width: u(68), height: u(66), borderRadius: u(8) }} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-end justify-between" style={{ gap: u(8), marginBottom: u(5), fontWeight: 700, fontSize: u(fitSize(event.name, 14, 190, 2)), lineHeight: 1.15 }}>
                    <span className="min-w-0" style={{ overflowWrap: 'anywhere' }}>{event.name}</span>
                    <span className="shrink-0" style={{ fontSize: u(14) }}>{event.players}</span>
                  </div>
                  <Crowd count={event.players} />
                </div>
              </div>
            );
          })}
        </Inset>
      ) : <Inset top={18} className="flex-1 min-h-0 flex flex-col"><Calendar byMonth={byMonth} /></Inset>}
      <Inset top={14} style={{ fontWeight: 500 }}>
        {seats ? `${people.toLocaleString()} different ${plural(people, 'person', 'people')} ${atVenue ? 'signed up to play at yours' : 'signed up because you organised something'}.`
          : busiest.length === 1 && best > 1 ? `Busiest month: ${busiest[0]}, with ${best}.`
          : 'Somebody has to book the tables. It was you.'}
      </Inset>
    </WrappedSlide>
  );
};

export const PostersSlide = ({ data, year, ref }: SlideProps<'posters'>) => (
  <WrappedSlide ref={ref} year={year} colors={PACK.deep} label="Posters from your events">
    <PhotoGrid photos={data.photos} alt="A banner from an event you ran" background="#065f46" />
    <Inset top={22}>
      <Big heading size={44} color={PACK.deep.accent}>Now showing</Big>
      <div style={{ marginTop: u(6), fontWeight: 500 }}>
        {data.photos.length === data.total ? `Every event you ${data.atVenue ? 'hosted' : 'put on'} this year.` : `From the ${data.total} events you ${data.atVenue ? 'hosted' : 'put on'} this year.`}
      </div>
    </Inset>
  </WrappedSlide>
);
