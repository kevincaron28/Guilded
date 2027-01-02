# Season 3 dungeon scoring (26 December 2026)

Kevin, 26 December 2026: "Start with Season 3" (27 January 2027; Season 2 scores stay), then "i dont approve the boss skips at 100 pts
max, we need to have the best scorijg strategy not to oenalise skips". He picked the matching target.

## The rule

- **Skips (boss rule 3).** A run is rated against a target that matches the bosses it killed:
  the first missed boss takes half its part of the target away, each further one three quarters of its part:
  `target x (1 - (share + more x (missed - 1)) / required bosses)`, share 0.5 and more 0.75 (`SKIP_TARGET_SHARE`, `SKIP_TARGET_MORE`,
  refined on 27 December, see below). No cap, no added time. The review hold under 40%
  uses the same shorter target. `bossScoring: { version: 3, share, more }` in the season's rules; versions 1 and 2 still read as before.
- **Targets.** The median full clear once a route has 8 full clears by 3 groups, else an estimate that moves toward it. A run that
  skipped a boss never sets a target.
- **Records.** Full clears and quick runs (a boss skipped) each have their own guild record, rank and personal best, and each is called
  out. Points, badges and the weekly bonus are the same for both. Only a season with boss rule 3 splits them.
- The softer curve (exponent 0.75) and the review hold carry over from Season 2; `season2Proposal` used to drop them.

## What it was measured on

359 ranked Season 2 runs of 15 routes from the public leaderboards; 37 skipped a boss (worked out from each score, not recorded there).
Compared inside each dungeon, with the new targets:

| Rule | Skip run beats a full clear | Typical skip run |
| --- | --- | --- |
| No boss rule | 60% | 209 |
| Share 0.25 | 54% | 200 |
| **Share 0.5** | 48% | 194 |
| Share 1 | 36% | 169 |

A typical full clear is 200 in each row. The share is rough: 37 skip runs fit anything from about 0.15 to 0.9.

Targets now and measured, in minutes: Stratholme Service Gate 36 to 34, Main Gate 50 to 38, Scholomance 55 to 43, Lower Blackrock Spire
68 to 43, Upper 63 to 47, Maraudon 60 to 70, Dire Maul North 30 to 39, East 25 to 29 (4 clears, estimate), West 35 to 39, Shadowfang Keep
38 to 33, Sunken Temple 45 to 68, Zul'Farrak 41 to 37, Wailing Caverns 56 to 52, Ruins of Lordaeron 31 to 21, Alcaz Prison 46 to 25.
The bot measures them again from its own runs when the season is activated.

## Refined on 27 December 2026

Kevin: "refine the estimates and scoring with latest data, especially boss skips". The 26 dungeon pages of the public Season 2 leaderboards
were read again after copies of a clear were merged (#2000): 464 rows with the wing known (Scarlet Monastery's pages do not name the wing).
A board shows each tank's best run only, so these medians are a little fast; the bot measures from every run.

**Skips.** The boss count follows exactly from each score. 46 skip runs of 20 routes with 4 or more full clears:

| Rule | One boss skipped (32): beats a full clear | Two or more (14) | All: typical score |
| --- | --- | --- | --- |
| Share 0.5 for every boss (as merged) | 50% | 69% | 213 |
| Share 0.65 for every boss | 47% | 60% | 198 |
| **0.5 for the first, 0.75 for each further one** | 50% | 59% | 199 |
| Share 1 for every boss | 39% | 40% | 178 |

A typical full clear is 200. One skipped boss was already fair. A run that leaves several out saves more than half of
their part, most likely because it never walks that stretch of the dungeon. 14 runs is thin: the range for "two or more" at 0.5 is 54% to 86%.
A skip that 8 runs by 3 groups made still gets its own measured target instead. In Season 2 the same skip runs typically get 161, a full
clear 221.

**Targets**, minutes now, then what these boards give with the bot's rule (8 full clears: the median; fewer: part of the way there):

| Route | Now | Next | Full clears | |
| --- | --- | --- | --- | --- |
| Stratholme Service Gate | 36 | 35 | 72 | measured |
| Upper Blackrock Spire | 63 | 47 | 54 | measured |
| Scholomance | 55 | 42 | 46 | measured |
| Lower Blackrock Spire | 68 | 42 | 25 | measured |
| Stratholme Main Gate | 50 | 38 | 24 | measured |
| Shadowfang Keep | 38 | 33 | 23 | measured |
| Ragefire Chasm | 25 | 21 | 18 | measured |
| Sunken Temple | 45 | 68 | 16 | measured |
| Blackfathom Deeps | 42 | 44 | 16 | measured |
| Wailing Caverns | 57 | 52 | 14 | measured |
| Zul'Farrak | 40 | 37 | 13 | measured |
| Ruins of Lordaeron | 31 | 21 | 11 | measured |
| Maraudon | 60 | 70 | 11 | measured |
| Alcaz Prison | 46 | 28 | 9 | measured |
| Dire Maul West | 35 | 39 | 8 | measured |
| Dire Maul North | 30 | 32 | 7 | estimate |
| Razorfen Kraul | 37 | 30 | 7 | estimate |
| City of Dalaran | 39 | 37 | 6 | estimate |
| The Deadmines | 30 | 31 | 5 | estimate |
| Gnomeregan | 48 | 43 | 5 | estimate |
| Uldaman | 47 | 45 | 5 | estimate |
| Dire Maul East | 25 | 32 | 4 | estimate |
| Excavation Site: Wetlands | 34 | 30 | 4 | estimate |
| The Drowned City | 62 | 61 | 4 | estimate |
| Krol'dok Stronghold | 68 | 68 | 4 | estimate |
| The Hall of Thanes | 26 | 23 | 3 | estimate |
| Razorfen Downs | 39 | 39 | 2 | estimate |
| Blackrock Depths | 70 | 66 | 1 | estimate |

"Now" is read back from the scores, so it can be a minute off. No target is written here: `season2-review` and `season2-activate` measure
them from the bot's own runs. Still a guess: The Stockade (no run), Blackmaw Hold and Shaper's Terrace (new), the Scarlet Monastery wings.

**Blackrock Depths.** Season 2 rates it at level 60 only (2 levels under allowed), so a party with anyone under 58 gets no score: 2 ranked
runs, against 27 in Season 1. From Season 3 it is a 54-59 route in the 45-59 bracket (`SEASON3_BANDS`): levels 52 to 60 count, and its
first target comes from the Season 2 clears that were not ranked.

**Season 2 stays as it is** (Kevin's choice of 26 December). With the new targets in it now, 344 of the 417 full clears above would lose
points (typical 221 to 201) a month before it ends.

## Before 27 January

1. Around 20 January: measure everything again with the runs of the month, in one run (`npx tsx scripts/season-rules-change.ts --next-season`;
   steps in [SEASON3_400_TIMES_2027-01-01.md](SEASON3_400_TIMES_2027-01-01.md)). The shares are `SKIP_TARGET_SHARE` and `SKIP_TARGET_MORE`.
2. Release the addon and the companion with this change first. An older addon rates a skip run on the whole target, a little high, on
   its own end-of-run card; the bot's score is always the real one.
3. `/guilded-season season2-review`, then `/guilded-season season2-activate date:2027-01-27`. Never before this change is live.

## Skips with their own target (ROADMAP WS16, built 27 December 2026)

A Dire Maul North tribute run leaves Captain Kromcrush alive on purpose. Once 8 runs by 3 groups (one time per group and day, the same
evidence as a full clear target) left the same bosses of a route alive, their median is the target of that skip, in place of the shared
share. It is stored as a part of the route's whole target (`bossScoring.skips`), so level differences and later corrections of the target
still apply, and it never goes above the whole target (since 1 January 2027 it may be far under half of it). Every other skip keeps the shared share. The bot measures these
when the season is reviewed or activated, from the season that ends, and never carries them over. `season2-review` lists them. The addon's
own end-of-run card still estimates with the shared share; the bot's score is the real one.

Blackmaw Hold and Shaper's Terrace are routes of Season 3 (`SEASON3_ROUTES`: level 60, 35 minutes from the bracket plan, moved by the clears
Season 2 recorded). Season 2 does not change.

## One row per player (ROADMAP WS18, built 1 January 2027)

The public boards key a character by name and realm, and WoW Forever clients name the realm "Forever", "WoW Forever" or not at all, so one
player could hold two rows, each with a part of their runs. It is off until Kevin says yes (`ONE_ROW_APPROVED` in
`src/services/dungeon-november-rules.ts`). Switched on before the season starts, Season 3's rules carry `onePlayer: 1`: from its first run on, those spellings
are read as one player, whose score is the best run of each dungeon from all of them. Read-time only. Season 2 and every earlier season keep
their rows, scores and ranks. Old addresses of a player's page keep working: both show the whole of Season 3.

Kept apart: a realm that names its region and ruleset, and one full name on two classes. Two people of one class who share a full name on two
servers would read as one; today they already do when both clients write the same spelling.

Before the season: `npx tsx scripts/one-row-check.ts` lists, read-only, who would be one row with the running season's runs and how each
score and place moves. Then, on his yes, set the constant to true and update the bot before the season starts; the season's rules keep the choice.
