# 10.2.0 release acceptance

Status: prepared 22 December 2026 (owner, 22 December 2026: "Prepare 10.2.0"). Merging this PR, deploying the bot, the GitHub release and uploading to CurseForge wait for Kevin's typed OK, and the deploy for a database backup.

| Provider | State |
| --- | --- |
| GitHub | v10.2.0 to publish with every version's zips; site/releases.json to sign. |
| Installer | Companion changed (Forever 1.60.2): build the 10.2.0 installer. |
| CurseForge | Guilded, Guilded Dungeons, Guilded Duels 10.2.0: the `-forever` files as before, plus new `-classic-era`, `-classic-tbc`, `-classic-mists` and `-retail` files in the same projects, each under its own game version. GoldCandle is separate (0.6.2 Beta). |
| Microsoft Store | 10.2.0.0 (the companion changed). |
| Google Play | Not part of this release (the phone app pages ship with the next Guilded app build). |
| Bot | back up, deploy main head (two migrations, additive only); each server gets one "Guilded 10.2.0 is live" post. |

## Already checked

- Each version's PR merged on 22 December with green CI: #1803, #1804, #1808, #1810, #1811, #1814. The Lua harness loads the whole addon on 16001, 16002, 11509, 20506, 50504 and 120107 with no Lua error (`tests/lua/full-addon.test.ts`).
- `tests/addon-edition-packages.test.ts` builds every version's zips and checks each lists only its own interfaces.

## Automatic (cloud, this PR)

- `npx tsc --noEmit -p .`, `npx eslint .`, `node addon/Guilded/validate-addon.mjs`, `npx vitest run`, the addon zips, the edition zips of all five versions and the Windows release artifact check: results in the PR's CI.

## Checks owed in game (not yet done)

None of the other versions has been tried in a real client yet:
- Classic Era (or Hardcore), TBC Anniversary, Mists Classic and Retail: install that version's zip, log in, `/guilded` opens, no Lua error on login, gear check and raid buffs show for a raid group.
- WoW Forever 1.60.2 once it is live: the addon loads (16002) and the companion still syncs.
- Older owed checks: docs/V10_1_2_RELEASE_ACCEPTANCE.md "Checks owed".

## Checks owed after the deploy

- `/health` ok, botVersion 10.2.0; one "Guilded 10.2.0 is live" post per server.
- Druid spec menu shows the bear tank pick with 🛡️ (#1806).
- `/automation raid-cleanup action:preview` answers without removing anything (#1809).

## Ship steps (PC session, after Kevin's OK)

1. Merge the "Release 10.2.0" PR; wait for green CI on main.
2. `redeploy-oracle.bat --yes` from `C:\Users\Kev\Desktop\Quebec Gold Bot` on clean, pulled main (it dumps the database first); check `127.0.0.1:8787/health`.
3. Build the zips and installer at main (`node scripts/release/build-zips.mjs --apply`; it builds and gathers all five versions' zips), then `gh release create v10.2.0 "%USERPROFILE%\Desktop\guilded-release-10.2.0\*" --title "Guilded 10.2.0" --notes-file docs\V10_2_0_RELEASE_NOTES.md --latest`.
4. `node scripts/release/upload-installer.mjs --apply` (server and R2).
5. `node scripts/release/curseforge.mjs` (dry run: it checks that 1.60.1, 1.15.9, 2.5.6, 5.5.4 and 12.1.7 each name one CurseForge game version; if one does not, pass the right name with `--game-version-<edition>` to `scripts/curseforge-upload.mjs`), then `--apply`.
6. Website PR: `site/releases.json` (10.2.0, installer size and sha256, `addonZips` from `SHA256SUMS`), signed with `node scripts/release/sign-feed.mjs --apply`; CurseForge pointers once approved. The download page still offers the Forever zip only; adding the other versions to it is a follow-up.
7. Microsoft Store: submit 10.2.0.0.
