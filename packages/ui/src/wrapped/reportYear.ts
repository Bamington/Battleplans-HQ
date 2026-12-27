/** reportYear.ts — which year's report to offer, and when to put it on the home screen. */

export const REPORT_PATH = '/app/after-action-report';

/** A year's report comes out the day after Christmas. Months count from 0. */
const isOut = (today: Date) => today.getMonth() === 11 && today.getDate() >= 26;

/** The latest report that is out: this year's from 26 December, otherwise last year's. */
export const reportYear = (today: Date) => today.getFullYear() - (isOut(today) ? 0 : 1);

/** Home screens carry it from 26 December to the end of February. */
export const isReportSeason = (today: Date) => isOut(today) || today.getMonth() <= 1;
