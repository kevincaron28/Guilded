# 10.3.0 release acceptance

Status: prepared 23 December 2026 (owner, 23 December 2026: "Add it", for the Guild groups page in the next addon and companion release). Merging this PR, the GitHub release, uploading to CurseForge and the Microsoft Store submission wait for Kevin's typed OK. The bot redeploy from main already includes #1872 and #1876 once the PC session runs it.

| Provider | State |
| --- | --- |
| GitHub | v10.3.0 to publish with every version's zips; site/releases.json to sign. |
| Installer | Companion changed (every WoW version #1851, group finder #1876): build the 10.3.0 installer. |
| CurseForge | Guilded, Guilded Dungeons, Guilded Duels 10.3.0: the `-forever`, `-classic-era`, `-classic-tbc`, `-classic-mists` and `-retail` files as in 10.2.0. |
| Microsoft Store | 10.3.0.0 (the companion changed). |
| Google Play | Not part of this release (the phone pages ship with the next Guilded app build). |
| Bot | back up, deploy main head (seven migrations, additive only); each server gets one "Guilded 10.3.0 is live" post. |

## Already checked

- #1872 and #1876 merged on 23 December with green CI (checks, mobile, windows-package, share and both Android smoke tests). The Lua harness loads the Guild groups page and its commands (`tests/lua/group-finder.test.ts`), the settings list has French, German and Spanish text for it (`tests/lua/settings-page.test.ts`), and the bot side reads and applies the addon's answers (`tests/finder-addon.test.ts`).
- #1843, #1851 and #1854 merged with green CI.

## Automatic (cloud, this PR)

- `npx tsc --noEmit -p .`, `npx eslint .`, `node addon/Guilded/validate-addon.mjs`, `npx vitest run`, the addon zips, the edition zips of all five versions and the Windows release artifact check: results in the PR's CI.

## Checks owed in game (not yet done)

- Guild groups (Forever): with the 10.3.0 addon and companion, open Dungeons > Groups after a /reload; the Discord group finder's open groups show with their players. Join one with a role, /reload, and the Discord post lists you; leave, /reload, and you are gone.
- Retail Mythic+: a keystone run ends with "Mythic+ +N - time - In time" and its affixes (#1843).
- A Classic Era, TBC, Mists or Retail guild signs the companion in and syncs (#1851).
- Older owed checks: docs/V10_2_0_RELEASE_ACCEPTANCE.md "Checks owed".

## Checks owed after the deploy

- `/health` ok, botVersion 10.3.0; one "Guilded 10.3.0 is live" post per server.
- A dungeon group post shows player lines with level, item level and score, "Change character" opens the picker (#1872).
- A PvP group post keeps the battleground's English name on a French server (#1872).

## Ship steps (PC session, after Kevin's OK)

1. Merge the "Release 10.3.0" PR; wait for green CI on main.
2. `redeploy-oracle.bat --yes` from `C:\Users\Kev\Desktop\Quebec Gold Bot` on clean, pulled main (it dumps the database first); check `127.0.0.1:8787/health`.
3. Build the zips and installer at main (`node scripts/release/build-zips.mjs --apply`), then `gh release create v10.3.0 "%USERPROFILE%\Desktop\guilded-release-10.3.0\*" --title "Guilded 10.3.0" --notes-file docs\V10_3_0_RELEASE_NOTES.md --latest`.
4. `node scripts/release/upload-installer.mjs --apply` (server and R2).
5. `node scripts/release/curseforge.mjs` (dry run first), then `--apply`.
6. Website PR: `site/releases.json` (10.3.0, installer size and sha256, `addonZips` from `SHA256SUMS`), signed with `node scripts/release/sign-feed.mjs --apply`; CurseForge pointers once approved.
7. Microsoft Store: submit 10.3.0.0.
