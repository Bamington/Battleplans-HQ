# BattlePack — Claude Instructions

These rules apply to every command in this project.

## Status: the editor works, the public page does not

`/app` lists packs and `/app/<packId>/edit` is the real three-column
editor — category nav, the pack as a document, and a form per category. The
schema is applied and the registry is populated.

**The home screen has two views, picked in the navbar** (`StoreSelector`
with `emptyOption`, as BattlePlan's): a store or club ("Viewing"), which is
every pack held there or hosted by it, read from `battlepacks` under RLS; and
**Your Profile**, the packs YOU are tied to wherever they are held —
organising, event admin, going, waitlisted, or saved — from
`my_battlepacks()` (20261207120000), which reads past RLS on purpose because
a reader who is merely going to an event cannot see its row. Each row in that
view carries its reason as a second badge. Every row, in both views, opens
the event in `EventPreviewModal` (packages/ui, the same modal BattlePlan's
event columns and every profile's event lists use); the first two reasons,
and everything in a store's view, get Edit Event there and in the kebab.
"Open full page" lands on `/<slug>?from=…`, and the public page puts a
breadcrumb back (`lib/backCrumb.ts`). Somebody with no store or club
has only that view and no picker. The choice is kept in localStorage
(`battlepack:selected-venue`; `''` is Your Profile, absent is "never
chosen", which opens on the first store).

The create flow is three steps — Event Basics, Event Rounds, Registration —
and "Skip for Now" on step 2 skips the ROUNDS, not step 3.

What is already decided and should be kept to:

- **The game is fixed when a pack is created** and cannot be changed afterwards.
  The reason given here used to be that the game-specific mandatory categories
  resolve exactly once — but EVERY entry in `CATEGORY_REGISTRY` carries
  `gameId: null`, so that filter has never matched anything and nothing about
  the category set actually depends on the game. Immutability stays because
  changing the game under a published event would be a lie to its readers, not
  because the registry needs it.
- **An organiser can ADD a game**, through `battlepack_add_game`
  (20261130050000) — offered in the create flow's picker only when the search
  matches nothing. It is the only way to insert into `games` from a client:
  the table has RLS on with SELECT and UPDATE policies and no INSERT policy at
  all, for anyone, including admins. A new game lands `supported = false` with
  `created_by` set, which is what those columns already mean, and a name whose
  slug matches an existing game RETURNS that game rather than duplicating it —
  "Warhammer 40,000" and "warhammer 40000" slug the same. Promoting one is done
  in **Review Games** (`/app/admin/review-games`, a shared page in
  `packages/ui`, linked from every app's Admin Tools) — see the root
  `CLAUDE.md` for what it demands before a game becomes supported. The
  `created_by` values already in the catalogue are a fossil of the old
  BattlePlan, where anyone could add a game. The 41 unsupported ones are NOT
  near-duplicates, whatever an earlier note here said: they are board games —
  Dixit, Wyrmspan, Clank! — that people logged in the old app. They sit at the
  bottom of the review list and stay unsupported unless somebody decides
  otherwise.
- **A pack may have NO game**, and null is a CHOICE rather than a gap: a
  narrative campaign that welcomes any ruleset, a club night that plays
  whatever people bring. The create flow offers "Any game system" as a row in
  the picker, above the recents, so an empty field means chosen-agnostic rather
  than unanswered. Three states have to be told apart wherever the game is
  shown — a game, a chosen-agnostic pack (`game_id` null), and a `game_id`
  the catalogue did not return, which is the only real "Unknown game".
  A game-agnostic pack has no artwork to fall back on, so it shows no banner
  unless the organiser uploads one.
- **The editor lives at `/app/<packId>/edit`** — keyed by row id, so it is
  stable, works for drafts with no slug, and survives the slug being set.
- **On a phone, selecting is navigating — and that is BattlePack's rule, not
  the shell's.** Below `lg` (`panelsAreDrawers()` in
  [PackEditor.tsx](src/pages/PackEditor.tsx)) picking a category closes the list
  and opens its form, because a category and its form are one thing and leaving
  the list up costs a second tap before anything can be typed. BattleCards
  deliberately does NOT do this — you pick through cards with the list up — so
  it lives in `selectCategory`, never in `BuilderShell`. Tapping a section of
  the document is the same door: `DocumentSection` takes an `onSelect` the
  editor passes and the public page does not, and it stands down for clicks on
  links, buttons and finished text selections so the document stays readable.
- **A published pack's public page lives at the root — `battlepack.app/<slug>`.**
  Built: [PublicPack.tsx](src/pages/PublicPack.tsx) on a catch-all `/:slug`
  route, declared LAST in `App.tsx` so the specific routes win. That namespace
  is shared with this app's own routes, so every path added to `App.tsx` is
  permanently reserved against slugs. Currently reserved: `app`, `login`,
  `auth`, `gallery`. Adding another silently makes that word unusable as a slug
  — **the list now lives in THREE places and all three have to agree**:
  `App.tsx`, the database trigger's reserved list, and the rewrite in
  [vercel.json](vercel.json) that sends slugs to the social-preview function.
  Miss the last one and that route is served the preview function instead of
  the app. `/@username` (a user's profile) shares the same root: `SlugRoute` in
  `App.tsx` sends anything starting with `@` to `ProfilePage`, and the rewrite
  skips `@`. No slug can collide, since the trigger only allows letters, digits
  and hyphens.
- **The social preview is server-rendered by [api/og.ts](api/og.ts).** No
  crawler runs JavaScript, so for a SPA the tags have to be in the HTML on
  arrival — `vercel.json` rewrites `/<slug>` to an edge function that looks the
  pack up, injects the tags into the real `index.html`, and returns it. The app
  boots exactly as before. Every failure path returns the untouched shell: a
  page without a rich preview is a disappointment, one that 500s is an outage.
  The card is `BattlePack: <event> by <club or creator>`, the About section as
  plain text, and the pack's banner — falling back to the game's artwork
  through `game-art.json`, which the build emits because the artwork is bundled
  under content hashes and all 116 rows in `games` have a null `icon` and
  `image`. See [game-art-manifest.ts](../../tools/vite/game-art-manifest.ts);
  it also stops Vite inlining game art, since a data URI is no use to a crawler.
- **Anonymous readers go through `battlepack_by_slug`, never the tables.** The
  battlepack tables have no grants for `anon` and should not get any; the
  SECURITY DEFINER function is the single way in and only ever returns
  published packs. See `20260727000100` for why that split exists.
- **The same pack on a projector is `battlepack.app/<slug>/board`**
  ([PackBoard.tsx](src/pages/PackBoard.tsx)): this round’s pairings, the
  standings and the team standings in type a room reads, turning every
  15 seconds and re-reading `battlepack_by_slug` every 20. It is a READER
  and nothing more — it shows exactly what the event page shows, gated by
  the same `scores_public`, with no switch of its own; the organiser finds
  the address under that switch in Scoring. `BoardRoute` sits BEFORE
  `/:slug/:page` and hands `/@name/board` back to the club-page machinery,
  so no reserved word was added. `?round=N` pins a round, `?view=` a page;
  ← → step, Space pauses, F is full screen. A QR code for the event page
  sits in the corner (`qrcode`, the app’s one non-React dependency). The
  canonical host is `SITE` in packs.ts, shared with PublishPanel — never
  `window.location.origin`, which on a preview deploy is a dead address.
- **The document is rendered by [packBody.tsx](src/components/packBody.tsx),
  shared between the editor's centre column and the public page.** They show the
  same pack, so they render from the same code — a category that looks one way
  to the organiser and another to an attendee is the bug that file prevents.
- **The accent is emerald.** Set in [index.css](src/index.css), and duplicated in
  HQ's [index.css](../hq/src/index.css) under `[data-app='battlepack']` — there
  is no way to import an `@theme` block into a scoped selector, so both copies
  have to change together.

A reader can put a published event in their own calendar, and doing so is
recorded. Four things about that are decided:

- **The button is the last row of the Key Info card**, not a control in the
  hero. `KeyInfoCard` takes a `footer` slot for it; the editor passes nothing,
  because saving your own draft to your own diary is not a thing anybody does.
  The consequence is that it lives wherever About/Key Info lives — so it is on
  one tab, not on all of them.
- **Three destinations, one event.** [calendar.ts](src/lib/calendar.ts) shapes
  the event once; Google and Outlook take it as a URL, everyone else takes the
  .ics. Times are FLOATING — no `Z`, no TZID — because a pack stores 10am at
  the venue, not an instant, and we have no venue timezone to convert with.
  The length of the day comes from the schedule item durations when there are
  any, and three hours when there are not.
- **The add is recorded silently, through `battlepack_remember_calendar_add`.**
  It takes the slug and resolves the pack itself, the same narrow door
  `battlepack_by_slug` is, so a caller cannot record against a draft or a pack
  id it guessed. `battlepack_calendar_adds` has no INSERT policy at all — the
  SECURITY DEFINER function is the only way a row is written. Nothing in the UI
  mentions it and nothing reads it back.
- **The snapshot is the point.** The row keeps the date and time AS THEY WERE
  when the add happened, so "this person's calendar disagrees with the pack" is
  a comparison rather than a guess.

Those messages are sent by `send-pack-change-notification`, off two triggers on
`battlepacks` (`20260820010000`). Three rules hold it together:

- **The database decides who.** The trigger says only WHICH PACK CHANGED and the
  function calls back — `battlepack_stale_calendar_adds` for a move,
  `battlepack_calendar_audience` for a withdrawal. Rebuilding "is this the same
  date" in TypeScript would be one rule in two languages.
- **Deletion is the exception**, because the pack row is gone and the adds
  cascade with it. That is a BEFORE DELETE trigger which puts the recipients in
  the payload.
- **`notified_signature` is suppression, not a claim about anyone's diary.** The
  snapshot columns still mean "the date they added"; being told a date moved is
  not the same as having fixed your calendar.

**Every path that sends mail asks first**, and the confirmation names a number —
`battlepack_calendar_audience_size` for a date change or a withdrawal,
`battlepack_pending_notify_count` before a re-publish, where the answer may be
nobody. Both are counts and there is deliberately no sibling that returns the
people. A path that sends without asking is the bug to watch for: if a fourth
date column is ever added, `NOTIFYING_FIELDS` in
[PackEditor.tsx](src/pages/PackEditor.tsx) and the trigger's own column list
both have to learn about it.

The slug is wired through the platform: `battlepack` in `AppSlug`
([currentApp.ts](../../packages/ui/src/lib/currentApp.ts)) and `UpdateApp`
([useUpdates.ts](../../packages/ui/src/hooks/useUpdates.ts)), the bundle id
`com.bamington.battlepack` in [supabase.ts](../../packages/ui/src/lib/supabase.ts),
and the route subtree in HQ's `APP_ROUTES` ([App.tsx](../hq/src/App.tsx)).

**Everybody can OPEN BattlePack; only the people who run events can CREATE in
it** (20261227100000). A player signs in to see the events they are going to,
waiting for or have saved. These are two questions, and "has the app" must never
stand in for "may create" again:

- **Open** is `my_platform_apps()`, granted to every profile role.
- **Create** is `can_create_battlepacks()`: the INSERT policy and
  `battlepack_add_game` ask it, and `useCanCreatePacks` (`packages/ui`) hides
  the buttons, here and in BattlePlan's Upcoming Events column.

Who may create: platform admins, anyone named for BattlePack under Testing in
Manage Users, and the admins and organisers of a venue or club **BattlePack has
been switched on for**. That last one is a row in `location_apps`, one per
(venue, app), written by platform admins only, from `/app/admin/locations`, so
creating rolls out a shop at a time. The `store_admin` pseudo-role in
`platform_app_roles` is what makes the app appear as a switch on that screen;
it is not the thing that lets anybody create.

The same `location_apps` row also decides whether that venue sees BattlePlan's
Upcoming Events column — deliberately one switch, so a shop can never have the
column without the app or the reverse.

**AN EVENT IS RUN BY A VENUE, A CLUB, OR A PERSON**, and the create flow asks
which. The three are not cosmetic — each resolves to a different branch of
`can_edit_battlepack`:

- **Venue-run.** The shop's admins and organisers edit it. The pack belongs to
  the shop, so leaving the shop loses it — the deliberate "no owner clause"
  decision, and the thing someone choosing between these needs told.
- **Club-run.** The club's admins and organisers edit it, at ANY venue or at
  no venue at all (`location_id` is nullable since 20261130020000). Any
  venue, not only one the club's people administer — Chris's call,
  2026-12-14: clubs have relationships with the shops they play at, and the
  venue field is where the event happens, not a grant to the shop. The
  database allowed this all along (the INSERT policy and `can_edit_battlepack`
  accept a pack through its host alone; the "a club cannot put an event into
  a shop that has not agreed" note in 20260818020000 stopped being true at
  20261130020000) — `listVenues()` in the two pickers is what opened it up.
  The one thing a foreign venue withholds is its TABLES: `blocked_dates` is
  written by the venue's admins and nominated organisers only, so the
  Publish panel offers no hold there (`canHoldTables`) and says who to ask.
  And while a club-run pack sits at a venue the user cannot run events at,
  Host & Location offers no "None" for the host — clearing it would hand the
  pack to the venue and lock them out.
- **Organiser-run.** No venue, no club. Its creator is written into
  `battlepack_admins` by `battlepacks_name_creator`, so it is editable for
  exactly the same reason a collaborator is — being NAMED on the pack, never
  having created it. That is why there is still no `owner_id` branch: naming
  them means the pack can be handed over, which an owner branch could not.

The trigger fires on UPDATE as well as INSERT, and names BOTH the owner and
whoever made the change. Clearing the venue is itself what removes a venue
admin's rights, so the person doing it would otherwise lock themselves out of
the pack they were editing.

A venue-less pack holds no tables and never appears in BattlePlan's Upcoming
Events column. Both are correct rather than gaps.

**A pack can also name PEOPLE** (`battlepack_admins`, 20261130010000), which is
the one edit right that is not derived from an organisation — and the only one
that works for an event nobody's organisation owns: an individual running
something with a club, at no venue. Three things about it:

- **It is additive and revokes nothing.** A venue's admins and a hosting club's
  keep their rights whatever is in the table, so removing someone from the list
  cannot take away access that came from their shop.
- **`can_edit_battlepack` is NOT the only gate**, and this is the trap. UPDATE
  and DELETE call it, so they follow a new branch automatically. The SELECT
  policy INLINES the same tests instead of calling it — teaching only the
  function gives an event admin the right to edit a pack they cannot read,
  which fails as a blank editor rather than a permission error. Both were
  changed together, and both have to be next time.
- **No acceptance step, and every admin is equal.** A row IS the grant, the way
  a venue adds staff; and an event admin can publish, delete, and add or remove
  other event admins. A list only its creator may extend is the same single
  point of failure one step along.

Row-level access is WIDER than the app gate and that is intended: a venue's
admins and staff can read `battlepacks` at their venue whether or not
BattlePack is switched on for them, because the events column needs it.
Editing is still `locations.admins` only (`can_edit_battlepack`) — every admin
of a store can edit every pack there, and losing the store loses the packs; the
owner column grants nothing on its own.

## Get Started: a new store's checklist

A store or club viewing its packs gets a **Get Started** column, ahead of My
Battlepacks, until its six steps are done (0.56.0, 20270102160000).

- **Steps tick themselves.** `get_started_progress()` reads each one off what
  the location has done, so it is the same for every admin. The two that leave
  no trace (an event's link was copied; the list was hidden) are rows in
  `location_get_started`, written only by `mark_get_started`. It answers null,
  and there is no column, unless BattlePack is switched on for the location.
- **A failure hides it.** It is a helping hand, so it never puts an error on
  the home page; the app also runs before the migration is applied.
- **`getStartedSteps()` in [getStarted.ts](src/lib/getStarted.ts) is the one
  list**, and decides where each button goes. `/app/<id>/edit?open=<key>` opens
  the editor at `publish` or a category; a category the event hasn't got opens
  Add Category.
- **The guides are in [guides.ts](src/lib/guides.ts)**, one per step, shown in
  `GuideModal`. They name controls by their labels: rename a control and search
  that file.
- **[WhatsNextCard](src/components/WhatsNextCard.tsx)** sits above the document
  in the editor when a draft could be published, and straight after publishing.
  `suggestedCategories()` picks the extras it offers.

## A pack can have PEOPLE IN IT

`battlepack_participants` (20261201000000) is the first list of attendees this
app has ever had, and the first of the three layers teams-and-scoring needs.
It stands alone: a roster is useful for a tournament with no teams at all.

- **Signing up is NOT saving the date.** `battlepack_calendar_adds` is a
  deliberately silent record — no UI, nothing reads it back, and the organiser
  cannot see it. A participant is a public commitment the organiser CAN see and
  count. Someone may do either, both or neither; collapsing the two would mean
  either exposing a record promised to be silent, or hiding a sign-up from the
  person running the event.
- **Saving is a THIRD thing** (`battlepack_saves`, 20261207120000): "Save
  this event" in Key Info, between the sign-up row and Add to Calendar, puts a
  published pack on the reader's own My Battlepacks list and tells the
  organiser nothing. Through the slug like joining (`battlepack_save` /
  `battlepack_unsave`), signed out returns false, only a published pack can
  be saved, any pack can be unsaved. Offered on past events too — a league you
  follow does not stop mattering on its last day. The home list offers "Remove
  from my list" on a saved row and nothing on a going one: leaving is done on
  the event's page, where the consequences are explained.
- **A reader sees the COUNT, and may ask for the NAMES.** `battlepack_by_slug`
  carries a `going` number; "Show who's going" in Key Info opens the list
  from `battlepack_public_roster` (20261214100000) — by USERNAME, with
  faction and, once `teams_public`, team; the people going only, never the
  waitlist or drop-outs, and nothing else about them (no id, no join time,
  no who-added-them). An attendee list on a public page is a list of real
  people's movements, which is why it was count-only until Chris asked for
  it (2026-12-14) and chose handles as the public identity. The organiser's
  `battlepack_roster` is still the only reader of the rest.
- **Joining goes through the slug**, like `battlepack_remember_calendar_add`:
  the battlepack tables have no `anon` grants, the caller cannot name a pack id
  it guessed, and a draft cannot be joined. Signed out returns false rather than
  raising — on a public page that is a prompt to sign in, not an error.
- **Leaving and being removed are the same DELETE.** The policy allows your own
  row or any row on a pack you can edit, so there is one `leavePack` and no
  organiser-only sibling. Adding somebody IS separate, because it resolves a
  username.
- **`added_by` is the only thing distinguishing the two ways in**, and the
  roster shows it: null means they said so themselves, set means an organiser
  put them down. Worth telling apart when chasing a number — one of them has
  been asked and one has not.
- **A cap, and a waitlist behind it** (20261205010000). `battlepacks.player_cap`
  is the limit (null: none); `battlepack_join` counts under the pack's row
  lock and past the cap inserts the row WAITLISTED rather than refusing it.
  Going is what every count means — the public `going` number, a team's
  headcount and places; a waitlisted person's choices are kept but count for
  nothing. The organiser's own add ignores the cap (capacity stops players,
  never the organiser), and `battlepack_set_waitlisted` moves anyone either
  way. The waitlist moves up BY ITSELF when someone going leaves —
  `battlepack_promote_waitlist` runs from a delete trigger, earliest
  `waitlisted_at` first, which is stamped afresh on a move down so the
  person does not bounce straight back. A RAISED cap asks instead
  (20261206100000): RosterPanel offers the people who would fit, in order,
  and moves them only on a yes — the places may be for somebody who has not
  signed up yet. Lowering the cap demotes nobody. Nobody is told when they
  move up; the page says so next time.
- **Dropping out is a flag, never a delete** (20261206110000).
  `battlepack_participants.dropped_at` set means was going, has left: the
  row and every result stay, so opponents’ records and tiebreakers hold;
  they hold no place (every “going” count reads `not waitlisted and
  dropped_at is null`), are never paired again, and sit greyed and unranked
  at the bottom of the standings — for readers only while
  `battlepacks.dropped_public` (default on, “Show dropped players” in
  Scoring) is on. `battlepack_set_dropped` is the only writer: a player may
  drop themselves, only an editor reinstates, a waitlisted person leaves
  instead (check constraint). Dropping removes their matches in rounds
  nobody has played yet and NEVER touches a round under way — a pending
  match there is the organiser’s call. Deleting the row is still
  `leavePack`, and still cascades scores AND matches; the client offers it
  only for somebody with nothing on the board (RosterPanel asks first when
  `played` says otherwise, and offers the drop instead). Nobody moves up
  off the waitlist for a drop; the cap-raise offer covers it.
- **A WALK-IN is a participant whose key is not a user's id**
  (20261206120000). `battlepack_guests` holds a name per event, and the
  guest's id sits in `battlepack_participants.user_id` — the column keeps
  its name; a trigger (`battlepack_participants_check_key`) says the key is
  a user OR a guest of the same pack, in place of the four foreign keys to
  `auth.users` that went. Scores and matches reference the participant
  PAIR, so a walk-in is paired, scored, placed, waitlisted and dropped by
  every existing function unchanged; the organiser does all of it, since
  there is no session to do it from. Three editor-only doors:
  `battlepack_add_guest` (straight in, going), `battlepack_rename_guest`,
  and `battlepack_assign_guest`, which makes the walk-in a user — a MOVE
  when the user is not on the roster, a MERGE when they are (played round
  one as a walk-in, signed up at lunch), refused with a sentence when the
  two rows have a result in the same round or played each other. Removing
  a walk-in is still the one DELETE; a trigger deletes the guest row with
  it, and a trigger on `user_profiles` does what the lost foreign key did
  for a deleted account. Names: trimmed, 1–40 characters, unique per event
  ignoring case, never an existing handle (the client keys standings by the
  label) — otherwise the TO's business. Every reader coalesces
  `user_profiles.handle` with `battlepack_guests.name`; the roster and the
  opponent list carry a `guest` flag, `battlepack_by_slug` sends `guests`
  (the labels that are names), and `playerLabel()` / `labelFor()` in
  packs.ts are the ONE rule for writing a player: `@handle` for an
  account, the bare name for a walk-in — the `@` is a promise of a profile.
  A player may arrange a league match against a walk-in (Chris,
  2026-12-06). Nothing is ever sent to a guest. See
  [docs/guests-plan.md](docs/guests-plan.md).
- **The public page and the editor draw the same "I'm going" row** —
  `signupRow()` in packBody.tsx. The public page passes `onPress` and gets
  a button; the editor passes nothing and gets the SAME row, just not
  pressable, under Key Info and in the Registration section, so the
  organiser sees exactly what a reader will (it used to carry a "Preview"
  tag and a hint; Chris asked for the real thing, 2026-12-07). Full:
  "Join the waitlist"; waiting: "You're on the waitlist" in amber; full
  with the waitlist switched off: "Full", grey, never pressable.
- **The cap is "Max Participants", and the waitlist is a switch beside it.**
  `battlepacks.waitlist_open` (20261207100000, default true) is the
  "Allow a waitlist" checkbox the Registration form shows once a cap is set.
  Off, `battlepack_join` refuses a sign-up that would have waited ("This
  event is full.") and `battlepack_by_slug` sends the flag so the row reads
  "Full". The organiser's own adds and moves ignore it, like the cap.
- Deliberately absent: a status axis (going / interested / maybe, which
  would let the count stop meaning anything), and any notification — every path
  that sends mail in this app is built around calendar adds, and pointing it at
  a second audience is its own change.

The editor's roster is [RosterPanel](src/components/RosterPanel.tsx), shown
inside the **Registration** category's form when sign-ups are taken on
BattlePack; who may edit the pack is
[EventAdminsPanel](src/components/EventAdminsPanel.tsx), its own row in the
left nav beside Publish (`ADMINS_KEY`, a pseudo-row like `PUBLISH_KEY`, not a
registry category). They used to sit together in Publish and looked alike,
which was the hazard: one is who may change the pack, the other is who is
coming, and most events have no overlap. Both take a username, so both pass an
explicit `id` to `Input` — it derives one from the LABEL otherwise, and two
"Add someone else" fields once produced two inputs with the same id.

## Registration is a MODE on the pack, and the address is an override

`battlepacks.registration_mode` (20261205000000) says how people get in, and
the create flow's third step asks it:

- **`none`** — no Registration category, no button. Removing the Registration
  category from a pack sets the mode back to none (`removeCategory` in
  PackEditor), the same way hiding Teams resets `team_mode`.
- **`link`** — the old shape: a Registration section with a blurb and a link
  out. Complete when either is filled. No "I'm going" button.
- **`battlepack`** — sign-ups taken here. The public page shows the button in
  Key Info AND in the Registration section (`signup` in `CategoryBodyArgs`),
  the roster lives in the Registration form, and `battlepack_join` REFUSES any
  other mode. The organiser's own `battlepack_add_participant` is left alone:
  putting down the people who said yes in the shop is useful whichever way the
  public registers.

The backfill made every pack somebody had already joined `battlepack` (taking
the button away would strand its roster), every pack with a visible
Registration section `link`, and the rest `none`.

[RegistrationForm](src/components/forms/RegistrationForm.tsx) has no "none"
tile on purpose: a category that is visible with no mode is the half-answer
the publish check catches, and the way to say "no registration" is to remove
the category. The two tiles are stacked (`PickerTile align="start"`, like
every mode picker in the editor since 2026-12-07), and switching from one
mode to the other ASKS first, in a Modal that says what changes — the button
goes or the link stops being read — because the roster behind the BattlePack
mode is not visible from the tile. Picking the first mode asks nothing.

**The middle tab is named for what is under it** — `tabLabel()` in the registry:
"Schedule" for a lone timetable, "Registration" for sign-up categories alone,
"Registration & Schedule" for both. The label is computed per pack in both
renderers; `CATEGORY_TABS` keeps only the fullest form.

**Host & Location** is a mandatory core category split out of Event Basics
([HostLocationForm](src/components/forms/HostLocationForm.tsx)): the club, the
venue, and `address_override`. It has NO document section of its own — Key
Info is its read-back, so both renderers skip the key and point Key Info's tap
at it. The override stands in for the venue's address on this event's page
and in the calendar entry (`keyInfoRows`, `calendar.ts`) and is never written
to `locations`; blank means the venue's own, which is why that is the
placeholder.

## Entry fees: an order is not a participant

`battlepacks.payment_mode` says what a sign-up on BattlePack costs: `free`,
`native` (paid by card through Stripe, into the club's or store's OWN account)
or `link` (they sign up here, then pay on the organiser's page). The plan, the
setup steps and what is left are in [docs/payments-plan.md](docs/payments-plan.md).

- **This is a different axis from `registration_mode: 'link'`**, where nobody
  signs up here at all. Both links stay: native payment is an extra, never a
  replacement.
- **An order holds a place; only a PAID order makes a participant**, and only
  the Stripe functions say an order is paid. Coming back to
  `?payment=done` proves nothing: the page asks `checkPayment` and says
  "Confirming your payment" until it hears. Held places count against the cap
  (`held` on `battlepack_by_slug`).
- **A paid event has no waitlist.** Full is full, so the checkbox is hidden.
- **Somebody who paid here cannot leave by themselves.** They ask the
  organiser, who refunds from the roster. `REFUND_RULE` in packBody.tsx is the
  wording beside the button; change it when leaving refunds by itself.
- **Removing a person and refunding them are two answers.** RosterPanel asks.
  Anyone removed unrefunded stays under "Paid, not on the list".
- **Native is offered only where `locations.payments_enabled` is on** (Allow
  Stripe Payments in Manage Locations), and takes money only once the account is connected
  (`canTakePayment`). Connecting is for the location's admins, from here or
  from Payments in the club's profile editor, once per location; organisers are
  told to ask one.
- **The app runs against a database without the payments migration.** The
  fields on `Pack` are optional and `getPaymentSetup` answers null, which
  hides every payment control. Keep that until the migration is in production.
- [payments.ts](src/lib/payments.ts) is the one place that reads orders, calls
  the functions and formats a price. Connecting to Stripe is the shared part:
  `packages/ui/src/lib/payments.ts`.

## Resources can point at a club's or store's pages

A club writes its hobby standards once, as a page on its profile (Manage
Pages in BattlePlan — `location_content`, kind `page`; see the root
`CLAUDE.md`). An event that plays by them points at the page (0.41.0,
20261208120000) rather than carrying a copy.

- **By reference, on the Resources row.** The pick is `pages: [id]` beside
  `items` in that category's jsonb — no table, no new write path. The form
  ([TitledListForm](src/components/forms/TitledListForm.tsx)) shows a
  `MultiSelectDropdown` above the list, only for Resources and only when
  there is something to pick.
- **The pages on offer are the host club's and the venue's, published ones
  only** — `battlepack_page_options`, which answers editors and nobody
  else. The editor re-reads it when the host or venue changes.
- **The stored ids are never trusted.** `battlepack_pages_json` (the
  `pages` key of `battlepack_by_slug`) answers a page only while it is
  published, belongs to the event's CURRENT host or venue, and that profile
  is one the reader may see. Unpublish a page or change the host and it
  drops off the event with nothing to tidy; `linkedPages()` in packs.ts is
  the one reading both renderers use.
- **The row shows the page's own title**, read live, and "From <club>". It
  links to `/@name/<slug>`, which this app routes. Pages come before the
  organiser's own entries.
- A linked page alone makes Resources complete, and counts as content when
  the category is removed.

## Factions and Teams are two different things

A participant row carries two nullable labels (20261204000000), and the whole
design is in keeping them apart:

- **A FACTION is a fact about the game.** "Space Marines" means the same at
  every Warhammer 40,000 event, so lists live on `game_factions`, keyed to a
  game, shared by every pack, and curated in **Game Factions**
  (`/app/admin/game-factions`, a shared page in `packages/ui`, in every
  app). Admins seed and tidy; an organiser may ADD one through
  `add_game_faction` — a missing army must not stop a sign-up — and that is
  all they may do. A pack with a game that has a list asks every player for
  one; a game with no list asks nothing, and there is NOTHING TO CONFIGURE on
  the pack. 20261204010000 seeds twenty-two games' lists from memory and is
  content to be corrected, not schema.
- **A TEAM is a fact about one event.** "Forces of Good" means nothing outside
  the pack that named it, so teams are rows in `battlepack_teams` and are set
  up in the **Teams** category (`TeamsForm`). Rows rather than jsonb because a
  participant points at one by id and scoring will total by it; renaming a
  team must not orphan the people on it.
- **`team_mode` decides HOW people get onto a team**: `none`, `player` (pick a
  side at sign-up) or `organiser` (the TO places people). Hiding the Teams
  category puts the mode back to `none`, so the public page never shows sides
  the organiser thought they had removed.
- **Capacity stops PLAYERS, never the organiser.** `battlepack_check_choice`
  locks the team row and refuses a full team only when the player is choosing
  (`strict`); `battlepack_set_participant`, the organiser's override,
  ignores both the cap and the lock — the person running the event is who
  those limits exist to serve.
- **The organiser places people from the TEAM, not from the roster.** Each
  team card in the Teams form lists its members as dismissable badges and
  has an "Assign player" Select of everyone going (people already on another
  team are marked); the × takes them off. Who is coming, in Registration,
  keeps only the faction picker — the faction is a fact about the player,
  the team is a fact about the event, and each is set where it belongs
  (Chris, 2026-12-07). Both write through `setParticipantChoice`.
- **`signup_locked` freezes players' own choices**, not the roster. Joining
  still works; passing a faction or team while locked raises, and the public
  page simply stops asking. The organiser's pickers stay live, and the lock's
  helper says "team" first — it is in the Teams form.
- **Readers see headcounts; names are an organiser's switch.** The same
  `battlepack_teams_json` serves the editor (members always) and
  `battlepack_by_slug` (members only when `teams_public`). The roster rule
  still holds — a public page lists real people's whereabouts only because
  someone chose to — so the switch is off by default and sits next to the
  lock in the Teams form.
- **One sheet on the public page does join, change and leave.** "I'm going"
  opens it only when there is something to choose and the pack is not locked;
  otherwise it toggles as before. `battlepack_join` takes the choice with the
  join so a sign-up is one write, and `battlepack_set_choice` changes it later.

## Scoring is points per player per round, and nothing counts until confirmed

Layer three of teams-and-scoring (20261205030000). `battlepack_scores` holds
ONE NUMBER for one participant in one round, and that is deliberately the
smallest unit: it serves a shop tournament and a league alike, and it is what
a standings table and a team total are both made of.

- **A round is one of two things.** A league's rounds are its schedule
  SEGMENTS; a tournament's are its timetable ITEMS of kind `round`. A score
  points at exactly one (`segment_id` xor `item_id`) and cascades with it.
  Clients send a bare round id and `battlepack_resolve_round` works out which
  table; `scoringRounds()` in packs.ts is the one list both renderers and the
  form read, in play order, named the way the room names them.
- **Players report, the organiser confirms** — Chris's call. A participant who
  is going reports their own from the public page (`battlepack_report_score`,
  by slug, published packs only); it sits as `reported` and COUNTS FOR
  NOTHING until an organiser confirms it. The organiser's own entry
  (`battlepack_set_score`) is confirmed on the spot; confirming a report is
  that function called with the reported number. A player cannot touch a
  confirmed score. Withdrawing is a DELETE; there is no third state.
- **`standings()` is the ONE computation** (`packages/ui/src/packs/standings.ts`, re-exported by packs.ts; the After Action Report reads it too)**.** The editor hands it
  every row on the pack joined to the roster; the public page hands it the
  confirmed rows `battlepack_by_slug` chose to send. Only confirmed points
  are summed; a reported one is carried as `reported` so the editor's table
  can show it in amber. Team totals come from the same rows by `team_id`.
- **Readers see the standings only when `scores_public` is on** — off by
  default, like `teams_public`, and for the same reason. Hiding the Scoring
  category switches it off again (`removeCategory`). The organiser always
  sees the table; a participant always sees their own scores, and RLS hands
  them exactly those rows. The board (`/<slug>/board`) follows the same switch.
- **The form is one round at a time** ([ScoringForm](src/components/forms/ScoringForm.tsx)):
  the right panel is too narrow for a grid, so it is a strip of round chips
  and a number per player, with the full table in the document. Scoring sits
  on its own **Results** tab, which both renderers drop when the category is
  absent, and the category counts as complete when there are rounds to score.
- **The Points / Matches choice asks, then locks.** The two tiles are
  stacked; choosing the other one opens a Modal saying what changes (the
  scheme and any matches go, or the scheme arrives) before `scoring_scheme`
  is written. Once a score exists, or a match is on the board, the other tile
  is disabled with a hint saying why — the organiser clears the results
  first, visibly, rather than the form throwing them away.
- Deliberately absent: any notification on confirmation.

## Matches write scores; the scheme says what a win is worth

Layer four (20261205040000), phase one of
[docs/pairings-plan.md](docs/pairings-plan.md): matches built BY HAND. Phase
two (20261205060000, 0.27.0) added the Swiss generator on top; see the next
section.

- **`battlepacks.scoring_scheme` is the mode switch.** Null means points typed
  per player, exactly as 0.25.0. An object means MATCHES: an ordered list of
  outcomes (`key`, `label`, `points`, `opposite`), what a bye scores, and
  whether game points (VP) are recorded. An outcomes LIST rather than three
  numbers because Age of Sigmar ranks major and minor wins; `opposite` names
  what the other player gets, so one result records both sides. A CHECK
  (`battlepack_scheme_valid`) keeps the shape honest.
- **Rulesets are rows, and a game has a default (0.33.0).** The three
  starting schemes live in `scoring_rulesets` (slug, name, summary, scheme,
  sort_order; 20261205110000), read by `listRulesets()` onto the editor's
  `CategoryContext.rulesets`. `games.default_ruleset_id` names the one a game
  scores by unless told otherwise — MCP/Kill Team/Shatterpoint/X-Wing/Legion
  → standard, 40k → record, AoS → major/minor — carried by `game_catalogue`
  onto `GameOption` and set ONLY through `set_game_default_ruleset` from the
  shared **Game Scoring** page (`/app/admin/game-scoring`). PairingsForm's
  chips put the game's default first and badge it; ScoringForm starts a
  Matches event from it (`defaultRuleset()`). The pack's `scoring_scheme` is
  a COPY: editing a ruleset re-scores nothing. `SCHEME_PRESETS` /
  `BUNDLED_RULESETS` stay as the seed and the fallback when the table cannot
  be read; the rows are edited by SQL until three stop being enough. A tiered win
  may carry `min_margin` (0.32.0): it counts only when won by at least that
  many game points — the Age of Sigmar preset's major at 5, per the
  General's Handbook — and `impliedOutcome()` in pairings.ts turns two
  game scores into the result they imply (equal → the draw, the best tier
  the margin reaches, else the plain win). Both the organiser's match card
  and the public page offer "From the scores" once both boxes hold a
  number; nobody has to know which tier they are in. The CHECK does not
  look at `min_margin` (unknown keys pass); the client is the only writer.
- **A match writes its score rows; it never replaces them.** `battlepack_matches`
  points at a round the same way scores do (`segment_id` xor `item_id`),
  `player_b` null is a bye, `outcome_a` is from A's side and `outcome_b` its
  stored opposite. Confirming (`battlepack_set_match` with an outcome) upserts
  one confirmed score per player stamped `match_id`, points from the scheme;
  so `standings()`, team totals, the public table and `scores_public` keep
  working unchanged. Changing the scheme re-derives every match-made score
  (`battlepack_scheme_changed`); switching back to points with matches on the
  board is refused; deleting a match deletes its scores. A player has ONE
  score per round and the match owns it — hand adjustments in a matched round
  are a later layer.
- **Either player reports, from their side, and the FIRST REPORT STANDS**
  (`battlepack_report_match`, by slug, going + published, never a bye).
  Stored from A's side. Once a match is `reported` the RPC refuses both
  players — no second report, no change, no taking back — and only the
  organiser edits it (`battlepack_set_match`). Chris's call, 2026-12-04:
  disagreements are settled with the organiser in the room, not on the
  platform. `battlepack_matches.disputed`, which the first cut set, was
  dropped in `20261205080000_drop_disputed.sql`.
- **Players can arrange their own matches** when `battlepacks.matches_arranged`
  is on (0.29.0, 20261205090000; matches mode only, off by default, the
  second Checkbox in ScoringForm). Built for leagues, where a round is a
  fortnight and "we played on Tuesday" is how matches happen. A going
  participant picks a round they have no match in and an opponent from
  `battlepack_opponents` (the going roster minus themselves, people already
  playing that round greyed out client-side) and `battlepack_arrange_match`
  inserts the match pending with themselves as A and `created_by` = them.
  The result then follows the normal report → confirm path, and only the
  organiser removes it. The one-table-per-round trigger is the guard. The
  editor's card reads "Arranged by @handle" off `created_by` being one of
  the two seats. The public page offers the round whose dates hold today
  first.
- **One switch.** `scores_public` reveals pairings AND standings; a
  participant always reads every match on their event (RLS), and the public
  page names opponents through `public_profiles`. `battlepack_matches_json`
  sends results only once confirmed.
- **Standings in matches mode** are `standings(scores, matches, scheme)`: the
  same rows plus a record per outcome, game points for and against, strength
  of schedule (mean of each opponent's points per round played, byes
  excluded — MCP's rule), opponents' points (Buchholz) and wins. Sort is
  points, then the scheme's `tiebreakers` in its order (default SoS → GP →
  GP difference, as 0.26.0 sorted), then handle.
- **The form** ([PairingsForm](src/components/forms/PairingsForm.tsx)) is in
  two halves, chosen by its `part` prop. The **Scheme** half is rendered by
  ScoringForm under its mode tiles when a scheme exists (`part="scheme"`).
  The **Pairings** half is its own category since 2026-12-07 —
  `pairings` in the registry, a DEPENDENT category: `dependsOn: 'scoring'`
  and `visibleWhen: pack => pack.scoring_scheme != null`, so it is never
  added or removed by hand (`addableCategories` skips it, the editor hides
  its bin) and appears in the nav and the document exactly while Scoring is
  in Matches mode. `visibleCategories(gameId, rows, pack)` needs the pack
  for that; without one no dependent shows. Its document section is the
  per-round pairings list the Scoring section used to carry, gated the same
  way by `scores_public`. The panel: the shared `RoundStrip`, then one card
  per match (table, A vs B, outcome chips from A's side, game-point boxes,
  status, Confirm) and two Selects to add one. Clicking a chip CONFIRMS —
  there is no separate save. The public page's "Your matches" box mirrors it
  from the reader's side.
- **“Arranged by @x” shows only when `matches_arranged` is on.** The
  creator-is-a-seat test cannot tell an organiser playing in their own
  event from a player, so with the switch off every match is the
  organiser’s. Found in the 2026-12-06 dry run.

## The generators are pure functions; the database writes a round at once

Phase two of the plan (20261205060000, 0.27.0) built Swiss; phase three
added the round robin (0.30.0, no migration) and the progression cut
(0.31.0, 20261205100000) beside it. Six things are decided:

- **`pairRound()` in [lib/pairings.ts](src/lib/pairings.ts) is PURE and
  TESTED** — ids in, ids out, no imports, a seeded generator (mulberry32) so
  the same seed gives the same round. Round one random; later rounds pair
  within score groups at random, an odd group floats its lowest-ranked player
  down, nobody twice (backtracking over the whole field, widening to the
  next group before allowing a rematch, and counting any it had to allow);
  the bye is random in round one and afterwards the lowest-ranked without
  one. Tables run from the top pairing down. [pairings.test.ts](src/lib/pairings.test.ts)
  was the FIRST test file in the monorepo (errors.test.ts, for the shared
  `friendlyError`, now sits beside it) — vitest, `pnpm test` in this app,
  configured by `vitest.config.ts` so the app's Vite plugins stay out of it.
  Anything that changes how a round is paired changes a test first.
- **`roundRobin()` sits beside it, same file, same tests, same contract:**
  ids in, a list of rounds out, seeded. It fills EVERY round that has no
  result on the board (`unplayed` in the form), at once, so that everyone
  plays everyone, and stops early once every pair has met. Clean slate: the
  circle method, which guarantees a perfect schedule for any size. Rounds
  already played: those pairings stand, and the remaining rounds are found
  by a search over all of them TOGETHER (greedy round by round can corner
  itself — six players, three rounds in, two triangles left), falling back
  to counted rematches only when the budget runs out. The bye goes to
  whoever has had fewest. The form's "Round robin" button is offered when
  there are two or more unplayed rounds and three or more players, writes
  one `battlepack_set_pairings` per round in schedule order, and says in a
  note when the schedule is too short for everyone to meet or longer than
  the robin needs. It replaces pending pairings in those rounds exactly as
  Re-pair does — including matches players arranged themselves.
- **The cut is two columns on the pack and a pure function.** `cut_round`
  (a ScoringRound id, no FK) and `cut_top` (2–32, a power of two), both or
  neither (CHECK). From that round on each round is a stage of a knockout
  — `bracketStage()` in packs.ts says which, `bracketLabel()` names it —
  and `bracketRound()` in pairings.ts pairs it: the first stage seats the
  top N of the standings AS THEY STOOD GOING INTO THE CUT (Swiss rounds
  only, which is why `entrants()` takes a round filter) in bracket order
  (1–8, 4–5, 2–7, 3–6: a FIXED bracket, not re-seeded, because that is the
  one on the wall); each later stage is the winners of the stage before,
  a draw going to the higher seed and the form saying so. It refuses to go
  on while the stage before has an unconfirmed match, or when a hand-edited
  round no longer follows the bracket. Nothing random: Re-pair re-reads.
  The cut is set from the round it starts at ("Top 8 from here"); the Swiss
  and round-robin buttons stay off knockout rounds; the public Results tab
  tags a knockout round's heading with its stage. A round deleted from
  under the cut leaves it dangling, and the form offers Clear. Eliminated
  players simply have no match in those rounds; standings are not
  re-ordered by the bracket.
- **The form builds the field from the matches it holds.** `entrants()` in
  PairingsForm derives points and rank by running the SAME `standings()`
  the document uses over scores reconstructed from confirmed matches, so the
  generator ranks people exactly as the table shows them. History is every
  match on the pack EXCEPT the round being paired — a re-paired round must
  not count against itself.
- **`battlepack_set_pairings` writes the round in ONE transaction**: delete
  the round's matches, insert the new ones through `battlepack_set_match`
  so every rule there applies, nine pairings or none. It REFUSES when the
  round has a reported or confirmed match between two people; a BYE is not a
  result (set_match confirms one the moment it is made, at what the scheme
  says), so a round holding pairings and a bye is still unplayed and the form
  offers Re-pair. The database never runs the algorithm and stores no seed:
  Re-pair is a fresh roll by design.
- **Tiebreakers are a list on the scheme** (`tiebreakers`, optional, checked
  by `battlepack_scheme_valid` to sos | buchholz | game_points |
  game_points_diff | wins, no repeats). `schemeTiebreakers()` is the one
  reading — the scheme's list or the default, less the game-point ones when
  game points are not recorded — and it drives the sort in `standings()`,
  the columns in packBody and the ordered list in the form, so moving one
  moves the table. `TIEBREAKERS` in packs.ts is the catalogue: heading,
  label, hint.

Table labels come from the venue's `store_tables` names when the pack has a
venue (`listStoreTables`, sorted naturally so "Table 2" precedes "Table 10")
and are numbers otherwise. The round-count hint under the strip is
`suggestedRounds()` — the MCP packet's table, capped at the round robin.

## An event's STYLE is who it is for

`battlepacks.event_style` (20261205120000) — competitive, casual,
learn_to_play, campaign, hobby, hobby_competition, or null for "didn't say".
The list and labels are `EVENT_STYLES` in `packages/ui/src/lib/eventStyles.ts`,
and the database CHECK has to learn a new value before that file does.

- **It is not the Event Type.** That label already belongs to One Day /
  Multi-Day / League in Event Basics and the create flow, which is why this is
  "Event style" in the UI and `event_style` in the schema. A league can be
  casual; a one-day event can be a painting competition.
- **It is not `format` either**, which stays free text ("2000 Points, Matched
  Play"). Key Info shows `format` alone; the style sits in the hero strip
  beside the game name (`PackHero`'s `eventStyle`, both renderers), because
  it is a description of the event, not a detail of it (Chris, 2026-12-07).
- **Optional everywhere.** No tag is drawn for null, and nothing nags for one.
- It is a Select in Event Basics and step one of the create flow, saved the
  moment it changes. `battlepack_by_slug` names it in its explicit column
  list, and profile pages (`location_profile_event`) carry it on every event
  row, where it is the tag and one of the archive's filters.

## An event has a THEME: a look and a colour

Two nullable columns on `battlepacks` (20261221100000), and
[lib/themes.ts](../../packages/ui/src/lib/themes.ts) is the one reading of both.
The theme code lives in `packages/ui` (exported from `@battleplans/ui`) since
club and store pages wear themes too — see the last bullet:

- **`theme_color` is one of seven colours** (null: Battlepack Green). It is
  applied by setting the `--color-primary-*` scale on the element around the
  event, so every component inside follows with no change to any of them. The
  app's navbar sits outside that element and stays green: the theme is the
  event's. `THEME_COLORS` and the CHECK must agree, and the CHECK learns a new
  colour first. **Red is left out on purpose** — it reads as the danger colour
  (Chris, 2026-12-21); revisit before adding it.
- **`theme` names a theme by key** (null, or a key with no row: plain
  Battlepack). **Themes are ROWS** in `event_themes` (20261222100000),
  made in the **Theme Editor** — [ThemeEditorPage](src/pages/ThemeEditorPage.tsx)
  at `/app/admin/themes`, in every app's Admin Tools — and loaded by
  [lib/themeCatalogue.ts](../../packages/ui/src/lib/themeCatalogue.ts) into `themes.ts`, so
  `theme(key)` stays a synchronous lookup. Every page that themes anything
  calls `useThemeCatalogue()` so it re-renders when the rows land.
  **Battlepack is not a row**: it is the fallback, and cannot be edited.
  A theme has a name, a description, a colour (one of the seven), an
  optional texture (public URL in the `theme-textures` bucket, never
  overwritten — a new object per upload), a **scale** (× the 400px tile,
  0.25–4), a **rotation** (0–359°), its games (`event_theme_games`, by id),
  a sort order and a status.
- **Draft or Public.** Public is offered to every organiser; a draft only to
  platform admins (to try on a test event). Making a theme a draft does NOT
  take it off events using it (Chris, 2026-12-21): a draft is readable by
  anyone once an event names it (`event_theme_in_use`), and only the picker
  (`themesFor`) hides it — always keeping the pack's own current theme.
- **The texture** is drawn at 10% (`TEXTURE_OPACITY`), fading to nothing at
  the top, by an element with `TEXTURE_CLASS` and `textureLayerStyle()`.
  CSS cannot rotate a tiled background, so the element carries the opacity
  and the fade and its `::before` carries the tiles, oversized (1.42× the
  longer side) and rotated. That class lives in `packages/ui/src/index.css`
  because HQ does not load BattlePack's stylesheet. Uploads must already
  tile: the editor's `TexturePicker` shows 3×3 repeats so seams show, but
  fixes nothing.
  **Themes are white-labelled** — Grimdark Future, Grimdark Past,
  Sportsball, Galaxy at War, Steel Giants (mechs), Capes & Cowls (heroes) —
  named for the feel, never a game or its maker, with no official fonts,
  logos or art. The first six came from the licensed set in Chris's Drive;
  most of it has lighting baked in, which tiles as a grid unless the edges
  are cross-faded and the brightness evened out first.
- **A new event starts in its game's theme, else its host's.** `createPack`
  asks `startingThemeFor(gameId, [host club, venue])` — the first PUBLIC
  theme listing the game, in that theme's colour; failing that, the club's
  page theme, then the venue's (Chris, 2026-12-21: the game wins) — and
  writes it with the insert. Only creation
  does this: an existing event is never re-themed, and the organiser can
  change it straight away. No game theme and no themed host starts on
  Battlepack. A deleted theme's events show Battlepack.
- **Applied in three places, the same way**: the public page, the builder
  (everything below the navbar via `BuilderShell`'s `bodyStyle`; the texture
  behind the document only) and the board. Dialogs render on `<body>`, so the
  colour also goes into `PortalStyleContext`, which every portalled component
  reads — `Modal`, `Dropdown`, `MultiSelectDropdown`, `SearchSelect`. A native
  `Select`'s open list is the browser's and stays uncoloured.
- **Picked in the builder's Theme row** ([ThemePanel](../../packages/ui/src/components/ThemePanel.tsx)),
  a pseudo-row like Event Admins, and it is LIVE: every press saves
  optimistically, so the builder re-colours on the click. The colour is the
  shared `SwatchPicker`.
- **A club or store page has a theme too** (20261222110000 +
  20261222120000): `location_profiles.theme` / `theme_color`, returned on
  `get_location_profile`'s profile object and worn by the profile, its news
  and its pages (`ProfilePage`, `LocationNewsPage`) below the app header.
  Picked in the profile editor's **Theme** tab, the same ThemePanel with
  `subject="page"`, LIVE like the builder: each pick is saved by
  `set_location_theme` (the only writer; the location's admins or a
  platform admin) and handed to the page behind, untouched by the editor's
  Save and Cancel. **The colour means something different there:** a profile
  is shown in every app, so null is THAT app's accent and only a written
  `'green'` is green (`themeColorVars(key, { explicit: true })`); on an
  event null and green are the same. A draft theme stays readable on a page
  that uses it (`event_theme_in_use` looks at both tables), and the Theme
  Editor's delete warning counts pages as well as events
  (`event_theme_location_usage()`).

## An event's shape is TWO answers, not one

`schedule_shape` (days | periods) and `recurrence` (none | weekly | monthly),
replacing the old single `timeline` enum — which conflated them and made a
monthly weekender unrepresentable. Four rules follow from that split and are
easy to undo by accident:

- **One-day is not a shape.** It is `days` with a single segment, so growing a
  one-dayer into a two-dayer is an insert rather than a conversion. Nothing
  stores "this is a one-day event"; `timeline` still does, and is on its way
  out once the app stops reading it.
- **Repeats is not a fourth card.** It sits below the dates in Event Basics and
  in the create flow as a property OF the event, because "multi-day" and
  "repeats monthly" answer different questions. The database keeps both axes
  for that reason.
- **Only a ONE-DAY event may repeat**, which is narrower than the database
  allows and deliberately so. A league is refused outright — its periods ARE
  its schedule — and a repeating multi-day event, though expressible, asks
  several questions nobody has answered (which day anchors the series, what an
  edit to day two means for the copies). **Switching type always asks first**
  (`changeEventType` in PackEditor): the Modal names what the move costs —
  going to one-day drops every day or round past the first with everything
  scheduled, paired or scored inside it, in the danger colour; the other
  directions keep everything and say so; a repeat that has to stop is named
  too. Nothing is dropped silently, because none of it is visible from the
  tile being clicked. The three tiles are stacked, title over description.
- **The rule is written whole or not at all.** A repeating pack must name a
  weekday and an end date, so [EventBasicsForm](src/components/forms/EventBasicsForm.tsx)
  holds a half-made rule in state and saves the moment it is complete — and
  goes straight back to reading the row, so a cancelled confirmation snaps
  back. Changing the rule on a published pack emails everyone holding it, which
  is why the five columns are in `NOTIFYING_PACK_FIELDS` and why that list
  matches `battlepacks_notify_recurrence` column for column.

The segment form ([RoundsBreaksForm](src/components/forms/RoundsBreaksForm.tsx))
leads with the schedule notes, then a "Modify Rounds" / "Modify Days" Select
that chooses the one segment card shown, with "Add another round/day" and
"Add an Event" beneath that card. A Select rather than a chip strip because a
league has more rounds than a strip in the right panel can hold.

## A league dates itself

A league is a start date, a round length in whole weeks, and a sequence of
segments. The organiser controls the ORDER, the LENGTH and where the Events go
— never a round's dates. Four rules, and [leagues.ts](src/lib/leagues.ts) is
where they live:

- **Rounds are computed; Events are authored.** Rounds run end to end from the
  league's start, every one `round_length_weeks` long. The form shows a
  round's dates instead of asking for them, because an input there would be a
  second answer to a question the length and the order already settled.
- **An Event occupies the calendar.** A painting week between rounds two and
  three pushes round three later — that is what makes "week three is the break
  week" sayable at all. An Event keeps its LENGTH wherever it lands, and its
  own start only when the rounds have not already run past it: pinning it
  earlier would have it happen during a round, which is reachable just by
  changing the round length. Later is honoured, and leaves a deliberate gap.
- **Rounds are numbered among themselves.** An Event takes no number, so the
  round after a painting week is still Round 3. Everyone standing in the shop
  will call it that whatever the pack says.
- **The end date is never asked for.** It follows from the last segment through
  the envelope trigger, so adding a round, removing one, or lengthening them
  all moves it — which is why every mutation calls `syncLeagueDates`, and why
  Event Basics does too: the league's start IS day one's start.

The layout is WRITTEN to the segments rather than derived on read, because the
envelope, the public page, the calendar file and the change emails all already
read segment dates.

The create flow asks a league two numbers — how many rounds, how many weeks
each — and no start time, because players arrange their own games. A multi-day
tournament asks for a day count instead, and gives every day the same generated
timetable: three days running the same shape is the normal case, and an
organiser who wants day three different changes day three.

Three things then have to agree about what a rule MEANS, and they agree by
copying rather than by each computing the same Fridays:
[recurrence.ts](src/lib/recurrence.ts) counts weeks between MONDAYS exactly as
BattlePlan's `blockAppliesOn` and iCalendar's default `WKST=MO` do; the table
hold is ONE recurring `blocked_dates` row with the rule copied across, never an
expanded list of dates; and the RRULE takes `BYDAY` from EACH DAY'S OWN
weekday when a pack has more than one — handing both days of a weekender the
pack's whole list would repeat Saturday's timetable on Sunday too.

The create flow asks TWO questions (repeats, and until when) and derives the
rest from the start date: a series starting on a Friday repeats on Fridays, and
a monthly one starting on the second Saturday means the second Saturday. The
full rule — several weekdays, fortnightly, which week of the month — is in
Event Basics.

Live in production since 2026-08-14: `url` is `https://battlepack.app/app` and
`is_launched` is true. One Supabase project sits behind production and every
preview, so **never point `url` at a preview URL** — it repoints the app
switcher for every user in production. Reach a preview by its own URL instead.

## The marketing site

`/` and `/stores` are the public marketing pages — see
[src/marketing/CLAUDE.md](src/marketing/CLAUDE.md). The design system is
`packages/marketing`, deliberately exempt from the UI component rules at the
bottom of this file.

Two things matter from here:

- **`stores` is a reserved slug**, because `/stores` is a route this app
  serves. The list lives in `App.tsx`, `battlepack_reserved_slugs()`
  (20261211120000), the `vercel.json` rewrite, and here — all four have to
  agree. A third marketing page means all four again.
- **The site must never offer a signup**, because access is not self-serve
  (see the access rules above). Its call to action is the form on `/stores`,
  which writes a `venue_leads` row with `app = 'battlepack'`.

## Deploying to Production

Before every production deploy, bump the version in `package.json`:
- **Patch** (bug fixes, copy tweaks): `0.1.0` → `0.1.1`
- **Minor** (new features, new pages): `0.1.0` → `0.2.0`
- **Major** (breaking changes, full redesigns): `0.1.0` → `1.0.0`

The build date and version shown in the app are injected at build time from
`package.json` — no other files need updating. That injection is the
`__APP_VERSION__` / `__APP_BUILD_DATE__` `define` block in `vite.config.ts`.

**A marketing-site change is the exception and bumps nothing** — see the root
`CLAUDE.md`. The version is the app's, and a public page a signed-in user never
sees is not a release to them.

That rule arrived late: 0.43.0, 0.44.0 and 0.45.0 were all bumped for work on
`src/marketing/` and would not be bumped today. They stand rather than being
rewound, so 0.45.0 is the version the marketing site first ships under.

**After bumping the version, ask whether they want an update note** — a News & Updates entry published through Manage Updates. Ask; never write one unprompted, and never skip asking. If the change is something users must understand before carrying on, ask whether it warrants a welcome flow too. See the root `CLAUDE.md` for both.

## UI Components

- **Always use existing components first.** Before writing any UI, check `packages/ui/src/components/` and then `src/components/`, and use what's already there. Do not recreate something that exists.
- **Never create a new UI component without permission.** If a task requires a component that doesn't exist yet, stop and ask before building it.
- **Build new components from existing ones.** When a new component is approved, compose it from existing components wherever possible (e.g. use `<Button>` inside a new modal, use `<Badge>` inside a new card, etc.). Avoid reinventing primitives.
- **Always add new components to the gallery.** After any new UI component is created, add a demo section for it showing every meaningful variant and state, and put it on one of the gallery's pages — the gallery is split into sub-routes (`/gallery/editor`, `/gallery/forms`, then the shared pages) and a section on no page is not shown at all:
  - A component in `src/components/` → this app's `src/pages/ComponentGallery.tsx` (a page in `LOCAL_PAGES`).
  - A component in `packages/ui/src/components/` → `packages/ui/src/gallery/SharedSections.tsx` (a page in `SHARED_GALLERY_PAGES`), which every app's gallery renders.
- **Decide where a component lives before building it.** If two apps would both use it, it belongs in `packages/ui`, not in one app's `src/components/`.

The gallery is at [`/gallery`](src/pages/ComponentGallery.tsx) — a public route,
outside the protected subtree, because HQ owns one copy of the public routes.
It renders `<SharedGallerySections appName="BattlePack" />` above this app's own
sections. The three-column editor chrome (`BuilderShell` / `ListPanel` /
`EditorPanel`) is shared, so those demos live in the shared sections.

`NewPackModal` is the one local component with no demo. It is also the hardest
to fake, being a three-step flow that writes on finish — the honest version needs
injectable writes the way `SectionForm` takes `save`.

The list-editor demos each render the EDITOR and the document's own rendering
side by side, over an in-memory store. Keep that shape: it is what makes the
storage shape legible — that a checklist keeps text and URL apart so the whole
phrase can be a link, and that an FAQ keeps pairs so the document can collapse
them. A demo of the editor alone would show none of it.
