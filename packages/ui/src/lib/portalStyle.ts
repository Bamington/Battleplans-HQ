/**
 * portalStyle.ts — style for content that is portalled out of the page.
 *
 * A <Modal> renders on <body>, outside whatever element styled the page it was
 * opened from — so CSS variables set there (BattlePack's event colour, a
 * `--color-primary-*` scale) never reach it, and a dialog on an orange event
 * would come up green. A page that restyles its area provides the same style
 * here, and every portalled component applies it to its own root: Modal,
 * Dropdown, MultiSelectDropdown and SearchSelect. A new portal should too.
 * (Select is a native <select>; its open list is drawn by the browser and
 * cannot be coloured.)
 *
 *   <PortalStyleContext.Provider value={themeVars}>…</PortalStyleContext.Provider>
 */

import { createContext } from 'react';
import type { CSSProperties } from 'react';

export const PortalStyleContext = createContext<CSSProperties | undefined>(undefined);
