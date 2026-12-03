# 9.5.11 release acceptance

Status: published 3 December 2026.

| Provider | State |
| --- | --- |
| GitHub | v9.5.11 published (tag 5803a85e). |
| Installer | server and R2 mirror, sha256 76a724bd…. |
| CurseForge | uploaded 3 December 2026 (Guilded file 10020896, Guilded Dungeons file 10020899), in review; the website points at the 9.5.9 files until approval. |
| Microsoft Store | 9.5.11.0 package built, not submitted (Submission 28, 9.5.10.0, must leave certification first). |
| Bot | live on 9.5.11 at b31101db (deployed 3 December 2026, 21:34 UTC, about 61 s downtime; migration `20270331090000_public_run_player_lower_name` applied; backup `/home/ubuntu/guilded-recovery/2026-12-03T21-29-34-748Z` verified, encrypted copy on the owner PC). Also live: #1363 (no bare 1101, indexed player lookups), #1366 (website visit counts). The offsite-backup service files were reinstalled after the deploy. |

## Checks owed

- A call for help while the game holds addon messages back either goes out within 30 seconds or says "not sent".
- `/guilded backup` on a character with a large dungeon board gives a code that `/guilded restore` accepts.
- The guild bank shows tab 1 on the bot and the website, the other tabs with their own numbers, and the real gold amount after the bank is opened.
- A duel against a player outside the guild on a PC with no Discord sign-in reaches the duel board.
- A character the bot holds only as reported shows "Reported, not confirmed" in game, not "Linked to Discord".
- Companion "Check for updates now" (Advanced view and tray) reports the current version or installs the new one.
