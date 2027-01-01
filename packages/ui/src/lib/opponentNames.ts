/**
 * opponentNames.ts — the wording and matching rules for people in your list.
 *
 * Pure, so it can be tested without a Supabase client (see
 * apps/battlepack/src/lib/opponentNames.test.ts).
 */

/** A whole @username as typed, or null while it couldn't be one yet. */
export function typedHandle(text: string): string | null {
  return text.trim().match(/^@([a-z0-9][a-z0-9_-]{2,23})$/i)?.[1] ?? null;
}

/** Two names the database would call the same person: case and outer spaces aside. */
export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** `_` and `%` are wildcards to ilike, and `_` is ordinary in a username. */
export const escapeLike = (text: string) => text.replace(/[\\%_]/g, c => `\\${c}`);

/**
 * What to call someone whose name is already taken in your list by a different
 * person: "Dave (@dave)".
 */
export const disambiguatedName = (name: string, handle: string) =>
  sameName(name, `@${handle}`) ? `${name.trim()} (2)` : `${name.trim()} (@${handle})`;

/**
 * How someone reads in the picker: "Nathan Haig (@natehaig)". Just the name
 * when there's no account, or when the name already says the username.
 */
export function personLabel({ name, handle }: { name: string; handle?: string | null }): string {
  const n = name.trim();
  return !handle || n.toLowerCase().includes(`@${handle.toLowerCase()}`) ? n : `${n} (@${handle})`;
}

export interface RecordCounts { won: number; lost: number; drew: number }

/** "You’re 3–2 against Dave, with 1 draw." — counting the game just logged. */
export function recordLine(name: string, { won, lost, drew }: RecordCounts): string {
  const played = won + lost + drew;
  if (played <= 1) return `That’s your first logged game against ${name}.`;
  const draws = drew === 0 ? '' : `, with ${drew} ${drew === 1 ? 'draw' : 'draws'}`;
  return `You’re ${won}–${lost} against ${name}${draws}.`;
}
