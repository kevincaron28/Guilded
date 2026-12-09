# 9.6.4 release acceptance

Status: published 9 December 2026 (GitHub, installer, CurseForge); the Store package is built for the owner to submit once 9.6.3.0 passes.

| Provider | State |
| --- | --- |
| GitHub | v9.6.4 published (tag 74066412); site/releases.json signed with key 78a54941ce4398df and lists the Guilded, Guilded Dungeons and Guilded Duels zips. |
| Installer | server (+ .prev-9.6.3) and R2 mirror, 122965573 bytes, sha256 e06614e1. |
| CurseForge | uploaded, in review: Guilded 10161226, Guilded Dungeons 10161227, Guilded Duels 10161228; site pointer follows approval. |
| Microsoft Store | waits: 9.6.3.0 (Submission 29) in certification; 9.6.4.0 package built (Desktop guilded-store-9.6.4), owner submits it after 9.6.3.0 passes |
| Bot | deploy main after the release (backup first) |

## Checks owed

- Ready to promote: X, then a fight and /reload, and the alert stays hidden until someone new is ready.
- One-key promote on Ctrl+Shift+P (checked on a test build on 9 Dec; recheck on the release build).
- The Veteran and Raider steps once the guild has those ranks.
