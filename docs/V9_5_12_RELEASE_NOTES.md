# Guilded 9.5.12 release notes

Published 4 December 2026. Protocol 2, WoW Forever only. Addon and companion changes before the 9 December raid launch; the bot, website and phone changes since 9.5.11 are already live. The bump itself adds no database migration.

Real-client checks: docs/V9_5_12_RELEASE_ACCEPTANCE.md.

## Companion

(#1372, #1373, #1375)

- Backups of your Guilded saved files: before every addon update, before the standings file is written and once a day while WoW is closed. Advanced lists them with their date and size; Restore works while WoW is closed and keeps a copy of the current files first, so it can be undone.
- A PC with no Discord sign-in now has its world PvP, guild duels and milestones counted, for its own characters.
- Raid kills carry the group's class and role counts.
- The companion checks the owner's signature on the website's release list and refuses a wrong one. This release is signed; an unsigned list is still accepted for now.

## Addon

Guilded (#1373):

- Each raid boss kill records the group's class and role counts, shown on the per-raid boards.

## Bot, website and phone app (already live)

- One raid board per raid, with each boss's kill time, fight length and group (#1373).
- Raid sign-up: Class & role, Remind me, and a Not signed yet list for officers (#1378).
- Season 2 targets from Season 1's recorded clears, and a 2% price per level difference (#1379).
- Supporters remove ads, with gift codes (#1376).
- A welcome for new servers that have not run /setup; owner commands only in the owner's server (#1374).
- Website polish and real guides (#1367), page view counts (#1366), automatic pruning of old installers (#1369).
- Phone app: a smaller ad banner (#1371) and raid alerts (#1377).
