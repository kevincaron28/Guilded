# 9.6.8 release acceptance

Status: published 11 December 2026 (GitHub, installer, CurseForge).

| Provider | State |
| --- | --- |
| GitHub | v9.6.8 published (tag 51d7c239); site/releases.json signed with key 78a54941ce4398df and lists the Guilded, Guilded Dungeons and Guilded Duels zips. |
| Installer | server (+ .prev-9.6.7) and R2 mirror, 122966691 bytes, sha256 6ff0edd8. |
| CurseForge | uploaded, in review: Guilded 10220150, Guilded Dungeons 10220151, Guilded Duels 10220152; site pointer follows approval. |
| Microsoft Store | 9.6.8.0 (companion changed) once 9.6.6.0 has passed certification |
| Bot | deploy main after the release (backup first; migrations 20270421090000 and 20270422090000) |

## Checks owed

- In-game sign-up panel: a sign-up with a role reaches Discord; a guessed role is marked.
- An officer's in-game event makes a Discord raid led by its maker; moving and cancelling follow.
- Guild crafters panel after a game restart.
- Dungeons page inside the window; Blackmaw Hold and Shaper's Terrace final bosses.
