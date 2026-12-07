# Community points balance review (7 December 2026)

Owner ask: "analyse current community points and make sure the system is balanced." This review is from the code on main
(a12acbc) and PR 1510 (open raids). The read-only production query is written (section "Production check") but was not run yet:
it needs the owner's OK to reach the server from his PC. The numbers below are code limits, not observed behaviour.

## Where community points come from

A member's community score (the board, MVP of the week, monthly podium, 50/150/300 milestones) is the Discord ledger
(`CommunityPoint`, kinds AWARD and REVERSAL) plus in-game points computed at render time (`community-ingame.ts`, never written
to the ledger, never spendable). The spendable balance is the ledger only.

| Source | Value | Limit before this change | Most a member can earn in a week |
| --- | --- | --- | --- |
| Messages | 1 | 5 min cooldown, 10 a day | 70 |
| Reactions received | 1 | 6 a day, 3 per message, 2 per giver per day | 42 |
| Shared voice | 2 per 15 min (officer choice 1 to 4) | 240 min a day = 32 a day (owner profile 120 min x 4 = 32) | **224** (448 at 4 per block and 240 min) |
| Poll vote | 1 | once per poll (officer polls) | a few |
| Daily dice | 2, or 5 on 90+ | once a day | 14 to 35 |
| Helper thanks | 15 | 3 a week, officer-reviewed | 45 |
| Gaming night attendance | 25 default | officer value, up to **1000** | uncapped |
| Challenge (reviewed proof) | 30 default | officer value, up to **1000** | uncapped |
| Quiz (one right answer) | officer value | 1 to **1000** | uncapped |
| Dungeons (in-game) | raw / 5 | 500 raw per reset week | 100 |
| Battlegrounds (in-game) | (15 + 5 win) / 3 | 150 raw per week, soft returns | 50 |
| Duels (in-game) | (5 win, 2 loss) / 3 | 80 raw per week, soft returns, rematch half | 27 |
| World PvP (in-game) | 5 per kill/defend/call / 3 | 75 raw per week | 25 |
| Raids (PR 1510, not merged) | 10, +10 leader | none at first; the raid thread is adding a 60 min minimum, verified attendance and a 30 a week cap | was uncapped |

Spending: point lotteries (`SPEND`) and their refunds. Spending never lowers the earned score or rank.

## What is out of balance

1. **Shared voice outweighs everything else.** 224 a week from voice alone is more than all in-game play put together (about 200)
   and twice the chat cap. It is also the most passive source: two eligible members in a channel, muted listeners count. Raiding
   and dungeon groups usually sit in voice too, so they collect it on top of their game points.
2. **Officer activities have no real ceiling.** One quiz click or one gaming night can be set to 1000 points, more than a month of
   anything else, and the board, MVP and podium follow it.
3. **Open raids could be farmed** (PR 1510 before its guards): any member could open a raid, mark friends present, end it at once
   and repeat, 10 each plus 10 for the leader, no weekly limit. The raid thread is fixing this inside PR 1510.
4. Smaller: raid points in PR 1510 are written straight to the ledger (no community lock, no milestone badges) and corrections
   delete rows instead of writing a reversal. Passed to the raid thread.

Everything else is in range: chat (messages and reactions, 112 a week) sits with dungeons (100) and PvP (about 100), helper thanks
are reviewed, and the dice is small.

## Balanced table (this PR)

Target: a strong week of any one kind of play is worth about 100 to 115.

| Family | Weekly most | Change |
| --- | --- | --- |
| Chat (messages + reactions) | 112 | none |
| Shared voice | **112** | new fixed ceiling of 16 voice points a day, whatever the season's minutes and rate (2 h at the default rate, 1 h at 4) |
| Dungeons | 100 | none |
| PvP (battlegrounds + duels + world) | about 100 | none |
| Raids (PR 1510) | 45 recommended | recommended 15 per raid, +15 leader when 5+ showed up, 45 a week cap, 5 members minimum (the raid thread owns the code) |
| Helper thanks | 45 | none |
| Gaming night / challenge / quiz | 50 / 60 / 20 per activity | new ceilings; officers still choose any value up to them |

Why these values:
- Voice 16 a day keeps two hours of evening voice fully paid at the default rate, and stops idle voice from beating real play.
  A day that already earned more before the change keeps its points.
- Ceilings on activities keep officer events meaningful (a gaming night is still worth two to three days of chat) without letting
  one activity decide the month. Existing activities saved with a bigger value pay the ceiling from now on; a challenge approved
  before the change is reversed by exactly what it gave.
- Raids at 15: a clean dungeon run is about 20 community points; a 2 to 3 hour raid is worth at least that once voice is counted
  too. The 45 cap covers one lockout plus a leader bonus.

## Production check (still owed)

`points-audit/audit.sql` in the project files: 13 read-only, aggregate-only queries (ledger by source, per member-week
percentiles, the top five's sources, daily caps hit, active season rules, spending, balances, dungeon and PvP weeks, raid sizes).
Run it on the bot server inside a read-only transaction; if voice turns out to be a small share of real scores, the 16 a day
ceiling can be raised in `VOICE_DAILY_POINTS_CAP` (`src/services/participation-rules.ts`).
