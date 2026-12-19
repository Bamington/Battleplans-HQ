/**
 * openInApp — move the user to another Battleplans app.
 *
 * On the web the apps are separate origins, so this is a real navigation and
 * the session has to travel with it. Natively they're all the same binary
 * inside BattlePlan HQ — switching origin there would walk the user out of the
 * app and into a browser, which is exactly what HQ exists to stop. So native
 * swaps the mounted app instead and the session simply stays put.
 */

import { Capacitor } from '@capacitor/core';
import { appendSessionToUrl } from './supabase';
import { setCurrentApp, type AppSlug } from './currentApp';

export async function openInApp(
  app: { slug?: string; href: string },
  navigate: (path: string) => void,
  /** A screen in that app. Omit for wherever its own address leads. */
  path?: string,
): Promise<void> {
  if (Capacitor.isNativePlatform() && app.slug) {
    setCurrentApp(app.slug as AppSlug);
    navigate(path ?? '/app');
    return;
  }
  window.location.href = await appendSessionToUrl(path ? new URL(path, app.href).href : app.href);
}
