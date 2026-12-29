# Battleplan After Action Report ("Wrapped" in the code): build plan

Status: **phases 1 to 3 shipped 2026-12-27 and phase 4 on 2026-12-28; the store
report (phase 5) built on branch `wrapped-stores`. The export is not yet
confirmed on a phone.** Written 2026-12-26, updated 2026-12-29. Open it at
`/app/after-action-report/2026`, or with sample years at `/gallery/wrapped`.
Design: https://claude.ai/artifact/BQFzTpfMUMVpzrhasTMQr7

## 1. What it is

A swipeable, shareable summary of one person's year across BattlePlan,
BattlePack and BattleBench. On screen each slide fits the device, always a
portrait between 9:20 and 2:3; the shared image is always 1080 × 1920. It is private: only you can open yours, and what leaves the
app is an image you chose to share.

## 2. What the real data says

Read-only counts from production, 2026-12-26:

| | 2026 |
|---|---|
| People with a battle or a painted mini | 9 (only **1** has both) |
| People with 5+ battles / 5+ painted minis | 3 / 4 |
| Battles, and how many name a location | 121, 72 |
| Battles with a photo | 39 |
| Painted models with a photo | 66 of 68 |
| Painted models with a start date | **5** of 68 |
| Painted models with paints listed | **8** of 68 |
| People who can compare with 2025 (battles / painting) | 2 / 2 |
| Opponents linked to an account | 9 of 93 |
| Painted minis with no painted date, any year | 115 |

What follows from that:

- **Nearly everyone sees ONE chapter.** A single-chapter story has to feel
  finished, so its summary card and type are designed first, not as a fallback.
- **"Longest on the desk" and "Paint of the year" would almost never show.**
  They wait for a later year.
- **Finished-mini photos are the strongest asset** and lead the painting chapter.
- **Most opponents show initials, not a photo.** The rival slide must look right
  that way.
- **The home ground slide says "of the 72 battles with a location"**, never
  "of your 121". Undated minis are left out of the totals, with a prompt on the
  opening screen to add dates.

## 3. Slides

Each slide declares the data it needs and is dropped without it. Thresholds are
starting points, kept in one file.

| Slide | Shows when |
|---|---|
| Cover | always |
| **BattlePlan chapter** | 3+ battles |
| Battles by month | with the chapter |
| Most played games | 2+ games |
| Home ground | 3+ battles at one location |
| Biggest rival | 3+ battles against one person |
| Win record and streak | with the chapter |
| Battle photos | 3+ photos |
| Compared with previous years | battles in an earlier year |
| **BattlePack chapter** | 1+ published event that has started; 2+ when it is the only chapter |
| Events entered | entered one |
| Best finish | 4+ players, over, results public, no knockout |
| Events you ran | organised one (seats when anyone signed up, otherwise a calendar) |
| Posters | 3+ banners from events you ran |
| **BattleBench chapter** | 3+ minis painted |
| Minis by month | with the chapter |
| Minis by game | 2+ games |
| Finished miniatures | 2+ photos (grid adapts from 2 to 6) |
| First and last painted | finished on two or more different days |
| Pile of Opportunity | bought and painted something |
| Bought by game | bought minis for two games |
| Compared with previous years | painted minis in an earlier year |
| Your type, Summary card | always |

Nobody with too little data sees the entry point at all.

**Colour rules (Chris):** wins are green and losses are red, always. Everything
else is the app's own colour. A down year is NOT a loss and is never red.

## 4. How it is built

**One shared feature in `packages/ui/src/wrapped/`**, mounted by each app at
`/app/wrapped/:year`, so HQ gets it through each app's `appRoutes()`.

- `buildWrapped.ts`: pure function, rows in, list of slides out. No React, no
  Supabase, same split as `battleStats.ts`. Tested in
  `apps/battlepack/src/lib/wrapped.test.ts`, the one app with a test runner.
- `useWrapped.ts`: loads the rows. BattlePlan and BattleBench data is the
  user's own and already readable under RLS: **no migration for either.**
- `slides/`: one component per slide. Sized in slide units and laid out in
  a column so it flexes with the device; the rules are in `WrappedSlide.tsx`.
- `WrappedPlayer.tsx`: progress, chapters, tap, swipe, arrow keys, share.

Decisions:

- **Computed live, never stored.** Someone who adds a missing game sees it
  straight away. Nothing to migrate or invalidate.
- **`battleStats.ts` moves to `packages/ui`**, as `collectionStats.ts` already
  did, so the stats page and Wrapped cannot disagree.
- **Painting counts what YOU painted.** `painted_by_me = false` is excluded;
  minis painted for a friend are included. The Pile of Opportunity counts only your
  own minis. The stats page differs on both, so the slide says "you painted".
- **Colours are fixed per chapter**, not `primary-*`: BattleBench's slides must
  be amber inside BattlePlan.

**New UI components (needs Chris's OK under CLAUDE.md):** `WrappedPlayer`, a
`WrappedSlide` frame and the slides themselves, all added to the gallery.
Reused: `Sheet` (share menu), `Button`, `Checkbox`, `Avatar`, `GAME_ICONS`.

## 5. Sharing

The browser turns the slide into a PNG and hands it to the phone's share menu;
on a computer it downloads. **No public page or link in this version**, which
avoids new tables, link previews and other people's names on a public URL.

- New dependency: `modern-screenshot` 4.7.0 (MIT), loaded only when someone
  exports. It redraws for Safari's late image decoding, and takes our own photo
  loader. `exportSlide.ts` adds a check that every photo was really drawn.
- **Making the image and sharing it are two taps.** iPhones refuse the share
  menu if it opens too long after a tap.
- **No `<h2>` or `<p>` in a slide.** The first phone test lost their "no
  margin" in the export and the text overlapped. Slides use `div`s.
- Our image storage allows cross-site reads (checked), so photos can be drawn
  into the PNG. A photo that fails to load is replaced, never left blank.
- **"Hide other people's names" is on by default.** It also hides their photo.
- The Android app needs `@capacitor/share` and `@capacitor/filesystem`, which
  means a new build. Until then it shows the story without the share button.

## 6. Phases

Each phase can ship by itself.

1. **Prove the export.** One photo slide, exported at 1080 × 1920 on iPhone
   Safari, Android Chrome and desktop, with the right font and images. This is
   the only real technical risk, so it goes first. If the browser can't do it
   reliably, we render on the server instead and re-plan sharing.
   **Done in desktop Chrome** (2026-12-27): right size, fonts and photos, about a
   second with six 12-megapixel photos. **Still to do:** iPhone Safari and
   Android Chrome, on real phones, from `/gallery/wrapped`.
2. **BattlePlan and BattleBench, end to end.** `buildWrapped` and its tests,
   the player, both chapters, type, summary, sharing. Opened by address only,
   admins first. Checked against Chris's real year and a painting-only account.
   **Built** (2026-12-27). Settled while building:
   - Rivals come from one-on-one battles only: in a three-player game your loss
     isn't necessarily that person's win.
   - Comparisons use the last year with any data, up to three years back.
   - The share sheet makes the image as it opens, so one tap shares it.
   - Types: Veteran (both apps); Loyalist, Conqueror, Adventurer, Regular
     (battles only); Specialist, Production Line, Artisan (painting only).
   - Not built: sharing every slide at once. One image at a time for now.
3. **Launch.** A home screen card in BattlePlan and BattleBench for anyone with
   enough data, shown until 28 February. Minor version bump for each, and ask
   Chris about an update note. Not a welcome flow: nobody needs it to carry on.
   **Built** (2026-12-27). A year's report comes out on 26 December; the card is
   on both home screens until the end of February, and on
   both stats pages all year (`WrappedCard.tsx`, `reportYear.ts`).
4. **BattlePack chapter.** Last, because so few people have data.
   **Built** (2026-12-28), with no database change: `loadEvents.ts` reads
   `my_battlepacks()`, the player lists and the public event page. Settled:
   - `standings()` moved to `packages/ui/src/packs/standings.ts`. `placeOf()`
     gives players who are level the same place.
   - Knockout events have no finish: their table doesn't say who won.
   - Test venues, drafts and events still to come are left out, and so is
     anything before 2026 (an archive added afterwards). No comparison.
   - Types: Warlord (runs events, plays and paints), Organiser (runs events),
     Contender (only enters them). Everyone else keeps the type they had.
   - The report opens in BattlePack too, with the card on Your Profile.
5. **Stores and clubs.** Their own report, at
   `/app/after-action-report/:year/:locationId`, for that place's admins only.
   **Built** (2026-12-29), with no database change. `loadStore.ts` reads,
   `buildStoreWrapped.ts` decides, `slides/StoreSlides.tsx` draws; events reuse
   the BattlePack slides. Settled:
   - It counts tables BOOKED, like Store Stats. Ten bookings, or two events, make
     a report, so a club with no tables of its own gets one from its events.
   - The store's admins and counter staff are never "players" or "regulars":
     they book for walk-ins, and a shop's own login would top the list.
   - Regulars are ranked by days booked, not tables.
   - "Other" is not a game. It and bookings with no game count as tables only.
   - A part first year is compared month for month from its first full month.
   - The regulars slide names customers by username, hidden by default in the
     shared image. The summary card names nobody.
   - The card is on the home screens of BattlePlan and BattlePack while the place
     is selected (in season), and on Store Stats all year.
   - Types: Headquarters (300+ tables), Arena (12+ events), Stronghold (one game
     is 60%), Open Table (8+ games), Local; Ringleader for events only.
6. **Later.** Android sharing, count-up animation, longest on the desk, paint of
   the year.

## 7. Checks before launch

- Every number matches the stats page or a hand count for one real account.
- Each story shape: battles only, painting only, both, first year, exactly at a
  threshold, no photos, 60-character names, an opponent with no account.
- 31 December and 1 January land in the right year.
- With names hidden, no name or face of anyone else is in any exported image.
- Keyboard, screen reader labels and reduced motion.

## 8. Still to decide

1. **The name.** Decided: Battleplan After Action Report. The code still says
   `wrapped`; nothing a user sees does.
2. **Launch date.** Mid-January is the target, so people can log late games.
