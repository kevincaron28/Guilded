# 10.5.0 release acceptance

Status: prepared 1 January 2027. Kevin typed "release" that day, for these fixes, GoldCandle 0.9.1 and the companion of #2169, which is tried on their PC first. Steps: docs/V10_5_0_RELEASE_PC_STEPS.md.

| Provider | State |
| --- | --- |
| GitHub | v10.5.0 to publish with every version's zips; site/releases.json to sign. |
| Installer | Companion changed (#2169, #2164, #2116, Electron #1918): build the 10.5.0 installer. |
| CurseForge | Guilded, Guilded Dungeons, Guilded Duels 10.5.0, five files each; GoldCandle 0.9.1 beta. |
| Microsoft Store | 10.5.0.0, after 10.4.0.0 has passed. |
| Google Play | Not part of this release. |
| Bot | Back up, deploy main head; no new migration since the deploy of 435f616f. One "Guilded 10.5.0 is live" post per server. |

## Already checked

- The in-game test of 1 January 2027 on 10.4.0 and GoldCandle 0.9.0, with two accounts: no Lua error, 25 faults found and fixed in #2168.

## Not seen in the real game yet

- The new window layouts of #2168 that came after that test, the list of who runs which version (#2115, needs two guildmates on different versions) and the fair bench (#2116, needs the new companion and a core with finished raids).
- The Windows notification of #2164 while the game is full screen.

- #2169 (441ecc53): the packaged installer on Windows, the real server, and the window 100 px taller on Windows. Tried: the real app on Linux against a stand-in server, and a separate copy on Kevin's PC with copies of both accounts.

## Checks owed before the release

- `npx tsc --noEmit -p .`, `npx eslint .`, `node addon/Guilded/validate-addon.mjs`, `npx vitest run`, the zips and the Windows package: the pull request's CI.

## Checks owed after the deploy

- `/health` ok, botVersion 10.5.0; one "Guilded 10.5.0 is live" post per server.
