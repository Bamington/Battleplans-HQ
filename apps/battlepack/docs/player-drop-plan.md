# A player drops out — plan before execution

Status: **built 2026-12-06 (BattlePack 0.36.0).** Written after the Burrow MCP dry
run (BattlePack 0.35.1, PR #102). Bundled with it: the "Arranged by" label fix
from the same dry run. Notifications are deliberately NOT here — they come
later as one piece covering pairings, drops, results and the rest.

Chris's brief: *"plan the drop-out feature … include #3 (the organiser-as-player
label) in our next piece of work."*

---

## 1. What happens today, and why it is wrong

There is no drop. An organiser can only **remove** somebody from the roster or
**waitlist** them, and a player can only **leave** (delete their own row).

- `battlepack_scores` rows reference the participant row `ON DELETE CASCADE`,
  so removing a mid-event player **deletes their score rows**. Their opponents'
  strength of schedule and Buchholz change under them.
- `battlepack_matches` references the participant row for BOTH seats, also
  `ON DELETE CASCADE`, so the matches go too. Their opponents each lose a
  game from their record: played count, win, points, the lot.
  standings function filters `not pt.waitlisted`, so their row vanishes from
  the table while their matches still show. Half a ghost.
- The generator reads "everyone going", so a removed player is out, but a
  waitlisted one is also out — and a pending pairing they held in a later
  round (round robin fills rounds ahead) stays on the board.

What the packs say: AMG and GW both keep a dropped player's results. Their
opponents' tiebreakers still count the games that were played; the dropped
player is simply not paired again and sits at the bottom of the final table.

## 2. The model

**One nullable column.** `battlepack_participants.dropped_at timestamptz`.
Null is the normal state. Set means: was going, played (or was about to), has
left; their results stand; they are not paired again.

- A dropped person is **still on the roster** (the row stays, so the scores
  stay) and **still in the standings** (greyed, last, tagged "Dropped").
- A dropped person **holds no place**: `going` counts, team headcounts,
  `isFull` and `battlepack_join`'s cap check all read
  `not waitlisted and dropped_at is null`. The place opens. Nobody moves up
  automatically — the event is under way, and the cap-raise rule (0.35.1) is
  already "ask, don't move". RosterPanel can offer, as it does for a raised cap.
- `check (not (waitlisted and dropped_at is not null))`: you cannot be waiting
  and dropped. A waitlisted person who gives up simply leaves (delete), as now.
- **Leaving is still deleting**, for somebody with no match on the board. The
  distinction is made by the CLIENT, once, in both places a person can go:
  *no match at all → delete (today's path); any match → drop.* The RPC itself
  does not care; marking somebody with no matches as dropped is harmless.

### What a drop does to the board

The RPC removes the dropped player's matches in **rounds nobody has played
yet** — a round with no confirmed match between two people. That covers the
pending pairing they hold in the current round (if it is not yet under way),
pairings round robin wrote ahead, and the auto-confirmed bye a later round
gave them. It never touches a round with a real result on it: a pending match
in a round that is under way stays, and the organiser decides (confirm as a
loss, or remove it with the new confirm sheet). Their opponent in a removed
match goes back to "not at a table yet", and the organiser re-pairs or adds a
bye — the same tools the dry run used.

Reported and confirmed matches are untouched. A dropped player may still
report a match they actually played (the report check stays "going", and
dropped is still going-not-waitlisted) — in practice the organiser confirms it.

### Reinstating

Mistakes happen — somebody dropped by a mis-tap, or who comes back after
lunch. `dropped = false` clears the column. Nothing is restored to the board;
they are simply pairable again from the next round. **Only an editor can
reinstate.** A player can drop themselves but not un-drop.

## 3. Database — one migration, `20261206110000_player_drop.sql`

| Object | Change |
|---|---|
| `battlepack_participants` | `ADD COLUMN dropped_at timestamptz`; the check above. |
| `battlepacks` | `ADD COLUMN dropped_public boolean NOT NULL DEFAULT true`. Written through `updatePack` like `scores_public`; the toggle sits under it in ScoringForm as "Show dropped players". |
| `battlepack_set_dropped(pack uuid, target uuid, dropped boolean)` | NEW, SECURITY DEFINER. `dropped = true`: caller is the target OR `can_edit_battlepack`. `dropped = false`: editor only. Refuses a waitlisted target ("Somebody on the waitlist leaves rather than drops."). On true: stamps `now()` and deletes the player's matches in unplayed rounds (definition in §2). Idempotent. Messages are user-facing sentences. |
| `battlepack_roster` | Returns `dropped_at` too. `RETURNS TABLE` changes shape → `DROP FUNCTION` then `CREATE`. Order: going, dropped, waitlist. |
| `battlepack_by_slug` | `going` excludes dropped; `pack.dropped_public`; NEW key `dropped`: array of handles, behind `scores_public` like the matches, so the public standings can grey or omit them without a second read. Copy the 20261205120000 body, change those lines. |
| `battlepack_teams_json` | Headcount excludes dropped; `members` keeps them (they are on the side, they just left). |
| `battlepack_join` | Cap check counts `not waitlisted and dropped_at is null`. A dropped person pressing "I'm going" again: refuse — "You dropped out of this event. Ask the organiser to put you back in." |
| `battlepack_set_pairings`, `battlepack_set_match` | Refuse a dropped seat: "@x has dropped out of this event." The client already filters; the database is the backstop. |
| `battlepack_arrange_match`, `battlepack_opponents` | Both sides must be going AND not dropped; the opponent list excludes dropped. |
| `battlepack_scores_json` | Unchanged (`not waitlisted`): dropped players' confirmed points stay in the public table. |
| Policies | None. The column is written by the RPC only; `UPDATE` is not granted on the table. |

Backward compatible: additive column, new function, widened reads. Safe to
apply ahead of the deploy.

## 4. Client

### Types and calls (`lib/packs.ts`)
- `Participant.dropped_at: string | null`; `MyParticipation.dropped: boolean`
  (`myParticipation` selects `dropped_at` too — the row is the reader's own).
- `PublicPack.dropped: string[]` from the new key.
- `setParticipantDropped(packId, userId, dropped)` → the RPC.
- `RosterOps.setDropped` (RosterPanel) and nothing new on `MatchOps` — the
  pairings form only *reads* the flag.

### RosterPanel — the organiser
- A third group, **Dropped · n**, between going and the waitlist, rows greyed.
- On every going row a **"Mark as dropped"** link beside the waitlist move,
  opening a `<Sheet>` whose copy says what stays and goes (one wording for
  somebody with results, another for somebody with nothing on the board).
  The bin stays; for somebody in `played` it asks first and offers **"Drop
  them instead"**, because removing them deletes their results and matches.
- On a dropped row: **"Reinstate"** (no confirm; it is the undo) and the bin,
  whose confirm now warns that their results go with them.
- The panel needs to know who has matches: `RosterPanel` takes an optional
  `seated: Set<string>` (user ids with any match) from RegistrationForm, which
  gets it from the editor's matches. The gallery passes one.

### PairingsForm — the generator
- `going` = roster where `!waitlisted && !dropped_at`. That one line keeps
  dropped players out of Swiss, round robin, the cut's seeds (the next seed
  moves up), the "Add a match" selects and the "not at a table yet" count.
- A dropped player's existing matches still render in their rounds; their row
  in the panel's list shows a small "dropped" tag next to the handle.
- Roll note after pairing when someone dropped since the last round:
  *"@x has dropped out and is not paired."* — one line, so the organiser sees
  the field shrank on purpose.
- **The label fix (#3).** `Arranged by @x — not played yet` currently fires
  for any match whose creator is one of its players, so the organiser playing
  in their own event reads as having arranged it. New rule: show it only when
  `pack.matches_arranged` is on. Off, a match is the organiser's whatever seat
  they hold. (On, a league, the organiser adding themselves a match by hand
  is, truthfully, arranging one.) Three-line change at PairingsForm.tsx:872.

### The document (`packBody.tsx`) — standings for everyone
- `CategoryBodyArgs.dropped?: string[]` (handles). The public page passes
  `data.dropped`; the editor passes the handles from its roster. With
  `pack.dropped_public` off, readers get no dropped rows at all; the editor
  always sees them.
- `standings()` is unchanged. The renderer partitions its result: active rows
  keep their rank numbers; dropped rows follow, greyed (`text-gray-500`), rank
  cell "–", a "Dropped" tag after the handle. Their points, record and
  tiebreakers still show — it is a record, not a punishment — and they still
  feed everyone else's SoS/Buchholz because `standings()` never saw the flag.
- Pairings list: unchanged; a dropped player's played matches are history.

### PublicPack — the player
- The going row: new state `'dropped'` → "You dropped out" in grey, not
  pressable (pressing goes nowhere; reinstating is the organiser's).
- The sign-up sheet's ghost button: **"I'm not going"** when the reader has no
  match on the board (delete, as now); **"Drop out of the event"** when they
  have one, with a line above it: *"Your results so far stay on the board.
  You will not be paired again, and only the organiser can put you back."*
  Then `setParticipantDropped(pack, me, true)` and `refresh()`.
- **Found while testing:** the going row vanished for anyone once `starts_on`
  had passed, so a mid-league player had no way to drop. `isPast` still
  closes NEW sign-ups at the first day; a participant now keeps their row
  until `ends_on` (`isOver`), which is when drops happen.
- "Your matches": a dropped reader still sees their played ones; a pending one
  in a round under way still takes a report.

### Gallery
- RosterPanel / Registration demo: one dropped person; "Mark as dropped" and
  "Reinstate" both work against the memory ops.
- Pairings demo: the dropped player absent from a fresh pairing, present in
  history with the tag.
- Standings demo (packBody): a greyed dropped row at the bottom.

## 5. Order of work

1. Migration, applied (`migration list --linked` first). Verify the RPC by SQL
   against the Burrow 40k league (R5/R6 unpaired, R4 half-reported — the shape
   that exercises "unplayed rounds").
2. `packs.ts` types and calls.
3. PairingsForm: `going` filter, tag, roll note, label fix.
4. packBody standings partition + args; PackEditor passes dropped handles.
5. RosterPanel group, sheet, reinstate, `seated` prop; RegistrationForm wires it.
6. PublicPack state and sheet copy.
7. Gallery states; typecheck; browser pass on the league event (organiser
   drops somebody mid-R4, re-pairs R5; a player drops from the public page).
8. CLAUDE.md bullet under the roster rules; this document's status line;
   BattlePack 0.36.0; ask about an update note.

## 6. Decisions taken here, so they are not re-litigated

| Question | Answer | Why |
|---|---|---|
| Flag or delete? | Flag (`dropped_at`). | Deleting cascades the scores; the packs keep results. |
| Separate state from waitlist? | Yes, mutually exclusive. | A waitlisted person never played; they leave. |
| Does a drop free a place? | Yes. | They are not coming back without the organiser. |
| Does anyone move up when it does? | No, not automatically. | Mid-event; same stance as the cap raise. |
| Future pairings? | Removed in unplayed rounds only. | Never rewrite a round that is under way. |
| Who can reinstate? | Editors only. | A player un-dropping mid-round would re-enter pairing silently. |
| Standings? | Shown, last, greyed, still counted for opponents. | AMG/GW practice; the table is a record. |
| "Arranged by" label? | Only when `matches_arranged` is on. | The creator-is-a-player test cannot tell an organiser who plays from a player. |
| Pending match in a round under way? | Stays; organiser decides. | Chris, 2026-12-06: "organiser's call is right". |
| Can a player drop themselves? | Yes, from the public page. | Chris, 2026-12-06. |
| Dropped rows on the public page? | Organiser's switch, `dropped_public`, on by default. | Chris, 2026-12-06: "make it configurable, e.g. Show dropped players". |

## 7. Not in scope

Notifications (a later, holistic piece). Check-in before round 1. A dropped
player's effect on **team** standings beyond points already scored. Replacing
a dropped player with a waitlisted one in a round under way (organiser does
it by hand). Import/export of drops.
