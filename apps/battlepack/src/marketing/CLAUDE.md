# BattlePack Marketing — Claude Instructions

This directory is the public marketing site: `battlepack.app` and
`battlepack.app/stores`.

**Read [`packages/marketing/CLAUDE.md`](../../../../packages/marketing/CLAUDE.md)
first.** It owns the design system, the token rules, the colour rules and the
exemption from this app's component rules — none of which are repeated here.
What follows is only what's true of BattlePack's site specifically.

## Two readers, two pages

- **`/` is for organisers.** A tournament organiser, a league runner, a club
  night host. Their problem is admin: writing the same event into a Facebook
  post, a Discord pin and a spreadsheet, then answering "what time is round 3"
  forty times.
- **`/stores` is for the venue.** Their problem is the shop: what fills the
  floor, who can keep it up to date, and what it does to the table diary.

**Attendees never see either page.** They arrive at `battlepack.app/<slug>` from
a link somebody sent them. That single fact settles most of the copy — nothing
here has to explain what a Battlepack is to a player, so everything can be about
what the organiser or the shop gets out of it.

## `/stores` reserved the word "stores"

A published pack lives at the root, so the app's routes share a namespace with
every slug an organiser might claim. Adding `/stores` made that word permanently
unavailable, and **the list now lives in four places that all have to agree**:

1. [`App.tsx`](../App.tsx) — the route
2. `battlepack_reserved_slugs()` — `20261211120000_battlepack_marketing.sql`
3. [`vercel.json`](../../vercel.json) — the rewrite, which must NOT send this
   path to the social-preview function. Miss this one and `/stores` is served
   `api/og.ts` instead of the app.
4. [`CLAUDE.md`](../../CLAUDE.md) — where the rule is written down

**Adding a third marketing page means all four again.** The migration that
reserved `stores` guards against reserving a word something already answers to
— a published pack's slug AND a store or club's `locations.slug`, because
`useBareLocation` sends an unclaimed root word to a venue. Copy both halves of
that `DO $$ … $$` block: taking a published URL away from everyone holding the
link is the one mistake here that can't be undone.

## The CTA is not a signup, and must never become one

Running events on BattlePack is **not self-serve**. Anybody can sign in, but
only platform admins, people named by one, and the admins and organisers of a
venue it has been switched on for can create an event (see
[the app's CLAUDE.md](../../CLAUDE.md)). A "create your free account" button
would give an organiser an app with no way to create anything.

So the nav button, both hero primaries and the closing CTA all point at
`/stores#get-battlepack`, and the actual conversion is `StoreSignupForm`. If a
future task asks to "add a signup", the answer is that the signup is the form,
unless the access model has changed.

## No pricing claim

BattlePlan's venue page says "completely free for stores and clubs". This site
deliberately does **not** say anything equivalent, because nothing has been
decided. The note under both heroes says how it actually works — "switched on
venue by venue" — which is true and is also the honest answer to the question a
reader is really asking. Don't fill that gap with a guess.

## The copy tracks the product, and it has drifted once already

This page was first written against **0.11**, when BattlePack was a document
builder: write the event down, share a link, email people when it moves. By
**0.42** it took the sign-ups, held a waitlist, paired the rounds with Swiss and
kept the score — and the page still said "write it down once" and nothing else.
It was rewritten wholesale rather than patched, because the SHAPE was wrong:
the page now follows the shape of running an event (write it, fill it, pair it,
score it) rather than the shape of writing one down.

So: **every claim here is checked against [the app's CLAUDE.md](../../CLAUDE.md)
before it is written, and the page is re-read whenever a release changes what
the app does.** A marketing page is the easiest place in the repo to say
something the app does not do, and the hardest place to notice it.

## The two claims to keep honest

- **The BattlePlan integration is conditional.** Publishing a pack really does
  hold the venue's tables and unpublishing really does release them, but only for
  venues running their bookings on BattlePlan. The `/stores` copy and its FAQ
  both say so. Don't let a later edit shorten that into "it manages your tables".
- **Every event on this site is invented.** Burrow Games is the fixture venue
  BattlePlan's screenshots use; the Autumn Open, the escalation league and the
  prices are made up. A real organiser's event on a marketing page is somebody's
  actual Saturday, and the prices stop being true the moment they change.

## The nine demos, and who they are about

Every frame on both pages is a clickable example, the two heroes included.
That was asked for directly — the content sections on 2026-12-11, the heroes
on 2026-12-12 — and is now the standard: a frame that makes a claim about what
happens NEXT gets a demo, because a still picture cannot make that claim.
**`AppMock` no longer appears on either page.** It is still the right
placeholder for a new frame, but a frame that ships with one is unfinished.

| Page | Frame | Demo | Venue |
|---|---|---|---|
| `/` | **Hero** | `EditorDemo` | Burrow Games |
| `/` | The pack | `PackDemo` | Burrow Games |
| `/` | Sign-ups | `RosterDemo` | Mini Myths |
| `/` | Rounds and results | `PairingsDemo` | — |
| `/` | Leagues | `LeagueDemo` | — |
| `/stores` | **Hero** | `VenueDemo` | Burrow Games |
| `/stores` | Your calendar | `EventsDemo` | Burrow Games |
| `/stores` | Your shopfront | `ProfileDemo` | Mini Myths |
| `/stores` | With BattlePlan | `HoldTablesDemo` | Burrow Games |

**A hero demo shows the SCREEN; a section demo shows what the screen makes.**
That is how the two heroes avoid repeating the sections under them. `/`'s hero
is the three-column editor — the one screen all three lines of the headline
happen in, and the only demo of it anywhere — and the published pack it
produces is the section directly below. `/stores`' hero is the venue picker in
the navbar, because "every event you run, in one place" is a claim about the
picker.

**`VenueDemo` and `EventsDemo` are the same screen on different axes, and both
are wanted.** VenueDemo moves between VENUES (two branches, plus Your Profile);
EventsDemo moves between PERIODS at one venue (upcoming, past, drafts).
Collapsing them loses either the multi-venue claim or the drafts-and-archive
one. The family resemblance is honest: in the app it is one list with two
controls.

A hero demo renders `mk-frame mk-frame-hero` itself rather than taking the
frame from `<Hero>`, because `Hero`'s `demo` slot replaces the whole
`ScreenshotFrame`. A demo that forgets `mk-frame-hero` loses the wider
underglow and reads as a section frame that has floated too high.

**Burrow Games is the STORE and Mini Myths is the CLUB.** Keep it that way: the
product distinguishes the two (a club may hold no venue at all, and only a shop
has a table diary), so the demos should too. A table diary belongs to Burrow; a
club night with a waitlist and a club's own pages belong to Mini Myths.

**Mini Myths Clubhouse is a REAL club** — it is one of the four logos on
BattlePlan's hero strip. Burrow Games is an invented fixture. So the events,
news, pages and people shown against Mini Myths are invented but attributed to
a real organisation, which is a thing to be careful with: no prices, no
promises, nothing it would have to honour or correct. If that ever stops being
acceptable, the name is a constant in two files.

They are **replicas, not photographs** — hand-built markup that looks like the
app and responds to a click. A screenshot can't drift and these can: if
`PackDocument` or `RosterPanel` gets restyled, nothing here fails and nothing
tells you.

**Two of them re-state real arithmetic, and both do it deliberately rather than
importing it.** Importing `lib/leagues.ts` or `lib/pairings.ts` would drag the
pack types, the entrant shape and eventually the Supabase client onto a public
marketing page. The cost is that a change to either module is a change to its
demo as well — and the real ones have tests, which is the right way round.

`LeagueDemo` keeps three rules from `lib/leagues.ts`:

- Rounds run end to end from the league's start, every one the same length.
- An Event **occupies** the calendar. Everything after it starts later.
- Rounds are numbered among themselves; an Event takes no number.

`PairingsDemo` keeps five from `lib/pairings.ts`, and copies `mulberry32`
exactly — a different PRNG would give different pairings for the same seed,
which would make it a lookalike rather than a replica:

- Round 1 is random, the bye included.
- Later rounds pair **within score groups**, at random inside the group.
- The lowest-ranked player of an odd group goes last, and floats down.
- Nobody plays the same opponent twice; the search backtracks and widens.
- The bye goes to the lowest-ranked player who has not had one.

What it leaves out: the rematch fallback, the search budget, the round robin
and the progression cut. A seven-player field over three rounds cannot reach
any of them.

Two things about it worth knowing before you change it. **It invents its
results**, because standings that don't move demonstrate nothing — and the
footer strip says so in as many words, because a demo that rolls dice must not
imply the app does; in the app a player reports and the organiser confirms.
And **the "floated down" badge is seed-dependent**: it renders only when a
score group is odd, which the current seed does not produce inside three
rounds. It is correct, and it is not on screen. Don't delete it as dead.

`RosterDemo` keeps the rules that make a waitlist a waitlist: going is what
every count means, the waitlist promotes itself on a drop (earliest first), a
drop is a FLAG and stays on the list, `added_by` tells the two ways in apart,
and **the organiser's own add ignores the cap** — which is why "+ Walk-in"
reads `7 of 6 going` and why the note says why. A counter that looks broken and
isn't has to explain itself.

Its field is six with three waiting, and its frame has NO fixed aspect, both on
purpose. At twelve the waitlist sat below the fold and the one thing the demo
exists to show was the one thing you could not see; and it uses its own
`.mk-roster-list` rather than `.mk-demo-list`, whose scroll-and-fade is right
for a long list nobody needs to finish and wrong for this one.

`ProfileDemo` keeps the navigation rule — a profile and its public pages share
ONE nav, in `sort_order` — and the state people get wrong: **Hidden is
published and not listed**, so Committee Notes is reachable by link and absent
from the tabs. Its frame DOES have a fixed aspect, the opposite call from
RosterDemo and for the opposite reason: four tabs of different lengths would
otherwise resize the frame on every click.

`EditorDemo` keeps the rule that looks most like a bug: **Host & Location has
no document section of its own**, so selecting it lights the Key Info card
instead. Both renderers skip that key and point Key Info's tap at it, and a
demo that gave it a section would be inventing one. It also keeps Publish and
Who can edit below a divider, because they are pseudo-rows (`PUBLISH_KEY`,
`ADMINS_KEY`) rather than registry categories, and it leaves the FAQ
deliberately half-answered so the nav has something for the publish check to
catch. Its form fields are display-only: a text box on a marketing page invites
typing, and then the document would have to update or be caught not updating.

`VenueDemo` keeps the two things the picker is for. **Your Profile reads past
RLS** (`my_battlepacks()`), which is why its last two rows are at a club this
login does not administer — somebody merely going to an event cannot see its
row, so those rows could not exist otherwise. And **each row in that view
carries its reason as a second badge**, which also decides where it opens: the
editor for organising and event admin, the public page for going and
waitlisted. The two shops are both Burrow Games branches on purpose — the
picker is the venues you administer, and putting Mini Myths in it would say an
invented organiser runs a real club.

`HoldTablesDemo` keeps the one that matters on that page: a block is
**day-granular**, so a held table is gone for the whole day and there is no
timeslot dimension to draw. The recurring rule (one row with the rule copied
across) and the league rule (a league holds nothing) are in its footer strip
rather than in the interaction — they are facts about the model that a
three-day event cannot show.

## Outstanding before launch

- **Real screenshots, if they are ever wanted.** There are none, and no
  placeholders either — every frame is a replica. Captures would need a
  fixture venue with invented events, the way `tools/screenshots` builds
  Burrow Games for BattlePlan, and that script has no BattlePack profile yet.
  Worth weighing against what a replica buys: a screenshot cannot be clicked,
  and every one of these nine frames exists to be clicked.
- **Prerendering**, as for every marketing route in the suite. Note that
  `api/og.ts` deliberately does not serve these paths: `vercel.json` excludes
  `stores` and the root was never rewritten, so both pages arrive as the bare
  SPA shell with no tags.
- **A proof strip.** Neither hero has one. BattlePlan's carries venue logos
  because a player's first question is "is my shop on this?"; an organiser's is
  "will this save me an evening", which a logo wall doesn't answer. It goes in
  when there are events worth naming.
