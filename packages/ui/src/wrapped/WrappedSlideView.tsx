/**
 * WrappedSlideView.tsx — draws whichever slide it is given. The one place that
 * knows which component goes with which kind of data.
 */

import type { Ref } from 'react';
import type { WrappedSlideData } from './buildWrapped';
import { BattlePhotosSlide, BattlesComparedSlide, BattlesSlide, HomeGroundSlide, RecordSlide, RivalSlide, TopGamesSlide } from './slides/PlanSlides';
import { BoughtByGameSlide, FinishedMinisSlide, FirstLastSlide, PaintedByGameSlide, PaintedComparedSlide, PaintedSlide, PileSlide } from './slides/BenchSlides';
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
    case 'painted':         return <PaintedSlide data={slide} {...rest} />;
    case 'painted-by-game': return <PaintedByGameSlide data={slide} {...rest} />;
    case 'first-last':      return <FirstLastSlide data={slide} {...rest} />;
    case 'finished-minis':  return <FinishedMinisSlide data={slide} {...rest} />;
    case 'pile':            return <PileSlide data={slide} {...rest} />;
    case 'bought-by-game':  return <BoughtByGameSlide data={slide} {...rest} />;
    case 'type':            return <TypeSlide data={slide} {...rest} />;
    case 'summary':         return <SummarySlide data={slide} {...rest} />;
  }
};

export default WrappedSlideView;
