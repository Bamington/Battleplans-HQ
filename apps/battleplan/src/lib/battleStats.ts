// Moved to @battleplans/ui (battles/battleStats) so Wrapped in any app uses the
// same maths as the stats page.
export {
  MIN_RANKED_BATTLES, toRecord, groupStats, battleGameGroups as gameGroups, locationGroups, opponentGroups,
  rankBest, rankWorst, rankMostPlayed, bestOf, worstOf, gamesByPlayed, winStreak, filterByRange, battleYears,
} from '@battleplans/ui';
export type { BattleResult, StatBattle, WinRecord, GroupStat, TimeRange } from '@battleplans/ui';
