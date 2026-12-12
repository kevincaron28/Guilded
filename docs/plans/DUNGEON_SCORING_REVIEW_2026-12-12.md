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
   | Maraudon | Noxxion, Razorlash, Lord Vyletongue, Celebras | 12-14 / 18 | required |

   Blackrock Depths (Emperor rushes vs 3-hour clears) and Ragefire's Jergosh (7 / 13) are left for Season 3. Scores are computed
   from runs when read, so the change applies to every Season 2 run at the next bot deploy. Most capped runs go up; a Maraudon
   Princess-only rush goes down (2 of 4 bosses was 100, now 2 of 6 is 67).

2. In-game numbers. The addon's end-of-run card used an October 2026 table of 18 routes (every level 45-60 run showed "Unrated",
   15-44 used the old 10%-a-level penalty). The active season's board now carries `levelRule` and each catalog route's `bosses`
   (`src/services/addon-season-rules.ts`, written by the companion into Standings.lua), and the card scores with them exactly as
   the bot does (tests/lua/run-card-season-rules.test.ts). The improvement hints (public character page and the addon's Best next
   improvement) now use the same level rule as real runs (`levelScenario` in dungeon-rating.ts): Season 2's 3 over / 2 under window
   with the 2%-a-level target price, Season 1's 6 over / 3 under with 10% a level.

## Not changed (Season 3 candidates)

Skip runs as a time penalty instead of a 200 cap; split Maraudon and Blackrock Depths routes; measure endgame targets (Lower
Spire's 70-minute target lets a 28-minute run score 400); hold runs under 40% of target for review; a softer curve
(200 x (T/t)^0.75); percentile colours. The weekly "Top runs" list showing Scholomance 24:04 and 25:31 at 400, which the route page
does not show, is unexplained.
