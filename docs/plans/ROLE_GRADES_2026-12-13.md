# Role grades and role boards (13 December 2026, for 10.0.0)

Kevin, 13 December 2026: per-role scoring, "Stats, then role grades". Stage 1 (PR #1664) stores the game's damage meter numbers with
each run. Stage 2 (this plan) turns them into a grade per player's run and role boards. Research report:
https://claude.ai/artifact/EGCSChFhso4A9gJmXBCDEu

## Rule: the rating stays time-only

Raider.IO scores a run from the key level and the timer only, and every player in the run gets the same points. Warcraft Logs ranks
each player's output against the same spec. Guilded does both, apart: the dungeon rating is unchanged (time, bosses, level), and the
role grade sits beside it. A grade never changes a rating, so nobody is pushed to pad the meter at the group's cost.

## The grade (src/services/role-grades.ts)

- Read from DungeonRunPlayer.meter* (the median of reporters), the run's meterSec (fighting time) and durationSec, and players' deaths.
- A player's run is graded when the meter was read for at least 60 s and the player was there for half the run.
- Parts, each a percentile (0 = lowest of the group, 100 = highest; mid-rank for ties):
  - DPS: 80% damage per second + 20% interrupts per minute.
  - Healer: 50% group survival (party deaths, fewer is better) + 30% healing per second + 20% dispels per minute.
  - Tank: 40% clear time (faster is better) + 30% group survival + 20% share of the party's damage taken + 10% interrupts per minute.
  - A part with no data (no deaths recorded) is left out and the others are re-weighted.
- Minus 5 per own death, 0-100, rounded.
- Group: same role + dungeon (Scarlet wings and endgame wings apart, ratingDungeonKey) + 5-level band, and the player's own class for the
  parts that depend on it (version 4, below). When fewer than 20 players' runs compare, the level band is dropped; below 20 in the whole dungeon the grade is an
  early one (next section), and below 10 there is none.
- Current official season only. Every guild's valid completed runs count for the comparison (test servers excluded); a run several
  guilds hold is graded once (the copy most players reported) and every copy gets the grade.
- Recomputed every 15 minutes by the bot (main.ts), writing only changed rows (DungeonRunPlayer.roleGrade, roleGradeOf; migration
  20270426090000_role_grades). Grades move a little as more runs arrive, like a parse.
- Colours like Warcraft Logs: 100 gold, 99 pink, 95+ orange, 75+ purple, 50+ blue, 25+ green, else grey.

## Where grades show

- In game: the result card's party table puts the coloured grade beside the name (`r` on the receipt card rows, read fresh with every
  standings answer; companion run-cards.mjs writes it; older addons ignore it).
- Website: /leaderboards/roles/?role=tank|healer|dps and /leaderboards/roles.json (Role grades tab). Public: guilds that share their runs,
  runs since they started sharing, hidden players never listed.
- Discord: /leaderboard board: Role grades: tanks | healers | DPS (the guild's own members and guildmates).
- Board score: the average of a player's best grade in each dungeon, best eight dungeons, from three graded dungeons.
  So a better run replaces a poor one. Kevin asked on 1 January 2027 whether only the latest dungeons should count; on the nine ranked DPS an
  average of the latest five runs lowered six of them and made one bad run cost up to 15 points, so the rule stayed and the Discord boards and
  the phone app now say it in one sentence (`ROLE_GRADES_BEST`; the app gets it inside `betaNote` of roles.json, so it needs no update).

## Class in the grades (version 4, 31 December 2026)

Kevin: "shoukd we take class inti consideration with the role grades", then "build the scoring eith classes". Until version 3 only DPS were
compared with their class, all at once from 20 runs of it; tanks and healers never were.

| Role | Compared with the own class | Always with the whole role |
| --- | --- | --- |
| DPS | damage per second, interrupts, avoidable damage | |
| Healer | healing per second, dispels | party deaths, avoidable damage |
| Tank | share of the damage taken, interrupts | clear time, party deaths, avoidable damage |

- **Few runs of a class:** up to 10 runs the class does not count, from 20 only the class does, and in between both places are mixed
  (`classShare`: 15 runs = half and half). The old rule switched at once at 20 runs. In 40 made-up seasons with the class mix of the real
  runs (`npm run grades:class-check -- --sample`), one more run of a class moved a DPS grade of that class by up to 50 points with a switch, and
  by up to 15 with the mix.
- **A part the class cannot do** (`src/services/class-abilities.ts`, with sources): paladins and hunters have no interrupt in WoW
  Forever, and a mage has none below level 24, for example. The part is left out and the others share its weight. Before, they got the
  lowest place on it: at most 90 for a DPS of these classes. All four healing classes have a dispel, but not for the same things (a druid
  removes curses and poisons, a priest magic and diseases), which comparing within the class settles.
- **An interrupt only some players of the class have** (druid: Feral Charge in bear form, priest: Silence, warlock: the felhunter's Spell Lock): a
  run does not say who has the talent or which demon was out, so zero interrupts is no fault. The part counts only in a run where they
  interrupted, and only when it raises the grade: it can help, never hurt. Found by the read-only check on the season's 187 metered clears
  (31 December 2026): an interrupt in 28 of 182 druid runs, 15 of 92 priest runs and 0 of 83 warlock runs, against 65 to 84% of the warrior,
  rogue, mage and shaman runs, and 0 of 233 paladin and hunter runs.
- With fewer than 20 players in the group whose class can interrupt (or dispel), that part weighs less for them too: 5 of them, a quarter.
- **Stored:** `DungeonRunPlayer.roleGradeClassOf`, the runs of the own class among those compared, counted up to 20 (migration
  20270519120000_role_grade_class). `roleGradeOf` is now always the runs of the role. Both are written by the next regrade after the update.
- **Is the column safe, and the way back:** it is empty and optional, so adding it rewrites no row, and `deploy/update.sh` dumps the database first. The
  version before this change ignores it. To go back: revert the code on main but keep the migration file, the schema line and the column, then
  deploy. The old rules write this season's grades again at their first regrade (within 15 minutes). No database restore is needed, so nothing
  saved in the meantime is lost. Grades of earlier seasons are never recomputed, in either direction. Because a migration changed, the deploy's
  automatic rollback does not act on this one update; for an urgent return, the saved application directory starts against the new database as it is.
- **Shown:** "Compared with: Own class / Class and role / All tanks" on the role boards (and `compared` in roles.json), character pages,
  run pages and the phone app's role boards. A board row averages several dungeons, so it can read "Own class in 2 of 3".
- The specialization is not used: a run knows it only for players whose own addon sent it.
- **Runs to test on, 31 December 2026:** the live site counts 37 tank and 36 healer runs with the meter in Stratholme: Service Gate, 18 and 21 in
  Lower Blackrock Spire, 17 and 17 in Upper Blackrock Spire and Scholomance, 11 and 11 in Stratholme: Main Gate, and 10 or fewer elsewhere. Spread over three or four
  classes, hardly any class reaches 20 yet, so most grades will read "All tanks", "All healers" or "All DPS" at first. No tank or healer is ranked.
- Not in this change: the addon's Role grades page text, and any weight. Weights, the tank time part (full clears only) and the 10 and 20
  are looked at again with G8 about 10 January (`npm run grades:class-check` on the server shows both versions side by side, read-only).
- The dungeon score is based on time and does not change.

## Early grades from 10 runs (version 3, 26 December 2026)

Kevin's pick ("Merge, early at 10") for healers and tanks, who are one a run. When fewer than 20 but at least 10 runs of the role compare
in the whole dungeon, the run gets an early grade (`roleGradeOf` 10 to 19, `isEarlyGrade`). The level band is not used for it, and
avoidable damage still waits for 20. Study: typical error 10 points, against 7 with 20 runs.

- Marked everywhere: "~62" on the website and the in-game card (with one line saying what ~ means), "early grade 62" on the Discord card.
- It travels to the game as `e`, not `r`: an addon or companion that cannot mark it shows nothing.
- Never counted on a role board, in the guild's boards or in the group finder's scores; those ask for `roleGradeOf` 20 or more. A character
  page shows early grades only for a role without any full one.
- It becomes a full grade by itself at the first regrade with 20 runs.

## Why there is no grade yet (26 December 2026)

A run without a grade used to say nothing. Every regrade now counts the gradable runs of each role and dungeon (in memory,
`gradeProgress` in role-grades.ts), and `roleWaitsOf` turns that into one number per card row: `w` = how many more runs of the role the
dungeon needs for its first (early) grades, 0 = the game's meter gave no numbers for that player. The companion passes `w` on, the addon's result card writes one
line from it (`results.gradeNote`), and the website says it under a run's party, on the character page and on the role boards
(`progress` in roles.json). Nothing is said before the first count after a restart, outside the season, or for a player who was there
for less than half the run. The 20-run rule itself did not change.

## Not done yet (next steps)

- In-game role board in the addon (Guild > stats table or Dungeons): needs a small standings field.
- Grade on the Discord run card (the card is drawn at import, before the grade exists; could edit it after the next regrade).
- Phone app view of the role boards.
- (Built 16 Dec 2026, ships with 10.0.3) Avoidable damage (meter type 8): the addon reads it with each run as an optional `a` (a missing or
  hidden type 8 list never stops the other numbers), the companion sends `avoidable`, carried records `ma`, the bot stores
  DungeonRunPlayer.meterAvoidable. Every role's grade gets an "avoidable damage per second, lower is better" part with weight 0.25 beside
  the parts above (a fifth of the grade; DPS becomes 64/16/20). It counts only in a run where someone took some (an empty type 8 list
  means Forever does not fill it, and then nothing changes) and once 20 players of the group carry it. Rules version 2. Deaths (type 9)
  are still not read: the addon already counts deaths itself.
- Peer sharing of meter numbers (an addon-only party member's numbers reach the bot only through a reporter who read them).
- Tune the weights after the first weeks of real data (season-start measure, like the time targets).
