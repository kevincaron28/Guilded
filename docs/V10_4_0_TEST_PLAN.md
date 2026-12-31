# 10.4.0: in-game test list

Kevin, 24 December 2026: "10.4 will release after in game testing later this week so we can polish". Nothing is
released before he has tested: no version bump, no "Release 10.4.0" PR, no CurseForge, Store or website upload.
The final candidate and its checks: V10_4_0_PC_STEPS.md. What a test finds goes in the table at the end, is fixed on main, and is tested again.

What is in it: ROADMAP.md, "What a 10.4.0 release from main would hold", plus AN1, AN2, NV1, NV2 and the addon
screen polish of 24 December, and the fix for players with a first and last name (#1981: EP, GP, attendance and loot
awards; Kevin added it on 26 December), and Season 3's scoring for the end-of-run card (#1980), which shows nothing new
until Kevin switches Season 3 on. The test build comes from main after both are merged. Until the release the test build still shows version 10.3.0.

## 1. Before Kevin plays (PC session, WoW closed, never while he plays)

1. Bot: `redeploy-oracle.bat --yes` on clean, pulled main. It dumps the database first, then adds the raid supplies
   table (#1942). The PvP group posts (#1947) need the same redeploy. Check `/health`.
2. Quit the companion (tray icon, Quit), so it never looks at the addon folder while files are being copied: a missing
   `Guilded` folder at that moment makes it install the released addon.
3. Addon: back up `Guilded`, `GuildedDungeons` and `GuildedDuels` from `_forever_\Interface\AddOns`, then install the
   WoW Forever packages built from main (`build-zips.mjs`), keeping the installed `Guilded\Standings.lua` and
   `GuildedDungeons\Accepted.lua`. There are new files, so a `/reload` is not enough: WoW has to be started again.
4. Companion: run the installer built from main. The installed 10.3.0 companion does not carry the raid night check, the
   raid supplies or the size of a posted PvP group. Starting it last also shows in its log that it left the addon alone:
   `addon update not needed: up-to-date`.

### Is the test build still there?

The version number does not say: the test build and the release both read 10.3.0. The folder's date does not say either:
the companion rewrites `Guilded\Standings.lua` every few minutes. Look for `Guilded\Modules\RaidRecap.lua`: the 10.3.0
release does not have it. To be sure which build it is, compare the folder with the package it came from; only
`Standings.lua` may differ.

The companion replaces the addon by itself only when the folder is missing, its version line cannot be read, or its version
is lower than the companion's (`decideAutoAddonUpdate`). So **do not change the version line of a test build**: `10.4.0-test`
cannot be read and would be replaced by the release at once. "Reinstall addon" in the companion also puts the release back.

## 2. Alone, about 15 minutes

Turn on `/console scriptErrors 1` first. After a click that goes to Discord, type `/reload` and give the companion a
minute.

| # | Do this | It is right when |
|---|---|---|
| 1 | `/guilded`, then open every page once, in the small and the large window | Nothing is cut or covered, no error window (SP1) |
| 2 | Options page; `/guilded groups`; Raid sign-up; Loot | Buttons fit their words, in French too (SP1) |
| 3 | Hover the minimap button; open the game's group finder, calendar and guild window | Guilded's own buttons and tooltips sit where they should (SP2) |
| 4 | `/guilded raidrecap sample` | The card opens with bosses, tries, loot and names; Copy opens the full text and the X closes it (NV2). Do not press Share: it writes one line in guild chat |
| 5 | `/guilded supplies` with a raid planned | The next raid's flasks and food show; press + on one, `/reload`, and the raid post's Supplies button in Discord shows your name (NV1) |
| 6 | The same item from the Supplies button in Discord, then `/reload` | The game shows the new number (NV1) |
| 7 | `/guilded groups`, Post a group, type Battleground, Warsong Gulch, 10 players | After a `/reload` the group is in Discord with its English name and 10 places (AN2). Members see this post: use the test server, or cancel it after |
| 8 | The same with World PvP | Same; there is no Arena choice on WoW Forever (AN2) |
| 9 | Out of any group: `/guilded sim start`. On the EPGP page pick a guildmate with a first and last name and press Award EP with 5. Then `/guilded bid start 10 Lionheart Helm`, whisper yourself `10` and type `/guilded bid award`. Last, `/guilded sim clear` **before any `/reload`** | The EP lands on the full name; the Loot page shows Lionheart Helm for your full name with 10 GP charged; the clear takes both back, so nothing reaches Discord (#1981) |

Only on a test build made after the promote button fix of 27 December (the build of 26 December, ae8df2c4, does not have it):

| # | Do this | It is right when |
|---|---|---|
| 9a | `/guilded promote` as an officer, with someone ready in the lowest rank (or a second character of yours the bot lists as an alt: the Alt button). Click the button once | The button stays in its place, greyed, "Waiting for the game", for a few seconds (up to about 15), then lights up again with the clicks left. The row names the next rank |
| 9b | Keep clicking each time it lights up | The person ends at Member (or Alt), the row and the button go away, and nobody stays in Mute. If the game refuses a step, the row says "still ...: click again" within about 20 seconds |

## 3. With a raid or a group

| # | Do this | It is right when |
|---|---|---|
| 10 | An officer opens the Raid page with the raid gathered and presses Scan group | The people without a flask or food are listed under the item that fits their role; item icons and French item names are right; the list scrolls (AN1) |
| 11 | Kill or wipe on a boss, leave the raid, wait a minute | The recap opens once by itself, with the right tries and loot (NV2) |
| 12 | A raid sign-up answer, a bid, a loot council popup, a call for help | Each window is readable and its buttons fit (SP1) |
| 13 | Finish a dungeon, best one with a boss skipped | The end-of-run card and the Discord run card show the same points. Season 2 is still running, so a skip is scored as before (#1980) |
| 14 | At the end of a dungeon, leave the group but stay inside, then right-click a former member who is still there | The game's menu opens and no red Guilded error shows in chat. The Guilded line may be missing from that menu: the game hides the name |

## 4. What was found

| Date | Check | What was wrong | Fixed in |
|---|---|---|---|
| 26 December 2026 | 14 (seen by a guildmate on their own install, not on the test build) | After a finished Blackrock Spire run and the group's end, a red "unit menu ... secret string value" line in chat: the right-click menu compared a name the game was hiding. In every version since 9.6.0 | Pull request "Addon: no error on a player whose name the game hides" |
| 27 December 2026 | Reported by Kevin from the released 10.3.0; the test build ae8df2c4 has it too | The Ready to promote button went away after the first of its three clicks, so people stayed in Mute | Pull request "Ready to promote: the button stays until the right rank is reached" |
| 27 December 2026 | In-game test of build 9c73a20d: the pretend raid | `/guilded sim clear` after awards in a raid core with its own points would leave negative EP and GP, and it left the test raid's lines in the local event log | Pull request "Addon: the six faults of the 10.4.0 game test" |
| 27 December 2026 | In-game test of build 9c73a20d: Role grades page | "No graded members yet" was printed over the column titles | Pull request "Addon: the six faults of the 10.4.0 game test" |
| 27 December 2026 | In-game test of build 9c73a20d: Dungeons page of the group finder | "Best next improvement" ran into the line below; on its Guild board, "Last season" had no room | Pull request "Addon: the six faults of the 10.4.0 game test" |
| 27 December 2026 | In-game test of build 9c73a20d: Admin page | Points stayed at EP 0 and GP 0 after an award in a raid core with its own points | Pull request "Addon: the six faults of the 10.4.0 game test" |
| 27 December 2026 | In-game test of build 9c73a20d: Roster admin window | It stayed on top of every page chosen after it, and with the main window at 60% or 150% it was placed half over it | Pull request "Addon: the six faults of the 10.4.0 game test" |
| 27 December 2026 | In-game test of build 9c73a20d: Ready to promote | Long waiting rows were cut ("waiting (38 days le...") | Pull request "Addon: the six faults of the 10.4.0 game test" |
| 28 December 2026 | In-game check of build 8082125e (the six fixes above all work): Roster admin window | With no room beside the main window it opened over the menu and the page tabs | Pull request "Addon: three small faults from the second 10.4.0 game check" |
| 28 December 2026 | In-game check of build 8082125e (the six fixes above all work): Ready to promote | With two long waiting groups open, one "+75 more" for both stood under a heading that said 73 | Pull request "Addon: three small faults from the second 10.4.0 game check" |
| 28 December 2026 | In-game check of build 8082125e (the six fixes above all work): Dungeons page of the group finder | The grey rules line took two rows and touched the first dungeon card | Pull request "Addon: three small faults from the second 10.4.0 game check" |
| 31 December 2026 | Seen by Kevin while playing on build 615fee37 (since 10.0.0 in every version) | "Members are automatically invited to sign up for this event." kept coming, with one "did not add" chat line per player: Guilded tried to invite Discord sign-ups to a guild sign-up event, which takes no invites | Pull request "Addon: no more calendar popup from guild sign-up events" |
| | | | |
