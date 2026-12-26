/**
 * WrappedCard.tsx — the way in to the After Action Report: a slim card above a
 * screen's columns.
 *
 *   <WrappedCard userId={userId} place="home" />    26 December to the end of
 *                                                   February, until dismissed
 *   <WrappedCard userId={userId} place="stats" />   all year, always there
 *
 * Renders nothing for anyone whose year is too thin for a report.
 * WrappedCardView is the card itself, for the gallery.
 */

import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Button from '../components/Button';
import CloseCircle from '../icons/CloseCircle';
import { supabase } from '../lib/supabase';
import { MIN } from './buildWrapped';
import { REPORT_PATH, isReportSeason, reportYear } from './reportYear';

export interface WrappedCardViewProps {
  year: number;
  onOpen: () => void;
  /** Shows a dismiss button. */
  onDismiss?: () => void;
}

export const WrappedCardView = ({ year, onOpen, onDismiss }: WrappedCardViewProps) => (
  <section
    aria-label={`${year} After Action Report`}
    className="w-full max-w-3xl mx-auto flex items-center gap-3 p-2 pr-3 bg-neutral-900 border border-neutral-700 rounded-lg shadow-md"
  >
    {/* The report's cover, in miniature. */}
    <svg viewBox="0 0 48 48" aria-hidden="true" className="shrink-0 w-12 h-12 rounded max-[359px]:hidden">
      <path d="M0 0H48V48H0Z" fill="#111111" />
      <path d="M0 0H48V10L0 22Z" fill="#7c3aed" />
      <path d="M0 22L48 10V21L0 33Z" fill="#22c55e" />
      <path d="M0 33L48 21V32L0 44Z" fill="#f59e0b" />
    </svg>
    <div className="flex-1 min-w-0">
      <h2 className="font-heading text-lg leading-5 text-white">Your {year} After Action Report</h2>
      <p className="hidden sm:block font-body text-sm text-neutral-300">Your year in battles and minis, ready to share.</p>
    </div>
    <Button size="sm" className="shrink-0" onClick={onOpen}>View report</Button>
    {onDismiss && (
      <button
        type="button" onClick={onDismiss} aria-label="Dismiss"
        className="shrink-0 -mr-1 w-9 h-9 flex items-center justify-center rounded text-neutral-400 hover:text-white cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
      >
        <CloseCircle className="w-5 h-5" />
      </button>
    )}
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
  return (battles.data?.length ?? 0) >= MIN.battles
    || (models.data ?? []).reduce((sum, m) => sum + (m.count as number), 0) >= MIN.painted;
}

const dismissedKey = (year: number) => `after-action-report-dismissed:${year}`;

export interface WrappedCardProps {
  userId: string | null;
  place: 'home' | 'stats';
}

const WrappedCard = ({ userId, place }: WrappedCardProps) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [today] = useState(() => new Date());
  const year = reportYear(today);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(dismissedKey(year)) !== null);
  const [ready, setReady] = useState(false);
  const wanted = place === 'stats' || (isReportSeason(today) && !dismissed);

  useEffect(() => {
    if (!userId || !wanted) return;
    let cancelled = false;
    hasReport(userId, year).then(yes => { if (!cancelled) setReady(yes); }, () => {});
    return () => { cancelled = true; };
  }, [userId, wanted, year]);

  if (!wanted || !ready) return null;
  return (
    <div className="shrink-0 px-3 md:px-9 pt-3 md:pt-6">
      <WrappedCardView
        year={year}
        onOpen={() => navigate(`${REPORT_PATH}/${year}`, { state: { from: pathname } })}
        onDismiss={place === 'home' ? () => { localStorage.setItem(dismissedKey(year), '1'); setDismissed(true); } : undefined}
      />
    </div>
  );
};

export default WrappedCard;
