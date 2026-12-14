# Guilded 10.0.1 release notes

Prepared 14 December 2026. Protocol 2, WoW Forever only. One migration: 20270428090000_pending_run_posts (a new table). No new addon file: /reload is enough.

Checks: docs/V10_0_1_RELEASE_ACCEPTANCE.md.

Addon:
- In-game calendar hours are read in the server's time zone (the Discord server's own, Toronto for Québec Gold), not the realm's; the sign-up panel shows the start on your own clock beside the realm time (#1679).
- Carried runs keep each outsider's guild, so Discord run cards no longer show "—" for players of other guilds (#1676).

Companion:
- One companion per PC: the website companion removes a leftover Microsoft Store copy (Guild Sync Companion) by itself, keeping its settings; a Store copy that finds the website install starts that one instead; when the Store is behind, "Check for updates now" opens the website download (#1680). A member's update had installed but the Store copy, still on 9.6.6, kept opening.

Bot and website: migration 20270428090000_pending_run_posts. The run cards an upload owes survive a bot restart: on 12 December a deploy restart lost a ranked run's card; they are now written down and posted at the next start (#1680). Already live: raid sign-ups without a realm lock (#1675), full names (#1677), guild names from Blizzard's Armory (#1678), calendar hours in the server's time zone (#1679). The companion page says the Store gets each version a few days later.

Store: newest package once 9.6.9.0 (Submission 32) passes certification (the companion changed).
