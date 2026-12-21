/**
 * backCrumb.ts — the way back from a public event page to where it was opened.
 *
 * EventPreviewModal's "Open in BattlePack" lands on /<slug>?from=…&back=…
 * (eventPageHref in @battleplans/ui). `from` is where the reader was: a path in
 * this app, or a whole address in another of ours. `back` is what that page is
 * called, when the page opening the event knew ("Mini Myths").
 *
 * Both arrive in the address, so both are distrusted:
 *   - the link is only ever this site, or the origin of an app the platform
 *     itself lists for this user (my_platform_apps). Anything else is dropped,
 *     except a profile (/@name), which every app serves, so it is kept here;
 *   - the label is only ever text, capped, and a profile matching the event's
 *     host is named from the event's own data instead.
 *
 * No `from`, no crumb: an event reached from a shared link or a search has
 * nowhere to go back to, and the page stays as it was.
 */

import type { AppEntry, Breadcrumb } from '@battleplans/ui';

const LABEL_MAX = 60;

/**
 * An address's origin with any leading "www." taken off. The app list names
 * https://battleplan.app, but the site answers on www.battleplan.app (as
 * BattleBench does on www.battlebench.app), so a page opened from there has
 * to count as the same app.
 */
function originOf(href: string): string | null {
  try {
    const u = new URL(href);
    return `${u.protocol}//${u.host.replace(/^www\./i, '')}`;
  } catch { return null; }
}

export function backCrumb(
  from: string | null,
  label: string | null,
  apps: AppEntry[],
  /** The event's host club, which the page already knows by slug. */
  host?: { name: string; slug?: string | null } | null,
): Breadcrumb | null {
  if (!from) return null;
  let url: URL;
  try { url = new URL(from, window.location.origin); } catch { return null; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;

  const here = window.location.origin;
  const sameOrigin = url.origin === here;
  const app = sameOrigin ? null : apps.find(a => a.href !== '#' && originOf(a.href) === originOf(url.href)) ?? null;
  const given = label?.trim().slice(0, LABEL_MAX) || null;

  const handle = url.pathname.match(/^\/@([^/]+)\/?$/)?.[1];
  if (handle) {
    const name = decodeURIComponent(handle);
    const known = host?.slug && host.slug.toLowerCase() === name.toLowerCase() ? host.name : null;
    return {
      label: known ?? given ?? `@${name}`,
      href: sameOrigin ? url.pathname + url.search : app ? url.href : `/@${name}`,
    };
  }

  const home = /^\/app\/?$/.test(url.pathname);
  if (sameOrigin) return { label: given ?? (home ? 'Home' : 'Back'), href: url.pathname + url.search };
  if (app) return { label: given ?? app.name, href: url.href };
  return null;
}
