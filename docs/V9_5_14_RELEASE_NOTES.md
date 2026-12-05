# Guilded 9.5.14 release notes

Published 5 December 2026. Protocol 2, WoW Forever only. An addon release for the French text and lighter standalone addons, before Season 2 and the raid launch on 9 December. The bump adds no database migration.

Real-client checks: docs/V9_5_14_RELEASE_ACCEPTANCE.md.

## Addon

Guilded (#1398):

- French says "tu" to the member everywhere, as the rest of Guilded does: 569 lines that still used "vous" were rewritten.

Guilded Dungeons and Guilded Duels (#1398):

- Each standalone addon ships only the translations it uses: Guilded Dungeons' locale file goes from 841 KB to 199 KB and Guilded Duels' from 841 KB to 152 KB, so they load faster.

## Companion

- Version only.

## Bot, website and phone (already live)

- An upload of a roster read in another in-game guild changes nothing (#1393).
- Dungeon records need a full clear that scores, guild pages show dungeon names, and internal realm ids are hidden (#1395).
- Phone: help calls have their own notification channel, pull-to-refresh, and raid rows open the raid (#1396; reaches players with the next Play build).
- Deploys wait for green CI and dump the database first, and a watchdog on the bot server alerts on a stuck bot, a full disk, low memory or a missed backup (#1397).
- Season 2 starts 9 December 2026 at 23:00 UTC.
