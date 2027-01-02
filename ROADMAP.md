# Guilded roadmap

> **New session? Read "Start here — 14 December 2026" below first**, then work from [docs/AI_HANDOFF.md](docs/AI_HANDOFF.md) "Ready for Claude". Owner rules and recipes: [docs/GUILDED_PROJECT_HANDOFF.md](docs/GUILDED_PROJECT_HANDOFF.md). **Cardstead** is its own project since 12 December 2026 (pokeflip-studio [docs/HANDOFF.md](https://github.com/kevincaron28/pokeflip-studio/blob/main/docs/HANDOFF.md)); Cardstead lines in the historical sections below are history only.

## Clean stop — 1 January 2027

Kevin asked for everything to be finished and then closed. This is the whole list of what is still open on Guilded; older open marks further down are history. Nothing here is a permission: merges, releases and posts are Kevin's own decision.

| Open | State | Waits for | Next step |
| --- | --- | --- | --- |
| The bot runs 322d1924, all of 1 January's work in it | Updated 1 January, 10:40 AM, no errors in its log | Nothing | One look: the guild page lists each dungeon once (#2139), a hidden player is gone from old runs (#2138) |
| Officer and loot parts after 10.4.0: #2085, #2087, #2088, #2090, #2091, #2093, #2095, #2099, #2107, #2108, #2112, and the season score fix #2111 | Built, drafts, in one test build (5044ccb7) | The check in the game (`/guilded check` runs most of it) | If it passes: merge, then a release as in [docs/V10_4_0_RELEASE_ACCEPTANCE.md](docs/V10_4_0_RELEASE_ACCEPTANCE.md) |
| 10.4.0 on the Microsoft Store | Sent 31 December | Microsoft | Nothing, unless they refuse it |
| Role grades, again with more runs | Live since 1 January (#2124) | About 10 January | Look at the grades page; the limits are in `src/services/role-grades.ts` |
| Boss skips, measured again | Season 3 scoring is merged, not switched on | About 20 January | `season-rules-change.ts --next-season` (WS16, WS22): every time and boss share in one run |
| **Season 3, 27 January 2027, 23:00 UTC.** It does not start by itself | Scoring merged (#1980, #2012) | Kevin, between 20 and 27 January | In Discord: `/guilded-season season2-review`, then `/guilded-season season2-activate date:2027-01-27` |
| **Season titles and "How do I get a higher score?"** (section below) | Merged on Kevin's yes of 1 January 2027 (#2183, with the 400 times #2184) | A bot update | After a database backup: it adds one table (`20270520090000_dungeon_titles`). Season 3 itself starts only on his own yes |
| **Releases Season 3 needs (1): the bot** with #2184 and #2183 | Merged | **Latest 19 January 2027** | The measurement of 20 January runs on this code (`season-rules-change.ts --next-season`) |
| **Releases Season 3 needs (2): addon and companion, one release after 10.5.0** | Not started | **Latest Wednesday 20 January 2027**, after the bot update; Kevin's own yes | The run card and the season details read the 400 times and the short routes; also carries the longer kill list (#2182) and the "no longer in the server" message (#2179). GitHub, CurseForge and the Microsoft Store the same day, so the store has a week |
| **Releases Season 3 needs (3): the phone app** | Not started; 1.4.0 is in Google's review | **Latest Monday 18 January 2027** if it goes through Google, 25 January as an over-the-air update to 1.4.0; Kevin's own yes | The two times of each dungeon (#2184) and the titles' screens (#2183). Over the air only works while no package changed since 1.4.0 |
| One row per player from Season 3 (WS18) | Merged, off | Kevin's yes before 27 January | `npx tsx scripts/one-row-check.ts --top 25` on the live data, then `ONE_ROW_APPROVED = true` in `src/services/dungeon-november-rules.ts` and a bot update before Season 3 starts |
| AdSense review (EW5) | The fix is live since 24 December | About 14 January, on Kevin's word | Ask for a review in AdSense |
| Trash Pull goes public | 1.3.5 approved by Google, held | Kevin, 7 January | Publish in Play Console, ads test mode off, the kcaron.top button to "Get it". Before it: his test purchase, the art look, the ad ID screenshot |
| Trash Pull 1.3.6 (#2096, #2121), War Banner pack (#2102) | Built, drafts | After 7 January; the pack 2 February | Merge, build, send to Google |
| Trash Pull shop (#2146, 64 pieces) and the weekly crypt race | The shop is built, a draft on top of 1 January's main; the race is only planned | After 7 January; the sale 2 February, the race 8 February; each Kevin's yes | `docs/plans/TRASH_PULL_ROADMAP.md` and `docs/plans/CRYPT_RUSH.md`. Merge order: #2096, #2121, #2102, then #2146 |
| Videos V2 (raid night check) and V3 (raid supplies) | Made in English and French, drawn screens | Two screenshots from a real raid night, then Kevin's yes to post | Put them in `scripts/promo-video/shots/` and run `python3 scripts/promo-video/promo.py check en out.mp4` (and `supplies`, `fr`) again; needs Python with Pillow and numpy, and ffmpeg |
| Hardcore: video V5 and duels to the death (HC2) | Not started | Hardcore realms, 4 to 11 February | Needs a real Hardcore character |
| Pictures of the features page (WS6) | Not started | The game, with real data and names hidden | Retake, replace in `site/images/addon` |
| The hosted bot on a brand new server (OM6), a Battle.net sign-in test, top.gg and discordbotlist | Not started | Kevin's accounts | |
| The bot role above the honor roles | Not done | Kevin, in Discord | Drag it up in Server settings, Roles |
| High Guard server | The bot seems to have been removed on 1 January | Kevin | Look in that server; invite the bot again if he wants it there |
| "Guilded is no longer in this server": a clear message in the companion, no more endless retries | Built, a draft (branch `claude/companion-left-server`) | Kevin's yes: merge, then the bot update, then the next companion release | The bot update alone calms today's companions; the message comes with the companion release (docs/COMPAT_POLICY.md) |

## Current stage — 1 January 2027

Guilded **10.5.0** (published 1 January 2027, notes [docs/V10_5_0_RELEASE_NOTES.md](docs/V10_5_0_RELEASE_NOTES.md): raid sign-up names what it replaces, raid night check matches full names (#2168), fair bench for officers (#2116), who runs which version (#2115), end times and any date for raids (#2089); companion: every WoW account by its characters, added with one click (#2169), who joined your group with the /invite line (#2164); bot since 10.4.0 in the notes). GoldCandle **0.9.1** goes out beside it. Before it, Guilded **10.4.0** (published 31 December 2026: GitHub, the website, CurseForge, the Windows update feed and the bot; the Microsoft Store is still reviewing it; notes [docs/V10_4_0_RELEASE_NOTES.md](docs/V10_4_0_RELEASE_NOTES.md): raid recap, supplies and raid night check (#1941, #1942, #1924), groups posted from the game (#1896, #1947), leader setup (#1965), Hardcore page (#1967), standings table and loot rows (#1979, #1985), private core raids in the addon (#2025), nothing stuck on the PC (#2043), no calendar popup (#2060), every screen cleaned up (#1931 to #1938, #1978, #2064); bot since 10.3.0 in the notes). Before it, Guilded **10.3.0** (published 23 December 2026, notes [docs/V10_3_0_RELEASE_NOTES.md](docs/V10_3_0_RELEASE_NOTES.md): the group finder linked across Discord, the phone app and the addon #1872 #1876; Discord sync for every WoW version #1851 #1854; Retail Mythic+ keystone runs #1843; the bot changes merged since 10.2.0). Before it, Guilded **10.2.0** (published 22 December 2026, notes [docs/V10_2_0_RELEASE_NOTES.md](docs/V10_2_0_RELEASE_NOTES.md): the addons in game on Classic Era, TBC Anniversary, Mists Classic and Retail, each with its own zip, #1804 #1808 #1810 #1811 #1814, Discord sync still Forever only; Forever 1.60.2 #1803; bot #1806 #1807 #1809 #1819). Before it, Guilded **10.1.2** (uploaded and deployed 22 December 2026, notes [docs/V10_1_2_RELEASE_NOTES.md](docs/V10_1_2_RELEASE_NOTES.md): two addon fixes from the 22 December fresh-install test, Guild sub-tabs from the Dungeon board and no first-run login digest #1798; the bot changes merged since 10.1.1 #1784 #1789 #1790 #1794 #1797; companion unchanged). Before it, Guilded **10.1.1** (published 21 December 2026, notes [docs/V10_1_1_RELEASE_NOTES.md](docs/V10_1_1_RELEASE_NOTES.md): the three fixes from the 17 December alliance raid test #1762 #1764 #1765, already live on the bot; GoldCandle's other WoW accounts from the companion #1756; the bot fixes merged since 10.1.0 #1769 #1771 #1773 #1775 and the kill-card paintings #1770; GoldCandle 0.6.1 beside it). Before it, Guilded **10.1.0** (published 17 December 2026, test and ship plan [docs/V10_1_0_TEST_AND_SHIP_PLAN.md](docs/V10_1_0_TEST_AND_SHIP_PLAN.md); it holds the 10.1 features (Discord status #1734, `/guilded` anywhere #1736, GoldCandle prices from the companion #1738, Hardcore death cards #1739, alliance raids #1737) and the unshipped 10.0.3: world PvP gank log and enemy list #1701 #1708, raid cheers #1703, no "No player named" after a guildmate logs off #1710, the window's X in combat #1712, Season 2 route targets on the run card #1713, streamer mode #1731, raid night shopping list #1732, companion Electron 45.7.0, with GoldCandle 0.5.2 beside it #1690). Before it, Guilded **10.0.2** (published 14 December 2026: release posts in the announcements channel #1684, companion Electron 45.6.1, with GoldCandle 0.5.0 beside it). Before it, Guilded **10.0.1** (published 14 December 2026, #1681: a leftover Microsoft Store copy of the companion no longer opens an old version, run cards survive a bot restart, in-game calendar hours in the server's time zone, guild names of outsiders on run cards). Before it, Guilded **10.0.0** (published 13 December 2026: role grades and role boards from the game's damage meter, in-game calendar sign-ups that follow Discord, guilds on the public boards by default). Every earlier version is in [CHANGELOG.md](CHANGELOG.md).
WoW Forever (level cap 60) launched 4 November 2026; its first raids opened 9 December, and Season 2 started 9 December 23:00 UTC.
Guilded supports WoW Forever only (the other editions were removed 7 November) and PoE2 is hidden ([WoW Forever only](docs/FOREVER_ONLY_FOCUS.md)).
Older roadmap text, including every finished request list: [roadmap history](docs/archive/ROADMAP-history.md) and the historical sections below. Cardstead, GoldCandle's Android app (Trading-Wow) and marketing each keep their own handoff (links in "Start here").

## Start here — 14 December 2026

**1 January 2027, 22:40 UTC:** 10.5.0 is out: GitHub release v10.5.0, bot on bc273660, installer, website feed (#2173). CurseForge approved every file the same day and the website links them (#2175). The companion on Kevin's PC updated itself. The Microsoft Store got 10.5.0.0 on 2 January about 01:15 UTC (submission 37, in certification; it goes public by itself when it passes). GoldCandle 0.9.1 has no Discord release post. Small fix worth doing: a companion sends data for a server Discord no longer knows, about two log errors a minute.

**1 January 2027:** 10.5.0 and GoldCandle 0.9.1 were prepared ([release notes](docs/V10_5_0_RELEASE_NOTES.md), [checks and ship steps](docs/V10_5_0_RELEASE_ACCEPTANCE.md)). Kevin: "release", after the in-game test of that day and its fixes (#2168), with the companion's account list (#2169). The officer and loot drafts listed above are not in it: they still wait for their check in the game.

**31 December 2026:** 10.4.0 is out, after a game check that passed ([release notes](docs/V10_4_0_RELEASE_NOTES.md), [checks and ship steps](docs/V10_4_0_RELEASE_ACCEPTANCE.md)). Kevin: "we need to release everything we are holding back today and do a polish round to make sure everything is perfect". The eight changes held for after 10.4.0 are in it (#2064).

**31 December 2026 (second round of the game check).** The first check of 10.4.0 found five faults, all fixed: French buttons over each other at any window size but 100%, a "Council" page with a GP box for a core on MS over OS +1 (its button also opened a council instead of a +1 roll), a moved raid at its old hour in the setup guide, GP announced that was never recorded, and members' names one line off on the gear list. `tests/lua/layout.test.ts` now draws every screen in English and French, small and normal, and fails when anything lies on anything. Next version: the "Dropped this raid" list with one click per item is only on the GP bids page; the council, +1 and priority pages should have it too.

**31 December 2026 (newcomer pass, Kevin: "make sure release 1.4 is great and will attract new people").** The addon was walked as a new guild leader without the bot, a new member with only the addon, and a guild with the bot. Fixed in 10.4.0: a member's Calendar button on Home did nothing (it opens the raid sign-up now), a loot rule ticked and not saved was lost on Next, Home has a way into the setup until it is done, empty pages say in plain words what fills them, the "standings not here yet" lines are translated, and a won item counts 4 hours of trading on WoW Forever. For the version after, most important first:
1. **Officer ranks for the whole guild.** Only guild ranks 0 and 1 open the officer tools; the guild master can change it, but only for the PC it is typed on. So an officer of rank 2 or lower has no officer tools in a new guild. It needs a safe way to share the choice (signed by the guild master's own client, or from the bot's rank settings) and one place to set it in the leader setup. 10.4.0 only says it plainly.
2. The leader's loot rule reaches the other officers and members without Discord (today it stays on the leader's PC).
3. A first page for a member with no companion: what works in game right away, instead of finding the empty pages one by one.

**31 December 2026:** boss and wing names (Kevin, 28 December: "chrck othrr dungeons and make sure our data for bosses names etc is very sccurate especially since new bonus boss for the raid was found"). The bot refused every kill of Umbrinoth, Barrow Deeps' secret ninth boss: it takes them now, as a bonus no full clear needs. Hyjal Summit's last three boss ids are in, so its kills reach the public board without an approval by hand. Every Discord card, record and list names the wing (a Lower Blackrock Spire run was posted as "Blackrock Spire"). All 35 dungeons and wings match the client's list; only Ras Frostwhisperer changed. The bot runs it since 31 December. Left: see the wing on a real card. The addon's own names wait for the version after 10.4.0.

**28 December 2026:** each raid core can have its own strategies channel (Kevin: "a channel dedicated for eaxh cores strategies?", then "Yes, do both"): `#<core>-strategies`, read by the core only, with a pinned boss list and one card per boss whose plan the core's officers write with a button (`src/services/core-strategies.ts`, [rules](docs/CORE_PRIVACY.md#the-strategies-channel)). Made with every new core; an existing core gets it from `/core edit` > Create channels & role, never by itself. Merged on Kevin's "Merge it" (#2046); one database change (`20270516130000_core_strategies`). Then his ten Barrow Deeps pictures, for every guild ("Every guild"): the overview on the list, one per boss with the officers' notes, and the secret ninth boss Umbrinoth (`data/raid-guides/barrow/`). Merged on Kevin's "Merge the cards" (#2050). Then his 15 pictures for Hyjal Summit (overview and 13 bosses) and Onyxia's Lair, and checks for every kind of server: a refused or full server keeps what was made and says why, and a refresh from the owner console no longer goes by the wrong WoW version. Merged on Kevin's "Merge the new cards" (#2052). Then every raid in every core's channel, the core's own first (Kevin: "i font have the othr raid cards also", #2056). Live since 28 December, 2:10 PM Toronto (5f90a163); all 23 boss cards seen in Pull Before Ready's channel. Left for later: new pictures when a hotfix changes a raid. Boss plans in game stay in Pullscript.

**28 December 2026:** one recap channel (Kevin: "new task analyse best wayy to combine the cahhnels course au 60 and bilan hebdo wow", then "Yes, build it"): the race becomes one pinned post in the weekly report channel, and daily recaps and level 60 cards leave it after 7 days (`/character race action:recap-on`, off by default, `src/services/recap-channel.ts`, [rules](docs/RACE_TO_60.md)). Built on the palmarès cleanup below. Merged on Kevin's yes (#2038). Live on Québec Gold since 28 December: the channel is bilan-wow, and course-au-60 is in the archives with its cards kept (seen in Discord that day).

**28 December 2026:** the weekly MVP and the monthly top 3 can have their own channel (Kevin: "should the weekly mvp, monthly etc go in leaderboard chsnnel instead of palmsarese?"): `/organize honors-settings posts-channel:`, by default the hall of fame as before; the cleanup removes only replaced weekly MVPs there ([rules](docs/COMMUNITY_HALL_OF_FAME.md)). Merged on Kevin's yes (#2044) and switched on for Québec Gold on 28 December.

**28 December 2026:** palmarès stays readable (Kevin: "these should go in palmarese not chat-communauter and the palmarese chat should get cleaned more often so see the acutall pinned leaderboardds and weakly mvp should stay longer than basic acheivments"): a channel for the promotion cards (`/officer promotion rule congrats_channel:`) and a hall-of-fame cleanup (`/automation honors-cleanup`, off by default, `src/services/honors-cleanup.ts`, [rules](docs/COMMUNITY_HALL_OF_FAME.md)). Merged on Kevin's yes (#2036). Live on Québec Gold since 28 December, cleanup on; the channel was seen clean that day.

**28 December 2026:** a character stored twice no longer mixes its two copies (Kevin, about the level 60 card of Lebowski Holyroller: "those are not my up to date profession, do we still have a name or realm name bug?"). Yes: an old first-name row ("Lebowski", level 11) gave the card its professions. The bot now shows and saves one copy (`src/services/character-copies.ts`), a new level 60 post takes newer professions for two days, and the French post says "Paladin Mort-vivant". Merged on Kevin's "Yes, merge all four" (#2037). The live data confirmed it: the copy was reported on 6 November and linked on 17 December, so linking such an old report now gives the member the character they have instead of a second copy. Live since 28 December, 9:27 AM Toronto (bce0550d). The first dry run found two doubtful rows, so a first name above the level of its full name ("Crashing" 20 beside "Crashing Bank" 1) and a copy with the newer professions are now left alone, and a level 60 card lists the main professions before Cooking, First Aid and Fishing. Merged (#2045) and live since 28 December, 10:20 AM; the two old copies were put away on Kevin's "Put both away", with a backup ([steps](docs/FOREVER_NAMES.md#two-stored-copies-of-one-character)). Left for later, none needed for this fix: (1) recipes and profession cooldowns saved under another realm spelling stay beside the new ones (`recipes.ts`, `profession-snapshot.ts`); (2) Discord lists read straight from the character table (`/stats`, player search, `/craft who`, shopping list) can show both copies until they are put away; (3) addon: saved data keeps the old "Lebowski" entry and uploads it each time (the bot now ignores it), and an empty profession answer from the game right after login counts as "no professions" (`Core.lua`); (4) addon and GoldCandle keys that still hold the realm (`Milestones.lua`, `GoldCandle/Alts.lua`, companion guild key).

**28 December 2026:** the bot's private messages ("Only you can see this") tidy themselves up (Kevin: "can the bot cleanup after itself and tthe messages only one member sees like this one?"): 5 minutes after the last use for a short answer or menu, 14 for something to read or an open form, never for a code shown once (`src/services/private-reply-cleanup.ts`). Discord allows no more than 15 minutes, so his 24 hours is not possible. Merged on Kevin's yes (#2032) and live; a message was seen leaving after 5 minutes on 28 December.

**23 December 2026:** 10.3.0 is prepared ([release notes](docs/V10_3_0_RELEASE_NOTES.md), [checks and ship steps](docs/V10_3_0_RELEASE_ACCEPTANCE.md)): the linked group finder (#1872, #1876; owner, 23 December 2026: "Add it"), Discord sync for every WoW version and the bot changes merged since 10.2.0.

**25 December 2026:** the uptime check's false alarms (Kevin sent a picture of the failure email). The bot and website were up; since 23 December every watch failed on its own at the end, did not start the next one, and would not have posted a real outage to Discord. Fixed in `.github/workflows/uptime.yml`, with a test that runs the step ([monitor guide](docs/UPTIME_MONITOR.md)). After the merge: start one watch from main with `chain` on, and see it start the next one about 5.5 hours later.

**24 December 2026:** GoldCandle shows craft profit in the game's own profession window (Kevin: "can we see craftting profits or losses and more stats for crafting in the native wow ui window?"): a panel under the selected recipe's reagents and each recipe's profit in the recipe list (`addon/GoldCandle/Profession.lua`, merged on Kevin's "Merge it", #1946). Built from the 1.60.1 window's own code, tested without the game. **GoldCandle 0.8.0 beta is prepared** (Kevin: "Prepare it"; notes in [docs/curseforge/GOLDCANDLE_0_8_0_CHANGELOG.md](docs/curseforge/GOLDCANDLE_0_8_0_CHANGELOG.md)): #1946, #1911 and #1907. To do, in this order: an in-game look on WoW Forever, only while Kevin is not playing (profession panel under one, four and more reagents, an enchant, the list while scrolling, French; the detail panel and Edit post of #1911); then the CurseForge upload from his PC on his yes (`npm run goldcandle:zip`, `node scripts/curseforge-upload.mjs --goldcandle --dry-run`, then without `--dry-run`). Guild prices and the day's sales counts also need the companion after 10.3.0. **26 December 2026, polish round** (Kevin: "goldcandle addon i approve you to do in game test ans a polish round"): the whole addon reviewed, fixes and their tests in the "GoldCandle 0.8.0 polish round" PR, still 0.8.0 because it is not uploaded (list in `addon/GoldCandle/CHANGELOG.md`; the craft queue pane now starts past the profession tabs). In game also look at: that pane beside the tabs, a price typed in Edit post then another row clicked, Open all with full bags, the mailbox list with items attached. Left open: a cancelled auction may still count in Stock until that character's next auction house visit (check in game whether the house refreshes by itself), and on a French client the Disenchant page may not find Enchanting by its name. **27 December 2026, second look in game** (the #1999 fixes and the recipe amounts hold, no errors): two profession bugs found, fixed with tests on Kevin's "Fix both" in the "GoldCandle: keep saved recipes and professions" PR: joining a character saved twice emptied its known recipes, and every logout emptied the list of current professions, so other characters showed "no profession". Look at in the next build: the professions of the other characters in Ledger > Alts and Send to, again after a second login; Holyroller's Blacksmithing recipes after opening that window once, then after a logout. **Second look passed, 27 December** on Holyroller and Banker with the merged build: professions show for the other characters before any window is opened, the 103 recipes came back and stay after two more logins, no errors. Still not seen in game: the guildmate mail label, the Cancel detail panel, French. **GoldCandle 0.8.0 is public on CurseForge** (27 December, on Kevin's "Yes": file 10659210, beta, game versions 1.60.1 and 1.60.2; public the same day, seen on its CurseForge page at 3:20 PM Eastern). `scripts/curseforge-upload.mjs` now files Forever's zips under both versions by itself. For the next version, fixed 27 December (#2027, merged): `addon/GuildedMarket/GuildedMarket.toc` listed only interface 16001, so on 1.60.2 the game called that small folder out of date and data from Guilded Market 0.1.0 could be left behind. It now lists both versions, and the zip build and a test refuse a folder whose versions differ from GoldCandle's. Someone already using GoldCandle on 1.60.2 brings the old data over with `/gc legacy apply`. **GoldCandle 0.9.0 beta is public** (31 December, Kevin: "Yes, release 0.9.0"; merged as 3fb5eefd, #2065; CurseForge file 10781925; version and notes in English and French: [docs/curseforge/GOLDCANDLE_0_9_0_CHANGELOG.md](docs/curseforge/GOLDCANDLE_0_9_0_CHANGELOG.md)): the new items list (#2030) and this fix (#2027), with a polish pass, and the mail click fix. **Mail click crash (31 December, Kevin: "when i clicked a character to mail it made the game crash"):** 0.6.2 to 0.8.0 set the font and width of the game's To box from its own text event, which the game raises again for a new font. The crash report confirms it: a stack overflow in `fitMailToBox`, at `SetFontObject`. GoldCandle no longer listens to that box or changes its font. **Blocked message at the mailbox:** the game check of 31 December didn't pass: after a click on a name, closing or reopening the mailbox showed "GoldCandle has been blocked". GoldCandle no longer presses the game's Send Mail tab (#2105): click a name, then the tab. The second game check, the same day, found no crash and no blocked popup, in English and French. Attaching the items may still cause it: not tried yet (GL10).

**23 December 2026 (night):** GoldCandle detail panel and Edit post, like TSM's Auctioning page (Kevin: "i want goldcandle addon to look more like tsm, with more usefull information, i also want to be able to quickly edit my post"): merged on Kevin's "Merge it now" (#1911, 23 December). To do: an in-game look on WoW Forever (panel side, Edit post, one post at an edited price), only while Kevin is not playing; it goes in GoldCandle's next version after 0.7.0 (no version bump or CurseForge upload yet). Previews come from `scripts/goldcandle-preview/`.

**23 December 2026 (evening):** five addon ideas are on the roadmap for 24 December, in Kevin's order (AN1 to AN5), with what a 10.4.0 release from main would hold today: see "Addon next steps" below.

**23 December 2026 (later):** every open Guilded roadmap idea is built and merged: posting a group from the addon (#1896), website ideas WP5 to WP13 (#1891, #1892, #1893, #1897, #1904, #1906), GoldCandle guild prices and streamer mode (GP8, SM7, #1907). Everything in it is out since (the bot, and Guilded 10.4.0). To do: retake the CurseForge Role grades screenshot once dungeon runs record grades (the empty shot was removed from the gallery on 23 December at Kevin's choice).

**23 December 2026:** the group finder is linked across Discord, the phone app and the addon (#1872 group cards with level, item level, score and runs and a character picker; #1876 the addon's Guild groups page, the companion's GuildedGroups export and click upload, the phone's level and item level). All of it is out since 10.3.0 and the phone app 1.3.1. Posting a new group from the addon: merged 23 Dec (#1896, dungeons only, through the companion upload); live on the bot, and in game since 10.4.0.

**22 December 2026 (later):** 10.2.0 is prepared ([release notes](docs/V10_2_0_RELEASE_NOTES.md), [checks and ship steps](docs/V10_2_0_RELEASE_ACCEPTANCE.md)): the addons on the other WoW versions, in game only, with a release file each ([plan](docs/plans/OTHER_WOW_VERSIONS.md)).

**22 December 2026:** 10.1.2 is prepared ([release notes](docs/V10_1_2_RELEASE_NOTES.md), [checks and ship steps](docs/V10_1_2_RELEASE_ACCEPTANCE.md)): the two addon fixes from the fresh-install test on Kevin's PC (#1798) and the bot changes merged since 10.1.1.

**20 December 2026:** 10.1.1 is prepared ([release notes](docs/V10_1_1_RELEASE_NOTES.md), [checks and ship steps](docs/V10_1_1_RELEASE_ACCEPTANCE.md)). The three alliance test bugs were fixed and deployed on 17 December; 10.0.3 shipped inside 10.1.0, so Trash Pull's Play Games Recall key is live since that deploy (S8: read its log).

**Newest handoff (17 December 2026):** read [docs/HANDOFF_2026-12-17.md](docs/HANDOFF_2026-12-17.md) first. It has the state of main, the 10.1.0 release candidate (#1742), everything merged since the last PC session and today's order of work.

Checked against main (979de16b) on 14 December 2026, 10:30 UTC. This is the save point: a new session reads this section, then works from [docs/AI_HANDOFF.md](docs/AI_HANDOFF.md) "Ready for Claude". Owner rules and recipes: [docs/GUILDED_PROJECT_HANDOFF.md](docs/GUILDED_PROJECT_HANDOFF.md) sections 3 and 4 (its sections 2 and 5 are the 6 December state).

**Releases**: see "Current stage" above. The state of 14 December that stood here (10.0.x, Store 9.6.9.0, two phone app rebuilds) is out of date: all of it has shipped since.

**Needs a real client (list of 14 December; 10.4.0 passed its game check on 31 December)**
- G1 is done: real runs carry the meter since December, and role grades are built on it. Left: `/guilded probe meter` showing whether avoidable damage (type 8) fills. (16 Dec: the meter's seconds were read from the wrong field names and stayed 0 until the Forever API review fix, see [docs/FOREVER_API_REVIEW_2026-12-16.md](docs/FOREVER_API_REVIEW_2026-12-16.md); G1 needs a build with it.)
- Calendar: a player's in-game sign-up reaching Discord and back; hours in the server's time zone.
- "No player named" hidden after another addon's whisper (#1673).
- Companion: on a PC with both the Store copy and the direct install, the direct install takes over (#1680).
- Older owed checks: a real `/gquit` on a second PC (#1469) and the Dungeons-only score there (#1417).

**Fixes and code (queue in AI_HANDOFF "Ready for Claude")**: CurseForge pointer once approved; role grades G7 (after G1) and G8 (from about 27 December); Battle.net auto-confirm (waits for real sign-ins). Dependabot, website leftovers and release signing were closed on 15 December (#1693; AI_HANDOFF "Done 15 December 2026").

**Kill-card art (18 December)**: the 24 paintings for the raid boss kill card (#1716) were made in Kevin's ChatGPT and added; see [docs/CARD_ARTWORK.md](docs/CARD_ARTWORK.md) "Kill-card paintings".

**New request (16 December)**: GoldCandle prices filled in by the companion app, see that section below (GP1 to GP8; Kevin's test is GP6).

**New request (16 December)**: streamer mode in the addon, see that section below (merged, #1731; ships in 10.0.3 on Kevin's choice of 16 December).

**After Dec 17 limit reset (16 December)**: everything that needs Kevin and was not done on 16 December, see "After Dec 17 limit reset (PC session)" below (S1 to S19).

**New request (15 December)**: enemy list and gank log, see that section below (E1 to E7); not in the AI_HANDOFF queue yet.

**Needs Kevin**
- One Discord server has the Guilded bot role below its honor roles: move the bot role up (Server settings > Roles).
- kcaron server channels audit (roadmap 10 Dec item 3) needs Discord access.
- Real in-game screenshots for the website, store listings and CurseForge, kept in one folder (`next-release-screenshots/` in the project files; roadmap 10 Dec items 11 and 13, marketing step 1).
- Picks from the monetization report (AI_HANDOFF "Researched").
- One real Battle.net and one email-link sign-in; Kick API keys for stream posts; OK to delete the `.bak-dbrotate` copies on the server; the old bot VM 168.138.70.194 (A1 live since 4 December); Play bank account Verified check.

**Elsewhere**: marketing moved to Kevin's "Marketing Team" project on 12 December (handoff `marketing/HANDOFF.md` in the project files; the plan below is kept as the record). Cardstead: pokeflip-studio [docs/HANDOFF.md](https://github.com/kevincaron28/pokeflip-studio/blob/main/docs/HANDOFF.md). Trash Pull: [docs/plans/TRASH_PULL_ROADMAP.md](docs/plans/TRASH_PULL_ROADMAP.md) (release plan, 23 December 2026).

## Leaderboards easier to read — requested 31 December 2026 (Kevin: "The leaderboards website and scoring is a bit hecticle the way everything is layout go page by page on the webisite while researching and suggest upgrades", then "Build all five")

State on 31 December 2026: **all five are live on guildedwow.com** (#2086, Kevin: "Merge and go live"), since the bot restart of 6:30 PM Eastern on commit 698a5163. Seen on the live site after it, on a phone and a computer width, in English and French. Pages behind a sign-in were not looked at. No score, rank or formula changes, and every old address keeps working.

| # | Upgrade | State |
| --- | --- | --- |
| 1 | **Explain the score:** one formula, one real run, the target times, and what each run's score means in words (`score-explain.ts`; Season 3's boss rule is one text to change) | Live since 31 December (#2086) |
| 2 | **Ranking first:** place, name and score side by side at the top of every ranking page, one row of pickers, the other filters and the explanations after (`leaderboard-board.ts`) | Live since 31 December (#2086) |
| 3 | **Player pages:** open on the score, the place, the runs that count and the easiest next points; gear, talents and stats fold up | Live since 31 December (#2086) |
| 4 | **Dungeon runs:** each run once, with bosses killed; a tap opens the run; picking a class, role or realm still ranks players | Live since 31 December (#2086) |
| 5 | **Menu:** five tabs instead of nine; the fifth holds Raids, PvP and duels, Race to 60 and Role grades | Live since 31 December (#2086) |

**On the phone app** (Kevin, 31 December 2026: "make sure this carries over to the mobile application"). The app draws its own leaderboard screens from the bot's JSON, so the website change does not reach it and does not break it.

| # | Part | State |
| --- | --- | --- |
| 1 | The numbers and words the app needs: `/leaderboards/scoring.json`, `/leaderboards/dungeon-runs.json`, and `boards.json?player=&detail=1` (`leaderboard-app-json.ts`). What an installed app asks for is unchanged | Live since 31 December (#2086) |
| 2 | The same five upgrades on the app's Stats tab and character page (#2094) | Merged 31 December (057097e4, Kevin: "Yes, do both"); live in the iPhone web app at /webapp/, seen there in English |
| 3 | Send it to Android phones as an update inside app 1.3.1 | **Sent 31 December 2026, 9:45 PM** from GitHub on Kevin's yes (run 53077401212, update `01a2cf22-ae6f-71fc-87c4-20907dbfd1d4`, a rehearsal first). Expo serves it to phones on 1.3.1; not yet seen on a real phone. [The way back](docs/MOBILE_ANDROID_RELEASE.md#sending-an-update-from-github) |

**Left from the five upgrades** (seen on the live pages, 31 December 2026):

- **Best run per dungeon, on player pages** *(live since 31 December 2026, PR 2114)*: one row per dungeon and wing with the run that has the most points, else the fastest full clear, else the fastest run. Checked on 39 real player pages. A boss-skip run still shows when it scored more than the full clear, with "5 of 6 bosses" beside it, because that is the run the score counts.
- **Race to 60 in French** wrote the class in English ("Priest", "Warrior"): built 1 January 2027 as a draft, waiting for Kevin's yes.
- **Phone app, "Best at each dungeon"** on a player's page counts only the last 10 runs, so it can show 297 where the score above it counts 304 (`bestByDungeon`, `mobile/src/me/characterView.ts`). Also in the app people have today.

### Season titles, and how to get a higher score (Kevin, 1 January 2027: "my buddy was asking me how to score a 400 on a dungeon and i didnt have an answer? should we also have titles/rank like keystone master in retail?", then yes to this plan)

Built for Season 3 (27 January 2027), merged on Kevin's yes of 1 January 2027. Nothing is posted in Discord and the Discord run card is unchanged.

| Title | French | Level 60 | 15 to 29, 30 to 44 | 45 to 59 |
| --- | --- | --- | --- | --- |
| Torchbearer | Porte-flambeau | 400 | 400 | 400 |
| Gatebreaker | Brise-portes | 800 | 600 | 600 |
| Deepwalker | Marche-profondeurs | 1,200 | 1,000 | 750 |
| Timetamer | Dompte-temps | 1,600 | | |
| Guilded Legend | Légende Guilded | 2,000 | | |
| Guilded Crown | Couronne Guilded | top 3 when the season ends | | |

- **Rules** (`src/services/season-titles.ts`): the goal is the season score the boards show. A title is written down within a quarter of an hour of reaching it (the page shows it at once), kept for the season and on the player's page afterwards. Only a run taken off the public boards can take it back. The crown comes 72 hours after the season ends. Season 2 gets its titles once, from its final scores, 72 hours after Season 3 starts.
- **Database:** one new table, `DungeonTitle` (migration `20270520090000_dungeon_titles`). It changes nothing that exists. "Delete my data" removes the member's titles.
- **Where:** player page, player ranking, a run's group, "How scores work", and the phone app's data (`boards.json`, `scoring.json`). The phone screens need an app update.
- **Higher score** (`src/services/score-times.ts`): each dungeon's page gives the time for 200, 250, 300, 350 and 400, and each run its next step. The times come from `src/services/dungeon-score-times.ts` (the Season 3 400 times, WS22), never from a list of their own. In Season 3 an honest 400 counts at once.

**Left:** look at the goals again with the numbers of 20 January; the titles in the Guilded window in game (with an addon release); a Discord role per title, only if Kevin wants it and a server turns it on.

### Five fixes to pages that are unclear or wrong (Kevin, 31 December 2026: "Build them all")

State on 31 December 2026: live (Kevin, 31 December: "Merge and go live"; PR 2101, one bot restart with the five upgrades above) and checked on guildedwow.com in both languages, phone and computer width. The cut-off first letters (row 5) needed a correction (PR 2113), live since a second restart the same evening. No score, rank or formula changes.

| # | Fix | What it does |
| --- | --- | --- |
| 1 | **Ad wording** | About, Terms and the privacy notice say the same thing in both languages: ads on reading pages are not personalised unless the visitor presses Accept, and leaderboards, player and guild pages have none |
| 2 | **One page per guild** | The guild's leaderboard page also shows what its officers published (raid times, loot rules, week, rosters, recruitment), in the visitor's language. `/g/<name>/` leads there. A guild with private runs keeps `/g/<name>/` as its one page. The Worker must be live before the bot: the old Worker answers an error to the new redirect |
| 3 | **Member counts** | "Members on Guilded" (people Guilded knows from the guild's Discord) and "Characters in the guild" (Blizzard's guild list, alts included) |
| 4 | **Home page scores** | "score 358" with one line on what it means, and a line under the sample card about its "+41" |
| 5 | **Names** | No last name printed twice on duels, player and run pages; no doubled first name on Race to 60 and in the role grades' data; cut-off first letters put back for a character Guilded knows ("Nø ubt" shows as "Nø Ðøubt"). Seen right live on Race to 60, the player ranking, role grades and the player's page |

**Left from these five:**

- **Addon, after 10.4.0:** `capitalized()` in `addon/Guilded/Util.lua` (and its copies in GuildedDuels and GuildedDungeons, and `Core.lua` line 82) takes the first byte of a name, so a first letter such as Ð or É is lost at each pass. It must take the whole first letter. Until then new runs keep arriving with cut names, and the website repairs only what it shows.
- **For Kevin:** a character stored under two cut spellings has two rows and two scores ("Nø øubt" and "Nø ubt"). Joining them would change that player's score and place, so it was not done.
- **Names in run parties and the guild's member list: live since 1 January 2027** (pull request 2126). 420 pages read again after the restart, the ones that cut a name in both languages: no cut name left, the two runs that counted one player twice say 5, and every score is the same.
- **A whole name's own address: live since 1 January 2027** (pull request 2132). The Follow button and the guild's PvP list link "Nø Ðøubt", and that page said "No public run yet" because the runs are stored as "Nø ubt". The address now opens the runs of the spelling that holds most of them, with that player's duels and PvP. Both links read live in English and French after the bot update: 18 runs, score 673, as before.
- **Hidden profiles and cut names (checked and built 1 January 2027, waiting for Kevin's yes and a bot update):** a player who hid their profile still showed on old runs that hold only a cut spelling of their name ("Nø ubt" for "Nø Ðøubt"). Every spelling the cut could have left is hidden now, on every public page.
- **Phone app:** the word "score" before the week's top runs, and guild pages that did not open (the Worker now forwards `/g/<name>/guild.json`), are in #2094.

**Smaller fixes from the same review, not started** (numbers kept; the ones built above are marked):

1. Overview: name what each podium number counts, and drop the duel and PvP podiums until there is more to show.
2. Overview, latest runs: show the bosses killed, so a short boss-skip run does not read like a record.
3. Role grades: the board asks for 3 dungeons, a player's own page shows a grade from 1. Use one rule.
4. Role grades and Race to 60: names should open the player's page.
5. *(built above)*
6. PvP: the busiest zone can read "Unknown zone (2482)". Its name is in the game's UiMap table, which the cloud sessions cannot open (wago.tools): read it from the PC, never guess it.
7. Guild page: some dungeons are listed twice. *(built 1 January 2027 as a draft, waiting for Kevin's yes)*
8. "Get your guild on this board": hide it for guilds that are already there.
9. Recruitment: send people to Find a guild while its sections are empty.
10. *(built above)*
11. The WoW Forever hub and the Forever edition page repeat Download and Leaderboards: merge them.
12. Download and the install guide disagree on installing one addon or both. *(built 1 January 2027 as a draft, waiting for Kevin's yes)*
13. Support says every server needs approval, other pages say Guilded Lite works right away. *(built 1 January 2027 as a draft, waiting for Kevin's yes)*
14. *(built above)*
15. French: article cards and "À propos" open English pages. *(built 1 January 2027 as a draft, waiting for Kevin's yes)*

**Two scoring questions, waiting for Kevin, not started:**

1. A run's target is adjusted for the group's levels. Upgrade 1 already says the adjusted target in words on the run's page (no score changes); the target column elsewhere still shows the dungeon's own.
2. Scores saved under "Forever" and "WoW Forever" count as two players. Kevin said yes on 1 January 2027: one row from Season 3 on (WS18, draft #2127).

## Officer commands and setup — requested 31 December 2026 (Kevin: "There are many commands and officer buttons and it can be a bit cunfusing, also make sure a new server setup or other servers dont have trouble installing or changing things in the bot")

Done: setup and settings on every kind of server (#2070), a new owner's first evening (#2075), `/officer panel` as one menu by subject (#2077), one reminder when a setup stopped halfway (#2082), and servers the owner removed stay removed (#2078). All merged 31 December and on the running bot. `scripts/verify-setup.ts` runs the real commands against a pretend Discord in the PostgreSQL checks; extend it with any new setting.

| Item | What | Size | Status |
| --- | --- | --- | --- |
| OM1 | One place per setting: `/config welcome`, `roles`, `timezone`, `auto-import` and `weekly-report` set the same things as `/setup start`. Keep the commands, and have each answer point to its screen in setup | Small | Built and merged 31 December 2026 with OM2 (#2118); live with the next bot redeploy |
| OM2 | `/officer reports posts` with nothing typed posts the guild's statistics in the channel instead of showing which automatic posts are on. Show the switches as buttons, then add it to the menu's Server settings | Small | Built 31 December 2026 (`src/commands/post-switches.ts`), with OM1 (#2118) |
| OM3 | Buttons for what the menu still asks to type: `/lead create`, `/mod warn`, `/lead award-ep`, `/lead epgp reverse` | Medium | Built 31 December 2026 (`src/commands/officer-forms.ts`), with OM1 and OM2 (#2118). `/mod timeout`, `kick` and `ban` stay typed on purpose |
| OM4 | French for the officer lists that still answer partly in English (`/setup system`, `/officer dungeon`, `/lead season`) | Medium | Built and merged 31 December 2026 (#2119); live with the next bot redeploy. What the addon or a companion wrote itself (a refused run's reason, a delivery error) stays in English |
| OM5 | The Officer role made by setup has Manage Events only, so an Officer sees `/lead` but not `/officer`, `/mod`, `/config` or `/organize` until an admin allows the role in Integrations. The checklist says so; Discord lets no bot change it | Kevin's choice | Dropped 1 January 2027 (Kevin's go on that day's list): it stays as it is, and the checklist keeps saying so |
| OM6 | A walk on a real new Discord server, with the hosted bot, before inviting many guilds: new servers wait for approval first (`HOSTED_GUILD_IDS`) | Small | Needs a new server |

## Addon next steps — requested 23 December 2026 (Kevin: "add all 5 to roadmap mor tommorow")

Work for 24 December 2026, top first. Each item is one PR with tests and EN/FR text; merges, redeploys and releases wait for Kevin's yes. Free tools only; dungeons, bosses and raids keep their English names.

| # | Item | Where | Effort | State |
| --- | --- | --- | --- | --- |
| AN1 | Raid night check in game: before a planned raid, the addon's Raid page lists signed-up raiders missing a flask or food (from the `/guilded consumes` scan), the flask and food that fit their role, today's lowest auction house price and up to three guild crafters. The bot already works this out for `/readiness` (`src/services/raid-shopping-list.ts`); it reaches the addon in the standings file the companion downloads. Read only: nothing is bought or sent. Helps get Pull Before Ready raid-ready | Addon, companion, bot | Medium | Merged (#1924), its bot part is live since 24 December; goes out in game with 10.4.0 |
| FR1 | Raids from the group finder (31 December 2026, Kevin: "make open raids available for members also to create"): **Post a group** > **Raid** posts an open raid for any member, or a private core raid for whoever runs a core ([docs/OPEN_RAIDS.md](docs/OPEN_RAIDS.md)) | Bot, one database column | M | Live on the bot since 31 December (#2084; seen in Discord under Post a group). Phone app: built 1 January 2027, a draft pull request (Guild > Raids > Post an open raid); it needs the bot and the website worker first, then a phone build. Left: the addon's form |
| FR2 | End times and any date for raids and events (31 December 2026, Kevin: "Make sure we can add a end time to raids or events, and that the time/date etc selection is easy to undertand"): one reader and one set of questions for every raid and event form ([docs/RAID_TIMES.md](docs/RAID_TIMES.md)) | Bot, website, phone app, one database column | M | Live on the bot since 31 December (#2089, with #2083). Left: a look at the new raid form on a live server, the addon's Sign-ups page and in-game calendar note (companion passes `endAt` on, the page shows it), . Typing an end for a template raid in the phone app: built 1 January 2027 with FR1, which also keeps a template's start when it holds an end (the day chips used the end as the start) |
| AN2 | More group types from the addon: post PvP and other groups from the Guild groups page and `/guilded groups post`, not only dungeons (#1896 posts dungeons only; Discord and the phone already have PvP and other groups, #1872) | Addon, bot | Small | Built (24 December): the Post a group form has a type (dungeon, battleground, world PvP; arena where the game has it), `/guilded groups post wsg`. Needs a bot redeploy, no database change. Merged 24 December on Kevin's word ("Merge PvP groups", #1947); goes out in game with 10.4.0 |
| AN3 | Boards and cards for the other WoW versions (stage S2c in [docs/plans/OTHER_WOW_VERSIONS.md](docs/plans/OTHER_WOW_VERSIONS.md)): the guild boards and cards that still read WoW Forever data only use the guild's own version, so Classic Era, TBC Anniversary, Mists Classic and Retail guilds see their own boards. Public sections stay WoW Forever only unless Kevin decides otherwise | Bot, website | Medium to large | Merged 26 December (#1990, Kevin: "Yes to everything"); live on the bot. The classes of each version in sign-ups, applications and `/setup` (Death Knight, Monk, Demon Hunter, Evoker): merged 27 December (#2003, Kevin: "merge everything") and live on the bot. Left: the phone's class names, with an app build |
| AN4 | Mists Classic in the companion: a Mists Classic install in `_classic_` gets addon installs and updates from the companion (today it is left unjudged because the live Forever client can also save there) | Companion | Small to medium | Merged 26 December (#1987, Kevin: "Yes to everything"); goes out with the next companion. Not tried on a real Mists install |
| AN5 | Retail Mythic+ score on the boards, from the keystone runs the addon already records (#1843: key level, affixes, official timer, in time or not). Today the bot scores WoW Forever runs only | Bot, website | Large | Merged 26 December (#1991, Kevin: "Yes to everything"); live after today's bot redeploy. Points are Guilded's own (10 a level in time, two levels lower over the timer), not the game's rating |
| AN-LOOT | The +1 count of MS > OS rolls, shared between officers in the raid (31 December 2026). Today it is kept on the PC of the officer who hands out the loot, and a correction made on Discord does not come back into the game | `Loot.lua`, `Council.lua` (the AWARD message), `LedgerSync.lua` as the model | S | Built 31 December as drafts for the next version (#2107 one announcement and one roll, #2108 the loot list and the shared count, on #2093), on Kevin's "Yes, build both". Waits for the check with a guildmate, then his yes |
| CORE-TIME | A core schedule typed as 7:00 asks AM or PM (31 December 2026: Pull Before Ready was saved at 7 in the morning and its raid was posted for 7 AM; Kevin: "Wednesday 7 PM"). A core's Raid dates form also opens with the days unchanged, so an officer can change only the hour | Bot: `core-planning.ts`, `core-weekly-time.ts` | S | Built 31 December and live on the bot since. The same question for `schedule:` in `/core create` and `/core rules` is its own draft pull request (1 January 2027). Left: offering to move the raids already posted when the hour changes (today they stay at the old hour: move them with Officer > Edit details first) |

Also: draft PR #1805 (Classic Era sync S1a) is replaced by #1851 and #1854 (Discord sync for every version, merged 22 December); close it on Kevin's yes.

**10.4.0 is out (31 December 2026).** The lists below are from before it. **Its timing (Kevin, 24 December 2026): "10.4 will release after in game testing later this week so we can polish".** No release PR, version bump or upload before he has tested. What to try, and where to note what is wrong: [docs/V10_4_0_TEST_PLAN.md](docs/V10_4_0_TEST_PLAN.md).

**What a 10.4.0 release from main would hold (checked 23 December 2026 against main b3479ee; v10.3.0 is 73c1c03):**
- Addon (Guilded): post a group from the Guild groups page, `/guilded groups post DUNGEON [role]` (#1896); once merged, the raid night check on the officers' Raid page, `/guilded raidcheck` (AN1; needs the bot redeploy and the new companion too).
- Companion: shares your fresh GoldCandle auction scans with your guild and fills in guildmates' prices (GP8, #1907); streamer mode hides the Discord name, WoW account names and folder path in the companion window (SM7, #1907). A new installer and Store build are needed.
- Bot: a redeploy for #1904, #1906 and #1907 (the group post answers from #1896 need the bot too).
- GoldCandle (its own CurseForge project): guild prices in its window, `***` for your own gold and profit under streamer mode, a lone listing far under the rest left out when posting, and "sells fast / slowly" in tooltips (#1907) go in its next version after 0.7.0.

Still needs Kevin in game or Discord: once AN1 is out, the Raid page's raid night check on a real raid night (item icons and French item names, the scroll, Scan group with the raid gathered); and, unchanged: G1 meter numbers after a dungeon and G7 `/guilded probe meter`; an in-game calendar sign-up reaching Discord and back; a real `/gquit` on a second PC; the Guilded bot role above the honor roles; a look at streamer mode's top line and masked lines (SM6); G8 grade tuning from about 27 December.

## Earn from the website — requested 27 December 2026 (Kevin: "we really need to monitixe this")

guildedwow.com earns from AdSense on guides and articles only (`worker/ads.mjs`); Blizzard's API terms keep ads and our own promotions off every page that shows game data. AdSense said "low value content" on 22 December; the fixes (#1816, #1939) are live. Plan: `monetization/guildedwow-earn-now-2026-12-27.md` in the project's shared folder.

| # | Item | Where | Effort | State |
| --- | --- | --- | --- | --- |
| EW1 | "Our games and apps" block (GoldCandle app, Trash Pull) on the home page, guides and articles, English and French; never on leaderboard pages (`site/apps.mjs`) | Website | Small | Merged and live since 27 December 2026 (#2014) |
| EW2 | Clearer home and download titles that name WoW Forever, for people searching "guilded" | Website | Small | Merged and live since 27 December 2026 (#2014) |
| EW3 | Written intro on the guild rankings page, English and French (`guildRankingsAbout` in `src/services/public-leaderboard.ts`) | Bot | Small | Merged 27 December 2026 (#2014); live with the bot updates since |
| EW4 | Turn on the Trash Pull link: set `TRASH_PULL_SIGNUPS_OPEN = true` in `site/apps.mjs` once Trash Pull's Google Play listing takes sign-ups | Website | One line | Not on guildedwow.com: Kevin chose kcaron.top instead (31 December 2026: "The link goes on kcaron.top"). Live there since that evening (kcaron #34), in English and French. The guildedwow.com version (#2073) stays unmerged. On 7 January, when the game opens: kcaron.top's status and button change from sign-up to get it (`site/products.mjs` there) |
| EW5 | Ask AdSense to review guildedwow.com again | AdSense | Small | Around 14 January 2027, on Kevin's word only |

## December's plans, checked line by line — 1 January 2027 (Kevin: "do alll the plans as quickly as possible in parallel while saving credit")

Seven written plans (website guides, two scoring reviews, three money reviews, Cardstead) were compared with the code. Nearly everything was already live. What is left for Guilded:

| # | Item | Where | State |
| --- | --- | --- | --- |
| DP1 | Guides audit of 16 December, second half: a glossary (`/guide/words/`), a tour of the addon window (`/guide/addon-window/`), troubleshooting split in players and officers, a clearer link guide, "sync" explained, a picture per stage of raid night, links without redirects. English and French | Static site | Merged 1 January 2027 on Kevin's yes (#2151) |
| DP1b | Two more cards on the guide hub (`site/pages/guide.md` and `.fr.md`), for the glossary and the tour. They change the page's two reference pictures in `visual/baselines`, which come from a GitHub run's files and could not be downloaded from the cloud session | Static site | Add the two cards, run "Website visual regression" with "update" ticked on the branch, copy its pictures in ([how](docs/VISUAL_REGRESSION.md)) |
| DP2 | Boss times on a run's page beside the record of the same dungeon (MythicScoreboard review, idea 6) | Bot pages | Merged 1 January 2027 on Kevin's yes (#2150), shows after the next bot update |
| DP3 | Pictures of the steps: companion window, CurseForge and Store pages, bot setup, and fresh pictures of the addon pages (see WS6) | Static site | Needs Kevin's PC; the list is `docs/SCREENSHOT_SHOTLIST.md` |
| DP4 | Deaths per boss on the run card, and who died where (idea 4); XP and gold per hour by dungeon (idea 5) | Addon first, then bot | Not built. The addon records where people die, not at which boss. For the version after the open addon pull requests |
| DP5 | Count only as many players per run as the dungeon allows (Raider.IO review, change 9) | Season rules | Not built. It would take points from people who came in to help; a player needs half the run to count already. Kevin decides; advice: leave it |
| DP6 | The dungeon guide and `/help` still say that a run that skips bosses scores less. Season 3 rates it against a shorter target | Static site, bot | On 27 January, the day Season 3 starts |
| DP7 | Money, waiting: Blizzard's written answer before any paid bot plan (the question is in the plan "How Guilded could earn money"), a second addon site (Wago) at 50 active servers or 1,000 downloads a week, a sponsor, a thank-you page once a first supporter agrees to be named | Kevin | Nothing to build |
| DP8 | The website's run card names the whole party: it said "5 players" and drew three for every party of four or five, because the list ran out of room. A lone list now continues in a second panel; the character card's recent runs too | Bot pages | Merged 1 January 2027 on Kevin's yes (#2171), shows after the next bot update |
| DP9 | The website's run page gets the picture Discord posts for a run: the dungeon's painting, with everything the plain card said (level bracket, class, party size, all names up to twelve). Lists continued in a second panel keep the line under each name. Discord's own run card is untouched | Bot pages | Merged 1 January 2027 on Kevin's yes (#2176), shows after the next bot update |
| DP10 | The run picture shows the run's own target (the party's levels move it), as the page does: a Stratholme run said 1:31 slower on the picture and 0:48 on the page. Both read one figure now, and so does the page's Time box | Bot pages | Built 2 January 2027; the merge and the bot update wait for Kevin's yes |

## Next version and videos — plan of 24 December 2026 (Kevin, 23 December: "we are starting to plan next version eith more features and a polished look, eith the next round of marketing videos of social media and tutorials")

**Kevin picked NV1 and NV2 for 10.4.0 on 24 December ("Build both"). Everything else waits for his pick, and no video is filmed or posted before it.** It sits on top of AN1 to AN5 above. Research read on 24 December: raiders' loudest complaint this month is the cost of flasks and food ([US forum](https://us.forums.blizzard.com/en/wow/t/my-core-is-falling-apart-because-of-raiding-cost/2450913), [EU forum](https://eu.forums.blizzard.com/en/wow/t/consumables-are-killing-raiding-big-time/651299)); Blizzard said on 16 December that it is discussing consumables and will talk about them on its January podcast ([post](https://eu.forums.blizzard.com/en/wow/t/wow-forever-additional-raid-adjustments-16-december/651499/1)); Hardcore opens on 4 February 2027 ([Blizzard Watch](https://blizzardwatch.com/2026/12/17/wow-forever-hardcore-mode-releases-february-4-2027/)). Boss plans and raid markers stay in Pullscript, not here.

Suggested 10.4.0, "Raid night": what is merged since 10.3.0 (list above), AN1, AN2, the addon screen polish of 24 December, NV1 and NV2. Suggested 10.5.0, "Hardcore", out before 4 February: HC1, HC2, NV3 and AN4. AN3, AN5 and the rest after.

| # | Idea | Where | Effort | State |
| --- | --- | --- | --- | --- |
| NV1 | Raid supplies: for a planned raid, one shared list of the flasks and food the signed-up raiders need, with what the guild bank holds, today's price, who can craft it, and an "I'll bring it" button in game and in Discord. The website's raid preparation page already has a supplies list with pledges (`src/services/raid-planning.ts`). Nothing is bought, traded or sent. The item list stays a data file, because Blizzard may change consumables | Addon, companion, bot, website | Large | Built (24 December): `/guilded supplies`, the Supplies button on raid posts, `src/services/raid-supplies.ts`. The website page keeps its own pledges on the officer's written plan; joining the two is left for later. Merged 24 December (#1942); on the bot, and out with 10.4.0 since 31 December |
| NV2 | Raid recap window in game after the last boss: kills, tries and the best try per boss, who came, loot. The addon already records pulls and kills (`Modules/RaidProgress.lua`). Private until someone presses Share | Addon | Small to medium | Out with 10.4.0 since 31 December (#1941) |
| NV3 | Officer quick start: a guild leader path in the first-run setup (add the Discord bot, loot rule, first raid night, a line to share with the guild), addon only at first | Addon | Medium | Built on 26 December, #1965 (Kevin, 25 December: "Start all five"): `Modules/LeaderSetup.lua`, `/guilded setup leader`. Out with 10.4.0 since 31 December. Left for later: a mention on the website's command list with the release |
| NV4 | Fair bench in game: officers see who sat out lately when they fill the raid. The website works it out already (`src/services/bench-rotation.ts`); advice only | Addon, companion, bot | Small to medium | Built 31 Dec 2026 (the officers' Raid page, under the raid night check; `Modules/FairBench.lua`, `services/fair-bench-addon.ts`) and merged on Kevin's yes (#2116); goes out with the next addon version, after a look in game. Shows once the bot and the companion have it and a core has finished raids with attendance |
| NV5 | Addon check on the Officer page: who runs Guilded and who is on an old version. Until then it was one chat line, `/guilded peers` | Addon | Small | Built 31 Dec 2026 (Officer, Tools, "Who runs which version"; `Modules/AddonCheck.lua`) and merged on Kevin's yes (#2115); goes out with the next addon version, after a look in game with guildmates on two versions |
| HC1 | Hardcore page in the addon: the guild's graveyard and longest-alive board, until now only on Discord (`/leaderboard`), same member switch (`/guilded hardcore off`) | Addon | Small to medium | Built 26 December (Kevin: "Start all five"), out with 10.4.0 since 31 December. `Modules/Graveyard.lua`, `/guilded graveyard [sample]`, checks in [docs/HARDCORE_PAGE_CHECKS.md](docs/HARDCORE_PAGE_CHECKS.md). Addon only, no bot or companion change. Partial by nature: a living character shows only when its player runs Guilded, and a death only when a guildmate with Guilded or the game reported it. Left for the bot: Discord keeps one death per character name, so a character made again under the same name is not on its boards |
| HC2 | Duels to the death (`/makgora`) kept apart from normal duels in Guilded Duels. Needs a look on a real Hardcore character for what the game reports | Addon, bot | Small, once tested | Waits for Kevin's pick |

**Videos, round 2** (free tools; real in-game captures with streamer mode on; English and French; each post waits for Kevin's yes). Make first: V1 before the release, V2 and V3 with it.

| # | Video | Length | Needs | State |
| --- | --- | --- | --- | --- |
| V1 | "Join your guild's group without leaving the game": one group on Discord, in the addon and on the phone | About 20 s | 10.3.0 | Dropped 1 January 2027 (Kevin's go on that day's list) |
| V2 | "Pull in ten minutes. Who forgot a flask?": the raid night check | About 15 s | AN1 | First version made 1 January 2027, English and French, not posted. Its screens are drawn from the addon with made-up names: captures from a real raid night go in before it is posted |
| V3 | "Raid night is eating your gold": raid supplies | About 20 s | NV1 | First version made 1 January 2027, English and French, not posted. Its screens are drawn from the addon with made-up names: captures from a real raid night go in before it is posted |
| V4 | "So close": the raid recap's best try | About 13 s | NV2 | Dropped 1 January 2027 (Kevin's go on that day's list) |
| V5 | "One life. Your guild remembers": death card and graveyard | About 20 s | HC1, a real Hardcore character | Before 4 February |

Tutorials, up to 60 s each, filmed on the 10.4.0 test build so they show the polished screens, in this order. New members: install, link your character, sign up for a raid, join a group, ask a crafter, read your run card. Officers: plan a raid, check readiness, soft reserves, close the raid. Guild leaders: add the bot, pick the loot rule, open the guild page. Before the guild leader ones: the officer guide says new servers are approved by hand, so Kevin decides on automatic approval first (`HOSTED_AUTO_APPROVE_DAYS`).

**Night of 23 December, where each ask is:**
- Raid night check: AN1, built and merged (#1924); it needs a bot redeploy and the next addon release. Addon screen polish (SP list) and website page polish (WS list): built, merging on 24 December on Kevin's word.
- Lost guild invite requests: fixed and live (#1916, bot on a838e55 since 23 December, 9:58 PM Toronto). Left: two older requests that were probably ticked off by mistake; Kevin asks those players.
- That same redeploy holds #1891 to #1897, #1904, #1906 and #1907, so the website items WP5 to WP13 below that say "live after the next bot redeploy" are on the running bot.
- Ways Guilded could earn money (companion, addon, website, bot): the plan is written. The tip request is off the addon's settings page since 10.4.0 (#1940): Blizzard's addon policy allows such requests only outside the game.
- Trash Pull (launch 1.2.0, art, screens, sign-in bonuses): [docs/plans/TRASH_PULL_ROADMAP.md](docs/plans/TRASH_PULL_ROADMAP.md), kept by its own channel. GoldCandle's shows: Trading-Wow `media/ROADMAP.md`.

## Phone app audit, live dungeon finder and raid sheet: what is left (1 January 2027)

Kevin, 1 January 2027: "do alll the plans as quickly as possible in parallel while saving credit". Checked against the code that day. The finder itself is live: groups on the phone, Discord and the website, the addon's Groups page, posting from the game. Merged that day on Kevin's yes: open raids from the phone (#2156), each dungeon's best run and a run's page (#2157), raid supplies (#2165), the gank log and guild health (#2166), one attendance percentage (#2163), and the Windows app saying who joined the group you lead (#2164), which goes out with the next Windows app version. Still a draft, waiting for a look in the game: open raids from the addon (#2159), with the other addon drafts.

| # | Left | Where | Effort | Waits for |
| --- | --- | --- | --- | --- |
| PA0 | Send the new phone pages (open raids, best runs, raid supplies, gank log, guild health) to people | Phone | Small | Goes out as phone app 1.4.0 (`mobile/store/guilded/release-1.4.0.md`): Kevin said yes on 1 January 2027. The bot update first, then the store build, then Google's review. The over-the-air update could not carry them to 1.3.1: it refuses a change that spans the package update #2135 |
| PA1 | Death cards, graveyard and longest alive on the phone | Phone, one bot route | Small | Hardcore, 4 to 11 February: there is nothing to show before |
| PA2 | GoldCandle prices: look up an item, price-drop alerts | Phone, bot | Medium | Nothing, buildable. Alerts need one new saved setting per phone |
| PA3 | Alliance raids for small guilds, next to the board of raids looking for players | Phone, bot | Medium | Nothing, buildable. Core raids stay private: only raids an officer opened may show |
| PA4 | Raid cheers and "a guildmate is live" on the phone | Phone | Small | Nothing, buildable |
| PA5 | One-tap promotion and the recruit post for officers | Phone, bot | Medium | Nothing, buildable. Promotion in game stays the officer's own click |
| LF1 | One list of groups for the whole realm: apply, accept, block, report. Kevin chose "on for every server, officers can turn it off" on 17 December | Bot, website, phone, Discord | Large, several weeks | Kevin: does he still want it before the addon's next version? |
| LF2 | The game's own Group Finder: show our groups there, read its listings | Addon | Unknown | A short look in the game at what it answers on Forever |
| RS1 | Raid Cores sheet: a raid leader for each core, and an "Excused" attendance that is not an absence | Bot, sheet; Excused needs a database change | Small to medium | Kevin: does he want them? Everything else of the sheet plan is live |

## Phone app changes for the website and leaderboards — requested 23 December 2026 (Kevin: "after the mahor guilded mobile app updates, when everything done analyse what we can use to update the website, leaderboards etc from the mobile application and all changes we did")

Analysis of the phone app page review (46 PRs, #1812 to #1875, list in the guilded-mobile-application channel's `FINAL_PR_LIST.md`) and the other Guilded PRs of 22 and 23 December (#1871, #1872, #1874, #1876, #1877), compared with the live guildedwow.com pages on 23 December. Ranked by value to players, then effort. Nothing here is built yet: **Kevin picks which to build.** Because AdSense refused the site for low-value generated pages (#1816 keeps them out of Google), the picks favour making the main boards, guides and guild pages richer, not adding more thin pages. Every website change is served by the bot, so each one goes live with a bot redeploy after merge. Free tools only; dungeons, bosses and raids keep their English names.

What the website already has, so it is not on this list: role and class filters on the dungeon boards (phone #1850 caught up with them), a "Dungeon records" table, duel win rate, streak, recent duels and head-to-head compare (#1855), the PvP K/D column (#1857), and a character page with best run per dungeon, score history and next improvement (#1863 is the phone catching up).

| # | Website change | Comes from | Effort | State |
| --- | --- | --- | --- | --- |
| WP1 | Raids board: a progress bar of each guild's bosses per raid, "Newest kills" (the five latest boss kills, also on the leaderboards landing page), world firsts grouped by raid with their dates, and a guild search. The data is already in `raids.json` | #1856 | Small | Merged 23 Dec (#1881); live on the bot |
| WP2 | Dungeons board: "By dungeon" with each dungeon's five fastest record runs and who ran them, in place of the one-line Dungeon records table | #1853 (server half merged, live after the next redeploy) | Small | Merged 23 Dec (#1882); live on the bot |
| WP3 | A search box for a name or a guild on the Characters, Dungeons, Duels, PvP, Raids, Race to 60 and Guilds boards, with "Show all" under each short list. Today only the landing page has a search | #1850, #1855, #1856, #1857, #1858 | Small to medium | Merged 23 Dec (#1883); live on the bot. Show all is not needed on the site: the boards page and link to full rankings |
| WP4 | Phone app page (`/mobile/`, EN and FR) and guides refreshed for what the phone now does: raid prep and record, officer raid tools, crafting and bank pushes, wishlist drop pushes, "I'm coming" on calls for help, the home-screen widget and notification settings; the Discord guide for the group finder player lines and the linked addon page (#1872, #1876) and the new default setup (#1877, once merged). New real screenshots once the Play build is out. Guides are indexable, so this also helps AdSense | All 46 phone PRs, #1872, #1876, #1877 | Small | Merged 23 Dec (#1884) with the release. New screenshots still to do from a real phone |
| WP5 | Richer character and player pages: rank and "Top N%" for every level range, a duel section (rating, W-L, win rate, streak, last duel), a "Best run" mark in recent runs, and a summary at the top of the player profile (`/players/<id>`), which today shows only achievements | #1863, #1858 | Medium | Merged 23 Dec (#1897); live on the bot |
| WP6 | The weekly recap on the guild's own page (`/g/<slug>/`): the week's big figures, raid progress, fastest clears and records, with hidden members left out. Guild pages stay indexable, so this adds real content | #1874 (not merged yet) | Medium | Merged 23 Dec (#1891); live on the bot |
| WP7 | Keep the main boards up through a bot restart: the last good copy that #1871 serves for the landing page, also for the Dungeons, Raids, Duels, PvP and Characters boards | #1871 | Small | Merged 23 Dec (#1893); live on the bot |
| WP8 | For a signed-in member: their guild's rows in gold with "your guild", and a pinned "Your guild: #12" line when it sits below the first rows, on every board | #1850, #1855, #1856, #1857, #1858 | Medium | Merged 23 Dec (#1893): marked on the server, no browser script; live on the bot |
| WP9 | Badges on the website: tier counts (Gold, Silver, Bronze), "Next up" per category and recently unlocked on the profile's achievements section | #1864 | Small | Merged 23 Dec (#1897); live on the bot |
| WP10 | A group finder for members on My Guilded (today `/me/groups` is an officer list of group posts): open groups with levels, seats and player lines, and Tank / Healer / DPS to join, the same list as Discord, the phone and the addon | #1872, #1876 (not merged yet) | Large | Merged 23 Dec (#1892); live on the bot |
| WP11 | Follow players on the website (★ saved in the browser) and compare two players' dungeon ranks beside the duel compare that exists | #1858 | Medium | Merged 23 Dec (#1897): one site script on pages with the Follow button; live on the bot |
| WP12 | PvP board: each battleground map's win rate with a bar, and "Show all" past the first rows. Little value until battlegrounds are recorded (0 in the last 30 days on 23 December) | #1857 | Small | Merged 23 Dec (#1904); live on the bot |
| WP13 | Members-only website pages for guild news (pinned announcements), polls, the activity feed and My week, which exist on the phone only | #1833, #1834, #1836, #1837, #1838, #1839, #1849 | Large | Merged 23 Dec (#1906): /me/news, /me/polls, /me/activity, /me/week; the phone's personal weekly checklist stays on the phone; live on the bot |

Not recommended: a website copy of the phone's Wowhead news tab (#1860). It would be headlines from another site, the kind of low-value content AdSense refused.

## Website polish, page by page — requested 23 December 2026 (Kevin: "go through the guilded website page by page and make sure everything is polished and professional research for insparation and add to roadmao if anything is missing")

Every public page was pictured in English and French, on a phone (390 px) and a computer (1280 px), and checked for overflow, contrast, headings, pictures, links and stale text. The live boards were read too. Kevin said "Merge and redeploy" on 24 December.

| # | What | Where | State |
| --- | --- | --- | --- |
| WS1 | Design pass: readable line length and text size, calmer headings, even cards, the quick reference as cards on a phone, the release date beside the version, French #links that land on the French text, the two hidden parts of the link guide shown again | Static site, PR #1929 | Merged 24 Dec; live with the site build |
| WS2 | Old text: raid and dungeon articles rewritten now that the raids are open, phone app page with pictures and iPhone, stale tiles, one duplicate download page kept out of Google | Static site, PR #1925 | Merged 24 Dec; live with the site build |
| WS3 | Boards and guild pages: "World firsts" became "First kills on Guilded" (other guilds killed those bosses first), same logo and colours as the site, tabs and breadcrumbs on the raid pages, the overview opens on the busiest level range, long guild rosters fold, class names in French, clearer empty, sign-in and 404 pages | Bot pages, PR #1926 | Merged 24 Dec; live on the bot |
| WS4 | The phone app still says "World firsts" on its Raids board (`mobile/src/stats/RaidsBoard.tsx`, `raidsView.ts`, words in EN and FR). Same wrong claim as the website: call them "First kills on Guilded". The JSON field stays `worldFirsts` | Phone app | Merged 26 December (#1970, Kevin: "Yes to everything"); in the next phone app version |
| WS5 | `docs/WEEKLY_RECORDS_REDDIT_TEMPLATE.md` tells us to post "World first on [boss]" and "firsts are worldwide". Do not post that: only first kills among Guilded guilds are known | Docs, marketing | Merged 26 December (#1970, Kevin: "Yes to everything") |
| WS6 | New pictures for the features page: today's are from 9.0.7 to 9.6 and several windows are empty (crafting orders, open raids, raid sign-up, calendar). Retake with real data on the polished 10.4.0 screens, names hidden | Needs the game on Kevin's PC | To do, after the addon screen polish |
| WS7 | Weekly recap on guild pages showed times that cannot be right (Dire Maul in 4:01, Blackmaw Hold in 4:42) and listed records out of order. Cause: it took any completed run, and those two killed 1 of 2 and 1 of 5 bosses. Now "Fastest clears" asks what the records ask (a full clear, ranked where the season rates the dungeon), each wing has its own row, and a record beaten twice in a week is one line (`src/services/recap-dungeons.ts`). The Discord weekly report, its records post and the leaderboard guild page had the same cause and follow the same rule. No stored run changes | Bot | Merged 26 Dec (#1964, Kevin: "merge all 5"); live on the bot, which waits for Kevin |
| WS8 | French boards mixed "tu" and "vous". Kevin picked "tu" (1 January 2027, "Yes, all six"): every page under `/leaderboards/` now says tu, with a test that reads each page. My Guilded, the guides and the other static pages keep "vous". The role grades page has nothing left to change (read 1 January 2027, after #2124) | Bot pages | Merged 1 January 2027 (#2128, Kevin: "Yes, all three"); shows after the next bot update |
| WS9 | The streamer kit page says Guilded is "in beta" twice; the rest of the site presents 10.3.0 as a release | `site/pages/streamers.md`, `.fr.md` | Kevin: take it off (1 January 2027). Done in #2134, English and French, with the panel text people copy |
| WS10 | The addon runs on five WoW versions since 10.2.0, and Discord sync since 10.3.0, but the public pages speak of WoW Forever only (the 7 November rule). Say so on the download page, or keep it quiet | Static site | Done 1 January 2027 (#2139): the install guide names the other versions, English and French |
| WS11 | Quebec Gold's guild page intro names cores that are not the core shown under it (Pull Before Ready). Kevin rewrites it with `/mod page` | Discord | Done 1 January 2027 (Kevin: "Yes, do both"): the new French text is on the page since the 9 AM bot update |
| WS12 | Ideas from strong raid and addon sites: a short stat strip and "on this page" links on the raid boards, a small FAQ on the download page, a boss list with kill counts per raid | Bot pages, static site | Merged 26 December (#1993, Kevin: "Yes to everything"): the download page is live with the site build, the raid pages after today's bot redeploy |
| WS13 | The French sample pictures of the phone app say "Les Profondeurs": the raid name must stay "Barrow Deeps" in French too. Change the names in `mobile/store/capture-screenshots.mjs`, then retake `site/images/phone/app-*-fr.webp` and the French store pictures | Phone app pictures | Merged 26 December (#1996, Kevin: "Yes to everything"): the website pictures. Left: the French pictures on Google Play |
| WS14 | One guild, one record: Discord's guild record and the record table of the site judged runs by different rules, so they disagreed (26 December: Scholomance 21:34 in Discord against 29:40 on the site, Shadowfang Keep 31:07 against 21:02). Discord took runs that skipped bosses, and runs the season holds for review (21:34 is under 40% of the 55:00 target); it left out every run whose guildmates have no linked Discord account (most likely the 21:02, run by one guildmate with four players of other guilds; not checked in the database). `guildRecordRun` (`src/services/guild-records.ts`) now decides both the "New guild record" posts and `/dungeon records`, by the site's rule; personal bests need a ranked full clear too. Guild Points and the Record Breaker badge keep their old rule. Checked on the live data on 27 December: Shadowfang Keep matches at 21:02. Scholomance is really 22:17, which the site hid by mistake (see WS17). Left: records already announced are not rewritten; Kevin decides whether the badge follows the new rule; an approved held run is listed from then on but gets no "New guild record" post | Bot | Merged 26 December (#1986, Kevin: "Yes to everything") and live |
| WS15 | Season 3 scoring (27 January 2027; Kevin, 26 December: "Start with Season 3", then "not to penalise skips"; Season 2 scores stay): a run is rated against a target that matches the bosses it killed, targets come from real full clears, and full clears and quick runs each have their own guild record. Plan: [docs/plans/SEASON3_SCORING_2026-12-26.md](docs/plans/SEASON3_SCORING_2026-12-26.md). Refined 27 December (Kevin: "refine the estimates and scoring with latest data"; merged 27 December, #2012): a run that skips several bosses gets a somewhat shorter target, and Blackrock Depths counts from level 52. The addon release it needed is 10.4.0. Left: measure the skip shares again around 20 January, then `/guilded-season season2-activate`. Do not activate Season 3 before this is live | Bot, addon, companion | Merged 26 December (#1980, Kevin: "Merge it") |
| WS16 | Dire Maul North: a tribute run leaves Captain Kromcrush alive on purpose, yet it counts as a skipped boss (4 of 14 ranked runs). Once 8 runs of a route killed the same bosses, use their own median as their target. Also check the required bosses with `season-rules-change.ts --kill-shares` before Season 3, and add Blackmaw Hold and Shaper's Terrace as rated routes | Bot | Built 27 December for Season 3 only: a skip that 8 runs by 3 groups made has its own target, and the two new dungeons are Season 3 routes. Merged 27 December (#2012, with #2007, Kevin: "merge everything"); on the bot. Left: the `--kill-shares` check around 20 January |
| WS17 | The site hid real runs: two matching copies of one clear, one with the realm "Forever" and one with "WoW Forever", were taken for a disagreement, so the run left every public board (27 December: 145 of the 164 disputed runs, Québec Gold's Scholomance record of 22:17 among them). The upload check now matches players by name and reads both as one realm. Runs already hidden: `scripts/repair-realm-disputes.ts` lists them (dry run), writes a backup, shows them, and `--undo` hides them again. It takes the running season only unless asked. The 93 hidden runs of the finished season stay hidden (Kevin, 1 January 2027) | Bot, live data | Merged 27 December (#2028) and live; 52 runs of the running season are back, Scholomance 22:17 among them |
| WS18 | One person, two rows on the public leaderboards: a character's score is kept per realm spelling, so runs stored under "Forever" and under "WoW Forever" count for two separate entries (seen 28 December on a Québec Gold member). Once switched on, from Season 3 on (27 January 2027) a player is one row: the best run of each dungeon from both rows, each dungeon once. Season 2 stays exactly as it is, and no stored run changes. A realm that names a region and a ruleset stays its own, and one name on two classes stays two people (`src/services/one-row.ts`). Who is joined and how each score and place moves, read-only: `npx tsx scripts/one-row-check.ts --top 25` | Bot pages, addon scores | Merged 1 January 2027 (#2127, Kevin: "Yes, do both") and off: `ONE_ROW_APPROVED` in `src/services/dungeon-november-rules.ts` stays false until he says yes, so Season 3 would start with two rows as today. Before asking him: run the check above on the live data. His yes is needed before 27 January |
| WS19 | A record for every wing: the guild page, "Dungeon records" and "Fastest runs by dungeon" kept one record per map, so Scarlet Monastery, Dire Maul or Blackrock Spire showed only their fastest wing. Each wing now has its own row, as in Discord. The filter list and the phone app stay one entry per dungeon. No score or rank changes | Bot pages | Live on the bot since 31 December (#2072) |
| WS20 | Robots in the visitor count: scripts that pose as Chrome passed the 27 December filter (Node sends one of its headers by itself), so 28 to 30 December still held 9,300 to 10,200 pages a day, 4,026 of them on leaderboard pages on the 30th. A visit now needs both headers a real page opening sends, and servers rented at hosting companies are left out. Counting only: nobody is blocked ([how it counts](docs/SITE_VISIT_COUNTS.md)) | Website worker | Merged 31 December (#2071). The website only published again that afternoon, so 1 January is the first full day with it. Left: read that day |
| WS21 | Scoring review (Kevin, 1 January 2027: "Review current dungeon scoring, optional bosses, current runs, make sure everything the scoring is accurate"). All 1,553 Season 2 clears were scored again with the live code: 1,532 match the board. Three faults explain the rest, and one more hides in the list: the addon cut a carried run's kills at 12, so 7 long Scholomance clears counted as skips; 16 runs marked difficulty 1 instead of 0 were not ranked; six clears were listed twice. Fixed for the stored runs when they are read, so no score goes down and nothing stored changes. Season 2's rules and targets stay | Bot, addon | Merged 1 January 2027 (#2182). Update the bot before the addon that sends the longer kill list |
| WS22 | The time for 400 points (Kevin, 1 January 2027: "make sure the time for 400 is perfectly optimal, achievable but difficult to achieve, take example on Raider.IO scoring in retail"). Today 400 needs 40% of the target in every dungeon, which is the review hold's own limit. Built for Season 3 only: two times per dungeon, the typical full clear for 200 and the time about 1 group in 100 beats for 400, both fixed for the season; slower runs score as today; the hold moves to 85% of the 400 time; short routes get times of their own; the faster of two runs at 400 is first. Plan, choices and the 20 January steps: `docs/plans/SEASON3_400_TIMES_2027-01-01.md` | Bot, addon, companion, phone app, website | Merged on Kevin's yes of 1 January 2027 (#2184). Left: the bot, addon and companion, and phone app releases (dates in the table at the top); the measurement on 20 January (`season-rules-change.ts --next-season`); his own yes to switch Season 3 on |
| WS23 | Left from the scoring review, each Kevin's choice for Season 3: Dire Maul North still asks for Captain Kromcrush, whom a tribute run leaves alive; Scarlet Monastery Graveyard counts levels 26 to 29 while people run it at 30 and up, so none of its runs rank; asking for enough trash, as Dungeoneer does; a player who joins after the start. Plain fault not built yet: a guild page can show a slightly different time than the website for one clear (7 of 1,152), because the guild keeps the first copy it got | Bot | Open |
| WS24 | A boss killed early counts for its own part (Kevin, 1 January 2027: a full Stratholme is two runs, "make sure similar dungeons do the same", "Fix both"). On Stratholme, Dire Maul, Blackrock Spire and Scarlet Monastery, a boss of the next part killed before the first part's last boss sat on the first run, so the second run looked like a skip. When the same group finishes that part next in the same visit (a break of up to 30 minutes), the second run now counts it, with the time it took added to what the score counts; the first run keeps its time and no longer counts it. Such a run holds no speed record. Read-time only (`src/services/early-bosses.ts`): stored runs are right at once, every addon version works, nothing stored changes. Left: the result window in the game still says one boss short until the addon learns it (after WS22, which changes the same file) | Bot | PR #2185 (Kevin, 1 January 2027: "Merge it"). Live with the next bot update, no addon release |
| WS25 | Dungeons with few ranked runs (Kevin, 1 January 2027: "analyse Blackrock Depths and other dungeons that have very few ranked runs and see if we should adapt scoring for those"). Most were left out for the group's levels. Built for Season 3 only: a player up to 6 levels under a dungeon still counts (2 in Season 2); Graveyard, Excavation Site, Krol'dok Stronghold and Uldaman take the levels of the groups that clear them; a short route that the review hold keeps almost whole gets its own time from 4 clears. Replayed on Season 2's clears: 1,355 ranked instead of 1,193, no ranked run of today's Season 3 rules changes outside Excavation Site, Krol'dok and Uldaman. Blackrock Depths is not split: see docs/plans/SEASON3_FEW_RUNS_2027-01-01.md. Look again on 20 January with the fuller data: Alcaz Prison (level 60 groups are one level over), Scarlet Monastery Library (15 of 42 over), Dire Maul North's tribute route (6 of the 8 clears it needs), and how many Blackrock Depths runs end before the Emperor | Bot | PR #2189 (Kevin, 2 January 2027: yes). Goes live with the next bot update, acts only once Season 3 is switched on |

## After Dec 17 limit reset (PC session) — added 16 December 2026 (Kevin: "add this to do on roadmao so ehen limit resets you can do them")

Do these from a Claude Code session on Kevin's PC once his limit resets (Thursday 17 December, 5 AM Toronto). Both are store pages that change only when the new text is pasted there; the text is already merged.

- [ ] **S1. GoldCandle on CurseForge (project 1856816): new beta description.** Copy [docs/curseforge/GOLDCANDLE_DESCRIPTION.md](docs/curseforge/GOLDCANDLE_DESCRIPTION.md) (everything below its header comment) into the project's description on authors.curseforge.com, in Kevin's signed-in Chrome. It is a public page: show Kevin the final text and save only on his go. Check the page afterwards.
- [x] **S2. GoldCandle on Google Play: "In beta" section in the store listing.** Dropped: Kevin, 20 December 2026: "the addon is beta not the application". The section is out of Trading-Wow `docs/PLAY_STORE.md` since that day; what is left to paste is S16.

Added 16 December 2026 (Kevin: "everything that needs me that I don't do, add to roadmap for tomorrow"). Check each one live first and skip it if Kevin already did it on the night of 16 December. "Needs Kevin" says what only he can do.

- [x] **S3. Bot redeploy.** (Done many times since; the last one on 31 December 2026.) In `C:\Users\Kev\Desktop\Quebec Gold Bot`: `git checkout main && git pull --ff-only && redeploy-oracle.bat --yes` (main must be pulled first). Makes Battle.net auto-confirm (#1719), the raid voice channel rename fix (#1721) and the members-only gank log page (#1715) live, and, once 10.0.3 is merged, the avoidable damage migration. Check `127.0.0.1:8787/health` on the server afterwards. Needs Kevin: his PC on and the session allowed to run it.
- [x] **S4. Guilded 10.1.0 test and ship, Thursday 17 December after 5 AM (Kevin, 16 December: "release is tommorow AM after limit resets and you do all testing").** A PC session runs [docs/V10_1_0_TEST_AND_SHIP_PLAN.md](docs/V10_1_0_TEST_AND_SHIP_PLAN.md): automatic checks and builds, the in-game checks it can do itself by desktop control, then merge the "Release 10.1.0" PR, S3 redeploy, `gh release create v10.1.0`, `upload-installer.mjs`, `curseforge.mjs`, GoldCandle 0.5.2 on CurseForge, the signed website update; from Duet, tags Cardstead 4.10.1 (Play production) and GoldCandle Android 1.7.0. Needs Kevin: a yes to tick User Install in the Discord Developer Portal; a password or authenticator prompt if Battle.net asks; the raid, group dungeon and PvP checks happen on later nights. (Done 17 December 2026: v10.1.0 published, checked 23 December.)
- [x] **S5. Google Play uploads by hand.** (Overtaken: GoldCandle 1.9.0 and the Guilded app 1.3.1 are live, Trash Pull 1.3.5 is approved and waits for 7 January; checked 1 January 2027.) GoldCandle 1.7.0 (Trading-Wow Actions run 49791163239), Guilded app 1.2.0 build 39 (run 49789403772), Trash Pull 0.12.0 build 21 (run 49789406722). Check first that nothing is already in review for each app. (25 December 2026: Trash Pull no longer needs the file picked by hand once the one-time Google setup is done, [docs/plans/TRASH_PULL_PLAY_UPLOAD.md](docs/plans/TRASH_PULL_PLAY_UPLOAD.md); the same setup could serve the other apps, if Kevin asks.) Needs Kevin: his signed-in Play Console and his go before each send for review.
- [ ] **S6. One Battle.net sign-in on guildedwow.com, after S3.** Linked sign-ins > Add Battle.net; then read the bot log line that says how many characters Blizzard listed and confirmed. Needs Kevin: his own Battle.net sign-in.
- [x] **S7. The 24 kill-card paintings** (done 18 Dec 2026, see above and [docs/CARD_ARTWORK.md](docs/CARD_ARTWORK.md)): Barrow Deeps and its 8 bosses fallen, Onyxia fallen, Hyjal Summit and its 13 bosses fallen, made in Kevin's ChatGPT and added.
- [x] **S8. Play Games sign-in errors.** (Done: sign-in and achievements work on Kevin's phone, 28 December 2026.) Read the bot log on the server from Kevin's PC to find the cause (the code already matches Google's docs, #1721). Needs Kevin: nothing beyond the PC session. (23 Dec: still open; a cloud session cannot reach the server log.)
- [ ] **S9. Avoidable damage probe (G7).** Kevin runs `/guilded probe meter` in a group, after a fight, out of combat (best on the 10.0.3 build) and pastes the `a=` part. A total above 0 means Forever fills type 8. Needs Kevin: the in-game run.
- [ ] **S10. Monetization steps.** How-to with every click: `monetization/kevins-steps-2026-12-16.md` in the project files. (a) Play Console: payments profile bank account Verified, then the 15% service fee enrollment; (b) AdSense: European regulations consent message for guildedwow.com, English and French, Do not consent on; (c) pick a mailbox service and replace his home address in Play Console Account details, before 1 March 2027, when Google Play makes trader contact details public; (d) CurseForge Rewards Program opt-in and payout method. Needs Kevin: his sign-ins; accepting terms, signing up and paying for a mailbox are his.
- [ ] **S11. YouTube Shorts and French posts.** Upload the 6 Guilded Shorts (Google Drive folder "Guilded YouTube Shorts (Dec 16)", also `marketing-2026-12-16/videos/` with .srt captions) using the ChatGPT agent prompt in the "Marketing videos and promotion" thread. The 8 French drafts are in `marketing-2026-12-16/french-push/posts-fr.md`. Needs Kevin: his YouTube sign-in and his OK on each public post.
- [ ] **S12. In game and Discord.** (a) Calendar: an in-game sign-up reaching Discord and back; (b) a real `/gquit` on a second PC (#1469) and the Dungeons-only score there (#1417); (c) move the Guilded bot role above the honor roles (Server settings > Roles); (d) GoldCandle 0.5.2 in-game test (10 checks; PR #1690 merged to main on 16 December on Kevin's "merge everything open", so run the test before any CurseForge upload of 0.5.2 and fix forward if a check fails). Needs Kevin: the game, his second PC and his Discord admin.
- [x] **S13. Five ideas waiting for Kevin's go** (on his Tasks list; since 16 December each is being built in its own thread on a 10.1 branch, PR #1732 shopping list and #1734 Discord status open, merged by their threads when green; shipping waits for Kevin's go): Hardcore death cards and graveyard; alliance raids for small guilds; the bot in DMs and other servers; the raid night shopping list; raid plans as members' Discord status. Needs Kevin: which ones to build first. (Done: all five built and shipped in 10.1.0 on 17 December, see "10.1 — five new features" below; checked 23 December.)
- [ ] **S14. Google Search Console.** Checked 16 December: every domain already carries a `google-site-verification` TXT record, so Domain properties were verified before by some Google account. DNS hosts: guildedwow.com and kcaron.top on Cloudflare, lamoucherie.ca and piedmarinfishing.com on Porkbun (none on Vercel). guildedwow.com and kcaron.top also serve the HTML file `googlefc463a9e1454c920.html` (`site/verification/`, kcaron `public/`), used by the old guilded.kcaron.top property for the change of address. **Keep all of these: removing a record or that file can drop verification.** (1) Open Search Console with the Google account used before and look for the four properties; if they are there, skip to (3). (2) If one is missing: Domain property, and add Google's new TXT record next to the existing one at that domain's DNS host (Cloudflare or Porkbun); or a URL-prefix property with the HTML tag method, Kevin pastes the tag and Claude adds it to that site's code and merges, then Kevin clicks Verify. kcaron.top as a Domain property also covers cardstead.kcaron.top; a URL-prefix https://kcaron.top/ does not. (3) Submit the sitemaps guildedwow.com/sitemap.xml, guildedwow.com/leaderboards/sitemap.xml, guildedwow.com/recruitment/guilds/sitemap.xml, kcaron.top/sitemap.xml, cardstead.kcaron.top/sitemap.xml, www.lamoucherie.ca/sitemap.xml and piedmarinfishing.com/sitemap.xml, then request indexing for guildedwow.com/streamers/ and /fr/streamers/. Needs Kevin: his Google sign-in.
- [x] **S15. AdMob "Rewarded" ad unit for GoldCandle.** Create it in the GoldCandle app in AdMob and give its unit ID, so the opt-in 24-hour no-ads video can go into the next GoldCandle release. Needs Kevin: his AdMob sign-in. (Done: the 24-hour no-ads video is on in GoldCandle release builds, Trading-Wow PR 240, merged 21 December; checked 23 December.)
- [ ] **S16. Play listing text once Remove ads is live.** Paste the updated GoldCandle description that mentions Remove ads (EN and FR, after S2), and Guild Sync's text with Trash Pull and Guilded 0.12.0. Show Kevin each change before saving, and check nothing is already in review. Needs Kevin: his Play Console and his go.
- [ ] **S17. Mark the two test servers.** In the bot's owner console, mark "guilded-fresh-test" and "guilded-fresh-test-2" as test servers, which takes them out of the public guild sitemap, leaderboards and directory. Needs Kevin: his owner sign-in to the console.
- [x] **S18. Guide hub intro (draft PR #1743).** The intro paragraphs for the guide hub (EN and FR) are ready; only the website visual check is red because the hub page is taller. Download the `visual-diff` artifact from #1743's latest "Website visual regression" run, copy the two new `guide` pictures (desktop-1280 and mobile-390, from the Linux runner only) into `visual/baselines/`, commit to the PR, mark it ready and merge when green ([docs/VISUAL_REGRESSION.md](docs/VISUAL_REGRESSION.md)). Needs Kevin: nothing beyond the PC session. (Done: #1743 merged 17 December; checked 23 December.)
- [x] **S19. Retake two outdated install screenshots.** Done 17 December 2026: both files deleted (no page used them); the shot list keeps how to capture them if a page needs them again. `site/assets/guides/install-curseforge-page.png` shows the removed editions and version 9.0.3, and `site/assets/guides/install-store-listing.png` shows the old Store name and old text. No page uses them since 16 December (#1741); retake them from the current CurseForge page and the Microsoft Store listing (Guild Sync Companion), or delete them. Needs Kevin: nothing beyond the PC session, or his OK if a new picture goes on a page.

## GoldCandle prices filled in by the companion — requested 16 December 2026 (Kevin: "should we create a companion for gold candle to automatically fill out AH prices? if yes please do it and add to roadmap remaining items", then "base yourself on Blackthorn's addon to see what we can and should integrate")

Goal: GoldCandle has a posting price for every item before Kevin's first scan, from the GoldCandle app's hourly auction house data, kept per faction. Built into the Guilded companion app (no second app): it already watches the game folder and writes data addons. Nothing posts automatically; Kevin still presses Post.

| # | Item | Where | State |
| --- | --- | --- | --- |
| GP1 | Companion downloads the GoldCandle app's latest prices (`data.kcaron.top`, lowest, market, listed, 7-day average) about every 30 minutes when GoldCandle is installed, for the factions seen on this PC, and writes `Interface\AddOns\GoldCandleData\Prices.lua` (`companion/goldcandle-prices.mjs`) | Companion | Done (PR in review) |
| GP2 | House choice: `/gc market pvp\|normal\|rp\|rppvp [us\|eu\|kr\|tw]` in game (saved, read by the companion after /reload), else the ruleset in this PC's realm names, else US PvP marked as a guess | Addon, companion | Done |
| GP3 | GoldCandle uses them for items with no fresh own scan, in Blackthornes Tradeskills' order: own fresh scan, app, own older scan, Auctionator, TSM; ignored after 14 days; `/gc market` shows house, count and age, `/gc market off\|on` | Addon | Done |
| GP4 | `GoldCandle_API.GetPrice / GetPriceAge / GetPriceSource` for other addons (Blackthornes exposes the same kind of API) | Addon | Done |
| GP5 | Live check from a PC: the companion's log says "GoldCandle prices filled in (US PvP, N items)" and `AddOns\GoldCandleData\Prices.lua` exists (this sandbox cannot reach `data.kcaron.top`, so the real files were never downloaded here) | PC session | Done 17 Dec (PC session: "GoldCandle prices filled in (US pvp, 7676 items)", Prices.lua written; docs/V10_1_0_RELEASE_ACCEPTANCE.md) |
| GP6 | **Kevin's test:** with the companion open and GoldCandle installed, wait for the line above in the companion's activity log, then `/reload` in game and type `/gc market`: it names your house, Horde or Alliance, the item count and the age. Open the auction house Post tab before any scan: items show a price. If the house is wrong: `/gc market normal` (or `rp`, `rppvp`), `/reload`, wait a few minutes, `/reload` again | Kevin, in game | Done 17 Dec by the PC session on Lebowski Banker: `/gc market` "US PvP, Horde, 7676 items, from 2 h ago"; Post scan priced 35 items, filed under PvP - Horde |
| GP7 | Ship in the next companion and GoldCandle release (10.1, on Kevin's go) (the companion build must include `goldcandle-prices.mjs`, already in `companion-app/package.json`) | Release | Shipped in 10.1.0 (17 Dec): companion installer and GoldCandle 0.5.2 Beta on CurseForge |
| GP8 | Possible later, from Blackthornes Tradeskills: share prices between guildmates through Guilded for items nobody scanned lately; ignore a lone listing far under the rest when undercutting; a "sells fast / slow" mark from the app's listed and sold counts | Addon, companion | Merged 23 Dec (#1907): guild prices from guildmates' fresh scans (`/gc market guild off`), lone low listing ignored (`/gc lone off`), sells fast / slowly in tooltips; all out since (bot, GoldCandle 0.8.0, companion 10.4.0) |

## GoldCandle: leveling a profession, backup crafts and a list to buy — requested 25 December 2026 (Kevin: "with a couple options if one craft is not working? and a wuick way to buy everything that is needed at AH with the addon like the tsm sesrch string and buy the proper quantities")

The addon side of the GoldCandle app's profession leveling calculator (item 51 in Trading-Wow [media/ROADMAP.md](https://github.com/kevincaron28/Trading-Wow/blob/main/media/ROADMAP.md), which has the full plan). **Resuming (26 December 2026, Kevin: "do everything you can finish alone fron roadmap"):** GL1 to GL4 are merged (26 December, Kevin: "Merge all four"), after the polish round #1969: GL4 #1971, GL2 #1972, GL1 #1973, GL3 #1975. They are in 0.8.0, public on CurseForge since 27 December. The in-game test (26 December, Highspirits and Holyroller) found five problems, fixed in the "GoldCandle: fixes from the test in game" PR with a guildmate mail label: last names taken for realms (characters saved twice are joined at login), the big button not following Edit post, a half-typed price applied by clicking another row, and Open all covering Prev. To look at in game: the first login after the update, the Open all button's new place, a guildmate's mail. The same PR fixes the two smaller finds: Level up's backup craft count (it took in the next step's crafts) and hover text left behind when a list scrolls or another recipe is selected. Not looked at in that test: a recipe source that changes a route, gold mail from a stranger, the detail panel on Buy and Cancel, French. GL5 is merged (27 December); GL7 (its look in game) and GL8 (the two releases it needs) wait for Kevin's yes, and GL6 for a computer that reaches wago.tools. Today Craft > Level up already plans the cheapest route for your character, **Queue the whole route** queues it, and Shopping > **Buy at the house** searches what is missing.

WoW doesn't let an addon buy by itself, and an addon can't read the clipboard. So the player still pastes the list, clicks once to search it, clicks twice per material (buy, then confirm the final price) and once per recipe or other single listing.

| # | Item | Where | Effort | State |
| --- | --- | --- | --- | --- |
| GL1 | Paste a list: a box that takes the line copied from the app (item, how many, the most to pay each) and makes a shopping list from it, less what your characters already hold. Text it can't read is refused with the reason, never guessed. Today `/gc list` adds one item at a time | Addon | Small to medium | Merged 26 December (#1973): `/gc paste` and Craft > Shopping > Paste a list; lists show and run there. Format GC1 in [docs/GOLDCANDLE_LIST_FORMAT.md](docs/GOLDCANDLE_LIST_FORMAT.md), the same one the app writes. To look at in game: pasting a long line in the box |
| GL2 | Buy the right amounts: a list stops at the number wanted for recipes and gear too (today every single listing under the top price is shown), and a list over the spend limits (200 of an item and 100g a scan unless changed) says so before the first click | Addon | Small | Merged 26 December (#1972): recipes and gear stop at the number wanted (#1969), purchases count as held at once, a listing that is gone hands over to the next cheapest, and a line above the list warns when it is over the limits. To look at in game: a bought item in the mailbox count after a real purchase |
| GL3 | Level up page: two backup crafts per step to swap in, a choice to buy recipes from a vendor, the auction house or whichever is cheaper (today always the cheapest, trainers included), and auction house recipes added to the shopping list | Addon | Medium | Merged 26 December (#1975): click a step for its two backups and what the route costs more, right-click to go back; the page's first line picks where recipes come from; recipes from the auction house join the shopping list. To look at in game: a real route with a swapped step |
| GL4 | Ask before gold from a stranger (F8 in Trading-Wow `media/ROADMAP.md`): Open all leaves mail with gold from someone who isn't your character, a guildmate, a friend or someone you mailed or traded with, collects the rest, then asks per sender. Never blocks; a switch turns it off | Addon | Small | Merged 26 December (#1971). To look at in game: that a player's mail and an auction mail are told apart, and guildmates' names |
| GL5 | New on the auction house: a list in the addon of items seen for sale for the first time (the addon's part of F5 in Trading-Wow `media/ROADMAP.md`; the app has its own part open there too) | Addon and companion | To size after the choices | **Built 27 December (#2030)** (Kevin: "Build 1"): in the Buy tab under the great deals, last 3 days, one click to search. Merged the same day (Kevin: "Fix it and merge", the first price has its own column title). Players see it once GL7 and GL8 are done; an older companion simply shows no list. How it works: [docs/GOLDCANDLE_NEW_ITEMS.md](docs/GOLDCANDLE_NEW_ITEMS.md). Later, with the same data: its own New tab or lines on the Daily page |
| GL6 | Recipe amounts after Blizzard's hotfixes of 8 and 11 December: 217 recipes still held the old reagents (191 reputation recipes and 26 of Alchemy), in GoldCandle and in Guilded's Crafting tab, because the extractor read the build's tables without hotfixes | Addon data | Small | Merged 27 December (#2004): all 217 corrected, the extractor asks for the hotfixes from now on ([docs/RECIPE_REAGENTS.md](docs/RECIPE_REAGENTS.md)). **Next, for a computer that reaches wago.tools** (tried again 27 December: the build session still can't): a full extraction, which also adds the six new recipes of build 71427 and checks the 199 enchants, poisons and tinkers. The exact commands are under "Full extraction, ready to run" in that document. On Kevin's PC only on Kevin's yes and while Kevin isn't playing |
| GL7 | A look at the new items list in the real game, with a build of the addon and of the companion on Kevin's PC: the companion writes the list, names show, one click searches one item, the hover text, French. Press nothing that buys. Steps: "To look at in game" in [docs/GOLDCANDLE_NEW_ITEMS.md](docs/GOLDCANDLE_NEW_ITEMS.md) | Kevin's PC | Small | **Done 31 December**, with 0.9.0 at 27787128: the list was right (5 items, prices as sent), no errors, and the mailbox had no crash and no blocked popup, also in French. What couldn't be tried is GL10 |
| GL8 | The two releases the list needs: a Guilded companion version with `companion/goldcandle-prices.mjs` of #2030, and the next GoldCandle version (0.9.0 beta). The order doesn't matter, but the list shows only with both | Release | Small | **Addon public since 31 December:** 0.9.0 beta, CurseForge file 10781925. The companion's half is out too: Guilded 10.4.0 holds it |

**After GoldCandle 0.9.0 (31 December 2026).** The last game check of 0.9.0 (#2065 at 27787128) found no crash, no blocked popup and the right new items. Left for the version after it:

| # | Item | Where | Effort | State |
| --- | --- | --- | --- | --- |
| GL9 | With a controller, the game's RB hint covers the start of the buttons beside the mail window's tabs: in French the first letter of "Remplir le courrier" was hidden | Addon | Small | **Merged 31 December (#2109)**, for the GoldCandle version after 0.9.0. Both buttons moved clear of the hint. Left: a look in French with a controller |
| GL10 | Two mailbox checks that couldn't be done on 31 December. **A mail filled with items:** closing and reopening the mailbox three times after it must show no "GoldCandle has been blocked" popup. **Reply:** with a name waiting, Reply to another mail must attach nothing | Kevin's PC | Small | **Open.** Items: a character must show "ready" in the Send to list. That needs an item in the bags that belongs to a GoldCandle group, and that group's mail going to another character (Mail tab, Banker; or right-click the name to give it a role). Note the setting and put it back. Reply: one mail from a player in the inbox, one of Kevin's own characters is enough. Sending that mail costs postage, so it needs Kevin's yes. Rows M4, M5 and M7 of the check list, which also has the line that names the blocked function |
| GL11 | Only if GL10 shows the popup with items attached: GoldCandle fills in the name alone and shows which stacks to right-click, so the player attaches them. One click more per stack | Addon | Small to medium | **Not to be built unless GL10 fails**, and then ask Kevin first, because it changes how mailing works |

- **1 January 2027:** "Best per dungeon" on the phone's character page covers the whole season, each wing apart, like the website; it was worked out from the ten newest runs, so it could disagree with the score (draft pull request; the bot first, then a phone build).

## Addon screen polish — requested 23 December 2026 (Kevin: "Go through guilded addon one screen at a time and make sure we polished")

Every page, window and popup of the Guilded addon was drawn from the real code in English and French (57 pictures, `scripts/guilded-preview`) and fixed in seven pull requests of 24 December, stacked in this order: preview pictures, French accents, main window, raid pages, home/character/guild/dungeon pages, crafting/layer/officer/settings pages, separate windows and popups. They go in the next addon version (10.4.0). Merge, version bump and upload wait for Kevin's yes.

To draw the pictures again: `node scripts/guilded-preview/dump.mjs OUT --lang fr`, then `python3 scripts/guilded-preview/render.py OUT OUT` (Python needs Pillow). They are for review only; the CurseForge galleries use real in-game captures.

| # | Item | Effort | State |
| --- | --- | --- | --- |
| SP1 | A look in the real game, English and French, after the pull requests are in a test build: the main window at small and large size, one raid answer, a bid and a council popup, the call for help window, the setup window, and the Options page at its real width | Small | Needs the game |
| SP2 | Screens that live inside the game's own windows, which the preview cannot draw: the Dungeons pane in the group finder, the buttons on the guild calendar, the guild window tab, the minimap button and all tooltips | Small | Needs the game |
| SP3 | Standings as a real table (rank, name in class colour, PR, EP, GP, last raid) like the dungeon board; today it is one block of text | Small to medium | Out with 10.4.0 since 31 December (#1979, merged through #2064) |
| SP4 | Bids and loot council answers on the Loot page as rows with an Award button each, in place of a numbered text list | Medium | Out with 10.4.0 since 31 December (#1985, merged through #2064) |
| SP5 | One French word for a raid core: the addon says "core", "noyau" and "groupe de raid" | Small | Out with 10.4.0 since 31 December (#1978) |
| SP6 | The same check of every screen in German and Spanish: new texts are translated, but only English and French were looked at | Small | Out with 10.4.0 since 31 December (#1978) |
| SP7 | The To invite window as short as its list (it keeps its full height when nobody waits) | Small | Out with 10.4.0 since 31 December (#1978) |
| SP8 | Shaman blue and the blue score colour are hard to read on the navy background; a lighter blue for text only | Small | Out with 10.4.0 since 31 December (#1978) |

## Streamer mode — requested 16 December 2026 (Kevin: "new item from roadmap, a streamer mode in game addon that hides confidential stats in the addon")

Goal: a member who streams or records can turn on one switch and Guilded keeps private details off the screen. It changes only what the addon shows; nothing saved, synced or uploaded changes.

| # | Item | Where | State |
| --- | --- | --- | --- |
| SM1 | One switch, saved per account (`settings.streamerMode`): `/guilded streamer` (on, off, status) and a box in Settings > General > Streaming | Addon | Done (`Modules/StreamerMode.lua`) |
| SM2 | What it hides by default: gold amounts (guild bank gold, gold in chat lines), your Discord name and Discord IDs, the guild's enemy list names and notes (members only, E6), character GUIDs and long account numbers, problem reports (`/guilded diag`, live `[Diagnostic]` lines). Opt-in: your PR and rank in item tooltips. Each part has its own switch (`/guilded streamer hide <part> on\|off`) | Addon | Done: every Guilded chat line is masked in Core.lua's `message`; CompanionLink, GuildBank, EnemyList and Tooltip mask at the source, so windows and tooltips follow |
| SM3 | Copy boxes: a box holding a hidden value draws its text invisible with a hint; Ctrl+A, Ctrl+C still copy it | Addon | Done (Core.lua `showCopyText`) |
| SM4 | A small "streamer mode" line at the top of the screen while on (`/guilded streamer badge on\|off`) | Addon | Done |
| SM5 | Tests (`tests/lua/streamer-mode.test.ts`) and EN/FR/DE/ES text | Addon | Done |
| SM6 | Ship in an addon release after 10.0.3, on Kevin's go; check in game that the line at the top and the masked lines look right | Release | Shipped in 10.1.0 (17 Dec); the in-game look of the top line and masked lines is still to check |
| SM7 | Possible later: GoldCandle (auction prices and your gold) and the companion app follow the same switch | GoldCandle, companion | Merged 23 Dec (#1907): GoldCandle shows *** for your own gold and profit, the companion window hides the Discord name, WoW account names and folder path; out with GoldCandle 0.8.0 and Guilded 10.4.0 |

## 10.1 — five new features (Kevin, 16 December 2026: "restart the five new feature builds and we will release ad 10.1")

Built from GitHub while Kevin's PC sessions wait for the 17 December limit reset. Each item merges to main when its checks are green; 10.1 ships (version bump, zips, redeploy, stores) only on Kevin's go.

- [x] **Raid night shopping list** (`src/services/raid-shopping-list.ts`, PR #1732). Under the raid night check (about 4 h before each planned raid, readiness channel, same officer switch `/lead readiness-raid posts:false`) and in `/readiness`: every signed-up raider the check finds without a flask or food buff, the flask and food that fit their role (tank: Titans and Dirge's chops; healer: Distilled Wisdom and Nightfin Soup; caster: Supreme Power and Runn Tum Tuber; physical: Titans with dumplings or squid), today's lowest buyout on the server's GoldCandle auction house (the house from `/setup`'s GoldCandle screen, US PvP Horde by default) with a link into the GoldCandle app, and up to three guild crafters from the addon's recipe scan. Read only: nothing is bought or sent. Bot only (needs the 10.1 redeploy). **Kevin's test:** with a raid planned within a week, run `/readiness` after a `/guilded consumes` scan in a group where someone has no flask or food: a second box "Raid night shopping list" lists the item, a gold price with "on the AH", a crafter, and "for <name>"; the item name opens GoldCandle on that item.
- [x] **Use Guilded anywhere (user-installable `/guilded`).** Members add Guilded to their own Discord account (Add to My Apps) and run `/guilded profile` or `/guilded runs` in any server, the bot's DMs or a group DM, so the bot reaches people in servers that don't have it. Private by default (only they see it, every server's data); `share:true` posts it for the chat with public data only: nothing while "Hide my profile" is on, runs only from servers that share runs publicly (from the day they started sharing, no test servers), no server names, no board-hidden character, no other party member's name. One global command, not added to every server. Bot only (`src/commands/anywhere.ts`, `src/services/anywhere.ts`, tests/anywhere.test.ts), #1736. **Kevin, before the release:** Discord Developer Portal > Guilded's app > Installation > Installation Contexts: tick **User Install**, keep Guild Install, and under Default Install Settings > User Install keep the `applications.commands` scope; Save. Then the bot's next start registers `/guilded` (a failure is only logged, never blocks the deploy). **Test:** open the Install Link (Installation page) > Add to My Apps; in a DM with any friend type `/guilded profile` (only you see your card), then `/guilded runs share:true` (everyone sees the runs card, public runs only); turn on `/character privacy action:hide` and check `share:true` then answers only you; `/character privacy action:show` after.
- [x] **Alliance raids for small guilds** (`src/services/raid-alliance.ts`, `src/commands/raid-alliance.ts`, docs/RAID_ALLIANCES.md). Two or three guilds share 20 and 40-man raids: officers opt in (`/raid alliance create`, `invite` gives a one-time code for 48 h, `join`, `leave`), the host's Raid Leader shares a raid (`share`), and each partner guild gets a copy of the post in its raid sign-up channel with its own buttons. One sign-up (every guild against the same role caps, under the raid's sign-up lock; full roles waitlist and move up), one attendance record (`attendance`: host members to the raid's own attendance, partners to the alliance's) and one loot ledger (`loot`, `ledger`, `unloot`; a record only, each guild's DKP and EPGP untouched). Test servers ally only with test servers; data deletion removes alliance sign-ups and names. Bot only, migration 20270505150000_raid_alliances (needs the 10.1 redeploy). **Kevin's test:** the 7 steps in docs/RAID_ALLIANCES.md (two servers, a raid with 1 tank cap, sign up from both, cancel, attendance and loot).
- [x] **Raid plans as members' Discord status** (PR #1734). The companion shows the member's next raid (one they answered "I'm in" to, within 24 hours, or a raid under way) on their Discord profile through Rich Presence: "Raiding Hyjal Summit tonight / with Pull Before Ready", with buttons to the guild's public page (when published) and the Guilded site. Bot: `GET`/`POST /api/v1/me/raid-status` (src/services/raid-status.ts, src/mobile-v1/raid-status.ts), officer switch `GuildSettings.raidStatusEnabled` (migration 20270505094500_raid_status). Companion: companion-app/discord-status.cjs, Advanced > Discord status (member switch, and the officer switch for the whole server). On by default (rule 5); test raids and test servers never show. Needs Kevin: the bot redeploy with the migration, then the test in CHANGELOG 10.1. The status reads "Playing" plus the bot application's name from the Discord Developer Portal; rename the application there if that name should read differently.
- [x] **Hardcore death cards, graveyard and longest-alive board.** On a WoW Forever Hardcore realm the addon records the member's own Hardcore characters, the time played the game reports after `/played`, and the death (level, zone, killer from the game's death recap); the companion uploads it; the bot posts a death card (route `hardcore`), `/leaderboard board:graveyard` lists the fallen and `board:survivors` the longest alive. On by default: officers `/bg hardcore` (off, or the channel; else a channel named hardcore or graveyard, else the achievement channel, else notifications), members `/guilded hardcore off` in game. Test members and "Hide my profile" members get no card and stay off both boards; nothing on public pages. Migration `20270506120000_hardcore_deaths`. Kevin's test: on a Hardcore character with Guilded 10.1, type `/guilded hardcore` (says on), `/played`, then let the companion upload and check `/leaderboard board:survivors`; a death (or a throwaway level 1 character) posts the card in Discord within a minute of the next upload.

## Enemy list and gank log — requested 15 December 2026 (Kevin: "add to roadmap have an enemy list and see who ganked guod,attes")

Goal: the guild keeps a list of enemy players, and members can see who ganked which guildmate, where and when.

**Already there:** a call for help carries up to 3 attacker names, seen through target, focus, mouseover and nameplates (no combat log on Forever), and the bot stores them on every call (`GuildHelpCall.attackers`). "Most wanted" on the world PvP board lists enemies seen in 3 or more calls from at least 2 members this week, names only, behind an officer switch (`src/services/world-pvp-extras.ts`). **Limit:** only ganks where someone pressed Call for help have names. A death to an enemy player keeps the zone and time but never the enemy's name (`WorldPvP.lua`: "an enemy player's name is theirs").

| # | Item | Where | State |
| --- | --- | --- | --- |
| E1 | Gank log: every stored call for help as one line, newest first: which guildmate, attacked by whom (the call's attacker names), zone and time, and whether it was cleared. In the world PvP panel (`/bg world-pvp`), the phone map and the guild's members-only website page | Bot, phone app, website | Done: `/bg world`, the phone app's guild map card, and the members-only website page `/me/gank-log` (16 Dec 2026, `src/services/gank-log-web.ts`: last 7 days, up to 50 lines, linked from the Guild tab of `/me/`) |
| E2 | Enemy list: officers keep a list of enemy players with an optional short note (members can suggest a name, an officer adds it). Shown beside the gank log in Discord, the phone app and the website | Bot, phone app, website | Done: `/bg enemy` (suggest, add, remove), list in `/bg world`, the phone app and `/me/gank-log` on the website |
| E3 | Enemy list in game: the list reaches the addon in the standings file the companion downloads (like `GuildedRoleBoards`); a listed name is marked in the call-for-help banner and in the target and nameplate tooltip ("on the guild's enemy list") | Addon, companion, bot | Done (10.1, PR after #1701): `GuildedEnemies` in the standings file, Modules/EnemyList.lua (tooltip, banner, nearby line, `/guilded enemies`). Sound off by default. Needs the addon and companion release |
| E4 | Fill the list from what is seen: an "Add to enemy list" button on a gank log line, and Most wanted names offered for the list | Bot, website | Done: `/bg enemy` name autocomplete offers waiting suggestions, Most wanted and gank log attackers (no button) |
| E5 | Ganks without a call for help: keep the attacker's name on a PvP death (today only zone and time), so the gank log also covers members who died without pressing the button | Addon, bot | Done (10.1): Kevin chose to keep the killer's name (15 Dec 2026). Death recap killing blow, else the one enemy targeting you in the last 6 s (as Spy's Forever port does); deaths join the gank log, killer cleared after 7 days. Needs the addon and companion release |
| E6 | Switches and privacy: ON by default with an officer off switch (rule 5); names only (no class, level or guild, as Most wanted); seen by the guild's own members only, never on public pages; old gank log lines dropped after a set time (like the 30-day world PvP events) | Bot, website | Done: switches `ganklog` and `enemies` in `/bg world-pvp`, names only, members only; lines come from calls for help, kept 7 days |
| E7 | Tests (Lua and bot) and EN/FR text for every new line | All | Done for E1, E2, E4, E6 (`tests/enemy-list.test.ts`, phone map tests) |

## 10.0.0 — shipped 13 December 2026 (Kevin: "hold publishing and just ship version 10.0.0 with everything from roadmap this week")

No 9.7.0: everything merged this week ships together as 10.0.0.

| Item | State |
| --- | --- |
| Damage meter numbers on every run (per-role scoring stage 1, #1664) | Merged 13 Dec; probe checked in game (stat types right), real numbers after a fight still to see |
| Role grades 0-100 and role boards (website Role grades tab, /leaderboard tanks, healers, DPS, grade on the in-game result card): [plan](docs/plans/ROLE_GRADES_2026-12-13.md) | Merged 13 Dec (#1669) |

### Role grades: what is left (Kevin, 13 December 2026: "add whats left to roadmap for grades")

| # | Item | Where | State |
| --- | --- | --- | --- |
| G1 | Real meter numbers after a fight: run a dungeon (or kill mobs) on the 10.0.0 build, check the DPS/HPS line on the result card and `/guilded probe meter` shows sources above 0 | In game | Done: real runs carry the meter, and the live role boards rank seven players on it (read 1 January 2027) |
| G2 | Grade on the Discord run card: the card is drawn at import, before the 15-minute regrade; edit the posted card (or post a short follow-up line) once the run's grades exist | Bot | Done: runs are graded right after import, so the card shows "grade 87" beside each player |
| G3 | Role board inside the addon (Guild stats table or Dungeons page): a small standings field with the guild's top tanks, healers and DPS | Addon, companion, bot | Done: Role grades page in the Guild group (Tanks / Healers / DPS, top 10), `GuildedRoleBoards` in the standings file |
| G4 | Role boards in the phone app (Guild Sync): a Role grades tab beside the dungeon boards, from /leaderboards/roles.json | Phone app | Done: Stats > Dungeons > Role grades (EN/FR) |
| G5 | Grades on the website's run and character pages (each player's grade beside their run, best grade per dungeon on the character page) | Website | Done: role grade table on the character page, Grade column on a graded run page |
| G6 | Peer sharing of meter numbers: a party member without the companion reaches the bot only through a reporter who read the meter; carry the numbers in the peer run sync | Addon, bot | Done: carried run records of addon-only players carry the meter (`ms`/`mt`) |
| G7 | Avoidable damage: Forever's meter has a type 8 (AvoidableDamageTaken) and 9 (Deaths); probe whether Forever fills them, then decide whether avoidable damage becomes part of every role's grade | Addon, bot | Built 16 Dec (10.0.3, not shipped): runs record avoidable damage, a fifth of every role's grade once 20 runs carry it (lower is better); a run with none recorded changes nothing. Needs a 10.0.3 dungeon to confirm Forever fills type 8 |
| G8 | Tune the weights and the 20-player minimum after the first weeks of real grades (like the season-start time targets) | Bot | Looked again 27 Dec: too thin to tune. Only Stratholme Service Gate has 20 tank and healer runs (29 and 28 as listed, fewer once each clear counts once, G15); every other dungeon has 7 or fewer. Tank time weight waits for a compare of full clears only (Kevin's rule). Next look about 10 January, after G15 is live |
| G9 | Explain role grades on the website scoring page, the Discord /help dungeon guide and the addon help line (EN/FR) | Website, bot, addon | Done: website dungeon guide (EN/FR), /help, the addon page intro |
| G10 | Say why a run has no role grade (Kevin, 26 December 2026: finished dungeons "didnt seem to have the role grsding meter prob working"). A role is graded from 20 runs of the same role and dungeon in a season; a healer or tank is one a run, so Sunken Temple (25 public runs) and Blackrock Depths were far below it and nothing said so. Now the result card, the run page, the character page and the role boards say how many runs are missing, or that the game's meter gave no numbers | Bot, website, companion, addon | Merged 26 Dec (PR 1994). Live on the bot; the in-game line is out with 10.4.0 |
| G11 | Two ways a run lost its meter: an unfinished run that came back completed kept no fighting seconds (never graded), and a run whose first reading was missed recorded nothing | Bot, addon | Merged 26 Dec (PR 1994) |
| G12 | Grades sooner for healers and tanks. Kevin picked "Merge, early at 10" (26 December 2026): from 10 runs of the role in the dungeon a run shows an early grade, marked ~ (typical error 10 points, against 7 with 20 runs); it never counts on a role board. Applies to Season 2. Study: /mnt/project-files/guilded-role-grades/ | Bot, website, companion, addon | Merged 26 Dec (PR 1998, after he saw the picture). Live on the bot, and in game with 10.4.0. In the same PR: the in-game card gives grades their own column, because behind the name they were cut off for names longer than about twelve letters |
| G13 | Check on Kevin's PC and in the database how many runs carry the meter by addon version (read-only-checks.md in the same folder) | PC session | Owed |
| G14 | The website lists one dungeon two or three times when party members' addons started their clocks more than 30 seconds apart. Kevin: "Build the fix" (26 December 2026). Same finish (two minutes) and same party is one run, with the fullest report and then the shortest time; read-time only, nothing rewritten in the database | Website | Merged 26 December (#2000, Kevin: "Merge the count fix"). Live and checked on the site 26 December |
| G15 | The grades still count each party member's copy of one clear as a run (G14 fixed the website only), so a dungeon reached its 10 or 20 runs too soon and a player could be compared with their own copy. Copies of one dungeon finishing within two minutes with mostly the same party are graded once, from the copy whose meter covers the most players; every copy gets that grade | Bot | Merged 26 December (#2006); live on the bot |
| G16 | Every dungeon, wing and gate works and is counted. Kevin, 26 December: "make sure every single dungeon is working and functional and counted". All 35 checked from the addon to the grades ([docs/EVERY_DUNGEON_CHECK.md](docs/EVERY_DUNGEON_CHECK.md)); four problems around wings fixed. The Stockade has no real run yet | Addon, bot, website | Merged 27 December (#2010, Kevin: "merge everything"). Left: a bot redeploy; the addon part ships with the next addon version |
| G17 | Role grades show as beta (Kevin, 27 December 2026: "can we maybe start the role grades as beta and say the timmings will be adjusted?"): a beta mark and one line, "Beta: role grades are new. Their timings and weights will be adjusted as more runs come in, so grades can still change." (French beside it), on the website role boards, character and run pages, Discord's role boards, run card grades and /help, the phone app's role grades, and the addon's Role grades page | Website, bot, phone app, addon | Merged 27 December (#2009, Kevin: "merge everything"). Left: a bot redeploy and the next phone build. The addon line goes in the next addon release after 10.4.0 (the 10.4.0 test build is already on his PC); the in-game result card's narrow Grade column stays as it is |
| G18 | Class in the role grades (Kevin, 31 December 2026: "shoukd we take class inti consideration with the role grades", then "build the scoring eith classes"). Tanks and healers are compared with their own class for what depends on it (healing, dispels, interrupts, a tank's share of the damage taken); DPS already were, and now gradually: the class counts from nothing at 10 runs to everything at 20, so a grade no longer jumps at the 20th. Clear time and party deaths stay with the whole role. Paladins and hunters have no interrupt in Forever: the part is left out for them. Only some druids, priests and warlocks have one (talent or pet): it can raise their grade, never lower it. The role boards, character pages, run pages and the phone app say who each grade is compared with (EN/FR). [Rules, sources and run counts](docs/plans/ROLE_GRADES_2026-12-13.md). The dungeon score does not change | Bot, website, phone app | Merged 1 January 2027 (Kevin: "Put them live"), for that morning's bot update, which adds a database column. Checked read-only on the season's runs before: of 8 ranked DPS, 4th and 5th swap places, and so do 6th and 7th. Left: a look at the live boards after the update, Kevin's own yes for the phone app update, and the weights with G8 about 10 January (`npm run grades:class-check`) |

## Marketing plan — 12 December 2026 (Kevin: "do the marketing plan, add all steps to roadmap and start work")

Plan: [Marketing plan: Guilded, GoldCandle and guildedwow.com](https://claude.ai/artifact/H3skY1PK1BncbgwxMyRWeW). Finding: about 4,600 CurseForge downloads, but 15 to 21 phone installs a month per app and 3 to 4 active devices each; fix the path from the addon to the companion, bot, website and phone first, then reach players where they already read. No paid ads. Nothing is posted publicly without Kevin seeing the exact post first. Drafts live in the project files under `marketing/`.

| # | Step | Product | Who | State |
| --- | --- | --- | --- | --- |
| 1 | CurseForge pages for Guilded, Guilded Dungeons, Guilded Duels and GoldCandle: 8 to 10 real screenshots, one GIF, a one-line promise, links to the phone app, bot and boards | Addons | Claude drafts, Kevin saves | Texts live since 23 and 31 December; GoldCandle has 8 pictures. GoldCandle's 0.9.0 text, now in French too, is live since 1 January 2027. Left: a Role grades picture, nine pictures on a private branch |
| 2 | Pitch the November "best WoW Forever addons" roundups (CurseForge blog, Icy Veins, Mobalytics, Gfinity, PC Games, Kami Labs) | Addon | Claude drafts, Kevin sends | Written again for 10.4 on 1 January 2027, ready to send. Kevin sends, from his own mail. Sent already: PC Games and Kami Labs on 12 December (no answer seen), ten video, guide and addon-list makers on 21 December; the one to Gfinity was refused by their mail server. Left: CurseForge blog, Icy Veins, Mobalytics, and Gfinity by its contact form |
| 3 | List the bot on top.gg and discordbotlist.com; App Directory discovery once eligible | Bot | Kevin signs in, Claude fills | Text written for 10.4 on 1 January 2027. Waits for Kevin's sign-in on both sites |
| 4 | Search Console: verify guildedwow.com, submit sitemaps, finish the change of address | Website | Kevin signs in, Claude guides | Domains verified (S14). Left: read the numbers, and which pages are indexed |
| 5 | Weekly raid-night post (30-second clip or Discord raid card plus the board) on Reddit and the Blizzard Forever forum | All | Claude cuts, Kevin posts | First drafts |
| 6 | GoldCandle recaps where gold makers read. Reddit is out (Kevin's account gets auto-banned). Best places, ranked: WoW Economy & TSM Discord #forever (73K members; data talk only, tools go only in #tools-addons, which already has GoldCandle since 9 Dec), weekly recap on X @Kcaronprojects and the Kcaron Projects Facebook Page (first posts 12 Dec), raid-reset data pitches to gold writers (Twisted Voxel, Ten Ton Hammer, LFCarry, Massively OP), Blizzard Forever forum replies once the account can post links. List: `marketing/06-goldcandle-recap-channels.md` | GoldCandle | Claude drafts and posts, Kevin presses Send in Discord | X and Facebook posted 12 Dec; #forever message typed |
| 7 | How-to video of the phone app, cut into three 30-second shorts (roadmap 12 Dec item 4) | Phone app | Claude | Made 16 Dec: three 30-second shorts in English and French with caption files, in the project files `marketing-2026-12-16/videos/`; texts in `final-posts.md` there, posting is S11 |
| 8 | Streamer kit page (board on stream, bot in their Discord) | Addon, bot | Claude builds, Kevin reaches out | Page `/streamers/` (overlays, scenes, logos, bot setup) live on guildedwow.com/streamers/. Left: Kevin picks a streamer; the message is ready |
| 9 | French push: Québec Gold, JudgeHype, Mamytwink, Kami Labs FR, French WoW Discords | All | Claude drafts, Kevin posts | Drafts 16 Dec in the project files `marketing-2026-12-16/french-push/`; 1 January 2027: the three that wait for Kevin (French Discords, French sites, a streamer) are rewritten without "bêta" and for 10.4 |
| 10 | "Get your guild on this board" button on character, guild and raid pages; `?ref=` source tags on outbound links (counted in site visits, `docs/SITE_VISIT_COUNTS.md`); every server on the boards by default under its in-game guild name (13 Dec) | Website | Claude (PR) | Live (#1666) |
| 11 | Play listings: new screenshots after the app polish, a feature graphic per app, keyword pass on title and short description | Phone apps | Claude drafts, Kevin uploads | GoldCandle's nine store texts, brought up to 1.9.0, went to Google's review on 1 January 2027 |
| 12 | Monthly numbers check (installs, active devices, downloads, site visits) | All | Claude | First check mid-January |

**1 January 2027:** every text that is ready to paste, with where it goes, is in Kevin's project files: `handover-2027-01-01/plans-as-text/Ready to paste, GoldCandle and marketing.md`. Each public post is his own yes.

Handoff (12 December 2026): marketing moves to Kevin's separate "Marketing Team" project. The self-contained handoff (accounts, rules, pitches and their status, the weekly GoldCandle recap format, the calendar and what's owed) is `marketing/HANDOFF.md` in the project files.

Targets for mid-January: Guild Sync 100 installs a month and 20 active devices; GoldCandle 100 installs a month; 10 more guilds with addon sync; site visits +50% on the Search Console baseline.

Decisions asked of Kevin: shorten the server approval step (`HOSTED_AUTO_APPROVE_DAYS`, `HOSTED_GUILD_LIMIT`) so an officer can try the full bot the evening they find it; OK each public post as shown; sign in for top.gg, discordbotlist.com and Search Console.

## Historical: Start here — 7 December 2026 (superseded by 14 December above)

Checked against main (2631f7bb) and the live services on 7 December 2026 (17:50 UTC). No pull request is open. The open code work is queued in [docs/AI_HANDOFF.md](docs/AI_HANDOFF.md) "Ready for Claude".

**Live:** bot c9b3dab1 on A1 (7 Dec 17:32 UTC, `--auto-rollback`, dump `~/guilded-recovery/2026-12-07T17-31-39-769Z`). Main is two commits ahead only in `mobile/` (#1520, Trash Pull art and music), so the bot is current. Deploys of the day: a12acbc3 (15:06, 9.6.2, Daily Dungeon Run engine 3, the co-op relay `/api/v1/coop/ws` with the Worker, GoldCandle in Discord #1505), 0daa3942 (15:54, open raids #1510, points ceilings #1511, migration `20270413090000_open_raids`), 7b68d820 (16:25, phone sign-in with a proof #1513), 0251547d (16:36, one account with linked sign-ins #1514, dungeons count 1/4 #1515), c9b3dab1 (17:32, raid sign-ups in the Discord calendar with melee/ranged #1517, My Guilded settings tabs #1518, go-live stream announcements #1519, migration `20270415090000`).

**Published:** 9.6.1 (GitHub v9.6.1, tag f23a18c8, 7 Dec 00:3x UTC; CurseForge approved, site pointers #1504) and 9.6.2 (GitHub v9.6.2 latest, tag 843c51c3, about 13:40 UTC: the companion's Check for updates asks the Microsoft Store, #1495; installer on the server and dl.kcaron.top, site #1507). CurseForge 9.6.2 files 10112559/10112560/10112561 in review.

**Phone app (Guilded, Google Play):** 0.11.0 is live (#1499, #1500, #1501: members, running late, loot tonight, officer tools, PvP, My week, bank, raid widget, real continent maps, engine 3). 0.12.0 (versionCode 24: Remove ads as a one-time Google Play purchase #1503/#1512, sign-in that returns to the app #1513) is in production review and goes live by itself. #1518 (Settings tabs) reaches the phone with the next build. Ad-free model (Kevin, 7 Dec): Ko-fi is tips only; ad-free is the `remove_ads` Play product (CA$3.99). iPhone stays a web app (`guildedwow.com/webapp/`), no Apple fee.

**New and live today:** one Guilded account with Discord, Battle.net or an email link (#1514, `docs/LINKED_SIGN_INS.md`; Resend domain mail.guildedwow.com); go-live posts for Twitch and YouTube (#1519, `docs/STREAM_ANNOUNCEMENTS.md`; Québec Gold has #streams-en-direct with its pinned panel; Kick keys not set); open guild raids with a loot method and a volunteer leader (#1510, #1517); community points rebalance (#1511, #1515); GoldCandle (the renamed Guilded Market addon, #1508; CurseForge project 1856816) with Discord price alerts and My trading (`/craft market`, #1505).

**Trash Pull (standalone game, top.kcaron.trashpull):** merged #1494, #1497, #1498, #1506 (campaign 1-60, co-op dungeons, account progression, raid), #1509 (0.2.0), #1516 (three raids), #1520 (painted sprites, music, sound effects, boss entrance). 0.2.0 is in Google review on the closed test (Alpha, 15 Testers Community testers, 16-day count from 7 Dec; Kevin's last credit). A 0.3.0 build with #1516 and #1520 waits for Kevin's OK. A formal trademark check of the name is still owed before the public listing.

**Store:** 9.6.0.0 (Submission 28) still certifying; the catalog serves 9.5.9.0. Submit only the newest package after it passes.

**Needs Kevin:** a real `/gquit` on a second PC (#1469, #1486) and the Dungeons-only score there (#1417); one real sign-in each with Battle.net and an email link; Kick API keys for stream posts; OK for the Trash Pull 0.3.0 tester build; Partner Center once Submission 28 passes; AdSense review of guildedwow.com about 12 Dec; OK to delete the `.bak-dbrotate` copies (they hold the old database password); the old bot VM 168.138.70.194 after 11 Dec; which Desktop folders to delete.

**Needs code:** (the build-tool advisories that failed `release:prepare`'s audit are fixed in #1521: wrangler 4.171.1, `tar` 8 for electron-builder, `cross-spawn`; the mobile ad tests pass on main) CurseForge 9.6.2 pointer PR once approved (like #1504); auto-confirm characters from Battle.net once the `bnet-forever-profile` log lines show answers; drop the unsigned .exe button once the Store serves the current version; Trash Pull per-track music credits stay in Settings > Credits (CC-BY tracks).

**Needs a real raid or real players:** first raid night 9 December (boss detection, `raid-night-approve-bosses` tasks, open raids with real sign-ups); Season 2 starts 9 Dec 23:00 UTC, then week-one map ids (Blackmaw Hold, Shaper's Terrace); co-op and raid lobbies in Trash Pull with several phones; on-phone `remove_ads` purchase.

## Historical: Start here — 6 December 2026 (superseded by 7 December above)

Checked against main (bbcd9686) and the live services on 6 December 2026 (evening). The full handoff for a new session is [docs/GUILDED_PROJECT_HANDOFF.md](docs/GUILDED_PROJECT_HANDOFF.md). The open code work is queued in [docs/AI_HANDOFF.md](docs/AI_HANDOFF.md) "Ready for Claude". Every owner request from 24 November to 6 December, in every project, is in the table under "Owner requests, 24 November – 6 December 2026" below.

**Live:** bot 1d05e582 on A1 (6 Dec 18:05 UTC, `--auto-rollback`), 9.6.0 with the Daily Dungeon Run v2 bot (#1478) and raid sheet sync (#1475, #1479; service account key in /etc/guilded, waits for an officer's `/core sheet link`); live = main. Raid templates and temporary raid roles (#1456), the officer panel (#1457), Discord native onboarding (#1459) and moving a character to another server (#1460) are live, and so are the Daily Dungeon Run v1 routes (#1466). Phone app 0.9.0 passed Google review and is live on production. GitHub latest v9.6.0; CurseForge 9.6.0 in review; Store Submission 28 certifying, 9.6.0.0 built. guildedwow.com, kcaron.top, cardstead.kcaron.top, kcaron.top/goblin-ledger and dashboard.kcaron.top answer.

**Merged, not released (next: 9.6.0, addon + companion; bump #1472 merged, signature enforcement on from 9.6.0):** native WoW UI polish (#1416, #1424, #1463: Guilded tabs on the guild, Social and character windows, full-name Armory link), the To invite window that scrolls and sits above the action bars (#1467, #1474), a character leaving the guild recorded (#1469), standalone companion sync (#1415), Dungeons-only public score (#1417), companion first run that never waits on a sign-in (#1426), Electron 45.6 (#1343, #1430), and the companion hardening with every switch off: signature enforcement (#1447), fast rollback (#1448), saved file parsed in a worker thread (#1449), old backup folders pruned (#1450), cleanup (#1452), delta download of the installer (#1455). In-game check of 6 Dec passed: the To invite window scrolls with 400 names, search works and it sits above the action bars (#1474); the guild tab opens Guild overview (#1463); profession buttons OK. Still owed: #1469 leave detection needs a real `/gquit`; the Dungeons-only score (#1417) needs a second PC.

**Done since 24 November (verified in code):** Québécois voice (#1284), off-site encrypted backups with nightly heartbeat (#1285, #1362, #1397, #1406), Oracle Pay As You Go and the A1 move (#1384), Season 2 activated (starts 9 Dec 23:00 UTC, 2%/level, #1379), Android app on Google Play (#1306, ads #1329, supporter removes ads on the website #1376, gift codes #1376), raid kill proof and approvals (#1332), roster/bank/auction guards (#1355), foreign-roster guard and clean-up (#1393), guild bank donation opt-out (#1327), Alt rank in Ready to promote and Raider/core roles (#1336, #1338), PvP, milestones and duels from a PC with no sign-in (#1352, #1372), installers pruned to the last 3 on every release, signed releases (#1375, enforcement still off), gated deploy with dump and watchdog (#1397), outside uptime monitor and Goblin heartbeat (#1349, #1412), self-role menus (#1410), ops runbook `docs/IF_KEV_IS_AWAY.md` (#1411), Guilded Duels (#1331), French in tu (#1398), leaderboard and website audit fixes (#1353, #1367, #1373, #1392, #1395, #1409), the 5 December queue (#1418 bot hardening, #1419 sitemap/badge/HSTS, #1420 board polish, #1421 data growth, #1422 phone), AdSense content for guildedwow.com (#1425) and kcaron.top (kcaron #13).

**Not done in code (queued, none blocks 9 December):**
- After the raid freeze: all built and merged 6 Dec with switches off (#1447 signature enforcement, #1448 fast rollback, #1449 worker-thread parsing, #1450 backup pruning, #1451 compat guard limits, #1452 companion cleanup, #1453 `update.sh --auto-rollback`, #1454 typed sign-in code deprecated, not removed: phone 0.8.0 and the CLI companion still use it). Signature enforcement is on in 9.6.0 (#1472); deploys use `--auto-rollback`.
- Phone app: done in code 6 Dec (#1432 audit, #1433 polish, #1434 no banner for supporters, #1435 reset countdowns, #1436 add to calendar, #1437 Today card, #1438 raid recap, #1441 French polish, #1442 calmer header, #1443 tap a character, #1444 Me settings page, #1445 one alerts button, #1446 two guild servers; French by phone language and one eas-cli were already on main). All of it is in 0.9.0, live on Google Play production. Play tab with Alerts moved into Me as Notifications: merged (#1473). Android app links: the Play App Signing SHA-256 is published by the site build (#1464). Signed over-the-air updates need a paid EAS plan and a new store build.
- Daily Dungeon Run (Kevin's game pick, 6 Dec: a survivors-like, original): merged #1465, #1466, #1470 (v1 engine, routes, weekly line) and #1471 (v2 design, `docs/plans/DAILY_DUNGEON_RUN.md` section 8 has the plan); #1468 closed. #1478 (engine v2 and bot v2) merged and live 6 Dec. The phone game (phone 0.10.0) is PR #1480. Next: merge it, then a store build of the phone app.
- Supporter removes ads: done in code everywhere (phone #1434, Cardstead pokeflip #104, Goblin Ledger Trading-Wow #93, kcaron.top kcaron #14, Ko-fi payments in the bot #1440, live). Done: the Ko-fi verification token is set on the bot (https://guildedwow.com/api/v1/kofi-webhook answers 401 to a wrong token); `remove_ads` is active at CA$3.99 one-time in Cardstead and Goblin Ledger (English and French names); Cardstead 4.9.0 (40900) and Goblin Ledger 1.4.0 (10400) are on Play internal testing only; the merchant account is set up. Left: production rollouts of both apps, Goblin Ledger's public v1.4.0 tag (a `v*` tag publishes a public GitHub release and update.json for sideload users), on-phone purchase checks; Kevin: `KCARON_SUPPORTER_SECRET` on kcaron.top, a payout bank method, the 15% service fee enrollment.
- Goblin Ledger signed updates: in code (Trading-Wow #93), off until Kevin makes a key with `node scripts/sign-update.mjs keygen` and lists the public key (`docs/SIGNED_UPDATES.md`).
- Website: drop the "Direct .exe (unsigned)" button and GitHub zips from `site/pages/download.md` once the Store serves the current version.
- Cardstead: Android push (Firebase); retailer back-in-stock email parsing (needs the drops@ mailbox).
- Larger items: raid templates (#1456), officer panel (#1457), Discord onboarding (#1459) and character transfer (#1460) are merged and live (above); splitting large files merged (#1458); companion delta updates merged (#1455, switch off).
- Raid launch: `docs/RAID_LAUNCH_CHECKLIST_2026-12-09.md` steps 1-2 are done (Season 2 was activated 5 Dec); only the map-id check and the raid kill approvals remain.

**Needs Kevin (sign-ins, keys, decisions):** Store 9.5.14.0 once Submission 28 clears (Partner Center sign-in); AdSense reviews (guildedwow.com about 12 Dec after resubmitting its sitemap, kcaron.top in a few days); facts for PiedMarinFishing #4, La-Moucherie #8 and amelie-site #6; Play payout bank method and the 15% service fee enrollment; `KCARON_SUPPORTER_SECRET` on kcaron.top; `recovery.private.pem` second copy; item preview webhooks per server; Manage Nicknames in two servers and `/setup start` in K Caron Projects; Workers Paid confirmation; Google certified consent message; Play trader status; Cardstead: Resend sign-up, `CARDSTEAD_URL` secrets, Supabase Site URL, Play Console URLs, eBay production keys and the Amazon Associates tag on Pages, the drops@ mailbox, migration 011; Goblin Ledger: November recap post, production publish after Google answers (~12 Dec); dashboard password; 12 of 14 guide screenshots; which Desktop folders to delete (old release and Store folders).

**Needs a real client or real players:** raid boss detection and approvals on 9 December (scheduled tasks ready), Blackmaw Hold and Shaper's Terrace map ids (week one of Season 2), a real `/gquit` for #1469, the Dungeons-only score (#1417) on a second PC, purchases of `remove_ads` on a phone, a real `/gpromote` paste, invite copy box, two-player tests, battleground board with real matches, in-game checks for 9.5.9 to 9.5.14.

## Owner requests, 24 November – 6 December 2026 (every project, checked 6 December against each repo's main)

| Request | Where it is |
|---|---|
| **Guilded** | |
| Finish everything, roadmap complete (24 Nov, 4–5 Dec) | This section and "Start here — 6 December". |
| Guilded phone app: tester update and upgrade ideas, published on Play, ads, AdMob consent | Done: on Play (#1306), 0.8.0 with AdMob and consent (#1329), raid alerts (#1377), help channel (#1396, reaches players with the next Play build). Kevin: Google certified consent message, trader status. |
| Phone app as a guildmate would use it: missing features, grouping, scrolling, polish, art; a 5-minute game for mornings and raid breaks, maybe a card game (6 Dec) | In progress: worker phone-polish (audit doc, polish PRs, game options). Kevin picks the game. |
| Website app links go to the Store, no direct download (26 Nov) | Partly: Android goes to Google Play, Windows is Store-first. The unsigned .exe button and GitHub zips are still on the download page. |
| Cloudflare Workers at 88% (25 Nov) | Done: companion poll backoff (#1300), static pages (#1335). Kevin confirms Workers Paid. |
| Guild bank donations can stay anonymous (30 Nov) | Done (#1327). |
| New members in the Alt rank, raider and core roles, officers in Discord (2 Dec) | Done (#1336, #1338). |
| PvP kills and deaths on leaderboards, every module syncs (3 Dec) | Done (#1348, #1350–#1352, `docs/plans/E2E_SYNC_CHECK_2026-12-03.md`). The battleground board needs real matches. |
| Full audit of every project with competitor research (2–3 Dec) | Mostly done (#1392–#1426 and the Goblin/Cardstead fixes). Left: the after-freeze list above. |
| Review the Guilded app: missing features (3–4 Dec) | Partly: raid push, pull-to-refresh, help channel, role counts built; the rest is in the phone list above. |
| Delete old installers, keep the last 3, automatic (3 Dec) | Done on the server every release; R2 was pruned by hand on 5 Dec. |
| PCs without a Discord sign-in count PvP and milestones (4 Dec) | Done (#1372). |
| Small X to close ads (4 Dec) | Decided: no X; supporters remove ads. Done on guildedwow.com (#1376); not yet in the phone app, Goblin Ledger, Cardstead, kcaron.top. |
| Supporter codes for guildmates and raffles (4 Dec) | Done: gift codes (#1376). |
| Is dungeon scoring the best it can be (4 Dec) | Done: 2%/level and endgame targets (#1379); week-one check of boss lists. |
| Move the bot to the A1 server (4 Dec) | Done (#1384). Delete the old VM after 11 Dec. |
| Releases 9.5.12, 9.5.13, 9.5.14 (4–5 Dec) | Published. Store 9.5.14.0 waits on Submission 28. |
| Duels addon on CurseForge (4 Dec) | Done (project 1849264). |
| Foreign roster rows, deploy and clean (5 Dec) | Done (#1393, 159 rows removed with CSV backups). |
| Season 2 and every audit item overnight (5 Dec) | Season 2 activated; the 5 Dec queue merged (#1418–#1422). |
| In-game test and native WoW UI polish (5 Dec) | Merged (#1416, #1424), Social tab checked in game; rechecked 6 Dec (#1463 guild tab fix) and released in 9.6.0. |
| AdSense "low value content" on guildedwow.com and the other sites (5 Dec) | Content live on guildedwow.com and kcaron.top; three client sites wait for Kevin's facts; Kevin requests the reviews. |
| Companion first sign-in friction (5 Dec) | Done (#1426), released in 9.6.0. |
| Owner dashboard online with email and password, revenue updating, plan limits (4–5 Dec) | Done: dashboard.kcaron.top (separate repo `Desktop\owner-dashboard`). Kevin sets the password. |
| PDF reports (guild feedback, production, ASO score) applied to the other apps (27 Nov) | Partly: listing, feedback and testing fixes made in the phone app, Goblin Ledger and Cardstead; each PDF recommendation is not ticked off one by one. |
| **Cardstead** | |
| Total redesign around portfolio and price check, a page with every series and price (24 Nov) | Done (pokeflip #67, sets and prices pages). |
| Accurate prices and retail drops, big-chain scrapers, Amazon associate links (24 Nov) | Partly: Shopify shop checker every 2 minutes, Drops page, associate tag in code. Amazon, Pokémon Center, Walmart and Best Buy are not scraped on purpose (bot walls, terms; `docs/CANADA-STOCK-ALERTS.md`). Kevin: Associates application and tag. |
| Best stock alerts, a dedicated email (24 Nov) | Partly: Discord #coming-drops, web push price alerts. Left: drops@ mailbox and email parsing, Android push. |
| Drop the scanner and collection (25 Nov) | Done (#67). |
| eBay live prices, eBay not working (25–26 Nov) | Code done (#68, #71); needs eBay production keys on Pages. |
| More pack and item pictures (26 Nov) | Done (#72). |
| Value for every card, Watchlist, set completion (26 Nov) | Done (#75). |
| Cardstead Discord and logos (25 Nov) | Done (#65, #66, #69, #70). |
| Move to cardstead.kcaron.top, price alert setting, Resend (27 Nov, 5 Dec) | Move and alerts done (#91, #93, #99, #100); Resend and secrets are Kevin's. |
| **Goblin Ledger** | |
| Daily, weekly and monthly recaps with Bloomberg-style charts, English names with links, Play link, less crowded (26–27 Nov) | Done in code (#63, #65, #68, #75, #92); links turn on with the repo variables; November monthly recap needs a manual post. |
| Self-rebalancing indexes rebuilt from day one (26 Nov) | Done (#66, #67). |
| Missing prices recovered, every item every hour, the collector never stalls (2–3 Dec) | Done as far as code can: gap recovery (#81), stall alert (#79), heartbeat (#92), rescale (#85), outside monitor (#1412). |
| Every price shown as Goblin Ledger data, no TSM credits (2 Dec) | Done (#80, #81). |
| Web app audit and polish, 1.2.0, Play production (30 Nov – 5 Dec) | Done; production access applied 5 Dec, Google answers in about a week. |
| The daily digest replaces yesterday's post (4 Dec) | Cancelled by Kevin (6 Dec): a new post each day stays. |
| One gold-making category in the Québec Gold Discord (26 Nov) | Done (Kevin, 6 Dec). |
| **kcaron.top and art** | |
| Total redesign of kcaron.top, one page per product with screenshots and guides (27 Nov) | Done (kcaron #5, #11–#13); Goblin Ledger lives at kcaron.top/goblin-ledger, not a domain of its own. 12 of 14 guide screenshots owed. |
| Art, graphics and emojis; Québec Gold server emojis (WoW, Trailer Park Boys, Tarantino, Québec cult classics) (24 Nov) | Partly: 23 Québec Gold emojis uploaded 24 Nov, emblems and app icons done (#1293, #1295, #1303); no record of the Trailer Park Boys or Tarantino sets. |
| **Other** | |
| TSM flipping setup in a new profile (26 Nov) | Done in game on 26 Nov (Flipping profile); nothing in git. |
| Clean the Desktop of unused files (2 Dec) | Not done: old release and Store folders are still there; needs Kevin's OK on what to delete. |

## Historical: Start here — 5 December 2026 (superseded by 6 December above)

Checked against the code on main (be2dd286) and the live services on 5 December 2026, not from notes. Every item of the older "Start here" lists, "Carried over" and the 2–3 December audits was checked. The open code work is queued in [docs/AI_HANDOFF.md](docs/AI_HANDOFF.md) "Ready for Claude".

**Live (checked 5 Dec, 12:45 UTC):** bot 9.5.14 on A1 (cbe44b4e), database ok, last off-site backup 03:42 UTC; GitHub latest v9.5.14; guildedwow.com, kcaron.top, cardstead.kcaron.top, kcaron.top/goblin-ledger and dashboard.kcaron.top answer; Goblin Ledger collector publishes its heartbeat; Trading-Wow latest v1.2.0. CurseForge 9.5.14 in review; Store Submission 28 certifying, 9.5.14.0 built.

**Done since 24 November (verified in code):** Québécois voice (#1284), off-site encrypted backups with nightly heartbeat (#1285, #1362, #1397, #1406), Oracle Pay As You Go and the A1 move, Season 2 activated (starts 9 Dec 23:00 UTC), Android app on Google Play (#1306, ads #1329, supporter removes ads #1376), raid kill proof and approvals (#1332), roster/bank/auction guards (#1355), signed releases (#1375, enforcement still off), gated deploy with dump and watchdog (#1397), outside uptime monitor and Goblin heartbeat (#1349, #1412), self-role menus (#1410), ops runbook `docs/IF_KEV_IS_AWAY.md` (#1411), Guilded Duels (#1331), French in tu (#1398), leaderboard and website audit fixes (#1353, #1367, #1373, #1392, #1395, #1409).

**Not done in code (queued in AI_HANDOFF, none blocks 9 December):**
- Release-signature enforcement and a faster companion rollback (after the raid freeze).
- Bot hardening: bounded dungeon import history, a `DungeonRun(guildId, createdAt)` index, pruning duels and bank lines, long polls ended at shutdown, overlap guards on the PUG and poll sweeps, ref-less ledger lines, a per-device cap on reported characters, retire the typed sign-in code, an honest outer error text, card retry for instant replies, bid/close tests on real Postgres, automatic rollback in `update.sh`.
- Client: saved file parsed off the main thread, old addon backup folders pruned, compat guard for limits and enums, other addons' sends counted in the budget, companion cleanup (duplicate Store import, dead `addonDownloadUrl`, `X-Curse-Project-ID`), "what is sent" on first run.
- Leaderboards and site: "1 report" mark on records, reached-60 dates, empty PvP/duel cards folded, "Map N" names, sitemap with dungeons and characters, Play badge hosted locally, HSTS includeSubDomains.
- Phone: roster and role counts on every raid, ages 13–15 treated as under the age of consent for ads, signed over-the-air updates, one eas-cli version.
- Larger, deliberately later: companion delta updates (T2), moving a character to another server (T8C), officer panel, Discord native onboarding, raid templates and temporary raid roles, splitting large files.
- Cardstead: read every product page per shop (not just 250), `npm run check` in the release job, eBay and subscription caps. Goblin Ledger: signed update bundles (Q1).

**Needs Kevin (sign-ins, keys, decisions):** Store 9.5.14.0 once Submission 28 clears (Partner Center sign-in); `recovery.private.pem` second copy; item preview webhooks per server; Manage Nicknames in two servers and `/setup start` in K Caron Projects; Workers Paid confirmation; Google certified consent message; Play trader status check (line "not a trader" below is from 8 Nov); Cardstead Resend and `CARDSTEAD_URL` secrets; Goblin Ledger November recap post; set the dashboard password (one-time link); 12 of 14 guide screenshots.

**Needs a real client or real players:** raid boss detection and approvals on 9 December, Blackmaw Hold and Shaper's Terrace map ids (week one of Season 2), a real `/gpromote` paste, invite copy box, two-player tests, in-game checks for 9.5.9 to 9.5.14.

## Historical: Start here — 24 November 2026 (superseded by 5 December above)

**State (24 November 2026):** 9.5.6 is published everywhere: GitHub latest (tag 9d017fec), the website download and installer (server and R2), the bot, and CurseForge (9.5.2 to 9.5.6 approved; the website points at 9.5.6, files 9783644/9783645). Store: 9.5.0.0 in certification (Submission 24); 9.5.1 to 9.5.6 changed only the companion's version number, so nothing new was submitted. Phone app 0.5.1 (version code 12) is in Google review for the closed test; its FCM push key is saved in Expo.

**Every owner request of 22–24 November is done on main** (releases 9.5.1 to 9.5.6):
- Promotions and invites: X on the Ready to promote alert, copyable /ginvite, /gpromote and /gdemote on WoW Forever (#1263, #1268).
- Crafting reagents for 2502 recipes, with bag counts (#1267, #1278).
- Lighter saved file: no dungeon death points or traced maps (#1275), a 300-run cap (#1274), tombstones so dropped runs never come back as waiting (#1287).
- The in-game polish and navigation audit (docs/plans/IN_GAME_AUDIT_2026-11-23.md), fixed in 9.5.4 and 9.5.5 and checked on the owner's client before release (#1278, #1281).
- The limitations audit (C:\Users\Kev\Desktop\LIMITATIONS_AUDIT_2026-11-23.md): off-site encrypted backups to R2 (#1285) and a CI-built bot package (#1286), both merged, deployed and installed.
- 23 Nov outage (21:26–23:05 UTC, companion uploads and standings): caused by a wrangler pages command run from this folder that created a Worker holding Guilded's routes. Fixed by deleting it and redeploying the routes. Rule: run Cloudflare Pages commands only from the project's own folder.

**Waiting for the owner (keys, sign-ins and decisions only):**
- Québécois voice with real sacres and Slap Shot nods: PR #1284 (OK or changes).
- Off-site backups: one Cloudflare R2 API token (Object Read & Write on `guilded-backups` and `goblin-ledger-data`) into `/etc/guilded-backup.env` on the bot server. Then Claude runs the first backup and restore test and enables the timers (docs/OFFSITE_BACKUPS.md).
- Copy `recovery.private.pem` from `Documents\guilded-backup-keys` to a USB stick and a password manager.
- Oracle Pay As You Go with a $1 budget alert (postponed by the owner on 23 Nov). The A1 retry loop runs until the PC restarts.
- Item previews in the Blizzard-linked channel: need a webhook and `ITEM_PREVIEW_SECRET` per server (docs/ITEM_PREVIEWS.md).
- Season 2: `/guilded-season season2-review` then `season2-activate` on 5–7 Dec; one run each in Krol'dok, Alcaz, Blackmaw and Shaper's Terrace before 9 Dec.
- Manage Nicknames for the bot in the two servers listed by `/setup status`; finish `/setup start` in K Caron Projects.

**Real-client checks still owed (need a situation, not a click):**
- A real `/gpromote` paste when a member qualifies (nobody did on 23 Nov).
- Raid boss detection (raids open 9 December).
- Season 2 dungeon routes once the real boss ids are known.
- Invite copy box on a real request; the two-player tests from 9.4.5.

**Other projects (status 24 Nov):**
- Cardstead (`Desktop\pokeflip-studio`): pack value, alerts with MSRP/value verdict, Québec stores, store comparison, eBay watchlist (off until eBay approves the developer account), Drop Assist with Amazon auto-checkout behind hard limits, the simplified 5-tab app with price graphs, French everywhere, and daily price refresh, all merged and live; Vercel is now linked to GitHub. Waiting: eBay developer approval and keys, Resend SMTP key into Supabase (docs/AUTH-EMAIL-SMTP.md), Cloudflare Pages cut-over (cardstead.pages.dev is live; docs/CLOUDFLARE-MOVE.md), Google Play closed-test review.
- Goblin Ledger (`Desktop\wow-trading`): 1.0.0 tagged and in Play review; Market start tab and weekly recap merged; Play bundle now built in CI. Collector installed on the Guilded-DB VM and waiting for its keys in `/etc/goblin-ledger/collector.env` (Battle.net client id and secret, GitHub token, R2 token); then enable the timer and set `COLLECTOR_ON_VM=true`. R2 bucket `goblin-ledger-data` ready (CORS set); `data.kcaron.top` custom domain and cache rule need a Cloudflare dashboard sign-in.
- eBay shop: username holoboreal, no returns, $3 Lettermail / $15 tracked policies, identity and templates in `Desktop\ebay-shop`. Payouts are set by the owner on the first listing.

## Historical: Start here — 21 November 2026 (superseded by 24 November above)

**State (21 November 2026, about 12:00 UTC):** 9.4.7 is published (GitHub latest, website and R2 installer, CurseForge 9727952/9727953 approved, bot live). Store: 9.4.6.0 live, 9.4.7.0 (Submission 23) in certification. Production database: self-hosted PostgreSQL 18 on the free Guilded-DB VM since 20 Nov 23:27 UTC (queries ~2 ms).

**Every owner request of 19–21 November is done on main**, checked against the transcript (about 110 messages): links and names (#1138–#1140, #1155, #1157), group levels (#1142, #1171), podium and weekly recap cards (#1143, #1144), data-loss fixes (9.4.2, #1147–#1151), promotion cards per rank (#1158, #1161, #1174), Krol'dok band 40–44 (#1173), Krol'dok/Alcaz recovery (nothing left), French voice: vous, Québécois, Québec voice in duels, race to 60 and the addon (#1170, #1172, #1180, #1206, #1211), first-time setup, dungeon names, crafting polish (#1175, #1176, #1185, #1187, #1188), alts (#1177), Armory roster (#1178), exact character ids always on (#1183, #1186, #1189, #1210), layer swap and call for help (#1194), duel card and stats (#1197, #1200), podium background (#1199), WoW portraits (#1192, #1198), record card (#1207), the 1.60.1 realm hotfix and guild data repair (#1202, #1219), world PvP kills with names and the kills/deaths map (#1216, #1220), standings speed (#1217, #1222), upload speed (#1209), board shrink on by default (#1225), bot fix round (#1226), Discord polish (#1212).

**Fixed 21 Nov:** the daily recap of 20 Nov went out as text because the card renderer was busy; every card post now retries before falling back to text (#1231). The uptime alarm was false since 19 Nov (leaderboards title changed, #1230).

**Still open, Claude can do:**
- Oracle A1 bot move: "keep retrying" (owner, 20 Nov) stopped after the database move; resume retries every 20–30 min or drop it (the database move already gave the speed).
- Character id coverage report (`scripts/character-id-coverage.ts`) now that uploads flow again.
- `GUILDED_ORIGIN_TOKEN` verification on the bot and the Worker (S1).
- Backup size check; R2.7 visual regression in CI (plan in `docs/plans/VISUAL_REGRESSION.md`); T2 delta updates.
- About 30 rarer English-only addon chat lines; the safe proposals in the Discord polish report; `site/pages/mobile.md` still says "Coming soon on Google Play".
- Item previews and crafter offers are still off by default, against the 21 Nov rule (features ON by default, no opt-in): turn them on.

**Owner or real-client only:**
- In game on 9.4.7: one "Guild data repaired" line, runs upload, officer windows after a drag, an open-world kill with a name, no blocked-action popup, the smaller Dungeons board (`docs/V9_4_7_RELEASE_ACCEPTANCE.md`).
- Two-player tests: On my way and layer join, duel stats, Layer help.
- Manage Nicknames for the bot in High Guard and The Beard; finish `/setup start` in K Caron Projects and The Beard.
- Season 2: `/guilded-season season2-review` then `season2-activate` on 5–7 Dec; one run each in Krol'dok, Alcaz, Blackmaw and Shaper's Terrace before 9 Dec.
- T2 release signing key custody; polish picks (OQLF spacing, embed palette, ™); A1 fallback if Oracle never has capacity (Pay As You Go or a small paid VM); Cloudflare analytics check; link-guide screenshots; Google Play closed-test steps.

## 9.4 — owner list of 19 November 2026

Plan, analysis and build order: [docs/plans/V9_4_PLAN.md](docs/plans/V9_4_PLAN.md). Twelve tracks: timeouts and sync health (T1), companion auto-update upgrades (T2), clear and short Discord messages (T3), the recap card and repeated information (T4), world PvP in Discord and on the website (T5), recipes by category (T6), the in-game crafting window (T7), character management on My Guilded (T8), an armory character card (T9), the do-not-invite blacklist (T10), ads (T11), and the Guilded and Guilded Dungeons sync review (T12). Owner decisions are listed in each track.

## Owner requests, 16 November 2026

Every request of 16 November, with its PR and status, is in "Start here — 16 November 2026" below. These two keep their real-client checks:

- **(a) Secret achievements** — hidden until earned (mystery entry "???" and "+N secret" in counts on Discord, website, app and addon; normal with a "Secret" tag once earned). First one: killed by the Son of Arugal (NPC 2529), this PR. More secrets later are one line in the addon's `KILLED_BY` table plus one catalogue row. Needs a companion release (new `secret` milestone kind) and the addon.
- **(b) Guild promotions rework (PR #1024).** Auto-promote follows the bot's rule only (`GuildedPromotion.ready`, matched by rank name); no timer: officers get a small "N ready to promote" alert, a Ready to promote panel and one click per member ("Promote next (N left)"); the Alt rank is never promoted into or out of; the bot announces promotions in the officer log only (when a roster upload shows a rank moving up). Real-client checks owed: one-click promote on Forever, no blocked-action popup, the officer-log line after the next upload.

## Historical: Start here — 19 November 2026 (superseded by 21 November above)

**State (19 November 2026, about 23:30 UTC, checked against `origin/main` 780a88bb):**
- **Published:** 9.4.0 (#1129), then 9.4.1 (#1145, published in #1146). GitHub v9.4.1 is latest, the website installer is swapped, CurseForge 9707178/9707179 is in review, the bot runs 9.4.1. Store: 9.4.0.0 is live (Submission 17); 9.4.1.0 is in certification (Submission 18). Check each provider live before claiming status.
- **9.4.2 (shipped, now superseded by 9.4.3):** the data-loss audit fixes (`docs/plans/DATA_LOSS_AUDIT_2026-11-19.md`). Merged: companion #1147. Open: bot #1149, addon #1148 and #1151. The bot part goes live on merge. Only the coordinator bumps the version.
- **Merged on 19 November and already live on the bot:** #1134 promotion panel, #1135 faction invites and site factions, #1136 do-not-invite wording and Undo, #1137 `/guilded verify` removed, #1138 DM link duplicate rows, #1139 run report merge (plus a 45-row backfill), #1140 doubled first names, #1141 and #1142 run summary fields, #1143 podium and weekly recap cards, #1144 painted emblems, #1150 Store line. The whole 9.4 list (#1114–#1133) is in the table below.
- **Phone app:** 0.5.0 is in Google review on the closed test track (Alpha); 0.4.1 is live there.
- **Goldline** (WoW Forever auction-house charts) is a separate project, `Desktop\wow-trading`, not tracked here.

### Owner request, 19 November 2026: "make sure we are finished everything, all items on the roadmap"

Every open item was checked against main. Result: nothing from the 9.4 list or the 16 November list is half-built on main except the items marked "open" below.

**Done on main (with PR):**
- 9.4 tracks T1–T10 and T12: see the table in [docs/plans/V9_4_PLAN.md](docs/plans/V9_4_PLAN.md) (status table at the top).
- Worker W1–W4 (#1031). SEO3 (#1071), SEO4 (#1072), S7 (#1069). R1.7: the Cloudflare beacon token is committed in `site/analytics.json` (#1040).
- Sync and upload speed work: #1070, #1079, #1080, #1081, #1082, #1083, #1116, #1122.
- Compatibility policy (#1025), single-witness run ranking (#872), Season 2 dates and routes (#1019, #1021).

**Still open, code (Claude can do these):**
- **In progress (claude/roadmap-open-items):** SEO3, SEO4, R2.6, R2.7, S7 follow-ups. Main already has the first pass of SEO3, SEO4 and S7 (PRs above); R2.6 (mobile app page) and R2.7 (visual regression in CI) are not on main yet.
- **T1.5 "answer first, work after":** built: the apply of an upload is answered after a 2.5 s grace as "received, applying", applies never overlap per guild, failures are logged, told and retried, and a PREVIEWED import left by a restart is applied again when the companion resends it.
- **T2 rollback and delta updates:** not built. Release signing waits for an owner decision (where the private key is kept).
- **T8C (move a character to another Discord server):** deliberately later, after Make main and Unlink have run in production.
- **T9 Blizzard character pictures:** blocked until Blizzard's Forever profile API opens (`scripts/probe-forever-profile-api.ts`); our own character card is live.
- **Item previews and crafter offers:** built, off by default, never accepted on a real server.
- **Backup size check** (15 MB on 9 November, before #679) and **monetization groundwork** ("Later: monetization"): not started, not a priority.

**Owner or real-client only:**
- Real-client checks for 9.4.1 and 9.4.2: the promote panel and `/guilded promote test`, dungeon card guilds and levels, the crafting window, the Layer button. Also the older carried checks: member ledger sync, duels with several clients, G6–G10 dungeon and French-client checks, Layer invite accept, crafter claim, call for help, combat behaviour.
- T11 ads: the AdSense script loads on the website, but Google is not filling the slots yet (Google side). App ads and the Play trader status are the owner's decision.
- Google Play: 0.5.0 in review; the 12-tester, 14-day closed test; Firebase and `EXPO_TOKEN` are the owner's.
- Store: 9.4.1.0 certification, then 9.4.2.0 (submit with every companion release).

### Owner to-dos (19 November 2026)

- **Season 2 activation, 5–7 December:** run `/guilded-season season2-review`, then `season2-activate`. Season 2 begins 9 December 15:00 Pacific.
- **In-game checks for 9.4.1 and 9.4.2:** the promote panel and `/guilded promote test`, dungeon card guilds and levels, the crafting window, the Layer button (`docs/V9_4_1_RELEASE_ACCEPTANCE.md`).
- **Season 2 map ids** before 9 December: one run each in Krol'dok, Alcaz, Blackmaw and Shaper's Terrace.
- **Cloudflare analytics token (R1.7):** a token is committed in `site/analytics.json` (#1040). Verify in the Cloudflare dashboard that visits arrive; if not, replace the token.
- **`GUILDED_ORIGIN_TOKEN`:** no document records that it was set on the bot and the Worker, or that the Caddyfile was copied. Verify; until then the real-client-IP protection (S1) is inactive.

Everything not listed above (Google Play steps, the CurseForge description paste, the Store submissions) is in the older to-do lists below and unchanged.

## Historical: Start here — 16 November 2026 (superseded by the section above)

**State:** 9.3.5 is released (GitHub, website, CurseForge). Everything below marked "merged" is on `main` and ships as **9.3.6**. Only the coordinator bumps the version. Check each provider live before claiming status.

### Owner requests, 16 November 2026, and where each one is

Merged (on main, ships in 9.3.6):
- **French dungeon names** from the Forever client, and the addon matches dungeons by instance id (#1016).
- **Discord audit of Québec Gold.** Done live: `#guilded-annonces` is read-only except for Maître de guilde and Officier; craft channels follow the WoW category; the rules panel role names are fixed; 82 stale bot messages were removed (a copy is saved); the raid pin's automatic-dates line is gone; a `#choix-de-jeu` reminder is posted. Code text fixes: #1017. Owner decisions: keep unused channels; FlaviBot, Chaman and Grand Templier admin is intended; members without a game role are those who have not picked one.
- **Security queue S1, S4, S5, S6, S8** (#1015). S1 only takes effect once `GUILDED_ORIGIN_TOKEN` is set on the bot and Worker W1 is deployed. The Caddyfile must be copied to the server on deploy.
- **Hide my profile** opt-out: `/character privacy` and a switch on `/me` (#1018).
- **Race to 60** shows only current guild members (#1020).
- **Season 2 starts 9 December 2026, 15:00 Pacific**, with the raid launch. Every season system follows it: duels, battleground ladder, world PvP totals, Clash, raid attendance (auto-season). Community podiums stay monthly and are labelled by month. The owner gets a reminder DM from 2 December (#1021). Raids: attendance only for now; raid scoring is declined for now.
- **Season 2 dungeon routes 45–60** with generous provisional targets (BRD 70, LBRS 70, UBRS 75, Scholo 60, Strat 50/45). LBRS/UBRS, Dire Maul and Stratholme wings are by last boss, with verified French boss names. Drowned City is added. Krol'dok, Alcaz, Blackmaw and Shaper's Terrace wait for map ids (#1019). Research: no Forever clear-time data exists; measured runs take over through the existing formula.
- **Secret achievements**: hidden until earned ("???" and "+N secret" in counts; a "Secret" tag once earned). First one: killed by the Son of Arugal (#1022). More secrets are one line in the addon's `KILLED_BY` table plus one catalogue row. Needs the companion release (new `secret` milestone kind) and the addon.
- **Promotions rework**: the bot's rule only (days and level, matched by rank name); officers get an "N ready to promote" alert and one click per member ("Promote next"); the Alt rank is never promoted; promotions are announced in the officer log only (#1024).
- **Officer member-trend graph** (`/officer stats trend`, a weekly officer-log post) and "community points" wording on dungeon surfaces (#1023).
- **Compatibility policy**: N-2 support window, version header, protocol range, replay fixtures and guard tests (#1025).
- **Linking**: sign-in shows only matching servers; one click claims the characters the companion reported (officer and member off switches) (#1026). Discord to Battle.net auto-link was investigated and declined: Discord only gives a self-declared BattleTag, and Blizzard's API does not expose Forever characters. A BattleTag addon probe was not chosen.

In progress:
- **Gold achievements** (100 / 500 / 1k / 5k "Gold Goblin", gold held, tier only, announcement off by default) and `/guilded probe auctions`: PR #1027, merging. Auction House achievements (sales and profit, no Flipper) wait for the in-game probe (plan: `docs/plans/AH_ACHIEVEMENTS.md`, arrives with #1027).
- **Art**: 25+ new painted images generated (`Desktop\Guilded-Art\2026-11-16`) and leaderboard polish with dungeon art: a worker is on it.
- **Edge-case sweep**: a worker is on it.

Housekeeping: old PRs #722, #984 and #345 were closed on 16 November (branches kept).

### Follow-ups (updated 16 November 2026)

Done on 16 November: stricter "confirmed" evidence (T8, #1032), Auction House achievements (#1034), companion upload of the probe results (#1033), Worker W1–W4 (#1031). Raid scoring: declined by the owner (raids count attendance only).

Still open, both need a real client:

1. **Verify in game:** the French boss names and Gandling.
2. **Season 2 maps:** Krol'dok, Alcaz, Blackmaw and Shaper's Terrace need one run each for their map ids before they get routes (before 9 December).

9.3.7 (16 November) shipped the fixes from the two-PC test (#1043); its real-client checks are in `docs/V9_3_7_RELEASE_ACCEPTANCE.md`.

### Owner to-dos

- **Season 2 activation, around 5–7 December:** run `/guilded-season season2-review`, then `season2-activate`. Season 2 begins 9 December 15:00 Pacific.
- **Two-PC test** and the in-game checks for the 9.3.6 work (one-click promote, officer-log line, French dungeon names, secret achievement, claim button).
- **Second-PC companion restart** confirmation.
- **Google Play:** app name, Play Console steps, Testers Community order (12 testers for 14 days). Firebase and `EXPO_TOKEN` are still the owner's.
- **Store:** submit 9.3.5 and 9.3.6 after 9.3.4 certifies (check the live status first).
- **Set `GUILDED_ORIGIN_TOKEN`** on the bot and the Worker, and copy the Caddyfile to the server, when deploying #1015.
- **Cloudflare Web Analytics token** in `site/analytics.json` (R1.7). The build supports it; the token is empty.
- **CurseForge description:** paste `docs/marketing/curseforge-description.md` into both projects by hand if not done.

### Audit of older open items (16 November 2026, checked against main)

Done or obsolete:
- 13 Nov "Syncing now." line staying on screen: done (#819).
- Season 2 start "~18 November": replaced by 9 December (#1021). Season 2 current-v2 rules decision: done (#1019, #1021).
- Dungeon unknown final bosses: done (#491 and the wing work in #1019).
- Download mirror (R2): done (#658, #680, #688).
- Website redesign R0.1–R0.7, P1, R1.1–R1.6, R2.1–R2.5: all merged (#737–#759); CF1 pointer kept current (#1007).
- Security S2 and S3: superseded by the owner decisions of 14 November (single-report runs are ranked; one witness is enough; #872, `docs/plans/SINGLE_WITNESS_2026-11-13.md`). Plausibility checks exist in `src/services/run-plausibility.ts`.
- SEO2 (kcaron.top as primary host): superseded by guildedwow.com as the main site (#776, `canonicalRedirect` in `worker/index.mjs`). SEO1 (French `?lang=fr`): superseded by R1.6 (French pages at `/fr/`, #756).
- Android PR #345: closed 16 November (branch kept).
- 8.4.7 distribution: obsolete (noted under "Carried over").

Still open (the coordinator keeps the sized list):
- Worker W1–W4, SEO3 (bot pages still use `?lang=fr` canonicals), SEO4 (`robots.txt` has no `Disallow` lines), R1.7 (token), R2.6 (mobile app page), R2.7 (visual regression in CI), S7 (mobile dependency advisories, not re-checked).
- Item previews and crafter offers: built, off by default, never accepted on a real server.
- Real-client checks: member ledger sync, duels and announcements with several clients, the 5 November UI batch, the G6–G10 dungeon and French client checks, Layer invite accept, crafter claim, call for help, combat behaviour.
- Monetization groundwork (see "Later: monetization"). Store status. Backup size check (15 MB on 9 November, before #679).

## Status records of 7–8 November 2026 (reference)

The lists below are history: each item is done, declined or tracked in the section above, unless it says otherwise. They stay here because the cross-checks name PR numbers.

### Status of every owner request (completeness audit, 7 Nov 2026, ~18:30 UTC)

Checked against `git log origin/main` (head `b21434d7`, #565), `docs/plans/`, the open PRs and the Control Board's roadmap rows.
Live view: the owner's **Control Board** (https://claude.ai/artifact/XWXbyp3yjpoWEjJt9Ch33N). The owner answers questions there and
pastes "Decisions for the coordinator:"; ideas wait in its "Your ideas" box (memory `control-board-artifact`).

**Where things are:** 9.0.1 (~10:00 UTC) and **9.0.2 (~17:50 UTC, #564)** are released: GitHub latest, bot `c886d746`, CurseForge in review
(Store skipped for 9.0.1 and 9.0.2). PRs #495-#565 are merged (#557 was replaced by #561 and #515 is superseded; both are still
open and should be closed). After 9.0.2 only #565 (world PvP board) is merged; its addon/companion parts and any deploy of it are the **9.0.3** candidate.
State words: **Released** = in a published client (members have it); **Live** = bot/site, running; **Merged** = on main, not yet in a client release;
**Plan** = written, owner has not picked; **Blocked** = waiting on a third party.

#### Owner requests 1-24 (7 Nov)

| # | Request | Status | PR / evidence |
| --- | --- | --- | --- |
| 1, 2, 18 | Battle.net message, companion link in game, map pins hidden in instances | Released 9.0.1 | #464 |
| 3, 4, 7, 9 | Officer client: professions in notes, Initiate to Member, EP/GP in notes, greeting | Released 9.0.1; real-client check owed | #474 |
| 5 | Linked-characters DM + button | Live | #473 |
| 6 | Monetization (plan only) | Plan: Lite and Plus tiers added | `docs/plans/MONETIZATION.md`, #462, #539 |
| 8 | Addon-message sync gaps | Released 9.0.1 (bot live) | #479 |
| 10 | Guild bank + Discord | Live: ledger, search, links, requests, minimum stock | #502 |
| 11, 19 | Roster admin window, native WoW fit | Released 9.0.1 | #478, #480 |
| 12 | Race to 60 redesign + reach-60 card | Live; top 50; no real level 60 seen yet | #471, #518 |
| 13 | Dungeon cards (one per run, heat map) | Live; traced maps under the heat map released 9.0.2 | #461, #483, #503, #559 |
| 14 | Remove availability module | Hidden in 9.0.1; the addon page, module, `/guilded free` and `GuildedFree` traffic removed after 9.2.0 (owner, 13 Nov). The website "Who's free?" page was retired too (#832): `/me/availability` answers a 301 to `/me/` from `src/services/retired-pages.ts`, the service and flag are gone, the `WebAvailability` rows stay until housekeeping purges them at expiry | #477 |
| 15 | One name standard | Live (guard test) | #476, #495, #513 |
| 16 | One #invitation-guilde, in the WoW category | Done | #477 |
| 17 | Guild overview panel | Released 9.0.2 | #501 |
| 20 | Screenshots + guides | Guides live; 14 screenshots owed (owner at the PC) | #506, `docs/SCREENSHOT_SHOTLIST.md` |
| 21 | Website refresh, Québec Gold pages | Live: QG pages, guild pages, ranking-site boards, reserves/wishlist | #470, #485, #522, #534 |
| 22 | Phone app + TCG | Bot side live: boards, guild, album, map, News feed; redesign slices 1-3 merged (News, UI kit, five-tab shell); slice 4 waits on Clash (on hold) and push (#345 + Firebase); Android closed-test build 0.3.0 | #489, #496, #507, #519, #614, #615, #925, `docs/plans/APP_REDESIGN.md`, `APP_TCG.md` |
| 23 | Every feature has a home in Discord | Live | #477 |
| 24 | Discord audit + fresh setup | Done, 4 bugs fixed; Québec Gold tidy-up needs the owner's OK | #504 |

#### Idea list 2 (7 Nov, prioritised)

| Pri | Idea | Status | PR |
| --- | --- | --- | --- |
| P0 | Window can't be closed | Released 9.0.2 | #514 |
| P1 | Companion version + Update now | Released 9.0.2 | #511 |
| P1 | Race to 60 top 50, ranking-site cards | Live; 24h arrows live | #518, #532 |
| P1 | Dungeon season window, fewer buttons | Released 9.0.2 | #520 |
| P1 | Remove "Qui est qui"; test servers apart | Live | #517 |
| P2 | Records, challenges, recap cards | Live | #523 |
| P2 | Item links in profession posts; item previews | Live | #516, #497 |
| P2 | Armory data | **Blocked**: Forever character API closed; re-check script | #524 |
| P2 | Companion audit + redesign (sync first) | Done 5/5, released 9.0.2 | #512, #525, #529, #530 |
| P2 | Phone app redesign + Wowhead news | Slices 1-3 merged (News tab, UI kit, five-tab shell); slice 4 waits on Clash and push | #519, #614, #615 |
| P2 | Profession link shows a recipe card | Live | #521 |
| P3 | Raid readiness upgrade | Live (raid night check card) | #531 |
| - | In-game guild board, rankings site, install guides | Live (board addon part released 9.0.2) | #508, #522, #506 |

#### Idea list 3 (7 Nov)

| Idea | Status | PR |
| --- | --- | --- |
| P0 Call for help firing without an attack; P1 location + real-attack check | Released 9.0.2 | #541 |
| P1 Installer removes Store/old versions, plug-and-play download page, automatic setup | Released 9.0.2 | #546, #560 |
| P1 Board channels read-only, reactions allowed; rookie of the week | Live; Québec Gold permission change needs the owner's OK | #550, #556 |
| P1 #invitation-guilde pre-links characters; WoW chat to Discord guide | Live | #544 |
| P1 Artisan channels split (orders, archive), crafter roles, opt-in pings | Live | #548 |
| P1 Dungeon UI: stats, guild comparison | Released 9.0.2 | #553 |
| P1 Duel scoring by level difference; PvP finder redesign | Live / released 9.0.2 | #545, #552 |
| P2 In-game crafting orders linked to Discord | Released 9.0.2 | #554 |
| P2 Better dungeon scoring from run analysis | Tool + inactive Season 2 model merged; activation after ~18 Nov (owner) | #542 |
| P2 World PvP: research, leaderboard, stats | Addon stats released 9.0.2; board merged, client parts 9.0.3 | #549, #565 |
| P2 Plan: character pictures on cards and website | Plan only | #539, `docs/plans/CHARACTER_VISUALS.md` |
| P2 Plan: Lite and paid bot versions | Plan only | #539, `docs/plans/MONETIZATION.md` |
| P2 Plan: several game accounts for one member | Plan only | #547, `docs/plans/MULTI_ACCOUNT.md` |
| P3 Remove other WoW editions from the code | Done: stages 1–6 merged (#567, #568, #571, #573, #577, #578, #580, #581) and docs (stage 8); stage 7 (delete other editions' stored rows) declined by the owner: the rows stay | #540, `docs/plans/FOREVER_ONLY_REMOVAL.md` |

#### Idea list 4 (7 Nov)

| Idea | Status | PR |
| --- | --- | --- |
| Craft history + crafter points | Live (Top crafters ladder); #557 superseded | #561 |
| Dungeon map + heat map | Released 9.0.2 | #559 |
| Profession achievements | Live / released 9.0.2 | #555 |
| Forever achievements analysis | Research done; in-game API probe not done | #555, `docs/plans/FOREVER_ACHIEVEMENTS.md` |
| Combined participation ladder | Live | #543 |
| Remove countdowns; Québec Gold channel audit | Countdowns removed (#558); audit done, tidy-up waits for the owner | #558 |

#### Also done since the last audit

Standings, craft board and public-runs timeouts (#527, #528, #563); deploys at low priority (#562); community honors refusal warning (#526);
dungeon board one row per player (#538); public rankings guild table, runs and guild pages (#522); records (#523).

Bug sweep 7 Nov 19:15 UTC: no member reports. Every bot error in the last two hours (about 30, P2028 and pg timeouts) fell inside
deploy windows: the build starved the 1 GB server. Fixed by #562 (low priority) and #572 (reuse node_modules when the lock is
unchanged, capped build heap); the 19:05 deploy logged no errors. 25 saved reports resolved. Also live since 9.0.2: correct roles on
dungeon cards (#569), online officers tagged for invite requests (#570), world PvP board (#565), Forever-only bot part 1 (#573).

**Owner decisions in chat, 7 Nov ~21:00-21:40 UTC:** Québec Gold tidy-up applied (📊 Classements, 🗄 Archives, nothing deleted);
Season 2 analysis run (8 runs, too thin, re-run ~18 Nov, #583); Forever-only stage 7 declined (old rows stay); invites tag any online
member and auto-detect joins (#586); release 9.0.3; **build character pictures** with the plan's recommended defaults (card-redesign
session); **build several accounts per member** with the proposed answers (track-f session); **paid tier stays off** (Lite/Plus kept
as a plan until Discord pays Canadian teams or costs grow).

**Night of 7-8 Nov (UTC):**
- **Outage 21:55-01:40:** the 9.0.3 deploy's full `npm ci` (a version bump changed the lock file bytes) froze the 1 GB server.
  The bot kept running but could not answer, so no greetings. It recovered by itself. Missed welcomes were re-sent (channel and
  DM) to the 3 joiners, and beame got @World of Warcraft.
- **Guards, all live:**
  - dependency fingerprints, so version-only bumps reuse node_modules (#598);
  - a memory ceiling on deploy installs, the bot unit at OOMScoreAdjust -500 with MemoryLow, and safe unit installs (#601);
  - an uptime check every 10 minutes that emails the owner;
  - a 15 s default for interactive transactions (#607).
- **Live:**
  - WoW role button (#596), with a backfill of 10 members;
  - invites tag any online member and auto-detect joins (#586);
  - character pictures (#589-#591, #599);
  - several accounts (#592, #593, #600);
  - record cards (#603);
  - Discord polish: card text fits, 2 cards that never drew, French boards and journal lines, names (#604);
  - item previews always link (#602);
  - addon-import failure reasons and retry (#605);
  - the pinned "Informations actuelles" rewritten for 9.0.3.
- **Releases:**
  - 9.0.3 on GitHub and CurseForge (in review); Store 9.0.3.0 in certification (9.0.0's was cancelled on the owner's word).
  - 9.0.4 (#606, the login taint fix plus several accounts) is on the bot and built in `Desktop\guilded-release-9.0.4` and
    `Desktop\guilded-store-9.0.4`. Publishing waits for the owner's "publish 9.0.4" in chat.
- **Bug sweeps:** no member reports. The freeze-time errors are resolved.

### Claude does these (owner, 7 Nov evening: "do the in game test yourself", "always do the store submissions")

- **Real-client checks, Claude in WoW on the owner's PC:** started 7 Nov ~22:20 UTC on 9.0.3. Guilded window, Guild overview
  (134 members, 49 online) and Crafting orders work. **Found:** an ADDON_ACTION_FORBIDDEN on every login, traced by module bisection to
  `Modules/RosterProfessions.lua` hooking `CommunitiesMemberListEntryMixin.OnEnter` (fix with the overview-panel session, for 9.0.4;
  the module is switched off on the owner's PC until then). Still to check: officer tools (3, 4, 7, 9), minimap spot, chat tab, French
  client, profession-link and item previews, raid night check card, guild board votes from two clients, companion update over a running
  app, call for help on two PCs, a real level 60 for Race to 60.
- **Screenshots in game (item 20):** Claude drives WoW.
- **Store submissions with every companion release.** 9.0.3.0 is built (`Desktop\guilded-store-9.0.3`); Submission 12 (9.0.0.0) is still
  in certification, so 9.0.3 goes in when it finishes (cancelling it needs the owner's word in chat).
- CurseForge uploads are automated (the API token is already in `.env.local`); 9.0.3 files 9501048/9501049 are in review.

### Waiting for owner

- *(16 Nov: the current owner to-do list is in "Start here — 16 November 2026". Season 2 now starts 9 December; the card art style was decided and the phone app redesign shipped, #614, #615.)*
- **Season 2 activation** (~18 Nov, re-run the analysis first) before `/guilded-season season2-activate`. Obsolete: now 5–7 December.
- **Card game:** pick the card art style (#613). Done.
- **Android / Google Play:** developer account paid (8 Nov). The owner finishes Play Console's 3 verifications (identity, trader status,
  Android device). Trader status: **"not a trader" for now** (owner, 8 Nov); switch to "trader" before the first monetized release.
  The listing kit is in #616; then Firebase, `EXPO_TOKEN`, #345 and 12 testers for 14 days.

### Later: monetization (direction set 8 Nov, not a priority yet)

The owner plans to monetize Guilded later: the bot with free and paid tiers (Lite/Plus in `docs/plans/MONETIZATION.md`), and probably
ads in the phone app and on the website (not certain). Nothing is built or switched on. Before the first monetized release:
1. **Google Play trader status:** switch to "trader" a few days before. Prepare a business address or mailbox service, a dedicated
   phone number and a business email (e.g. contact@kcaron.top), because Google shows them publicly in the EU.
2. **Ads, if chosen:** "Contains ads" on the Play listing, new data-safety answers (an ad SDK collects device IDs), an EU/UK consent
   prompt, and the same for the website (consent banner, privacy policy update).
3. **Paid bot tiers:** a payment route (Discord pays US/EU/UK teams only; Stripe or similar through the website), terms of sale,
   and a check on Canadian business registration and sales tax.
4. A short legal read of the PolyForm Noncommercial licence before charging (already listed in MONETIZATION.md).
- His own nickname in Québec Gold (Discord never lets a bot rename the server owner).

### Owner-message cross-check (7 Nov, all 129 messages since 5 Nov)

Every message in the owner's chat history (5-7 Nov, plus the 21-29 Oct linking and website messages) was read against this file, the Control Board export and `git log origin/main`.
Almost everything was already a row above or in the older tables. These are the gaps found, with their status:

| Owner message | Status | Evidence / next step |
| --- | --- | --- |
| "Two Guilded companions on my PC, keep just one" (6 Nov) | Released 9.0.2: the installer replaces a Store install and keeps its settings | #546 (was not in any table) |
| Auto-change the guild message of the day (5 Nov, idea 1) | Built as a reminder plus copy box, off by default: WoW does not let addons set the MOTD | `docs/GUILD_MOTD_AUTOMATION.md`, `GuildMotd.lua`; no roadmap row until now |
| Messaging lockdown (SendAddonMessage result 11) lost sync chunks (5 Nov) | Fixed and released (officer ledger transfers recover after lockdown) | #365; real two-player lockdown check still owed |
| Delete the pre-launch season and beta characters (6 Nov) | **Applied on production** (names and cleanup) | `b720467d`; the older rows saying "owner runs the preview/apply" are out of date |
| Crashin's Ragefire run did not credit Xaldin or El Pirata (6 Nov) | Fixed: guildmates are credited by character without the addon or a link | `21eeb537`, #513; the older "Track J is investigating" row is out of date |
| Make realms work the way Forever does (horde PvP ruleset, synced realms), 5 Nov | Done: synced-realm guilds recognised as one | `docs/V8_4_4_RELEASE_NOTES.md` |
| Research the Jeeves bot (it changed how it syncs characters and guilds), 5 Nov | **No write-up found** | Done 7 November: [docs/JEEVES_COMPARISON.md](docs/JEEVES_COMPARISON.md) |
| "Create an API token for me" for CurseForge, "CurseForge freezes for me" (6 Nov) | Owner-side: the token has to be created by him in the CurseForge account page | Added to Waiting for owner |
| Five screenshots posted 7 Nov 00:13-03:01 (second PC and crashingbananas) | Contents are images and were not readable here; the bug sweeps after them are #475, #481, #488, #492, #505 | Owner to confirm none is still open |
| Clean the storage, delete old worktrees (6 Nov); close and archive sessions (6-7 Nov) | Process work, not product; done by the coordinator and deploy sessions | none |
| Oct 21-29 messages: `/guilded verify`, the `/setup` officer-sync warning, website update plan items 1-7, 9-11, 14, 16 | Merged long ago (`officerSyncAt` is in `src/commands/setup.ts`; site refresh #262-#268) | none |

Everything else in the file (arena ladder, Race to 60 and Hall of Fame, call for help, minimap shortcuts, fresh-PC test, advanced options, Kinfolk, bank, TCG, character names in Discord, in-game guild board, item previews, profession cards, companion decisions 1-4) is already a row above with a PR.

### Completeness audit, 8 November 2026 (every list re-read: start here, requests 1-24, idea lists 2-4, tracks A-M, carried over, later)

Everything not listed below is done (released, live or merged) per the tables above and `git log origin/main`. The old "Not started" list of 7 Nov was mostly finished overnight; its rows are resolved here.

| Item | Status | Where |
| --- | --- | --- |
| Character pictures (old not-started 2) | Replaced 20 Nov 2026: member uploads removed, cards use the WoW Armory picture | #589-#591, #599 |
| Several game accounts (4) | Released 9.0.4 | #592, #593, #600 |
| Forever-only removal (5) | Done; stage 7 declined | #567-#584 |
| Phone app restructure (6) | Slices 1-3 merged; Alerts/TCG tab need #345 + Firebase | #614, #615 |
| Jeeves research (11) | Written, plan only (owner has not asked to build the 3 ideas) | `docs/JEEVES_COMPARISON.md` |
| PoE2 leftovers + availability module (9) | Hidden behind reversible switches, data kept (by design, `docs/FOREVER_ONLY_FOCUS.md`); no deletion planned | #472, #477 |
| Hall of Fame edits, sharing always on (partial 1-2) | Live | #471, #498 |
| Login popup on Forever (officer guild-note writes) | **Released 9.0.5** (8 Nov: GitHub, CurseForge review, website, bot) | #618, #622, #628 |
| Items 3 and 7 (professions / EP-GP in guild notes) | **Not possible on Forever**: the game refuses addon note edits even on a click; Guilded stops trying | #618 |
| One group finder for dungeons and PvP (idea, 8 Nov) | Live | #619 |
| Card game: art style | Owner approved painted Magic-style art in frame A (8 Nov); 9 class champions painted, awaiting his OK (review page C9) | #613, #623 |
| Card game server stage 1 (catalogue, packs, daily, dust) | Merged (deploys with the next bot deploy) | #626 |
| Guilded Clash design | Approved in chat, merged | #629 |
| Guilded Clash engine (stage A) | Live | #631 |
| Guilded Clash stages B-E: AI + PvE gauntlet, match server, guild-only trading, balance (every target met on 4,320 games), player-vs-player (friendly, guild board, ranked) | Live on the bot (d853d1de) | #636, #638, #639, #642, #644 |
| Guilded Clash phone screens | Collection, packs, match, PvE merged (#640); **PvP screens in progress** (mobile-map session); members get them with the next APK (Google Play) | #640 |
| Later (owner idea): Québec Gold members as Clash cards, opt-in | Not started (after launch, as planned) | — |
| **Forever achievements beyond professions (8)** | Probe merged (#625); **Claude runs it in game** (results below when done) | `docs/plans/FOREVER_ACHIEVEMENTS.md` |
| Lite/Plus stage 1 (3) | Not building: paid tier stays off (owner, 7-8 Nov) | "Later: monetization" above |
| Armory enrichment (10) | Blocked on Blizzard (Forever profile API closed) | `scripts/forever-armory-probe.mjs` |
| Carried over: 8.4.7 distribution | Obsolete (9.0.x released everywhere) | — |
| Carried over: unknown Forever final bosses | Done | #491 |
| Website downloads independent of GitHub (owner wants the direct download first) | Live: zips and installer served by the site | #627, #628 |
| Companion updates and addon downloads from the website first | Merging; ships with the next companion release | #633 |
| Discord text audit (channel names in messages) | Fixed by PR + guard test; Québec Gold guide fixed (owner yes) | #630 |
| Board channels review (owner, 8 Nov) | 13 old messages deleted, 6 boards read-only (owner yes); footers, full names, French labels, plain PvP panels | #632 |
| Standings answers over 20 s (34 of 1,929 polls) | Fixed: 17 s answer deadline | #634 |
| Crafter offers / item previews in Québec Gold | ON (owner yes, 8 Nov) | — |

**Bug sweep 8 Nov ~11:30 UTC:** no member reports, no new saved bot errors; the journal only had the two routine hashed notices (readable once #620 deploys). GitHub release downloads timed out for hours (504) on 8 Nov: they block the `windows-package` CI job (merges retried by a loop) and broke the website downloads. #627 serves the addon zips from `site/downloads/` and the companion installer from Cloudflare KV, so the plug-and-play direct download (the owner's main path, not the Store) no longer depends on GitHub. Follow-up for the next companion release: its self-update and addon download should use the website too.

**Owner, 8 Nov: #wow-personnage removed from Québec Gold** (its job moved to #invitation-guilde; the bot no longer creates or names it). **Discord text audit (owner request, in progress, server-hygiene session):** every bot message, DM, pinned guide, channel topic, /help, /faq, site page and guide that names a channel is checked against what `/setup` creates today (removed or merged: #wow-personnage, #bot-faq, the PvP groups channel merged into the group finder #619). Stale texts are fixed by PR with a guard test. A read-only scan of Québec Gold and the test server lists out-of-date pinned and bot messages in `docs/DISCORD_TEXT_AUDIT_2026-11-08.md`; the coordinator applies the Québec Gold edits to bot-owned guide texts.

**Guilded Clash (card game, owner 8 Nov):** design `docs/plans/APP_TCG_GAME.md` (#629) approved in chat: core rules as written, AI + PvE gauntlet before ranked, guild-only trading v1, name "Guilded Clash". The owner approves every final card art (painted, Magic-style, made with his ChatGPT). Build stages A-D with track-d-gallery. **Later (owner idea):** Québec Gold members as cards: a guildmate's character (full name, class, picture, real achievements) as a collectible card, opt-in per member with an off switch that removes it, after the engine and AI stages.

**Bug sweep 8 Nov ~15:15 UTC:** no member reports, no new saved errors. Standings over 20 s: 6 of 934 in the last hour, all either before the #634 fix went live (14:21) or during a deploy build (14:45, 15:06), when the build starves the 1 GB server; one P2028 three minutes after a restart (known startup burst). Nothing new to fix; fewer deploys per hour is the remaining lever. **Guilded Clash on main and live (8 Nov):** collection (#626), engine (#631), AI + PvE (#636), match server (#638), guild-only trading (#639), phone screens (#640); balance pass in progress (first self-play run: first player 59.7%, classes 24-75%). Members get it with the next phone app build (needs Google Play) and the approved painted art.

**Bug sweep 8 Nov ~17:30 UTC:** quiet. No member reports, no new saved errors, no errors in the journal. Standings after #634: 1 of 1,884 answers over 20 s (20.2 s, around the one deploy that hour), p95 17.8 s. Guilded Clash balance pass #642 deployed (199915e3): every design target held on 4,320 games.

**Waiting for owner (cannot be done without him), updated 8 Nov evening:**
- Approve the 9 class champion paintings (review page, section C9), then each later card art.
- Google Play: the 3 verifications; then Firebase, `EXPO_TOKEN`, #345, 12 testers, the new APK.
- Turn on the second PC for the two-PC checks (duel, Defender banner, call for help, guild board votes, relink).
- Around 18 Nov: "run the Season 2 analysis" (production read), then activate Season 2.
- French names of the three new final bosses: a French client log is needed.
- Promotion (Initiate to Member) on Forever: testing changes a real member's rank.
- Next releases (9.0.6 with #625 probe, #633 companion web-first): his yes to publish.
Done today on his word: 9.0.5 published, painted art approved, guide fixed, #515 closed, board channels read-only,
crafter offers on, old board messages deleted.

**First priorities (owner, 7 Nov 01:45 UTC):**
1. **Dungeon cards (item 13) now, not later.** One `#donjons-terminés` post bundled three runs (two Wailing
   Caverns and one Ragefire Chasm) into one long embed. Post **one card per run** (rendered like the share cards in
   `src/services/score-card.ts`), with the dungeon image as the background, the party with full names, the time,
   and a death heat map when positions exist. Keep the boss chronology behind a button or in a thread. Also
   check the same post for: "HEALER"/"TANK" shown in English capitals for outsiders; "0 lié(s)" while members are
   tagged; and the "Score de vitesse … Sans cible : calibration" line repeated under every run.
2. **Nickname sync in Québec Gold still renames nobody.** The owner moved "Guilded bot permissions" above the
   member ranks (it is at position 44 now, and the bot also has Admin), but the 01:36 UTC run logged nothing for
   Québec Gold (1323321076478119967). That means it planned no changes: check the member query in
   `syncNicknames` (status ACTIVE, isTest false, characters with the guild row's `gameEdition`) and
   `forEachGuildScope` for Québec Gold, add a skipped/eligible count to the log line, and test with
   `/character nickname` preview if available. The other 3 servers report "I need the Manage Nicknames permission".
   Also add Manage Nicknames to the bot's invite permissions, and have `/setup` warn when the bot role is below
   member roles.
3. A recurring `UnknownError code=50035` (Discord "invalid form body") comes from an interaction handler
   (`main.ts` ~665). Find which command sends an invalid payload.
Record every new owner request in this file before working on it. Only you bump the version (next: 9.0.1 for
fixes, 9.1.0 for features).

**State at the end of 6 November (verified):**
- Bot: **9.0.0** live, main `debbad1` (includes #455, Season 1 leniency: 50% presence, 6 levels over / 3 under,
  final boss enough on single-route maps, full names on the best-runs and participation boards, quieter run
  posts). Backup before it: `/home/ubuntu/guilded-recovery/2026-11-07T00-38-15-048Z` + encrypted local copy.
- GitHub: **v9.0.0** is the latest release (companions auto-update to it). Pre-releases v9.0.0-test.1..4 can be deleted.
- CurseForge: 9.0.0 Forever files uploaded for both projects, waiting for CurseForge review (check they went live).
- Microsoft Store: 8.4.6.0 live; **9.0.0.0 in Submission 12**, submitted by the owner (check certification).
  Next Store update: `npm run store:package`, then `STORE-STEPS.txt` (docs/MICROSOFT_STORE_MSIX.md).
- Open PRs to merge first: **#454** (this roadmap + `store:package`) and **#456** (website 9.0 text, `/help` 9.0
  lines, bilingual `/officer dungeon audit`). Wait for green CI, merge, deploy (#456 touches bot help text).
- The server's `FEATURE_PREVIEW_GUILD_IDS` line in `/opt/guilded/.env.local` is unused now; delete it.
- Dependabot #407 and Android #345 are still open.

**Still to verify with real clients (9.0 is not "accepted" until these pass):**
- Companion settings survive an upgrade (fixes #449, #450, #452): on the second PC, upgrade from 8.4.7 or a test
  build to 9.0.0 and read `%APPDATA%\Guilded Companion\startup.log`. That PC's old settings are backed up in
  `D:\GuildedCompanionTest\`.
- In game (French Forever client): minimap button visible and `/guilded minimap show` feedback, Guilded chat tab
  at first login, French login line, panel layout (#451).
- After the leniency deploy: the dungeon board shows real scores (Chad Ho, Crashing Pally, El Pirata, Hulke Hogan,
  Mister were all 0). If not, run `/dungeon-admin audit why:true` for one of them.
- Guild bank link in Statistics (needs real bank data); welcome DM "Request a guild invite"; two-PC call for
  help and duel; relink of a second character.

**Partial items from the 6 November audit (do early):**
1. Race to 60 Hall of Fame: officers cannot edit entries; add add/remove/correct.
2. "Sharing and sync always on, only Delete my data": `/setup` still has "Turn public sharing off" and
   `/character nickname off` remains; "Delete my data" is only a web page. Add the button in the companion and
   member page; ask the owner whether to remove the public-sharing switch.
3. PoE2 leftovers: `achievement-badges.ts` and the companion's hidden PoE2 markup (meta text fixed in #456).
4. Officers can see why a run was not counted (`dungeon-explain.ts`): confirm with real data.

**Later phases:** screenshots, install/link guides and website (items 20-21), phone app and TCG plan (Track M,
item 22), Google Play, Discord audit and fresh-setup check (item 24).

### Owner ideas, 7 November 2026 (list 2, prioritised)

| Pri | Idea | Plan | Who |
| --- | --- | --- | --- |
| P0 | Guilded window can't be closed after opening from the minimap or the guild tab | Fix: close button, Escape and minimap toggle all close it | addon-ux |
| P1 | Companion: clear version, click-to-update; Store updates are tedious | Version panel and an Update now button; a direct Store link for Store installs | track-f-companion |
| P1 | Race to 60 top 50; leaderboard cards like a ranking site (D2 ladder, Raider.IO) | One ranking look for every leaderboard card | card-redesign |
| P1 | Dungeon season window in game: too many buttons | Regroup into sections, primary actions only, the rest in More | overview-panel |
| P1 | "Qui est qui" post not useful | Remove the post; mains and alts stay on the roster card and the profile | server-hygiene |
| P1 | Separate test servers from real guild servers | Test-server flag, kept out of public and cross-server features, grouped in the owner console | server-hygiene |
| P2 | Guild records and challenges (fastest boss and dungeon times) with notifications | Records board and record/challenge posts | records-recaps |
| P2 | Recaps: daily level gains, most levels, cards | One recap card per period; recommendation in `docs/plans/RECORDS_AND_RECAPS.md` | records-recaps |
| P2 | Item links in profession posts (study how Wowhead's bot does it) | Analysis, then richer item rows from Blizzard data | item-lookup |
| P2 | Armory: more character data from the API | Spike on Forever profile API, then read-only linking | item-lookup |
| P2 | Companion full audit and redesign (primary goal: sync) | Audit and proposal first (`docs/plans/COMPANION_REDESIGN.md`) | track-f-companion |
| P2 | Phone app redesign: roster + map, stats, profile, TCG and badges, notifications, Blue posts / Wowhead news | Plan, then a first slice (`docs/plans/APP_REDESIGN.md`) | research-plans |
| P2 | A profession link posted in #chat-guilde shows a small Discord card with that member's recipes | Extend item previews (now on in Québec Gold) to tradeskill links; synced recipes, gallery link | item-lookup (after item links, armory) |
| P3 | Raid readiness check upgrade | Next free session | — |

The owner also adds ideas on the Control Board ("Your ideas"); read them when he says "look at the board's ideas".

### Owner requests, 7 November 2026

- **Items 3, 4, 7, 9 built** (officer client, `addon/Guilded/Modules/OfficerNotes.lua`, one PR): professions in public notes, EP,GP in officer notes, linked lowest-rank members promoted one rank (once per player, never demoted; list from `GuildedPromotion.linked`), and a one-time guild-chat greeting. All ON by default; `/guilded officer auto status|professions|epgp|promote|greet|all on|off|lang en|fr` and the officer switches in Settings. One change per 12 s through the RosterTools engine. Needs real-client checks.

- (6 Nov, late) Make the dungeon season **a lot less strict** and start the timed-runs database: **DONE** in #455 (deployed debbad1). Follow-up: check the board shows real scores; routes without a speed target still cannot rank.
- (6 Nov, late, owner list for 7 Nov; none were quick enough to ship tonight)
  1. **Battle.net link message in the addon:** verify what it says now that the Battle.net link button/option
     was removed; it must not point to a step that no longer exists.
  2. **Companion download link in game:** a copyable link (or popup with the URL) in the addon panel.
  3. **Professions in guild public notes:** write each member's professions into their public note (officer
     permission needed; respect the note length and any existing note text, e.g. the main/alt marker).
  4. **Promote Initiate → Member in the game guild when the player is in the Discord** (officer client does
     it with the promotion queue; never demote).
  5. **First-link and "what's linked" DM:** list the linked characters in the Guilded DM when someone links or
     asks, and add a button on the original welcome DM to show them.
  6. **Monetization plan only (no build):** website, companion and app options; write the plan, change nothing.
  7. **EPGP in officer notes:** write EP/GP (or the standing) into guild officer notes, officer client only.
  8. **More addon-message sharing for sync:** use addon messages between guildmates to fill gaps (Track K follow-up).
  9. **In-game guild greeting** from an officer client (or relayed from the bot) when someone joins the guild;
     on by default with an officer off switch.
  10. **Guild bank + Discord:** analyse what other guild-bank addons offer and recommend what to add.
  11. **Roster admin window in game:** fix its bugs and regroup the options; remove the useless ones.
  12. **Race to 60 leaderboard redesign:** more like a public leaderboard, with a card when someone hits 60.
  13. **Dungeon completion cards (analysis + recommendation):** a card instead of the post, with the dungeon
      image as background and a death heat map of the dungeon.
  14. **Remove the "availability" module** (owner thinks it is useless; confirm what it is and who uses it first).
  15. **One name standard everywhere (owner, 6 Nov late: "the names are not standard everywhere"):** every
      bot post, board, card, DM and addon line shows the character's full name ("First Last", from
      `displayCharacterName`/`fullNameBook`), never a first name alone ("El", "Crashing") or a Discord name
      alone ("Simon"). Where a Discord member is shown, use "Full Name (@member)". Audit all of src/services and
      src/commands for raw `character`/`displayName`/`username` output, fix them, and add a test that fails on
      new raw-name output. The dungeon board (best runs, participation points) is being fixed tonight first.
  16. **#invitation-guilde in the WoW category, and only one of it (Québec Gold has two):** in
      `src/setup-names.ts` move the invite channel to the WoW category (not the Guilded category), so `/setup`
      keeps it there. In Québec Gold, keep one channel. Before deleting the other, list every name in it that
      still needs an invite (no ✅ yet) and repost those names in the kept channel through the invite queue.
      Then delete the extra channel, with the owner confirming the deletion in that session.
  17. **Guild overview panel in the in-game Guilded tab:** a visual page showing the guild's classes, roster,
      professions, cores (raid teams) and more at a glance. Research how other guild addons show this before
      building (roster/class charts, profession directories, core rosters) and propose a layout first.
  18. **Guildmate map pins hidden in instances:** world-map and minimap icons for guild members must not appear
      inside dungeons or raids (check `IsInInstance()` before drawing).
  19. **Native WoW fit for every addon feature:** each feature has a sensible page, tab or button in the Guilded
      window and looks like the default UI (Blizzard frame templates, fonts, spacing); nothing reachable only by
      a slash command.
  20. **Screenshots and guides:** screenshots of the main features for the website, CurseForge and social media;
      step-by-step "install" and "link" guides with screenshots that a non-technical member can follow
      (final phase 1, with guides added).
  21. **Website refresh, especially the Québec Gold pages:** more information and more visuals.
  22. **Phone app, heavy work (Track M):** much more visual. Plan a trading-card game built on Guilded's Discord
      badges and achievements, with dailies that earn packs to open. Research popular TCGs (mechanics, pack
      economy, collection UI) first; plan only until the owner picks a design.
  23. **Every feature has a home in Discord:** each bot, addon and companion feature and command has a channel,
      board or guide entry, so members find it from the server itself.
  24. **Discord server audit, then a fresh-setup check:** bring Québec Gold's permissions, channels and permanent
      or pinned messages up to date, then run `/setup` on a fresh test server and confirm it matches the Québec
      Gold layout (channels, categories, permissions, posts).
- (add more ideas here)

## How to work from this file (any AI session)

1. Read `CLAUDE.md` first (checks to run, command-size limit, French rules, migrations, never start the bot).
2. Pick **one track** below. A track owns the files listed under it; do not edit another track's
   files. If you must, stop and report to the coordinating session instead.
3. Each item lists **Existing** (reuse it, don't rebuild it), **Build**, **Done when** and any
   **Owner decision** still open. If an owner decision is open, build the default written there,
   behind a setting, and say so in the PR.
4. Shared files every track may touch, carefully:
   - `prisma/schema.prisma`: add your models at the end under a `// 8.5 track X` comment. Use only
     your track's migration timestamp (table below), so folders never collide.
   - `src/i18n-fr.ts`, `addon/Guilded/Locale.lua`: append your keys in one block marked with your
     track. Merge conflicts there are expected and easy.
   - `src/setup-names.ts`: only tracks B and C add channels.
   - Never edit `package.json`'s version, `CHANGELOG.md`, `README.md`'s current version line or
     the `.toc` versions. The coordinating session bumps to 9.0.0 once, at release.
5. **Owner decision (6 November 2026): every new 8.5 feature is ON by default in every Discord
   server** (boards, nickname sync, Who's who, roster gaps, Defender alerts, profession posts,
   statistics, the guildmate map, the first-link DM). Each one keeps an off switch for officers
   (server-wide) and, where it is about a member, for that member. Features that need a channel use
   the channel `/setup` creates or adopts; nothing posts until that channel exists.
6. One PR per track against `main`, green on all four checks in CLAUDE.md. Then report back to the
   coordinating session with the PR link, what was verified, and what still needs a real game client.

| Track | Theme | Migration timestamp | Main areas |
| --- | --- | --- | --- |
| A | Achievements and badges cleanup | none expected | `src/services/achievement*.ts`, `achievements-catalogue.ts` |
| B | Leaderboard boards: race to 60 and the arena/PvP ladder | `20261219000000` | new `src/services/*-board.ts`, PvP setup channels, `addon/.../Battleground.lua` |
| C | Roster and membership: who's missing, character names, roster visual | `20261220000000` | `roster-*.ts`, `guild-health.ts`, new nickname and roster-gap services |
| D | Artisans' Gallery and crafter "last seen" | `20261221000000` | `craft*.ts`, `profession-*.ts`, `recipes.ts`, gallery web page |
| E | Addon quality of life: chat tab, minimap, tooltip last seen | none | `addon/Guilded/Modules/ChatTab.lua`, `Minimap.lua`, `Tooltip.lua`, `Recipes.lua` |
| F | Companion: problem alerts, simpler settings, linking, fresh install | none expected | `companion-app/`, `companion/`, member install docs |
| G | Server and guild statistics with graphs and Google Sheets | `20261222000000` | new `stat-snapshot` service, owner/guild tools web page |
| H | Ideas from Kinfolk Guild Hub (later) | n/a | design notes only until picked |
| I | WoW Forever armory: spike, then links or lookups | none until the spike | new `docs/FOREVER_ARMORY.md`, later a small `armory.ts` service |
| J | Call for help (world PvP) | none expected | new `addon/Guilded/Modules/CallForHelp.lua`; companion chat-log watcher later |
| K | Addon-only members still sync | none expected | `LedgerSync.lua`, `LedgerRelay.lua`, `Digest.lua`, `character-verify.ts` |

C4 and C5 (roster professions, promotion panel) belong to track C; E4 (companion link in game)
belongs to track E. They were added after wave 1 started, so they ship as follow-up PRs.

Suggested order if one session does everything: A, C, E, B, D, F, G. Tracks are independent
except where noted, so they can run at the same time.

---

## Status board — every item and where it stands (6 November 2026, evening)

**What the states mean:**
- **Live (preview):** on `main` and running on the bot (`e16d381`), active only for the servers in
  `FEATURE_PREVIEW_GUILD_IDS`: the test server and Québec Gold.
- **In candidate:** merged into `release/8.5-candidate`, not deployed yet.
- **Needs client release:** the bot side is live, but members get it only with the next addon/companion
  release (version 9.0.0).
- **In progress:** a worker session is building it.
- **Owner:** waiting for the owner.
- **Planned:** not started.

### Original 8.5 list → 9.0.0

| Item | Track | State | Notes / evidence |
| --- | --- | --- | --- |
| Achievements Forever + guild only, a badge for each | A | Live (preview) | Test server: 0/89, Forever 0/9, guild 0/80 |
| Arena = battleground/duel PvP module + channels | B | Live (preview) | PvP category on the test server; Québec Gold's existing PvP channels adopted |
| Separate duel and BG ladders | B | Live (preview) | Two messages, separate points |
| Separate duel and BG **channels** and cards | B | In progress | Batch 3 #10 |
| Race to 60: top 25 with details, full names | B | Live (preview) | Québec Gold `#course-au-60`: full names (e.g. "Lebowski Holyroller") |
| Race to 60 Hall of Fame (permanent, editable) | B | Live (preview) | No level 60 yet, so not seen |
| Server/guild statistics + Google Sheets feed | G | Live (preview) | #400; IMPORTDATA feed, no Google credentials |
| Discord vs guild roster gaps (`/officer roster gaps`) | C1 | Live (preview) | Québec Gold: 258 unlinked members, 8 unclaimed characters |
| Nicknames `Name (First Last)` with fallbacks | C2 | Live (preview), **not yet seen** | Hourly; check the bot's Manage Nicknames in Québec Gold |
| Who's who board (mains + alts) | C2 | Live (preview) | Québec Gold `#guilded-guide`, 7 of 7 linked |
| Roster card (classes, professions) | C3 | Live (preview) | `/report guild`; the ⚜ fix is live |
| Professions on the roster + opt-in public-note tool | C4 | Needs client release | Bot #396, addon #401 |
| Promotion panel (Initiate → Member) | C5 | Live (bot list); **gap:** the addon panel gets no bot data | Bot feed queued with Track C |
| Artisans' Gallery + per-profession posts + last seen | D | Live (preview) | #402 |
| Gallery Request/Details buttons; better profession display | D | In progress | Batch 3 #9/#11 |
| Guild events in the chat tab (join/online/offline) | E1 | Needs client release | Online lines not seen live yet |
| Minimap shortcuts (+ Shift+right-click = call for help) | E2 | Needs client release | Tested in game on the main PC: pass |
| Last seen in the Crafted by tooltip | E3 | Needs client release | Not seen live (needs a guild-crafted item) |
| "Get the companion" in game | E4 | Needs client release | Tested in game: pass |
| Companion problem alerts + support report | F1 | Needs client release | #415 (summary fields) in progress |
| Simpler companion settings / Advanced | F2 | Needs client release | |
| Less friction linking, first-link DM | F3 | DM live (preview); companion parts need release | DM confirmed on the second PC |
| Fresh-PC install test | F4 | Done once (8.4.7) | Friction list → Track L |
| Store companion updates itself (Win 10/11) | F5 | Needs client release | #393; real Store test owed |
| Effortless linking (15 findings) | L | Partly done (#411, #413); rest in progress | Target: 2 min alone |
| Setup wizard, Repair, slimmer companion | F | In progress | Batch 3 #3/#4 |
| Server stats feed / Sheets | G | Live (preview) | |
| Kinfolk ideas (events RSVP, recruiting kit, board…) | H | Planned (owner picks) | |
| Forever armory | I | Recommendation done (links only); links in progress | `docs/FOREVER_ARMORY.md` |
| Call for help (button, Defenders, guild line, confirm) | J | Needs client release | Sending tested live; Defender banner not yet tested |
| Call for help: who's in the zone + party invites | J | In progress | Batch 3 #7 |
| Addon-only members still sync (relay) | K | Live (bot) + needs client release | |
| Forever full names (alts no longer merge) | K | Live (bot) | **Owner:** run `npm run names:forever` |

### Fixes found by today's live tests

| Fix | State |
| --- | --- |
| Duplicate key-binding header (Lua warning) | In candidate/main; addon release |
| `/gsos` asks before sending; All clear posts a line | Main; addon release (popup verified in game) |
| Minimap first click after Escape | Main; addon release (verified in game) |
| Command-size overflow (`/character`) | Live |
| Channels without a member role; setup role picker | Live (verified on the test server) |
| Standings feed starving (hotfix 1) and 20 s timeout (hotfix 2) | Live; retest passed on the second PC |
| "0 guildmates" on dungeon posts (#408) | Live (preview) |
| Guild key on first login (#410) | Addon release |
| Installer: launch before the shortcut, empty InstallLocation, 123 MB leftover, Install addon button | Companion release (#403) |
| Card ⚜ glyph | Live |
| Race board first names | Live |
| Run credit for players linked later (#418) | In candidate (next deploy) |
| Credit players **without the addon** by character | In progress (Track J) |
| Beta characters + pre-launch season cleanup (#419) | In candidate; **owner** runs the preview/apply after the next deploy |
| Item stats from guild chat `[Item]` → Discord | In progress (Track C) |
| Always share, only "Delete my data" kept | In progress (Track A) |
| Season 1 scoring check + Season 2 on 9 December | In progress (new session) |
| `#invitation-guilde` invite queue + WoW-role DM + ✅ | In progress (new session) |

### Owner decisions that apply everywhere (6 November 2026)

- **Everything on by default** in every server, with no per-feature setup (rule 5).
- **Sharing and sync are always on, with no option to turn them off**: stats, badges, profiles,
  leaderboards, map sharing, ledger sync, the guildmate relay, the officer bridge and the presence
  reports. The off switches are removed from the addon, the companion and the bot (Track A, batch 3 #8,
  extended). The single exception is "Delete my data" (Store and Discord policy requirement).
- **Channels Guilded creates are public** when the server has no member role. Québec Gold's
  `#course-au-60` stays public (owner, 6 November).
- **The next release is 9.0.0** after in-game testing and polishing.

### Every owner request made on 6 November 2026, and where it is

The owner's first message:
- Server/guild stats + Google Sheets → G.
- Arena module and channels → B.
- Badges for new achievements; only Forever and guild achievements → A.
- Discord members not in the game guild → C1.
- Artisans' Gallery → D.
- Arena ladder channel → B.
- Race to 60 → B1.
- Chat tab joins and online/offline → E1.
- Character names in Discord → C2.
- Companion alerts with a fix and a report → F1.
- Less linking friction → F3 / L.
- Fresh-PC install test → F4.
- Minimap shortcuts → E2.
- Companion niche options under Advanced → F2.
- Last seen in crafting tooltips → E3 / D3.
- Visual roster → C3.
- Kinfolk analysis → H.

Later the same day:
- WoW Forever armory → I.
- Call for help (world PvP) → J.
- Companion link in game → E4.
- Addon-only members still sync → K.
- Professions as notes or on the roster → C4.
- Initiate → Member promotion panel → C5.
- Screenshots and website refresh, then the phone app (leaderboards, guild view, last-seen heat map, help pins, dungeon notifications) → final phases, M.
- Everything on by default → rule 5.
- Guildmate map on by default → M.
- Main name in nicknames, with fallbacks `kevmister28(Lebowski H.)` / `kevmister28(Lebowski)` → C2.
- Link confirmation by DM → F3.
- Québec Gold Discord up to date → release step (done early in preview).
- Race to 60: top 25 with details, then a Hall of Fame → B1.
- Duel ladder and BG ladder with separate points → B2.
- Separate duel and BG channels and cards → batch 3 #10.
- Call for help as a minimap shortcut → Shift+right-click.
- Store companion auto-update on Windows 10/11 → F5.
- Remote-control testing that saves credits → `docs/V8_5_0_GAME_TEST_PLAN.md`.
- Two-PC Discord and in-game tests → test plan, two-PC window.
- Unlink, reinstall and relink here, including a second character → relink test.
- Effortless linking (15 findings) → L.
- Delete the pre-launch season and beta characters → cleanup #419.
- Crashin's run credit for guildmates; credit players without the addon → #418 + Track J.
- Dungeon scoring check and Season 2 on 9 December → batch 3 #1.
- `[Item]` stats from guild chat, and in profession posts → batch 3 #2.
- Companion self-repair and setup wizard → batch 3 #3.
- Slimmer companion → batch 3 #4.
- Google Play at low cost → batch 3 #5.
- App heat map → M.
- Call for help: who's in the zone and party invites → batch 3 #7.
- Always share, no off switches → decisions above, batch 3 #8.
- Request a craft from the gallery → batch 3 #9.
- Better profession display → batch 3 #11.
- Full names on the race board and beta removal → done / #419.
- `#invitation-guilde` queue, ✅ reactions, remove `#wow-personnage`, DM on the WoW role → batch 3 #13/#14.
- Version 9.0 → decisions above.

### Added to 9.0.0 on 6 November 2026 (evening, owner approved)

| Item | Owner | Notes |
| --- | --- | --- |
| In-game raid sign-up (Sign up / Tentative / Can't + role) with role and class counts, mirrored to Discord signups | Track E | Kinfolk idea, written from scratch |
| "Near your level" levelling partners (±3 levels, zone, Whisper/Invite) | Track J | From roster data, so no addon is needed on their side |
| Light recruiting kit: recruit records, interview questions, recruiting-post cooldown | invite-queue session | Builds on `#invitation-guilde` |
| **Guild bank ledger** (owner confirmed Forever has a guild bank): contents, gold history, transactions, weekly officer summary | Track K | Captured when anyone with access opens the bank |
| Dungeon runs channel: show **every** party member, including players from outside the guild, and mark guildmates clearly (e.g. a guild tag or icon, guildmates first) | season2-plan session | Uses the addon's per-player `inGuild` flag |
| PvP group finder in Discord works like the dungeon group finder (same buttons, roles, queue, expiry, posts) | Track B | Analysis of the gap in the PR |
| Remove the `#bot-faq` channel (unused): `/setup` stops creating it, offers to retire it with confirmation, `/faq` command stays | Track G | Lighter server and bot load |
| Dungeon guild leaderboards too strict: runs don't show up. Find which gate drops them (estimated targets vs evidence, presence, final boss, level band, season window) and relax what is unfair for Season 1 without breaking integrity; show "why not counted" to officers | season2-plan session | Targets are estimates until Season 1 data exists |
| Welcome DM: a member who picks World of Warcraft gets a **Request a guild invite** button (form: full character name), or can simply reply with the name. The bot posts it in `#invitation-guilde` and adds it to the invite queue automatically | invite-queue session | No need to find the channel |
| **Full character names in every bot message** (the dungeon "classement" showed "El" for "El Pirata"): one display helper used by dungeon boards, run posts, ladders, achievements, profession posts, roster, DMs and cards | season2-plan (dungeon surfaces) + Track C (everything else) | Fallback to first name only when no full name is known |
| Nickname sync uses the member's **server nickname** as the base (not the account name) when they set one, never doubling the `(First Last)` suffix, and follows later nickname changes | Track C | Owner, 6 November evening |
| Companion checks free disk space before installing or updating (the second PC had 26 MB free) | Track F | From the fresh-PC test |
| **Maximum sharing, optimal sync:** keep and upload everything guildmates' addons broadcast (Guilded and Guilded Dungeons); login catch-up (store-and-forward) for runs, professions and the roster, so data recorded with no companion online still arrives later; Dungeons-only players relayed; batching, instance queueing, delta uploads; `/guilded sync stats` | Track K | Owner, 6 November evening |
| Not adopted from Kinfolk | — | Module switches (they contradict always-on), class guides (the in-game board was built later: docs/GUILD_BOARD.md) |

### Phases after the features

| Phase | State |
| --- | --- |
| Two-PC window (duel, Defender banner, online lines) with the 9.0 addon on both PCs | Planned (after the client build) |
| Relink + second-character test | Planned (after the companion release) |
| Release 9.0.0: bump, remove the preview list, deploy, GitHub, CurseForge (script), Store | Planned |
| Québec Gold rollout | Done early (preview); finish nicknames and Hall of Fame checks |
| Screenshots + website refresh | Planned |
| Phone app (Track M), opt-in → on-by-default guildmate map | Planned |
| Google Play (USD 25, 12 testers / 14 days) | Owner; plan in `mobile/README.md` |

---

## 9.0.0 — requested 6 November 2026

### Track A — Achievements and badges

**A1. Every achievement has a badge.**
- Existing: badge art is generated as SVG by `src/services/achievement-badges.ts` from a glyph map,
  with tier frames and locked silhouettes; previews in `marketing/achievements-preview/`.
  The 8.4.5 achievements (duels, PvP, first dungeon clears) were added after most glyphs.
- Build: give each catalogue row a deliberate glyph (no fallback glyph). Add a test that fails when a
  catalogue id has no explicit glyph entry. Regenerate the preview sheet.
- Done when: the test passes and the preview sheet shows every active achievement with its own art.

**A2. Achievements are Forever and guild only.**
- Existing: `achievements-catalogue.ts` (catalogue version 6) has `wow | poe2 | guild` rows and
  per-edition rows for Era, TBC, Mists and Retail. Today they are only hidden by the
  `active-editions` / `active-games` switches.
- Build: catalogue version 7 contains only Forever (`wow-forever-*`) and guild rows. Move the removed
  ids to a `RETIRED_ACHIEVEMENT_IDS` list so they are never reused, keep earned `MemberAchievement`
  rows in the database (history and the switch back stay possible), and stop the web page, cards,
  `/achievements` and announcements from showing retired rows even when a switch is turned back on.
  Update `docs/ACHIEVEMENTS.md` and `docs/FOREVER_ONLY_FOCUS.md` (how to restore an edition's rows).
- Done when: no PoE2/Era/TBC/Mists/Retail achievement appears anywhere a member can see; counts in
  `docs/ACHIEVEMENTS.md` match the catalogue; existing earned rows are untouched.

### Track B — Boards: race to 60 and the arena ladder

Both boards copy the **duel board pattern** (`src/services/duel-board.ts`): one bot message edited in
place, a marker, a pure embed/card builder, refresh through `discord-jobs.ts`, opt-in per server.
Render images with `src/services/score-card.ts` (roster layout) so they match the other cards.

**B1. Leveling leaderboard, "race to 60".**
- Existing: `Character.level` from uploads; level milestones every 10 levels (`Milestones.lua` →
  `MemberMilestone`), achievements `wow-forever-level-N`. The officer's addon upload also sees levels
  of guildmates who never linked (`UnclaimedCharacter.level`).
- **Owner request (6 November 2026):** the `race-to-60` channel shows a leaderboard of the **top 25
  guild characters** (officers can set 10-30) with, per row: rank, character first and last name,
  class (class colour and icon), race, level with a progress bar and % to next level when known,
  professions with skill, last seen, the linked Discord member, and, for those at 60, the date they
  reached it (finish order). Below it: "levels gained this week" top 5 and the guild's count of 60s.
- **Hall of Fame (owner request, 6 November 2026):** the channel is kept after the race. Each time a
  guild character reaches 60, the bot posts a **permanent Hall of Fame entry** in the channel (number
  in order, e.g. "#7 to reach 60", name, class, race, date, days since first seen in the guild,
  professions, linked member) that is never edited or deleted, and stores it in the database so the
  history survives channel resets. The live top-25 board stays the channel's first message. When an
  officer ends the race (`/officer race end`) or everyone tracked is 60, the board switches to Hall of
  Fame mode: every level 60 in the order they arrived.
- Build: a permanent board in a `race-to-60` channel (or a channel the officer picks): every guild
  character ordered by level, class-coloured progress bars, time each one reached 60 (finish order),
  "levels gained this week". Linked and unlinked characters both count (unlinked shown by character
  name only). Members can hide their characters (`/character privacy` or a button). Optional "Near
  your level" line per member for finding levelling partners (idea from track H).
- Done when: board appears after opt-in, updates within one sync of a level change, survives a bot
  restart without duplicating, French text present.

**B2. Arena ladder and the PvP channels.**
- Existing: battleground module (`src/commands/battleground.ts`, `battleground-*.ts`,
  `BattlegroundReport`, addon `Modules/Battleground.lua`, docs `BATTLEGROUNDS_NEXT_MODULE.md` and
  `BATTLEGROUND_CAPTURE_PILOT.md`), duels and the duel board. Its channels (`BG_SETUP_NAMES`:
  `battleground-groups`, `battleground-results`, `battleground-statistics`) are an optional module that
  normal `/setup` does not create. No arena code exists.
- Step 0 (blocks the arena half): confirm in the live Forever client whether rated or skirmish arenas
  exist (`GetBattlefieldArenaFaction`, `GetBattlefieldTeamInfo`, `IsActiveBattlefieldArena`). Record
  the answer in `docs/BATTLEGROUNDS_NEXT_MODULE.md`.
- Build, PvP channels (do now): one **PvP** category created by `/setup` when the module is switched on:
  `pvp-groups`, `pvp-results`, `pvp-ladder` (permanent boards: duel board, BG statistics, arena
  ladder) with English and French names in `setup-names.ts`. Existing BG channels are adopted, not
  duplicated.
- Build, arena (if step 0 says arenas exist): addon captures the arena end screen (teams, members,
  win/loss, rating change if the client exposes it) into SavedVariables; companion uploads it;
  `ArenaTeam` and `ArenaMatch` models; both teams' uploads deduplicate one match; ladder by bracket
  (2v2, 3v3, 5v5) using the client's team rating, or a clearly labelled unofficial Guilded rating
  when the client gives none. Board in `pvp-ladder`.
- If arenas do not exist in Forever: the ladder is the PvP ladder (duels plus BG reports) and the
  arena capture waits behind the edition switch.
- Done when: `/setup` creates the PvP category once, the ladder board updates from uploads, and
  `docs/BATTLEGROUNDS_NEXT_MODULE.md` drops its stale 30 October checkpoint header.
- **Owner decision (6 November 2026): two separate ladders, never mixed points.** A **duel ladder**
  (wins/losses, win rate, streak, from `DuelResult`; the existing duel board feeds it) and a
  **battleground ladder** (from battleground reports: games, wins, win rate, kills/honorable kills
  and other stats the capture provides, per bracket), each its own message in `pvp-ladder` with its
  own scoring. Battleground stats stay labelled as player reports, not verified matches.
- **Owner decision (6 November 2026):** "arena module" means the existing **battleground/duel PvP
  module**. Build the PvP channels and the PvP ladder (duels plus battleground reports). Arena
  capture is not part of 8.5; step 0 stays as a note for later.

### Track C — Roster and membership

**C1. In Discord but not in the game guild (invite list).**
- Existing: `Character.guildRankName/guildRankAt/lastSeenAt`, `UnclaimedCharacter` (in guild, not
  linked), `src/services/link-coverage.ts` (local script only), `member-cache.ts`, roster dashboard.
- Build: `/officer roster gaps` (under `/officer`, keep `/setup` within Discord's size limit) and a
  "Discord only" filter on the roster dashboard, listing:
  1. members with a linked Forever character that is **not** in the guild roster (no fresh
     `guildRankAt` within 14 days), each with a copyable `/ginvite First Last` line (Forever
     characters have first **and** last names);
  2. members with no linked character ("ask them to link" button that sends the normal link prompt);
  3. the reverse: guild characters nobody in Discord has claimed (`UnclaimedCharacter`).
  Ignore bots and an officer-chosen list of roles (for example guests).
- Done when: the three lists match a hand check on Québec Gold, and an officer can copy all
  `/ginvite` lines in one click.

**C2. Character names visible in Discord.**
- Existing: `rank-roles.ts` (in-game rank → Discord role, loops guilds with `forEachGuildScope`);
  `/character list @member`. Nothing writes nicknames today.
- Build: opt-in nickname sync. Officer picks a format, default `Discord name (Main First)`, capped at
  32 characters; members can opt out; the bot skips the server owner and anyone above its role and
  needs Manage Nicknames (`/setup` checks it). Also a permanent **Who's who** board (one message,
  duel-board pattern) listing each member with their main and alts, for when nicknames are off.
- Done when: renaming works on a test server, opt-out restores the previous nickname, and the board
  stays one message.
- **Owner decision (6 November 2026):** default format `Discord name (Main First Last)`, for example
  `kevmister28 (Lebowski Holyroller)`, main only. Discord caps nicknames at 32 characters, so fall back
  in order: drop the space before `(`, then shorten the last name (`kevmister28(Lebowski H.)`), then
  first name only (`kevmister28(Lebowski)`); only if that still does not fit, shorten the Discord name
  with `…`. Alts stay on the Who's who board (bots cannot write Discord's personal member notes).

**C3. Visual guild roster (classes and professions).**
- Existing: `/guild-health` text (`buildComposition`, level bands, retention); roster dashboard
  filters and `professionCoverage`; `score-card.ts` roster layout.
- Build: a roster card (image) with class counts by level band (class colours) and a profession grid
  (how many crafters per profession, max skill, gaps), shown by `/guild-health` and as charts on the
  roster dashboard web page. Optional permanent board in an officer channel.
- Done when: card renders for 0, 1 and 150 members without overlap; numbers equal `/guild-health`.

**C4. Professions on the guild roster (requested 6 November 2026).**
- **Recommendation:** show professions in the roster, not in notes by default. Guild notes are 31
  characters, are often already used by other addons or for main/alt names, and editing them
  needs officer permission. Guilded already shares professions by addon message.
- Build: (1) professions and skill as icons in the roster view (C3 web dashboard and the addon's
  roster window) and in the tooltip when hovering a name in Blizzard's guild roster; (2) an
  **opt-in officer tool** "write professions to public notes" using the existing reviewed note
  action (`Modules/RosterTools.lua`, one click per batch): it writes a short tag such as
  `Alch300 Herb300` only into notes that are empty or already carry the Guilded tag, shows a
  preview first, and never touches officer notes.

**C5. Promotion panel: Initiate → Member (requested 6 November 2026).**
- Existing: one-click reviewed promote in the addon (`RosterTools.lua`, `RosterAdmin.lua`); in-game
  rank → Discord role sync (`src/services/rank-roles.ts`); the officer bridge brings bot data into
  the addon.
- Build: officers set the rule with `/officer promotion` (default: in the Discord server, at least one
  linked character, rank "Initiate" for 7+ days; optional minimum level or activity). The bot
  computes **Ready to promote** and **Not in Discord yet**; officers see it as (1) a weekly list in the
  officer channel (opt-in) and (2) an addon **Ready to promote** panel, fed by the officer bridge,
  with one **Promote** click per member. After the in-game promotion, `rank-roles` updates the
  Discord role by itself, so nobody edits roles by hand.
- Done when: the list matches a hand check, and promoting in game changes the Discord role on the
  next sync.

### Track D — Artisans' Gallery and "last seen"

**Recommendation:** one **Artisans' Gallery** built on data we already store, shown in three places,
instead of a new database. Recipes come from `RecipeKnown` (item ids, `scannedAt`), skills from
`ProfessionSkill`, cooldowns from `ProfessionCooldown`, offers from `CraftOffer`.

**D1. Gallery web page** (guild tools site, signed-in members of that guild only): search by item,
reagent or crafter; each recipe shows icon and quality (reuse the item-preview data), every crafter
who knows it, their skill, "last seen", open offers and a **Request** button that creates the normal
craft request. Crafter cards: professions, skill, notable recipes, cooldowns ready.

**D2. Discord:** keep the craft forum. Add one auto-updated post per profession (duel-board pattern,
one message each) listing recipes → crafters with last seen; replace the current top-3 directory text
(`profession-directory.ts`). `/craft who` adds last seen and sorts recently seen crafters first.

**D3. Last seen everywhere.** Use `Character.lastSeenAt` (fallback `RecipeKnown.scannedAt`) in
`findProfessionHolders`, `/craft who`, the directory, the gallery and the in-game tooltip (track E3
reads the same value from the guild roster). Show it as "today", "2 days ago", "3 weeks ago".

- Done when: searching an item finds every crafter who knows it, last seen matches the roster, and
  requests from the gallery land in the existing craft board flow.

### Track E — Addon quality of life

**E1. Guild events in the Guilded chat tab.**
- Existing: `Modules/ChatTab.lua` (tab for Guilded's own output); `GuildLog.lua` (game guild log);
  `Presence.lua`.
- Build: echo guild **join, leave, kick, promote/demote, come online, go offline** into the Guilded
  tab, matched from `CHAT_MSG_SYSTEM` with the game's own global strings (`ERR_GUILD_JOIN_S`,
  `ERR_GUILD_LEAVE_S`, `ERR_FRIEND_ONLINE_SS`, `ERR_FRIEND_OFFLINE_S`, ...) so every locale works, only
  for guild members. Class-coloured names, a timestamp, and a toggle per event type in settings
  (all on by default; online/offline can be set to officers-only view).
- Done when: Lua tests cover the pattern matching for English and French strings; in game the lines
  appear in the tab and not twice in General.

**E2. Minimap button shortcuts.**
- Existing (`Modules/Minimap.lua`, `minimapClick`): left = tools window, right = check my gear,
  alt = guild map, drag = move. Shift and Ctrl unused; only left and right buttons registered.
- Build (proposed, simplest to remember):

  | Click | Opens |
  | --- | --- |
  | Left | Guilded window on the last page used |
  | Right | Quick menu: Raid signups, Loot and standings, Dungeons, Crafting search, Guild map, Race to 60, Settings |
  | Shift + left | Dungeon groups / finder |
  | Ctrl + left | Check my gear (moved from right) |
  | Alt + left | Guild map (unchanged) |
  | Middle | Settings |

  Tooltip lists every shortcut plus live status (sync waiting, unread board posts). Keep the addon
  compartment entry in step with the same actions.
- Done when: every click works out of combat and does nothing protected in combat; tooltip text in
  French too.

**E3. "Last seen" in the Crafted by tooltip.** Read `GetGuildRosterLastOnline` for crafters (online
now = "online"), cache it in SavedVariables with the time it was read, and add it to the compact
Crafted by line (8.4.6 #375) without making the tooltip taller.

**E4. "Get the companion" in game (requested 6 November 2026).** Addons cannot open web pages, so
the addon shows a copy box with the short link (`guilded.kcaron.top/companion/`) and the stable
direct link, on the Home page and in Settings, plus a gentle reminder at most once a week for members
whose characters have not been uploaded by their own companion in 7 days (the officer bridge tells
the addon who that is). The reminder says what syncing gives them and can be turned off.

### Track F — Companion

**F1. Problem alert with the fix and a report to copy.**
- Existing: Activity page, "Review support summary" (`syncDiagnosticPreview`), save diagnostics as a
  file; `companion/sync-status.mjs`; bot error references (`/report bug`).
- Build: a red **!** on the window header and tray icon when a check fails, opening a Problems panel.
  Each problem: one plain sentence, **How to fix** steps, a **Fix it** button where possible, and
  **Copy report for the developer** (the privacy-reviewed summary plus a short reference, copied to
  the clipboard; optional "Send to developer" that files it like `/report bug`). Checks: addon not
  installed or wrong edition folder, saved file missing or not updated after `/reload`, WoW running
  during an update, sign-in expired, upload rejected (with the server's reason), companion outdated,
  no internet / bot unreachable.
- Done when: each check has a unit test that triggers it and a screenshot in the PR.

**F2. Simpler settings.** Keep visible: connection status, Sign in with Discord, WoW saved-data
(Detect/Browse), start with Windows, automatic updates, Check for updates. Move under **Advanced**:
bot address and pairing code ("older companions or your guild's own bot"), Battle.net (already hidden
for Forever), manage devices, reset/remove data, realm and guild filters, interval. Hide pages a
member does not use (Pricing, Cores, Reserves, Wishlist) until the guild uses those features.

**F3. Less friction when linking** (open items 7-10 of
[the member journey audit](docs/MEMBER_JOURNEY_AUDIT_2026-11-05.md)):
- folder picker that starts at the WoW install root and finds the Forever account folder itself,
  including several accounts (pick one per character);
- after the first companion link, a Discord confirmation ("You're linked: First Last, Second Last");
  **owner decision (6 November 2026):** send the member a **DM** (clearer than a delayed line); this
  is an owner-approved automatic message, so it is on by default, once per member, and quiet if
  the member's DMs are closed;
- `/guilded verify`: show "waiting for a guildmate's companion" vs "linked" in game, and keep the code
  in the guild digest until it is heard instead of losing it when nobody is online;
- companion offers to install or update the matching addon (WoW closed check, correct edition folder).

**F5. Store companion updates itself (owner request, 6 November 2026).** Today a Store install
shows a button that opens `ms-windows-store://downloadsandupdates` (`companion-app/main.cjs`), and
Windows' own Store auto-update installs it later, often hours afterwards. Build: when
`process.windowsStore` is true, call the Windows Store API from the packaged app
(`Windows.Services.Store.StoreContext`: `GetAppAndOptionalStorePackageUpdatesAsync`, then
`TrySilentDownloadAndInstallStorePackageUpdatesAsync` on Windows 11 and Windows 10 2004+; on
Windows 10 1607-1909, where the silent call does not exist, `RequestDownloadAndInstallStorePackageUpdatesAsync`,
which shows one small Store "Update" prompt instead of opening the Store; Windows 7/8 cannot run
Store apps or current Electron, so those members use the direct download), at most once every 6 hours
and when WoW is not running, and restart the companion quietly after it closes. Fall back to the
current button when the call is unavailable or fails. Mark future Store submissions' packages as
mandatory in Partner Center so the API reports them as required. Needs a real Store install to
test; the direct-download build already updates itself (8.4.7).

**F4. Fresh computer test.** Run the member path end to end on a clean Windows profile (Windows
Sandbox on the owner's Windows 10 Pro for the companion and folder steps; a real second PC for the
Store and WoW steps). Time each step, screenshot each screen, fix what confuses, and rewrite
`docs/MEMBER_INSTALL.md` (the French paragraph still lists all five editions). Record results in
`docs/FRESH_INSTALL_MEMBER_TEST.md`.
- Done when: a non-technical member can go from the Discord prompt to "Everything is linked" in under
  10 minutes with no question to an officer.

### Track L — Effortless linking (owner request, 6 November 2026)

**Goal:** a member goes from the Discord prompt to "linked, with my characters" in about 2 minutes
alone. Measured on a fresh PC today: about 25 minutes with help, and at least 5 places where a
member alone would stop. The owner's standing preference is the fewest steps, automatic where
possible, with a DM and an undo. Builds on F1-F5; same files (`companion/`, `companion-app/`, site
`/me/companion`, the bot's link-request expiry).

| # | Item | Status |
| --- | --- | --- |
| 1 | Find WoW on any drive (all drives, Battle.net install record, `.build.info`); pick the account `Guilded.lua`; list several if found; say when none; Browse starts at the WoW root | in Track F fix list |
| 2 | Install or update the addon from the companion (checksum-verified), and say when it's missing | done (#403) |
| 3 | Account not in the guild's Discord: detect it, show a **Join Québec Gold** invite button, then continue the link by itself. Later: accept by in-game guild membership | next |
| 4 | "Connected as <name>" with avatar and "Not you? Switch"; sign in through the Discord desktop app when possible | next |
| 5 | Browser opened behind the windows: bring it forward, plus a "Waiting for your browser… Reopen / Copy link" panel and a taskbar flash | in Track F fix list |
| 6 | One Discord click, not two (go straight to sign-in when coming from the companion) | in Track F fix list |
| 7 | Link request lasts 15 min, with a countdown in the companion and on the page and a Restart button | in Track F fix list |
| 8 | Warn ahead about Discord's "new login location" email check; offer QR-code login | next |
| 9 | Never say "Everything is linked" unless Discord, the guild server and at least one character are confirmed; otherwise a checklist (Discord ✓ / server ✗ Join / character ✗ play and `/reload`) | in Track F fix list |
| 10 | One live source of truth for status (companion home, website "Mon Guilded", the browser box) | in Track F fix list |
| 11 | All errors translated, in friendly words ("Guilded's server is restarting, retrying in 1 min") | in Track F fix list |
| 12 | Partial status: upload OK / rankings delayed; server-side issues never turn the member's badge red | next |
| 13 | Explain where characters come from (play with the addon, `/reload`; Battle.net optional on Forever), plus a **Detect now** button that waits for the next save | next |
| 14 | A big success screen mirroring the DM, and in game "Linked to Discord as … ✓" after the first sync | next |
| 15 | First-run wizard, 3 steps (Discord → server → character) with progress; each step has "Something's wrong?" running diagnostics, plus one-click "Copy support summary" | next |

**Done when:** a non-technical member on a fresh PC, with WoW on a non-default drive and a Discord
account that isn't in the guild yet, links without help in about 2 minutes, measured by the
second-PC tester.

### Track G — Server and guild statistics

**Recommendation:** charts on the guild tools web page first, Google Sheets as a live feed, not the
other way round. A Sheets API integration needs Google service-account credentials the repo must not
hold; `IMPORTDATA` needs none.

- Existing: `/stats`, `guild-stats.ts`, `weekly-report.ts`, `/guild-health`, `/officer export` CSVs,
  `MemberActivityTotal`, `CommunityParticipationDay`, companion spreadsheet export.
- Build:
  1. `GuildStatSnapshot`, written once a day per guild: Discord members, members active (messages,
     voice), linked members, guild roster size, online peak (from uploads), level distribution,
     class counts, level 60 count, raids and dungeon runs that day.
  2. A **Statistics** page on the guild tools site with line and bar charts (members over time,
     activity, levels, classes, professions); officers only by default.
  3. A read-only CSV feed per guild (`/officer stats feed` shows the URL with a revocable key) that
     an officer pastes into Google Sheets with `=IMPORTDATA("…")`; Sheets then draws its own graphs.
     Ship a ready-made Sheet template link in the doc.
  4. `/stats server` embed with a small chart image (score-card renderer).
- Done when: 7 days of snapshots draw correctly; the CSV loads in Google Sheets; revoking the key
  stops the feed.
- **Owner decision:** later direct Google Sheets writing (needs a Google Cloud service account the
  owner creates). Not part of 8.5.

### Track H — Ideas from Kinfolk Guild Hub (later; pick before building)

Kinfolk ("KinFolk: Guild Hub", CurseForge, Forever, 0.18.16 on 5 November 2026) is **All Rights
Reserved**: reuse ideas only, never code, text, layout, art or the name. Guilded already matches or
beats it on loot/EPGP, crafting, the Discord bot, linking, dungeon scores, duels and the guild map.
Worth adopting, most useful first:

1. **Built (9.0.0):** **Events with RSVP in game:** sign up / tentative from the in-game calendar with role and class
   counts, mirrored to the existing Discord raid signups (we have signups; the in-game side is thin).
2. **Built (9.0.0):** **Recruiting kit:** recruit records, editable interview questions, recruiting posts with a shared
   guild cooldown, building on `/mod recruit` and the officer Prospects window.
3. **Built (9.0.0):** **Levelling partners:** "near your level and zone" list with a whisper button (folded into B1).
4. **Built (#508):** **In-game guild board** for officer posts and polls, mirrored from Discord polls. Built 7 November
   2026 (`docs/GUILD_BOARD.md`): Guild board page, `/poll news`, `/poll board`, votes from the game.
5. **Done (9.0 rule 5):** **Per-guild module switches** set by officers (extend the announce off switch). Every 9.0 feature has officer and member off switches.
6. **Short class notes** labelled confirmed or early advice (not planned, low priority, content upkeep).

### Track I — WoW Forever armory (spike first; requested 6 November 2026)

Blizzard's Forever armory is live at `worldofwarcraft.blizzard.com/en-us/forever/{us,eu,kr,tw}/armory`
(characters from level 10). What we know: the page is a client-side app; `robots.txt` only blocks
login pages; no public Forever API namespace has been announced, and Blizzard's Profile API never
covered Classic characters before. Character URL pattern, name encoding (Forever first **and** last
names) and guild pages are **unverified**.

**Recommendation:** use it only through an official route, and only as optional enrichment. The addon
and companion stay the source of truth; nothing breaks when the armory is down or changes.

- **I0. Spike (blocks everything else, ~1 hour):**
  1. The owner opens one real Forever character page and one guild page in a browser with DevTools →
     Network, and saves the URL patterns and any JSON request names (no cookies or tokens copied).
  2. With the existing Battle.net developer app (`docs/BATTLENET_SETUP.md`), test whether
     `profile-forever-us` / `dynamic-forever-us` (or similar) namespaces answer for a known character.
  3. Read Blizzard's website and API terms on automated access. Record all three answers in
     `docs/FOREVER_ARMORY.md`.
- **If an official API covers Forever:** (a) `/character link` checks the character exists and shows
  its level, class and guild before saving; (b) a daily guild-roster import fills levels for members
  without the addon (feeds B1 race to 60 and C1 roster gaps); (c) `/armory First Last` lookup and an
  armory link on every character card, profile and the Artisans' Gallery.
- **If only the website exists:** add armory **links** (character cards, `/character list`, gallery,
  race board) and no automated reading. No scraping of undocumented endpoints.
- Battle.net sign-in stays hidden for Forever members until I0 proves it links Forever characters.

### Track J — Call for help (world PvP), requested 6 November 2026

**Goal:** a member being ganked presses one button and the right guildmates know at once, in game
and in Discord.

**Recommendation (who gets alerted):** guildmates with Guilded who opted in as **Defenders**
(default on for level 60s, off below level 40, a member setting), within the same zone, sorted by
distance when the guild map knows both positions. Everyone else in the guild sees one quiet chat line.

- **Existing:** guild map position sharing (`Modules/GuildMap.lua`, default on, paused in instances
  and combat, so the last position before combat is still known); the paced addon-message queue
  (`ns.comm.send`); the Guilded chat tab; Québec Gold's **Blizzard-native guild chat ↔ Discord link**
  (`#chat-guilde`), which already carries guild chat into Discord with no bot involvement.
- **Build, addon:**
  1. Trigger: `/guilded help`, a key binding, the minimap quick menu (E2) and a **Call for help**
     button that appears for 20 s when an enemy player damages you outside a battleground
     (`COMBAT_LOG_EVENT_UNFILTERED`, hostile player source). Never sends by itself.
  2. Message (prefix `GuildedSOS`): caller, zone, subzone, map position if known, level, attacker
     names/classes/levels seen in the combat log, time.
  3. Receivers who are Defenders get a raid-warning-style banner, a sound, distance and direction
     when known, a map pin, and **On my way** / **Can't** buttons; the caller sees who is coming.
     Others get one line in the Guilded chat tab. No secure or protected action (works in combat).
  4. Optional **Also post in guild chat** (caller's choice, default on): one short guild-chat line
     such as `[Guilded] Help! Lebowski is under attack in Duskwood (2 Horde, 58-60)`. Through the
     native link it appears in Discord immediately.
  5. Anti-spam: one call per caller per 2 minutes, an "all clear" button, auto-expiry after 5 minutes.
- **Build, Discord (optional, opt-in per server):** a `@Defenders` role ping in a chosen channel.
  The addon cannot reach Discord itself and SavedVariables are only written on reload or logout, so
  live pings need the companion: it watches the game's chat log file (`Logs/WoWChatLog.txt`, written
  live while `/chatlog` is on) for the `[Guilded] Help!` line and forwards it to the bot.
  Feasibility of the chat log on Forever is step 0 of this part.
- **Done when:** Lua tests cover the trigger, cooldown and receiver filter; in game, two clients in
  the same zone see the banner within 2 seconds; the guild-chat line shows in Québec Gold's Discord.

### Track K — Addon-only members still sync (and sync is as good as other addons)

**Goal:** a member who never installs the companion still has their data (characters, levels,
professions, recipes, dungeon runs, duels, attendance) reach Discord and the website, through any
guildmate whose companion is running.

- **Existing:** member ledger sync on by default (`LedgerSync.lua`, `LedgerDigest.lua`,
  `LedgerRelay.lua`: officer receipts, whisper delivery, digest checks), the officer bridge for the
  other direction (`docs/OFFICER_COMPANION_BRIDGE.md`), `/guilded verify` for linking without a
  companion, and the provisional/trusted upload rules in `src/services/character-verify.ts`.
- **Build:**
  1. Audit, field by field, which member data travels by addon message today and which only leaves
     the PC through that member's own companion. Write the table in `docs/ADDON_ONLY_SYNC.md`.
  2. For each gap, add the field to the guild digest or relay, with provenance (who saw it, when)
     so the bot can mark relayed data "reported by a guildmate" and prefer first-hand uploads.
  3. Compare with how other guild addons sync (findings below) and adopt what is better: chunking,
     throttling, version checks, conflict rules.
  4. Show in game which guildmates have a companion syncing ("Synced via Lebowski, 2 h ago").
- **Done when:** in a two-client test, a member with no companion gets their level, professions and
  a dungeon run onto the website through the other member's companion.

**What other addons do (research 6 November 2026; search snippets, not code review):**
- **GRM** syncs over GUILD addon messages, needs matching versions, sets edit rights by rank, and on
  Retail can no longer edit public/officer notes (it keeps its own "custom note"). Whether Forever
  still allows addon note edits must be tested in game before C4's note tool ships.
- **CEPGP/EPGP** store standings in officer notes, so other addons must never write officer notes.
- **Guildbook, GuildCrafts, Recipe Registry, Profession Master** share professions by addon message
  after each player opens their profession window; none writes notes. GuildCrafts prunes data not
  refreshed in 45 days and notes that GUILD addon messages are not delivered inside instances.
- **No guild addon uploads to a website**; Raider.IO and Warcraft Logs use their own desktop apps.
  So Guilded's companion relay is already ahead. The lesson is to make every relayed record
  self-describing (author, time, id) so the bot can deduplicate and trust first-hand data first.
- Adopt for Guilded: an explicit addon version check with a "please update" line, stale-data pruning
  with a visible age, and queueing sends while in an instance until the player is back outside.
- **Call for help:** WarlordsPvP has a manual SOS (command, minimap click, button) that posts zone,
  coordinates and nearby enemies to guild chat with a 10 s cooldown; Spy2 detects enemies from the
  combat log. No addon alerts opted-in guildmates with a banner and "On my way" replies, so Track J
  would be new. Write it from scratch: these addons are references for ideas only.
- **Promotions:** GRM records promotion dates and has promote macros but no "ready to promote" list,
  so C5 is new work. Test in the Forever client that promoting from an addon click works with the
  officer's Promote permission.

### Release blocker — the companion upgrade loses settings (found 6 November 2026, evening)

Installing the 9.0 candidate companion over 8.4.7 on the second PC lost the Discord link and the
WoW folder, although `config.secure` was still on disk, unchanged. Every member would have to set up
again. Track F is finding the root cause and making upgrades always keep settings (never overwrite
after a failed read, a `.bak` before migrations), with an 8.4.7 → 9.0 regression test. The retest is
a true upgrade on the second PC (its old config is backed up).

### Release blocker — Forever characters keyed by first name only (found 6 November 2026)

A live two-PC test showed that on WoW Forever every key uses only the first word of a character's
name, so alts that share a first name (the owner's "Lebowski Holyroller", "Lebowski Highspirits"…)
collapse into one entry: ledger account, dungeon runs, duels, recipes, roster, relay, the bot's
`Character` row and every name-keyed table. Track K is switching Forever keys to the full
"First Last" name, with a no-loss migration (dry run first, ambiguous rows flagged for an officer,
legacy ledger history kept on an officer-assigned account) and backward compatibility for 8.4.x
addons. Details: `docs/FOREVER_NAMES.md`. The relink and second-character test waits for it.

### 9.0.0 release checklist (coordinator; review 6 November 2026, evening)

**Work still open (PRs into `release/8.5-candidate`):**
- Track F: #415 (support summary); then the setup wizard + Repair + slimmer companion (batch 3 #3/#4).
- Track J: no-addon credit by character (follow-up to #418); then party invites in call for help (batch 3 #7).
- Track B: separate duel/BG channels (batch 3 #10). Track C: item previews (batch 3 #2), then the bot feed for the promotion panel.
- Track D: gallery Request/Details + profession display (batch 3 #9/#11). Track A: always-share, keep only "Delete my data" (batch 3 #8).
- Track I: Armory links on character cards. New sessions: Season 2 plan (batch 3 #1), guild invite queue (batch 3 #13/#14).
- Kinfolk ideas (Track H) stay unscheduled until the owner picks some.

**Owner actions:**
- On the server, after a backup: `npm run names:forever` (preview, then `-- --apply`), and the pre-launch cleanup preview/apply (#419, `docs/PRELAUNCH_CLEANUP.md`).
- Decide whether `#course-au-60` in Québec Gold stays public.
- Merge or close on GitHub (agent merges into main were blocked): #388 site pointers to 8.4.7; close the superseded #394 and #396; review dependabot #407.
- Microsoft Store: 8.4.7.0 after 8.4.6.0 certifies, then 9.0.0.0.
- Google Play account (USD 25) when ready (`mobile/README.md`).
- Change the Discord password used for testing.

**Testing still owed:**
- Québec Gold nickname sync (hourly) and the bot's Manage Nicknames permission.
- The two-PC window with the 8.5 addon on both PCs: duel, Defender banner, chat-tab online lines.
- The relink + second-character test (after the 8.5 companion release).
- The live item-preview step 0.
- Uninstall on the second PC (last).

**Release steps:**
1. Merge the last PRs.
2. Full suite.
3. Bump to **9.0.0** once (README, CLAUDE.md, ROADMAP current stage, CHANGELOG, `.toc`, companion `package.json`).
4. Remove `FEATURE_PREVIEW_GUILD_IDS` from the server, and delete `src/services/feature-preview.ts` and its callers in the release PR.
5. Deploy, then GitHub release, CurseForge (`node scripts/curseforge-upload.mjs`), Store.
6. Website refresh and screenshots (final phase 1).
7. Phone app (Track M).

### Owner requests, 6 November 2026 (afternoon)

- **Delete the pre-launch season and all beta characters.** They still appear in Québec Gold's professions, the race to 60 and the unlinked characters. Track K is building a cleanup script: preview first, `--apply` after a backup, never touching EP/GP history or Season 1. See `docs/PRELAUNCH_CLEANUP.md`.
- **Crashin's Ragefire run didn't credit Xaldin or El Pirata.** Track J is investigating how party members get run credit (linking, two-word names, validation) and will fix it.

### Owner requests, 6 November 2026 (batch 3) — recommendations and owners

| # | Request | Recommendation | Owner |
| --- | --- | --- | --- |
| 1 | Verify dungeon scoring; adaptive first season, Season 2 on 9 December with better estimates | Season 1 keeps its frozen rules (current-v1) for fairness, but the bot records real run times per dungeon and bracket. Season 2 starts **9 December** (Forever's first raids) on targets computed from Season 1's real times (median and percentiles), published in advance. An analysis doc first: `docs/DUNGEON_SEASON_2_PLAN.md`. | new session (Sonnet) |
| 2 | Item links `[Item]` from in-game guild chat shown with stats in Discord; same in profession posts, not crowded | The item-preview feature is already built and off (`docs/ITEM_PREVIEWS.md`). Verify the webhook in the Blizzard-linked channel (step 0), then turn it on for Québec Gold. Profession posts get compact one-line items, with full stats on a button ("Details"). | Track C |
| 3 | Companion repairs and links itself; a simple link + install wizard that auto-updates | One **Guilded Setup**: installs the companion **and** the addon, finds WoW, signs in, links, then auto-updates both. A **Repair** button re-checks files, folder, sign-in and pairing and fixes what it can. Builds on Track L. | Track F |
| 4 | Remove extra things from the companion that the phone app will cover | The companion keeps only sync, status, linking, addon install and updates. Raid planning pages (Cores, Pricing, Reserves, Wishlist, Leaderboards) leave the companion and open the website instead, until the app covers them. | Track F |
| 5 | Start the Google app verification, free or very low cost | **Google Play:** a developer account costs a one-time USD 25 plus free identity verification. A new personal account must run a closed test with 12 testers for 14 days before going public (the guild can be the testers). No Google Cloud OAuth verification is needed, because Guilded uses no Google sign-in. Owner-only steps; the plan goes in `mobile/README.md`. | coordinator (doc) + owner |
| 6 | App: heat map of last-seen guild members | Already Track M item 3, on by default. | Track M |
| 7 | Call for help: see who is in the same zone and invite them to the party | The guild roster already gives every online member's **zone** (no addon needed). The caller's banner lists online guildmates in the zone, with **Invite** buttons (party invite on click; WoW only allows invites from a click). Defenders get **Join** (whisper "inv") and **Invite caller**. | Track J |
| 8 | Remove the privacy options: everything (stats, badges) is shared, always on | Done the simple way: no per-feature sharing switches; everything is shared within the guild and on public boards. One exception: keep a single **"Delete my data"** request, because the Microsoft Store privacy policy and Discord's developer terms require a way to remove personal data. Update `docs/PRIVACY.md` and the Store listing text. | Track A |
| 9 | Link profession chats so a member can request a craft from the gallery | In the gallery and the profession posts, each item gets **Request** (opens the existing craft request, prefilled) and **Details** (stats). The request thread pings the crafter once. | Track D |
| 10 | Separate duels from battlegrounds (channels, stat cards) | Separate `duel-ladder` and `bg-ladder` channels and cards. Existing Québec Gold channels are adopted, not duplicated. | Track B |
| 11 | Better profession names in Discord | Profession icon, name and skill bar per crafter, grouped by profession, with a short legend. Research first, then apply to the directory, the gallery and the posts. | Track D |
| 12 | Full names on the race to 60, and remove the beta characters | Full names done (deploy 3). Beta cleanup: Track K #419. | done / Track K |
| 13 | Québec Gold: remove `#wow-personnage`, use `#invitation-guilde` for in-game names; tell officers in game who needs an invite; ✅ reaction once invited | New **guild invite queue**: a member posts their full character name in `#invitation-guilde`, and the bot reads it and adds it to an officer list. In game, the officer addon shows **To invite** with an **Invite** button (guild invite on click). The bot adds ✅ on the message when the character shows up in the guild roster (or when an officer reacts ✅). `#wow-personnage` is removed by the owner's `/setup` action, after its messages are archived. | new session (Sonnet) |
| 14 | DM when a member takes the World of Warcraft role, asking for their full character name in `#invitation-guilde`; update that channel's description | Part of 13: one DM per member per role grant, with a link to the channel. The channel topic is updated (EN/FR) by `/setup`. | same as 13 |

### Release step — in-game testing by desktop control

After the track PRs are merged into the 8.5 candidate, one Sonnet tester session runs
[the 8.5 game test plan](docs/V8_5_0_GAME_TEST_PLAN.md) on the owner's PC: WoW Forever in windowed
mode, entering from the character screen as Lebowski Holyroller. To save cost it reads the chat
log, saved data and Discord page text, and takes about a dozen screenshots in total.

### Final phase 1 — new screenshots and website refresh (after all tracks are merged)

Owner request, 6 November 2026. Once 9.0.0 is feature-complete:
1. Take fresh screenshots in game (race board, PvP ladder, call for help banner, chat tab, minimap
   menu, roster card, Artisans' Gallery, companion Problems panel and settings) and in Discord.
   Sanitize names that are not Québec Gold members.
2. Update guilded.kcaron.top and kcaron.top: features page, guides (`docs/MEMBER_INSTALL.md`,
   `docs/QUICK_START.md`), companion page (Store self-update, direct download), FAQ and `/help`.
   English and French. Merges to `main` publish the site.

### Final phase 2 — the phone app as a "glance and group" companion (Track M)

Owner request, 6 November 2026: an app to check leaderboards at work and to help group while playing.
- **Existing (`mobile/`, Expo, preview APK 0.2.0 live):** public leaderboards; companion sign-in for
  characters, reserves, wishlist, raid standings and on-device reminders. PR #345 adds the server
  side for mobile alerts and sign-in renewal.
- **Build:**
  1. **Leaderboards first:** dungeon season, race to 60, PvP ladder, duels, achievements; fast,
     cached, readable in 5 seconds.
  2. **Guild view:** roster with class/level/professions, who is online now, last seen, mains and alts,
     the Artisans' Gallery search.
  3. **World map of guildmates:** last known position of guildmates who share their map position,
     shown as dots, with a **last-seen heatmap** of where the guild plays. **Owner decision
     (6 November 2026): approved, on by default.** Each member can turn sharing off, only
     signed-in members of the same guild see it, it is never public, and a member who turns it off
     has their stored positions deleted. (This is separate from the 26 October refusal of a
     guild-wide activity-time heatmap, which still stands.) Positions only reach the bot
     when a companion uploads (at reload or logout), so they are "last seen", not live, unless the
     companion chat-log watcher from Track J is built.
  4. **Call for help on the map:** active calls from Track J shown as pins with time and attackers;
     push notification to Defenders who opted in on the phone.
  5. **Dungeon and group notifications:** a group needs your role, a vacancy in a raid you signed up
     for, your dungeon run counted, someone in the guild beat your score. Each one off/on per member.
- Ship as the next APK after PR #345 is merged, then Google Play.

### Release step — bring the Québec Gold Discord up to date (owner request, 6 November 2026)

After 9.0.0 is merged and deployed, the coordinating session turns the new features on in the
Québec Gold server and checks each one live. Opt-in switches stay off for every other server.
1. Re-run `/setup` so the PvP category (`pvp-groups`, `pvp-results`, `pvp-ladder`) and the race-to-60
   channel exist; existing battleground channels are adopted, not duplicated.
2. Turn on and check: race-to-60 board, PvP ladder board, Who's who board, nickname sync
   (`kevmister28 (Lebowski Holyroller)` style; check Manage Nicknames and role order first),
   profession posts / Artisans' Gallery, statistics snapshots and the Sheets feed.
3. Run `/officer roster gaps` and hand the `/ginvite` list to an officer.
4. Check that `/achievements` and the web page show only Forever and guild achievements.
5. Update pinned guides and the bot-guide channel text where commands changed; record the results
   in `docs/V8_5_0_RELEASE_ACCEPTANCE.md`.

---

## Carried over from 8.4 (closed 1 January 2027, draft: Kevin decides)

Everything here was read against the code and the newer lists on 1 January 2027. Nothing in it is open work of its own any more:

- 8.4.7 distribution, its Microsoft Store file and its website pointer: obsolete since 9.0.x; 10.4.0 is the public version.
- Unknown final bosses, Season 2 on current-v2 rules, `/raid signup`, `/craft claim` and the public page per guild: done (#491, #1019, #1021, #485, #522).
- Android app: published on Google Play (1.3.1, with updates sent from GitHub); what is left of it has its own lines.
- Item previews ([docs/ITEM_PREVIEWS.md](docs/ITEM_PREVIEWS.md)) and crafter offers ([docs/CRAFT_OFFERS.md](docs/CRAFT_OFFERS.md)): built and off by default, until a server wants to try them.
- Real-client acceptance (ledger sync, duels and announcements with several clients): part of the two-player check of the next version.

## Discord text audit (owner, 8 November 2026)

Keep what the bot and the docs say about Discord accurate, especially messages that name a channel.
Done in the 8 November audit: `tests/channel-names-in-text.test.ts` fails when member-facing text (bot strings, website
pages, the member install guide) names a retired channel (#bot-faq, #wow-personnage, the PvP groups channel) or a channel
`/setup` does not create; stale mentions in the docs and site were fixed. The read-only look at the live servers' topics, pins and
posted guides is in [DISCORD_TEXT_AUDIT_2026-11-08.md](docs/DISCORD_TEXT_AUDIT_2026-11-08.md); the owner or coordinator applies its edits
in Québec Gold (the bot never edits there by hand). Repeat after every channel is added, merged or retired (add the new name to
`src/setup-names.ts` and the test follows).

## Later

- Raid leader tools live in the separate **Pullscript** addon (CurseForge 1729283).
- More standalone first-run improvements: [STANDALONE_ADDON_ROADMAP.md](docs/STANDALONE_ADDON_ROADMAP.md).
- Turning other WoW editions or PoE2 back on: [FOREVER_ONLY_FOCUS.md](docs/FOREVER_ONLY_FOCUS.md).
