# 10.5.0 release acceptance

Status: published 1 January 2027, except the Microsoft Store (submitted 2 January, in certification). Kevin typed "release" that day, for these fixes, GoldCandle 0.9.1 and the companion of #2169, which is tried on their PC first. Steps: docs/V10_5_0_RELEASE_PC_STEPS.md.

| Provider | State |
| --- | --- |
| GitHub | v10.5.0 is out (Latest, 21 files, from bc273660). site/releases.json signed and merged (#2173); the website shows 10.5.0. |
| Installer | On the server and the mirror: 123,211,962 bytes, SHA-256 8676cbc6159907f2e319552d87f31da19da808c8f7b2fdc75f6efd3018f1c86f. |
| CurseForge | Approved the same day; the website links the files (#2175). Forever 10812052 to 10812054, Classic Era 10812055, 10812057, 10812058, TBC 10812059 to 10812061, Mists 10812062 to 10812064, Retail 10812065, 10812068, 10812069 (each Guilded, Dungeons, Duels); GoldCandle 0.9.1 beta 10812075. |
| Microsoft Store | 10.5.0.0 (submission 37) is in certification since 2 January 2027, on Kevin's yes, and goes public by itself when it passes; 10.4.0.0 stays live until then. Package (SHA-256 28c35fb7e3edccb184bdac44a2813f7e44e605529a1f87a98564df93331a781f), validated in Partner Center. |
| Google Play | Not part of this release. |
| Bot | On bc273660 since 22:11 UTC, 42 s offline, no migration. Dump /home/ubuntu/guilded-recovery/2027-01-01T22-09-44-509Z. |

## Already checked

- The in-game test of 1 January 2027 on 10.4.0 and GoldCandle 0.9.0, with two accounts: no Lua error, 25 faults found and fixed in #2168.

## Not seen in the real game yet

- The new window layouts of #2168 that came after that test, the list of who runs which version (#2115, needs two guildmates on different versions) and the fair bench (#2116, needs the new companion and a core with finished raids).
- The Windows notification of #2164 while the game is full screen.

- #2169 (441ecc53): the packaged installer on Windows, the real server, and the window 100 px taller on Windows. Tried: the real app on Linux against a stand-in server, and a separate copy on Kevin's PC with copies of both accounts.

## Checks owed before the release

- `npx tsc --noEmit -p .`, `npx eslint .`, `node addon/Guilded/validate-addon.mjs`, `npx vitest run`, the zips and the Windows package: the pull request's CI.

## Checks owed after the deploy

- `/health` ok on 10.5.0 at 22:33 UTC. The log says the release post went to 3 servers; nobody looked at it in Discord yet.
- The companion on Kevin's PC updated itself from 10.4.0 at 23:37 UTC: settings and sign-in kept, the three addons brought to 10.5.0, no error in its log. So the packaged installer on Windows and the real server are now tried.
