/**
 * opponentNames lives in packages/ui, which has no test runner of its own —
 * this app does, so its tests live here (as errors.test.ts does).
 */
import { describe, expect, it } from 'vitest';
import { disambiguatedName, escapeLike, personLabel, recordLine, sameName, typedHandle } from '../../../../packages/ui/src/lib/opponentNames';

describe('typedHandle', () => {
  it('reads a whole @username', () => {
    expect(typedHandle(' @Dave_01 ')).toBe('Dave_01');
  });
  it('ignores plain names and half-typed usernames', () => {
    for (const t of ['Dave', '@', '@da', '@dave smith', 'dave@home.com', '@_dave']) expect(typedHandle(t)).toBeNull();
  });
});

describe('matching', () => {
  it('ignores case and outer spaces', () => {
    expect(sameName(' Dave', 'dave ')).toBe(true);
    expect(sameName('Dave', 'Dav')).toBe(false);
  });
  it('escapes ilike wildcards', () => {
    expect(escapeLike('a_b%c\\d')).toBe('a\\_b\\%c\\\\d');
  });
});

describe('disambiguatedName', () => {
  it('adds the username', () => expect(disambiguatedName('Dave', 'dave')).toBe('Dave (@dave)'));
  it('never returns the taken name', () => expect(disambiguatedName('@dave', 'dave')).not.toBe('@dave'));
});

describe('personLabel', () => {
  it('adds the username to a name', () => {
    expect(personLabel({ name: 'Nathan Haig', handle: 'natehaig' })).toBe('Nathan Haig (@natehaig)');
  });
  it('never says it twice', () => {
    expect(personLabel({ name: '@natehaig', handle: 'natehaig' })).toBe('@natehaig');
    expect(personLabel({ name: 'Dave (@dave)', handle: 'dave' })).toBe('Dave (@dave)');
  });
  it('leaves a plain name alone', () => expect(personLabel({ name: 'Sam', handle: null })).toBe('Sam'));
});

describe('recordLine', () => {
  it('greets a first game', () => {
    expect(recordLine('Dave', { won: 0, lost: 1, drew: 0 })).toBe('That’s your first logged game against Dave.');
  });
  it('gives wins then losses', () => {
    expect(recordLine('Dave', { won: 3, lost: 2, drew: 0 })).toBe('You’re 3–2 against Dave.');
  });
  it('mentions draws only when there are some', () => {
    expect(recordLine('Dave', { won: 1, lost: 0, drew: 1 })).toBe('You’re 1–0 against Dave, with 1 draw.');
    expect(recordLine('Dave', { won: 0, lost: 0, drew: 2 })).toBe('You’re 0–0 against Dave, with 2 draws.');
  });
});
