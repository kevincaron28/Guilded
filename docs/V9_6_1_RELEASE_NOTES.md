# Guilded 9.6.1 release notes

Published 6 December 2026. Protocol 2, WoW Forever only. An addon release with the fixes from the in-game tests of 6 December, before Season 2 and the raid launch on 9 December. The bump adds no database migration.

Real-client checks: docs/V9_6_1_RELEASE_ACCEPTANCE.md.

## Addon

Guilded:

- `/guilded restore` with a large backup code no longer freezes the game. The restore box takes a paste without laying out the long text, and the code is read (checksum, base64, contents) a slice per frame with a "Reading the backup code..." line. `/guilded backup` refuses codes over 100,000 characters and points to the companion's Backups (Restore) or the SavedVariables file instead (#1487).
- The Share bar's waiting lines are kept per character (newest 5, for 3 days) and offered again after `/reload` or the next login, and the spot you dragged it to stays (#1487).
- Your own `/gquit` on WoW Forever reaches the guild log: the game words it "<name> has left the guild.", not "You are no longer a member of ..." (#1486).
- An alt is no longer offered, in the Share bar, an account-wide achievement that another character of the account earned (#1486).

## Companion

- Version only.

## Bot, website and phone (already live)

- Daily Dungeon Run version 2: the survivors engine, run logs and replays (#1478).
- Raid sheet: link codes, one server per sheet, and one-click Create my sheet with Google sign-in (#1479, #1482, #1485, #1488, #1490).
- The Guilded web app at guildedwow.com/webapp/ (#1489).
- Phone app 0.10.0 with the Daily Dungeon Run game (#1480): in Google Play review.
- Season 2 starts 9 December 2026 at 23:00 UTC.
