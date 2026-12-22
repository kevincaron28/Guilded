# 10.1.2 release acceptance

Status: prepared 22 December 2026 (owner, 22 December 2026: "Prep the next release"). Merging this PR, deploying the bot and uploading to CurseForge wait for Kevin's typed OK, and the deploy for a database backup.

| Provider | State |
| --- | --- |
| GitHub | v10.1.2 to publish; site/releases.json to sign. |
| Installer | Companion unchanged; the 10.1.2 installer is a rebuild with the new version number only. |
| CurseForge | Guilded, Guilded Dungeons, Guilded Duels 10.1.2 (only Guilded's files changed). GoldCandle unchanged (0.6.1 Beta). |
| Microsoft Store | Nothing new needed; 10.1.1.0 can still be submitted. |
| Google Play | Not part of this release (dungeon finder stage 1 phone side ships with the next Guilded app build). |
| Bot | back up, deploy main head (three migrations, additive only); each server gets one "Guilded 10.1.2 is live" post. |

## Already checked

- PR #1798 merged 22 December with green CI (window.test.ts, digest.test.ts).
- Addon files changed since v10.1.1: only `addon/Guilded/Modules/Minimap.lua` and `addon/Guilded/Modules/Digest.lua` (plus the three `.toc` version lines in this PR). Guilded Dungeons and Guilded Duels have no file change besides the version.

## Automatic (cloud, this PR)

- `npx tsc --noEmit -p .`, `npx eslint .`, `node addon/Guilded/validate-addon.mjs`, `npx vitest run`, the addon zips, `-forever` editions and the Windows release artifact check: results in the PR's CI.
- The CI `guilded-addon` and `guilded-preview-addons` zips compared with the published v10.1.1 zips: only the two Lua files and the `.toc` version lines differ.

## Checks owed in game (not yet done)

- Guild > Dungeon board open, then Role grades and Duels: each opens (#1798).
- A fresh install on a new character: the first login prints no "new guild member(s) seen" line; the second session's digest is normal (#1798).
- Older owed checks: docs/V10_1_1_RELEASE_ACCEPTANCE.md and docs/V10_1_0_RELEASE_ACCEPTANCE.md "Checks owed".

## Checks owed after the deploy

- `/health` ok, botVersion 10.1.2; one "Guilded 10.1.2 is live" post per server, older Guilded release posts gone from that channel (pins kept).
- A core card's Officer menu opens Roster, Raid dates, Size & roles, One-off raid and Apply minimums (#1789).
- A dungeon run card posts as a full-width picture (#1790).

## Ship steps (PC session, after Kevin's OK)

1. Merge the "Release 10.1.2" PR; wait for green CI on main.
2. `redeploy-oracle.bat --yes` from `C:\Users\Kev\Desktop\Quebec Gold Bot` on clean, pulled main (it dumps the database first); check `127.0.0.1:8787/health`.
3. Build the zips and installer at main (`node scripts/release/build-zips.mjs --apply`), then `gh release create v10.1.2 "%USERPROFILE%\Desktop\guilded-release-10.1.2\*" --title "Guilded 10.1.2" --notes-file docs\V10_1_2_RELEASE_NOTES.md --latest`.
4. `node scripts/release/upload-installer.mjs --apply` (server and R2).
5. `node scripts/release/curseforge.mjs` (dry run), then `--apply` for Guilded, Guilded Dungeons and Guilded Duels 10.1.2.
6. Website PR: `site/releases.json` (10.1.2, installer size and sha256, `addonZips` from `SHA256SUMS`), signed with `node scripts/release/sign-feed.mjs --apply`; CurseForge pointer once approved.
