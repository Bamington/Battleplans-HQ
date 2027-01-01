/**
 * getStarted.ts — the Get Started checklist: what the steps are, which are
 * done, and where each one goes.
 *
 * Progress comes from get_started_progress() (20270102160000), which reads it
 * off what the store has actually done. It is the location's, not the
 * person's, so every admin sees the same list.
 */

import { supabase } from '@battleplans/ui';
import type { GuideKey } from './guides';
import type { PackSummary } from './packs';

export interface GetStartedProgress {
  page:      boolean;
  created:   boolean;
  published: boolean;
  shared:    boolean;
  signups:   boolean;
  ran:       boolean;
  /** An admin put the list away before finishing it. */
  hidden:    boolean;
}

/**
 * Where a step's button goes: the profile editor, the create flow, or an
 * event's editor open at one of its panels (`?open=`, see PackEditor).
 */
export type GetStartedTarget =
  | { kind: 'profile' }
  | { kind: 'create' }
  | { kind: 'event'; packId: string; open: 'publish' | 'registration' | 'scoring' };

export interface GetStartedStep {
  key: GuideKey;
  title: string;
  description: string;
  done: boolean;
  /** The button's label. */
  action: string;
  /** Null while an earlier step has to come first. */
  target: GetStartedTarget | null;
}

type StepPack = Pick<PackSummary, 'id' | 'status' | 'starts_on' | 'ends_on' | 'created_at'>;

/** The draft somebody is most likely part way through: the newest. */
function currentDraft(packs: StepPack[]): StepPack | null {
  return packs
    .filter(p => p.status !== 'published')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
}

/** The published event worth acting on: the next one, else the latest. */
function currentEvent(packs: StepPack[], today: string): StepPack | null {
  const live  = packs.filter(p => p.status === 'published');
  const start = (p: StepPack) => p.starts_on ?? '9999-12-31';
  const ahead = live
    .filter(p => (p.ends_on ?? p.starts_on ?? today) >= today)
    .sort((a, b) => start(a).localeCompare(start(b)));
  return ahead[0] ?? live.sort((a, b) => start(b).localeCompare(start(a)))[0] ?? null;
}

/** The checklist for one store or club. `packs` are that location's own. */
export function getStartedSteps(
  progress: GetStartedProgress,
  packs: StepPack[],
  kind: 'venue' | 'club',
  today: string,
): GetStartedStep[] {
  const noun  = kind === 'club' ? 'club' : 'store';
  const draft = currentDraft(packs);
  const event = currentEvent(packs, today);
  const at = (p: StepPack | null, open: 'publish' | 'registration' | 'scoring'): GetStartedTarget | null =>
    p ? { kind: 'event', packId: p.id, open } : null;

  return [
    {
      key: 'page', done: progress.page,
      title: `Set up your ${noun} page`,
      description: kind === 'club'
        ? 'Add a logo and a few lines about you, and make the page public.'
        : 'Add a logo and a few lines about you. Your events are listed there too.',
      action: 'Edit page', target: { kind: 'profile' },
    },
    {
      key: 'create', done: progress.created,
      title: 'Create your first event',
      description: 'Three short steps. It stays private until you publish it.',
      action: 'Create event', target: { kind: 'create' },
    },
    {
      key: 'publish', done: progress.published,
      title: 'Publish it',
      description: 'Give the event its own address that anyone can open.',
      action: 'Go to Publish', target: at(draft, 'publish'),
    },
    {
      key: 'share', done: progress.shared,
      title: 'Share the link',
      description: 'Copy the address and post it where your players are.',
      action: 'Get the link', target: at(event, 'publish'),
    },
    {
      key: 'signups', done: progress.signups,
      title: 'Get your first sign-up',
      description: 'People say they’re going on the event’s page, or you add them.',
      action: 'See sign-ups', target: at(event, 'registration'),
    },
    {
      key: 'run', done: progress.ran,
      title: 'Run the day',
      description: 'Walk-ins, pairings, scores and the big screen. Ticks itself off the day after your event starts.',
      action: 'Set up scoring', target: at(event, 'scoring'),
    },
  ];
}

/** Whether the column belongs on the page at all. */
export const showGetStarted = (progress: GetStartedProgress | null, steps: GetStartedStep[]): boolean =>
  !!progress && !progress.hidden && steps.some(s => !s.done);

/**
 * Null means no checklist: not an admin here, BattlePack is off for the
 * location, or the question could not be answered. It is a helping hand, so a
 * failure hides it rather than putting an error on the home page.
 */
export async function getStartedProgress(locationId: string): Promise<GetStartedProgress | null> {
  const { data, error } = await supabase.rpc('get_started_progress', { p_location: locationId });
  if (error) {
    console.warn('get_started_progress', error);
    return null;
  }
  return (data as GetStartedProgress | null) ?? null;
}

/** Put the checklist away for everyone at the location. */
export async function hideGetStarted(locationId: string): Promise<void> {
  const { error } = await supabase.rpc('mark_get_started', { p_location: locationId, p_mark: 'hidden' });
  if (error) throw error;
}

/**
 * An event's link was copied. Marks its venue and its host club; whichever the
 * caller does not administer is skipped by the database. Never throws: the
 * link was copied whether or not this was written down.
 */
export function markShared(pack: { location_id: string | null; host_location_id: string | null }): void {
  for (const id of new Set([pack.location_id, pack.host_location_id])) {
    if (!id) continue;
    void supabase.rpc('mark_get_started', { p_location: id, p_mark: 'shared' })
      .then(({ error }) => { if (error) console.warn('mark_get_started', error); });
  }
}
