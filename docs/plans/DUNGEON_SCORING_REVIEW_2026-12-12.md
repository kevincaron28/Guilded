# Dungeon scoring review (12 December 2026)

Full report (owner's copy): "Dungeon scoring review vs Raider.IO", a Claude Doc shared in the project thread. This file keeps the
facts the code changes rely on.

## What was checked

- The scoring code: `src/services/dungeon-rating.ts` (`bracketedVerdict`, `verdictPoints`), `dungeon-boss-scoring.ts`,
  `dungeon-november-rules.ts` (`leniencyOf`), `dungeon-season2.ts`, the public pages and the addon's run card.
- The live Season 2 boards on guildedwow.com (12 December, about 16:00 UTC).
- 306 Season 1-2 runs saved in the owner's SavedVariables (Guilded.lua and its .bak), kill share per boss per route.
- Raider.IO (Mythic+ score per key level, time bonus, sum of best run per dungeon) and Archon/speedrun conventions.

## Findings acted on (owner's pick, 12 December 2026: "Boss lists + in-game numbers")

1. Boss lists. Every Upper Blackrock Spire clear was capped at 160 (4 of 5 bosses): Solakar Flamewreath has no encounter in the
   Forever client (data/dungeons/encounters.csv). Kill shares from the 306 runs:

   | Route | Boss | Kills / completed runs | Now |
   | --- | --- | --- | --- |
   | Upper Blackrock Spire | Solakar Flamewreath | 0 / 11 | optional |
   | Sunken Temple | Hazzas | 0 / 17 | optional |
   | Alcaz Prison | The Questioner | 1 / 7 | optional |
   | Zul'Farrak | Hydromancer Velratha | 4 / 14 | optional |
   | Maraudon | Tinkerer Gizlock | 4 / 18 | optional |
   | Maraudon | Rotgrip | 1 / 18 | optional |
   | Ragefire Chasm | Jergosh the Invoker | 7 / 13 | optional |
   | Maraudon | Noxxion, Razorlash, Lord Vyletongue, Celebras | 12-14 / 18 | required |
   | Sunken Temple | Dreamscythe, Weaver, Atal'alarion | 16, 16, 13 / 17 | required |
   | Zul'Farrak | Shadowpriest Sezz'ziz | 14 / 14 | required |
   | Stratholme Main Gate | The Unforgiven, Malor the Zealous | 7 / 7 | required |
   | Stratholme Service Gate | Magistrate Barthilas | 15 / 15 | required |

   Kept optional although killed in 60% or more: Quartermaster Zigris (10/11), Gizrul the Slavener (11/11), Old Serra'kis (5/6) and
   Obsidian Sentinel (4/6), because the skip cap would cut real clears that missed one (Lower Spire 285 to 175, Blackfathom 200 to 167)
   until Season 3's softer skip rule; Hearthsinger Forresten, Ezra Grimm and the Black Guard Swordsmith do not always appear.

   Rescoring the 190 rankable saved runs with the old and new lists: 59 change, 57 go up (Upper Spire 160 to 273-344, Zul'Farrak 167 to
   up to 277, Alcaz 160 to 400, Ragefire, Sunken Temple, Maraudon full clears), 2 go down, both rushes: a 10-minute Sunken Temple
   (Morphaz and Eranikus only, 100 to 67) and a 19-minute Maraudon Princess rush (100 to 67). An 18-minute Sunken Temple without
   Atal'alarion goes from 150 to 167 instead of 400.

   Blackrock Depths (Emperor rushes vs 3-hour clears) is left for Season 3. Scores are computed
   from runs when read, so the change applies to every Season 2 run at the next bot deploy.

2. In-game numbers. The addon's end-of-run card used an October 2026 table of 18 routes (every level 45-60 run showed "Unrated",
   15-44 used the old 10%-a-level penalty). The active season's board now carries `levelRule` and each catalog route's `bosses`
   (`src/services/addon-season-rules.ts`, written by the companion into Standings.lua), and the card scores with them exactly as
   the bot does (tests/lua/run-card-season-rules.test.ts). The improvement hints (public character page and the addon's Best next
   improvement) now use the same level rule as real runs (`levelScenario` in dungeon-rating.ts): Season 2's 3 over / 2 under window
   with the 2%-a-level target price, Season 1's 6 over / 3 under with 10% a level.

## The other recommendations, shipped in 9.6.10 (Kevin, 12 Dec 18:27-18:31 UTC: "make sure we do all dungeon scoring recommendations and ship", "all in this release")

Each is a rules block a season carries; none is on until it is switched on for the running season (below). Scores are computed from the
stored runs and the season's rules when read, so switching them on rescores Season 2 at once, and `--restore` undoes it exactly.

3. **Skipped bosses cost time** (`bossScoring.version 2`, `skipAdjustedSeconds` in dungeon-boss-scoring.ts). Instead of capping a skip
   run at 200 x the boss share, each missed required boss adds 2 x target / required bosses to its time. Speed still counts on a skip run,
   and a skip only pays if that boss took more than twice its share of the target, which no boss does.
4. **Maraudon and Blackrock Depths** are not split into separate routes. A split needs new route keys, targets with no data yet and the
   addon to end a run on a wing boss (it ends on the dungeon's final boss only). Rule 3 removes the reason for it: a Princess-only
   Maraudon or an Emperor rush in Blackrock Depths now pays for every skipped boss in time, so a full clear always wins at the same
   pace, and the review hold (6) catches the extreme rushes. Kept as a Season 3 option if wing runs become common.
5. **Endgame targets measured from real runs** (`season-target-measure.ts`). A route's target becomes the median of its ranked full
   clears (no skips, party inside the route's levels) once 8 clears by 3 parties exist, when it moves by more than 10% and stays within
   0.5x-2x. Applied as recalibrations of the provisional season from its start, so every Season 2 run is rated on the measured target.
6. **Runs under 40% of the target are held for review** (`fastReview`, `reviewHoldReason` in dungeon-rating.ts). Such a run stays
   unranked ("Held for review") until an officer approves it with `/officer dungeon flagged run:<code>` (guild boards; the list shows
   under `/officer dungeon flagged`) or the owner with `/guilded-boards restore-run` (public boards). Approval is
   `DungeonRun.reviewedAt` / `PublicRun.reviewedAt` (migration 20270424090000_run_review_hold). On Kevin's 190 saved runs it holds 9:
   a 2-minute Scarlet Cathedral, a 10-minute Sunken Temple, a 19-minute Maraudon, two 22-27 minute Blackrock Depths and four 15-24
   minute Alcaz Prison runs (Alcaz's 60-minute target is the cause; with a measured target those clears are no longer held).
7. **Softer curve** (`curve.exponent 0.75`): 200 x (target / time)^0.75, still 50-400. Twice as fast as the target is 336 instead of 400,
   half as fast is 119 instead of 100; 400 needs 2.5x the target pace, about where the review hold starts.
8. **Raider.IO-style colours.** Website scores are coloured by their place among the bracket's scores this period (top 1% and the
   leader legendary, then 5%, 15%, 35%, 65%): `percentileTier` in public-leaderboard.ts. The addon's guild board does the same by place
   (`placeTier` in DungeonStats.lua).

The addon's run card reads all three rules from the board (`levelRule.bossVersion`, `curve`, `fastShare`) and gives the bot's number
(tests/lua/run-card-season-rules.test.ts). On Kevin's 181 rankable saved runs (without measured targets), rules 3, 6 and 7 together:
104 go up, 72 down, 9 held. Skip runs gain a little at speed (an 18-minute Sunken Temple without Atal'alarion 167 to 251; Upper Spire
3/4 in 36 minutes 150 to 203); the fastest full clears lose a little (Dalaran 22/47 minutes 400 to 350).

### Switching them on for Season 2 (after the bot deploy)

    npx tsx scripts/season-rules-change.ts --review-fixes                       # dry run: measured targets, score and rank moves
    npx tsx scripts/season-rules-change.ts --review-fixes --apply --by "Kevin"  # applies all of it in one transaction
    npx tsx scripts/season-rules-change.ts --restore --by "Kevin"               # exact undo if needed
    npx tsx scripts/season-rules-change.ts --held                               # public runs waiting for review

The weekly "Top runs" list showing Scholomance 24:04 and 25:31 at 400, which the route page does not show, is still unexplained.
