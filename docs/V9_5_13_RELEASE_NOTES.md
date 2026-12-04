# Guilded 9.5.13 release notes

Published 4 December 2026. Protocol 2, WoW Forever only. Addon fixes found in game, the first release with the standalone Guilded Duels addon, and the bot on its new server. The bump adds no database migration.

Real-client checks: docs/V9_5_13_RELEASE_ACCEPTANCE.md.

## Addon

Guilded and Guilded Dungeons (#1385):

- Fixed "script ran too long" in dungeons on characters with a long run history: the dungeon tracker does a small, fixed amount of work per game event. An event that still takes over 50 ms is named in `/guilded diag`.

Guilded (#1386):

- The Share in guild chat bar starts lower, below the level-up and achievement banners, can be dragged out of combat and remembers its place. `/guilded cards reset` puts it back.

Guilded Duels (#1331, new):

- A standalone addon with Guilded's duel tracking, the duel result card and the duel board, for players who do not want the full Guilded addon. It ships in the release zips and on CurseForge.

## Companion

- Writes a small marker for Guilded Duels so the addon knows this PC's companion runs, also when Guilded Duels is installed alone (#1331).

## Bot (already live)

- The bot runs on the new Oracle A1 server (2 cores, 12 GB) since 4 December 2026, about 27 s of downtime (#1384).
