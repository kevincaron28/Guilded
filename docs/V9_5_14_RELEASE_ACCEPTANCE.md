# 9.5.14 release acceptance

Status: published 5 December 2026.

| Provider | State |
| --- | --- |
| GitHub | v9.5.14 published (tag 99ab8245); site/releases.json signed with key 78a54941ce4398df. |
| Installer | server (+ .prev-9.5.13) and R2 mirror, sha256 7fdb1def. |
| CurseForge | uploaded 5 December 2026 (Guilded file 10056949, Guilded Dungeons file 10056950, Guilded Duels file 10056953), in review; the website points at the 9.5.11 files until approval. |
| Microsoft Store | 9.5.14.0 package built (Desktop\guilded-store-9.5.14, sha256 c5ba2a73); submit the newest package after Submission 28 (9.5.10.0) leaves certification. |
| Bot | live on 63d5ad4a on the A1 server, 5 December 2026 about 11:44 UTC (about 17 s of downtime, gated deploy: CI green, dump 2026-12-05T11-43-31-131Z with an encrypted copy, no migrations). |

## Checks owed

- A French client: Guilded's windows, chat lines and help say "tu", never "vous".
- Guilded Dungeons alone and Guilded Duels alone, on a French client and an English client: no missing-text keys, the result cards and boards read as before.
