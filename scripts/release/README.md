# Release helpers

The repeatable steps of a release that used to live only in coordinator sessions (ops audit of 3 December 2026, W3
and W11). Each script **prints its plan and changes nothing** unless it is given `--apply`. None of them reads, prints
or stores a secret: each uses a credential where it already lives.

Run them from the repository root, on a clean checkout of `main` at the version-bump commit (the release build folder,
for example `D:\Kev\Desktop\qgb-rel9512`), after `npm ci` in the root and in `companion-app`.

| Step | Script | Needs |
|---|---|---|
| 0. Version bump PR merged, CI green | (by hand: `CHANGELOG.md`, release notes, the version files) | |
| 1. Addon zips, one per WoW version (`-forever`, `-classic-era`, `-classic-tbc`, `-classic-mists`, `-retail`), gathered with `SHA256SUMS` | `node scripts/release/build-zips.mjs` | |
| 1b. The companion installer | `npm run dist --prefix companion-app`, `npm run companion:selftest`, then `build-zips.mjs --apply --gather-only` | |
| 2. GitHub release | (by hand, or `gh release create vX.Y.Z <files> --notes-file docs/VX_Y_Z_RELEASE_NOTES.md`) | your GitHub login |
| 3. Sign `site/releases.json` after its checksums and `guilded.github` `version` + `publishedAt` (the release day, shown on the home page) are updated | `node scripts/release/sign-feed.mjs` | `GUILDED_RELEASE_SIGNING_KEY` |
| 4. Installer on the bot server and the R2 mirror | `node scripts/release/upload-installer.mjs` | `~/.ssh/guilded_oracle`, `npx wrangler login` |
| 5. CurseForge upload | `node scripts/release/curseforge.mjs` | `CURSEFORGE_API_TOKEN` |
| 6. Website PR: `site/releases.json`, `site/downloads/` and the two tests that hold the version, before step 3 signs | `node scripts/release/site-feed.mjs` | |
| 7. Bot deploy, Store | (by hand: `docs/COMPANION_AUTO_UPDATE.md`, `docs/DEPLOY_ORACLE.md`, `docs/MICROSOFT_STORE_MSIX.md`) | |

Add `--apply` to a step once its plan looks right.

## 1. `build-zips.mjs`

Runs `npm run addon:zip`, `dungeons:zip`, `duels:zip`, `addon:editions` and `addon:verify-editions`, then copies the
zips (and the installer, under its versioned and fixed names, if `dist/companion` has it) into
`%USERPROFILE%\Desktop\guilded-release-<version>` (`--out` changes it) and writes `SHA256SUMS`. That folder is what
`scripts/curseforge-upload.mjs` reads. `--gather-only` skips the builds.

The Dungeons sync may rewrite only the line endings of `addon/*/Shared/*.lua`; `git checkout` those files after it.

## 3. `sign-feed.mjs`

Wraps `scripts/release-sign.mjs` (docs/COMPANION_AUTO_UPDATE.md, "Signed releases"). The private key path comes only
from `GUILDED_RELEASE_SIGNING_KEY`, set in your own shell, never in `.env.local` or any repository file. The script
refuses a path inside the repository and never prints the key. Without `--apply` it shows the current signature; with
it, it signs and then verifies with `--require`. Sign after every change to a checksum in the feed.

## 4. `upload-installer.mjs`

Copies the installer to the bot server (`deploy/bot-server.txt`, or `--server`, or `GUILDED_SERVER`) and installs it in
`/var/lib/guilded/downloads` as `Guilded.Companion.Setup.<version>.exe` and as the fixed name. The old fixed name is
kept as `Guilded.Companion.Setup.exe.prev-<old version>`; `guilded-prune-downloads` keeps three of each. Then it puts
both names in the `guilded-downloads` R2 bucket with wrangler and checks that `https://dl.kcaron.top` serves the new
size. The dry run prints the exact script it would run on the server. It also prints the size and SHA-256 to put in
`site/releases.json` (`companionDirect`). `--skip-server` and `--skip-r2` do one half.

## 5. `curseforge.mjs`

Wraps `scripts/curseforge-upload.mjs`. Without `--apply` it runs that script's own `--dry-run`, which checks the token,
the CurseForge game versions of each WoW version (defaults 1.60.1 and 1.60.2 for WoW Forever, 1.15.9 Classic Era, 2.5.6 TBC
Anniversary, 5.5.4 Mists Classic, 12.1.7 Retail; `--game-version` changes Forever's, `--game-version-<edition>` another's,
with commas between several)
and the zips, and uploads nothing. `--editions forever,retail` uploads only those versions. With `--apply` it uploads
Guilded, Guilded Dungeons and Guilded Duels for each version, each file under its own game versions, and prints the
links for `site/releases.json` once CurseForge approves them. Every zip is checked before the first upload, so a
missing one stops the run before anything goes up.

GoldCandle has its own project (1856816) and version (its `.toc`), so it is not part of `curseforge.mjs`. After
`npm run goldcandle:zip`, `node scripts/curseforge-upload.mjs --goldcandle --dry-run` checks the token, the game versions
(1.60.1 and 1.60.2),
`dist/preview/GoldCandle-v<version>-preview.zip` and `docs/curseforge/GOLDCANDLE_<version>_CHANGELOG.md`; without
`--dry-run` it uploads that zip as a Beta with that changelog. It is public once CurseForge approves it, so it runs only on
Kevin's go.

## Not scripted yet

The version bump itself, the GitHub release, opening the website PR and the Microsoft Store submission are still done by hand.
The bot deploy is `redeploy-oracle.bat` (it runs `deploy/update.sh`, which waits for green CI and dumps the database).
