/**
 * shell.ts — read the app's own index.html from inside a link-preview function.
 *
 * Every link-preview function (BattlePack's og, BattleBox's share-og, every
 * app's profile-og) fetches the built index.html from its own deployment,
 * injects tags and returns it.
 *
 * ON A PREVIEW DEPLOY THAT FETCH IS STOPPED AT THE DOOR. Previews sit behind
 * Vercel's login, and a server-side fetch carries no login, so it was
 * redirected to vercel.com/login — and the function served Vercel's login page
 * as the app. That is what an event opened in a frame showed on a preview: a
 * blank page with a "Skip to content" link (2026-12-21).
 *
 * So the viewer's own cookies go with it: whoever reaches this function on a
 * preview has already got past Vercel's login (it stops anyone else before the
 * function runs), and their `_vercel_jwt` cookie lets the fetch through too.
 * Production has no such door; there the cookie changes nothing.
 */

/** The page as the build wrote it, fetched as the person who asked for it. */
export async function fetchShell(req: Request, origin: string): Promise<string> {
  const cookie = req.headers.get('cookie');
  const res = await fetch(`${origin}/index.html`, cookie ? { headers: { cookie } } : undefined);
  return res.text();
}
