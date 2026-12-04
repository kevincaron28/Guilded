# 9.5.13 release acceptance

Status: published 4 December 2026.

| Provider | State |
| --- | --- |
| GitHub | v9.5.13 published (tag 8123a95e), with the Guilded Duels zip; site/releases.json signed with key 78a54941ce4398df. |
| Installer | server (+ .prev-9.5.12) and R2 mirror, sha256 27bf69ed. |
| CurseForge | pending |
| Microsoft Store | pending (Submission 28, 9.5.10.0, still in certification) |
| Bot | pending |

## Checks owed

- A long dungeon run on a character with many saved runs ends without "script ran too long"; `/guilded diag` shows no "dungeon ... took" line, or names the slow event.
- On a level-up or achievement, the Share bar sits below the game's banner; dragging it out of combat keeps the new place after /reload; `/guilded cards reset` puts it back.
- Guilded Duels installed alone: a duel shows the result card, and the companion writes its marker file.
