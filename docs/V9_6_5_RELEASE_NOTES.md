# Guilded 9.6.5 release notes

Prepared 10 December 2026. Protocol 2, WoW Forever only. One additive database migration (20270419090000_raid_calendar_unlinked).

Checks: docs/V9_6_5_RELEASE_ACCEPTANCE.md.

## Addon

- A native WoW Forever look for the Guilded window: one sidebar row per section with a game icon, a gold wash and gold marker on the open one, flat section tabs with a gold underline, the Guilded logo by the title and a gold rule under the page header. Page content is unchanged (#1577).
- Automatic calendar read for officers and members with the companion: 60 s after login, 5 s after the game says guild events changed (at most every 5 minutes) and every 15 minutes; skipped in combat and while the calendar window is open (#1559).
- After an officer's calendar read, the in-game event of a raid cancelled on Discord is removed. If WoW Forever refuses, that is remembered for the client build and the officer gets one line per event to delete it by hand. Members never remove anything (#1560).
- Ready to promote: new members in the Alt rank follow the ready rows, before the waiting list, and "Nobody is ready" shows only when there is nobody to move (#1571); with Initiate as the bottom rank, Alt members are no longer moved to Member (#1575).
- Guilded Dungeons and Guilded Duels: version only.

## Companion

- Writes `GuildedCancelledRaids` from the bot's feed for the addon (#1560).

## Bot

- Coming and tentative in-game answers of characters not linked to Discord show on the sign-up post under "Answered in game" (#1559, migration 20270419090000_raid_calendar_unlinked).
- The standings feed carries cancelled raid ids (additive) (#1560).
- Raid speed scoring, Warcraft Logs style, on the raid boards (#1564).
- Open raid voice channels go in the server's voice category (#1558).
