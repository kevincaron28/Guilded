# Guilded 9.6.6 release notes

Prepared 11 December 2026. Protocol 2, WoW Forever only. One additive database migration (20270420090000_raid_pulls_lockouts).

Checks: docs/V9_6_6_RELEASE_ACCEPTANCE.md.

## Addon

- Crafting page in the 9.6.5 window look; the recipe list fills the window's height and a list that fits shows without scrolling (#1582, #1593).
- Calendar: an officer's next click or key press adds Discord raids to the in-game calendar and renames a cancelled raid's event "CANCELLED - title". WoW Forever refuses addon deletes and calendar changes from a timer, so this is the closest to automatic the game allows (#1585, #1590, #1592).
- Ready check and buff coverage: Classic consumable ids, raid buffs that count only when someone can cast them, and named lists of who is missing what (#1597).
- Raids: a kill receipt in game, the reason when a kill is refused, wipes and lockouts recorded; addon API calls guarded for future client changes (#1598).
- Guilded Dungeons and Guilded Duels: shared locale only.

## Companion

- Uploads raid buffs, pulls and lockouts (#1597, #1598).

## Bot

- /craft list, mine and who buttons and request autocomplete (#1582).
- Armory character sheets with Blizzard's picture and Classic Era item levels on character and guild pages (#1581, #1584).
- Raid pulls, wipes and lockouts, refusal reasons and a new-boss alert (#1598, migration 20270420090000_raid_pulls_lockouts).
- Calendar sync skips cancelled raids and events renamed CANCELLED, and reports an unmatched event once a day (#1596).
- World PvP recap card with full names and clear K/D (#1591); shorter pinned guides and panels (#1586); install post says the addon is optional (#1594).

## Phone app 1.1.1

- Crafting screen polish and the Armory character sheet card (#1582, #1581).
