# 10.0.0 release acceptance

Status: published 13 December 2026 (GitHub, installer, CurseForge).

| Provider | State |
| --- | --- |
| GitHub | v10.0.0 published (tag d63ed3ec); site/releases.json signed with key 78a54941ce4398df and lists the Guilded, Guilded Dungeons and Guilded Duels zips. |
| Installer | server (+ .prev-9.6.10) and the R2 mirror, 122967992 bytes, sha256 afa7d9ab. |
| CurseForge | uploaded, in review: Guilded 10283837, Guilded Dungeons 10283838, Guilded Duels 10283839; site pointer follows approval. |
| Microsoft Store | newest package once 9.6.9.0 (Submission 32) has passed certification (the companion changed) |
| Bot | back up, deploy main head, migrations 20270425090000 (x2) and 20270426090000 |

## Checks owed

- After a real dungeon run, the end-of-run card shows the meter numbers and a role grade per player, with no Lua error in combat (the meter was read in game on 13 December).
- The addon's Role grades page lists tank, healer and DPS boards once grades exist.
- A Discord sign-up without the addon in game appears on the in-game event after the maker's next click or key press; a player with the addon signs up by themselves.
- The Discord run card shows grades; `/leaderboard tanks` answers; guildedwow.com/leaderboards/roles/ loads.
