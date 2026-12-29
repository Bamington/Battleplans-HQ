/**
 * WrappedSlideView.tsx — draws whichever slide it is given. The one place that
 * knows which component goes with which kind of data.
 */

import type { Ref } from 'react';
import type { WrappedSlideData } from './buildWrapped';
import { BattlePhotosSlide, BattlesComparedSlide, BattlesSlide, HomeGroundSlide, RecordSlide, RivalSlide, TopGamesSlide } from './slides/PlanSlides';
import { BoughtByGameSlide, FinishedMinisSlide, FirstLastSlide, PaintedByGameSlide, PaintedComparedSlide, PaintedSlide, PileSlide } from './slides/BenchSlides';
import { BestFinishSlide, EventsSlide, HostedSlide, PostersSlide } from './slides/PackSlides';
import { StoreBiggestDaySlide, StoreBookingsSlide, StoreComparedSlide, StoreGamesSlide, StoreMonthsSlide, StorePlayersSlide, StoreRegularsSlide, StoreWeekdaysSlide } from './slides/StoreSlides';
import { CoverSlide, SummarySlide, TypeSlide } from './slides/BookendSlides';

export interface WrappedSlideViewProps {
  slide: WrappedSlideData;
  year: number;
  /** Leave out other people's names and faces. */
  hideNames?: boolean;
  /** The slide itself, for renderSlideImage(). */
  ref?: Ref<HTMLDivElement>;
}

const WrappedSlideView = ({ slide, ...rest }: WrappedSlideViewProps) => {
  switch (slide.kind) {
    case 'cover':           return <CoverSlide data={slide} {...rest} />;
    case 'battles':         return <BattlesSlide data={slide} {...rest} />;
    case 'top-games':       return <TopGamesSlide data={slide} {...rest} />;
    case 'home-ground':     return <HomeGroundSlide data={slide} {...rest} />;
    case 'rival':           return <RivalSlide data={slide} {...rest} />;
    case 'record':          return <RecordSlide data={slide} {...rest} />;
    case 'battle-photos':   return <BattlePhotosSlide data={slide} {...rest} />;
    case 'compared':        return slide.chapter === 'BattlePlan'
      ? <BattlesComparedSlide data={slide} {...rest} />
      : <PaintedComparedSlide data={slide} {...rest} />;
    case 'events':          return <EventsSlide data={slide} {...rest} />;
    case 'best-finish':     return <BestFinishSlide data={slide} {...rest} />;
    case 'hosted':          return <HostedSlide data={slide} {...rest} />;
    case 'posters':         return <PostersSlide data={slide} {...rest} />;
    case 'painted':         return <PaintedSlide data={slide} {...rest} />;
    case 'painted-by-game': return <PaintedByGameSlide data={slide} {...rest} />;
    case 'first-last':      return <FirstLastSlide data={slide} {...rest} />;
    case 'finished-minis':  return <FinishedMinisSlide data={slide} {...rest} />;
    case 'pile':            return <PileSlide data={slide} {...rest} />;
    case 'bought-by-game':  return <BoughtByGameSlide data={slide} {...rest} />;
    case 'store-bookings':    return <StoreBookingsSlide data={slide} {...rest} />;
    case 'store-months':      return <StoreMonthsSlide data={slide} {...rest} />;
    case 'store-weekdays':    return <StoreWeekdaysSlide data={slide} {...rest} />;
    case 'store-biggest-day': return <StoreBiggestDaySlide data={slide} {...rest} />;
    case 'store-games':       return <StoreGamesSlide data={slide} {...rest} />;
    case 'store-compared':    return <StoreComparedSlide data={slide} {...rest} />;
    case 'store-players':     return <StorePlayersSlide data={slide} {...rest} />;
    case 'store-regulars':    return <StoreRegularsSlide data={slide} {...rest} />;
    case 'type':            return <TypeSlide data={slide} {...rest} />;
    case 'summary':         return <SummarySlide data={slide} {...rest} />;
  }
};

export default WrappedSlideView;
