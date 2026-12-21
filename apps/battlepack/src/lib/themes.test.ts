import { describe, expect, it } from 'vitest';
import { defaultThemeFor, theme } from './themes';

describe('defaultThemeFor', () => {
  it('starts a 40k event on Grimdark Future in Gold', () => {
    expect(defaultThemeFor('warhammer-40-000')).toEqual({ theme: 'grimdark-future', theme_color: 'yellow' });
  });

  it('writes Battlepack Green as null, the column default', () => {
    expect(defaultThemeFor('blood-bowl')).toEqual({ theme: 'sportsball', theme_color: null });
  });

  it('starts a Battletech event on Steel Giants in Ember', () => {
    expect(defaultThemeFor('battletech')).toEqual({ theme: 'steel-giants', theme_color: 'orange' });
  });

  it('leaves a game with no theme, and no game, on Battlepack', () => {
    expect(defaultThemeFor('infinity')).toEqual({ theme: null, theme_color: null });
    expect(defaultThemeFor(null)).toEqual({ theme: null, theme_color: null });
  });
});

describe('theme', () => {
  it('falls back to Battlepack for a key that no longer exists', () => {
    expect(theme('placeholder').key).toBe('battlepack');
  });
});
