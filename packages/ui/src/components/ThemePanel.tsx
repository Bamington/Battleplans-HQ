/**
 * ThemePanel.tsx — pick a theme and a colour: BattlePack's builder (for an
 * event) and the profile editor's Theme tab (for a club or store page).
 *
 * A row in the editor's left list like Event Admins and Publish, not a
 * category: it has no section in the document, it styles the whole of it.
 *
 * LIVE. Every press calls `onChange` straight away and the editor writes it
 * optimistically (savePackFields), so the builder — this panel included —
 * takes the colour and the texture the moment they are picked. There is no
 * Save and nothing to confirm: nothing here reaches anybody but the page.
 *
 * Themes are listed by themesFor(): Battlepack first, then the ones made for
 * this pack's game, then the rest. See lib/themes.ts for what each choice is.
 */

import PanelSection from './PanelSection';
import PickerTile from './PickerTile';
import SwatchPicker from './SwatchPicker';
import { useIsAdmin } from '../hooks/useIsAdmin';
import {
  THEME_COLORS, DEFAULT_THEME_COLOR, DEFAULT_THEME_KEY, TEXTURE_CLASS, theme, themeColor, themesFor, textureLayerStyle,
} from '../lib/themes';
import type { ThemeColorKey } from '../lib/themes';
import { useThemeCatalogue } from '../lib/themeCatalogue';

export interface ThemePanelProps {
  /** `battlepacks.theme_color`; null is Battlepack Green. */
  color: string | null | undefined;
  /** `battlepacks.theme`; null is the plain Battlepack theme. */
  themeKey: string | null | undefined;
  /** The pack's game, so its own themes come first. Null for none. */
  /** The pack's game, by id: its themes are listed first. */
  gameId?: string | null;
  /** Called on every pick. The default is written as null. */
  onChange: (patch: { theme_color?: ThemeColorKey | null; theme?: string | null }) => void;
  /** What is being themed, for the colour's label and help. Default 'event'. */
  subject?: 'event' | 'page';
}

const SWATCHES = THEME_COLORS.map(c => ({ key: c.key, name: c.name, color: c.scale[5] }));

const ThemePanel = ({ color, themeKey, gameId, onChange, subject = 'event' }: ThemePanelProps) => {
  useThemeCatalogue();
  // Drafts are offered to platform admins only, to try on a test event.
  const { isAdmin } = useIsAdmin();
  const chosenTheme = theme(themeKey).key;
  const chosenColor = themeColor(color).key;

  return (
    <div className="flex flex-col gap-6">
      <PanelSection title="Theme">
        <div role="radiogroup" aria-label="Theme" className="flex flex-col gap-1.5">
          {themesFor(gameId, { includeDrafts: isAdmin, current: themeKey }).map(t => {
            const texture = textureLayerStyle(t.key);
            return (
              <PickerTile
                key={t.key}
                align="start"
                title={t.name}
                description={t.status === 'draft' ? (t.description ? `Draft — ${t.description}` : 'Draft') : t.description}
                selected={t.key === chosenTheme}
                /* A theme with a default colour brings it along, in the same
                   write, so the page changes in one step; the swatches below
                   can change it straight back. */
                onSelect={() => onChange({
                  theme: t.key === DEFAULT_THEME_KEY ? null : t.key,
                  ...(t.defaultColor
                    ? { theme_color: t.defaultColor === DEFAULT_THEME_COLOR.key ? null : t.defaultColor }
                    : {}),
                })}
                /* The texture as it will look: the same layer, at the same
                   opacity, over the page's own dark background. */
                preview={
                  <span className="relative block w-12 h-12 rounded overflow-hidden bg-gray-950 border border-gray-700">
                    {texture && <span className={`${TEXTURE_CLASS} absolute inset-0`} style={texture} />}
                    <span className="absolute left-1.5 bottom-1.5 w-3 h-3 rounded-full bg-primary-500" />
                  </span>
                }
              />
            );
          })}
        </div>
      </PanelSection>

      <PanelSection title="Colour">
        <SwatchPicker
          label={subject === 'page' ? 'Page colour' : 'Event colour'}
          hideLabel
          options={SWATCHES}
          value={chosenColor}
          onChange={key => onChange({ theme_color: key === DEFAULT_THEME_COLOR.key ? null : key as ThemeColorKey })}
        />
        <p className="font-body text-xs text-gray-500">
          Buttons, tabs, links and highlights on your {subject === 'page' ? 'page' : 'event'} take this colour.
        </p>
      </PanelSection>
    </div>
  );
};

export default ThemePanel;
