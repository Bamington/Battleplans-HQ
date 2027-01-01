/**
 * logBattle.ts — save a battle and say where it leaves you.
 *
 * One way in for both the New Battle form and the one-tap Suggested Battles,
 * so a battle logged from a card is the same record as one typed in.
 */

import { supabase, friendlyError, recordLine } from '@battleplans/ui';
import { resolveOpponentIds, setBattleOpponents, type SelectedOpponent } from '../hooks/useOpponents';
import type { BattleResult } from '../hooks/useBattles';

export interface NewBattle {
  gameId:       string;
  opponents:    SelectedOpponent[];
  date:         string;
  result:       BattleResult;
  locationId:   string | null;
  locationName: string | null;
  notes:        string | null;
}

/** A battle that was just saved, for the "Battle logged" confirmation. */
export interface LoggedBattle {
  id:     number;
  /** "You’re 3–2 against Dave." Null with several opponents, or if it couldn't be read. */
  record: string | null;
}

/** The names on a battle, as `battles.opp_name` caches them. */
export const opponentNames = (opponents: SelectedOpponent[]) =>
  opponents.map(o => o.name.trim()).filter(Boolean).join(', ');

async function recordAgainst(opponentId: string, name: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('battles')
    .select('result, battle_opponents!inner(opponent_id)')
    .eq('battle_opponents.opponent_id', opponentId);
  if (error || !data) return null;
  const count = (r: BattleResult) => data.filter(b => b.result === r).length;
  return recordLine(name, { won: count('won'), lost: count('lost'), drew: count('drew') });
}

/** Throws with a message safe to show when the battle itself can't be saved. */
export async function logBattle(userId: string, battle: NewBattle): Promise<LoggedBattle> {
  const names = opponentNames(battle.opponents);
  const { data, error } = await supabase.from('battles').insert({
    user_id:       userId,
    game_id:       battle.gameId,
    date_played:   battle.date,
    opp_name:      names,             // denormalised cache of the opponent names
    result:        battle.result,
    // The CHECK constraint allows a winner only on a loss; the opponents are
    // the winners in that case.
    winner:        battle.result === 'lost' ? names : null,
    location_name: battle.locationName,
    location_id:   battle.locationId,
    battle_notes:  battle.notes,
  }).select('id').single();
  if (error || !data) throw new Error(friendlyError(error, 'Couldn’t save the battle.'));

  // Create/link the opponent objects. A failure here shouldn't lose the battle:
  // the opp_name cache still holds the names.
  let record: string | null = null;
  try {
    const ids = await resolveOpponentIds(userId, battle.opponents);
    await setBattleOpponents(data.id, ids);
    if (battle.opponents.length === 1 && ids.length === 1) record = await recordAgainst(ids[0], battle.opponents[0].name);
  } catch { /* see above */ }

  return { id: data.id as number, record };
}
