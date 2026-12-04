# Addon audit, 3 December 2026 (track 3: Guilded, Guilded Dungeons, Guilded Duels)

Read-only audit of `main` at c0f8a28c (version 9.5.9) and of PR [#1331](https://github.com/kevincaron28/Guilded/pull/1331) (c382b4f2, read through git). Nothing was committed or changed, and the game and the WoW folder were not touched. It reuses `AUDIT_2026-12-02_CLIENT.md`.

**Checks run:** `node addon/Guilded/validate-addon.mjs` passed for Guilded and Guilded Dungeons. Translation coverage and French register were measured with a text scan of `Locale.lua`. The Lua tests and the full suite were **not** run. Nothing below was confirmed on a real client.

**Since the 2 December audit:** of the addon files, only `Carry.lua`, `Duels.lua`, `Promotion.lua`, `RosterTools.lua` and `Locale.lua` changed. Its addon findings 2 (backup size), 5 (refused sends) and 6 (throttling) are **still open**.

## 1. What exists today

| Addon | State | Contents |
|---|---|---|
| Guilded | 9.5.9, published | One window with member tabs plus Officer and Settings; `Core.lua`, `Util.lua` and 75 module files; about 2.3 MB, of which `Locale.lua` is 0.84 MB and media 1.2 MB |
| Guilded Dungeons | 9.5.9, published | Standalone dungeon timer, built from generated copies in `Shared/`; works without a guild |
| Guilded Duels | PR #1331, not merged, not published | Standalone duel capture, card, season ladder window, carrying; design in `docs/plans/GUILDED_DUELS_ADDON.md` on the branch |
| Guilded Games | 0.1.0 | Separate alpha, outside this audit |

- **UI:** minimap button and addon compartment, a settings page with a description for each switch, window scale buttons (`Modules/SettingsPage.lua:117-121`), windows clamped to the screen, Escape-closable windows, a first-run setup window. The main window code is `Modules/Minimap.lua` (3235 lines).
- **Sync:** about 20 addon-message prefixes, all through one paced queue (`Util.lua`, `ns.comm`). Background guild sync waits outside instances (`hold-in-instance`).
- **Send budget (9.5.9, #1321):** one budget shared by all Guilded addons: 2 messages a second, burst 8 (`Util.lua:1023`), 1 a second for 30 s after login or reload, rate cut by 40% on a refusal, back-off up to 60 s, one throttle line shown per back-off, a SEND diagnostic of the last 10 s. The 9.5.9 acceptance record still lists the in-game checks as owed (`docs/V9_5_9_RELEASE_ACCEPTANCE.md`).
- **French, German, Spanish:** 2519 entries each. All literal `L("...")` keys have a French entry; German and Spanish miss one (`Type %s to invite them.`, `Modules/InviteQueue.lua:656`). The scan does not see keys built at run time.
- **Blocked actions:** history of refusals by WoW Forever: guild notes (9.0.5), `SlashCmdList` taint breaking `/ginvite` (9.0.7), tooltips in combat (#657), world-map pins (`SetPassThroughButtons`, `Modules/GuildMap.lua:358-364`), automatic guild chat (#1061), invites and rank changes. Today's defences are strong: refusals are remembered per client build, the diagnostic records the calling file and line (`Core.lua`, `ADDON_ACTION_BLOCKED` branch), and there are taint guard tests.
- **Layers:** the Layer feature reads no layer ID (`Modules/LayerInvite.lua:12-27`); it only relies on group joining moving you to the leader's layer.

## 2. Weaknesses, ranked by harm and effort

| # | Weakness | Evidence | Harm | Effort | How sure |
|---|---|---|---|---|---|
| 1 | **A refused addon message is dropped silently, and a call for help still says "sent".** Lockdown (code 11) is retried only for items marked `retryLockdown`; urgent "interactive" items are not. `comm.send` returns true once queued. | `Util.lua:1330-1350`; `Modules/CallForHelp.lua:1002-1022` | High: lost calls for help and replies, most likely during raid encounters from 9 Dec | S | Confirmed in code; frequency unknown |
| 2 | **The throttle fix is unproven, with raid launch six days away.** All `GuildedDgn` traffic counts as high value and can spend the two reserved tokens, although the comment says receipts only. Other addons are counted only for `C_ChatInfo.SendAddonMessage` and never reduce Guilded's own budget. Only the first strike writes the traffic record. | `Util.lua:1035`, `:1095`, `:1174`; owed checks in `docs/V9_5_9_RELEASE_ACCEPTANCE.md` | High: chat flood or late sync with 40 players and their raid addons | S | Code confirmed; cause of the November flood still unknown |
| 3 | **Guilded Duels (#1331) is not ready.** The branch is 25 commits behind `main`; a trial merge conflicts in `addon/Guilded/Locale.lua` and `addon/GuildedDungeons/Shared/Locale.lua`; its shared `Duels.lua` and `Carry.lua` predate the duel-proof changes, so `duels:sync` must run again; all two-player real-client checks are owed. | `git merge-tree origin/main origin/claude/guilded-duels-addon-f7a821`; PR text | Medium: cannot ship as is | M | Confirmed |
| 4 | **The backup can be larger than restore accepts.** `dungeonBoard` is not skipped and the size is only checked on restore. | `Modules/Backup.lua:20`, `:27-31`, `:237` | Medium to high: the backup fails when needed | S | Mechanism confirmed, trigger likely |
| 5 | **French register is mixed.** The bot moved members to "tu" (#1254, #1257), but the addon was not part of that change: roughly 550 French strings still use vous or `-ez` forms, while newer strings and the Quebec lines use tu. | for example `Locale.lua:88` (vous) and `:7842-7880` (tu); the login-summary strings near the end use "ta" | Medium for a Quebec guild; very visible | M (text only) | Confirmed; the count is a heuristic |
| 6 | **Standalone addons ship the whole translation file.** Guilded Dungeons carries a full 841 KB `Locale.lua`; Duels would add a third copy of about 836 KB, for a small subset of the strings. | `addon/GuildedDungeons/Shared/Locale.lua`; branch `addon/GuildedDuels/Shared/Locale.lua` | Low to medium: download size and memory, every release | M | Sizes confirmed; memory cost not measured |
| 7 | **No handling for trial and veteran accounts.** Warcraft Wiki lists that in 1.60.1 these accounts can no longer send addon messages. No Guilded code checks for it, so sync would fail quietly (see 1). | no `IsTrialAccount` / `IsVeteranTrialAccount` in `Util.lua`, `Core.lua`, `Modules/` | Low to medium: affects invitees and returning players | S | Restriction from the wiki; behaviour not tested |
| 8 | **Large surface for a member.** About 70 slash command handlers, a 3235-line main window file, a scale setting but no resizable window. | `Modules/Minimap.lua`; no `SetResizable` anywhere | Low to medium: harder to learn and to change | L | Counts confirmed; usability judged from code, not seen |
| 9 | Some result lines may be sent to guild chat from a timer, which WoW Forever has refused before (carried from 2 Dec). | `Modules/Reserve.lua:204-213`; `Util.lua` result queue | Low | S | Suspected; needs the game |

Not re-audited: unbounded saved data (2 Dec finding 9), inbound message authorization, performance in a real client.

## 3. Competitors

Figures are from the public pages on 2-3 December 2026; CurseForge numbers are lifetime downloads.

| Competitor | What it is | Does better than us | We do better |
|---|---|---|---|
| [Guild Roster Manager](https://www.curseforge.com/wow/addons/guild-roster-manager) (5.0M, Forever listed) | Officer roster tool | Join dates, alt grouping, ban list, event log, export, macro kick tool, mouseover roster window, sync between officers | Discord-linked promotions, invites from Discord, raids, loot and boards in one product |
| [GreenWall Revived](https://www.curseforge.com/wow/addons/greenwall-revived) (25k, Forever **not** listed) | Chat bridge between co-guilds | Confederation chat, officer chat bridge, relay for members without the addon, third-party API | We have no confederation chat; our cross-guild runs and boards go through Discord |
| [RCLootCouncil](https://www.curseforge.com/wow/addons/rclootcouncil) (34.6M, Forever file 2 Dec) | Loot council | De facto standard: auto sessions, autopass, auto awards, Ctrl+scroll window scaling, profiles, many plugins | Council, bidding, EPGP, soft reserves and Discord history together |
| [CEPGP](https://www.curseforge.com/wow/addons/cepgp) and forks | EPGP | Standby EP percentage, boss pop-ups; forks add decay, alt management, GP overrides. Original stores standings in officer notes | Our ledger does not depend on notes, which addons cannot edit on Forever |
| [Details!](https://www.curseforge.com/wow/addons/details) (379M, Forever file 24 Nov) | Damage meter | Skins, profiles, plugins, polished breakdown windows | Not a competitor for features; it is a benchmark for window polish. It is also a likely neighbour on the shared send limit in raids |
| [AutoLayer](https://www.curseforge.com/wow/addons/autolayer) (1.6M, updated 30 Nov) | Auto-invite for layer requests | Public chat keyword requests, whisper templates, blacklist, session statistics | Guild-only trust, one click, tied to calls for help |
| [ForeverLayers](https://www.curseforge.com/wow/addons/foreverlayers) | Layer helper | Nothing now: **discontinued**, incompatible with recent Forever changes | Ours reads no layer ID, so it is not exposed to that change |
| [Bulo Layer Forever](https://www.curseforge.com/wow/addons/bulo-layer-forever) (280k), [Forever Simple Layer](https://www.curseforge.com/wow/addons/forever-simple-layer) (4.7k), [Forever Layer Hop](https://www.curseforge.com/wow/addons/forever-layer-hop) (73k) | Newer layer swappers | One-click swap with strangers in the zone, then leave the group; confirmation that you moved when the game allows it | Guild context. The first two say Forever now hides layer IDs; Layer Hop still describes raw IDs, so test before assuming either way |
| [Questie](https://www.curseforge.com/wow/addons/questie) (239M, Forever file 2 Dec) | UX benchmark | Minimap button with clear left, right and Shift clicks, deep but organised options, search, nine languages | Discord integration; we already have a first-run setup and a description for each switch |

Send limits: [Warcraft Wiki](https://warcraft.wiki.gg/wiki/API:C_ChatInfo.SendAddonMessage) gives 10 messages per prefix refilling 1 a second, changeable by the server, and recommends ChatThrottleLib or AceComm. Guilded uses its own budget, so it and ChatThrottleLib users each pace without knowing about the other.

## 4. Improvements proposed

### Small (before 9 December)

1. Retry lockdown for urgent messages with a short expiry, count refusals in `/guilded diag`, and say "not sent" when a call for help is refused. *The raid-night failure members would notice.*
2. Mark only run receipts as high value, not the whole `GuildedDgn` prefix. *Keeps the reserve for calls for help.*
3. Get the owed 9.5.9 evidence: one busy-guild login, one raid-sized group and the `/guilded diag` SEND line. *Tune from data instead of guessing.*
4. Skip `dungeonBoard` in backups and refuse an oversized code when it is built. *A backup must be restorable.*
5. Say once that a trial or veteran account cannot sync. *Avoids silent failure.* Add the missing German and Spanish line in the same pass.

### Medium (December)

6. Convert the addon's member-facing French to "tu", with a test like the bot's. *One voice across Discord and game.*
7. Count other addons' sends against the budget (the hook already sees them), or send through ChatThrottleLib when it is loaded. *Fits the real shared limit.*
8. Finish Guilded Duels: merge `main`, resolve the two locale conflicts, rerun `duels:sync`, do the two-player checks, then publish. *A new entry point for non-members.*
9. Generate a trimmed `Locale.lua` for each standalone addon from the keys it uses. *Much smaller downloads with no new source of drift.*
10. Questie-style minimap polish: tooltip listing left, right and Shift clicks, and open requests on the button. *Makes existing features findable.*

### Large (Q1 2027)

11. Split `Minimap.lua` and give each page its own file, then make the window resizable. *Cheaper UI changes.*
12. A shorter member surface: one searchable help and settings page, with officer commands kept out of it. *Easier onboarding than a long command list.*
13. Officer roster extras people expect from GRM: join date, alt groups and a do-not-invite history in game, built on data the bot already holds. *Removes a reason to run a second roster addon.*
14. Guild and global duel ladders in game from the companion's standings (proposed in the Duels design note). *Gives Duels a reason to stay installed.*

## Decisions for the owner

- Whether #1, #2 and #4 go into a client release before 9 December (it touches the addon only).
- Whether Guilded Duels ships in December or waits until after raid launch (recommended: after; it needs two-player checks).
- Whether the addon's French moves to "tu" as the bot did.
