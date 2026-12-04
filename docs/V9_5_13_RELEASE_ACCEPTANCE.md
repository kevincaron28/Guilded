# 9.5.13 release acceptance

Status: published 4 December 2026.

| Provider | State |
| --- | --- |
| GitHub | v9.5.13 published (tag 8123a95e), with the Guilded Duels zip; site/releases.json signed with key 78a54941ce4398df. |
| Installer | server (+ .prev-9.5.12) and R2 mirror, sha256 27bf69ed. |
| CurseForge | uploaded 4 December 2026 (Guilded file 10045407, Guilded Dungeons file 10045408, Guilded Duels file 10045409), in review; the website points at the 9.5.11 files until approval. |
| Microsoft Store | 9.5.13.0 package built (Desktop\guilded-store-9.5.13, sha256 3879a715); submitted after Submission 28 (9.5.10.0) leaves certification. |
| Bot | live on cc52233c on the A1 server, 4 December 2026 about 22:13 UTC (about 14 s of downtime, pre-deploy backup 2026-12-04T22-11-05-870Z with an encrypted copy, no migrations). |

## Checks owed

- A long dungeon run on a character with many saved runs ends without "script ran too long"; `/guilded diag` shows no "dungeon ... took" line, or names the slow event.
- On a level-up or achievement, the Share bar sits below the game's banner; dragging it out of combat keeps the new place after /reload; `/guilded cards reset` puts it back.
- Guilded Duels installed alone: a duel shows the result card, and the companion writes its marker file.
