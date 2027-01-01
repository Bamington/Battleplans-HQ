# Battleplans HQ — Claude Instructions

Rules that apply across the whole monorepo. Each app also has its own
`apps/<app>/CLAUDE.md` for things specific to it — including its version number.

## Welcome flows — announcing changes and onboarding users

Every app mounts one `<WelcomeModal>`, and what it shows is a **welcome flow**
passed in by that app. This is the standard way to say something to every user
on sign-in, and the standard way to collect a profile detail we now need.

A flow is defined in `packages/ui/src/components/WelcomeModal.tsx` as:

```ts
{
  key: 'battleplan-venue-regions',   // permanent, never reused
  steps: [{ title, body, cta }, …],  // ALWAYS at least one
  fields?: { username: true, … },    // OPTIONAL second half
}
```

**Always at least one intro step. The form step is optional.** That gives two
shapes, and both are legitimate:

| Shape | Use it for |
|---|---|
| `steps` only | An announcement. Explains a change, asks for nothing, records that it was read. |
| `steps` + `fields` | Onboarding. Explains *why*, then collects it. |

### The form asks only for what's missing

`fields` declares what a flow **may** ask for. What any given user sees is that
list narrowed to what their profile hasn't got — so someone who already has a
name and a home venue, meeting a flow about locations, gets a country and a
postcode and nothing else. A user who has everything gets no form step at all,
and the flow ends on its last intro step.

This is why **the intro copy and the form must agree**. If the copy says "add
your country and postcode", the form must not also demand a display name and a
preferred venue — asking for more than the intro promised reads as a bait and
switch. Write the copy for what the flow actually collects.

### Where flows live

- Used by more than one app → `packages/ui/src/lib/welcomeFlows.ts`
- Used by one app → that app's `src/welcomeFlows.tsx`

Never define a flow inline in `App.tsx`. Copy that every user is forced to read
belongs in one reviewable place, not buried in a route tree.

### Rules for keys

`key` is written to `user_profiles.seen_welcome_flows` when the flow finishes,
and it is the only thing deciding whether a user has already been through it.

- **Never reuse a key** for new copy. Everyone who finished the old flow would
  silently never see the new wording.
- **Never change an existing key** unless you intend to re-show that flow to
  every user, including people who already read it.
- **A new announcement gets a new flow with a new key.** Leave the old flow
  definition in place as a record of what was said — nothing renders a flow that
  isn't mounted.
- Copy under an existing key may be *corrected* (a typo, a wrong link). It may
  not be *repurposed* into a different message.

### Before adding a flow, check it is worth blocking for

The modal is blocking — no close button, and the backdrop doesn't dismiss it.
That is the right weight for "we need your postcode before venues make sense",
and the wrong weight for "here is what shipped this week". Routine release notes
belong in **News & Updates** (`UpdateModal`), which the user opens when they
choose to. Use a welcome flow when the change alters something the user must
understand to keep using the app, or when we need data back from them.

## Version changes

Each app's `CLAUDE.md` carries the rule for bumping its `package.json` version
before a production deploy.

### A marketing-site change does not bump the app version

**The version is the APP's.** It is injected into the build, shown to signed-in
users in the app, and it is what a News & Updates entry is written against. A
public marketing page is not something those users ever see, so shipping one is
not a release to them and must not look like one (Chris, 2026-12-12).

So a change confined to any of these bumps nothing:

- `apps/<app>/src/marketing/`
- `packages/marketing/`
- the marketing routes in an app's `App.tsx` and the rewrites in its
  `vercel.json` that exist to serve them

It follows that **there is nothing to ask about an update note either** — that
question is triggered by a bump, and there is no bump. A marketing change
simply rides out with whatever version the next app change sets.

A change that touches BOTH the app and its marketing site is an app change:
bump it, and ask about the note as usual.

**Whenever you bump a version, ask whether they want an accompanying update
note** — a News & Updates entry, published through Manage Updates and shown via
`UpdateModal`. Ask; do not assume either way, and do not write one unprompted.
If the change is one users must understand before carrying on, ask whether it
warrants a welcome flow instead of (or as well as) an update note.

**A note that only concerns stores and clubs goes only to them.** Tick "Only for
stores and clubs" in Manage Updates (`updates.audience = 'location_admins'`):
the read policy then shows it to admins of a location and nobody else.

## The games catalogue

One `games` table serves every app, and `supported` is the platform-wide
flag: a supported game is offered to everybody; an unsupported one is visible
only to whoever added it (`created_by`), in their own things. BattleCards'
`battlecards_status` and access levels are a different axis — content
readiness for card building — and say nothing about whether a game is real.

- **Game Systems is the admin's own way in** (`GameSystemsPage`, at
  `/app/admin/game-systems`, every app): rename a game, change its art, add
  one, delete one, through `admin_list_games`, `admin_add_game`,
  `admin_update_game` and `admin_delete_game`. A game added there with both
  pieces of art goes straight through `promote_game`; without, it waits in
  Review Games.
- **A used game is never just deleted.** `admin_delete_game` refuses while
  events, battles, bookings, models or boxes name it, unless told which
  supported game takes them all. It always refuses a game with BattleCards
  content, and `other`, which the apps look for by slug. A new table with a
  `game_id` has to be added to its lists and to `admin_list_games`.
- **Everyone else inserts a game one way**: `battlepack_add_game`, from
  BattlePack's create flow and BattleBench's GamePicker when a search matches
  nothing. Event creators and anyone who can open BattleBench may call it. `games` has no
  INSERT policy for anyone, including admins. New games land unsupported.
- **A game becomes supported through Review Games** (`ReviewGamesPage` in
  `packages/ui`, at `/app/admin/review-games` in every app) or by being
  added complete in Game Systems, and nowhere else by hand. Four prerequisites, read off the 75 games that already were
  supported: a chosen name, a square icon, a wide banner, and a decision about
  venue tables (`enabled_battleplan`). `promote_game` takes the name and the
  tables answer as arguments so neither can be skipped, and a trigger refuses
  `supported = true` on a row without both pieces of art — so an admin
  flipping the flag from a SQL console is refused too.
- **Artwork is bundled OR uploaded, and an upload wins.** The curated set lives
  in `packages/ui/src/assets/games/`, keyed by slug. A reviewed game's art is
  uploaded to the public `game-art` bucket and its URL written to
  `games.icon` / `games.image` — URLs, not object keys, because the public
  pack page, the social-preview function and `game_catalogue` already read
  them as URLs. `useGameArtCatalogue()` at each app's root registers those
  rows into `GAME_ICONS` / `GAME_BANNERS`, so readers never know which kind
  they got; clearing the column puts the bundled file back. Public pages register the one game they show from their own read.
- **A duplicate is merged, never promoted.** Review Games suggests supported
  games with similar names; the admin must tick "this is a different game" or
  pick one and merge. `merge_game` repoints events, battles, bookings, models,
  boxes and box contents, deletes the duplicate, and REFUSES if any BattleCards
  content (cards, decks, rules…) names it — that is authored against a game
  and cannot be re-pointed by fiat. Only an unsupported game can be merged
  away, and only into a supported one.
- **Read `game_catalogue`, not `games`, outside BattleCards.** `games` shows a
  non-admin only what BattleCards has published, so it looks right to an admin
  and is nearly empty for everyone else.
- **The slug never changes.** It keys the bundled art and the add-game
  de-duplication; a corrected name keeps the slug it arrived with, exactly as
  `ryg` is "Repent Ye Foolish Gods".
- **A game may name a default scoring ruleset** (`games.default_ruleset_id`
  → `scoring_rulesets`), the scheme BattlePack offers first for events in
  that game. Set it through **Game Scoring** (`GameScoringPage` in
  `packages/ui`, at `/app/admin/game-scoring`) and its RPC
  `set_game_default_ruleset`; the rulesets themselves are rows edited by SQL
  for now. See `apps/battlepack/CLAUDE.md` for how the editor reads them.

## Who can open an app

**Opening BattlePack is not creating in it.** Everybody can open it, to see the
events they are going to; `can_create_battlepacks()` says who may create one, and
a Testing or `location_apps` row for BattlePack now means that. See
`apps/battlepack/CLAUDE.md`.

`my_platform_apps()` is the one gate, and it has four ways in: a platform
admin opens everything; a profile role (`user` / `beta_tester`) opens what
`platform_app_roles` grants it; a **named tester** opens the app named in
`platform_app_testers` (20261207110000); and a venue admin or organiser opens
an app their venue has switched on in `location_apps`. The tester row is the
per-person, per-app one — "these three are trying BattleCards, those two
BattlePack" — and it is ADDITIVE to the role: the Beta Tester role still means
what the grant table says. Set it from **Manage Users** (the Testing
multi-select in Edit User, `admin_set_user_test_apps`); `admin_list_users`
returns it as `test_apps`. Admin "view as" does not touch it, like the venue
branches: it is about who you are, not what you are acting as.

**Use Test Account** (the user menu, admins only) is not "view as": it signs the
admin in to a dummy account with its own data, one per admin, made on first use.
The `test-account` Edge Function can only open an account it created itself and
recorded in `test_accounts`; **never add a way to name another account to it**.
Opening real people's accounts is a separate decision nobody has made.

## Admin Tools

The same list in every app (`ADMIN_TOOLS` in `packages/ui`'s `AdminToolsPage`).

- **A tool that edits platform data is shared**: a page in
  `packages/ui/src/pages`, with its route in `adminRoutes()`, which every app
  mounts once. Add it there and to `ADMIN_TOOLS`, never to one app's `App.tsx`.
- **A tool built on one app's own code stays in that app** (Card Games, Card
  Packs, Paint Packs, Box Contents, Theme Editor). It is still listed everywhere: give its
  entry an `app` and the hub takes the admin across.
- **Two tools never share a name.** BattlePlan's and BattleCards' old Manage
  Games are now Bookable Games and Card Games.
- **Allow Stripe Payments** in Manage Locations is `locations.payments_enabled`.

## Database migrations

One Supabase database sits behind production **and** every preview deploy.

- Only ever apply **backward-compatible** migrations ahead of a production
  deploy: additive columns, new tables, nullable fields with defaults. Never
  drop or rename a column the deployed build still reads.
- Run `supabase migration list --linked` before `db push` — concurrent sessions
  collide on timestamps and the push silently no-ops.
- `user_profiles` grants `UPDATE` **per column**. A new column the client needs
  to write requires an explicit
  `grant update (col) on public.user_profiles to authenticated;` or saves fail
  with a permission error rather than a validation one.

## What a store or club writes: location content

A store or club writes things for its `/@name` profile: news posts, and
free-standing pages (hobby standards, game aids, how to find us). Both are the
SAME thing underneath — a title, a markdown body, an optional cover and a
draft/published switch owned by one location.

- **One table, `location_content`, with a `kind`** (`post` | `page`). A third
  sort of writing is a third kind, not a second table.
- **A post is dated; a page is ordered.** Posts list newest first. Pages list
  by `sort_order`, which only `move_location_content` changes (Up and Down
  in the manager), and show no date.
- **A page is Draft, Hidden or Public; a post is a draft or published.** Two
  switches, not a status: `published` is "may this be read" and every single
  read, link preview and event link asks only that; `listed` (20261211100000)
  is "does the profile link it" and only the list (`get_location_posts`)
  asks it. Hidden is published and not listed. `contentStatus()` in
  `lib/locationContent.ts` is the one reading.
- **A profile and its pages share one navigation**, `LocationProfileNav`:
  Home, then every Public page, sticky under the app header. Its identity bar
  (logo, name, actions) opens on the profile once the profile card has
  scrolled away and is always open on a page. Below `md` the links are one
  dropdown. No public pages, no navigation on the profile.
- **A page written under headings gets a table of contents** (h1 to h3, two
  or more), built in `LocationNewsPage` from the rendered headings, which is
  also what gives them their `#section` ids.
- **The slug is made from the title on first save and never changes.** It is
  the address people shared. Renaming a post keeps its link.
- **There are no write policies.** `save_location_content` and
  `delete_location_content` are the only way in; the table is readable only by
  the location's admins (for the manager's list).
- **Public reads follow the profile.** `get_location_posts` and
  `get_location_post` answer exactly when `location_profile_viewable` does, so
  a private or test club's news is as hidden as its page. A draft comes back
  only to the location's admins — that is the preview.
- **The pieces are `kind`-agnostic and shared** (`packages/ui`):
  `lib/locationContent.ts`, `ManageLocationContent` (the admin's list),
  `LocationContentEditor` (the form) and `LocationNewsPage` (the index and one
  post). Pass `kind`, `title` and `noun` rather than forking them.
- **Addresses:** `/@name/news`, `/@name/news/<slug>` and, for a page,
  `/@name/<slug>`. All are routed in every app beside `/:profile`
  (BattlePack: `/:slug/…`) and rewritten in every `vercel.json` to
  `api/profile-og` for the link preview. A new address needs both, in all of
  them.
- **The "@" is optional when typing, never when linking.** `/mini-myths`
  lands on `/@mini-myths` (and `/mini-myths/news`, `/mini-myths/<page>`
  on theirs): `useBareLocation` in `lib/locationContent.ts`, asked by
  each app's catch-all only about a word no route claimed — and in
  BattlePack only after the word turned out not to be an event's address,
  so an event's slug always wins. Stores and clubs only; a player is
  `/@handle` and nothing else. The "@" address stays the one we link,
  preview and mark canonical. Each `vercel.json` sends a bare root name to
  `api/profile-og?bare=1` for the link preview, with that app's own
  top-level routes listed as exceptions — **a new top-level route has to be
  added to that list**, or it is served the preview function's copy of the
  shell (harmless, but an extra lookup). BattlePack has no such rule: its
  root belongs to events.
- **A page's slug shares `/@name/` with everything else we put there.**
  `save_location_content` holds a `reserved` list (`news`, `events`,
  `photos`…) that a page's slug steps around. Before adding a new address
  under a profile, check the word is on that list — and if it isn't, check no
  page already has it.
- **A post or page may attach PDFs**, kept in the public `location-files`
  bucket under `<location id>/` (PDF only, 10 MB — checked in the editor by
  `locationFileProblem`, enforced by the bucket). Nothing uploads before
  Save: the editor links a chosen file at a placeholder address and the save
  uploads each one still in the text. A file is never overwritten, because its
  address has been shared; removing the link does not delete the file.
- **Admins reach it through the profile editor** (`EditLocationProfileModal`,
  `packages/ui`): pages are its Pages tab, news is Manage News in the
  user menu. The editor opens from "Manage club / store" in the header of the
  profile and its pages, in every app, and from Edit Store/Club Profile in
  every app's user menu while one is picked in the Viewing selector (the
  `venue` prop on the shared `Navbar`). Where payments are allowed it also has
  a Payments tab, where an admin joins the location to its own Stripe account. House Rules / Code of Conduct are no longer edited
  or shown — a club writes them as a page; the columns remain, untouched.
- **A profile can wear an event theme** (colour + background, from
  BattlePack's Theme Editor), on the profile, its news and its pages. Set in
  the editor's Theme tab, live. See "An event has a THEME" in
  `apps/battlepack/CLAUDE.md`.
- **Where We Play is exactly the club's Venues tab** (20261211110000). A
  store's Clubs That Play Here still adds clubs that ran events there.

## Error messages

Nothing a user reads may mention a relation, a constraint, a column or a status
code. **Every error that reaches the screen goes through `friendlyError()`**
(`packages/ui/src/lib/errors.ts`, exported from `@battleplans/ui`):

```ts
if (error) { setError(friendlyError(error, 'Couldn’t save your changes.')); return; }
catch (e)  { setError(friendlyError(e, 'Couldn’t load your packs.')); }
```

- **Never show `error.message` directly** — not from Supabase, not from a
  `catch`. The helper passes through messages written for people (ours, and
  Supabase Auth's), translates the technical ones it recognises, and swaps the
  rest for the fallback, logging the original to the console.
- **Write the fallback for the action that failed** — "Couldn’t save the
  score.", not "Error".
- **A database function's `raise exception` message IS user-facing copy.** It
  passes through untouched, so write it as a sentence to a person and keep
  table and column names out of it.
- **A limit the database enforces is enforced in the form first**, with the
  count on screen (see About and the rules editor in
  `EditLocationProfileModal`). The constraint is the backstop; hitting it
  should never be how someone finds out.
- **A new constraint worth its own sentence** gets an entry in
  `CONSTRAINT_MESSAGES`. One named in the house style (`…_len`, a unique
  `…_handle_key`) already reads sensibly without one.
- Its tests are in `apps/battlepack/src/lib/errors.test.ts` — the one app with
  a test runner. Change the helper, change a test.

## UI components

- **Use existing components first.** Check `packages/ui/src/components/`, then
  the app's own `src/components/`, before writing any UI.
- **Never create a new UI component without asking.** If a task needs one that
  doesn't exist, stop and ask first.
- **Extending an existing component beats adding a near-duplicate.** If the only
  thing stopping a component from fitting is a missing prop, add the prop.
- **Compose from existing components** — `<Button>` inside a new modal, and so
  on. Don't reinvent primitives.
- **Decide where it lives before building it.** Two apps would use it →
  `packages/ui`. One app → that app's `src/components/`.
- **Always add new components to the gallery**, with every meaningful variant
  and state, on one of the gallery's PAGES — the gallery is split into
  sub-routes (`/gallery/<page>`) and a section on no page is not shown:
  - `packages/ui/src/components/` → `packages/ui/src/gallery/SharedSections.tsx`
    (a page in `SHARED_GALLERY_PAGES`)
  - an app's `src/components/` → that app's `ComponentGallery.tsx` (a page in
    `LOCAL_PAGES`)

## Deploying

Never merge to `main` or deploy to production without explicit approval.
