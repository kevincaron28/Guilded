# 9.6.7 release acceptance

Status: published 11 December 2026 (GitHub, installer, CurseForge).

| Provider | State |
| --- | --- |
| GitHub | v9.6.7 published (tag 24d61c3f); site/releases.json signed with key 78a54941ce4398df and lists the Guilded, Guilded Dungeons and Guilded Duels zips. |
| Installer | server (+ .prev-9.6.6) and R2 mirror, 122966211 bytes, sha256 83e57a50. |
| CurseForge | uploaded, in review: Guilded 10214529, Guilded Dungeons 10214530, Guilded Duels 10214531; site pointer follows approval. |
| Microsoft Store | 9.6.6.0 is certifying; the companion did not change, so no new package |
| Bot | deploy main after the release (backup first; no migration) |

## Checks owed

- Ready to promote with Initiate as the bottom rank: no Alt -> Initiate step.
- The copy box beside the panel; one key press promotes the ready members.
- Voice condition shows "in total".
