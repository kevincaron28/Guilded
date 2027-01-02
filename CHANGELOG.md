# Changelog

## 10.5.1 — prepared 1 January 2027

A small release for the companion. No migration. Release notes: docs/V10_5_1_RELEASE_NOTES.md. Checks: docs/V10_5_1_RELEASE_ACCEPTANCE.md.

Companion: when the bot was removed from a Discord server, it says so with the server's name, stops retrying, and starts again by itself when the bot is back. Other servers keep syncing (#2179).

Addon: a run carried for a player without a companion holds up to 24 boss kills instead of 12 (#2182).

Bot, live since 2 January (bad76c7d): a clear answer for companions of a server it left (#2179), scores fair to long clears, difficulty 1 and realm spellings (#2182), the run picture's target (#2178) and design (#2176), and one sentence on role grades (#2180).

Store: a new companion build is needed (10.5.1.0).

## 10.5.0 — 1 January 2027

Fixes from the in-game test of 1 January with two accounts, and what was merged since 10.4.0. Migrations: 20270517090000_open_raids_leaders_only, 20270518090000_raid_planned_end and 20270519120000_role_grade_class. Each adds one column; the live bot already has them (322d1924 and later). Release notes: docs/V10_5_0_RELEASE_NOTES.md. Checks: docs/V10_5_0_RELEASE_ACCEPTANCE.md.

Addon: A sign-up that would replace another of your characters names it and asks for a second click. Same for Can't and Lead (#2168). The raid night check matches characters with a first and a last name. Before, it matched nobody on WoW Forever (#2168). Fair bench on the officers' Raid page: who sat out in the core's last eight raids, and which roles have more sign-ups than places. Advice only (#2116). Needs the new companion. "Who runs which version" on Officer, Tools: old versions first, a button to ask the guild, and the names to copy (#2115). A guild's raids no longer come back after you leave it. A raid does not end while an item is open. Runs saved by several group members show once. The Groups page names its Post a group button, and `/guilded groups` opens it (#2168). Roster, Buff coverage, the bottom message, Crafting's count and the dates on the raid pages are easier to read (#2168).

Companion: Every WoW account on the PC is listed by its characters. A second account is found by itself but sends nothing until you press Add, and Not mine is remembered. First setup asks which account is yours when it finds several (#2169). Says who joined the group you lead and copies `/invite Name`, ready to paste. Advanced page, Group invites, turns it off (#2164). Carries the fair bench list to officers (#2116). Electron updated (#1918).

Bot: Raids take an end time and any date, in every place that asks for one (#2089). Core schedules ask morning or evening when it is not clear (#2131). Setup has a switch that keeps open raids to Raid Leaders; it is off. A click made before a character was linked no longer replaces an active sign-up of the member's other character (#2168). One attendance percentage everywhere, over the raids a member was recorded in (#2163). Role grades compare players with their own class, and say so (#2124). Automatic posts on one screen, and less to type for officers (#2118). Officer lists answer in French on French servers (#2119). The setup reminder reaches every unfinished server once (#2120). A server the owner removed stays removed (#2078). For the phone app: open raids, raid supplies, best runs, gank log and guild health (#2156, #2157, #2165, #2166). Website: boss times on run pages (#2150), whole names and best runs on player pages, each dungeon once per guild (#2139), every player named on run cards (#2171), "tu" on the French leaderboards (#2128), hidden profiles also hide old spellings (#2138).

Store: a new companion build is needed (10.5.0.0).

## 10.4.0 — 31 December 2026 (prepared 31 December)

Raid nights in the game, everything held since 24 December, and the fixes of two in-game tests. Migrations: 20270515093000_goldcandle_guild_prices, 20270515100000_raid_supply_offers, 20270515110000_rules_role, 20270515130000_core_raids_private, 20270515120000_name_link, 20270516100000_honors_cleanup, 20270516110000_recap_channel, 20270516120000_honors_awards_channel, 20270516130000_core_strategies and 20270516140000_setup_half_reminder. All only add, except that core_raids_private also sets every existing raid core to members only. The live bot already runs 08d06b4a of 28 December, so check there first. Release notes: docs/V10_4_0_RELEASE_NOTES.md. Checks: docs/V10_4_0_RELEASE_ACCEPTANCE.md.

Addon: Raid recap card, `/guilded raidrecap` (#1941). Raid supplies, `/guilded supplies` (#1942). Raid night check on the Raid page, `/guilded raidcheck` (#1924). Post a dungeon group (#1896) or a battleground, arena or world PvP group (#1947) from the Guild groups page or `/guilded groups post`. Arena is not offered on WoW Forever. Every page and popup drawn from the real code and cleaned up, French accents included (#1931 to #1938). The tip request is gone from the game (#1940). Commands read a first and last name as one player (#1981). Early role grades from 10 runs of the same role and dungeon, marked ~. Only full grades, from 20 runs, count on role boards and in the group finder (#1998). No more red error when you right-click a player whose name the game hides, for example after a dungeon (#2001). Ready to promote: the button stays, greyed while the game answers, until the member reaches Member or Alt (#2016). Three small layout faults from the second game check: the Roster window opens clear of the menu, each waiting group on the promote page has its own "+N more", and the rules line on the group finder's Dungeons page stays clear of the first dungeon (#2033). A second wing done without leaving Stratholme, Blackrock Spire, Dire Maul or Scarlet Monastery gets its own run, in any client language (#2010). 217 recipe amounts follow Blizzard's December hotfixes (#2004). Role grades are marked as beta (#2009), and copies of one clear are graded once (#2006). Role grades say why a run has none. Two cases that lost a run's meter numbers are fixed (#1994). The end-of-run card can show Season 3's scoring, where a run with skipped bosses gets a target that matches the bosses killed. Season 2 is unchanged, and Season 3 is not switched on by this release (#1980). Guild leader setup in the first-run window, `/guilded setup leader` (#1965). Hardcore page, `/guilded graveyard` (#1967). It shows by itself only on a Hardcore character; Hardcore opens on WoW Forever on 4 February 2027. One word per language for a raid core, a lighter blue for Shaman names and good scores, and German and Spanish screens fixed (#1978). The standings as a table (#1979), and bids and council answers as rows with an Award button that asks to confirm (#1985). Private core raids: shown to the core only, with an invite-only calendar event made by the addon of whoever created the raid (#2025). No more invites to guild sign-up events, which made the game show its calendar window (#2060). A raid answer, a group join or a supply promise stays visible after a /reload until Discord knows it, and waiting runs of this PC's other characters are kept (#2043). Dungeon wings and the missing Barrow Deeps and Hyjal Summit bosses are named (#2062). A last look at every screen: standings buttons stay in view, and short texts fit in French, German and Spanish. Easier to start: Home shows the setup until it is done, empty pages say what fills them, and a member gets a Raid sign-up button there. A won item you still owe someone counts 4 hours of trading on WoW Forever and Retail (#2064). MS over OS, +1 as a core's loot method in the game, with `/guilded void loot` (#2069). Every row of buttons follows the real width of its words at every window size, the loot page speaks the core's own loot method, a moved raid shows its new hour, and GP is announced only when it is recorded (#2092).

Companion: Waiting runs and clicks no longer get stuck because of a damaged file, a record over 2 KB, a wrong PC clock or a first request that fails (#2043). Writes the private raids of the player's own cores for the addon, apart from the guild's raids (#2025). Carries the raid night check, the supplies, the size of a posted group and the role grade reason between Discord and the game. Installs the addon for Mists Classic too (#1987). Not tried on a real Mists install yet. Fresh GoldCandle price scans are shared between guildmates, item prices only, and streamer mode hides names in its window (#1907).

Bot: Weekly recap on one card (#1874) with full clears only, one row per wing (#1964), and one colour style for all posts (#1905). A guild invite request stays until the player is really in the guild or an officer handles it (#1916). Optional rules role in `/setup` (#1950). The applicant role comes back for returning members (#1944). Boards, recaps and guild pages follow each guild's own WoW version (#1990), and Retail guilds get a Mythic+ keys board (#1991). Discord and the guild page name the same dungeon records (#1986), and the website counts each dungeon once (#2000). Sign-ups, applications and setup offer the classes of each WoW version (#2003). The weekly WoW report card thanks guild bank donors (#1945). Raid cores are private: their raids are posted publicly only when an officer recruits (#2024, #2026). `/core add` names a player with no linked character and can link one right there (#2019). A character links by itself when its first and last name are one member's Discord name (#2020), and `/character` lets members confirm the main the bot guessed (#2029). Public runs are no longer hidden over the realm's spelling (#2028). Dungeon rankings: one card with a ranking per level group and shorter text (#2040). The weekly recap counts every new level 60 (#2039), and cards show the right professions for a character stored twice (#2037). Off until an officer turns them on: old honour cards clear themselves and promotion cards get a channel (#2036), and one recap channel holds the race to 60 and the weekly report (#2038). Stuck runs and posts start again by themselves, and private core raid reports stay private (#2042). A core or the guild can have its own strategies channel, with guides for Barrow Deeps, Hyjal Summit and Onyxia (#2046, #2050, #2052, #2056). Open raids record who came by themselves, and attendance lists show names (#2048, #2053). Group sign-up in Discord has a confirm button and says who is in (#2054). Runs over the daily limit count the next days, and boards say why they can't be posted (#2047, #2051). The weekly MVP and monthly top 3 can have their own channel (#2044). Every card names the dungeon wing, and Umbrinoth's kills count (#2061). One loot method per raid core, with MS over OS, +1 as a choice (#2068), and awards can be corrected from the raid's list (#2079). `/setup` and the settings work on every server and say what is missing (#2070), with fewer steps to a first raid (#2075). The guild page and the dungeon board keep a record for every wing (#2072). Private bot messages remove themselves a few minutes after their last use (#2032). Not tried in a real Discord server yet. The officer menu has one place each for raids, cores, members, points and settings (#2077). A server the owner removed or blocked stays out until the owner approves it again, and the automatic approval message has a Block button (#2078). An owner whose setup stopped halfway gets one reminder that names what is missing, with a Finish setup button (#2082).

Store: a new companion build is needed (10.4.0.0).

## 10.3.0 — 23 December 2026 (prepared 23 December)

The group finder is linked across Discord, the phone app and the addon; Discord sync takes every WoW version; Retail records Mythic+ keystone runs; and the bot changes merged since 10.2.0. Migrations 20270514120000_craft_push, 20270514130000_wishlist_drop_push, 20270514140000_bank_request_push, 20270514150000_announcement_pin_edit, 20270514160000_new_poll_push, 20270514170000_application_note_push and 20270515090000_trash_pull_play_counts (each adds columns or a table with defaults; check the live commit first, a PC session may have applied some). Release notes: docs/V10_3_0_RELEASE_NOTES.md. Checks: docs/V10_3_0_RELEASE_ACCEPTANCE.md.

Addon (Guilded): a Guild groups page (Dungeons > Groups, `/guilded groups`) lists the guild's open groups from the Discord group finder and the phone, with players, roles and what the leader needs; join, leave and invite from the game, sent through the companion (#1876). Addons (Guilded, Guilded Dungeons): on Retail a keystone run starts when the key goes in and ends on the game's own completion, with key level, affixes and the official timer (#1843). Guilded Duels is unchanged (its version follows the shared number).

Companion: signs in to an in-game guild of any WoW version and syncs that version's saved file (#1851); writes the guild's open groups for the addon and uploads its join and leave clicks (#1876).

Bot: group finder cards (dungeon, PvP and other groups) list each player with level, item level, score and runs, the group's averages, and a character picker on join (#1872); answers from the addon join and leave groups (#1876); Discord sync for every WoW version, with rosters, stats and raid kills by version (#1851, #1854); Recruit for a core on `/officer panel` (#1783); a stream's go-live post is removed when it ends (#1852); phone pushes and actions for crafting, members, wishlist drops, calls for help, bank requests, polls and applications (#1820, #1822, #1827, #1829, #1832, #1837, #1842); the leaderboards landing page stays up through restarts (#1871); heap limit 3072 MB (#1870).

Store: a new companion build is needed (10.3.0.0).

## 10.2.0 — 22 December 2026 (prepared 22 December)

The addons work again on the other WoW versions, in game only (owner, 22 December 2026: "In game only for now"), with a release file for each; Forever patch 1.60.2 counts as WoW Forever; and the bot changes merged since 10.1.2. Migrations 20270514100000_raid_signup_cleanup and 20270514110000_raid_push_settings (columns with defaults only). Release notes: docs/V10_2_0_RELEASE_NOTES.md. Checks: docs/V10_2_0_RELEASE_ACCEPTANCE.md.

Addons (Guilded, Guilded Dungeons, Guilded Duels): they load on Classic Era and Hardcore 1.15.9 (#1804), TBC Anniversary 2.5.6 (#1808), Mists Classic 5.5.4 (#1810) and Retail 12.1.7 and 12.2.0 (#1811), with each version's gear checks, level cap, raid buffs and battleground capture. Discord sync stays WoW Forever only: the companion and the bot still take Forever data only. Each version has its own zip (`-classic-era`, `-classic-tbc`, `-classic-mists`, `-retail` beside `-forever`) and its own CurseForge file (#1814). WoW Forever 1.60.2 (interface 16002) counts as WoW Forever in the addon, companion and bot (#1803).

Bot: Druid bear tank pick and role emojis in the spec menus (#1806); raid reminders, time changes and cancellations reach a phone only for raids its member signed up for, with two new switches (#1807); raid signup channel cleanup, off by default (`/automation raid-cleanup`, #1809); the Discord dungeon group form in separate boxes and raid bosses suggested in `/raid create` (#1819).

Phone app (next Guilded app build, not this release): Raids page redesign (#1812), raid card answers (#1813), Raid prep, I'm away and My raid record (#1815), Crafting (#1818), Members (#1821).

Companion: recognizes WoW Forever 1.60.2 (16002), so it keeps syncing after that patch (#1803). A new installer and Store build are needed.

GoldCandle 0.6.2 beta (its own CurseForge project, #1801, #1802) is prepared separately.

## 10.1.2 — 22 December 2026

Two addon fixes from the 22 December fresh-install test on Kevin's PC, and the bot changes merged since 10.1.1. Guilded Dungeons and Guilded Duels are unchanged (their version follows the shared number); the companion is unchanged. Migrations 20270512120000_core_apply_minimums, 20270512130000_core_member_spec and 20270513100000_dungeon_finder_live (each adds columns or a table with defaults; check the live commit first, a PC session may have applied some). Release notes: docs/V10_1_2_RELEASE_NOTES.md. Checks: docs/V10_1_2_RELEASE_ACCEPTANCE.md.

Addon (Guilded): in Guilded > Guild, with the Dungeon board sub-tab open, Role grades and Duels work again; the locked dungeons pane covered their line and took the clicks (#1798). A brand-new install no longer reports the whole guild as new members on its first login ("497 new guild member(s) seen"); the first session prints no digest (#1798).

Bot: a core roster takes the spec written on the application when the addon has not reported one (#1784); the core card's Officer menu runs the whole core (roster, raid dates, size and roles, one-off raid, apply minimums), a Signups control for officers and raid leaders, DPS split into Melee and Ranged (#1789); generated cards post as plain full-width pictures (#1790); the roster follows each player's main, a Discord name that fits a character only asks "Is this your character?", and a named claim on someone else's character goes to the officer log (#1794); live dungeon finder stage 1 for the phone app and Discord (#1797); npm audit fixes (#1791).

Store: no new companion build is needed for 10.1.2 (the companion is unchanged); 10.1.1.0 can still be submitted.

## 10.1.1 — 21 December 2026 (prepared 20 December)

Fixes from the 17 December alliance raid test, the companion side of GoldCandle's other accounts and the bot fixes merged since 10.1.0. No addon change for Guilded, Guilded Dungeons or Guilded Duels (their version follows the shared number) and migrations 20270508120000_core_members_only, 20270509120000_invite_in_guild, 20270510120000_release_cleanup and 20270511120000_dungeon_post_cleanup (each adds columns with defaults; #1779 and #1780 are already live, so their two are applied). Release notes: docs/V10_1_1_RELEASE_NOTES.md. Checks: docs/V10_1_1_RELEASE_ACCEPTANCE.md.

Companion: GoldCandle sees the characters of your other WoW accounts on this PC. The companion reads each other account's GoldCandle data and writes their gold, level, professions and stock into `AddOns\GoldCandleData\Accounts.lua`, so they show in Ledger > Alts and at the mailbox (with GoldCandle 0.6.0 or later). Nothing leaves the PC (#1756).

Bot (live since the 17 December 17:24 UTC deploy): alliance raids, the host's post shows partner players moved off the waitlist (#1762); a raid post with a Discord event keeps its emoji out of the title link, so the title no longer shows as a raw `[title](url)` (#1764); the quick setup reply no longer stays on "Working on it" (#1765); new member journey fixes (#1763).

Bot (with this deploy, if not live already): the public leaderboards stop timing out with hundreds of guilds listed, and the bot's memory limit goes to 1.5 GB (#1775); one weekly game ceiling for community points across games, PoE 2 by Discord activity (#1773); posts for a deleted channel stop at once, the owner is told once, and one permission list for every invite link (#1771); Battle.net sign-ins show each listed character's realm and status (#1769); the 24 raid boss kill-card paintings (#1770).

Bot (merged 20 December): levels no longer lowered by an old relayed copy (#1777); nicknames without brackets when the name already shows the character (#1778); a "Members only" switch for raid cores (#1779); guild invites for a character already in a guild (#1780); older release posts removed once the new one is up, on by default (#1781); optional cleanup of ordinary dungeon run posts after 14 days, off by default (#1782).

GoldCandle 0.6.1 beta ships beside it on CurseForge: Craft tab rows pick before queueing, Level up follows the open profession window, GoldCandle moves beside the profession window, Shopping names the crafts each material is for (#1772, #1774).

Store: 10.1.1.0 once the earlier submission passes certification (the companion changed).


Bot and phone app 1.3.0 (22 December 2026): live dungeon finder stage 1 (#1797). The Groups screen updates by itself, shows only groups the chosen character can join (ruleset, faction, Hardcore, level, role), a timing rating and role grade beside each player (also on the Discord post), the leader's minimum score and "voice optional", and four group pushes with their own switches. Bot migration 20270513100000_dungeon_finder_live.
## 10.1.0 — 17 December 2026

10.0.3 never shipped on its own: its fixes ship here with the 10.1 features (Hardcore death cards, alliance raids, raid plans as Discord status, GoldCandle prices from the companion, `/guilded` anywhere, the raid night shopping list, streamer mode). Release notes: docs/V10_1_0_RELEASE_NOTES.md. Checks: docs/V10_1_0_RELEASE_ACCEPTANCE.md. Test and ship plan: docs/V10_1_0_TEST_AND_SHIP_PLAN.md.

Addon:
- Gank log and enemy list for world PvP (#1701), the enemy list in game and the killer's name on PvP deaths (#1708).
- No more "No player named" lines after a guildmate logs off or switches characters: the game's offline line now stops the addon's whispers to that name, and a first name shared by several characters is never whispered (#1710).
- The window's close button works in combat: opened from the minimap during a fight, the window can be closed with its X again (#1712).
- The end-of-run card shows the target for Sunken Temple and the 14 other Season 2 endgame routes instead of "No public target for this route" (#1713).
- Raid boss kills are kept when the game hides the fight's result, the encounter or the group: the kill is checked against the raid lock out of combat, and a kill it can't confirm is said in chat (#1714). Hyjal Summit's boss names are known, so a hidden kill there is still named (#1724).
- Each dungeon run records every player's avoidable damage when the game lists it (#1720).
- The damage meter's fight length is read again, so run cards show their DPS/HPS line and carried runs send meter numbers; chat filters use the game's current call first; Guilded Games holds chat lines while chat is locked down (#1728).
- Streamer mode: `/guilded streamer` (or Settings > General > Streaming) hides gold amounts, the Discord name and IDs, the guild's enemy list, character IDs and problem reports in Guilded's windows, tooltips and chat lines, with a small line at the top of the screen; each part has its own switch, saved per account (#1731).

Companion: Electron 45.7.0 (#1694); passes on avoidable damage when the addon read it (#1720).

Bot, with this deploy: `/guilded profile` and `/guilded runs` in any server, the bot's DMs and group DMs once a member adds Guilded to their own Discord account, private by default (needs User Install ticked in the Developer Portal) (#1736); raid night shopping list, where the raid night check and `/readiness` list who is missing a flask or food, the flask and food that fit their role, today's lowest GoldCandle auction house price and the guild crafters who can make it (#1732); the raid kill card becomes an end-of-boss screen with the raiders' class portraits, Hyjal Summit included with its "x/13 this week" count (#1716, #1724); role grades count less avoidable damage taken as a fifth of the grade, once 20 players of a group carry it (#1720, migration 20270504090000_meter_avoidable); Battle.net sign-in confirms the linked characters Blizzard lists (#1719); members-only gank log and enemy list page at /me/gank-log (#1715); the welcome message points World of Warcraft players to the Guilded addon on CurseForge (#1740); Trash Pull's Play Games Recall can sign in with a service account from the game's own Google Cloud project (`TRASH_PULL_RECALL_ACCOUNT_FILE`, else the raid sheet account), after Google refused every lookup from the other project (#1746); a shared `/guilded runs` or `profile` card leaves out runs of a board-hidden character (#1749); review fixes for Battle.net auto-confirm (#1751), alliance raid sharing (#1753) and waitlist messages, Hardcore count (#1754).

Bot, already live: raid chat congratulation cards for boss kills and raid achievements (#1703); each raid's voice channel named after its raid (#1709); welcome DMs with numbered steps that follow the server's DM choice, one pinned guide, the companion's direct download link (#1702, #1704, #1707); opt-in character link reminder (#1706). Migrations 20270430090000 to 20270503090000.

GoldCandle 0.5.2 beta ships beside it on CurseForge: the Craft tab reads WoW Forever's profession window, the level route plans recipes to buy, a 7-day price chart on Alt, Ledger > Alts, Great deals and Sell junk (#1690); commodities are checked against the item in your bags, and prices stay in your faction's house when the game doesn't know your faction yet at login (#1728); cheapest level-up route and recipe buying (#1687).

Companion and bot: raid plans as members' Discord status. The companion shows your next raid ("Raiding Hyjal Summit tonight, with Pull Before Ready") on your Discord profile, with a button to the guild page. On by default; turn it off in the companion under Advanced > Discord status, where officers can also turn it off for the whole server. Bot migration 20270505094500_raid_status. Test: with Discord open on the same PC and "Share your activity" on in Discord's Activity Privacy settings, answer "I'm in" to a raid that starts in the next 24 hours, wait up to 5 minutes (or open Advanced > Discord status), check your Discord profile shows the raid, untick the box and check it clears (#1734).

Companion and GoldCandle: the companion downloads the GoldCandle app's latest auction house prices about every 30 minutes when GoldCandle is installed and writes them into a small GoldCandleData addon, so GoldCandle shows a price on the Post tab before your first scan; your own fresh scans still win, and nothing posts by itself (`/gc market` shows the house, count and age; `"goldCandlePrices": false` turns it off) (#1738).

Bot: alliance raids. Two or three small guilds share one 20 or 40-man raid with one sign-up, one attendance record and one loot ledger (`/raid alliance`, docs/RAID_ALLIANCES.md). Officers opt in with a one-time invite code; partner guilds sign up on a copy of the post in their own sign-up channel, against the same role caps. Bot migration 20270505150000_raid_alliances. Test: the steps in docs/RAID_ALLIANCES.md. (#1737)

Addon, companion and bot: Hardcore death cards. On a WoW Forever Hardcore realm the addon records your own Hardcore characters, their time played (after `/played`) and their death (level, zone, killer); the companion uploads them (nothing when turned off, `/guilded hardcore on|off`); the bot posts a death card, `/leaderboard board:graveyard` and `board:survivors` (longest alive), officers `/bg hardcore` (on by default, channel). Migration 20270506120000_hardcore_deaths. Hardcore.lua is a new addon file: restart the game after installing (#1739).

Store: 10.1.0.0 once the earlier submission passes certification (the companion changed).

## 10.0.2 — 14 December 2026

Release posts and a companion Electron update. Release notes: docs/V10_0_2_RELEASE_NOTES.md. Checks: docs/V10_0_2_RELEASE_ACCEPTANCE.md.

Addon: version only.

Companion: Electron 45.6.1 (#1561).

Bot: new versions are posted in each server's Guilded announcements channel with highlights (#1684, migration 20270429090000_release_posts, already live). GoldCandle 0.5.0 ships beside it on CurseForge (#1685).

Store: 10.0.2.0 once 10.0.1.0 (Submission 32) passes certification (the companion changed).

## 10.0.1 — 14 December 2026

Stuck companions and lost run cards. Release notes: docs/V10_0_1_RELEASE_NOTES.md. Checks: docs/V10_0_1_RELEASE_ACCEPTANCE.md.

Addon:
- In-game calendar hours are read in the server's time zone (the Discord server's own, Toronto for Québec Gold), not the realm's; the sign-up panel shows the start on your own clock beside the realm time (#1679).
- Carried runs keep each outsider's guild, so Discord run cards no longer show "—" for players of other guilds (#1676).

Companion:
- One companion per PC: the website companion removes a leftover Microsoft Store copy (Guild Sync Companion) by itself, keeping its settings; a Store copy that finds the website install starts that one instead; when the Store is behind, "Check for updates now" opens the website download (#1680). A member's update had installed but the Store copy, still on 9.6.6, kept opening.

Bot and website: migration 20270428090000_pending_run_posts. The run cards an upload owes survive a bot restart: on 12 December a deploy restart lost a ranked run's card; they are now written down and posted at the next start (#1680). Already live: raid sign-ups without a realm lock (#1675), full names (#1677), guild names from Blizzard's Armory (#1678), calendar hours in the server's time zone (#1679). The companion page says the Store gets each version a few days later.

Store: newest package once 9.6.9.0 (Submission 32) passes certification (the companion changed).

## 10.0.0 — 13 December 2026

Role grades and role boards. Release notes: docs/V10_0_0_RELEASE_NOTES.md. Checks: docs/V10_0_0_RELEASE_ACCEPTANCE.md.

Addon:
- Role grades: every dungeon run records each player's numbers from the game's own damage meter (damage, healing, damage taken, interrupts, dispels, read out of combat, pets counted for their owner), the end-of-run card shows them with each player's 0-100 role grade, and a new Role grades page shows the tank, healer and DPS boards; `/guilded probe meter` saves what the meter exposes; meter numbers are carried for addon-only players (#1664, #1669, #1671).
- Calendar: a player signed up on Discord signs up on the in-game event by itself, whoever made the event; the event's maker or moderator invites Discord sign-ups missing from the event (Signed up, Tentative for a maybe, Standby for the waiting list), moves an event Guilded made when its Discord raid moves, and marks Out a player who said can't come on Discord; a Discord name with no linked character is matched to the guild character by first name; one change per click or key press, because WoW Forever refuses calendar changes from timers (#1670, #1672).
- No more "No player named" lines after any addon's whisper, not only Guilded's own (#1673).

Companion: exports the meter numbers with each run and writes the role boards (GuildedRoleBoards) into Standings.lua (#1664, #1671).

Bot and website: migrations 20270425090000_dungeon_meter, 20270425090000_public_boards_default_on and 20270426090000_role_grades. Role grades: each player's run gets a 0-100 grade against the same role in the same dungeon and level band this season (DPS within class once 20 runs allow it), recomputed every 15 minutes; the dungeon rating itself stays time-only, like Raider.IO; grades on the Discord run card, `/leaderboard tanks|healers|dps`, the website Role grades tab (/leaderboards/roles/, roles.json) and the character and run pages, the phone's Role grades view (#1664, #1669, #1671). Guilds appear on the public boards by default from now on (older runs stay private, a server the owner turned off stays off); character, guild and raid pages carry a "Get your guild on this board" strip, links carry ?ref= source tags, boards show in-game guild names (#1666). The in-game sign-up list leaves out a player already shown by their Discord name, and Discord sign-ups without a linked character reach the addon (#1670, #1672). Already live: one-click setup copies Québec Gold's welcome area, WoW role gate, PvP names and order (#1662).

Store: newest package once 9.6.9.0 (Submission 32) passes certification (the companion changed).

## 9.6.10 — 12 December 2026

Layer swap and crafting orders. Release notes: docs/V9_6_10_RELEASE_NOTES.md. Checks: docs/V9_6_10_RELEASE_ACCEPTANCE.md.

Addon:
- Layer swap: after moving to the helper's layer you leave their group by yourself, and Guilded respects the game's invite and group limits (#1646).
- Crafting orders browse by category and recipe, like Dragonflight's crafting orders (#1648), reworked after the in-game tests (#1653): rows light up on hover with a gold marker on the picked one, the whole "Guild can craft" line is clickable, a solid profession menu, one category open at a time, Projectiles (bullets and arrows) as its own category, search shows results across every category without opening a recipe, the mouse wheel moves a list 2 rows a notch with a gold position bar, the request form always fits the window with at least 4 crafters (online first) and "Ask anyone" beside the Crafters title, Favourites and Recent follow the profession filter, recipes without a level sort last. New file CraftCatalog.lua: restart the game after updating, /reload is not enough.
- Guilded's own window look: a slim gold frame, painted sidebar icons and a new GUILDED crest; the window is regrouped (Home, Guild, Dungeons, Raids, Crafting, Layer, then Officer and Settings), the dungeon board moves under Guild as a stats table, Dungeons holds My season, Runs and Group finder, the Layer page explains how a swap works, players who left the guild are hidden from Duels and the guild Standings (data kept) (#1654, #1655). New textures: restart the game after updating.
- Ready to promote finishes a climb through ranks in between: in a rank order like Member, Alt, Mute, Initiate the panel remembers for 3 days who the bot listed ready, keeps offering the next step for a member stuck half way (Mute or Alt), the buttons say how many clicks are left, and a Fix button moves back a member pushed past the rank asked for (#1659).
- Guilded Dungeons' end-of-run card scores with the active season's rules from the bot (level window, boss list) and shows "bosses N/M" in Raider.IO-style score colours, with the skip-time rule; improvement hints use the same level rule as the board (#1658).
- Guilded Dungeons and Guilded Duels: the same window look and translations (#1646, #1654, #1655).

Companion: writes the season's level rule and boss lists into Standings.lua for the run card (#1658).

Bot: the dungeon scoring review (#1658, migration 20270424090000_run_review_hold): boss lists from real runs (a boss killed in at least 60% of clears is required, so Solakar Flamewreath and other rarely killed bosses are optional and Maraudon's wing bosses required; the deploy rescores Season 2), skipped bosses cost time, a softer score curve, very fast runs held for review, endgame targets measured from real runs, Raider.IO-style score colours and hints with the season's level rule. The new rules switch on for the running Season 2 with the owner step `npx tsx scripts/season-rules-change.ts --review-fixes --apply` (`--restore` undoes it); crafting orders by category for the addon and the phone (#1648); the in-game Raid sign-up tab names the event maker as leader and counts unlinked answers (#1641); officers add community streamers who are not members (#1637); instant server approval and a call to action on guild pages (#1647); phone app 1.2.0 routes (#1645); owners and admins add a game to their server in one command, `/setup game` (#1660).

Website: a Guilded Dungeons run-complete screenshot (Alcaz Prison) on the features pages; the same picture goes in the CurseForge Guilded Dungeons gallery.

## Unreleased

Bot: "Recruit for a core" button on `/officer panel`: an officer picks a raid core, fills a short form, checks a private preview, picks the channel and posts the recruiting message with the core's apply button. Nobody is pinged. Panels already posted need posting again to show it.

Phone app 1.2.0: raids look like the Discord sign-up post (start, signed-up and sign-up tiles, loot and leader, a team bar, Tanks/Healers/DPS columns with class crests and the 🎮 ❔ ⏰ 👑 marks, Maybe, Waiting list, Can't come), with in-game answers of unlinked characters listed; Crafting in the Guild bar and every other part on a labelled Tools grid instead of More; a guild hall banner, tab icons and one-tap crafting searches.

Bot: the phone's raid list includes in-game answers of unlinked characters with class, role guess and the leader; an unlinked event maker is the raid's leader on the phone instead of "Leader wanted".

## 9.6.9 — 12 December 2026

In-game sign-ups on the raid post. Release notes: docs/V9_6_9_RELEASE_NOTES.md. Checks: docs/V9_6_9_RELEASE_ACCEPTANCE.md.

Addon:
- No more "No player named ..." system lines after Guilded's own whispers to offline players (#1631).
- In-game raid sign-ups carry the character's class and role (#1634, #1636).
- Guilded Dungeons and Guilded Duels: version only.

Companion: exports the sign-up class with in-game answers (#1634).

Bot: in-game sign-ups count on the raid post in their role column with a class icon (#1636); unlinked in-game answers show class and role, and the default loot method is marked (#1634, migration 20270423090000_raid_loot_default).

## 9.6.8 — 11 December 2026

Raid sign-up in game, calendar raids, crafters and dungeons. Release notes: docs/V9_6_8_RELEASE_NOTES.md. Checks: docs/V9_6_8_RELEASE_ACCEPTANCE.md.

Addon:
- Raid sign-up panel in game: pick your role and sign up; roles the addon guesses are marked on Discord (#1626).
- Calendar: an officer's in-game event becomes a Discord raid, and moving or cancelling the event follows; the event's maker leads its open raid and is signed up, with an opt-out (#1614, #1622).
- A real Guild crafters panel instead of the copy box (#1619). It adds a new file: restart the game after updating (/reload is not enough).
- Dungeons inside the Guilded window, with a way back from the group finder (#1620).
- Ready to promote: the promote key comes first, no copy buttons while the key is ready (#1616).
- Blackmaw Hold and Shaper's Terrace boss lists and final bosses (#1627); Forever 1.60.1.71346 recipes and the client's dungeon boss ids (#1624).
- Guilded Dungeons and Guilded Duels: shared locale and dungeon data.

Companion: exports the new calendar event and sign-up data for the bot (#1614, #1626). Use the new addon and companion together.

Bot: migrations 20270421090000_raid_game_events and 20270422090000_signup_role_guessed; raid presets Hyjal 2/5/13, Onyxia 3/8/29 (#1625); every member sees who's coming on the phone (#1623); one-click "Set it all up for me" and Quebec Gold's layout for new servers (#1612, #1615); raid core journal private, /core add picks the character (#1611, #1613); painted banners on refreshed pins and the invite guide (#1618, #1621).

Phone app 1.1.2: every guild member can open Who's coming on a raid (#1623); release builds use R8 (#1605).

## 9.6.7 — 11 December 2026

Ready to promote fixes. Release notes: docs/V9_6_7_RELEASE_NOTES.md. Checks: docs/V9_6_7_RELEASE_ACCEPTANCE.md.

Addon:
- Ready to promote: a new member in the Alt rank is no longer offered "Alt -> Initiate" when Initiate is the guild's bottom rank; the copy box opens beside the panel instead of over it; the panel's tip says which key promotes the ready members (#1606).
- `/guilded companion` also prints the Google Play link of the Android phone app, in EN, FR, DE and ES (#1608).
- Guilded Dungeons and Guilded Duels: shared locale only.

Bot: the promotion rule's voice condition counts all voice time since 11 December 2026 instead of the last 7 days, and voice hours are kept for a year instead of 10 days (#1606); /help has a "Phone app (Android)" line (#1608).

Companion: version only.

## 9.6.6 — 11 December 2026

Crafting, calendar, ready check and raid tracking. Release notes: docs/V9_6_6_RELEASE_NOTES.md. Checks: docs/V9_6_6_RELEASE_ACCEPTANCE.md.

Addon:
- The Crafting page in the 9.6.5 window look; the recipe list fills the window's height and the footer is one line (#1582, #1593).
- Calendar: an officer's next click or key press adds a Discord raid to the in-game calendar and marks a cancelled raid's event "CANCELLED", because WoW Forever refuses addon deletes and timer calendar changes (#1585, #1590, #1592).
- Ready check and buff coverage: Classic consumable ids, raid buffs that count only with a caster for them, named missing lists (#1597).
- Raids: a kill receipt, the reason a kill is refused, wipes and lockouts; addon API calls guarded for future client changes (#1598).
- Guilded Dungeons and Guilded Duels: shared locale only.

Companion: uploads raid buffs, pulls and lockouts (#1597, #1598).

Bot: /craft list, mine and who buttons and request autocomplete (#1582); Armory character sheets with Blizzard's picture and Classic Era item levels (#1581, #1584); raid pulls, wipes, lockouts and a new-boss alert (#1598, migration 20270420090000_raid_pulls_lockouts); calendar sync skips cancelled raids and says an unmatched event once a day (#1596); World PvP recap card (#1591); shorter pinned guides and panels (#1586); install post says the addon is optional (#1594).

Phone app 1.1.1: crafting polish and the character sheet card (#1582, #1581).

## 9.6.5 — 10 December 2026

Window look, calendar and Ready to promote. Release notes: docs/V9_6_5_RELEASE_NOTES.md. Checks: docs/V9_6_5_RELEASE_ACCEPTANCE.md.

Addon:
- A native WoW Forever look for the Guilded window: one sidebar row per section with a game icon and a gold marker on the open one, flat tabs with a gold underline, the Guilded logo by the title (#1577).
- The in-game calendar is read by itself, quietly, for officers and for members with the companion: after login, when guild events change and every 15 minutes, never in combat or with the calendar open (#1559).
- An officer's calendar removes the in-game event of a raid cancelled on Discord; if the game refuses, the officer gets one line per event to delete it by hand (#1560).
- Ready to promote: new members in the Alt rank come right after the ready rows, before the waiting list (#1571), and are no longer moved from Alt to Member when Initiate is the bottom rank (#1575).

Companion: writes the cancelled raid ids for the addon (#1560).

Bot: in-game answers of unlinked characters show on the sign-up post under "Answered in game" (#1559, migration 20270419090000_raid_calendar_unlinked); cancelled raids in the standings feed (#1560); raid speed scoring (#1564); open raid voice channels in the server's voice category (#1558).

## 9.6.4 — 9 December 2026

Ready to promote follow-up. Release notes: docs/V9_6_4_RELEASE_NOTES.md. Checks: docs/V9_6_4_RELEASE_ACCEPTANCE.md.

Addon:
- A dismissed "N ready to promote" alert stays dismissed after combat and /reload; only someone newly ready brings it back (#1551).
- The in-game rank ladder: Member -> Veteran (level 60, 30 days) and Veteran -> Raider (level 60, on a raid core), offered only when the guild has that rank; Mute ranks are never promoted and are skipped on the way up (#1551).
- One-key promote: Ctrl+Shift+P (or Alt+Shift+P / Ctrl+Alt+P when taken, or your own binding) promotes the next member through the GuildedPromote macro, new members in Alt included (#1551).
- Panel fixes: the "Nobody is ready" line no longer overlaps a row, and the copy popup opens below the panel (#1551).

Companion: passes the promotion steps to the addon (#1551).

Bot: the promotion feed carries the optional steps (#1551); the Discord rules are unchanged. Error, bug and ops alerts go to the owner's server only (#1552). No migration.

## 9.6.3 — 8 December 2026

Addon and companion catch-up after 9.6.2. Release notes: docs/V9_6_3_RELEASE_NOTES.md. Checks: docs/V9_6_3_RELEASE_ACCEPTANCE.md.

Addon:
- Ready to promote scrolls: every section in one scroll frame instead of "+N more" lines, waiting members capped at 60 (#1536).
- In-game raid events start their description with the Discord time on the creating PC's clock and the realm hour, since WoW Forever's realm runs on US Central (#1529).
- The event creator's automatic Confirmed is not sent to Discord, the player's own game answer follows their Guilded answer after an officer's sync, and who can't come is shown (#1535).
- Open raids: loot method and leader on the Sign-ups page, a Lead button and /guilded signups lead N (#1510); DPS counts split into melee and ranged, English game terms in French (#1517).

Companion:
- When signed in, sends a summary of the GoldCandle ledger (per-item buys, sales and profit over 90 days, no other players' names) when it changed (#1505).
- Passes who can't come to the addon (#1535); build-tool audit fixes (cross-spawn, tar 8.1.4) (#1521).

Bot, website and phone: already live (see the 9.6.2 entry and ROADMAP).

## 9.6.2 — 7 December 2026

The Store companion's update check, released with phone 0.11.0. Release notes: docs/V9_6_2_RELEASE_NOTES.md. Checks: docs/V9_6_2_RELEASE_ACCEPTANCE.md.

Companion:
- The Store build shows Check for updates: it asks the Microsoft Store at once (even while WoW runs), installs when the Store has the update, and otherwise says which version is out and that the Store follows after Microsoft's review. The silent install is used only when the Store allows it, otherwise the one-prompt install; a Store install found by its WindowsApps path also gets the Store updater (#1495).

Addon: version only (Guilded, Guilded Dungeons, Guilded Duels).

Bot, website and phone: Daily Dungeon Run engine 3, slower pacing with 9 classes, an MMO screen and guild ghosts (#1492); the phone routes for members, Running late, tonight's loot, officer raid tools, players, PvP, the guild bank and the guild map (#1499, #1500); the Trash Pull privacy page and world board (#1494, #1497). Phone app 0.11.0 (#1496, #1499, #1500, #1501) goes to Google Play first; the bot deploys after it is live, and the 0.10.0 app then asks to update for the daily run.

## 9.6.1 — 6 December 2026

Fixes from the in-game tests of 6 December. Release notes: docs/V9_6_1_RELEASE_NOTES.md. In-game checks: docs/V9_6_1_RELEASE_ACCEPTANCE.md.

Addon:
- Pasting a large backup code into /guilded restore no longer freezes the game: the box takes the paste without laying out the text, and the code is read a slice per frame. /guilded backup refuses codes over 100,000 characters and points to the companion's Backups (Restore) or the SavedVariables file (#1487).
- The Share bar's waiting lines are kept per character for 3 days and offered again after /reload or login, and its dragged position stays (#1487).
- A WoW Forever /gquit reaches the guild log: the game says "<name> has left the guild." for your own leave (#1486).
- An alt is no longer offered another character's account-wide achievement in the Share bar (#1486).

Companion: version only.

Bot, website and phone (already live): Daily Dungeon Run v2, its engine and run logs (#1478, migration 20270410090000_daily_run_log); raid sheet link codes and one server per sheet (#1479, migration 20270411090000_sheet_link_unique); one-click Create my sheet with Google sign-in (#1482, #1485, #1488, #1490); the Guilded web app (#1489). Phone 0.10.0 with the Daily Dungeon Run game (#1480) is in Google Play review.

## 9.6.0 — 6 December 2026

Signed releases required, a scrolling To invite window and Guilded in the game's own windows. Release notes: docs/V9_6_0_RELEASE_NOTES.md. In-game checks: docs/V9_6_0_RELEASE_ACCEPTANCE.md.

Addon:
- Guilded tab on the guild and Social windows, "Guilded:" lines in a player's menu, a gear check button, Guild crafters and Share my recipes under the profession windows (#1416, #1424); the guild tab docks under WoW Forever's Preferred play tab (#1463).
- The officer To invite window scrolls through every waiting name: a search box, the mouse wheel and the scrollbar, a fixed set of rows, a height that fits the screen, above the action bars (#1467, #1474).
- A character that leaves the guild (/gquit or removed) is recorded as left: dropped from the roster copy and the PC's character list, a leave in the guild events feed, a quit in the guild log; joining again undoes it (#1469).
- Guilded Dungeons and Guilded Duels: the companion guide in game and the duel challenge for a Duels-only PC (#1415).

Companion:
- Releases must be signed with the owner key 78a54941ce4398df; the signed list covers the Guilded, Guilded Dungeons and Guilded Duels zips and GitHub's unsigned checksums are no longer used (#1447).
- A Dungeons-only PC with no sign-in gets its public score and its own runs on the public boards (#1417); first run never waits on a sign-in (#1426); the typed sign-in code is deprecated (#1454); cleanup (#1452).
- Ready but switched off: delta installer downloads (#1455), backup pruning (#1450), saved-file parsing on a worker thread (#1449), faster rollback (#1448).

Bot and phone (deployed with this release): the Daily Dungeon Run, its table and phone routes (#1466, migration 20270408120000_daily_dungeon_run, `DAILY_RUN=off` turns it off) and the week's winner on the weekly report (#1470).

Bot, website and phone (already live): raid templates and temporary raid roles (#1456), officer panel (#1457), Discord onboarding (#1459), character transfer (#1460), companion API modules (#1458), compat guard at every depth (#1451), deploy auto-rollback switch (#1453), data-growth limits (#1421), board polish (#1420), bot hardening (#1418), site fixes (#1419, #1425, #1464), Ko-fi supporters (#1440), phone app up to 0.9.0 (#1422, #1432-#1446, #1462).

## 9.5.14 — 5 December 2026

French in "tu" and lighter standalone addons. In-game checks: docs/V9_5_14_RELEASE_ACCEPTANCE.md.

Addon (#1398):
- French says "tu" to the member everywhere (569 lines rewritten).
- Guilded Dungeons and Guilded Duels ship only the translations they use (841 KB to 199 KB and 152 KB).

Companion: version only.

Bot, website and phone (already live): foreign-roster guard (#1393), records need a scoring full clear (#1395), phone help-call channel (#1396), gated deploys and the bot-server watchdog (#1397).

## 9.5.13 — 4 December 2026

Addon fixes from in-game testing and the first release with Guilded Duels. In-game checks: docs/V9_5_13_RELEASE_ACCEPTANCE.md.

Addon (#1385, #1386, #1331):
- Dungeons: no more "script ran too long" on characters with a long run history; the tracker does bounded work per event and `/guilded diag` names any event over 50 ms.
- The Share in guild chat bar starts below the level-up and achievement banners, can be dragged out of combat and keeps its place; `/guilded cards reset` puts it back.
- Guilded Duels: a new standalone addon with Guilded's duel tracking, result card and duel board.

Companion (#1331):
- Writes a marker for Guilded Duels so it knows the companion runs, also when installed alone.

Bot (already live): runs on the Oracle A1 server since 4 December 2026 (#1384).

## 9.5.12 — 4 December 2026

Published 4 December 2026 (GitHub v9.5.12, website download and installer). Addon and companion changes before the 9 December raid launch. In-game checks: docs/V9_5_12_RELEASE_ACCEPTANCE.md.

Addon (#1373):
- Each raid boss kill records the group's class and role counts, for the per-raid boards. Older addons are unaffected.

Companion (#1372, #1373, #1375):
- Backups of each synced account's Guilded saved files: before every addon update, before the standings file is written (at most hourly) and daily while WoW is closed. The last day, 7 daily and a month of weekly copies are kept. The Advanced view lists them with date and size; Restore works only while WoW is closed and keeps a copy of the current files first.
- A PC with no Discord sign-in now gets its world PvP, PvP map events, guild duels and milestones counted, like a signed-in one, for its own reported characters.
- Raid kills carry the group's class and role counts.
- The companion carries the owner's release key (78a54941ce4398df) and checks the Ed25519 signature on the website's release feed: a wrong signature is refused. The 9.5.12 feed is signed; an unsigned one is still accepted and logged until enforcement is turned on.

Bot, website and phone app (already live on 775d7b24). Migrations 20270331090000 to 20270403100000:
- One raid board per raid: guilds ranked by bosses killed, then the first full clear, with each boss's kill time, fight length and group (#1373).
- Owner commands only in the owner's server; a server that has not run /setup gets one welcome and one reminder a day later (#1374).
- Supporters remove ads, with owner-made gift codes redeemed with `/character supporter` or on /me/ (#1376).
- Raid sign-up: a Class & role button, Remind me (one private message before the start) and a Not signed yet list for officers (#1378).
- Season 2: the new routes take their targets from Season 1's recorded clears, and a level difference costs 2% of the target per level instead of 5% (#1379).
- Website: product pictures on the home page, real guides in English and French, WoW Forever titles (#1367), page view and download counts (#1366); the server keeps only the three newest companion installers (#1369).
- Phone app: a smaller ad banner (#1371), and raid alerts: a push for a new raid, one day-before nudge, a link to the raid and an officer view (#1377).

## 9.5.11 — 3 December 2026

Published 3 December 2026 (GitHub v9.5.11, website download and installer). Addon and companion fixes before the 9 December raid launch, then a freeze until the launch. In-game checks: docs/V9_5_11_RELEASE_ACCEPTANCE.md.

Addon (#1347, #1351):
- A call for help or another urgent message waits up to 30 seconds when the game holds addon messages back, and says "not sent" if the game refuses it, instead of looking sent.
- Of the dungeon messages, only run receipts may use the send budget kept for urgent messages.
- Backups leave out the dungeon board and are never made too large to restore.
- One notice on a trial or veteran account, which the game limits.
- The guild bank gold amount no longer drops to 0 when the bank is opened: a 0 read before the server answers is ignored, and the server's own answer records the real amount, also a truly empty bank.

Companion (#1347, #1351, #1352, #1360):
- "Check for updates now" in the Advanced view and the tray menu.
- The account line says in-game standings need the Discord sign-in.
- Guild bank tab 1 is sent again; the other tabs are no longer shown one number lower.
- A PC with no Discord sign-in sends its own characters' duels against players outside the guild (at most 200), so they reach the duel boards.
- A character the bot holds only as reported shows "Reported, not confirmed" in game instead of "Linked to Discord".
- The companion and download pages put the Microsoft Store first.

Bot and website (already live, deployed 3 December 2026). Migrations 20270328090000_signup_class_bank_hold, 20270329090000_bot_line_memory and 20270330090000_dungeon_unranked_posts:
- World PvP boards show players who only have deaths, and Riverglades is named (#1348).
- Milestones saved by the addon under a character's first name are accepted (#1350).
- A raid launch page and checklist, Season 2 on the public pages, and Race to 60 lists Guilded players first (#1353).
- A member with no saved character can sign up for a raid and pick their class under the signup reply, so the post and the melee/ranged seats see a real composition (#1355).
- Two auction bids arriving together can no longer both pass the minimum: the auction is locked while a bid or the closing is applied (#1355).
- Hourly jobs run 3 minutes after the bot starts, then every hour, instead of waiting a full hour after each restart (#1355).
- A member's guild roster upload can no longer mark a large part of the guild as left (more than 5 characters or a fifth of the roster in a day); officers are told (#1355).
- Guild bank data uploaded by someone who is not an officer waits for an officer to approve or refuse it (log channel and `/officer bank list`) (#1355).
- No dungeon card is posted for an unranked run that set nothing new (#1356).
- The bot's congratulation lines vary and recent ones are not repeated (#1357).
- The standings feed marks characters that are only reported, for the companion fix above (#1360).
- Uptime is watched from outside Oracle, the first database restore drill is recorded (#1349), and /health shows when the last off-site backup and restore test passed (#1362).
- Website: Worker logs, a page visit counter, Duels, PvP and Race to 60 boards in the sitemap, and fixed /forever/ links (#1362).

## 9.5.10 — 2 December 2026

Published 3 December 2026 (GitHub v9.5.10, website download and installer, bot). In-game checks: docs/V9_5_10_RELEASE_ACCEPTANCE.md.

Companion (#1334, #1340):
- When the bot refuses one part of a large upload split into several, the companion no longer shows "synced". It says what was not accepted and why, and sends it again at the next upload.
- Only the rows of accepted parts are marked as sent, so refused dungeon runs are not lost.
- A PC with no Discord sign-in now gives the addon the bot's duel check code.

Addon (#1336, #1340, #1326):
- Ready to promote lists new members who are still in the Alt rank in their own section, "move to Initiate". Alts of established members are left alone.
- Duel records carry a proof, also when a nearby player's companion sends them. With it, a duel sent by a PC with no Discord sign-in counts at once; without it (older versions) it stays held.
- Season details show "Party too small" for a run Season 2 does not rank.

Bot and website (already live):
- Raid boss kills on the public board need the guild's own characters and a known or owner-approved boss; officers can void and restore kills (#1332).
- Easier public leaderboard proof, a Race to 60 page, and officer and owner tools to hide names and void runs (#1337).
- Guilds not on Guilded can appear on Race to 60 and in the guild directory from their Blizzard roster (#1340).
- Everyone in a raid core gets a Raider role, and each core has its own officer role and private channel (#1338).
- Members can hide their guild bank donations, and officers can hide a bank log name (#1327).
- Season 2 scoring and dungeon rules set (#1326).
- A database failure now shows in the bot's health check and error reports (#1333).
- The website uses less of its daily request limit (#1335).

Phone app 0.8.0 (its own version): the Android app is on Google Play (#1306), with one ad banner and a consent choice where required (#1329).

## 9.5.9 — 30 November 2026

Published 30 November 2026 (GitHub v9.5.9, website download and installer, bot). In-game checks: docs/V9_5_9_RELEASE_ACCEPTANCE.md.

Addon (#1321), Guilded and Guilded Dungeons:
- Guilded sends its addon messages more slowly: 2 a second instead of 4.
- For 30 seconds after a login or /reload, when every addon sends at once, it sends 1 a second. Map positions wait for the end of that time.
- The game's "The number of messages that can be sent is limited" line shows once per back-off instead of once per refused message, when the refusal follows a Guilded message.
- /guilded diag records, with a refusal, what Guilded and other addons sent in the 10 seconds before it.

Companion and bot:
- Version 9.5.9 (no functional change).

## 9.5.8 — 26 November 2026

Published 26 November 2026 (GitHub v9.5.8, website download and installer, bot). In-game checks: docs/V9_5_8_RELEASE_ACCEPTANCE.md.

Companion (#1308, #1112):
- Choose folder saves and watches the WoW account right away; with several accounts it lists them, and each account has a checkbox under Advanced.
- Repair and All problems show each step, the server's reason and what to do next.
- A sign-in that only matched "public leaderboards" no longer replaces a guild sync you already have; the website asks you to choose.
- Messages name the buttons that really exist (Switch account, Choose folder, Update); French updated.
- New window, installer and tray icon from the painted emblem (#1303); Electron 45.4.1.

Soft reserves (#1310):
- Members can reserve from Discord (/loot reserve, /loot unreserve) or from the phone while the loot keeper's list is open. The companion hands the request to the keeper's game, the addon applies it at the next login, /reload or unlock, and the keeper's next upload settles it. Bot migration 20270323090000_reserve_requests.

Raid nights before 9 December (#1309):
- /raid report only for raid leaders, once the raid has ended.
- Weekly raids: no duplicate follow-up for a moved or cancelled week, an unended raid still gets its next week, cancelling can end the repeat, a new time sends the reminder again.
- A day-before message for members with no answer or "Maybe" (on by default; officers turn it off in /setup start, raid step).
- Loot auctions close by themselves; /raid boss suggests the raid's bosses; /raid progress includes the kills the addon recorded; Warcraft Logs raid picker in French and for WoW Forever.

Addon (#1312):
- Help, usage and module lines that stayed English on French, German and Spanish clients are translated.
- Raid boss kills are recorded even when the Dungeons module is off.
- French addon list descriptions have their accents.

Website and guides (#1307):
- French pages stay French, class pickers offer WoW Forever's classes only, commands that do not exist are replaced by the real ones, fuller guides in English and French, and a new raid night guide.

Phone app (server side, #1305, #1311):
- No push reminder after "Can't come", per-character raid sign-ups, cancel your own craft request. The phone app keeps its own version.

Behind the scenes: screenshot checks of the website in CI (#1292), dependency updates (#1270).

## 9.5.7 — 25 November 2026

Published 25 November 2026 (GitHub v9.5.7, website download and installer, bot). In-game checks: docs/V9_5_7_RELEASE_ACCEPTANCE.md.

Companion (#1300):
- The live standings poll backs off while nothing changes: after a "nothing new" answer the next poll waits 15 s, then 30 s, up to 5 minutes; a change, a save or an upload ends the wait. A quiet connection makes about 280 requests a day instead of about 7,000, which keeps the website's Worker under its daily limit. The addon still reads the files at login or /reload, so nothing changes in game.

Website (#1300, already live):
- consent.js is served as a static file and robots.txt asks crawlers for a 10-second delay.

Bot (already live):
- New Discord cards: community badge, shelf, season, final top and bank week; gold badges use the pouch (#1293).
- New card paintings, a painted raids header and three badge emblems (#1295).
- Server routes for phone app 0.6.0: push alerts, the guild activity feed, crafting and the character page (#1296–#1299). The phone app keeps its own version.

Addon:
- Version 9.5.7 (no functional change).

## 9.5.6 — 23 November 2026

Published 23 November 2026 (GitHub v9.5.6, website download and installer, bot). In-game checks: docs/V9_5_6_RELEASE_ACCEPTANCE.md.

Addon (#1287):
- Old runs the bot already has no longer come back as waiting for the companion. Since 9.5.3 the 300-run cap dropped old confirmed runs, a guildmate's catch-up sent them back, and they showed as waiting on every reload. Dropped runs now leave a tombstone for 45 days and re-forwards of them are ignored; a run in the companion's confirmed list never counts as waiting.

Companion:
- Version 9.5.6 (no functional change).

## 9.5.5 — 23 November 2026

Published 23 November 2026 (GitHub v9.5.5, website download and installer, bot). In-game checks: docs/V9_5_5_RELEASE_ACCEPTANCE.md.

Addon (#1281, found testing 9.5.4 in game):
- The officer Gear table shows every member's name, problems and last check again (9.5.4 showed only the first row).
- The Settings switches no longer overlap.
- Open raids shows its snapshot time as today 13:46.
- The dungeons window no longer covers the main Guilded window.

Companion:
- Version 9.5.5 (no functional change).

## 9.5.4 — 23 November 2026

Published 23 November 2026 (GitHub v9.5.4, website download and installer, bot). In-game checks: docs/V9_5_4_RELEASE_ACCEPTANCE.md.

Addon (#1278, from docs/plans/IN_GAME_AUDIT_2026-11-23.md):
- Ready to promote no longer hides Roster admin; the dungeons window opens in front of the main window.
- Crafting shows how many of each reagent you have in your bags (0 instead of ?).
- Dungeons and Roster admin open their windows directly; Officer sub-tabs fit one row (Admin, Roster, Tools).
- Home hides the companion links and Discord help once you are linked; the raid core, run and loot buttons moved off Home.
- Settings grouped with a help line; Digest and Names switches renamed Login summary and Main names in chat; duplicate companion links removed.
- Readable fixes: Season 1 (not Season: Season 1), Open raids times as today 12:26, wider Gear columns, No EP/GP recorded yet, wrapped Best next improvement, tooltips below their tabs, Diagnostics in a copy box.
- Layer auto-invite saved as on by 9.5.0 is reset once to off (the owner rule); a member's later choice is kept.

Companion:
- Version 9.5.4 (no functional change).

## 9.5.3 — 23 November 2026

Published 23 November 2026 (GitHub v9.5.3, website download and installer, bot). In-game checks: docs/V9_5_3_RELEASE_ACCEPTANCE.md.

Addon:
- Dungeon runs no longer record where players died or the squares they walked through (the death map left the cards in 9.3.8); saved runs drop both at login, so the saved file shrinks. /guilded maptrace is gone; a death-position line from an older guildmate is ignored (#1275).
- At most 300 stored dungeon runs, oldest confirmed copies first (#1274).
- The Backup window Close button is translated (#1272).

Companion:
- Version 9.5.3 (no functional change).

## 9.5.2 — 23 November 2026

Published 23 November 2026 (GitHub v9.5.2, website download and installer, bot). In-game checks: docs/V9_5_2_RELEASE_ACCEPTANCE.md.

Addon:
- The Crafting tab shows the reagents of every recipe (2502 recipes, 10 professions, Poisons included) with have/need counts, from a list shipped with the addon; your own profession scan wins and differences show in /guilded diag. Recipes live in data/recipes and are regenerated by scripts/build-reagents.mjs (#1267).
- WoW Forever: the Invite button opens the copy box directly (the game refuses addon guild invites even from a click), so the blocked popup no longer appears; party invites stay direct (#1268).
- WoW Forever: Ready to promote gives each member a Copy command button (/gpromote First Last, /gdemote for alt moves), Done, Copy next command and the Promote next key binding; rows show copied, waiting until the roster shows the new rank (#1268).

Companion:
- Version 9.5.2 (no functional change).

## 9.5.1 — 23 November 2026

Published 23 November 2026 (GitHub v9.5.1, website download and installer, bot). In-game checks: docs/V9_5_1_RELEASE_ACCEPTANCE.md.

Addon:
- The Ready to promote alert has an X: it hides until the number of members ready changes or your next login (#1263).
- Invite tries the guild invite straight from your click (out of combat, with invite rights); if WoW Forever refuses it, Guilded remembers that for this client build and shows the copy box as before (#1263).
- A game call refused as UNKNOWN() now records the Guilded file and line that made it, so the next report names the cause (#1263).

Companion:
- Version 9.5.1 (no functional change).

## 9.5.0 — 22 November 2026

Published 22 November 2026 (GitHub v9.5.0, website download and installer, bot). In-game checks: docs/V9_5_0_RELEASE_ACCEPTANCE.md.

Addon:
- Guild events feed: joins, leaves and rank changes in chat (at most three at a time) and a list with `/guilded events`; on by default, off in Settings (#1253).
- Smaller saved file: merged guild leftovers drop their stale board copies (#1248).
- The last English-only lines are translated; layer auto-invite stays off by default (#1258).

Companion:
- Version 9.5.0 (no functional change).

Phone app 0.5.1:
- Raid sign-up from the phone (I'm in, Maybe, Can't come) with reminders 24 h, 2 h and 1 h before; the News tab works (#1249, #1252, #1256, #1259).

Bot (already live):
- French in tu for members, French command names and descriptions, French error messages (#1254, #1257).
- Discord Linked Roles: your verified WoW character on your Discord profile (#1255).
- Guild bank donor cards, also for everyone who gave before (#1242, #1244); cards skip game-linked chat channels (#1246).
- Discord audit fixes: officer log in French, record and achievement cards, recap PvP line, member trend card, gold without empty parts (#1245, #1247); job queue, overlap guards, autocomplete (#1250, #1251).

## 9.4.8 — 21 November 2026

Published 21 November 2026 (GitHub v9.4.8, website download and installer, bot). In-game checks: docs/V9_4_8_RELEASE_ACCEPTANCE.md.

Addon:

- `/guilded score Lebowski Holyroller` looks up the whole name (it read only the first word) (#1234).
- On the login where the guild data is repaired or switched, the companion's newer dungeon board is used at once (the per-dungeon lines were missing until a /reload) (#1234).
- `/guilded score` gives your current level's bracket and that bracket's runs, as the Dungeons panel does (#1236).
- More chat and window lines in French; wording polish.

Companion:

- A downloaded update that has waited two hours installs even while WoW is open (still never during an upload or with the window open) (#1235).

Bot (already live):

- Every card post retries a busy picture renderer before falling back to text (the 20 Nov daily recap came out as text) (#1231).
- Crafter offers are on by default in every server; officers can turn them off (#1233).

## 9.4.7 — 21 November 2026

Published 21 November 2026 (GitHub v9.4.7, website download and installer). Needs in-game checks (see docs/V9_4_7_RELEASE_ACCEPTANCE.md).

Companion and addon:

- The dungeon board written into every member's game is about 93% smaller: guildmates keep what the game shows of them (points, bracket, role points, best runs), your own characters keep everything; officers keep guildmates' runs for the relay. On for everyone, no setting; older addons read the smaller file the same way (#1225).

Bot (already live):

- Standings: the season's dungeon rules are checked once instead of once per run; the board builds in about 1.5 s instead of 10.6 s (#1222).
- No database lock on every community tick; one failing activity or server no longer stops the others; posts to a deleted or forbidden channel stop retrying after a day and show in /setup system status (retry with /setup system retry); quieter logs (#1226).

## 9.4.6 — 21 November 2026

Published 21 November 2026 (GitHub v9.4.6, website download and installer). Needs in-game checks (see docs/V9_4_6_RELEASE_ACCEPTANCE.md).

Addon:

- World PvP kills count again: a kill counts when the game's honorable-kills total rises, not only from the honor chat line (WoW Forever's line was unreadable, so kills stayed at 0) (#1216). The victim is named from the honor line, the killing blow, or an enemy player seen dying by nameplate, target or mouseover; duels and Feign Death never count (#1220).
- Guild data survives Blizzard's 1.60.1 hotfix that hides the realm: a guild is never taken for a new one because its realm went blank, and a save that already parked the guild's data is repaired at login, runs merged without duplicates, points untouched (#1219).
- Officer windows stay beside each other after being dragged and open in front; with no room, one officer side window at a time (#1214).
- Québec voice for the French guild-chat milestones, duel card and call for help lines (#1211).

Companion:

- Reads saved files up to 4 million values (an officer's 4.1 MB file stopped every upload) (#1215), and shows "cannot read Guilded's saved file" instead of only logging it (#1218).

Bot (already live):

- Standings rebuild in well under the old 10-15 s: the dungeon board is kept per guild and rebuilt only after a dungeon change (#1217). The website PvP map shows kills and deaths, not calls for help (#1216). Character ids decide the last name lookups (#1210). Discord polish (#1212). Production database moved to a free Oracle VM next to the bot (queries ~2 ms).

## 9.4.5 — 20 November 2026

Published 20 November 2026 (GitHub v9.4.5, website download and installer). Officer windows checked in game on 20 November; the help flow and duel stats still need a two-player check (see docs/V9_4_5_RELEASE_ACCEPTANCE.md).

Addon:

- Layer swap and call for help work together: "On my way" brings the helper onto the caller's layer (the caller's addon, or a guildmate party leader, invites once out of combat); one small "Guild calls" window; one "Help guildmates" setting; a key binding to ask for a layer invite any time (#1194).
- Officer windows open beside each other; with no room, Ready to promote covers Roster admin cleanly; one-line rows with full names on hover (#1196, #1201).
- Duel stats: duel time, damage taken and healing (from health changes), health left and lowest health, shared between both duelists (#1200).
- Ready for the WoW Forever 1.60.1 hotfix that blanks realm names: guild data, officer sync and identities stay the same (#1202).

Companion:

- Sends the duel stats and accepts realm-less guild keys (#1200, #1202).

Bot (already live):

- New duel card with portraits and stats (#1197, #1200); no repeated promotion lines in the officer log (#1195); podium fix (#1199); lighter uploads under load (#1203).

## 9.4.4 — 20 November 2026

Published 20 November 2026 (GitHub v9.4.4, website download and installer). Checked in game on 20 November on one officer character (see docs/V9_4_4_RELEASE_ACCEPTANCE.md).

Addon:

- First-time setup window (`/guilded setup`): the companion, the Guilded chat tab and a few options in five steps (#1175, #1187).
- Promotion window: alts are named as alts and go to the Alt rank; a main/alt swap gives the new main the old main's rank (#1177).
- Crafting tab: scrolling lists, favourites, a real "Crafter online now" checkbox, a detail pane that fits, recipe names in your game's language (#1176, #1187, #1188).
- Exact character ids: the addon sends each character's game id with the roster, runs, duels and its own characters, so characters with the same first name are never mixed up (#1189).
- Carried runs keep the lowest party level, so cards stop saying "party levels unknown" (#1171).
- French: vous everywhere and 106 more chat lines translated (#1172); Quebec vocabulary (#1180).

Companion:

- Sends the character ids and recognises its own runs by id (#1189).

Bot (already live):

- Character ids stored and matched first, always on (#1183, #1186); Armory roster on the guild page (#1178); promotion cards in the community chat, spread through the day (#1174, #1182); dungeon names in English on every card (#1185); vous across the bot (#1170); no more fontconfig warning (#1179); the website retries the bot (#1169, #1181).

## 9.4.3 — 20 November 2026

Published 20 November 2026. Not yet confirmed on real clients (see docs/V9_4_3_RELEASE_ACCEPTANCE.md).

Addon:

- Krol'dok Stronghold and Alcaz Prison runs end at their final boss (Overseer Mugg, Blazeroar) instead of being abandoned (#1163).
- 38 common chat lines (dungeon start and end, raid, errors, minimap prompts) are translated in French, German and Spanish (#1164).

Companion:

- An update that fails to start three times is rolled back to the previous version, with a message in the window (#1160).

Bot (already live):

- Promotion congratulation cards per rank, in the Horde dungeon style (#1161); clearer error reporting and a shorter participation lock (#1162); uploads answered within 2.5 s (#1159); Season 2 routes for Krol'dok and Alcaz (#1163).

## 9.4.2 — 19 November 2026

The data-loss audit fixes (docs/plans/DATA_LOSS_AUDIT_2026-11-19.md). Published 19 November 2026. Not yet confirmed on real clients (see docs/V9_4_2_RELEASE_ACCEPTANCE.md).

Addon:

- Achievements are kept apart from other milestones, so a big achievement scan no longer pushes out level-ups and first clears (#1148).
- A stored copy of a dungeon run fills in a missing guild, faction, class or role when another copy arrives (#1148).
- Officer sync fields always fit in their message; recipe lists up to 800 relay in full (#1148).
- Crafting-order lists keep the good lines when one is bad, and carry more orders (#1151).

Companion:

- Big uploads are split into parts so one large list never blocks the rest; every milestone, duel of the season and recipe is sent; a run is marked done only after its full copy is sent (#1147).

Bot (already live):

- A later, richer report of a run fills in what the first lacked; guild info, ranks, levels and race are never blanked or lowered by stale data; up to 5000 milestones and duels per upload; sign-in-free companions can send spec, professions and their own duels (#1149).

## 9.4.1 — 19 November 2026

Fixes from the owner's day of testing 9.4.0. Published 19 November 2026. Not yet confirmed on real clients (see docs/V9_4_1_RELEASE_ACCEPTANCE.md).

Addon:

- Ready to promote opens in front and no longer overlaps; officers promote one member per click, and the rank number the game expects is checked after the first promotion of each client build (a wrong guess lands one rank low, never high) (#1134).
- `/guilded verify` is retired: links are confirmed by sync. The Home page loses the code box (#1137).
- Dungeon run summaries keep each player's guild, faction, levels and presence even with a long kill list (#1141, #1142).

Bot and website (already live):

- Invites tag only same-faction guildmates; guild factions shown on the site (#1135).
- Do-not-invite prompt: clearer wording and an Undo after Kicked (#1136).
- The community leaderboard shows the top 30 on a podium, and the weekly recap is one card that pings the MVP (#1143).
- Sending the bot a name links the full-name character even when an old first-name-only row exists (#1138).
- Several reports of one run no longer erase each other's guild and faction (#1139); names written "Xaldin Xaldin" are one character (#1140).

## 9.4.0 — 19 November 2026

The owner's 9.4 list. Published 19 November 2026. Not yet confirmed on real clients (see docs/V9_4_0_RELEASE_ACCEPTANCE.md). Details: docs/V9_4_0_RELEASE_NOTES.md.

Addon:

- Layer has its own sidebar button, with "Auto-invite layer requests on my continent" and "Show guildmates' layer requests" on the page (#1114).
- `/guilded layer auto|helper|direct on|off` now changes the setting instead of sending a layer request, also without a guild (#1126).
- "Promote next ready member" key binding (Key Bindings > Guilded), and Initiates are offered again when an Alt rank sits above them (#1119).
- Crafting window: Request (recipe list, favourites, recent, crafter online filter, reagents have/need, I bring the materials), My requests (status), Craft for the guild (shopping list) (#1125).
- Officers see a red "Do not invite" tag in the To invite panel (#1120).
- Officer ledger sync never sends half a day when the message queue is full (#1126).

Companion:

- Retries are spread out and an upload gives up after 18 s instead of hanging; runs the bot already has are not sent again; updates can roll out gradually and a failed update says so in the window (#1122).
- Dungeon runs no longer carry an empty realm (#1116).

Bot and website (already live):

- Promotion: linked character + 7 days + 3 h of voice a week (solo counts), `/promotion status` and the "Where am I?" announcement (#1121).
- Do-not-invite list with expiry, alts, a prompt when someone leaves and `/character appeal` (#1120).
- Weekly recap cards, records shown once, shorter messages (#1124); recipes grouped by category (#1118).
- World PvP in the recaps and on guild pages; My Guilded characters with Make main and Unlink; the armory character card (#1117, #1123).
- Simpler commands: `/leaderboard`, `/character link`, French command names, officer tools out of member commands (#1127, #1128).

## 9.3.11 — 18 November 2026

Raid progress. Published 18 November 2026. Not yet confirmed on real clients (see docs/V9_3_11_RELEASE_ACCEPTANCE.md). Details: docs/V9_3_11_RELEASE_NOTES.md.

Addon and companion:

- The addon records raid boss kills (boss, time, difficulty, how many guild members were there) for the public raid progress board; `/guilded raidprogress` lists them. The companion uploads them with your other data (#1108).

Bot and website (already live):

- Raid progress board at /leaderboards/raids/ with world firsts per boss, open from the 9 December raid launch (#1108).
- Opt-in weekly "Records broken this week" card (`/report stats records-posts:true`) (#1108).
- Search-friendly player, guild and run pages with sitemaps, WoW armory links, fastest and first clear per dungeon, class and role filters, a "How scores work" page, and the climbers list fixed (#1107).
- Guild-invite requests suggest `/who` and a whisper in game (#1106).

## 9.3.10 — 18 November 2026

Direct party invites and layer auto-invite. Published 18 November 2026 (GitHub, the website download and the bot; CurseForge files 9677628 and 9677629 in review; Store 9.3.10.0 submitted). Not yet confirmed on real clients (see docs/V9_3_10_RELEASE_ACCEPTANCE.md). Details: docs/V9_3_10_RELEASE_NOTES.md.

Addon:

- Party Invite buttons (layer requests, call for help) invite directly, with no copy and paste. If the game ever refuses, Guilded remembers it for that client build and goes back to the copy box; `/guilded layer direct off` turns direct invites off. Guild invites stay copy and paste (#1097).
- Opt-in "Auto-invite layer requests on my continent" (Options > Dungeons, or `/guilded layer auto on`): a guildmate's layer request on your continent is invited automatically, out of combat and instances, when you are alone or the party leader, with a short notice and no chat line (#1097).
- "Guild invites" in the minimap right-click menu opens the invite panel, for ranks that can invite (#1097).
- The Send to Discord button follows the window while it is dragged (#1097).

Bot and website (already live):

- Cards keep their painting's own lighting: only a hard-to-read line gets a soft shade (#1093).
- Season 1 ranks every Season 2 dungeon route too (Drowned City, Zul'Farrak, Maraudon, Sunken Temple and the level 60 dungeons) (#1094).
- DM the bot your full character name to link it (#1095).
- Nicknames and rank roles update within seconds of a link or main change (#1096).

## 9.3.9 — 17 November 2026

Addon-only players, quieter logins and lighter sync. Published 17 November 2026 (GitHub, the website download and the bot; CurseForge in review). Not yet confirmed on real clients (see docs/V9_3_9_RELEASE_ACCEPTANCE.md). Details: docs/V9_3_9_RELEASE_NOTES.md.

Addon:

- Addon-only players hand their runs and duels to a carrier right after leaving a dungeon and 45 s after login, a full carrier answers "busy" so another is tried, and "done" confirmations arrive for up to 7 days (#1083).
- Carried runs include a compact presence proof (the addon's own observation and each player's known time), so they rank under Season 2's stricter rules like any companion upload (#1089).
- No companion guide in chat at login; at most one short line when runs have waited more than a day (#1065).
- Old event, guild log and parked-guild data age out, so the saved file stays smaller (#1081).
- Two craft requests made in the same second no longer overwrite each other (#1088).

Companion:

- Runs the bot already holds are not uploaded again (a full resend at start and weekly), so uploads are about three times smaller (#1081).
- One Windows startup entry (a stale duplicate is removed) and a retried startup-key read (#1068).
- Every build is launched once in CI with `--self-test`, so a missing file can never ship again (#1075).

Bot and website (already live):

- Carried runs: refusals logged and shown with a reason, party copies cost no daily key, another party member's run id accepted, Scarlet Monastery wings named from boss ids so carried runs rank in Season 1 (#1085, #1089).
- Sync: standings answer 304 when nothing changed and are gzip-compressed, repeat uploads skip unchanged work, faster guild step, shorter deploys (#1070, #1078, #1079, #1080, #1082).
- Officers see when a member's companion has stopped (#1074); a one-time DM reached members whose companion stopped after 9.3.7 (#1077).
- Memory limits (#1076), SEO canonical and redirects (#1071, #1072, #1073), Horde achievement art (#1086), site and app polish (#1087), Goldline download link on kcaron.top (#1084).

## 9.3.8 — 17 November 2026

Addon fixes, the companion start-up fix, plus the card redesign already live on the bot. Published 17 November 2026 (GitHub, the website download and the bot; CurseForge files 9665832 and 9665833 in review). Not yet confirmed on real clients (see docs/V9_3_8_RELEASE_ACCEPTANCE.md). Details: docs/V9_3_8_RELEASE_NOTES.md.

Companion:

- The 9.3.7 companion could not start ("Cannot find module ./run-log.cjs"): the file was left out of the package, so after its self-update it stayed closed and runs stopped uploading. 9.3.8 packages it, and a test now checks every packaged module (#1064). If your companion did not come back after updating to 9.3.7, run the 9.3.8 installer once.

Addon:

- The Guilded setup window opens on top of the main window and can be dragged (#1053).
- Quiet login: a Settings switch (or `/guilded quiet on`) hides Guilded's chat lines for the first minute after login and notices caused by other members' Guilded (#1053).
- Milestone and achievement lines wait in a small Share bar and go to guild chat on one click. WoW Forever refused the automatic line ("ADDON_ACTION_BLOCKED: Guilded tried to call UNKNOWN()") (#1061).

Bot and website (already live):

- Cards: Pirata One titles, French and local-date fixes, full names on ladders, the old framed layout retired, raid boss list, two-column PvP group card, wider dungeon table with the guild always shown (#1054-#1057).
- Achievement unlocked card redesigned with the badge large on the trophy hall painting; dungeon cards brighter and without the death map; no community points line on run posts (#1059).
- Invite requests from members who left Discord are closed, and a corrected name replaces the typo (#1060).
- Reactions count for participation at once (#1052), weekly honors cards (#1050), plain receipts for runs with no guild player (#1048).
- Audit polish: Store version on the site, /privacy /help /guides redirects, translated battleground errors (#1062).

## 9.3.7 — 16 November 2026

Fixes after the 9.3.6 two-PC test. Published 16 November 2026 (GitHub, the website and CurseForge, approved 17 November 2026). Not yet confirmed on real clients (see docs/V9_3_7_RELEASE_ACCEPTANCE.md). Details: docs/V9_3_7_RELEASE_NOTES.md.

Addon and companion:

- The companion log (startup.log) now covers the whole run, with rotation, instead of stopping after the Ready line (#1043).
- The Ready line no longer says "restarted by Microsoft Store" on a website install (#1043).
- Addon auto-update runs one at a time, so "not needed: busy" no longer appears beside an install (#1043).
- The addon refreshes the character record when a guild is joined mid-session (#1043).

Bot and website (already live):

- Card polish from the French audit: dungeon names by instance id, palmares layout, plurals, name truncation, trend axes (#1042).
- French versions of the officers, EP/GP, Discord bot, self-host and status guides, and the French link-character guide (#1039, #1038).
- Cloudflare Web Analytics on the website (#1040).
- Docs: CurseForge 9.3.6 pointer and two-PC test results (#1041, #1044).

## 9.3.6 — 16 November 2026

Published 16 November 2026 (GitHub, the website and CurseForge, approved 16 November 2026). Security, Season 2, achievements, linking and promotions work after 9.3.5. Not yet confirmed on real clients.

Addon and companion:

- French dungeon names from the Forever client; addon scores match by instance id (#1016).
- Secret achievements stay hidden until earned; the first one is Son of Arugal (#1022).
- Gold held and auction house achievements, and `/guilded probe auctions` (#1027, #1034).
- The companion uploads client probes, and the addon keeps them one more login (#1033).
- Confirmed links need ownership; alts named in an export or a device claim are shown as reported (#1032).

Bot and website (already live or live with the bot deploy):

- Security fixes S1, S4, S5, S6 and S8 (#1015), and Worker hardening: client IP header, HSTS, no framing, noindex API, pinned Actions, robots and sitemap (#1031).
- Discord text fixes: real commands, French officer log and footers, community points wording (#1017).
- Hide my profile: opt out of the public directory with `/character privacy hide` (#1018).
- Race to 60 lists only current guild members (#1020).
- Season 2 starts 9 December: duels, battlegrounds, world PvP, Clash and raid attendance follow the season calendar, and every known 45-60 dungeon is a provisional route (#1019, #1021).
- Officer member-trend graph and community points wording on dungeon surfaces (#1023).
- Promotions: the bot rule only, a one-click alert, Alts are never promoted, an officer-log line (#1024).
- Compatibility policy: a two-version support window, a version header and protocol range (#1025).
- Linking: only matching servers at sign-in and a one-click claim of reported characters (#1026).
- Art and leaderboard polish (#1028) and an edge-case sweep: departed players leave roster surfaces, safer claim offers (#1029).

## 9.3.5 — 15 November 2026

Published 15 November 2026 (GitHub and the website; CurseForge 9.3.5 approved 15 November 2026). Polish after 9.3.4: a new logo, a richer in-game dungeon result card, brighter dungeon cards, sync health and a last-saved line. Not yet confirmed on real clients (see docs/V9_3_5_RELEASE_ACCEPTANCE.md). Details: docs/V9_3_5_RELEASE_NOTES.md.

Addon and companion:

- New painted logo spelled GUILDED in the addon, the companion and the Store package (#988).
- The in-game dungeon result card shows each player's level, guild, score gained and season total, from the bot's receipt (#986).
- Scarlet Monastery wings are named on the cards and in game (#990).
- A "last saved" line in the addon and a quiet one-time /reload reminder (#992).
- Dungeon runs: guildmates' addons compare a short weekly digest before the login replay, so runs a guildmate already has are not sent again (older addons keep the old replay) (#993).
- Packed run summaries (Z1): run batches over 255 bytes are compressed and sent as one message, and older addons keep the old way (#994/#998).

Bot and website (already live or live with the bot deploy):

- Achievement-unlocked card with a painted trophy-hall background (#985).
- A short guild guide with the essential commands (#987).
- Community podium: dungeon runs count less (about 15 points a clean run, at most 100 a week), and the weekly limits for duels, battlegrounds and World PvP are lower, so Discord activity and WoW activity weigh about the same. Seasons that ended before November keep their numbers (#989, #990).
- Brighter dungeon cards (#990).
- Sync health: `/officer dungeon sync` and a daily developer alert for stuck syncs (#991).
- The old dungeon points embed and season picker are gone from the #classement-donjons board (#995).
- New logo on the website (#988).

## 9.3.4 — 15 November 2026

Published 15 November 2026 (GitHub and the website; CurseForge 9.3.4 approved 15 November 2026). Guild-only Discord, a simpler website, Delete my data, addon polish and companion warnings. Not yet confirmed on real clients (see docs/V9_3_4_RELEASE_ACCEPTANCE.md). Details: docs/V9_3_4_RELEASE_NOTES.md. Guild board votes and news made in game on 9.3.3 no longer reach Discord.

Addon and companion:

- Guild board tab removed, Layer invite in the minimap right-click menu, window fixes (#969, #970).
- Addon-only records ask for a companion player at once and show a plain waiting line (#973, #976).
- Companion: a warning for a damaged parked-uploads record, kept visible and updated at once (#958, #959, #960).

Bot and website (already live):

- Guild-only Discord: a guild's Discord shows only runs and duels with one of its players (#950).
- Website without account tool pages, with a small Discord sign-in and one basic My Guilded page (#953, #968).
- `/delete-my-data` Discord command and one public page (#964).
- `/poll board` removed, `/poll news` Discord-only (#970).
- Carried runs: a single statement is placed through the relay lane (#948).
- Website art: companion hero, share images, 404 page, empty states (#961, #963, #965, #967).

Phone app (keeps its own version): Delete my data inside the app, a GUILDED icon and a new Play name (#962, #966).

## 9.3.3 — 15 November 2026

Published 15 November 2026 (GitHub and the website; CurseForge 9.3.3 approved). Fixes after 9.3.2 and after the two-PC tests of 14 November. Not yet confirmed on real clients (see docs/V9_3_3_RELEASE_ACCEPTANCE.md). Details: docs/V9_3_3_RELEASE_NOTES.md.

Addon and companion:

- Companion idle update: the marker is kept fresh during the install and an unfinished update shows Try again (#928).
- Duels and invites: waiting duels cannot loop, invite replies are matched by whole name (#930).
- Companion: a waiting addon update installs at the next moment WoW is closed, with backoff (#931).
- Duel card uses the dueled character, the linked line ticks, carry counts, and a carrier stands down across reloads (#938).
- Carry lane: opponent realm taken from the unit, a receipt on re-offer, a companion activity line (#939).
- Dungeon relay and carry: companion heartbeat, freshness judged at load, bounded group re-offers (#941).
- Companion: Start with Windows shows and changes the real startup entry (#944).
- The addon and companion can carry a dungeon run for a group that has no companion (the bot side follows later); the companion's update marker clock is corrected; the heartbeat stops on sign-out (#947).
- Parked guilds: a parked guild's runs are no longer sent twice (two writers of the parked-runs record, present since 9.3.0; the bot already skipped the repeats).

Bot and website (already live):

- Standings feed: byte-bounded cache, short shared-read TTL, one serialisation per value (#927).
- World PvP: the cap keeps the newest, delayed zone counts, markers for tiny zones, batched purge (#929).
- French site audit: eliminations wording, plurals, typography (#934).
- World PvP events: the member lock is taken with `executeRaw`; the import had failed on production (#940).
- Carried duel records and relayed runs: own characters belong to the uploader, not the roster (#942).

## 9.3.2 — 14 November 2026

Published 14 November 2026 (GitHub and the website; CurseForge 9.3.2 approved). The bot migrations `world_pvp_events` and `carried_records` are already applied on production. Duel records and PvP kill positions reach the guild from players who only have the addon, dungeon runs reach every guild in a group, and the companion keeps itself up to date more reliably. Details: docs/V9_3_2_RELEASE_NOTES.md. Nothing in 9.3.2 is confirmed in a real game client yet (see docs/V9_3_2_RELEASE_ACCEPTANCE.md).

**Addon**
- Duel records of a player who only has the addon can be carried to the guild by a nearby player's companion. On by default; `/guilded carry off` turns it off for you, and officers have a guild-wide switch (#916, #918).
- Dungeon runs made in a group with players from different guilds reach each of those guilds, and addon-only players' runs go through any companion in the group (#880, #896).
- Every duel ends with a result line in chat, a duel that ends right after login is no longer lost, and card errors are saved (#919, #921).
- Kill and death positions for the World PvP map are saved and sent by the companion (#902, #913).
- Drowned City: Min'loth the Serpent is the final boss, and finished runs there are recovered (#895).
- `/gdg` opens the dungeons window when both addons are installed, and the duel card preview always shows sample stats (#893).
- Dungeon season details are read more tolerantly, ready for a coming boss rule (#899).
- Guild invites: online and offline lines are no longer saved as invite problems, and the copy box shows one "N invites waiting" line with a Next button (#923).

**Companion**
- Every update check is logged, and a downloaded update installs when the companion is idle (#904, #909).
- The companion sends carried duel records and writes their receipts for the addon (#911). Store: 9.3.2.0 package built, not submitted (Submission 13 certifying).

**Bot and website (already live)**
- One community leaderboard for Discord, dungeons and PvP with a painted card (#908); a PvP tab and an interactive zone map with the real in-game map and zone names, and kill and death positions on the public map (#900, #906, #913, #914, #917, #920).
- Carried duel records reach the bot (#910); outside-guild duels of a signed member are kept (#901).
- Painted role emblems, a fuller run card, a painted trophy wall behind the achievements card and banner cards for reports, welcome and recaps (#888, #897, #898, #903).
- The standings feed uses one shared guild read for several companions at once (#915).
- Website: leaderboards load at once, a level picker, badges on player pages (#890).

## 9.3.1 — 14 November 2026

Published 14 November 2026 (GitHub and the website; CurseForge approved 14 November 2026). Fixes after 9.3.0 and after the real-client tour of 13 November. Details: docs/V9_3_1_RELEASE_NOTES.md. Most fixes were seen working on a real client on 14 November; the rest are listed as not yet verified (see docs/V9_3_1_RELEASE_ACCEPTANCE.md).

**Addon (Guilded)**
- The save button no longer blocks the Guilded window in combat (#874).
- The duel rating in the game starts from 1000 and the season ladder runs from 13 November 2026; duels outside the guild are kept, and old history is pruned by season (#882, #886).
- 21 fixes from the tour (#884): a character without a guild is no longer shown as an officer; `/gdg` and `/guilded dungeons` open the dungeons window; the dungeon result card and the options panel are opaque; French text that overlapped is fixed; invite marks survive a reload; the copy box opens below the To invite window; the window says how old its list is; the Store name reads "Guild Sync Companion" in the companion steps.

**Dungeon runs**
- Runs made for another guild wait for that guild's server (#856).

**Companion**
- The installer, run by hand over a running companion, finishes and restarts it; the uninstall entry is safe (#877, #885). Store: 9.3.1.0 package built, not submitted (Submission 13 certifying).

**Bot and website (already live)**
- Card redesign (#865, #881) and painted badges (#875, #879).
- Duel rating with guild and global ladders and public pages (#876, #878).
- One witness is enough for a dungeon run; officers review held runs with `/officer dungeon flagged` (#872, #883).

## 9.3.0 — 13 November 2026

Not yet published. Polish after 9.2.0 (addon settings and chat, dungeon and duel cards, a few removals) and dungeon-run fixes. Details: docs/V9_3_0_RELEASE_NOTES.md. Not yet checked in a real game client (see docs/V9_3_0_RELEASE_ACCEPTANCE.md).

**Addon (Guilded)**
- The Availability module is removed (#821); the website "Who's free?" page now redirects to the account page (#832).
- Settings are in tabs, with grouped sections and a description for each setting (#828).
- The Guilded chat tab shows one online/offline line (#823); `/guilded chattab` explains how to add the tab (#826).
- Guilded no longer drives the game's tooltips: tooltip lines skip combat and comparison tooltips, the roster tooltip is owned by Guilded, and the chat filter is guarded (#822, #826). This targets the forbidden-action warning seen on 13 November; it is not yet confirmed in a real client.
- Dungeon paintings sit behind the in-game result card and the Run tab band (#830).
- The duel leaderboard is redesigned and there is a card at the end of a duel (#829).
- Duels use a rating that starts at 1000 each season (the first season from 13 November 2026), on the in-game ladder and the end-of-duel card, with a season picker; a duel against a player outside the guild is kept for the global ladder.
- The Guilded map shortcut is removed; use the game's map (#825).

**Dungeon runs (addon)**
- A PC with only the Guilded Dungeons addon now uploads its runs to its guild through the companion, and the sync line says how many runs were sent, stored, copied or refused (#843).
- Fewer finished runs end as abandoned: the dungeon journal is re-read when a run starts (#842).
- A chat line explains why an abandoned run will not count (#842).
- A run can be completed from a guildmate's copy, runs are relayed for members without a companion in every pairing of the two addons, and each player's guild is recorded on a run (#842).
- A run nobody heard is offered again: a short runs-only catch-up at login and when more guildmates come online (one answer per offer, at most three runs re-sent a round), the recorder is told in chat when a guildmate's companion uploaded the run, `/guilded dungeon` shows how many of your runs are not uploaded yet, slow or refused chunks no longer lose a run silently, a player with a companion is told once when guildmates' runs wait for it, and the standalone addon reads the guild roster once instead of per message and waits for it after login.

**Bot (Discord)**
- A card for every counted duel, with its own switch `/bg duel-cards` (#840).
- Dungeon season cards: a podium card when a season ends (only once its final results are stored, for the season that just ended) and a card when one begins, in the dungeon leaderboard channel. A new message, so on by default with an officer off switch (`/bg season-cards enabled:`, ROADMAP rule 5). A post whose picture Discord refuses (no Attach Files) goes out once as text.
- The weekly report is a card (#845).
- Card-only messages with alt text, and ten painted card backgrounds (#833, #838).

**Website and deploys**
- Stable guild addresses and fuller guild pages (#841).
- Deploys update only the dependencies that changed (#839).

**Later additions (addon)**
- The To invite window shows only who still needs an invite (#860, #869).
- One profession under one name in the roster tooltip, reminders, craft orders and saved data, with Poisons (#858, #864; bot #857).
- World PvP deaths with zone and time, K/D and deadliest zones (#862; bot #863).
- UI polish: a left menu that no longer jumps, fields below the tab row, clamped windows, cards that remember their position and never overlap (#866).
- The end-of-duel card has the duel painting, a stat row and a card for duels outside the guild (#867).

**Companion**
- A painted banner at the top of the window (#848).
- The installer closes a running companion by itself, with bounded waits and safe silent runs (#853).

**Bot and website (more)**
- Cards: welcome, rookie of the week, season, World PvP weekly recap, the card redesign kit and twelve more backgrounds (#849-#852, #855, #861).
- Dungeon runs are not lost: copy upgrades, bounded retry, early run commit, loose guild-name match, per-player guild stored (#844).
- A painted hero on the website home page (#847); gentler deploy preparation on the small server (#854).

**Companion (earlier)**
- The "Syncing now" line clears when the sync ends (#819).
- Docs, website and Store listing describe the single window (#824). Store: 9.3.0.0 package built, not submitted (Guild Sync Companion 9.2.0.0 certifying).

**Bot and website**
- Shared card backdrop service with art slots for ladders and end cards (#827).
- Site SEO fixes: French language links, a sitemap listing final pages only, one redirect table for the Worker and the sitemap (#820, #831).
- Dependency updates (#763, #764).

## 9.2.0 — 12 November 2026 (published 13 November 2026 UTC)

A simpler addon and companion, plus the Crafting page. Details: docs/V9_2_0_RELEASE_NOTES.md.

**Addon (Guilded)**
- One window with five member tabs (Home, Guild, Dungeons, Crafting, Raids), an Officer tab for officers and one Settings page with an Advanced section; the minimap menu has four items and `/guilded help` is short (`/guilded help all` lists everything) (#771, #778, #784, #785, #786, #793, #796, #797).
- Removed: the guild-message feature and the parts the game blocks or that nothing used any more (#778, #784).
- Layer invite replaces levelling partners (#802).
- Crafting: search an item and Request it in the game, see My requests with Cancel, and Requests for me with Claim / Done from the game; requests reach Discord through your companion or a guildmate's (#805, bot side #804).
- Call for help is a small closable toast, quiet in combat, with no centre-screen warning (#789).
- The "messages are limited" chat spam is fixed: one global send budget with a back-off that keeps growing up to a cap (#792, #800).
- Blocked actions name their function in the diagnostics, roster and inventory handlers are cheaper (#795).

**Companion**
- One simple window with an Advanced view (export, GRM import and privacy stay there), a four-item tray menu, and the window opens by itself only when something needs you (#799, #801, #803, #806).
- Listed in the Microsoft Store as "Guild Sync Companion" (#794).

**Bot (already live)**
- `/character` panel to link, set a main, unlink and choose a picture, also from a DM (#787, #790, #798).
- Guild-invite channel tidy: handled requests are removed an hour later, plus an officer-only one-time tidy of old ones (#779, #781, #807).
- Reminders by private message are capped, automatic mode is off by default; officers see members without a game (#782).
- World PvP extras on by default; the Discord call-for-help post is removed (#780, #791).
- Painted dungeon card backgrounds for 34 dungeons (#775).
- Craft requests made in game become Discord orders (#804).
- Upload fixes shipped on 12-13 November, after the owner's officer uploads started timing out at 20 s:
  - The guild roster apply writes only what changed and batches its statements (uploads no longer take 19 s) (#811).
  - Discord side effects (cards, notices, boards, directory refreshes, craft posts) run in the background, one at a time per guild, and one timing line per upload is logged (#813).
  - The timing line is gap-free (`body`, `auth`, `access`, every step, `other`) and the guild's settings are read once per upload (#814).
  - The upload is answered within 10 s with `applying` while the apply finishes in the background, retries for the same uploader coalesce, and an unchanged saved file dedupes (the export stamp and the guild roster, events and MOTD no longer count in the checksum) (#815).
  - Recipes, cooldowns and character discovery are applied in batches; a superseded waiting import stops listing as waiting and a resent one applies again; a member whose late apply fails for good gets one private message (#817).

**Verified in a real client on 13 November 2026 (owner's PC, WoW Forever)**
- The single addon window and all its tabs, the short `/guilded help`, a craft request and its cancel, a reload with no blocked action, the four polish fixes (#812), the companion installed over 9.1.6 keeping its settings, and a real sync of an officer upload. Record: docs/V9_2_0_RELEASE_ACCEPTANCE.md.

**Not yet verified**
- Anything that needs a second player: accepting a Layer invite, a crafter claiming a request, the relay for a member without the companion, a real call for help.
- Combat behaviour, and the first minute after login for the "messages are limited" message.
- The Microsoft Store build of the companion (Submission 13 is in certification).

## 9.1.6 — 10 November 2026

Guild sync and invite fixes from the owner's in-game problem log. Details: docs/V9_1_6_RELEASE_NOTES.md.

- Guild sync messages no longer exceed the game's 255-byte limit (standings chunks were silently dropped) (#731).
- `/guilded invite raid` shows copyable `/invite` lines and no longer calls the invite API (#731).
- Guild message-of-the-day reads are guarded in combat (#731).
- The "To invite" window shows the game's real answer per row (not found, already in a guild, declined, joined), keeps one row per requester, and has a Remove button (#731).

## 9.1.5 — 10 November 2026

Run trust and confirmed characters. Details: docs/V9_1_5_RELEASE_NOTES.md.

- Unsigned companions also send runs that guildmates' addons relayed, so one companion carries addon-only members' runs (#725).
- A run counts with a roster/linked party member or a second PC agreeing; `/guilded dungeon` shows "received by Discord, not counted yet: reason" (#725).
- During Season 1, anonymous-only runs still count, marked as device runs; this turns off when Season 2 starts (#726).
- "Confirmed" needs the member's own companion plus the guild roster or a heard verify code; nicknames follow confirmed mains only (#724).
- The bot side of all three is already live.

## 9.1.4 — 10 November 2026

Linking and dungeon fixes after the 9.1.3 retest. Details: docs/V9_1_4_RELEASE_NOTES.md.

- `/gdungeons` and `/gdg` work with Guilded alone and answer for guildmates' runs (#712); dungeons-only members' runs reach the leaderboards through a guildmate (#715).
- World map dots, no blocked guild reads, the welcome retried, Invite buttons show a copy box (#714).
- The "Linked to Discord" line is per character (#717).
- Wrong-server guard: links only where the server knows the in-game guild; sign-in lists matching servers first; `/api/v1/companion/leave` (#719); stronger proof wins, unlink detaches, `/officer character move` (#720).
- Bot: Guilded Clash balance, 16 Health and Sudden Death (#718, server side; the phone app is separate).

## 9.1.3 — 9 November 2026

Plug-and-play fixes from the two-PC fresh-install test of 9.1.2. Details: docs/V9_1_3_RELEASE_NOTES.md.

- Both addons (GuildedDungeons too) update by themselves with the companion; the zero-setup companion home, French texts, `/guilded dungeon` never silent, Envoyé/Reçu times, panel drag fix (#705); Start page wording (#706).
- Unsigned companions: dungeon-run receipts reach the addon end to end, so runs no longer wait forever; the stale Discord link line is cleared; the `/gdungeons` French string (#708).
- Repair shows sign-in as optional, the uninstaller keeps your data and removes the startup entry, and a website install imports the Store settings (#707).

## 9.1.2 — 9 November 2026

A clear 3-step companion guide everywhere, and one profession name in every game language. Details: docs/V9_1_2_RELEASE_NOTES.md.

- Addon, website, /help and the CurseForge text: one 3-step guide to install the companion, also at `/guilded companion` and `/gdungeons companion` (#699); the website Start page says the companion needs no sign-in (#701).
- Professions are stored under one English name, so Cooking and Cuisine no longer split between French and English clients; the bot migration is already live (#702).

## 9.1.1 — 9 November 2026

The zero-setup companion now finds your guild's Discord by itself and uploads your dungeon runs without signing in. Details: docs/V9_1_1_RELEASE_NOTES.md.

- Companion: the Discord server is matched by normalised guild name (realm is only a hint), the message names guild and realm, "Saved runs ... waiting" is translated (#695).
- Bot: unsigned device uploads carry dungeon runs, stored and scored like any run (#694); empty dungeon boards explain why (#693).
- Mobile: Rare card paintings wired in (#692).

## 9.1.0 — 9 November 2026

The companion no longer needs any setup: install it and it syncs. Details: docs/V9_1_0_RELEASE_NOTES.md.

- Companion: zero-setup sync with a device key, server chosen from the in-game guild, optional Discord sign-in that claims the device (#684).
- Bot: `/api/v1/device/register|uploads|claim`, reported characters in `/roster gaps`, migration `companion_devices`.
- Website Worker: allow-lists the device routes.

## 9.0.9 — 9 November 2026

Invite buttons that work, uploads that survive collisions, downloads from the website. Details: docs/V9_0_9_RELEASE_NOTES.md.

- Addon: every guild and party Invite button is a secure /ginvite or /invite macro button (#681).
- Companion: survives two connections uploading one file (P2034), queues uploads, warns about a wrong server, adds Remove this server (#682).
- Website and companion: members download from the website, not GitHub (#683, #680).
- Bot: smaller addon-import payloads, harder pruning, lighter backups (#679).

## 9.0.8 — 9 November 2026

Runs stop waiting forever, no more blocked-action popups from the chat tab or the map. Details: docs/V9_0_8_RELEASE_NOTES.md.

- Bot and addon: every received dungeon run is confirmed back, so none stay "waiting to reach Discord"; faster uploads (#669).
- Addon: the chat tab and auto-invite no longer call protected game functions; map dots on Guilded's own layer (#662, #668).
- Companion (Store): can start with Windows (#669).
- Bot: confirmed vs reported characters, rank roles preview, roster freshness in /setup status (#667); French raid application card (#664).

## 9.0.7 — 9 November 2026

`/ginvite` works again with Guilded Dungeons, and every WoW Forever achievement becomes a badge. Details: docs/V9_0_7_RELEASE_NOTES.md.

- Addon: Guilded Dungeons no longer blocks `/ginvite` and other game slash commands (#655).
- Addon: no Lua error or blocked actions after a duel (tooltips are left alone in combat; call for help knows a duel) (#657).
- Addon and companion: every in-game achievement is recorded and shown as a generated badge (#649).
- Website (already live): the companion installer downloads in one piece from the Guilded server, GitHub as fallback (#653).

## 9.0.6 — 8 November 2026

Companion downloads from the Guilded website, and an achievement probe for WoW Forever. Details: docs/V9_0_6_RELEASE_NOTES.md.

- Companion: checks for updates, downloads its installer and installs the addon from the Guilded website first, with GitHub as the fallback. Every file is checked against its SHA-256.
- Addon: `/guilded probe achievements` shows which achievement information WoW Forever gives addons (read-only).
- Bot (already live): Guilded Clash (the card game: collection, packs, AI and PvE matches, guild-only trading, friendly and ranked player-vs-player), clearer board channels, standings answers within 17 s.

## 9.0.5 — 8 November 2026

Fix for the login popup on WoW Forever, plus the bot updates live since 9.0.4. Details: docs/V9_0_5_RELEASE_NOTES.md.

- Addon: no more "Guilded has been blocked from an action only available to the Blizzard UI" at login. WoW Forever does not let addons edit guild notes, so the officer auto notes stop trying, and any guild action the game refuses is not retried.
- Bot (already live): the dungeon score on each run card, and one group finder for dungeons and PvP (pick Dungeon, Battleground, Arena or World PvP first).

## 9.0.4 — 8 November 2026

Fixes from the first in-game check of 9.0.3 and the night after it. Details: docs/V9_0_4_RELEASE_NOTES.md.

- Addon: no more "Guilded has been blocked from an action only available to the Blizzard UI" at login (the guild roster professions tooltip no longer hooks a Blizzard mixin).
- Companion: several WoW accounts on one PC sync by themselves, after one "is it yours too?" question; a line per account and a switch for each.
- Bot (already live): character pictures on cards and profiles, record cards, polished cards and French text, item previews that always link, the WoW role button fix, clearer addon-import failures with retries, and deploy guards so an update can no longer freeze the server.

## 9.0.3 — 7 November 2026

Guilded is now WoW Forever only, plus fixes from the day after 9.0.2. Details: docs/V9_0_3_RELEASE_NOTES.md.

- Addon: loads on WoW Forever only (other versions' code removed; saved data still read), world PvP stats feed the new board.
- Companion: syncs WoW Forever only, with a clear message for other game folders.
- Bot (already live): world PvP board on the PvP ladder, any online guild member tagged for invite requests and joins detected from the roster, correct roles on dungeon cards, plain-letter names on cards, Forever-only commands and website, steadier deploys.

## 9.0.2 — 7 November 2026

New addon and companion features, plus a day of bot updates. Details: docs/V9_0_2_RELEASE_NOTES.md.

- Addon: dungeon stats screens (per-dungeon detail, guild comparison, boss splits), in-game crafting orders page, world PvP stats (`/guilded worldpvp`), traced dungeon maps (`/guilded maptrace`), profession milestones, guild overview panel and board, clearer dungeon window, window-close fix, and no more false "Under attack?" offers.
- Companion: redesigned (Settings page, plain words, officer Server page), sets itself up on first start, Update now button, and the installer replaces a Microsoft Store install while keeping its settings.
- Bot: guild activity ladder, Top crafters ladder and craft history, craft order channels with opt-in crafter pings, duel scoring by level difference, PvP finder card, 24h rank arrows on ladder cards, read-only board channels, rookie of the week, profession badges, invite-channel pre-linking, and the countdowns feature removed.
- Server: deploys run at low priority so the bot keeps answering during an update.

## 9.0.1 — 7 November 2026

Fixes and polish after 9.0.0. Details: docs/V9_0_1_RELEASE_NOTES.md.

- Addon: guild snapshot error fixed, companion download window, roster admin window, Info and data tab, officer notes with professions and EP,GP, join greeting, recipe/cooldown/attunement relay, one name standard.
- Bot: one dungeon card per run, Profession Details hang fixed, nickname sync, race to 60 cards and Hall of Fame edits, linked-characters message, Delete my data, Season 1 leniency.
- New Forever final bosses, minimap button spot, chat tab retry, death heat map positions.
- Companion installer closes a running companion by itself.
- Website pages, a public page per guild, and deploy cleanup.

## 9.0.0 — 6 November 2026

The 8.5 work ships as 9.0, tracked in ROADMAP.md as tracks A-K plus the owner batches. Every new
feature is on by default in every server, with officer and member off switches.

- Achievements and badges cleanup (A); a race to 60 board with a Hall of Fame, duel and
  battleground ladders and PvP channels (B).
- Roster and membership: who's-missing, character names, nickname sync and a roster visual (C);
  the Artisans' Gallery and crafter "last seen" (D).
- Addon quality of life: Guilded chat tab on by default, a minimap button that is always placed,
  localized login line and popup fixes (E).
- Companion: setup and Repair, simpler settings that cannot hang on save, sign-in Reopen, easier
  linking (F, L).
- Server and guild statistics (G); armory spike (I); call for help in world PvP, a PvP finder and
  levelling partners (J).
- Addon-only members still sync: guild roster, bank and event sync, in-game raid sign-up (K);
  a recruiting kit and the first-link Discord DM.

Protocol remains 2. The Store companion ships as 9.0.0.0.

## 8.4.7 — 6 November 2026

Forever dungeon runs now complete and count: the addon recognises Forever final bosses
(previously only Deadmines and Hall of Thanes), and at login it recovers saved runs that were
marked abandoned but hold a native final-boss kill. The directly downloaded companion now
updates itself silently, and every release carries a fixed-name `Guilded.Companion.Setup.exe`
for a stable download link. Protocol remains 2. See [release notes](docs/V8_4_7_RELEASE_NOTES.md).

## 8.4.6 — 6 November 2026

Guildmates share the ledger with each other (on by default; `/guilded ledgersync off` turns
it off), a live duel board in the PvP stats channel, the companion always watches the
account-level saved-data folder (fixing members whose companion watched a character folder),
no more blocked actions in combat, a compact "Crafted by" tooltip, and a Forever-only focus:
other WoW editions are hidden and PoE2 tracking is removed from the companion and
achievements (the PoE2 Discord community stays). Protocol remains 2. See [release notes](docs/V8_4_6_RELEASE_NOTES.md).

## 8.4.5 — 5 November 2026

Milestone announcements in guild chat (on by default; `/guilded announce off` turns them
off), new achievements, the duel leaderboard (Duels tab, Discord and website), a guild
message assistant (WoW does not let addons set the message of the day, so it is copy and
paste), and Availability and scroll fixes in the addon windows. The companion needs the new
build for the new achievements. Protocol remains 2. See [release notes](docs/V8_4_5_RELEASE_NOTES.md).

## 8.4.4 — 5 November 2026

WoW Forever launch-week release. Linking is automatic (no codes to type, with a clearer
linking prompt), Forever guilds on synced realms share one guild key, Forever is the default
edition, the companion detects the live Forever saved data on its own, crafters can offer
crafts from the craft board (off by default), and item previews are off by default. The addon
windows get a round of in-game layout fixes. Protocol remains 2. See [release notes](docs/V8_4_4_RELEASE_NOTES.md).

## 8.4.3 — 4 November 2026

WoW Forever launch fixes for the companion: "Find my saved data" now switches a
beta or stale watched file to the live Forever one, a single Forever file is picked
automatically when other editions' files exist, and a wrong-edition Guilded addon
in a game folder is flagged. The website proxy now passes the standings "nothing
changed" answer through instead of reporting a redirect error. Release tooling adds
`npm run addon:verify-editions`. Protocol remains 2. See [release notes](docs/V8_4_3_RELEASE_NOTES.md).

## 8.4.2 — 3 November 2026

Companion: fix startup crash on launch (a removed button was still bound, so the
window never finished loading); Link everything screen polish, with empty panels
hidden while signed out. The Store's 8.4.1.0 package has the crash; 8.4.2.0
replaces it. Protocol remains 2. See [release notes](docs/V8_4_2_RELEASE_NOTES.md).

## 8.4.1 — 3 November 2026

Brings the Windows companion and its Microsoft Store package up to date: the
first-run "Link everything" screen (Discord, optional Battle.net, automatic
character proof) and a main status screen with a character table, big actions
and plain linked states. Also ships the redesigned owner console, the Quick
reference page, redesigned achievement cards and WoW guild rank. Protocol
remains 2. See [release notes](docs/V8_4_1_RELEASE_NOTES.md).

- The companion sends English PoE2 level-ups (`: Name (Class) is now level N`)
  for the character named in its settings, after tracking is turned on. Other
  players' lines are not sent. My characters shows guild rank and spec. A fresh
  checkout builds the window before the app opens. A real current-patch
  `Client.txt` has not confirmed the level-up line yet.

## 8.4.0 — 30 October 2026 candidate

Opt-in provisional battleground capture, paired-owner consent checks, private
history and withdrawal, participation statistics, optional single-use premade
codes and launch QA fixes. Verified matches remain gated on live acceptance.
See [release notes](docs/V8_4_0_RELEASE_NOTES.md); packaging/deployment pending.

## 8.3.0 — 30 October 2026 candidate

Opt-in weekly questions, private recap schedules and approved vacancy alerts;
private battleground planning; clearer Home, edition navigation, leaderboards
and EN/FR member guides. Web sync remains available alongside automatic Windows
sync. Candidate validation and publication are pending; protocol remains 2.
See [release notes](docs/archive/releases/V8_3_0_RELEASE_NOTES.md).

## 8.2.0 — 30 October 2026 candidate

Approved versioned raid playbooks and catch-up notes, voluntary supply planning,
explainable bench advice, private member data/calendar/handover pages, optional
onboarding, reviewed community features and truthful companion sync evidence.
Includes isolated test pools, safer provisional character corrections, retry and
scope fixes, Retail catalog/result-card corrections and translated layout polish.
Protocol remains 2. Final publication is pending; existing provider bytes remain
intact. See [release notes](docs/archive/releases/V8_2_0_RELEASE_NOTES.md).

## 8.1.0 — Candidate for 4 November 2026

RCLootCouncil/Gargul loot-history conversion with explicit character mapping,
in-game preview and typed confirmation, persistent local history, deduplication,
filtering and last-batch undo. Live awards and EP/GP remain unchanged. Includes
clearer raid signup cards, public-origin reliability and the overflow-safe private
bug inbox. Protocol stays 2. This candidate is not published or deployed;
8.0.2 downloads remain intact. See [candidate notes](docs/archive/releases/V8_1_0_RELEASE_NOTES.md).

## 8.0.2 — 28 October 2026

Safety patch from the final 8.0.1 audit: in-game spreadsheet exports keep
formula-like text literal while preserving numeric cells and saved data.
Participation status aggregates in PostgreSQL instead of loading a season's
whole point ledger. Existing 8.0.1 downloads remain intact; protocol stays 2.
See [release notes](docs/archive/releases/V8_0_2_RELEASE_NOTES.md).

## 8.0.1 — 28 October 2026

Complete German and Spanish addon translations, including calendar, loot, roster,
GRM, privacy and error messages. French wording/accents and missing labels are
reviewed; formatting-slot guards cover padded timers and all language catalogues.
Store-signed Windows installation and certificate-chain verification are recorded.
Existing protocol, data, scores and permissions are preserved.
See [release notes](docs/archive/releases/V8_0_1_RELEASE_NOTES.md).

## 8.0.0 — 28 October 2026

Security and reliability hardening, lossless ledger storage compaction, shared inbound
validation, versioned Retail overtime credit, authenticated origin isolation, server-rendered
French indexing, accessibility refinements and Core presentation extraction. Includes typed
Discord confirmation, encrypted Windows profiles, bounded files/queues, clearer signup
errors, resolved leaderboard names and Microsoft Store links.
See [release notes](docs/archive/releases/V8_0_0_RELEASE_NOTES.md) and [publication gates](docs/archive/releases/V8_0_LAUNCH_READINESS.md).

## 7.5.1 — 27 October 2026

Loot follows the original rules (EPGP priority floor, decay rounding up and reaching every balance,
reversal floor, full standby EP, minimum-EP bid order, weekly SR+), the guild page shows the same loot
text as Discord, a Guilds directory and player search on the website, Codex's dungeon evidence and
award reconciliation (Season 1 stays on current-v1) and a private preview for `/report bug`.
See [release notes](docs/archive/releases/V7_5_1_RELEASE_NOTES.md).

## 7.5.0 — 26 October 2026 (release candidate)

Audited web main/alt changes, evidence-based roster participation, opt-in availability,
edition event boards and reminders, optional Classic/Forever buffs, edition-filtered
raid presets and deferred test-raid interactions. Adds Microsoft Store packaging,
protected Store settings and a bilingual privacy notice. Store certification remains
separate from the release. Also adds signup deadlines/Late, voice attendance,
outbid DMs, Era/Forever buff-drop announcements, configurable character signups,
scored profile previews, key-level filters, team attendance, trial tracking,
do-not-invite lists, optional starboard/message logs and clearer lottery entry.
In game, a new Officer tools page adds a guild event log, guild bank snapshots, a
prospect list and welcome whisper, softres.it and That's My BiS imports and a pug gear
check; also main names in chat, compressed officer ledger sync, a speed recorder and
an optional consumable penalty on group EP awards.
See [release notes](docs/archive/releases/V7_5_0_RELEASE_NOTES.md).

## 7.4.0 — 25 October 2026

Roster and guild dashboards, guarded native bulk actions, GRM local history migration,
edition buff coverage and opt-in presence/key tools. Integrates Claude walkthrough/loot
work and fixes core permissions, stale editors, character paging, atomic backup changes
and import privacy. Protocol 2; game/client checks remain pending.
See [release notes](docs/archive/releases/V7_4_0_RELEASE_NOTES.md).

## 7.3.2 Release — 25 October 2026

- Owner authorized publication before unavailable game/two-PC tests; those remain follow-up.
- Complete multi-edition connected product, 135 provisional dungeon routes and an eight-map
  Raider.IO-inspired Guilded Mythic+ rating. See docs/archive/releases/V7_3_2_RELEASE_NOTES.md.

- Pre-launch features (candidate only): editable raid seat presets in `/lead create`
  and core Size & roles; Components V2 for new raid signup posts with existing post
  links/layouts preserved; downloadable PNG cards and link previews for public
  characters and accepted runs. Real Discord rendering/button checks remain pending.
- Companion: silently refresh public-raid freshness timestamps instead of logging
  an EPGP sync every two minutes. Data changes and repaired files still log; vacancy
  expiry, polling and upload speed remain intact.
- Launch preparation: stabilize the companion sync regression around completed writes and
  controlled polling; include Guilded Dungeons and packaged companion-source checks in release
  verification/CI. Refresh English/French setup guides and publication drafts, with an explicit
  public-release hold until game and two-PC acceptance passes.
- Patch vulnerable transitive HTTP/URI dependencies: undici 6.29.1 / 7.30.1 and fast-uri
  3.1.9. Keep Miniflare's HTTP dependency on patched 7.x without downgrading Wrangler.

- Public dungeon leaderboards rank runs by the guild seasons' own check: the addon must see the
  final boss die (no manual stops), the route and levels come from the run's evidence, and a run
  counts for each player there for 80% of it. Unranked runs still show, with the reason; rows
  uploaded before this keep the older check and say so. Each official season freezes its rules
  when it starts (later only new routes are added), confirmations count independent players'
  reports (a guild copy and the member's own upload are one), and boards read every run instead
  of the fastest 5,000. Migration `20261124090000_public_score_evidence`; deploy before Season 1
  starts on 4 November ([analysis](docs/RAIDER_IO_SCORING_ANALYSIS_2026-10-22.md),
  [leaderboards](docs/PUBLIC_DUNGEON_LEADERBOARDS.md)).
- Public character pages show a best next improvement and role scores, in English and French. For
  each route of the character's bracket: the target, the current best, whether it counts, the
  slowest clear that would add at least 5 points to the season score with the exact gain, and
  which counted route it would push out; a faster run outside the best routes is said to add
  nothing yet. Times are labelled scenarios, not predictions. Tank, healer and DPS scores each use
  that role's runs only and are never added together; runs with no recorded role stay unknown.
- Launch-day protection for the companion (WoW Forever goes live 4 November 2026): if the
  watched `Guilded.lua` / `GuildedDungeons.lua` is in the beta folder and another game folder of
  the same install has the file, or it has not changed for 3 days while another folder's copy is
  newer, the Windows app's Overview offers **Switch to the live game folder** (in French when
  Windows is), with one Windows notification. Same account folder first; beta folders and older
  files are never offered; Keep this folder is not asked again for that file. The command-line
  companion prints a warning. Shared check: `companion/live-folder.mjs`.
- Overview shows the watched folder, last upload and when the saved file last changed, in amber
  after 3 days without a change.
- Hosted bot: optional automatic approval. With `HOSTED_AUTO_APPROVE_DAYS` set (off by default), a
  Lite server is approved by itself after that many days once it ran `/setup start`, has
  `HOSTED_AUTO_APPROVE_MEMBERS` members (default 5) and used a command in the last 7 days; the
  owner's request DM shows the date and **Block** stays the veto. Messages say "free hosted bot"
  instead of "pilot" ([guide](docs/HOSTED_PILOT.md)).

### Initial 7.3.2 candidate — 23 October 2026

- UTC database sessions, stronger dungeon evidence and calibration guardrails, role guidance and standalone score snapshots.
- Staged server updates and stopped-service recovery; installed companion launch/capture fixes.
- Optional durable dungeon-history reset boundary prevents old offline uploads recreating wiped results.
- Matching candidate packages; actual game and two-PC acceptance remains pending.

## 7.3.1 Release — 22 October 2026

- Raid reports require level 60, distinguish levelling from gear problems, flag checks older than 24 hours, and use the current command link.
- Companion updates retain installer details arriving after the bot version, retry lookup on click, and distinguish a browser download from an installer handoff. Launch errors allow retry without closing the app.
- See [release notes](docs/archive/releases/V7_3_1_RELEASE_NOTES.md).

- Linking without a companion: `/character pair` and the welcome button show one line,
  `/guilded verify ABCD-EFGH`, to paste in WoW chat once. Every character on that WoW account
  then links itself (the first as main) on the next upload from an officer's companion, with a
  DM to the member and a line in the log channel. Only officer uploads link this way; unlinked
  characters stay unlinked. Needs the officer's addon and companion from this release.
  Migration `20261123090000_character_verify`.
- `/setup` status warns officers (⚠️, optional) when no officer's companion has synced in 2 weeks,
  since addon-only members' data and links only arrive that way. Shown only in guilds that use
  WoW sync.
- Without a guild, `/guilded verify` says there is nothing to link and saves nothing; the rest of
  the addon keeps working with no guild and no Discord (checked by a full-addon test).

## 7.2.1 Release — 20 October 2026

- Leaderboards-only companions read both `GuildedDungeons.lua` and `Guilded.lua`, so runs reach
  the public leaderboards with both addons installed; setup explains each connection and leads with
  Sign in with Discord (nothing to type) on the companion, My page and Discord; 8 database
  connections and a calmer startup; deploys stop when Discord refuses the commands; error reports
  say where they happened ([notes](docs/archive/releases/V7_2_1_RELEASE_NOTES.md)).
- Dungeon seasons follow one calendar set by the bot owner (`/guilded-season`, home server only):
  Season 1 starts 4 November 2026 at 3 PM Pacific and runs until the owner starts the next one
  (a big patch, or after 2-3 months). Every guild and the public leaderboards follow it; officers
  can no longer start seasons (`/officer dungeon season-start` / `bracket-start` removed,
  `/organize dungeon-seasons` is read-only). Migration `20261121090000_official_seasons`.

## 7.2.0 Release — 19 October 2026

- Companion: Sign in with Discord replaces pairing codes (codes stay as a fallback), one-click
  Update now in the Windows app, setup says addon-only guilds need nothing; website: one menu on
  every page and a calmer home page ([notes](docs/archive/releases/V7_2_0_RELEASE_NOTES.md)).

## 7.1.0 Release — 19 October 2026

- Monthly dungeon seasons from the 4 November release (`/organize dungeon-seasons`), weekly and
  monthly leaderboards in Discord (`/dungeon leaderboard period:`) and in the addon (Week / Month
  switch), and Raider.IO-style public leaderboards with character and guild pages
  ([notes](docs/archive/releases/V7_1_0_RELEASE_NOTES.md)).

## 7.0.0 Release — 19 October 2026

- Website: sign in with Discord, recruitment listings (`/mod recruit`) with applications that arrive
  in Discord, "looking for a guild" cards, and public dungeon leaderboards (`/mod leaderboard`).
  Migrations `20261119100000_web_recruitment` and `20261119110000_public_dungeons`.
- New standalone addon Guilded Dungeons; the companion gets a personal mode for it and an
  Export to spreadsheet button. `/report export` moved to `/officer export`.
- A provisional all-level dungeon season can be previewed, started and recalibrated
  (`/officer dungeon bracket-preview|bracket-start|recalibrate`). Ko-fi links everywhere
  ([notes](docs/archive/releases/V7_0_0_RELEASE_NOTES.md)).

## 6.7.0 Release — 18 October 2026

- Members see only their commands: officer-only commands are hidden, and leader and officer
  subcommands moved to `/lead`, `/officer` and `/organize` (for example `/raid create` →
  `/lead create`, `/epgp decay` → `/officer epgp decay`). Leaders without Manage Events or
  Manage Server need a one-time Integrations setting; `/setup` and `/system status` warn
  when a role can't see them ([notes](docs/archive/releases/V6_7_0_RELEASE_NOTES.md)).

## 6.6.0 Release — 18 October 2026

- Guilded Lite: servers that add the hosted bot get setup, help, FAQ, bug reports, dungeon groups
  and basic raid signups right away; approval unlocks everything without a reinvite
  (`HOSTED_LITE_LIMIT`, default 50). Unused Lite servers are warned, then left.
- Dungeon rules version 6 (prepared, not active): level brackets 15-29 / 30-44 / 45-59 / 60, an
  over-level penalty, a `bracket` option on `/dungeon leaderboard` and `/dungeon season`, and
  brackets in the addon's score panel and tooltips.
- Addon: `/guilded sheet standings|loot|attendance|raids|dungeons` and a Copy for Excel button
  copy tables to paste into Excel or Google Sheets.
- Ko-fi support link in `/help`, the companion and the addon's Settings page; roadmap updated
  ([notes](docs/archive/releases/V6_6_0_RELEASE_NOTES.md)).

## 6.5.2 Release — 18 October 2026

- Update prompts: the Windows companion shows a **Download update** banner, a tray note and
  one Windows notification when a newer release (or a newer bot) is out. A self-hosted bot
  checks GitHub daily and tells each server's officer log once per new version
  (`UPDATE_CHECK=false` turns it off; the official hosted bot skips it). Migration
  `20261118090000_update_notice` adds `GuildSettings.lastUpdateNoticeVersion`.
- `/character pair` and `/poe pair` show the connection code first, alone in a copyable box,
  instead of in bold inside a sentence.

## 6.5.1 Release — 17 October 2026

- Companions (online and Windows): connecting needs only the `/character pair` code; the bot
  finds the server from it and the server ID moved to Advanced preferences. The online
  companion shows its real version (it always said 6.1.0) and hides Disconnect until linked.
  `/character pair` and `/poe pair` no longer tell members to check the server ID.

## 6.5.0 Release — 17 October 2026

- Raid-night tools: templates, notes, attendance from the core roster, undo, raid discard and
  `/guilded raids`; members see their EP/GP and loot history without Discord
  ([notes](docs/archive/releases/V6_5_0_RELEASE_NOTES.md)).
- Core setup/edit now offers raid size and tank/healer/DPS targets, weekday selection,
  a launch date and a 1–90 day planning window with preview before saving. Future
  launch raids can be prepared immediately; new raids inherit core signup limits.
  Existing raids remain unchanged. See `docs/CORE_PLANNING.md`.
- Bot: replies use the current ephemeral flag (no deprecation warnings).
- `/setup start` shows a "Working on it" line while it creates channels and roles.

## 6.4.0 Release — 17 October 2026

- Guided in-game guild setup (`/guilded setup guild`), end-of-raid summary (`/guilded summary`),
  level-aware gear checks (`/guilded slots level`) and season freshness ([notes](docs/archive/releases/V6_4_0_RELEASE_NOTES.md)).
- Party games only in the Guilded Games addon; roll-off fixes found with both addons installed.
- Bot: current discord.js pinned-message API (no startup warning).

## 6.3.2 Release — 17 October 2026

- Addon polish from a full in-game pass ([notes](docs/archive/releases/V6_3_2_RELEASE_NOTES.md)): the login gear
  check no longer shares "10 empty slots", the chat tab closes and reopens properly, members see
  SR+, Escape and Close work on the game windows Guilded opens, and `/guilded` opens the window.
- Local guild page as three numbered steps with explanations and feedback for new officers.
- The automatic gear check tells the guild only when something changed (10-minute check-in).

## 6.3.1 Release — 16 October 2026

- WoW Forever: whispers use the name the game gave, so the version notice, the guild's module
  settings for members and the loot council list arrive ([notes](docs/archive/releases/V6_3_1_RELEASE_NOTES.md)).
- In game: soft-reserve roll-off (G9) and the guild map pass on two PCs.

## 6.3.0 Release — 16 October 2026

- Guild-wide sync: any member relays newer standings, item data and dungeon boards; Home shows
  how fresh they are ([notes](docs/archive/releases/V6_3_0_RELEASE_NOTES.md)).
- Fixes from the first two-PC in-game check: ledger sync in both directions, guild join without
  `/reload`, WoW Forever full names, backup and restore between PCs, in-game-only standings.
- Recent dungeon runs show their date and season; French interface fixes.

## 6.2.1 Release — 16 October 2026

- Guild web pages at `/g/<name>/`, managed by officers with `/mod page` ([notes](docs/archive/releases/V6_2_1_RELEASE_NOTES.md)).
- Setup follows the server's own categories and game role; per-core officers-only attendance
  channels; the shared raid roster channel is retired.
- `/report bug` gives a reference and reaches the developer; `npm run bugs` writes the inbox.
- Sync: stamps survive restarts, companion uploads skip raids older than 90 days, the folder
  watch retries, and `/guilded ledgersync status` shows each officer partner.
- Scheduled uptime check of the bot, website and a guild page.

## 6.2.0 Release — 16 October 2026

- Released at the owner's direction; real-client checks continue as follow-up
  ([checklist](docs/V6_2_GAME_ACCEPTANCE.md), [notes](docs/archive/releases/V6_2_RELEASE_NOTES.md)).
- Addon-only guild management: local cores, rosters, record-keeper backup handover.
- Faster, lighter companion sync, `GuildedData` recovery folder, compact officer bridge,
  and optional officer ledger sharing for in-game-only guilds.
- November dungeon scoring preparation (nothing activated) and Deadmines completion fix.
- Party games moved to the separate Guilded Games addon; soft-reserve rolls stay in Guilded.
- Faster, lighter sync (`docs/SYNC_SPEEDUPS_2026-10-15.md`). The bot caches each companion's
  standings with an ETag and can hold the request until something changes, so awards and
  imports reach the addon folder in seconds instead of up to two minutes. Uploads are
  gzip-compressed and leave out ledger and loot entries the bot already stored, so they no
  longer grow toward the 1 MB limit. Imports insert new ledger rows in one call and skip
  unchanged gear digests, recipes and attunements. The companion also writes a `GuildedData`
  addon folder that addon updates do not wipe, restarts its file watch by itself and checks
  for missed saves. In game, the officer bridge sends about half the messages to newer addons,
  and officers no longer all answer the same request. In-game-only guilds can turn on
  `/guilded ledgersync` so officers share EP/GP entries with each other. Older addons and
  companions keep working unchanged.
- Community hall of fame (`docs/COMMUNITY_HALL_OF_FAME.md`): a weekly MVP role, a
  rookie of the week, monthly podium roles and a `🏅・hall-of-fame` channel with a
  weekly recap of the guild. `/community honors` shows the history ("3rd time MVP!");
  officers get `/community honors-preview` and `/community honors-settings` (weekly
  on/off, Monday or WoW-reset weeks, optional MVP ping). The `/setup` checklist shows it.
- Database updates use `DIRECT_URL` when set (a direct, non-pooled connection), so a
  failed update can no longer leave its lock on a pooled connection and keep the bot down.
- `/config` is its own command again (it was `/setup config`). Same subcommands and
  options; `/setup` keeps `start`, `testraid`, `selfroles` and `reset`. This frees room
  under Discord's size limit for the merged `/setup` command.
- The setup preflight and setup wizard tests allow more time on a busy machine.

## 6.0.0 Release — 5 October 2026

- Promoted to full Release at the owner's direction. The next planned version is 6.1.0.
- Website, guides and Quebec Gold companion share https://guilded-wow.kcaron.workers.dev/.
- Matching addon, Windows companion, source, release notes and verified SHA-256 sums:
  [6.0.0 release](https://github.com/kevincaron28/Guilded/releases/tag/v6.0.0).
- Complete local preparation passed 1,233 tests, TypeScript, ESLint, addon validation,
  dependency audits and Windows packaging. Final release-source PostgreSQL/restore,
  Windows packaging and Worker deployment checks passed.
- Remaining real-client checks are tracked as post-release follow-up in
  [the finalization checklist](docs/archive/V6_0_FINALIZATION_CHECKLIST.md); they are not
  marked passed by the release decision. The earlier beta notes below are history.

## 6.0.0 Beta — 4 October 2026

This is a testing beta, not a stable release. Back up SavedVariables before upgrading.

- Loot responses show pending/confirmed feedback for raiders and visible responses for officers.
- Includes the tested off-spec pricing, GP import/reversal, personal pairing and standings workflows from the 5.0 beta stabilization work.
- Removes Raid tools entirely: target/floor markers, tank marking and boss plans will be developed later as an optional standalone addon. Saved plans and settings are preserved.
- Includes guild map diagnostics, automatic recipe sharing, and clearer member/owner setup guides.
- Bot, addon and companion source versions are aligned at 6.0.0; synchronization protocol remains 2.

Remaining live acceptance includes fresh Alliance guild setup, Windows clean install/upgrade and recovery on a non-developer PC, competing/consecutive awards, concurrent officer uploads, permission revocation and a full real raid. Calendar and other game APIs depend on client support. Do not treat these pending checks as passes.

Install the complete Guilded folder, including Guilded.toc. Do not delete your saved data. For addon-only testing, keep WoW companion syncing paused. Discord integration needs the guild owner's configured bot and personal pairing; no database or Discord reset is part of this beta package.


## 5.0.0 stabilization (unreleased)

- **Wishlists, item prices and cores from the companion.** The desktop and online companion get two pages. **Wishlist**: each member adds, reprioritizes and removes items on their own characters (same list as `/wishlist`). **Cores & prices**: everyone sees each core's prices, rules and roster; Raid Leaders, officers and Guild Masters can set or remove prices one by one or paste a whole list (per core or guild-wide), change a core's description, realm, loot system and EP/GP rules (empty = guild default), and add, move, bench or remove players with their character and backup characters. The bot checks the member's Discord roles on every change, records it in the audit log, refuses an edit over a value someone else changed meanwhile, and refreshes the core's roster message. Schedules, the point pool and creating, renaming or deleting a core stay in Discord. New API `/api/v1/manage`; no database change.
- **Raid attendance over a season, for officers.** `/raid season name:<name> [start:YYYY-MM-DD]` starts a season (a date range; the one before it ends there) and `/raid season` alone lists them. `/raid history [season] [core] [player]` shows each member's attendance rate, their count per status and their last raids, with a spreadsheet file holding one line per member and one column per raid; with `player:` it lists that member's raids. Only the officer who asked sees it. The season's summary is pinned in the raid attendance channel (or the officer log) and updated after each raid report. A member is expected at a raid when they signed up or are a main of its core since before that raid; expected with nothing recorded shows as ❓ and is never counted as absent. Raids are placed in a season by date, so earlier raids are included. Migration `20261105090000_raid_seasons` (additive, new table `RaidSeason`).
- **Welcome onboarding.** The welcome message and a pinned **Start here** panel in the welcome channel carry four buttons that answer privately: **Rules** (read the rules channel, then confirm), **Pick my games** (a menu of up to 25 roles instead of 5 buttons), **Link my WoW character** (the `/character pair` code with the steps) and **First steps** (a personal checklist). Set in `/setup start` step 5: the rules channel, **Rules required** (nobody picks a game or pairs before accepting the rules, and the applicant role is given on acceptance instead of on join) and **Reminder** (one private message a day after joining to someone who has not finished, never repeated). Both are off by default. The panel is posted when the welcome channel is picked and by "Update bot messages". Buttons on welcome messages already sent keep working. Migration `20261105090000_welcome_onboarding` (additive: three `GuildSettings` columns, new table `MemberOnboarding`).
- **Participation counts every text channel and every voice channel by default.** Threads, forums, voice-channel chat and the AFK channel are still left out, and a member only earns in a channel they can see. `/participation settings all-text:false` or `all-voice:false` goes back to a chosen list of channels. This also applies to a season that was already configured.
- **Raid signups no longer show each character's realm.** Instead a core, and a raid, is on one realm: a character from another realm is refused with a message naming both realms. The realm is the one set with `/core create realm:` or `/core edit core:<name> realm:<realm>`; when none is set, it is the realm the characters already in the core (or already signed up to a raid with no core) share. Migration `20261104090000_core_realm` (additive).
- **Raid reports and loot logs live only in each raid core's category.** `/setup` no longer creates a server-wide raid-logs or loot-log channel, and `/config channel` no longer offers them. A core's loot log and raid reports follow its category's permissions exactly (Discord's "sync permissions"), applied to existing cores at startup. A raid or award with no core posts in announcements. `/setup uninstall` still finds server-wide channels made by an earlier version.
- **Community seasons last one month by default.** When the month is over (server time), the season is archived with its final standings and the next one starts by itself with the same channels, audience and participation rules, and an announcement. A season with an open activity, pending evidence or a pending nomination waits until those are closed. `/community season-settings monthly:false` keeps a season running until an organizer ends it.
- **Weekly raid signups open six days before the raid** instead of seven.
- **Signup posts of past raids are removed 24 hours after the raid ended** (or was cancelled; a raid nobody started counts as over six hours after its start time). The raid, its signups, attendance and report are kept.
- **New officers-only raid attendance channel** (`raid-attendance` / `presences-raid`): with each raid report, the bot posts who was present, late, benched, absent, or signed up without being recorded. Until the channel exists it goes to the officer log. Migration `20261103090000_attendance_channel_monthly_seasons` (additive).
- **`/setup` now builds the community section.** "Create the missing ones for me" (step 2), "Create missing channels" and the new "Set up community" button on the checklist make the Community category with the activities hub, the leaderboard and a chat, start a first Discord season and turn participation rewards on with the default rules (the chat channel plus every voice channel). `/participation settings all-voice:true` makes every voice channel count, temporary group channels included. An existing season and any participation settings an officer chose are kept as they are.
- **Imports no longer stop on one bad entry.** An entry for an unlinked character, an award made with no raid core in a core-only guild, loot with no core raid yet, or a malformed row is kept back and the rest of the upload is imported. Held entries are listed with `/import held`, announced once in the officer log, and import by themselves once their cause is fixed. A failed automatic import is now told to the officers and shown in the companion instead of only reaching the server log.
- **`/guilded void [player]`** takes back the newest EP/GP entry you made; Discord never imports it, or reverses it when it already had it.
- **Officers in the same raid see each other's awards at once**: an award is shared with the group and counts toward priority until Discord has it.
- The addon refuses an amount that rounds to zero and, in a guild that keeps points per raid core, an award with no core chosen; it prints the totals of the pool the award went to; GP bid ties use the running core's pool; a character of another WoW guild is no longer listed as an alt.
- Decay is applied to everyone in one transaction; the automatic weekly decay retries safely after a failure.
- The bot restarts after an uncaught error instead of running half-broken, and stops cleanly on redeploy.
- Old uploads, repeated gear checks and old error reports are pruned; the standings file lists only the ledger references a PC needs. New table `AddonHeldEntry` (migration `20261101090000_addon_held_entries`, additive).

- Export Discord scheduled Events as well as bot raids into the companion calendar feed; add a click-to-import next missing guild event action with duplicate checks.
- Remove recurring save/sync banners; keep the Home status and manual save button.
- Add a compact movable raid-marker palette, independent of the main window, with saved position and visibility. Shift-click the minimap coin or use `/guilded rt`.
- Restore dungeon-only Discord signup creation and alerts; preserve existing groups and member-post PvP/leveling channels.
- Add `/character profession directory` and recipe-aware crafter suggestions on craft requests; include a maintenance action to refresh the existing Discord guides and publish the profession directory.

- Fixed stale loot priority, separate core pool charges, and guild-wide price fallback.
- Protected concurrent imports with database event uniqueness and transaction locking.
- Required guild-scoped companion pairing and server-side officer authorization.
- Added companion startup recovery, retries, cancellation, atomic standings writes and version diagnostics.
- Updated Electron/build dependencies and test tooling; added CI, PostgreSQL restore rehearsal and cross-platform ZIP builds.
- Added `docs/V5_0_RELEASE_HANDOFF.md` for the local Claude update process.


## 5.0.0

**Upgrading**
- Bot: run `npm run db:update` once (or start with `start-bot.bat`). New columns and tables only (group level ranges, group alerts, the answer channel and its answers); nothing is removed.
- Addon: copy the new `Guilded` folder over the old one. Companion: install the new version (same version number, and the installer now starts again: see "Fixed" below).
- On Discord, run `/setup start` > **Update bot messages** once: the group finder menu gets its **My group alerts** button, and raid cores made before 5.0 get their own category and channels.
- Optional, for the answer channel: turn on **Message Content Intent** for the bot in the Discord Developer Portal (Bot page), then add `MESSAGE_CONTENT_INTENT=true` to the server's `.env.local` and redeploy. Without it the answer channel stays off; nothing else changes. For free AI answers, see `AI_BASE_URL` in `.env.example`.

**Discord bot**
- **Core channels made and archived by themselves.** Creating a core (`/core create` or `/core setup`) now makes its role, category and channels at once. Deleting a core **archives** its text channels: they move, read-only, to an **Archived cores** category with their history, the voice channel and the empty category go, and the role is renamed "(archived)". `/core delete channels:true` still deletes everything.
- **Group alerts.** The group finder's pinned menu has a **My group alerts** button (also `/dungeon alerts`): pick the kinds of group you want and the roles you play. When a group is posted, you are pinged only if one of your linked characters is in its level range and (for dungeons) it still needs one of your roles. The group form has a **Levels** box; left empty, the range is guessed from the dungeon in the title (English or French names), and the roles from words like "need tank".
- **Answer channel** (`/mod faq`). Officers write answers and the words that trigger them; when a member asks in the answer channel, the bot replies with the matching answer. Optional **AI answers** for questions no answer covers, through any OpenAI-compatible service: a free Google AI Studio or Groq key, or a local model (Ollama) on the server; capped per day, and it only uses the guild's own facts (answers, cores, next raids, the asker's characters and EPGP).

**In game**
- **Deduct GP** button on the EPGP page (and `/guilded gpdeduct`): takes GP back, never below 0.
- **Explain the games in chat:** buttons on the Games page (and `/guilded games explain highroll|deathroll|duel`) post each game's rules in party/raid chat, so new players can join the rolls.
- **Guild map** (module `guildmap`): guildmates who run Guilded show as class-coloured dots on your world map and minimap, with name, level and zone on hover. Nothing is shared inside instances or in combat; `/guilded map share off` stops sharing yours.
- **Dungeon scores** (module `scores`): a Raider.IO-style score for every player, from the dungeon runs Guilded records: each dungeon counts once with the player's best run (dungeon level, speed against the guild record, deaths). Shown on player tooltips, on the new **Groups** page and with `/guilded score [player|top]`.
- **Raid tools** (module `raidtools`, the v5 roadmap item): a **Raid tools** page for leaders with the eight raid target icons, **Mark tanks** (kill-order icons on the tanks), world marker buttons, and **boss plans**: a few lines per boss that open on every raider's screen before the pull (or go to raid chat for players without the addon). `/guilded rt`.
- **Standings without the bot:** an officer can share the EP/GP recorded on their PC as the guild's standings (**Share my ledger as standings** on the Standings page, `/guilded standings publish`). A newer bot upload replaces them.
- The window is a little taller, to fit the new Groups and Raid tools pages.

**Fixed**
- **Companion would not start after installing** (no window, no tray icon, and the next install said it was "already running"): the installer left out a library the engine needs. The installer now includes it, and a startup problem now shows an error message instead of leaving an invisible process behind.

## 4.6.0

**Upgrading**
- Bot: run `npm run db:update` once (or start with `start-bot.bat`). New columns only (raid cores: role, category and channels, off-spec share, minimum EP; guild settings: automatic decay; groups: kind and size); nothing is removed.
- Addon: copy the new `Guilded` folder over the old one. Companion: install the new version (it sends each core's off-spec share and minimum EP to the game).
- On Discord, run `/setup start` once: the checklist now lists every channel and every bot message, and **Update bot messages** brings the pinned posts up to date (the group finder menu replaces the old dungeon button).

**Discord bot**
- **Each raid core gets its own role and channels.** Every core now has a Discord role named after it: the bot gives it to everyone in the core (main roster, bench and trial) and takes it off when they leave, with every roster change. **Create channels & role** in `/core edit` makes a category with `#<core>-roster` and `#<core>-signups` (everyone can read, only the bot posts: the roster message and the core's raid signups move there) and a private `#<core>-chat` and voice channel for the core and the leadership. Renaming the core renames them; `/core delete channels:true` removes them.
- **Group finder for everything.** The dungeon signup channel is now `#group-finder`: its pinned menu posts a group of any kind (dungeon, leveling, PvP, world PvP, world activity, other). Dungeons keep 1 tank, 1 healer and 3 DPS; the other kinds take anyone up to the size the leader sets (2 to 40). Full groups get a private voice channel as before. Players who take an "LFG ..." role (`/setup` can create them) get a ping when a group of that kind is posted.
- **Setup checklist shows everything.** `/setup start` lists every channel it can create and every message the bot keeps (pinned guide, group finder menu, craft board guide, dungeon leaderboard, each core's roster), with ⚠️ when one is out of date. **Update bot messages** fixes them all; a menu links an existing channel to any role in setup instead of creating one.
- **A better weekly report,** posted right after the weekly reset: the guild's week against the one before (▲/▼), each raid core (raids, attendance of its main roster, bosses, loot, players who made every raid), the dungeon week (runs, fastest per dungeon, first clears, records, top points), the **Raider of the week** (most EP earned) and the **Dungeon hero** (most dungeon points).
- **Loot rules:** a core can set the share of the price an off-spec win costs (`/core rules offspec_percent`, 50% by default; `/loot award offspec:true`) and a **minimum EP** before priority loot counts a player first (`/core rules min_ep`). `/epgp decay weekly:true` turns on **automatic decay** after every weekly reset, each pool by its own percent.

**In game**
- **Off-spec in EPGP priority:** raiders answer I want it, **Off-spec** or Pass. Off-spec only wins when nobody wants the item for their main spec, and pays the core's share. Players below the core's minimum EP rank after everyone else.
- **Officer votes on the loot council:** when a council closes, the other officers in the group get the answers and vote (`/guilded council vote`, or **Vote for selected** on the Council page); the officer running it sees the votes next to each name.
- **SR+ soft reserves:** each week a player reserves the same item and does not get it adds +10 to their roll for it.
- **Drops noted by themselves:** epic items that drop in a raid (loot window, personal or group loot) are listed on the Loot page with a **Drop** button (`/guilded drops`). When the winner is not the player holding the item, both are reminded to trade it within the 2 hours the game allows.
- **Price suggestion:** the "what does this cost?" box is prefilled with a GP price from the item level and slot.
- **Tools window:** a **Test tools** section on the Tools page (test raid, fake bids, fake council answers, test dungeon run, end, clear), a **Crafting** page (who can craft an item, your professions, cooldowns), **Export and send** for officers (export and reload in one click), the window remembers where you left it and its size (Tools page, or `/guilded menu scale`), a key binding (Options > Keybindings > Guilded), tooltips on the new buttons, and French on every page, officer pages included. Shift-clicking an item now fills whichever Item box is selected (Council and Reserves too).

## 4.5.0

4.0.0 was never published on its own: 4.5.0 is the first public release of everything below (4.5, the addon audit, and all of 4.0).

**Upgrading**
- Bot: run `npm run db:update` once (or start with `start-bot.bat`). Two columns are added (an application's raid role, a core member's trial mark); nothing is removed.
- Addon: copy the new `Guilded` folder over the old one. Companion: install the new version (it sends your alts and in-game item prices).

**Discord bot**
- **Trial members.** Moving an application to **Trial** adds the player to that core as a trial member: the roster message lists them in their own "🧪 Trial" section. The card keeps **Approve** and **Reject**, so the trial is settled later with one click: Approve makes them a full core member (and gives the member role), Reject takes them off the core.
- **Raid role on applications.** The Apply button on a core's roster now asks Tank, Healer or DPS first, then shows the form; `/apply` has a `role` option. The card shows the role, and the player joins the core in that role.
- **Rename a core:** `/core rename` (also the Rename button in `/core edit`). Raids, prices, the roster message and the addon follow; the addon now keeps the core it runs by id, so a rename never loses it.
- **Item prices made easy.** An **Item prices** button in `/core edit` (and in `/core setup`, whatever the loot system) opens a list already filled in: the core's prices, then every item people wishlisted or were given before that has no price yet, with the average GP paid as a suggestion. Change the numbers and save.
- **Optional roles in setup.** Step 1 has **Create optional roles** (Loot Leader, Class Leader) and a menu to create **one Class Leader role per class** ("Class Leader (Warrior)", "Chef de classe (Guerrier)" in French). Each counts as Class Leader everywhere.
- **Officer log: guild people only.** Join and leave lines are no longer posted for everyone who enters the Discord server: the log says when someone **gets** the Member role or a leadership role (Guild Master, Officer, Raid Leader, DKP Officer, Loot Leader, Class Leader or a per-class leader), and when someone who had one leaves.
- **Alts link by themselves.** A player who paired their companion (`/character pair`) gets every character that logs in on their PC linked to them, not just the one that uploaded.

**In game**
- **Send to Discord works again.** Newer clients block addons from reloading the UI ("action blocked ... ReloadUI"). The Send to Discord buttons (window and officers' banner) are now the game's own secure buttons running `/reload`, which is allowed from your click. The old automatic save could never work under this rule and is gone.
- **Prices at the moment of the drop.** `/guilded drop` on an item with no price asks for one in a box, starts the item at that price and remembers it; `/guilded price <item> <GP>` sets one directly. Prices set in game reach Discord with the next upload (the newer price wins).
- **Recipes fill in by themselves.** Opening a guildmate's profession (from a chat link or the guild window) saves their recipes under their name, even if they have no addon. A one-time line reminds you to open a crafting profession Guilded has never read (gathering skills are left out).

## 4.0.0

The biggest release so far: four loot systems chosen per raid core, soft reserves, loot council, recipes and cooldowns, and the guild calendar, on top of the self-running Ready page and attunements.

**Upgrading from 3.x**
- Bot: run `npm run db:update` once (or start with `start-bot.bat`, which does it). Several new tables and columns are added; nothing is removed.
- Bot commands were merged: 17 commands instead of 34 (the list is below). The old top-level names are gone; the guided setup is now `/setup start`.
- Addon: copy the new `Guilded` folder over the old one. Saved data is kept.
- Companion: no change needed, but restart it so it sends the new data (recipes, reserves, calendar) and writes the loot rules.

**Discord bot**
- **Guild calendar sync.** In-game guild events and how each member answered them reach Discord with the companion's export. An event at the same time as a planned raid fills in the signups of players who have not answered on Discord (accepted signs up, tentative is a Maybe) through the normal role caps and waitlist. Declined answers and anyone who already answered on Discord are never changed, and the signup post refreshes. Events with no Discord raid are listed for the officers. No database change.
- **Loot systems per raid core.** Each core now decides how its loot is given out: GP bids, loot council, soft reserves, or the new **EPGP priority** (every item has a set GP price and goes to the highest PR of the players who want it). Pick it in `/core setup` or `/core rules loot_mode`; the guild default is `/setup config loot-mode`. Prices: `/core items` (per core or guild-wide, import from a file) and an **Item prices** form in `/core setup`. `/loot priority` shows who is next for an item, `/loot award` charges the set price when you leave out the GP, and reserves per player are set per core. The addon learns each core's system, prices and own-pool standings from the companion. Needs a database update: run `npm run db:update` once.
- **Who can craft what, and profession cooldowns.** The addon's recipe scan reaches Discord with the companion's export. `/craft who <item>` lists the guild's crafters, `/character profession cooldowns` lists everyone's cooldowns, and `notify: true` sends you a DM when one of yours is ready. Needs new database tables and a column: run `npm run db:update` once.
- **Soft reserves reach Discord.** The list kept in the addon goes up with the companion's export, and `/loot reserves [item]` shows who reserved what (the newest export replaces the old list; a cleared list clears it). Needs the new database tables: run `npm run db:update` once.
- **17 commands instead of 34.** Related commands now sit under one parent: `/setup` (`start`, `config`, `testraid`, `selfroles`), `/character` (also `who`, `profession`, `attunement`, `wishlist`, `readiness`), `/raid wcl`, `/dungeon admin`, `/mod application`, `/import upload` and `/import apply`, and a new `/report` (`stats`, `inactive`, `guild`, `export`, `ping`). The old top-level names are gone; the guided setup is now `/setup start`. Nothing else changed: same options, same permissions, same results.
- **`/character unlink <name>`.** Undoes a link: your own character any time, or (Officers/GM) anyone's. If the addon reports the character again afterwards, it goes back to unclaimed rather than staying linked.
- **Applications: Approve / Trial / Reject buttons.** A new application posts as a card in the applications channel (or the officer log) with the decision as buttons right there — `/application list|view|approve|reject|trial` still work as a fallback. Deciding either way updates the same card and removes the buttons, so it can't be decided twice.
- **Apply button on a core's roster.** Each raid core's live roster message (raid-roster channel) now has an **Apply** button that opens the application form straight to that core, no picker needed.
- **`/setup start`:** channel steps now lead with picking an existing channel over creating one, the "create the missing ones" buttons are safe to click more than once (no more double-created channels from a double-click), and the confusing all-at-once "Create the whole WoW section" button is gone in favor of the per-step one.
- **Legacy DKP is hidden.** It is gone from `/profile` and `/epgp dkp` is no longer offered; the stored data and the addon import are untouched.
- `/setup config channel` replaces the eleven separate `/config ...-channel` commands: pick which channel from a list, then the channel.

**In game**
- **Guild calendar, both ways.** `/guilded calendar sync` (officers; it also runs by itself now and then) reads the guild's calendar events and each member's answer, and the companion sends them to Discord. The new **Calendar** tab lists the upcoming Discord raids (the companion writes them next to the standings) and has buttons to make the in-game events (a real click, which some clients need). `/guilded calendar list` and `create`. It works only if the game client offers the calendar to addons: `/guilded calendar check` tells you, and everything says so plainly when it cannot.
- **`/guilded drop <item>` runs the loot the way the raid core does it.** GP bids, loot council, soft reserves or EPGP priority, chosen per core on Discord. `/guilded core <name>` picks the core you are running (it follows the next raid by itself). **EPGP priority** opens an "I want it / Pass" popup at the item's set price and, when time is up, gives it to the highest PR among those who want it and charges the price. `/guilded reserve open` uses the core's reserves per player.
- **Recipes and cooldowns.** Open a profession window and Guilded reads your recipes, what they need and any cooldown, then shares them with the guild in a few short messages. `/guilded recipes who <item>` says who can craft it, `/guilded recipes mats <item link> [count]` is a shopping list with what you already carry, `/guilded cooldowns` lists profession cooldowns (all transmutes as one line), and item tooltips say who can craft the item.
- **Soft reserves, built into the addon.** No website needed: an officer runs `/guilded reserve open`, everyone reserves with `/guilded reserve [item link]` (or the new Reserves tab), and the list is shared with the guild. Lock it when the raid starts; when an item drops, `/guilded reserve roll [item link]` rolls between only the players who reserved it and `/guilded reserve award <player> [item link]` records the loot and uses up the reserve. Players without the addon whisper `res [item link]` to the officer. Item tooltips say who reserved the item, and the loot council list puts reservers first.
- **Loot council answers.** A new Council tab and `/guilded council start <item>` for loot council guilds: raiders get a popup with BiS, Upgrade, Off-spec and Pass (players without the addon whisper `bis`, `upgrade`, `os` or `pass`). Officers see the answers ranked (BiS, Upgrade, Off-spec, then PR), with what each player wears in that slot and a mark when the item is on their wishlist, and award to whoever the council picks. `/guilded sim council` tries it alone in a test raid.
- **The Ready page now runs by itself.** When anyone starts Blizzard's ready check, every Guilded in the group looks at itself and reports what it carries to the group (flask, food, augment and vantus rune, raid buffs, weapon enchant, durability), spread over a second or two. When the check ends, the leader or officer sees a summary of who has a problem in their chat window. Nothing to press. Guilded also reports again by itself when your flask or food changes, and when you join a group (never in combat, only when something changed).
- **One icon per check** on the Ready page: ready check answer, flask, food, weapon enchant, augment rune, vantus rune, raid buffs, durability and gear. A green tick is there, red is missing, grey is missing but not required, amber is running out, and a question mark means nobody could tell. Hover a row for the full reasons and where they came from. Class-coloured names, and a line for how the latest ready check went.
- **A hidden buff is never "missing".** Buffs are read by spell id and icon, so a French client works as well as an English one, and a player who is out of range, phased, offline or whose buffs the game hides shows a question mark (or comes from their own addon's report), not "no flask".
- **Running out** (flask, food or weapon enchant under 10 minutes), **raid buffs** (only the ones someone in the group can give), **weapon enchant, augment rune and vantus rune** (off by default) and **durability** are checked. Officers choose what counts with `/guilded ready require <flask|food|buffs|weapon|augment|vantus> on|off`, `/guilded ready expiry <minutes>`, `/guilded ready durability <percent>`, `/guilded ready report on|off` and `/guilded ready autopost on|off` (tell the group at the end of a ready check); `/guilded ready settings` shows them.
- Blizzard's own answers are shown too: who said ready, who said not ready (that makes them Not ready), and who never answered.
- Only the player themselves can report themselves, and only through raid or party chat.

- **Attunements track themselves.** Tell your addon once which quest (or reputation) an attunement needs: `/guilded attune track "Hyjal Summit" quest <id>` (or `rep <factionId> <standing>`). From then on it records the attunement by itself when you complete it and tells the guild; no more filling it in. Nothing is built in, because WoW Forever's raids (Barrow Deeps, Hyjal Summit, Onyxia's Lair) differ from the old ones. `/guilded attune tracked`, `untrack` and `auto` (look now) manage it. It only adds, never clears; `/guilded attune` by hand still works. Officers keep what each guildmate reports about themselves.
- **One player, one name.** "Ann" and "Ann Forever" (a name plus a realm written with a space) are now the same person in the group list and everywhere else.

**Safer and steadier (addon audit)**
- **Whispered bids and loot answers only count from your raid or party.** A number whispered by anyone else (a trade reply, a friend) is no longer a GP bid, and "yes", "need" or "+" from outside the group no longer enters EPGP priority loot, where the top answer is charged GP by itself.
- **Dungeon runs are only believed from people who were in them.** Only the run's recorder or the group leader can end a run for everyone, with a sensible end time; a run shared with the guild is only kept from someone listed in it; and the bot rejects a run whose recorder, or all of whose reporters, were not in it.
- **Shared data dated in the future is refused** (standings, item data, guild module switches, reserve lists), so one wrong clock can no longer freeze everyone on an old copy.
- **Messages are paced.** Every addon message goes through one queue that stays inside the game's send limit and retries what the game throttled, so big raids, long standings and reserve lists are no longer silently cut short. Over-long messages are cut cleanly (never mid-letter) and noted in `/guilded diag`.
- **Reserve lists arrive whole or not at all,** carrying the keeper's time stamp, so a member's partial copy can never replace the keeper's list in Discord.
- **Recipes:** opening someone else's profession (a chat link, the guild's crafter view) is no longer saved as your own recipes, and enchants have the same key on every client, so "who can craft this" finds all enchanters.
- **Guild roster:** raid pugs and players who left the guild are kept for attendance but no longer counted as members (roster list, API, login digest, auto-invite, officer attunements), and a pug's gear report in raid chat is no longer exported or "discovered" as a character.
- Other players' informational messages are no longer saved to the event journal (`/guilded diag` counts them), so real history is not pushed out.
- **Backup:** the copy kept for `/guilded restore undo` is dropped after 7 days (`/guilded restore forget` drops it now); recipes, calendar and consumable scans are left out of backup codes, which keeps them much shorter.
- Item tooltip lines now show every time, comparison tooltips included.
- Raid and ledger ids use the server clock; module errors go to `/guilded diag` instead of chat.
- **Open GP bidding and loot council survive a `/reload`** (or a disconnect): the timer carries on, or the item closes a few seconds after login.
- **Options page:** Esc > Options > AddOns > Guilded (or `/guilded options`) has the minimap button, chat tab, login digest and your module switches. Guilded is also in the **Addon Compartment** (the addon list under the minimap).

**Credits:** spell ids and the approach follow Ready Check Consumables (MIT); see `docs/CREDITS.md`.

## 3.3.0

**In game**
- **Ready page** in the Guilded window (and `/guilded ready`): everyone in your raid or party, worst first, coloured Ready / Issues / Not ready / No data, with the reason (no flask, no food, missing enchants, empty gear slots, low durability, old data, offline, no addon). It combines what each player's addon shared with a live look at their buffs, and updates by itself while the page is open. It is **for officers and group leaders only** (guild officers, and the leader or an assistant of the current raid or party); other members do not see the page and `/guilded ready` tells them so.
- **Ready check:** "Ask everyone to check" (`/guilded ready ask`) makes every addon in the group look at itself again and answer within seconds; "Post to group chat" tells the group who needs attention. Addons answer a request only when it comes from an officer, the group leader or an assistant, through raid or party chat, never in combat, and at most every 20 seconds.

## 3.2.0

**In game**
- **Guilded chat tab** (optional): `/guilded chat tab` opens a chat tab named Guilded and sends the addon's own lines there (bid results, sync status, command answers), keeping raid chat readable. `/guilded chat off` goes back. Messages to the raid, party and whispers are not affected.
- Item tooltips speak French on a French client.

**Discord bot**

**Français / French**
- `/setup` now starts with a language choice (English / Français). In French the whole setup guide and its checklist are French, and it creates a French server: categories (Guilde, Raids, Donjons, Artisanat, Officiers), channels (`guilded-annonces`, `inscriptions-raid`, `cores-de-raid`, `rapports-raid`, `butin`, `inscriptions-donjon`, `classement-donjons`, `donjons-termines`, `tableau-artisanat`, `journal-officiers`, `preparation-raid`) with French topics, and French permission roles (Maître de guilde, Officier, Chef de raid, Officier DKP, Chef du butin, Chef de classe). Both spellings of a role or channel are recognized, so an existing English server keeps working and can be mixed.
- French for what members see in channels: the raid signup post, the core roster, the craft board (tags, posts, buttons, forms, direct messages), dungeon groups, polls and the Warcraft Logs card, plus the announcements and reminders that were already translated.
- Still English for now: officers' own screens and replies (core wizard and editor, EP proposals, readiness board, most command replies), and the slash command descriptions.

## 3.1.0

**In game**
- **Item tooltips:** an item wanted by someone on the guild's wishlists (or awarded before) shows who wants it, what it usually costs in GP and your own priority (PR and rank). It comes from the bot and is shared with the guild like the standings; turn it off with `/guilded modules off tooltip`.

**Discord bot**

- **Warcraft Logs, automatic:** `/config wcl-guild guild:<page link>` makes the bot find the guild's new public reports itself, post them in the raid logs channel and attach each to the raid it matches by time.
- **Officer check** (`/wcl check`, also sent to the officer log for every new report): players in the log but not credited or the reverse, characters not linked to a Discord member, EP not awarded yet, who came to boss pulls without a flask or food, and deaths. No damage or parse numbers.

## 3.0.2

**In game**
- The game is never reloaded on its own any more. Auto-reload is off for everyone (opt in with `/guilded sync auto on`); officers get a small banner with a Send to Discord button, and logging out also saves.
- `/guilded modules on <module>` now confirms.

**Discord bot**
- Raid signup posts list the players in every role with the count and FULL, mark core members (⭐) and the bench (🪑), and show which core members have not signed up yet.
- New `/core edit`: add or move players, change roles, use a bench of replacements, remove players and rename a core from one message. `/core add` has a `bench` option.
- Fixed the "invalid string length" error on step 3 of `/core setup`.
- Craft board: members can talk inside a request post and press its buttons but not start posts; officers fix an older board with `/craft permissions`.
- The addon-import notice goes to the private officer log.

## 3.0.1

Renamed to **Guilded** (`/guilded`, short `/gd`; the old `/qg` is gone, saved data from the old name is adopted once).

- Me page: the Attunements block no longer overlaps a long gear result; readiness shows as Ready / Partly ready / Not ready.
- Bidding: officers can try it alone inside a test raid (`/guilded sim start`, then `/guilded sim bids`); nothing is sent to chat.
- Bot: no crash when Discord drops a slow command, database keepalive, clearer message when a character is already linked.

## 3.0.0

A big release: everything below since 1.x, polished for the public.

**In game (addon)**
- A new tools window: a sidebar with grouped pages, a **Home** page (what is going
  on, your standing, your gear check, whether your data reached Discord) and
  tooltips. Officers get Raid, EPGP and Loot pages.
- **Send to Discord**: one button (or `/guilded sync`) saves your data; officers'
  addons also do it by themselves at safe moments (out of combat, outside instances).
- **Roll games** (high roll, deathroll, duel). No gold, no wagers, no debts.
- **Mass invite**: `/guilded invite raid` invites everyone signed up for the next raid on Discord;
  `/guilded invite missing` lists who is not in your group.
- **Gear and consumable checks**: missing enchants, flasks, food; a readiness line
  for the whole raid.
- **Backup and restore** of your saved data (`/guilded backup`, `/guilded restore`), separate
  saved data per WoW guild.
- **Auto-invite** by whisper, login digest, read-only API for other addons
  (`GuildedAPI`), `/guilded diag` with slow-handler timings.
- Clear reasons when standings are missing instead of a generic "not linked".

**Discord bot (optional)**
- `/setup` wizard that makes and organises every channel with the right permissions.
- Raid cores with signup priority, per-core point rules and pools, `/core setup`.
- Weekly repeating raids, dungeon groups with temporary voice channels, polls,
  loot council mode, bench credit, Warcraft Logs import.
- Craft board as a forum: one post per request with tags and buttons.
- Automatic character discovery and linking; `/character import` for anyone.
- Dropdowns and suggestions instead of typing.
- Companion desktop app with a tray icon, settings window and activity log.
- Deploy kit for a free Oracle Cloud server.

**Removed**: the casino games and the gold debt ledger; the recruitment posts.

## 2.x and 1.x

See ROADMAP.md, "Progress log".

### 5.0 map and raid-helper follow-up (unreleased)

- Direct minimap shortcuts: Shift-click Raid tools, Alt-click guild map.
- Fix Classic minimap axis conversion and map updates after enabling the module.
- Add parent-map projection, rate-limited position refresh, visible pin layers and map diagnostics.

- Removed the standalone addon group finder and LFG alerts; retained dungeon tracking, a dedicated Scores page, and Discord groups.
