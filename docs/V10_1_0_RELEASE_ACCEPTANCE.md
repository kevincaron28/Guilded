# 10.1.0 release acceptance

Status: prepared 16 December 2026. Owner, 16 December 2026: tonight's release becomes 10.1 ("mergr now tonight is the 10.1 deploy"), then "release is tommorow AM after limit resets and you do all testing". The PC session runs docs/V10_1_0_TEST_AND_SHIP_PLAN.md and records results here. (10.0.3 was prepared 15 December and never shipped on its own.)

| Provider | State |
| --- | --- |
| GitHub | v10.1.0 to publish; site/releases.json to sign. |
| Installer | server (+ .prev-10.0.2) and the R2 mirror. |
| CurseForge | Guilded, Guilded Dungeons, Guilded Duels 10.1.0. |
| Microsoft Store | 10.1.0.0 once the earlier submission has passed certification (the companion changed). |
| Bot | back up, deploy main head (migrations 20270504090000_meter_avoidable, 20270505094500_raid_status 20270505150000_raid_alliances and 20270506120000_hardcore_deaths apply at start); each server gets one "Guilded 10.1.0 is live" post. |

## Checks owed (in game)

- A guildmate logs off or switches characters: no "No player named" lines appear.
- `/guilded diag` shows "<name> is offline: a ... whisper was not sent" or that the game's line was hidden.
- A /w typed to an offline player still shows the game's line.
- Open the window from the minimap during a fight and close it with its X: it closes.
- Finish a Sunken Temple (or another Season 2 endgame) run: the run card shows a target, not "No public target for this route".
- The enemy list opens in game, and a PvP death shows the killer's name.
- Kill a raid boss: no "Guilded could not tell whether X died" line, and after the deploy the kill card appears in raid chat (#1714, #1716).
- `/guilded probe meter` after a dungeon pull: avoidable damage (stats.a) shows a total, not secret or empty (#1720).
- After a dungeon run, its run card shows the DPS/HPS line (#1728).
- GoldCandle at the auction house: right after login, prices are filed under your faction, not Neutral; a stackable reagent in your bags is treated as a commodity (#1728).
- `/guilded streamer on`: a "streamer mode" line shows at the top of the screen, and guild bank gold, your Discord name and the enemy list names are hidden in Guilded's windows; `/guilded streamer off` brings them back (#1731).
- GoldCandle 0.5.2: open a profession window; GoldCandle's Craft tab lists your rank and known recipes, and its pane beside the window crafts (#1690). The full 0.5.2 test list is in ROADMAP.md S12(d).
- After the deploy, with a raid planned within a week and someone missing a flask or food after a `/guilded consumes` scan: `/readiness` shows a "Raid night shopping list" box with the item, its price on the AH and a crafter (#1732).
- After the deploy, with User Install ticked in the Developer Portal: add Guilded to your own Discord account, then `/guilded profile` in a DM shows your profile only to you (#1736).
- Discord status: with Discord open and "Share your activity" on, answer "I'm in" to a raid in the next 24 hours; within 5 minutes your Discord profile shows it; untick Advanced > Discord status and it clears (#1734).
- GoldCandle prices: the companion log says "GoldCandle prices filled in (…, N items)", `AddOns\GoldCandleData\Prices.lua` exists, `/gc market` names the house, faction, count and age, and the Post tab shows prices before any scan (#1738, roadmap GP5, GP6).
- Hardcore: `/guilded hardcore` says on; on a Hardcore realm character, `/played`, then after the companion's upload `/leaderboard board:survivors` lists the character; a death (or a throwaway level 1 Hardcore character) posts a death card within a minute of the next upload; a test member gets none (#1739, migration 20270506120000_hardcore_deaths).
- Alliance raids: on two test servers, create, invite, join, share a raid, sign up, attendance, loot and ledger, leave, as in docs/RAID_ALLIANCES.md; `/raid alliance info` lists both guilds and the shared copy appears in the partner's sign-up channel (#1737, migration 20270505150000_raid_alliances).
- Older owed checks: docs/V10_0_2_RELEASE_ACCEPTANCE.md.
