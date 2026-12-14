# 10.0.1 release acceptance

Status: prepared 14 December 2026; the owner typed "ok to release" (14 December 2026, 08:45 UTC).

| Provider | State |
| --- | --- |
| GitHub | to publish from the release PR's squash commit; site/releases.json signed with key 78a54941ce4398df |
| Installer | server (+ .prev-10.0.0) and the R2 mirror |
| CurseForge | Guilded, Guilded Dungeons, Guilded Duels to upload |
| Microsoft Store | newest package once 9.6.9.0 (Submission 32) has passed certification (the companion changed) |
| Bot | back up, deploy main head, migration 20270428090000_pending_run_posts |

## Checks owed

- On a PC with both the website companion and the Store copy: the website companion's Activity says the Store copy was removed, the settings stay, and only one companion opens at login.
- A Store copy started on a PC with the website install starts the website one and closes.
- After the bot deploy, `pending-run-posts` lines appear in the log only when a restart cut a follow-up off; no repeated cards in normal deploys.
- The in-game sign-up panel shows the raid start on the player's clock beside the realm time (#1679).
