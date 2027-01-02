# 10.5.1 release acceptance

Status: prepared 1 January 2027, not released. Nothing below is published. Kevin said yes to the companion release that shows the "no longer in this server" message; what a release publishes is put to him before the first public step. Steps: docs/V10_5_1_RELEASE_PC_STEPS.md.

| Provider | State |
| --- | --- |
| GitHub | Not published |
| Installer (server and mirror) | Not built |
| Website feed and automatic updates | Not changed |
| CurseForge | Not uploaded |
| Microsoft Store | 10.5.0.0 is in certification; 10.5.1.0 waits for it |
| Google Play | Not part of this release |
| Bot | bad76c7d is live since 2 January 2027, 03:25 UTC, and already has every bot change of 10.5.1. The release's own bot update changes the version number and posts "Guilded 10.5.1 is live". |

## Already checked

- #2179: 27 older companion versions (9.1.2 to 10.5.0) and the new one against a stand-in bot: a removed server, one that leaves while the companion runs, a Discord outage, a dropped line, two servers, the bot coming back.
- The live bot's first log line for the server it left, at 03:25:38 UTC on 2 January.

## Checks owed before the release

- `npx tsc --noEmit -p .`, `npx eslint .`, `node addon/Guilded/validate-addon.mjs`, `npx vitest run`, the zips and the Windows package: the pull request's CI.
- The live bot's log: the uploads for the server it left calm down, the other servers' go on.

## Not seen for real yet

- The message in the packaged Windows app, on the PC of a member whose server the bot left.
- The 24 boss kills in the game.

## Checks owed after the release

- `/health` ok on 10.5.1, one release post per server, the companion on Kevin's PC updates itself from 10.5.0.
