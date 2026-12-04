# Pairings — plan before execution

Status: **phases 1 and 2 built (0.26.0 and 0.27.0, both 2026-12-04), phase 3 not started.**
Written 2026-12-04 after BattlePack 0.25.0 (points per player per round)
shipped. This is layer four of the roster → teams → scoring → pairings
sequence, and it lands on top of the scoring table rather than beside it.
Where the build departed from the plan below, the build is right and the
difference is noted inline.

Chris's brief: *"support pairings and pairing-based scoring, with the organiser
determining how scores are calculated (e.g. what a win is worth in points)."*

---

## 1. What the games actually do

Read from the organisers' own documents, not from forum lore.

| Game | Source | Pairing | Result → points | Bye | Tiebreakers (in order) |
|---|---|---|---|---|---|
| **Marvel: Crisis Protocol** | AMG Challenger Event packet (2025) | Swiss. Round 1 random; later rounds random *within* the group on equal Event Points; an odd group floats one player down to the next group. Never the same opponent twice. | Win 3 / Draw 1 / Loss 0 ("Event Points") | Round 1 bye random; later the lowest-ranked player without one. Bye = win + 14 VP. | Strength of Schedule (mean of each opponent's EP ÷ rounds they played) → cumulative VP → random |
| **Age of Sigmar** | GW Tournament Organiser Pack 2026-27 | Round 1 random; then by record (3-1 plays 3-1), then by **win path** (same rounds won/lost), then random. | Ranked by majors, then minors, then draws (TO may use a points scale instead) | Bye or a "spare player"; bye scores maximum VP; round 1 bye random | Opponent Game Winning % → total VP → battle tactics done → opponents' tactics failed → VP differential |
| **Warhammer 40,000** | GW Tournament Companion / ITC via Best Coast Pairings | Swiss on W-L record, random within the bracket, pair-down for odd brackets, no rematches | W/L record is the primary rank; VP is secondary ("Battle Points") | Bye = win, VP set by the pack (often the event average or a fixed figure) | Wins → Battle Points (BCP default); ITC adds SoS and "extended" tiebreaks; team events pair captain-vs-captain with defender/attacker picks |
| **Kill Team / Warmachine Steamroller / X-Wing** | GW; Steamforged (2026 pack 404'd, prior editions); AMG | All Swiss as above | W/L; X-Wing adds Margin of Victory | Bye = win with a fixed VP | SoS, then VP or MoV |
| **Chess (the origin)** | FIDE Swiss rules | Score groups, colour balance, floats | 1 / ½ / 0 | Full or half point | Buchholz (sum of opponents' scores), Median-Buchholz, Sonneborn-Berger, cumulative, head-to-head |

Round counts the packs recommend, which we can surface as a hint:

| Players | MCP (full Swiss) | MCP (with cut) | AoS |
|---|---|---|---|
| 4–16 | 4 | 4, no cut | 3 for a one-dayer, 5 for a weekend, 8 for a GT |
| 17–32 | 5 | 4 + Top 8 | |
| 33–64 | 6 | 5 + Top 8 | |
| 65–128 | | 6 + Top 8 | |
| 129–256 | | 7 + Top 16 | |

### What is common to all of them

1. **Swiss is the default everywhere.** Round 1 random, every later round pairs
   within equal-standing groups, odd groups float one player down, nobody plays
   the same opponent twice.
2. **A match produces a result (win / draw / loss) and usually a per-player
   game score (VP).** The result converts to tournament points on a scale the
   organiser's pack fixes.
3. **Byes are a win** with a fixed game score the pack chooses; round 1 bye is
   random, later byes go to the lowest-ranked player who has not had one.
4. **Tiebreakers are an ordered list**, and the first one is almost always some
   measure of opponents' strength (SoS / opponents' win %), then game VP.
5. **The organiser owns the numbers.** Win = 3 or win = 1, bye VP = 14 or = max,
   majors or no majors. Software that hard-codes one game's pack is useless for
   the next game.

Points 2, 3 and 5 are exactly why `battlepack_scores` was shaped as it was:
a match is just a thing that writes two score rows.

### Where the games differ, and how much it matters

- **Tiered wins** (AoS major/minor) are the one structural difference. Every
  other game is win/draw/loss. This is an *outcome list* problem, not a
  pairing problem: let the scheme name its outcomes and the points for each.
- **Win path** (AoS second criterion) is a nicety, not a requirement. BCP does
  not do it. Defer.
- **Progression cuts** (MCP top 8) are a bracket after Swiss. Defer; the
  schedule already models "a round", so a cut is more rounds with a filtered
  roster, not a new kind of thing.
- **Team pairing** (40k teams, captains pick defender/attacker) is a separate
  mode with its own UI. Defer, but keep `battlepack_matches` team-agnostic so
  a team match is still "player a vs player b on table t".

---

## 2. What BattlePack should support

### Pairing methods

| Method | For | Phase |
|---|---|---|
| **Manual** — organiser builds each pairing by hand | Any event; also the escape hatch when the generator gets it wrong | 1 |
| **Swiss** — generated as above | Tournaments; the default once more than one round exists | 2 |
| **Round robin** — everyone plays everyone | Small fields (≤ 8) where Swiss degenerates; club leagues | 3 |
| **Player-arranged** — players log their own match against someone on the roster, organiser confirms | Leagues and ladders where people play when they can | 3 |
| Team pairing (captains, defender/attacker) | 40k-style team events | later |

### The scoring scheme (the organiser's numbers)

One jsonb column on `battlepacks`, `scoring_scheme`, written by the Scoring
form, read by the match-confirm trigger and by `standings()`:

```jsonc
{
  "outcomes": [                       // ordered; the form shows them as chips
    { "key": "win",  "label": "Win",  "points": 3 },
    { "key": "draw", "label": "Draw", "points": 1 },
    { "key": "loss", "label": "Loss", "points": 0 }
  ],
  "bye":     { "outcome": "win", "game_points": 14 },   // what a bye scores
  "game_points": "vp",              // "none" | "vp": do matches record a per-player game score?
  "tiebreakers": ["sos", "game_points", "game_points_diff"]
}
```

Presets offered in the form, each just filling the object in:

- **Win / Draw / Loss, 3-1-0** (MCP, Kill Team, most Swiss) — the default
- **Record only, 1-0** (40k-style W-L; VP as the tiebreak)
- **Major / Minor** (AoS: Major win 4, Minor win 3, Draw 2, Minor loss 1, Major loss 0; *as built*, a major needs a 5+ VP margin — the GHB's rule — carried as `min_margin` on the outcome)
- **Points only** — no outcomes, the organiser types points per player as today

"Points only" is the current 0.25.0 behaviour and stays the default for a pack
that never adds pairings, so nothing shipped changes meaning.

### Tiebreakers on offer

Each is a pure function of confirmed matches, computed client-side in
`standings()` and shown as a column when selected:

| Key | What it is | Who uses it |
|---|---|---|
| `points` | Tournament points from outcomes (always first, not selectable) | everyone |
| `wins` | Count of the top outcome | 40k |
| `sos` | Mean of opponents' points ÷ rounds they played (MCP wording; AoS "opponent game winning %" is the same shape) | MCP, AoS, ITC |
| `buchholz` | Sum of opponents' points | chess |
| `game_points` | Total VP scored | all |
| `game_points_diff` | VP scored minus VP conceded | AoS, X-Wing MoV |
| `head_to_head` | Did they play, who won | small events |
| `manual` | Organiser drag-order within a tie | escape hatch |

Default list: `sos → game_points → game_points_diff`. Byes count as a
win against an opponent with the field's mean points (MCP's rule, stated), so a
bye does not wreck anyone's SoS.

### Byes, floats, rematches, tables

- Odd roster: round 1 bye is random; later rounds the **lowest-ranked player
  without a bye**. A bye is a match row with `player_b = null`.
- An odd score group floats its lowest-ranked player (random among equals) down
  to the next group, MCP-style. Within a group, pairing is random.
- **No rematches** within the event. If a group cannot be paired without one,
  the generator widens to the adjacent group before giving up; the organiser
  can always edit by hand.
- **Tables.** A match carries a `table_label`. If the pack is published at a
  BattlePlan venue (it already holds the venue's tables), the labels come from
  there; otherwise 1…n. Top table is the top pairing, as every pack does it.
- **Late arrivals / drops.** A dropped participant is simply absent from the
  next pairing; their past matches stand (that is how every pack treats it).
  Waitlisted players are never paired.

---

## 3. Data model

All additive, so safe to apply ahead of a deploy on the shared database.

### `battlepack_matches`

```sql
create table battlepack_matches (
  id            uuid primary key default gen_random_uuid(),
  pack_id       uuid not null references battlepacks(id) on delete cascade,
  -- the round, exactly one of these, same rule and same trigger as battlepack_scores
  segment_id    uuid references battlepack_schedule_segments(id) on delete cascade,
  item_id       uuid references battlepack_schedule_items(id)    on delete cascade,
  table_label   text,
  player_a      uuid not null,
  player_b      uuid,                               -- null = bye for player_a
  outcome_a     text,                               -- a key from scoring_scheme.outcomes, from a's side
  outcome_b     text,                               -- derived on confirm, stored so standings never re-derive
  game_points_a numeric(10,2),
  game_points_b numeric(10,2),
  status        text not null check (status in ('pending','reported','confirmed')) default 'pending',
  reported_by   uuid, confirmed_by uuid, confirmed_at timestamptz,
  created_by    uuid not null,
  foreign key (pack_id, player_a) references battlepack_participants(pack_id, user_id) on delete cascade,
  foreign key (pack_id, player_b) references battlepack_participants(pack_id, user_id) on delete cascade,
  check ((segment_id is null) <> (item_id is null)),
  check (player_b is null or player_a <> player_b)
);
-- a player appears once per round, whichever seat they sit in
create unique index on battlepack_matches (pack_id, coalesce(segment_id,item_id), player_a);
create unique index on battlepack_matches (pack_id, coalesce(segment_id,item_id), player_b) where player_b is not null;
```

`outcome_a` is from A's side; the opposite is looked up in the scheme (win ↔
loss, draw ↔ draw, major win ↔ major loss). A scheme therefore needs each
outcome's `opposite`, which the presets supply.

### `battlepack_scores` gains `match_id`

```sql
alter table battlepack_scores add column match_id uuid references battlepack_matches(id) on delete set null;
```

Confirming a match **upserts two confirmed score rows** (one per player, the
round's `segment_id`/`item_id` copied across, points from the scheme) and
stamps them with the match. Re-confirming after a correction updates the same
two rows. *As built:* deleting a match deletes the scores it wrote — the match
is where the points came from, so there is nothing left for them to mean.

Consequences worth stating:

- `standings()`, `teamStandings()`, `battlepack_scores_json`, the public
  table and the `scores_public` switch **all keep working untouched**, because
  they only ever read confirmed score rows.
- *As built:* a player has ONE score per round and the match owns it, so
  hand-typed adjustments in a matched round (a painting bonus) are deferred to
  phase 3 rather than squeezed in beside the unique index.

### `battlepacks.scoring_scheme jsonb`

Nullable; null means "points only", i.e. today. A CHECK via a small
`battlepack_scheme_valid(jsonb)` function keeps garbage out.

### Functions (SECURITY DEFINER, same style as scoring)

| Function | Who | Does |
|---|---|---|
| `battlepack_set_pairings(pack, round, pairs jsonb)` | organiser | Replaces the round's **pending** matches in one transaction. Refuses if any match in the round is reported or confirmed unless `force`, which first deletes their score rows. |
| `battlepack_set_match(pack, match, outcome_a, gp_a, gp_b, table_label)` | organiser | Edits and confirms; writes the two score rows. Null outcome un-confirms and removes the score rows. |
| `battlepack_report_match(slug, match, outcome_mine, gp_mine, gp_theirs)` | either player | Going + published only. Stores from A's side regardless of who reported. **The first report stands**: a reported or confirmed match refuses both players; only the organiser edits it. (Changed 2026-12-04; originally a disagreeing second report set a `disputed` flag.) |
| `battlepack_matches_json(pack)` | internal | Feeds `battlepack_by_slug.matches` when `scores_public` (same switch; pairings and standings are one decision for the reader). |

RLS mirrors scores: editors read all; a participant reads every match in a
published pack (your opponent and table are not secret — every pack pins the
pairings to the wall).

### Pairing generation lives in TypeScript, not SQL

`pairRound(entrants, history, scheme, options)` in `apps/battlepack/src/lib/pairings.ts`
is a pure function: standings in, `{ a, b | null, table }[]` out, deterministic
given a seed. Then one RPC writes it. Reasons: it is unit-testable (the first
real tests in BattlePack), the gallery can demo it with fixtures, and the
organiser sees the proposal *before* it is saved.

---

## 4. UI

Everything below composes existing components (`PanelSection`, `Button`,
`Callout`, `Checkbox`, `Input`, `Avatar`, `Chip`-style buttons as in the round
strip). Two new forms would be needed and are flagged for approval per the
component rule:

- **`PairingsForm.tsx`** — new right-panel form (approval needed).
- **`MatchRow`** — one pairing with its result controls, used by the form and
  by the gallery (approval needed; could live inside PairingsForm instead).

### Editor

The Scoring category grows a **mode** at the top of its form:

> How is this event scored?
> ○ Points per player per round (as now)
> ● Matches — pair players, record results, points follow the scheme

Choosing Matches reveals: scheme preset + the editable outcome points + bye
game points + tiebreaker order (a small ordered list with up/down), then the
round strip that already exists, then for the selected round:

1. **Pair this round** (Swiss) / **Add a match** (manual) / **Re-pair** (warning
   if results exist).
2. The pairings, one row each: table, `@a` vs `@b`, outcome chips (from the
   scheme, named as the scheme names them), two boxed game-points inputs, and
   the amber Confirm when a player reported. Byes show as `@a — Bye`.
3. The existing "Show standings on the event page" switch, now also governing
   pairings.

The centre document's Results section gains, above the standings table, the
**current round's pairings** (and a round picker to see earlier ones). The
standings table grows W-D-L and the chosen tiebreaker columns.

### Public page

For a going participant the "Your scores" box becomes **"Your match"** for the
current round: *Round 3, Table 4, vs @handle*, outcome chips, two game-points
boxes, Submit; then "Awaiting confirmation" / "Confirmed" exactly as scores do
today. Readers see pairings and standings when the switch is on.

### Hints

- When Matches mode is on and the roster has n going players, the Schedule
  form shows "n players: packs suggest X rounds" from the table above.
- Odd roster: "Someone will have a bye each round. Byes score a Win and 14 game
  points — change this in Scoring."

---

## 5. Phasing

Each phase is a shippable version with its own migration and PR.

**Phase 1 — matches, by hand (0.26.0) — BUILT 2026-12-04**
scheme column + presets, `battlepack_matches`, `match_id` on scores,
`set_match` / `delete_match` / `report_match`, manual Add-a-match, confirm
writes scores, "Your matches" on the public page, standings sorted by points →
SoS → game points → GP difference (fixed order), `disputed` flag shown to the
organiser. Migration `20261205040000_pairings.sql`.
*Revised the same day (0.28.0):* the first report stands and the dispute flag
is gone — Chris: disputes are handled offline, only organisers edit a report.
Migration `20261205070000_first_report_stands.sql`.

**Phase 2 — Swiss (0.27.0) — BUILT 2026-12-04**
`pairRound()` in `src/lib/pairings.ts` with vitest tests (the monorepo's
first), Pair this round / Re-pair, byes and floats, table labels from the
venue's `store_tables`, `tiebreakers` on the scheme with an ordered list in
the form and matching columns, the round-count hint. Migration
`20261205060000_swiss_pairings.sql` (`battlepack_set_pairings`, validator).
*As built:* a round with results between two people is never re-paired —
the RPC refuses and the form does not offer it — rather than warned about;
a bye does not count as a result for that test. `head_to_head` and
`manual` tiebreakers were not built; `buchholz` and `wins` were.

**Phase 3 — the other shapes (0.28.0+)**
~~round robin generator~~ — BUILT as 0.30.0 (`roundRobin()` in
`src/lib/pairings.ts`, circle method on a clean slate and a cross-round
search around played rounds; "Round robin" in the Pairings form fills every
unplayed round through `battlepack_set_pairings`, no migration);
~~player-arranged matches for leagues~~ — BUILT as
0.29.0 (`matches_arranged` on the pack, `battlepack_arrange_match` /
`battlepack_opponents`, "Arrange a match" in the public page's Your matches
box; result and confirmation unchanged, organiser-only removal); ~~tiered-win
presets polished~~ — BUILT as 0.32.0 (`min_margin` on a winning outcome,
AoS major at 5+ VP, `impliedOutcome()`, "From the scores" on the match
card and the public page, "Won by at least" box in the scheme editor; no
migration);
~~progression cut as "the next rounds use a filtered roster"~~ — BUILT as
0.31.0 (`cut_round` + `cut_top` on the pack, migration
`20261205100000_progression_cut.sql`; `bracketRound()` seats the top N of
the Swiss standing in a fixed bracket, then the winners of the round before,
draws to the higher seed; "Top N from here" and "Pair the bracket" in the
Pairings form). (Dispute UI was planned here and dropped: disputes are
handled offline.)

**Later, only if asked:** team pairing with captains; cross-event rankings;
import from Best Coast Pairings.

---

## 6. Decisions

Chris decided on 2026-12-04:

| Question | Decision |
|---|---|
| Scheme shape | **Editable outcomes list** (handles AoS major/minor); presets fill it in. *0.33.0:* the presets became rows (`scoring_rulesets`) and a game names its default (`games.default_ruleset_id`, Game Scoring admin page); the editor shows the game's default first and starts Matches from it |
| Public page switch | **One switch** — `scores_public` reveals standings *and* pairings |
| Who reports a match | **Either player, and the first report stands.** Players cannot change or withdraw it; only the organiser edits. Disputes are handled offline (revised 2026-12-04 from "a disagreeing second report flags the match") |
| Phase 1 scope | **Manual matches first** (0.26.0), Swiss generator in phase 2 |
| The cut (0.31.0) | **One per event, a fixed bracket seeded from the Swiss standing, draws to the higher seed.** Not re-seeded between rounds; standings are not re-ordered by the knockout. Built without asking — change on request |

Still open, none of them blocking phase 1:

1. **Game points label.** Plan assumes "VP" and keeps the label editable later if wanted.
2. **Generator placement.** Built as planned: client-side TypeScript, one write RPC, no seed stored.
3. **Byes in SoS.** Built as MCP actually states it: a bye is not an opponent, so it is excluded from the mean (the bye still counts as a round played for the opponent-side division).

## 7. Not in scope

Ratings (ELO/Glicko), cross-event leaderboards, army-list submission, timers,
judge calls, awards voting. All real tournament-software features, none of
them pairings.
