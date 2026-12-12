# Guilded 9.6.9 release notes

Prepared 12 December 2026. Protocol 2, WoW Forever only. One additive migration (20270423090000_raid_loot_default), already deployed with the bot.

Checks: docs/V9_6_9_RELEASE_ACCEPTANCE.md.

Addon:
- No more "No player named ..." system lines after Guilded's own whispers to offline players (#1631).
- In-game raid sign-ups carry the character's class and role (#1634, #1636).
- Guilded Dungeons and Guilded Duels: version only.

Companion: exports the sign-up class with in-game answers (#1634).

Bot: in-game sign-ups count on the raid post in their role column with a class icon (#1636); unlinked in-game answers show class and role, and the default loot method is marked (#1634, migration 20270423090000_raid_loot_default).
