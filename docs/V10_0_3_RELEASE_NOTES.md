# Guilded 10.0.3 release notes

Prepared 15 December 2026. Protocol 2, WoW Forever only. Migrations 20270430090000_raid_same_person to 20270503090000_pvp_death_killer (already applied with their PRs). No new addon file: /reload is enough.

Checks: docs/V10_0_3_RELEASE_ACCEPTANCE.md.

Addon (Guilded, Guilded Dungeons, Guilded Duels):
- Gank log and enemy list for world PvP (#1701); the enemy list in game and the killer's name on PvP deaths (#1708).
- The addon no longer whispers a guildmate who just logged off or switched characters: the game's "has gone offline" line stops every queued and new whisper to that name, the game's leftover "No player named" lines stay hidden for 5 minutes, and a whisper the player types still shows its line. A first name shared by several characters is never whispered (#1710).
- The Guilded window's X closes it in combat. The button used the game's panel call, which does nothing for an addon window during a fight; it now hides the window itself, as Escape and the minimap button do. The player picker's X too (#1712).
- The end-of-run card knows the targets of Sunken Temple and the 14 other Season 2 endgame routes (Zul'Farrak, Maraudon, the level 60 dungeons and others): its built-in route list held only the 18 routes of October 2026, so those runs said "No public target for this route" (#1713).

Companion: Electron 45.7.0 (#1694).

Bot (already live): raid chat congratulation cards for boss kills and raid achievements (#1703); each raid's voice channel named after its raid (#1709); welcome DMs with numbered steps that follow the server's DM choice, one pinned guide and the companion's direct download link (#1702, #1704, #1707); opt-in character link reminder (#1706).

Store: 10.0.3.0 once the earlier submission passes certification (the companion changed).
