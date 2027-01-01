# Guilded addon modules

Modules loaded after `Core.lua` (and `Compat.lua`, `Locale.lua`),
sharing its namespace (`local addonName, ns = ...`). Core.lua exposes
`ns.playerName`, `ns.normalizeName`, `ns.isSecret`, `ns.now`,
`ns.message`, `ns.send`, `ns.isOfficer`, `ns.isOfficerName`,
`ns.runCommand`, `ns.getSettings`, `ns.getDb`, `ns.getActiveRaid`,
`ns.groupMembers`, `ns.logDiagnostic`, and a `ns.commandHandlers` table
that modules register into to add `/guilded <action> ...` subcommands. Help
lines go in `ns.commandHelp` (a string, or `{ officer = true, text = ... }`).

## Addon message protocol

Every message is `KIND|field|field|...` on the module's own prefix. Receivers
must **ignore kinds they don't know and fields past the ones they read**, and
new optional fields are only ever **appended**, marked with a tag (like
`F:` in the readiness digest) so an empty field before them can't shift the
rest. That is what lets an older addon run next to a newer one. `/guilded peers`
lists who runs which version. Anything that would break older readers gets a
new `KIND`, never a changed one.

## Rules every module follows

The opt-in officer relay has its own versioned `REQ|1|...` / `DATA|1|...`
chunk envelope and bounded length-prefixed payload. See
[the officer bridge guide](../../../docs/OFFICER_COMPANION_BRIDGE.md) for
privacy boundaries and the two-client acceptance test.

- **Own channel.** Each module has its own addon-message prefix (16
  characters max, checked by `validate-addon.mjs`) and its own event frame,
  with the handler wrapped in `pcall`. One module failing never stops
  another.
- **Only call other modules through `ns`, guarded** (`ns.bidding and
  ns.bidding.current`), so a module that is missing or switched off is just
  skipped.
- **Module switches.** Optional modules are listed in `ns.MODULES` in
  Core.lua with the `/guilded` commands they own. Players switch them with
  `/guilded modules on|off <module>`; officers for the whole guild with
  `/guilded modules guild on|off <module>` (shared by Sync.lua). Saved settings
  only exist from `PLAYER_LOGIN`, so a module always loads and must stay
  dormant while off: its event handler (and any ticker) starts with
  `if ns.moduleActive and not ns.moduleActive("<key>") then return end`.
  Core already blocks the module's commands and help lines, and the window
  hides its tab and widgets (`module =` on a tab, `forModule(...)` on a
  widget). Adding a module = add it to `ns.MODULES`, add the file to the
  TOC (`validate-addon.mjs` checks every file the TOC lists), gate its handler.

| Module | Switch | Prefix | What it does |
| --- | --- | --- | --- |
| LootRoll.lua | always on | (none) | Soft-reserve roll-offs with SR+; optional party games are separate |
| LocalGuild.lua | always on | (none) | Officer local core/rule/roster editing and backup handover |
| Bidding.lua | `bidding` | GuildedBid | In-game GP bidding on loot |
| Recipes.lua | `recipes` | GuildedRcp | Recipes and profession cooldowns: who can craft what, shared with the guild |
| Reserve.lua | `reserve` | GuildedRes | Soft reserves: reserve items for a raid, shared list, roll between reservers |
| Loot.lua | (always on) | none | Which loot system this raid core uses, item prices, `/guilded drop`, `/guilded core` |
| Council.lua | `council` | GuildedLC | Loot council: BiS / upgrade / off-spec answers, ranked for the officers |
| Dungeon.lua | `dungeon` | GuildedDgn | Dungeon run tracking for the Dungeon Challenge |
| Calendar.lua | `calendar` | (none) | `/guilded calendar check` |
| AutoInvite.lua | `autoinvite` | (none) | Officers: `/guilded autoinvite on [phrase]`, a ready `/ginvite` line for whoever whispers the phrase (rate limited; no automatic invite) |
| SyncNow.lua | `syncnow` | (none) | `/guilded sync`, `/guilded sync auto`: save now / auto-save at safe moments so the companion uploads sooner |
| History.lua | always on | `GuildedHist` | `/guilded history`: a member's EP/GP and loot history; one officer whose PC has the records whispers it back (`REQ`/`DONE` on GUILD, `ROW` by whisper) |
| Backup.lua | `backup` | (none) | `/guilded backup` and `/guilded restore [undo]`: this guild's saved data as one `QGBKP1:` code |
| API.lua | always on | (none) | `GuildedAPI` read-only v1 for other addons and WeakAuras (see the file header) |
| Digest.lua | `digest` | (none) | Login digest: "since your last login" from saved data; `/guilded digest [on/off]` |
| Consumables.lua | `consumables` | (none) | `/guilded consumes`: who in the group lacks a flask/elixir or food; your own buffs go into your readiness snapshot; buffs are read by spell id and icon (ConsumableData.lua), hidden buffs are "unknown", never "missing" |
| RaidCheck.lua | `consumables` | (none) | 24 Dec 2026: the raid night check at the bottom of the officers' Raid page and `/guilded raidcheck`: who of the next raid's signed-up raiders lacks a flask or food (the last scan on this PC or the bot, the newer one), what fits them, its lowest auction house price and up to three guild crafters. Reads `GuildedRaidCheck` from the companion (officers' files only); never buys, whispers or posts |
| FairBench.lua | with the officers' Raid page | (none) | 31 Dec 2026: under the raid night check, who of the next core raids' sign-ups was benched in that core's last eight raids, and which roles have more sign-ups than places. Reads `GuildedFairBench` from the companion (officers' files only, `services/fair-bench-addon.ts`); advice only, never changes, whispers or posts |
| RaidSupplies.lua | `raidsupplies` | (none) | 24 Dec 2026: `/guilded supplies` and the Supplies button under the next raid on the Raid sign-up page: how many flasks and food its raiders need, price, guild bank stock, crafters, who brings some, and - / + for "I'll bring". Reads `GuildedRaidSupplies` from the companion, writes `db.supplyAnswers["raid:item"]` (latest change wins); nothing is bought, traded or whispered |
| RaidRecap.lua | `raidrecap` | (none) | 24 Dec 2026: the raid recap card and `/guilded raidrecap [on/off/sample]`: the last raid night of this character with each boss killed or its best try, tries, loot and who came. Fed by RaidProgress.lua (`onKill`, `onWipe`) and `ENCOUNTER_LOOT_RECEIVED`; keeps 12 nights in `db.raidRecap`. Opens by itself after a minute outside the raid (own switch on the card); nothing is posted without a click on Share, and nobody is listed as absent |
| LeaderSetup.lua | always on | (none) | 26 Dec 2026: the guild leader pages of the first-run window (FirstRunSetup.lua draws it) and `/guilded setup leader`: add the Discord bot (address to copy), pick the loot rule (LocalGuild.lua), put the first raid night in the guild calendar (Calendar.lua), one line for guild chat. Officers only; the calendar event and the chat line go out only from their own button |
| ConsumableData.lua | with `consumables` | (none) | Spell ids of flasks, augment and vantus runes and raid buffs, and the food icons (from Ready Check Consumables, MIT) |
| Ready.lua | always on | Guilded (`CONSUME\|`) | The Ready page and `/guilded ready`: runs on every ready check by itself, each addon reports what it carries |
| Sim.lua | `sim` | (none) | Test raid / dungeon run for officers |
| Sync.lua | always on | GuildedSync | Version check, standings, guild module switches. Officers answer `STANDREQ` after 1-5 s and stay quiet when another officer is already sending the same standings |
| OfficerBridge.lua | always on; officer opt-in | GuildedBridge | Core rules/pools/rosters and upcoming raids from an officer's companion; guild-bound cache and late-login requests. `CAP|2` before `REQ|1` asks for the compact `DATA|2` (printable text as is, other bytes `%XX`); `DATA|1` (hex) still goes to older addons |
| LedgerSync.lua, LedgerDigest.lua, LedgerRelay.lua | on by default for members, in-game-only mode | GuildedLedger | Always on (no off switch). Officers supply original awards and reversals. Members can forward recent batches whose SHA-256 digest the recipient received directly from an officer. |
| GuildMap.lua | `guildmap` | GuildedMap | 5.0: guildmates as dots on the world map and minimap (`P\|map\|x\|y\|class\|level`, `G` = gone, `Q` = rate-limited position refresh); `/guilded map share\|show on\|off` |
| Scores.lua | `scores` | GuildedScore | 5.0: a dungeon score per player from recorded runs (best run per dungeon), on tooltips; `S\|score\|dungeons`; `/guilded score [player\|top]` |
| GuildLog.lua | `guildlog` | (none) | 7.5.0: the game's guild event log saved past its short window; `/guilded guildlog` |
| Hardcore.lua | `hardcore` | (none) | 10.1: the player's own Hardcore characters, their time alive (after `/played`, plus the time seen since) and their death; uploaded for the Discord death card and boards; `/guilded hardcore on/off` |
| Graveyard.lua | `hardcore` | GuildedHC | 26 Dec 2026: the Hardcore page under Guild and `/guilded graveyard [sample]`: the guild's fallen and who is longest alive, from guildmates' addons (`A` living, `D` fallen, `Q` digest question at login, `X` stopped sharing) and the game's own death line for guild members. Listed only on a Hardcore character; silent on every other one. The file header says what it can and cannot know |
| Recruit.lua | `recruit` | GuildedRec | 7.5.0: officers' prospect list (the automatic welcome whisper was removed in 9.2) |
| ChatTags.lua | `chattags` | (none) | 7.5.0: personal opt-in, an alt's main name in guild/officer chat from the standings' account groups |
| GuildBank.lua | `guildbank` | (none) | 7.5.0: snapshot of the viewable guild bank tabs and gold when opened; `/guilded gbank` |
| PugCheck.lua | `pugcheck` | (none) | 7.5.0: inspects non-guild group members one at a time (out of combat) for item level, enchants and empty slots |
| PasteBox.lua | always on | (none) | 7.5.0: the multi-line paste window imports use |
| LootImports.lua | `imports` | (none) | 7.5.0: softres.it lists into Reserve.lua (`ns.reserve.importEntries`) and That's My BiS priorities onto tooltips |
| Perf.lua | always loaded; personal opt-in | (none) | 7.5.0: `/guilded perf`, timings of Guilded events and commands plus message-queue depth while on |
| GameAchievements.lua | `milestones` | (none) | 9.1: records every WoW Forever in-game achievement (category 15425 skipped) as an `ach` milestone with its name and date, silently at the first scan, the newest announced; uploaded with the milestones |
| SecretAchievements.lua | `milestones` | (none) | 16 Nov 2026: secret achievements recorded as `secret` milestones (first: killed by the Son of Arugal); no combat log: a read-only poll of units attacking the player, matched at PLAYER_DEAD; one line per new "killed by" secret |
| Minimap.lua | always on | (none) | Minimap button and tools window |
| LootAnswers.lua | with the Loot and Council pages | (none) | 26 Dec 2026: the live bids or council answers as rows (rank, player, answer, PR, notes) with an Award or Vote button each, 6 a page; the first press asks "Confirm?" for that player, the second runs the module's own `award` command |
| StandingsTable.lua | with the Standings page | (none) | 26 Dec 2026: the standings as a table on the Guild page (rank, player in class color, PR, EP, GP, last raid when one is recorded), 15 a page; Minimap.lua gives it the list |
| AddonCheck.lua | Officer, Tools, Who runs which version | (none) | 31 Dec 2026: who runs which Guilded version, old ones first, with the day it was last heard (db.addonVersions). Sync.lua hands it each VERSION and VERSIONASK; an officer can ask the guild now and copy the names on an old version. Nobody is whispered in chat |

## Local guild and loot rolls

LocalGuild.lua stores local cores separately from connected rules. Edits require
an officer, in-game-only mode and no active recorded raid. All local cores use
guild-wide EP/GP. Backup/restore moves a snapshot to another officer.

LootRoll.lua handles soft-reserve rolls without GuildedGames. Ties roll again,
SR+ is included, and awarding remains a separate officer action. Party games
live only in the separate Guilded Games addon (/ggames); Guilded has no games command.

## Bidding.lua

Officer-run GP bidding: `/guilded bid start <min GP> <item> [seconds]` opens it
for the raid (addon users get a popup, pugs whisper a number), highest PR
breaks ties, then the earliest bid. `award [player]` (the leader, or another bidder at their own bid) records the loot and GP through
Core's own commands.

## Recipes.lua

Reads a profession window (`TRADE_SKILL_*` for most, `CRAFT_*` for enchanting), opening collapsed
groups and closing them again, and keeps recipe ids per player in `db.recipeBook`
(`people[player][profession] = { v, keys }`, `names`, `mats` for your own recipes,
`cooldowns[player]`, `cooldownAt`). Ids are item ids, or minus a spell id for enchants. Your own
lists go to the guild in chunks under 255 characters, one message every 1.2 s:
`R|profession|version|n|N|id,id,...`, `CDC|profession` then `CD|profession|readyAt|name`. Only
the `GUILD` channel is read, and only a player's own data is stored under their name. Shared
cooldowns (all transmutes) are merged into one line. The companion exports it as `recipes`,
`recipeNames` and `cooldowns`.

## Reserve.lua

Soft reserves. Requests made in Discord (`/loot reserve`) or on the phone arrive in the companion file
(`GuildedReserveRequests`); the keeper applies each once at login, `/reload` or unlock (`reserve.applyRemote`).
The officer who runs `/guilded reserve open` is the keeper: members' `ADD|id|name`
and `DEL|id` go to them by whisper, they check the limit and the lock, then share the list
to the guild (`STATE|open|limit|title`, `CLR`, `L|name=id,id;...` in chunks under 255
characters, `DONE` to close). Members accept the list only from an officer. Items are stored by
id in `db.reserves` (`entries`, `names`, `host`, `open`, `limit`, `title`). `REQ` on login asks
the keeper to share again. Whispers `res [link]` / `unres [link]` cover players without the addon.
Tooltip.lua adds "Reserved by ...", Council.lua ranks reservers first.

## Loot.lua

Loads what the bot knows per raid core from `db.lootRules` (Sync.lua adopts the companion's
`GuildedLoot` global: `default`, `minimumBid`, guild-wide `values`, and `cores` with `mode`, `pool`,
`reserves`, `baseGp`, `values` and, for an own pool, `players`). Item price keys are the lower-case item
name (cleaned like tooltip keys) and `#itemId`. The core being run is `settings.activeCore` (set with
`/guilded core`) or `GuildedNextRaid.core`; `settings.lootMode` overrides the system. `/guilded drop` picks
the flow: bidding, council, reserves, or priority (`ns.council.startPriority`). Only the officer's
addon needs the rules; raiders get everything they need in the message that opens the popup.

## Council.lua

Loot council answers: `/guilded council start <item> [seconds]` opens it for the
raid (addon users get a popup with BiS / Upgrade / Off-spec / Pass, pugs whisper
a word). Answers rank by tier, then PR, then time, and carry what the player
wears in that slot. `award [player] [GP]` records the loot through Core's own
commands (GP only when a price is given). Prefix `GuildedLC`: `OPEN`, `RESP`,
`ACK`, `CLOSE`, `AWARD`. EPGP priority uses the same window: `OPENP|id|seconds|price|item`, answers `want` or
`pass`, ranked by PR only, awarded by itself at the close.

## Dungeon.lua

Records 5-player dungeon runs (`DETECTED -> STARTING -> ACTIVE -> COMPLETED /
ABANDONED / INVALID`), one recorder per group, deaths reported by each
player's own addon, saved in `GuildedDB.dungeon.runs` until the bot
confirms them (`GuildedDungeonAccepted` in Standings.lua). Every WoW API
call goes through `Compat.lua`. `/guilded dungeon status|start|complete|abandon|check`.

## Calendar.lua

`/guilded calendar check`: reports whether this client's guild calendar can be
read, which decides whether calendar sync gets built. Read-only.

## Sim.lua

Officer test tools: `/guilded sim start|end|bids|clear` (fake raid) and
`/guilded sim dungeon [minutes]` (fake dungeon run). Everything is marked as
test data and removed by `/guilded sim clear`.

## Sync.lua

Version check (everyone announces their version at login; older clients are
told a newer one exists), guild-wide sharing of the bot's EPGP standings
from `Standings.lua` (accepted only from officers), and the guild module
switches (`MODS` / `MODSREQ`: newest officer setting wins).
`/guilded standings`, `/guilded version`.

## Minimap.lua

Minimap button and the tabbed tools window. Tabs and officer tools are
shown per rank and per module switch (re-checked each time the window
opens and whenever a switch changes). The Tools tab lists every module
with its switches.

The guild map opens from the minimap button's right-click menu (or `/guilded map`).
Use `/guilded map check` for sharing status, map availability and peer count. Guildmates must
run Guilded and enable sharing; minimap dots are limited to nearby players outside instances.
