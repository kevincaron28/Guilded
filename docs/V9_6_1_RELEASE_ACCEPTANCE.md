# 9.6.1 release acceptance

Status: published 6 December 2026.

| Provider | State |
| --- | --- |
| GitHub | v9.6.1 published (tag f23a18c8); site/releases.json signed with key 78a54941ce4398df and lists the Guilded, Guilded Dungeons and Guilded Duels zips. |
| Installer | server (+ .prev-9.6.0) and R2 mirror, 122961145 bytes, sha256 349f3dd1. |
| CurseForge | uploaded, in review: Guilded 10100854, Guilded Dungeons 10100855, Guilded Duels 10100856; site pointer follows approval. |
| Microsoft Store | pending (Submission 28 still in certification; companion is version only) |
| Bot | deployed after the website PR (deploy/update.sh --auto-rollback). |

## Checks owed

- Paste a backup code of about 100,000 characters into `/guilded restore`: no freeze, the preview line, then Restore.
- `/guilded backup` on a guild whose data is over 100,000 characters: the refusal line pointing to the companion.
- Share bar: a waiting line, `/reload`, the line and the dragged position come back.
- `/gquit` on a test character: a quit in the guild log.
- An alt logs in after the main earned an account-wide achievement: nothing offered.
