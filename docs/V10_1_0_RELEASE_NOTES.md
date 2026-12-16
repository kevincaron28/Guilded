# Guilded 10.1.0 release notes

Prepared 16 December 2026 for 17 December. 10.0.3 never shipped on its own; its fixes are here with the 10.1 features. Protocol 2, WoW Forever only. Migrations 20270430090000_raid_same_person to 20270503090000_pvp_death_killer (already applied with their PRs) and 20270504090000_meter_avoidable (applies at the bot deploy). New addon files Modules\EnemyList.lua and Modules\StreamerMode.lua: restart the game after updating (a /reload does not load it).

Checks: docs/V10_1_0_RELEASE_ACCEPTANCE.md. Test and ship plan: docs/V10_1_0_TEST_AND_SHIP_PLAN.md.

Addon (Guilded, Guilded Dungeons, Guilded Duels):
- Gank log and enemy list for world PvP (#1701); the enemy list in game and the killer's name on PvP deaths (#1708).
- The addon no longer whispers a guildmate who just logged off or switched characters: the game's "has gone offline" line stops every queued and new whisper to that name, the game's leftover "No player named" lines stay hidden for 5 minutes, and a whisper the player types still shows its line. A first name shared by several characters is never whispered (#1710).
- The Guilded window's X closes it in combat. The button used the game's panel call, which does nothing for an addon window during a fight; it now hides the window itself, as Escape and the minimap button do. The player picker's X too (#1712).
- The end-of-run card knows the targets of Sunken Temple and the 14 other Season 2 endgame routes (Zul'Farrak, Maraudon, the level 60 dungeons and others): its built-in route list held only the 18 routes of October 2026, so those runs said "No public target for this route" (#1713).
- Raid boss kills are kept when WoW Forever hides the fight's success, the encounter id or the group's names while the fight lasts. A hidden id falls back to the fight that started; a hidden success is checked out of combat against the raid lock (BOSS_KILL confirms it at once); the group is read at the pull, out of combat and on roster changes. A kill that can't be confirmed is said in chat ("Guilded could not tell whether X died") (#1714). The 10 known Hyjal Summit boss names are filled in, so a hidden Hyjal kill can still be named and confirmed (#1724).
- Each dungeon run records every player's avoidable damage from the game's meter when it lists it; a missing or hidden list leaves the other numbers alone (#1720).
- The meter's fight length is read under WoW Forever's field names (durationSeconds and maxAmount first, then the older names, then C_DamageMeter.GetSessionDurationSeconds). It stayed 0 before, so run cards showed no DPS/HPS line and carried runs sent no meter numbers (#1728).
- Chat filters use ChatFrameUtil.AddMessageEventFilter first; Guilded Games holds its chat lines while chat is locked down (#1728). Checked against the wowaddons.gg Forever API reference: docs/FOREVER_API_REVIEW_2026-12-16.md.
- Streamer mode: `/guilded streamer` (on, off, status) or the box in Settings > General > Streaming hides gold amounts, the Discord name and IDs, the guild's enemy list names and notes, character IDs and problem reports in Guilded's windows, tooltips and chat lines, and shows a small "streamer mode" line at the top of the screen. Each part has its own switch (`/guilded streamer hide <part> on|off`); the PR line in item tooltips is opt-in. Saved per account (#1731).

Companion: Electron 45.7.0 (#1694); passes on avoidable damage only when the addon read it (#1720).

Companion (10.1):
- Raid plans as members' Discord status: the companion shows your next raid you answered "I'm in" to ("Raiding Hyjal Summit tonight, with Pull Before Ready") on your Discord profile, with a button to the guild page. On by default; off under Advanced > Discord status, where officers also see the server-wide switch. Test raids and test servers never show. Bot migration 20270505094500_raid_status (#1734).
- GoldCandle prices filled in: about every 30 minutes, when GoldCandle is installed, the companion downloads the GoldCandle app's latest prices for this PC's house and writes `AddOns\GoldCandleData\Prices.lua`, so the Post tab has prices before your first scan. Own fresh scans win; prices older than 14 days are ignored; `/gc market` shows the house, count and age, `/gc market off|on`; `"goldCandlePrices": false` in the companion settings turns it off (#1738).

GoldCandle 0.5.2 beta (its own CurseForge project, uploaded beside 10.1.0): the Craft tab reads WoW Forever's profession window (C_TradeSkillUI) for rank, known recipes and reagents and crafts again, merchants are read through the current merchant calls, the level route plans recipes a trainer or merchant teaches, a 7-day price chart on Alt, Ledger > Alts, Great deals on the Buy tab and a Sell junk button (#1690; full list in addon/GoldCandle/CHANGELOG.md). From 0.5.1: commodities are told apart by asking the auction house about the item in your bags, and prices stay in your faction's house when the game does not know your faction yet at login (#1728); the cheapest level-up route and buying recipes from trainers, merchants or the auction house (#1687).

Bot (with this deploy):
- `/guilded profile` and `/guilded runs` work in any server, the bot's DMs and group DMs once a member adds Guilded to their own Discord account (User Install). Private by default; `share` posts public data only and respects "Hide my profile", public run sharing and board hides. Needs User Install ticked in the Discord Developer Portal (#1736).
- Raid night shopping list: the raid night check (about 4 hours before each planned raid) and `/readiness` list every signed-up raider without a flask or food buff, the flask and food that fit their role, today's lowest buyout on the server's GoldCandle auction house and up to three guild crafters from the addon's recipe scan. Read only: nothing is bought or sent (#1732).
- The raid kill card is an end-of-boss screen: the raid's painting, "Boss defeated" and the boss's name, the fight time and the week's progress, and every raider as their class portrait with their name in class colour (#1716). Hyjal Summit cards use the known boss names and count "x/13 this week"; its painting is a marked placeholder for now (#1724).
- Role grades give "less avoidable damage per second" a fifth of every role's grade (DPS: 64% damage, 16% interrupts, 20% avoidable). It counts only in runs where someone took some and once 20 players of a group carry it; other runs are graded as before (#1720).
- A Battle.net sign-in confirms the member's linked characters that Blizzard lists for WoW Forever (#1719).
- Members see their guild's gank log and enemy list on the website at /me/gank-log (#1715).

Bot (already live): raid chat congratulation cards for boss kills and raid achievements (#1703); each raid's voice channel named after its raid (#1709); welcome DMs with numbered steps that follow the server's DM choice, one pinned guide and the companion's direct download link (#1702, #1704, #1707); opt-in character link reminder (#1706).

Store: 10.1.0.0 once the earlier submission passes certification (the companion changed).
