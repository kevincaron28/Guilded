# Guilded 9.5.11 release notes

Published 3 December 2026. Protocol 2, WoW Forever only. Addon and companion fixes before the 9 December raid launch; the bot changes since 9.5.10 are already live. The bump itself adds no database migration.

Real-client checks: docs/V9_5_11_RELEASE_ACCEPTANCE.md.

## Addon

Guilded and Guilded Dungeons where they share the code (#1347, #1351):

- A call for help or another urgent message waits up to 30 seconds when the game holds addon messages back, and says "not sent" if the game refuses it, instead of looking sent.
- Of the dungeon messages, only run receipts may use the send budget kept for urgent messages.
- Backups leave out the dungeon board and are never made too large to restore.
- One notice on a trial or veteran account, which the game limits.
- The guild bank gold amount no longer drops to 0 when the bank is opened.

## Companion

(#1347, #1351, #1352, #1360)

- "Check for updates now" in the Advanced view and the tray menu.
- The account line says in-game standings need the Discord sign-in.
- Guild bank tab 1 is sent again; the other tabs are no longer shown one number lower.
- A PC with no Discord sign-in sends its own characters' duels against players outside the guild, so they reach the duel boards.
- A character the bot holds only as reported shows "Reported, not confirmed" in game instead of "Linked to Discord".

## Bot and website (already live)

- World PvP boards show players who only have deaths, and Riverglades is named (#1348).
- Milestones saved under a character's first name are accepted (#1350).
- A raid launch page and checklist, Season 2 on the public pages, Race to 60 lists Guilded players first (#1353).
- Raid signup without a saved character picks a class; auction bids are locked; hourly jobs start 3 minutes after a restart; a roster upload can no longer mark much of the guild as left; non-officer bank uploads wait for officer review (#1355).
- No dungeon card for an unranked run that set nothing new (#1356).
- Varied congratulation lines without recent repeats (#1357).
- Uptime watched from outside Oracle, a restore drill, and the backup heartbeat on /health (#1349, #1362).
- Website: download pages put the Microsoft Store first (#1347), Worker logs, a visit counter and sitemap fixes (#1362).
