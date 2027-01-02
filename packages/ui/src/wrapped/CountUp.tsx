/**
 * CountUp.tsx — a slide's big number, counted up to as the slide is turned to.
 *
 * Only inside a <SlideOnScreen>, which the player puts round each slide.
 * Anywhere else (the share sheet and so the exported image, the gallery) it is
 * plainly the number, as it is for anyone who prefers reduced motion.
 */

import { createContext, useContext, useLayoutEffect, useState } from 'react';

/** Whether the slide is the one being looked at. Undefined outside the player. */
export const SlideOnScreen = createContext<boolean | undefined>(undefined);

const COUNT_MS = 900;

const CountUp = ({ to }: { to: number }) => {
  const onScreen = useContext(SlideOnScreen);
  /** Null when there is nothing left to count. */
  const [shown, setShown] = useState<number | null>(null);

  useLayoutEffect(() => {
    if (!onScreen || to < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0, began = 0;
    const tick = (now: number) => {
      began ||= now;
      const t = Math.min(1, (now - began) / COUNT_MS);
      setShown(t < 1 ? Math.round(to * (1 - (1 - t) ** 3)) : null);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    setShown(0);
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); setShown(null); };
  }, [onScreen, to]);

  const final = to.toLocaleString();
  if (shown === null) return final;
  return (
    // The final number holds the space, and is what a screen reader reads, so
    // nothing beside it moves as the digits change.
    <span className="relative">
      <span style={{ opacity: 0 }}>{final}</span>
      <span aria-hidden="true" className="absolute left-0 top-0 whitespace-nowrap">{shown.toLocaleString()}</span>
    </span>
  );
};

export default CountUp;
