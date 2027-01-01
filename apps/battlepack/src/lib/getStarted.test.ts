import { describe, expect, it, vi } from 'vitest';

// The steps are pure; the module also holds the two calls, which need no client here.
vi.mock('@battleplans/ui', () => ({ supabase: {} }));

import { getStartedSteps, showGetStarted, type GetStartedProgress } from './getStarted';
import { suggestedCategories } from './whatsNext';
import { GUIDES } from './guides';

const TODAY = '2027-01-02';
const none: GetStartedProgress = {
  page: false, created: false, published: false, shared: false, signups: false, ran: false, hidden: false,
};
const all: GetStartedProgress = { ...none, page: true, created: true, published: true, shared: true, signups: true, ran: true };
const pack = (id: string, status: 'draft' | 'published' | 'unpublished', starts_on: string | null, created_at = '2027-01-01') =>
  ({ id, status, starts_on, ends_on: starts_on, created_at });
const target = (steps: ReturnType<typeof getStartedSteps>, key: string) => steps.find(s => s.key === key)!.target;

describe('getStartedSteps', () => {
  it('offers only the page and the first event to a store with nothing', () => {
    const steps = getStartedSteps(none, [], 'venue', TODAY);
    expect(steps.filter(s => s.target).map(s => s.key)).toEqual(['page', 'create']);
  });

  it('sends Publish to the newest draft', () => {
    const steps = getStartedSteps(none, [pack('old', 'draft', null, '2026-12-01'), pack('new', 'draft', null)], 'venue', TODAY);
    expect(target(steps, 'publish')).toEqual({ kind: 'event', packId: 'new', open: 'publish' });
    expect(target(steps, 'share')).toBeNull();
  });

  it('sends the later steps to the next event, not a past or a later one', () => {
    const steps = getStartedSteps(none, [
      pack('past', 'published', '2026-12-01'), pack('later', 'published', '2027-03-01'), pack('next', 'published', '2027-01-09'),
    ], 'venue', TODAY);
    expect(target(steps, 'signups')).toEqual({ kind: 'event', packId: 'next', open: 'registration' });
  });

  it('falls back to the latest event when nothing is coming up', () => {
    const steps = getStartedSteps(none, [pack('a', 'published', '2026-11-01'), pack('b', 'published', '2026-12-01')], 'venue', TODAY);
    expect(target(steps, 'share')).toMatchObject({ packId: 'b' });
  });

  it('has a guide for every step', () => {
    for (const s of getStartedSteps(none, [], 'club', TODAY)) expect(GUIDES[s.key].body.trim()).not.toBe('');
  });
});

describe('showGetStarted', () => {
  const shown = (p: GetStartedProgress | null) => showGetStarted(p, p ? getStartedSteps(p, [], 'venue', TODAY) : []);
  it('shows while anything is left, and goes when it is finished, hidden or unknown', () => {
    expect(shown({ ...all, ran: false })).toBe(true);
    expect(shown(all)).toBe(false);
    expect(shown({ ...none, hidden: true })).toBe(false);
    expect(shown(null)).toBe(false);
  });
});

describe('suggestedCategories', () => {
  const every = ['registration', 'what-to-bring', 'teams', 'prizes', 'resources', 'faq', 'scoring'];
  it('puts sign-ups first and stops at three', () => {
    expect(suggestedCategories({ event_style: 'competitive', schedule_shape: 'days' }, every))
      .toEqual(['registration', 'scoring', 'what-to-bring']);
  });
  it('never suggests what the event already has', () => {
    expect(suggestedCategories({ event_style: null, schedule_shape: 'periods' }, ['prizes'])).toEqual(['prizes']);
    expect(suggestedCategories({ event_style: 'casual', schedule_shape: 'days' }, [])).toEqual([]);
  });
});
