import { describe, expect, it } from 'vitest';
import { BATTLEPACK_THEME, pickDefaultTheme, pickStartingTheme, setThemeCatalogue, textureLayerStyle, theme, themesFor, type Theme } from '../../../../packages/ui/src/lib/themes';

const base = { description: '', texture: 'x.jpg', scale: 1, rotation: 0 };
const T: Theme[] = [
  { ...base, key: 'future', name: 'Future', games: ['g40k', 'gkt'], defaultColor: 'yellow', status: 'public', sortOrder: 10 },
  { ...base, key: 'pitch', name: 'Pitch', games: ['gbb'], defaultColor: 'green', status: 'public', sortOrder: 20 },
  { ...base, key: 'wip', name: 'Work in progress', games: ['g40k'], defaultColor: 'pink', status: 'draft', sortOrder: 5 },
];

describe('pickDefaultTheme', () => {
  it('starts an event on the first Public theme for its game, in its colour', () => {
    expect(pickDefaultTheme(T, 'g40k')).toEqual({ theme: 'future', theme_color: 'yellow' });
  });
  it('never starts an event on a draft, even one sorted first', () => {
    expect(pickDefaultTheme(T, 'g40k').theme).toBe('future');
  });
  it('writes Battlepack Green as null, the column default', () => {
    expect(pickDefaultTheme(T, 'gbb')).toEqual({ theme: 'pitch', theme_color: null });
  });
  it('leaves a game with no theme, and no game, on Battlepack', () => {
    expect(pickDefaultTheme(T, 'other')).toEqual({ theme: null, theme_color: null });
    expect(pickDefaultTheme(T, null)).toEqual({ theme: null, theme_color: null });
  });
});

describe('themesFor', () => {
  it('lists Battlepack, then the game’s themes, then the rest — no drafts', () => {
    expect(themesFor('gbb', {}, T).map(t => t.key)).toEqual(['battlepack', 'pitch', 'future']);
  });
  it('offers drafts to admins', () => {
    expect(themesFor('g40k', { includeDrafts: true }, T).map(t => t.key)).toEqual(['battlepack', 'future', 'wip', 'pitch']);
  });
  it('always includes the pack’s own theme, even a draft', () => {
    expect(themesFor(null, { current: 'wip' }, T).map(t => t.key)).toContain('wip');
  });
});

describe('theme and textureLayerStyle', () => {
  it('falls back to Battlepack for a key with no theme', () => {
    setThemeCatalogue(T);
    expect(theme('gone')).toBe(BATTLEPACK_THEME);
    expect(theme('pitch').name).toBe('Pitch');
  });
  it('carries scale and rotation to the layer, and nothing for no texture', () => {
    const s = textureLayerStyle({ ...T[0], scale: 0.5, rotation: 45 }) as Record<string, unknown>;
    expect(s['--tex-size']).toBe('200px');
    expect(s['--tex-rot']).toBe('45deg');
    expect(textureLayerStyle(null)).toBeNull();
  });
});

describe('pickStartingTheme', () => {
  const list: Theme[] = [
    { ...BATTLEPACK_THEME, key: 'grim', name: 'Grim', games: ['g40k'], defaultColor: 'orange', status: 'public', sortOrder: 10 },
    { ...BATTLEPACK_THEME, key: 'capes', name: 'Capes', games: [], defaultColor: 'blue', status: 'public', sortOrder: 20 },
  ];
  it('takes the game’s theme over the host’s', () => {
    expect(pickStartingTheme(list, 'g40k', [{ theme: 'capes', theme_color: 'blue' }])).toEqual({ theme: 'grim', theme_color: 'orange' });
  });
  it('falls back to the first host with a look', () => {
    expect(pickStartingTheme(list, 'other', [null, { theme: 'capes', theme_color: 'violet' }])).toEqual({ theme: 'capes', theme_color: 'violet' });
  });
  it('writes a host’s green as null, and skips a deleted theme', () => {
    expect(pickStartingTheme(list, null, [{ theme: 'gone', theme_color: 'green' }])).toEqual({ theme: null, theme_color: null });
    expect(pickStartingTheme(list, null, [{ theme: 'gone', theme_color: 'pink' }])).toEqual({ theme: null, theme_color: 'pink' });
  });
  it('is Battlepack with no game theme and no hosts', () => {
    expect(pickStartingTheme(list, 'other')).toEqual({ theme: null, theme_color: null });
  });
});
