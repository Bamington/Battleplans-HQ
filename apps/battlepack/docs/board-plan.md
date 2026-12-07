# The board — plan before execution

Status: **built 2026-12-06 (BattlePack 0.37.0).** Written the same day, after
player drop-out (0.36.0) and before seat swaps. Chris’s brief: *"plan the
projector/board view next."*

## 1. What it is

A page for the TV or projector in the room: **which table everyone is on this
round, and where everyone stands.** Big type, dark, no chrome, no scrolling,
refreshes itself. The organiser opens it on the venue laptop once and does
not touch it again; players look up from their phones and find their table.

It is NOT another editor and NOT a second public page. It draws what the
public read already serves, in a shape a room can read from six metres.

## 2. Address and access

- **`battlepack.app/<slug>/board`.** Routed in `App.tsx` as a `BoardRoute`
  declared BEFORE `/:slug/:page`, branching like `SlugRoute`: a slug starting
  `@` still goes to `LocationNewsPage` as a club page called "board", anything
  else is the pack board. No `vercel.json` change: two segments already fall
  to `index.html`, and a board has no business with a link preview.
- **Public, no sign-in**, read through `battlepack_by_slug` — the same door
  the event page uses, so it shows exactly what readers may see. That means
  the board follows **"Show pairings and standings on the event page"**
  (`scores_public`). Off, the board says the organiser has not published the
  standings, the same sentence the event page uses. No new switch: a board on
  a wall is the most public thing an event does, and if the organiser is happy
  to project it they are happy for the page to show it.
- **Where the organiser finds it:** under that switch in Scoring, a line with
  the address and an Open link (`ExternalLink`, as PublishPanel does for the
  public URL), shown once the pack is published and the switch is on.

## 3. What is on it

Pages the board cycles through, each filling the screen:

| Page | When | Shows |
|---|---|---|
| **Pairings** | the pack scores matches and a round has matches | "Round 3 · Pairings" (with the knockout stage where there is one), then one line per match in table order, byes last: **Table · @a vs @b**. A confirmed match shows both outcomes and, when recorded, the game points, dimmed; a pending one shows nothing. |
| **Standings** | any confirmed score | Rank, player, record (matches mode), total, and the scheme's first tiebreaker. Dropped players as the event page shows them (greyed, last, or omitted when `dropped_public` is off). |
| **Team standings** | teams exist and `teams_public` | Team, total, in order. |

**Which round is live.** The latest round with any match on the board. Pair
Round 4 and the board moves to it on its next refresh; until then it shows
Round 3's results. `?round=4` pins a round, for the organiser who wants the
previous round's results up while the next is being paired.

**When more rows than fit.** A page splits into screens of N rows (N from
the viewport height: roughly 12 on 1080p at the sizes below), shown in
turn. Nothing scrolls, nothing shrinks below readable.

**Cycle.** 15 seconds a screen, Pairings → Standings → Teams → Pairings.
A thin progress bar at the bottom says when it will turn. One page only
(a one-round club night with nothing confirmed yet) does not cycle.
`?view=pairings` or `?view=standings` pins a page.

**Keyboard,** for the laptop it runs on: `←` `→` step screens, `Space`
pauses the cycle, `F` toggles fullscreen (`requestFullscreen`). The cursor
hides after three seconds still. Nothing is clickable; there is nothing to
click.

**Refresh.** `getPublicPack(slug)` every 20 seconds — one RPC, the same read
the page makes once; sixty readers polling is still nothing. A failed poll
keeps the last good data and shows a small "Updated 14:02" that stops
advancing, so a dead Wi-Fi is visible without a modal in the room's face.
No realtime: the matches table is not in a publication and anon has no
read policy on it; polling is correct here and needs no migration.

**Type and layout.** `bg-gray-950`, full-bleed, `font-heading` for the event
name and team names, `font-body tabular-nums` for the lists. The row type is
a 27th of the screen’s height or a 34th of its width, whichever is less —
40px on 1080p, 28px on 1024×768, the same share of the picture — and a
screen holds as many rows of it as fit (five to twelve; ten on 1080p). A page
splits into equal screens (twelve rows is six and six, not nine and three),
and a short screen spreads a little and sits centred rather than leaving
blank slots. One column. Confirmed results in `primary-400` beside the
handle, pending plain. Player names as `@handle`, as everywhere public
(see §6 and §7). A QR code for the event page in the bottom corner, dark
modules on a white tile (every phone reads that; some refuse the inverse).

## 4. Code

- **New page, one app:** `apps/battlepack/src/pages/PackBoard.tsx`. A page,
  not a component — like `PublicPack`, it is a route; no new shared UI. It
  composes existing helpers: `getPublicPack`, `scoringRounds`,
  `bracketStage` / `bracketLabel`, `byTable`, `standings`,
  `schemeTiebreakers`, `teamStandings`, `outcomeLabel`, `isFull` is not
  needed. The small pieces it draws (a match line, a standings line, the
  progress bar) are local functions in the file, as packBody's are.
- **`App.tsx`:** `BoardRoute` and the `/:slug/board` route, with the comment
  block above `/:slug` extended: `board` is now reserved under every pack
  slug, which is why it branches on `@`.
- **`ScoringForm.tsx`:** the address line under the switch. Needs the
  `SITE` constant PublishPanel has; lift it to `lib/packs.ts` (or
  `lib/site.ts`) rather than copy it.
- **`packs.ts`:** `SITE`, `publicUrl` and `boardUrl` lifted out of
  PublishPanel; otherwise nothing new — `PublicPack` already carries
  `pack`, `segments`, `schedule`, `matches`, `scores`, `teams`, `dropped`.
- **`qrcode`** (with `@types/qrcode`): the one dependency, for the QR code.
- **Gallery:** a "Board" section is optional — pages are not in it today
  (PublicPack is not). If we want one, it is the board's screen functions
  rendered at a fixed 16:9 box with the Pairings demo's data. Decide when
  building; lean no.
- **No migration.** The first BattlePack feature since 0.22.0 without one.

## 5. Order of work

All done 2026-12-06; the gallery section was not added (see §4).

1. `PackBoard.tsx` reading `?view` / `?round`, polling, the three pages and
   screen splitting, against the Burrow AoS weekender (Day 2 R1 paired and
   pending: a live Pairings page) and the finished MCP event (Standings).
2. `BoardRoute` and the route; check `/@burrow-games/board` still reaches
   the club's page machinery.
3. Keyboard, fullscreen, idle cursor, progress bar.
4. Scoring form's address line; `SITE` lifted.
5. Browser pass at 1920×1080 and at a 4:3 projector size (1024×768);
   dark only (it is a projector).
6. `CLAUDE.md` bullet under the public page; this document's status;
   BattlePack 0.37.0; ask about an update note.

## 6. Decisions taken here

| Question | Answer | Why |
|---|---|---|
| Separate switch or `scores_public`? | `scores_public`. | The board is the public standings on a wall; one switch, one meaning. |
| Which round? | Latest with matches, pinnable with `?round=`. | Pairing a round is the signal the room is moving; the organiser can hold the previous one up when they want to. |
| Realtime or polling? | Poll every 20 s. | One public RPC; no publication, policy or migration; correct enough for a round that lasts two hours. |
| Scroll or page? | Page. | Projected text that moves cannot be read; a screen that turns can. |
| Names? | `@handle`. | What every public surface shows; the public read carries nothing else. |
| New shared component? | No. | A page with local pieces, like PublicPack and packBody. |

## 7. Answered by Chris, 2026-12-06

1. **Handles on the wall.** Chris: BattlePlan has a handle (`@bamington`)
   and a real name (Chris Harrison); standings and pairings show the handle.
   The real name stays private, as every sign-up form promises. No migration.
2. **Cycle** of 15 s is fine; Standings leads when the live round is fully
   confirmed. Built that way: `buildBoard` moves Pairings to the end when
   every live match is confirmed.
3. **QR code**: yes. In the corner of every screen, pointing at the event
   page.

## 8. Not in scope

Organiser controls on the board itself (pin from the editor rather than the
URL). A per-table "report your result" kiosk. Multi-event boards for a venue.
Anything that writes.
