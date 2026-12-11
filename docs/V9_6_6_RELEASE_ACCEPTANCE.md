# 9.6.6 release acceptance

Status: published 11 December 2026 (GitHub, installer, CurseForge).

| Provider | State |
| --- | --- |
| GitHub | v9.6.6 published (tag f707b9ee); site/releases.json signed with key 78a54941ce4398df and lists the Guilded, Guilded Dungeons and Guilded Duels zips. |
| Installer | server (+ .prev-9.6.5) and R2 mirror, 122966166 bytes, sha256 dd182762. |
| CurseForge | uploaded, in review: Guilded 10206972, Guilded Dungeons 10206973, Guilded Duels 10206974; site pointer follows approval. |
| Microsoft Store | 9.6.6.0 (9.6.4.0 passed; 9.6.5.0 never submitted) |
| Bot | deploy main after the release (backup first; migration 20270420090000) |
| Phone app | 1.1.1 store build to Play production |

## Checks owed

- Crafting page in game.
- Officer calendar: a Discord raid added and a cancelled one renamed CANCELLED on the next click.
- Ready check buff coverage on a raid group.
- A raid kill receipt, a wipe and a lockout reaching the bot.
