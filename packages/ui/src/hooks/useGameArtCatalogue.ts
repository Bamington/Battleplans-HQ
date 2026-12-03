/**
 * useGameArtCatalogue — pull database-held game artwork into the art maps.
 *
 * Called once at each app's root. Every GAME_ICONS[slug] lookup in the tree
 * then finds a reviewed game's uploaded art exactly as it finds bundled art,
 * and no list or picker needs to know the difference.
 *
 * One fetch per page load, shared by every caller through a module promise,
 * and silent on failure: a signed-out shell, or a network blip, means a few
 * placeholders rather than an error anybody sees. Public pages do not use
 * this — they get the art of the one game they show from their own read.
 */

import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { registerGameArt } from '../lib/gameArt';

let pending: Promise<void> | null = null;

async function fetchAndRegister(): Promise<void> {
  try {
    const { data } = await supabase
      .from('game_catalogue')
      .select('slug, icon, image')
      .or('icon.not.is.null,image.not.is.null');
    registerGameArt(data ?? []);
  } catch {
    // Silent by design — see the header.
  }
}

export function loadGameArtCatalogue(): Promise<void> {
  pending ??= fetchAndRegister();
  return pending;
}

export function useGameArtCatalogue(): void {
  // The bump re-renders the caller — the app root — once the art has landed,
  // so anything already on screen picks it up rather than waiting for its
  // next render for some other reason.
  const [, bump] = useState(0);
  useEffect(() => {
    let live = true;
    void loadGameArtCatalogue().then(() => { if (live) bump(n => n + 1); });
    return () => { live = false; };
  }, []);
}
