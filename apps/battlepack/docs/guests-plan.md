# Walk-ins — plan before execution

Status: **built 2026-12-06 (BattlePack 0.38.0).** Written the same day, after
the board (0.37.0) and before seat swaps. Migrations `20261206120000_walk_ins`
and `20261206130000_guests_read_by_participants` are applied. Chris's brief: *"a BattlePack event will have players
that aren't users — randoms who show up on the day unregistered, or a
TO/Gumby filling in a spot. An organiser must be able to add them to
pairings/standings, manipulate their details (factions, teams, results), and
if a walk-in turns out to be a real user, assign them to that username."*

## 1. What it is

A **guest** is a player in ONE event who has no account: a name the organiser
typed. They sit on the roster, get paired, get scored, pick up a faction and a
side, drop out and are removed exactly as a user does — by the organiser,
because a guest has no session to do any of it from. Later, if they sign up,
the organiser points the guest at their username and everything they did
becomes that user's: the guest row is gone and the results stay.

It is NOT a second kind of participant. It is a participant whose key happens
not to be a user's id. That sentence is the whole design.

## 2. Why the schema makes this cheap

`battlepack_scores` and `battlepack_matches` do not reference users. They
reference `battlepack_participants (pack_id, user_id)`. Only the participants
table points at `auth.users`. So a guest needs ONE row in participants and
every round, pairing, standing, tiebreaker, cap count and drop-out rule holds
without a change. The work is the key's foreign key, the eight places that
join `user_profiles` for a handle, and the roster panel.

## 3. Schema

One migration, additive, backward-compatible with the deployed build.

- **`battlepack_guests`**: `id uuid pk default gen_random_uuid()`, `pack_id`
  (→ battlepacks, cascade), `name text` (1–40 chars, trimmed), `created_by`
  (→ auth.users, set null), `created_at`. Unique on `(pack_id, lower(name))`:
  two Daves in one event is two names the organiser must tell apart, because
  the public read keys standings by the label. RLS: editors read; no write
  policies — functions only, like everything else here.
- **`battlepack_participants.user_id` loses its foreign key to `auth.users`**
  and gains a trigger check: the id is a row in `auth.users` OR a row in
  `battlepack_guests` for the same pack. The column keeps its name — renaming
  it is a breaking migration across prod and every preview — and gets a
  comment: *"the participant's key: a user's id, or a guest's id
  (battlepack_guests). Scores and matches reference this pair, so a guest is
  scored and paired like anyone."*
- **What the lost foreign key used to do** was cascade a deleted account out
  of every roster. Replace it: an AFTER DELETE trigger on `user_profiles`
  (which `auth.users` cascades to) deletes that user's participant rows. And
  the reverse for guests: an AFTER DELETE trigger on participants deletes
  the guest row when the key was a guest, so removing a walk-in from the
  roster is still the one DELETE the policy already allows.
- **Guest names must not collide with handles.** The add function refuses a
  name whose lower-case form is an existing handle: handles are the keys
  readers' standings are built on, and `@dave` and `dave` would be one row.

## 4. Functions

- **`battlepack_add_guest(pack, name)` → uuid.** Editor only. Inserts the
  guest and their participant row with `added_by = auth.uid()`, going (never
  waitlisted: somebody the organiser adds by hand always goes straight in —
  the rule `battlepack_add_participant` already follows). Returns the key.
- **`battlepack_rename_guest(pack, guest, name)`.** Editor only; the same
  uniqueness and no-handle checks.
- **`battlepack_assign_guest(pack, guest, target_handle)`.** Editor only.
  The target must exist. Two cases:
  - *Not on the roster:* insert a participant row for the user carrying the
    guest's `joined_at`, `added_by`, faction, team, `waitlisted`, `dropped_at`;
    re-point the guest's scores and both match seats to it; delete the guest's
    participant row (which deletes the guest). One transaction; the standings
    are identical before and after except for the label.
  - *Already on the roster* (they signed themselves up AFTER playing round
    one as a walk-in — the realistic case): MERGE. Refuse if both rows have
    a score or a match in the same round, or ever played each other —
    "@dave already has a result in Round 2. Remove one of them first." —
    otherwise move the guest's scores and matches onto the user's row, keep
    the user's faction and team where set and take the guest's where not, keep
    the earlier `joined_at`, and delete the guest. A player cannot be in two
    matches in one round; the merge refuses rather than lets that happen.
- **Nothing new for factions, teams, results, drop, waitlist, remove.**
  `battlepack_set_participant`, `set_score`, `set_match`, `set_pairings`,
  `set_dropped`, `set_waitlisted` and the DELETE policy all key on
  `(pack_id, user_id)` and check the editor, so a guest key goes straight
  through. `set_dropped`'s self-service branch and `report_score` /
  `report_match` / `arrange_match` / `join` / `set_choice` run as the signed-in
  user and can never name a guest, which is correct.
- **The eight handle joins become a coalesce** — `coalesce(up.handle, g.name)`
  with a `left join` each side — and a `guest` flag where the reader can act
  on it:
  - `battlepack_roster`: adds `guest boolean`; `handle` carries the name.
  - `battlepack_opponents`: adds `guest boolean`; a user may arrange a league
    match against a walk-in (decision below).
  - `battlepack_matches_json`, `battlepack_scores_json`, `battlepack_teams_json`
    (members), and `by_slug`'s `dropped`: the label is the name. `by_slug`
    adds **`guests: string[]`** — the labels that are names, not handles — so
    the public page and the board can draw them without the `@`.

## 5. Client

- **`Participant.guest: boolean`**, `handle` holding the name for a guest.
  `PublicPack.guests?: string[]`. One helper, `playerLabel(handle, guest)` →
  `@handle` or the name, used by the eleven places that render `@{…}` today
  (RosterPanel 3, packBody 4, PairingsForm 4, ScoringForm 1, PackBoard 3,
  PublicPack 1, EventAdminsPanel 1 — the last never sees a guest).
- **RosterPanel:** beside "Add by username", **"Add a walk-in"** — a name
  field with the sentence *"Shows on the standings and pairings as typed,
  wherever readers can see them."* A guest row shows the name with a small
  **Walk-in** tag, no avatar, and two more actions in its menu: **Rename**
  and **Link to a username** — a `<Sheet>` with the handle picker and the
  merge wording when the user is already on the roster. Faction, team,
  drop, waitlist and remove are the existing controls, unchanged.
- **PairingsForm, ScoringForm:** the roster they read already carries the
  flag; they render the label and nothing else changes. The seat pickers list
  guests because the roster does.
- **PublicPack / packBody / PackBoard:** labels through the helper; the
  `guests` list decides the `@`. "Your matches" shows a walk-in opponent by
  name.
- **Gallery:** the Registration demo gains a guest (`u7 Dave W.`), the
  Pairings demo a guest in a match, so the tag and the plain label are on
  record.
- **No new shared component.** The sheet, the input and the tag exist.

## 6. Rules worth writing down

- **A guest is per event.** The same regular at three club nights is three
  guests until they sign up, at which point the organiser links each. A
  venue-level "regulars" list is a later feature, if ever.
- **A guest's name is public wherever a handle is.** It appears only where
  handles appear — matches, scores, team members, dropped — all behind
  `scores_public` / `teams_public`; the roster itself is still the
  organiser's. Guests show without the `@` so a room can tell an account from
  a walk-in; the `@` means "a profile you can open".
- **Guests count.** For the cap, for the going number, for teams' places,
  for Swiss and round robin, for "N dropped out". Nothing special-cases them.
- **Nothing is sent to a guest.** No emails, no calendar adds, no
  notifications, ever — there is nobody to send to. Linking to a username
  does not retroactively send anything either.
- **Linking is the organiser's act**, not the player's. A self-service claim
  ("that's me") is the backfill plan's feature and comes later; it will reuse
  `battlepack_assign_guest`'s merge.

## 7. Order of work

All done 2026-12-06. Two things differed from the plan: `battlepack_scores.user_id`,
`battlepack_matches.player_a` and `player_b` ALSO carried foreign keys to
`auth.users`, so four went rather than one (the participant-pair keys stay and
hold integrity); and a second migration widened the guests table's read policy
to an event's participants, because the public page's "Your matches" box names
an opponent from a match row's id and a walk-in's id is not in
`public_profiles`. The dry run ran as one rolled-back DO block, so the league
was never changed; the browser pass then added, placed, paired, scored, linked
and removed a walk-in for real and left the league as it was.

1. Migration: table, FK swap + check trigger, the two cleanup triggers,
   `add_guest`, `rename_guest`, `assign_guest`, the six function recreations.
   Apply; `migration list --linked` first.
2. SQL dry run on the Burrow 40k league: add a walk-in, pair them in R5,
   score it, assign to a `@burrow.test` user not on the roster (move), then to
   one already on it (merge), then a refused merge. Restore the league.
3. `packs.ts` types + RPC wrappers + `playerLabel`; the eleven renders.
4. RosterPanel: add, tag, rename, link sheet. Gallery rows.
5. Browser pass: editor roster → pair → score → public page → board.
6. CLAUDE.md bullet under "A pack can have PEOPLE IN IT"; this doc's status;
   BattlePack 0.38.0; ask about an update note.

## 8. Decisions taken here

| Question | Answer | Why |
|---|---|---|
| Ghost accounts? | No. | An `auth.users` row for a name typed at a table is a lie the whole platform would have to keep. |
| New key column or reuse `user_id`? | Reuse, with a check trigger and a comment. | Scores and matches reference the pair; a new key is a breaking migration under prod and every preview. |
| Per event or per venue? | Per event. | A link to a username is the way a person persists; a regulars list is a different feature. |
| Waitlist for a guest? | Straight in, like anyone added by hand. | The organiser adding them IS the decision that they are playing. |
| Assign when the user is already on the roster? | Merge when the rounds don't clash; refuse otherwise. | The realistic case is "played R1 as a walk-in, signed up at lunch, pressed I'm going"; refusing that would make the feature useless on the day. |
| Public label? | The name, no `@`. | The `@` is a promise of a profile; a walk-in has none. |

## 9. Answered by Chris, 2026-12-06

1. **Players arranging matches against a walk-in:** yes. `battlepack_opponents`
   lists them with a `guest` flag and the public page's picker writes them by
   name.
2. **Name rules:** left to the TO. 1–40 characters, trimmed, unique per event
   ignoring case, never an existing username; no nudge in the form.

## 10. Not in scope

Self-service claiming. Venue-level regulars. Emailing a guest. Importing
results (the backfill plan, which builds on this). Seat swaps (next).
