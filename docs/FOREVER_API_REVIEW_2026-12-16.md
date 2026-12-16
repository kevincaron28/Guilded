# Forever API review — 16 December 2026

Kevin asked for the addons to be checked against wowaddons.gg's API pages, to catch bugs before players hit them.
This note records what that source is, what it found in our code, and what stays open.

## What the source is

- **wowaddons.gg/api** is a JSON catalog of WoW Forever addons (Interface 16001), not a game API. It lists 4,141 addons
  from GitHub, WoWInterface, Tukui and its own uploads, refreshed every 6 hours; keys are free (120 calls a minute,
  5,000 a day). Nothing in our addons calls it. It could later feed a "Guilded on wowaddons.gg" listing (publishing needs a
  zip with one `<AddonName>/` folder, `## Interface: 16001` and `## Version: x.y.z`, under 20 MB; all our TOCs already
  match), but publishing is Kevin's call.
- **docs.wowaddons.gg/guides/lua-api** and **wowaddons.gg/forever-api** are the useful part: a reference of the
  Forever client's `C_*` namespaces (612), event payloads, and a list of Forever pitfalls. It says 68 removed legacy
  globals are mapped to replacements, but that list was not readable from here (the pages only give the count).
- The site is third-party reference data, not Blizzard documentation. Where it disagrees with a real-client probe, the
  probe wins.

## Findings, by risk

| # | Risk | Where | What the reference says | Done |
|---|------|-------|-------------------------|------|
| 1 | High: run meter seconds were always 0, so no DPS/HPS line on run cards and no meter numbers in carried records (role grades starved of meter data) | `Compat.lua` `readMeter`/`probeMeter` (all three copies) | `DamageMeterCombatSession` fields are `durationSeconds` and `maxAmount`; we read `duration` and `maxValue` | Fixed: both spellings read, then `C_DamageMeter.GetSessionDurationSeconds(Overall)`; tests cover all three |
| 2 | Medium: GoldCandle's commodity check always failed and fell back to "stacks above 1", which calls an item whose data is not loaded yet a gear item | `GoldCandle/Auction.lua` `ns.isCommodity` | `C_AuctionHouse.GetItemCommodityStatus(item: ItemLocation)` takes a location, not an id | Fixed: asks from a bag slot holding the item, cached per session |
| 3 | Medium: GoldCandle prices could be filed under "Realm - Neutral" when the faction is not known yet at a cold login (or hidden) | `GoldCandle/Core.lua` `ns.faction` | Pitfall: resolve `UnitFactionGroup("player")` lazily, cold-login timing | Fixed: last Alliance/Horde answer kept per character GUID |
| 4 | Low: Guilded Games chat lines were dropped while chat messaging is locked (boss fights) | `GuildedGames/Core.lua` queue | Call `C_ChatInfo.InChatMessagingLockdown()` before `C_ChatInfo.SendChatMessage` | Fixed: the line waits in the queue |
| 5 | Low: chat filters preferred the old `ChatFrame_AddMessageEventFilter`; the carry filters were skipped entirely when it is missing | `Util.lua` x3, `ChatTab.lua`, `ChatTags.lua`, `Carry.lua` x3 | Prefer `ChatFrameUtil.AddMessageEventFilter` | Fixed: new API first, old global as fallback |

Already right (checked, no change): secret-value guards on every `CHAT_MSG_ADDON` receiver (all go through
`comm.accept` in `Transport.lua`), chat lockdown in `util.chatLocked` and `comm.chat`, kill cards' hidden
`ENCOUNTER_END` fallbacks (#1714), `GetReplicateItemInfo` positions (count 3, buyout 10, itemID 17), GoldCandle
searching one query at a time behind `IsThrottledMessageSystemReady` (the reference caps search queries at 100 a
minute), no `CheckInteractDistance`, no keyring bag index, no `nameplateShowFriends`.

## Open ideas (not built)

- **Avoidable damage without type 8.** `DamageMeterCombatSpell` has `isAvoidable` and `isDeadly` per spell. If
  Forever leaves meter type 8 empty (G7), avoidable damage could be summed from the damage-taken session's spells via
  `C_DamageMeter.GetCombatSessionSourceFromType(Overall, DamageTaken, guid)`. Wait for Kevin's probe after a real pull.
- **`ENCOUNTER_STATE_CHANGED` (isInProgress)** and `C_InstanceEncounter.IsEncounterInProgress()` are a plain
  "fight over" signal that could back up the hidden `ENCOUNTER_END` path.
- **Drag in combat.** The reference suggests a `moving` flag and `PLAYER_REGEN_DISABLED` for frames whose
  `OnDragStop` calls `StopMovingOrSizing()`; ours are plain frames, so this was left as is.
- **`GetLootSourceInfo`** returns pairs (GUID, quantity) per source on AoE loot; `Loot.lua` keys a drop by the first
  source only. Boss loot has one source, so this was left as is.
- **`C_ChatInfo.AreOutgoingAddonChatMessagesRestricted()`** (per realm) could explain a silent sync in `/guilded diag`.
- Enum numbers in `Compat.lua` (`METER_TYPE`) and `Util.lua` (`THROTTLED` = 3, 8) are hard-coded; the reference does not
  list enum values, so they stay as probed on 13 December.
