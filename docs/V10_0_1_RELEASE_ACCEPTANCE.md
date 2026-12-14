# 10.0.1 release acceptance

Status: published 14 December 2026 (GitHub, installer, CurseForge); the owner typed "ok to release" (14 December 2026, 08:45 UTC).

| Provider | State |
| --- | --- |
| GitHub | v10.0.1 published (tag 979de16b); site/releases.json signed with key 78a54941ce4398df and lists the Guilded, Guilded Dungeons and Guilded Duels zips. |
| Installer | server (+ .prev-10.0.0) and the R2 mirror, 122971581 bytes, sha256 ac85a498. |
| CurseForge | uploaded, in review: Guilded 10300267, Guilded Dungeons 10300269, Guilded Duels 10300271; site pointer follows approval. |
| Microsoft Store | newest package once 9.6.9.0 (Submission 32) has passed certification (the companion changed) |
| Bot | back up, deploy main head, migration 20270428090000_pending_run_posts |

## Checks owed

- On a PC with both the website companion and the Store copy: the website companion's Activity says the Store copy was removed, the settings stay, and only one companion opens at login.
- A Store copy started on a PC with the website install starts the website one and closes.
- After the bot deploy, `pending-run-posts` lines appear in the log only when a restart cut a follow-up off; no repeated cards in normal deploys.
- The in-game sign-up panel shows the raid start on the player's clock beside the realm time (#1679).
