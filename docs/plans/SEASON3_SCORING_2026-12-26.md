# Season 3 dungeon scoring (26 December 2026)

Kevin, 26 December 2026: "Start with Season 3" (27 January 2027; Season 2 scores stay), then "i dont approve the boss skips at 100 pts
max, we need to have the best scorijg strategy not to oenalise skips". He picked the matching target.

## The rule

- **Skips (boss rule 3).** A run is rated against a target that matches the bosses it killed:
  `target x (1 - share x missed / required bosses)`, share 0.5 (`SKIP_TARGET_SHARE`). No cap, no added time. The review hold under 40%
  uses the same shorter target. `bossScoring: { version: 3, share }` in the season's rules; versions 1 and 2 still read as before.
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

## Before 27 January

1. Around 20 January: measure the share again with the runs of the month and check the required bosses
   (`npx tsx scripts/season-rules-change.ts --kill-shares`). Changing the share is one number, `SKIP_TARGET_SHARE`.
2. Release the addon and the companion with this change first. An older addon rates a skip run on the whole target, a little high, on
   its own end-of-run card; the bot's score is always the real one.
3. `/guilded-season season2-review`, then `/guilded-season season2-activate date:2027-01-27`. Never before this change is live.

## Skips with their own target (ROADMAP WS16, built 27 December 2026)

A Dire Maul North tribute run leaves Captain Kromcrush alive on purpose. Once 8 runs by 3 groups (one time per group and day, the same
evidence as a full clear target) left the same bosses of a route alive, their median is the target of that skip, in place of the shared
share. It is stored as a part of the route's whole target (`bossScoring.skips`), so level differences and later corrections of the target
still apply, and it stays between half the target and the whole target. Every other skip keeps the shared share. The bot measures these
when the season is reviewed or activated, from the season that ends, and never carries them over. `season2-review` lists them. The addon's
own end-of-run card still estimates with the shared share; the bot's score is the real one.

Blackmaw Hold and Shaper's Terrace are routes of Season 3 (`SEASON3_ROUTES`: level 60, 35 minutes from the bracket plan, moved by the clears
Season 2 recorded). Season 2 does not change.
