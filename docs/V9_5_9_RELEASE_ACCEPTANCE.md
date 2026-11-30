# 9.5.9 release acceptance

Status: published 30 November 2026.

| Provider | State |
| --- | --- |
| GitHub | v9.5.9 published (tag 4181acbd). |
| Installer | server and R2 mirror, sha256 3dd08c38…. |
| CurseForge | uploaded 30 November 2026 (Guilded file 9933989, Guilded Dungeons file 9933991), in review; the website points at the 9.5.8 files until approval. |
| Microsoft Store | 9.5.9.0 submitted 30 November 2026 (Submission 27), in certification, publishes on pass. Submission 26 (9.5.8.0) is live. |
| Bot | live 9.5.9 (4181acbd), no migration. |

## Checks owed

- A login and a /reload in a busy guild: the "messages are limited" line does not flood the chat.
- If the line appears, /guilded diag shows a SEND entry naming what Guilded and other addons sent in the 10 seconds before it.
- Guild sync, calls for help and the guild map still arrive after the first 30 seconds.
