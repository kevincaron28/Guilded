# 9.6.5 release acceptance

Status: published 10 December 2026 (GitHub, installer, CurseForge); the Store package is built for the owner to submit once 9.6.4.0 passes.

| Provider | State |
| --- | --- |
| GitHub | v9.6.5 published (tag e2fa2eff); site/releases.json signed with key 78a54941ce4398df and lists the Guilded, Guilded Dungeons and Guilded Duels zips. |
| Installer | server (+ .prev-9.6.4) and R2 mirror, 122965657 bytes, sha256 e348dbc5. |
| CurseForge | approved (listed 10 December 2026): Guilded 10188761, Guilded Dungeons 10188762, Guilded Duels 10188763; site pointer updated 11 December 2026. |
| Microsoft Store | waits: 9.6.4.0 in certification; 9.6.5.0 package built (Desktop guilded-store-9.6.5) for the owner to submit after it passes |
| Bot | deploy main after the release (backup first; migration 20270419090000) |

## Checks owed

- The new window look on a release build (Home, Guild, Officer, Settings).
- Automatic calendar read on a member PC with the companion; an unlinked answer on the Discord sign-up post.
- A raid cancelled on Discord: its in-game event is removed on an officer's client, or the hand-delete line appears.
- Ready to promote with the 9-rank ladder: Alt members not offered a move to Member.
