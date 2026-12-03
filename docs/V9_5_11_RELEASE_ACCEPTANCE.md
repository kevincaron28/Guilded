# 9.5.11 release acceptance

Status: prepared 3 December 2026 (packages built locally, nothing published).

| Provider | State |
| --- | --- |
| GitHub | not published. |
| Installer | built locally, not uploaded. |
| CurseForge | not uploaded; the website points at the 9.5.10 files (or 9.5.9 until 9.5.10 is approved). |
| Microsoft Store | 9.5.11.0 package built, not submitted (Submission 28, 9.5.10.0, must leave certification first). |
| Bot | already live with every bot change of this release (4da3c70b, deployed 3 December 2026); the bump itself changes no bot code. |

## Checks owed

- A call for help while the game holds addon messages back either goes out within 30 seconds or says "not sent".
- `/guilded backup` on a character with a large dungeon board gives a code that `/guilded restore` accepts.
- The guild bank shows tab 1 on the bot and the website, the other tabs with their own numbers, and the real gold amount after the bank is opened.
- A duel against a player outside the guild on a PC with no Discord sign-in reaches the duel board.
- A character the bot holds only as reported shows "Reported, not confirmed" in game, not "Linked to Discord".
- Companion "Check for updates now" (Advanced view and tray) reports the current version or installs the new one.
