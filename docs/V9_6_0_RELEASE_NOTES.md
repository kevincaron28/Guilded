# Guilded 9.6.0 release notes

Published 6 December 2026. Protocol 2, WoW Forever only. The last addon and companion release before Season 2 and the raid launch on 9 December. The companion now refuses any update or addon download that is not signed by the owner's key. Database: one new migration, 20270408120000_daily_dungeon_run (#1466, one new table), applied when the coordinator deploys the bot with this release; the bot already runs the migrations of #1456-#1460.

Real-client checks: docs/V9_6_0_RELEASE_ACCEPTANCE.md.

## Addon

Guilded:

- Guilded inside the game's own windows: a Guilded tab on the guild window and on the Social window, "Guilded:" lines in a player's right-click menu, a gear check button on the character window, and Guild crafters and Share my recipes buttons under the profession windows (#1416, #1424).
- The guild window's Guilded tab docks under WoW Forever's fifth guild tab (Preferred play) instead of hiding under it (#1463; seen in game on 6 December).
- The officer To invite window scrolls: one list with a search box, the mouse wheel and the scrollbar, a fixed set of rows reused as it scrolls, and a height that fits the screen. A 400-member guild can reach every waiting name, and the window sits above the action bars (#1467, #1474; seen in game on 6 December with 400 test names).

- A character that leaves the guild (/gquit or removed) is recorded as left: the roster copy and this PC's character list drop it, the guild events feed keeps a leave and a /gquit is a quit in the guild log; joining again undoes it (#1469).

Guilded Dungeons and Guilded Duels:

- The companion guide in game, and the duel challenge for a PC with only Guilded Duels (#1415).

## Companion

- Signed releases are required (#1447, on from this release): an update or addon zip is installed only when the website's release list is signed with the owner's key 78a54941ce4398df. GitHub's unsigned checksums are no longer used. A refused update leaves the companion running its current version. The release list now also signs the Guilded Duels zip.
- A PC with only Guilded Dungeons and no Discord sign-in gets its public score and its own runs on the public boards (#1417).
- First run never waits on a Discord sign-in (#1426).
- Ready but switched off until after the raid launch: delta installer downloads (#1455), pruning old addon backups (#1450), parsing saved files on a worker thread (#1449), faster rollback when an update fails to start (#1448).
- The typed sign-in code is marked deprecated and its use is counted (#1454). Cleanup of a duplicate import, dead links and CurseForge ids (#1452).

## Bot and phone (deployed with this release)

- The Daily Dungeon Run: today's seed, your run, streak and the guild boards for the phone app (#1466; `DAILY_RUN=off` turns it off), and the week's winner on the weekly report (#1470).

## Bot, website and phone (already live)

- Raid templates and temporary raid roles (#1456), the officer panel `/officer panel` (#1457), Discord onboarding from the class and raid role panel (#1459), moving a character to another server with officer approval `/character transfer` (#1460).
- Companion API split into modules (#1458), compat guard at every depth (#1451), deploy auto-rollback switch, off by default (#1453).
- Data-growth limits (#1421), board polish (#1420), bot hardening before the raid launch (#1418), site fixes (#1419, #1425, #1464), Ko-fi supporters (#1440), phone app updates up to 0.9.0 (#1422, #1432-#1446, #1462).
- Season 2 starts 9 December 2026 at 23:00 UTC.
