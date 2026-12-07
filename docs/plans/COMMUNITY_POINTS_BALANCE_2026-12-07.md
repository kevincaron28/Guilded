# Community points balance review (7 December 2026)

Owner ask: "analyse current community points and make sure the system is balanced." This review started from the code on main
(a12acbc) and PR 1510 (open raids); the read-only production check ran the same day on the owner's OK (section "Production data").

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
| Dungeons | **125** | divide by 4 instead of 5 (owner choice after the production data, second PR); a heavy week of about 370 raw is 93 |
| Guild dungeon runs | inside the 125 | owner ask: a run where 80%+ of a group of 4 or more are guildmates counts x1.5, 60%+ x1.25, pugs x1 (second PR) |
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

## Production data (7 December 2026, last 35 days, read-only)

`points-audit/audit.sql` in the project files, run on the production database inside a read-only transaction; aggregates only.

- Ledger by source: shared voice 10,060 points, messages 1,545, dice 68, reactions 18, polls 7, reversals -20. No spending yet.
- Voice was 88.8% of the points of each week's top five earners. 255 of 593 member-days (43%) hit the 32-a-day voice cap.
- Per member-week: voice median 54, p90 191, top 256; messages median 10, p90 45.
- Dungeons, raw per member-week: median 125 to 200, p90 about 370, top 825 (25 to 40 community points at 1/5 for the median).
- PvP: 4 counted duels, no battlegrounds, 152 open-world actions by 15 members. No raid ended in 60 days.
- Five active Discord seasons; one with 29 earning members. One season used 120 minutes at 4 points a block (also 32 a day).

Conclusion: the code-only finding held. The 16-a-day voice ceiling (PR 1511, live 7 Dec 15:54 UTC) brings the top voice week from
256 to 112 for every season. Dungeons then divide by 4 so a heavy dungeon week (about 93) sits next to a heavy voice week (112) and a
median runner earns 31 to 50.

## Guild runs (second PR)

Owner: "make sure dungeon points are balanced and reward more points for guild runs". In the community score only (the dungeon
ladder and ratings are unchanged), each positive dungeon award is weighted by its run's group before the weekly bound:

| Group (4 or more players) | Weight | A first clear of a route (75 raw) |
| --- | --- | --- |
| 80% or more guildmates (4 or 5 of 5) | x1.5 | 28 community points |
| 60% or more (3 of 5) | x1.25 | 23 |
| fewer, or a group under 4 | x1 | 19 |

Guildmates are players linked to this guild's members or reported in the guild by the addon. Anti-farm: the weight multiplies what
the dungeon rules already give (repeats of a route in one week give 50% then nothing, the final boss must be killed), the 500 raw
weekly bound still applies (125 community points, reached after about four guild clears instead of seven pug clears), duos and
trios get no weight, and negative officer adjustments are never weighted. Values live in `COMMUNITY_INGAME_SCORING`
(`dungeons.guildFull`, `dungeons.guildMost`) without a code change. Seasons ended before 1 November keep their old numbers.
