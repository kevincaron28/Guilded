# 10.1.0 release acceptance

Status: prepared 16 December 2026. Owner, 16 December 2026: tonight's release becomes 10.1 ("mergr now tonight is the 10.1 deploy"), then "release is tommorow AM after limit resets and you do all testing". The PC session runs docs/V10_1_0_TEST_AND_SHIP_PLAN.md and records results here. (10.0.3 was prepared 15 December and never shipped on its own.)

| Provider | State |
| --- | --- |
| GitHub | v10.1.0 to publish; site/releases.json to sign. |
| Installer | server (+ .prev-10.0.2) and the R2 mirror. |
| CurseForge | Guilded, Guilded Dungeons, Guilded Duels 10.1.0. |
| Microsoft Store | 10.1.0.0 once the earlier submission has passed certification (the companion changed). |
| Bot | back up, deploy main head (migrations 20270504090000_meter_avoidable, 20270505094500_raid_status 20270505150000_raid_alliances and 20270506120000_hardcore_deaths apply at start); each server gets one "Guilded 10.1.0 is live" post. |

## Results, 17 December 2026 (PC session on DESKTOP-QLI338Q)

Section 1, automatic:
- npm ci (root and companion-app), prisma generate, tsc --noEmit, npm run lint, validate-addon.mjs: pass.
- npm test: run locally twice. The first run had no test env in the fresh worktree (84 files failed on the missing DISCORD_TOKEN); the second, with CI's env, was too slow on this PC and was stopped. The full suite is gated by the PR's "checks" job (Postgres, same env), which passed on every push.
- build-zips.mjs --apply, companion dist (Guilded Companion Setup 10.1.0.exe), companion:selftest ("selfTest":"ok"), goldcandle:zip: pass.
- Companion 10.1.0 installed on this PC: "GoldCandle prices filled in (US pvp, 7676 items)" and AddOns\GoldCandleData\Prices.lua written (GP5): pass.

Section 2, in game (addons installed by copy; old folders and SavedVariables in backups/addon-before-10.1):
- Lebowski Banker (Orgrimmar): /guilded version 10.1.0, no Lua error window; /guilded hardcore answers ("This character is not on a Hardcore realm"); /guilded enemies answers (the guild list is empty and it says so); /guilded streamer shows "Guilded streamer mode: private info hidden" at the top, and turns off again; /guilded diag shows offline whispers hidden ("is not online: hid the game's line") (#1710): pass.
- GoldCandle on Banker: /gc market "US PvP, Horde, 7676 items, from 2 h ago" (GP6); Post scan at the auction house priced 35 items; prices filed under "PvP - Horde", no Neutral (#1728): pass. Details in docs/GOLDCANDLE_INGAME_REVIEW_2026-12-17.md (PR #1755).
- Lebowski Holyroller (Felwood): /guilded probe meter "API true, available true, in combat false ... a=0/0" (solo, no fight): pass.
- Not run in game: combat close (#1712) and a fight before the meter probe. No enemy was within reach of Holyroller's spot and the banker is level 1 in a city. Covered by the Lua suite; owed on a later night.
- Review fix #1752 (RaidProgress.lua) reinstalled; /reload clean.
- Polish found in game: help lines with "|" printed garbled (WoW escape codes); fixed in #1755.
- WoW lost its graphics device once (gx.log "Device context was lost", 07:19 Toronto) and dropped to the login screen; restarted with Battle.net Play. Not caused by the addons.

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

## Ship, 17 December 2026

- PR 1757 (Race to 60 board timeout, French guide links) and release PR 1742 merged; main `be981516`.
- Bot deployed with `redeploy-oracle.bat --yes`: DB dump `/home/ubuntu/guilded-recovery/2026-12-17T13-48-59-954Z` (14 MB), the four migrations applied at start, previous app kept at `/opt/guilded.previous.lr0rAyIo`, about 23 s downtime. `/health`: ok, botVersion 10.1.0.
- GitHub release v10.1.0 (latest) with the zips, SHA256SUMS and the installer.
- Installer 10.1.0 on the bot server downloads and on R2 (`dl.kcaron.top`), both names.
- CurseForge: Guilded 10383077, GuildedDungeons 10383078, GuildedDuels 10383079 (in CurseForge review); GoldCandle 0.5.2 uploaded as Beta to project 1856816 (processing).
- Site feed: `site/releases.json` points to 10.1.0 and is signed (this PR); `guilded.curseforge` follows once CurseForge publishes the files.
- Discord after the deploy: `/lead readiness-raid` answers privately with the raid check (Barrow Deep, nobody signed up yet, so no shopping list box: correct, it lists only signed-up raiders missing a flask or food); `/leaderboard board:survivors` answers with its empty state in K Caron Projects.
- `/guilded profile` in the Guilded DM: Discord answered "Unknown Integration" and the bot never received it. Kevin's own account has not added Guilded as a user app yet (Add to My Apps); owed, needs his click.
- Alliance raid steps: not run. Only one server with the bot is left (Kevmister28's server and the Guilded fresh test servers were removed 15 December); needs a second test server with the bot, Kevin's call.
