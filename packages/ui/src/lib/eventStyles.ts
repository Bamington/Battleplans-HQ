/**
 * eventStyles.ts — what kind of event a BattlePack is, for the reader.
 *
 * `battlepacks.event_style` answers "is this for me?": a tournament and a
 * learn-to-play day can share a game, a venue and a points limit and still be
 * for completely different people. It is deliberately NOT the schedule's shape
 * (one day / league / recurring) and NOT `format` (free text, "2000 Points,
 * Matched Play") — a league can be casual, and a one-day event can be a
 * painting competition.
 *
 * Optional everywhere: an organiser who doesn't say gets no tag.
 *
 * The values are checked by the database (battlepacks_event_style_known); add
 * one there before adding one here.
 */

export const EVENT_STYLES = [
  { value: 'competitive',       label: 'Competitive' },
  { value: 'casual',            label: 'Casual' },
  { value: 'learn_to_play',     label: 'Learn to Play' },
  { value: 'campaign',          label: 'Campaign / League' },
  { value: 'hobby',             label: 'Hobby / Painting' },
  { value: 'hobby_competition', label: 'Hobby Competition' },
] as const;

export type EventStyle = typeof EVENT_STYLES[number]['value'];

/** 'Learn to Play' for 'learn_to_play'; null for no type or one we don't know. */
export function eventStyleLabel(type: string | null | undefined): string | null {
  return EVENT_STYLES.find(t => t.value === type)?.label ?? null;
}
