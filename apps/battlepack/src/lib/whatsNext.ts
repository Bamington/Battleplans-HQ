/**
 * whatsNext.ts — which extras to suggest once an event could be published.
 *
 * Three at most, chosen by what the event is, and only ones it hasn't got.
 * Pure: the editor passes the keys it could still add.
 */

import type { Pack } from './packs';

const MAX_SUGGESTIONS = 3;

/** In the order they matter for that sort of event. */
const BY_STYLE: Record<string, string[]> = {
  competitive:       ['scoring', 'what-to-bring', 'prizes', 'resources'],
  casual:            ['what-to-bring', 'faq', 'prizes'],
  learn_to_play:     ['what-to-bring', 'faq', 'resources'],
  campaign:          ['resources', 'scoring', 'faq'],
  hobby:             ['what-to-bring', 'faq', 'resources'],
  hobby_competition: ['prizes', 'what-to-bring', 'resources'],
};
const LEAGUE  = ['scoring', 'resources', 'prizes'];
const DEFAULT = ['what-to-bring', 'prizes', 'scoring', 'faq'];

export function suggestedCategories(
  pack: Pick<Pack, 'event_style' | 'schedule_shape'>,
  addable: string[],
): string[] {
  const byStyle = (pack.event_style && BY_STYLE[pack.event_style])
    || (pack.schedule_shape === 'periods' ? LEAGUE : DEFAULT);
  // How people sign up comes before anything else an event might say.
  return ['registration', ...byStyle].filter(k => addable.includes(k)).slice(0, MAX_SUGGESTIONS);
}
