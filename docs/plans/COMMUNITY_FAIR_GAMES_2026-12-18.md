# Fair community points across games (18 December 2026)

Owner ask: "audit current achievements and point scoring, how can we add achievements for Path of Exile 2 players and points
for other games, right now people that play WoW have a huge advantage over the community leaderboards and Discord activities."
Owner choice the same day for PoE 2: **Discord activity only** (no PoE 2 tracking, no screenshots review queue, no PoE account link).

## Audit (main at 75bb279a, plus the 7 December production review)

The community score is the Discord ledger plus game points added at display time (`community-ingame.ts`). Before this change
only WoW play produced game points.

| Weekly most | Anyone (any game) | WoW only |
| --- | --- | --- |
| Chat (messages + reactions) | 112 | |
| Shared voice | 112 | |
| Daily dice | 14 to 35 | |
| Helper thanks | 45 | |
| Dungeons | | 125 |
| PvP (battlegrounds 50, duels 27, open world 25) | | about 100 |
| Raids (ledger, `open-raid.ts`) | | 45 |
| **Best week** | **about 305** | **about 575** (305 + 270) |

Officer activities (gaming nights up to 50, challenges up to 60, quizzes up to 20 each) are open to any game but have no weekly
bound. Production data from 7 December (no fresh read was possible from a cloud session): a median dungeon runner adds 31 to 50
a week, a heavy one about 93, and raiders also sit in voice.

Achievements: 116 catalogue rows, 66 of them need WoW data, 50 read Discord activity, **none for PoE 2** (its six tracking rows
were retired on 7 November). The weekly MVP, monthly podium and 50/150/300 milestone badges all read the WoW-boosted score.

## What changes

1. **One shared weekly game ceiling: 125** (`scoring().games.weekCap`, overridable in `COMMUNITY_INGAME_SCORING`). Per Discord
   user and reset week (Tuesday 15:00 UTC), every game source together: WoW dungeons, battlegrounds, duels, open-world PvP,
   raids, and every game-tagged gaming night or challenge. When a week passes 125, each source of that week is scaled by the
   same factor. A median WoW week is untouched; only the heaviest weeks drop (575 best week becomes about 430).
2. **Gaming nights and challenges can be tagged with a game** (`/gaming create game:` and `/challenge create game:`,
   autocomplete: WoW, PoE 2, Diablo II, Diablo IV, Other). A tagged activity's points count as that game's points under the same
   ceiling, so a PoE 2 player reaches the same 125 a week as a WoW player through PoE 2 nights and challenges. An activity in a
   WoW or PoE 2 season takes that season's game. Untagged activities stay community points, as before.
3. **Raids count as WoW game points** (references `raid:` and `raidlead:`), inside the ceiling instead of on top of it.
4. **The board shows the split per game** once another game has points: the card columns become Discord / WoW / Other games
   (they stay Discord / Dungeons / PvP otherwise), and the text split adds `🎮 PoE 2 N`. "My points" shows the same.
5. **PoE 2 achievements from Discord activity** (catalogue version 10, 124 rows): PoE 2 gaming nights attended (1, 5, 15, 30)
   and PoE 2 challenges approved (1, 5, 15, 30), with their own badges and a "Path of Exile 2" website section. They follow the
   PoE 2 community switch (`ACTIVE_GAMES`), not the PoE 2 tracking switch, which stays off. Another game gets the same ladder
   with one `activityLadder(...)` call.

What does not change: the spendable balance (only the earned score and rank see the ceiling), closed seasons (frozen standings;
seasons begun before 1 November keep the legacy scoring, which has no ceiling), the PoE 2 tracking switch, chat and voice caps.

## Not done (owner calls)

- A fresh read-only production audit of the last weeks (needs the PC session; the numbers above are from 7 December).
- Officers tagging PoE 2 nights and challenges is what gives PoE 2 players their game share: worth a line in the next
  organizer guide or announcement once deployed.
