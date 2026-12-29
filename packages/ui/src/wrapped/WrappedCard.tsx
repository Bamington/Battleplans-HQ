/**
 * WrappedCard.tsx — the way in to the After Action Report: a banner above a
 * screen's columns.
 *
 *   <WrappedCard userId={userId} place="home" />    26 December to the end of
 *                                                   February
 *   <WrappedCard userId={userId} place="stats" />   all year
 *
 * With `store`, it is that store's or club's report, for its admins.
 *
 * Renders nothing for anyone whose year is too thin for a report.
 * WrappedCardView is the card itself, for the gallery.
 */

import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Button from '../components/Button';
import { supabase } from '../lib/supabase';
import { MIN } from './buildWrapped';
import { countEvents } from './loadEvents';
import { hasStoreReport } from './loadStore';
import { REPORT_PATH, isReportSeason, reportYear } from './reportYear';

/** Whose report, when it isn't the signed-in user's own. */
export interface WrappedCardStore { id: string; kind?: string | null }

export interface WrappedCardViewProps {
  year: number;
  /** Set for a store's or club's report. */
  kind?: string | null;
  onOpen: () => void;
}

/** The report's three stripes, over and over. They repeat every 198.6px across, which is how far aar-drift moves them. */
const STRIPES = 'repeating-linear-gradient(115deg, #7c3aed 0 40px, #22c55e 40px 80px, #f59e0b 80px 120px, #111113 120px 180px)';

export const WrappedCardView = ({ year, kind, onOpen }: WrappedCardViewProps) => (
  <section
    aria-label={`${year} After Action Report`}
    className="relative overflow-hidden w-full max-w-3xl mx-auto bg-[#111113] border border-white/20 rounded-xl shadow-lg"
  >
    <div aria-hidden="true" className="aar-drift absolute inset-y-0 -left-[200px] right-0" style={{ background: STRIPES }} />
    {/* Keeps the words readable whatever is passing behind them. */}
    <div aria-hidden="true" className="absolute -inset-px bg-linear-to-r from-[#111113] from-35% to-transparent to-85%" />
    <div className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-3 p-4 sm:px-6 sm:py-5">
      <div className="min-w-0">
        <h2 className="font-heading text-white leading-[0.95]">
          <span className="block text-lg sm:text-2xl">{kind ? `Your ${kind === 'club' ? 'club' : 'store'}’s ${year}` : `Your ${year}`}</span>
          <span className="block text-[1.7rem] sm:text-4xl">After Action Report</span>
        </h2>
        <p className="hidden sm:block mt-1.5 font-body text-sm text-neutral-200">{kind === 'club' ? 'Your club’s year in events, ready to share.' : kind ? 'Your year in bookings, regulars and events, ready to share.' : 'Your year in battles, events and minis, ready to share.'}</p>
      </div>
      <Button className="aar-glow shrink-0" onClick={onOpen}>View report</Button>
    </div>
  </section>
);

/** Whether the year has enough for a report, without loading the whole of it. */
async function hasReport(userId: string, year: number): Promise<boolean> {
  const from = `${year}-01-01`, to = `${year}-12-31`;
  const [battles, models] = await Promise.all([
    supabase.from('battles').select('id').eq('user_id', userId)
      .gte('date_played', from).lte('date_played', to).limit(MIN.battles),
    // The biggest few are enough to know: each row is one mini or more.
    supabase.from('models').select('count').eq('user_id', userId).eq('status', 'Painted').eq('painted_by_me', true)
      .gte('painted_date', from).lte('painted_date', to).order('count', { ascending: false }).limit(MIN.painted),
  ]);
  // An invitation, not the report: if it can't be checked, it isn't offered.
  if ((battles.data?.length ?? 0) >= MIN.battles) return true;
  if ((models.data ?? []).reduce((sum, m) => sum + (m.count as number), 0) >= MIN.painted) return true;
  return (await countEvents(userId, year)) >= MIN.eventsAlone;
}

export interface WrappedCardProps {
  userId: string | null;
  store?: WrappedCardStore;
  place: 'home' | 'stats';
}

const WrappedCard = ({ userId, store, place }: WrappedCardProps) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [today] = useState(() => new Date());
  const year = reportYear(today);
  const storeId = store?.id;
  /** Whose report is ready: switching stores must not leave the last one's card up. */
  const subject = storeId ?? userId;
  const [ready, setReady] = useState<string | null>(null);
  const wanted = place === 'stats' || isReportSeason(today);

  useEffect(() => {
    if (!userId || !subject || !wanted) return;
    let cancelled = false;
    (storeId ? hasStoreReport(storeId, year) : hasReport(userId, year)).then(yes => { if (!cancelled) setReady(yes ? subject : null); }, () => {});
    return () => { cancelled = true; };
  }, [userId, storeId, subject, wanted, year]);

  if (!wanted || !ready || ready !== subject) return null;
  return (
    <div className="shrink-0 px-3 md:px-9 pt-3 md:pt-6">
      <WrappedCardView
        year={year} kind={store && (store.kind ?? 'venue')}
        onOpen={() => navigate(`${REPORT_PATH}/${year}${storeId ? `/${storeId}` : ''}`, { state: { from: pathname } })}
      />
    </div>
  );
};

export default WrappedCard;
