# Companion automatic updates (direct download)

Two ways to install the Windows companion, and exactly one of them updates itself:

| Install | Who updates it |
|---|---|
| Microsoft Store (MSIX) | The Store. The app never replaces itself (`process.windowsStore`, or a path under `WindowsApps`). |
| Direct download (NSIS `.exe`) | The app itself, quietly, from the website (GitHub Releases as the fallback). |

## How the direct build updates

Logic lives in `companion-app/update-check.cjs`; wiring in `companion-app/main.cjs`.

1. 20 seconds after start, then every 4 hours, it reads the website's `https://guilded.kcaron.top/releases.json` (`guilded.companionDirect`: version, size, SHA-256). When the website fails, times out (10 s) or answers oddly, it reads `releases/latest` of `kevincaron28/Guilded` instead (stable only; offline or rate-limited answers keep the last known state and retry at the next check).
2. A newer release is downloaded in the background to `%APPDATA%\Guilded Companion\updates\`: first `https://guilded.kcaron.top/downloads/Guilded.Companion.Setup.X.Y.Z.exe` (the Worker in `worker/index.mjs` passes through the copy kept on the bot's server, or redirects to GitHub when the server has none), then the GitHub asset of the same name if the website fails or serves other bytes. Both are checked against the one size and SHA-256 (releases.json's, or GitHub's `sha256:` digest) before the file is kept; the website's `x-sha256` header lets a wrong file be refused before downloading it.

Since 8 November 2026 (GitHub release downloads timed out for hours), the addon download follows the same order: Repair and Install addon take the zip's SHA-256 from releases.json (`guilded.addonZips`, file name → SHA-256) or else the release's `SHA256SUMS`, then fetch `/downloads/Guilded-vX.Y.Z-forever.zip` from the website and the GitHub zip second. The Problems panel's Get the addon opens the website's zip when it answers, the GitHub one otherwise.
3. It installs silently (`/S --updated`) when the member quits the companion, or at the next start (then the new version restarts). The checksum is verified again just before running it; a mismatch, a stale file, a wrong folder or two failed attempts discards the download.
4. After an update the app shows "Updated to vX" once. No notification is shown for the update itself.
5. Advanced → "Install updates automatically" turns it off. "Update now" in the companion window still works (the window shows it when an update is ready).

The development checkout (`app.isPackaged` false) and non-Windows platforms never self-update.

## Why not electron-updater

electron-updater needs `latest.yml` and a blockmap on every release and verifies SHA-512 from that file. The existing updater already verifies SHA-256 against GitHub's own asset digest and shipped in 7.2. Extending it needs no new release files other than the fixed-name copy below.

## Stable download link

`https://github.com/kevincaron28/Guilded/releases/latest/download/Guilded.Companion.Setup.exe`

This only works if every release carries an asset with that exact name. `scripts/verify-release-artifacts.mjs` adds it (same bytes as `Guilded.Companion.Setup.X.Y.Z.exe`) to the artifact list and to `SHA256SUMS`, so a publish script that uploads the manifest's artifacts uploads it too.

## What each release must do

1. Run `npm run release:prepare` / `verify-release-artifacts.mjs` as before; the manifest now lists `Guilded.Companion.Setup.exe` as well. Upload every artifact in the manifest (the per-release `publish-release.mjs` asserts the asset count equals the manifest, so nothing else to change).
2. Update `site/releases.json` → `guilded.companionDirect.version`, `.size` (bytes) and `.sha256` (the SHA-256 of the installer, shown on `/companion/`), and `guilded.addonZips` (each zip copied into `site/downloads/` → its SHA-256; `tests/companion-auto-update.test.ts` checks they match). Copy the installer to the bot's server first: `scp` it, then `sudo install -m 644 -D` it as `/var/lib/guilded/downloads/Guilded.Companion.Setup.exe` and as `Guilded.Companion.Setup.X.Y.Z.exe` (Caddy serves that folder at `/downloads/`, behind the origin gate). Then upload the same two files to the R2 mirror (live since 9 November 2026, served at `https://dl.kcaron.top`, tried first by the Worker): `npx wrangler r2 object put guilded-downloads/Guilded.Companion.Setup.X.Y.Z.exe --file <path> --content-type application/vnd.microsoft.portable-executable --remote`, the same for `Guilded.Companion.Setup.exe`, and check `curl -sI https://dl.kcaron.top/Guilded.Companion.Setup.exe` shows the new size. Keep the last three versioned files; delete older ones (`npx wrangler r2 object delete guilded-downloads/<name> --remote`). Never store installer pieces in KV: on the free plan the Worker was cut off mid-stream (8 November 2026). `companionDirect.url` stays the GitHub fixed-name link for older companions and old links; companions from this change on use `siteUrl` and releases.json, which the site build publishes at `/releases.json`.
3. Never publish a release as a pre-release or leave it a draft if members should receive it: the updater only reads the latest stable release.
4. The first release that includes the fixed-name asset is the one that makes the stable link work. Until then the link returns 404 (8.4.6 does not have it).
5. Nothing to clean up on the bot server: `guilded-prune-downloads.path` (installed by `deploy/update.sh`) runs `deploy/prune-downloads.sh` whenever `/var/lib/guilded/downloads` changes and keeps the three newest versioned installers and the three newest `.prev-X.Y.Z` rollback copies. The fixed-name `Guilded.Companion.Setup.exe` is never touched; older versions stay on their GitHub releases.

## Staged rollout, visible failures and the download checksum (9.4)

- **Staged rollout.** `guilded.companionDirect` in `site/releases.json` may carry `"rolloutPercent": 0-100`. A direct-download companion downloads and installs an update only when a stable hash of its device key (the zero-setup device secret; the PC name when there is none) modulo 100 is below the percent. A missing, non-numeric or out-of-range value means 100, so an old feed behaves as before. The same install always has the same bucket, so raising the number only adds installs: publish a release with `25`, watch the logs and the bug inbox, then edit the file to `50`, `100` (or remove the key). `0` pauses a bad release for everyone who has not downloaded it. It never blocks a member who presses "Update now", an installer already downloaded, or the Store build. Startup.log says `skipped (staged rollout ...)`. The hash never leaves the PC.
- **Visible failures.** A failed download, size or SHA-256 check, or install shows one line in the companion window: "Update failed — retrying at HH:MM" (the next check, every 4 hours; or the end of an install back-off), with a Try again button. A checked update that waits for WoW to close shows "Update ready — installs when WoW closes". Both clear by themselves after the next good step.
- **`x-sha256` on downloads.** The companion already rejects a download whose `x-sha256` response header differs from the feed's hash, before reading the body. `worker/index.mjs` now passes that header through from the origin. The origin (Caddy `file_server` on Oracle, `/var/lib/guilded/downloads/`) must send it: see `docs/DOWNLOADS_RELIABILITY.md`. Until it does, nothing changes (the header is optional).

## Faster rollback (switch off)

`FAST_ROLLBACK` in `companion-app/update-rollback.cjs` is `false` until after the 9 December 2026 raid launch. With it on, during an update's trial: a start that fails before the window and tray are up (a throw while loading, or a start-up error) relaunches the app at once; the previous installer starts after 2 failed starts instead of 3; and a run counts as healthy only once start-up finished. It applies from the release that ships it as `true` (the updated version does the guarding). A crash the app cannot catch (a native crash) is still counted only at the next start, and a PC with no kept installer (no healthy update yet) still has nothing to go back to.

## Signed releases (9.5.12)

`site/releases.json` carries `guilded.signature`, an Ed25519 signature (`{ "alg": "ed25519", "keyId", "value" }`) over exactly the fields the companion installs from: `companionDirect.version`, `.size` and `.sha256`, and every `addonZips` name and SHA-256 (the message is built by `signedMessage()` in `companion-app/release-signature.cjs`). CurseForge links, Store versions and the other blocks are not signed, so they can be edited without signing again. The companion carries the owner's public key (`companion-app/release-keys.cjs`) and checks the signature before it trusts a checksum; the downloaded installer or zip must then match that checksum.

- **Wrong signature** (a listed key, a signature that does not match): always refused. The website installer is not used; an addon install stops before downloading anything.
- **No signature, or one made with a key this build does not list:** accepted and written to `startup.log` (`... not signed: accepted (signatures are not required yet)`), exactly as before 9.5.12, until enforcement is on.
- **Enforcement on** (`REQUIRE_RELEASE_SIGNATURE = true` in `release-keys.cjs`, or `"requireSignature": true` in the `guilded` block of releases.json; the feed can turn it on, never off): an unsigned release is refused, GitHub's own checksums (not signed) are no longer used, and the update is shown with the download page only. Enforcement needs at least one key in the build; without one it stays off, so a mistake cannot lock every member out.

### The owner's key (once)

1. Make the key pair **outside the repository**: `node scripts/release-sign.mjs keygen --out "%USERPROFILE%\.guilded-release"`. It writes `guilded-release-ed25519.pem` (PKCS#8, never overwritten) and refuses any folder inside the repository. Keep that file only on your PC, plus one copy in your password manager or on an offline USB key. Losing it means shipping a companion with a new public key before releases can be signed again; anyone who has it can sign a release members will install.
   (Equivalent without the script: `openssl genpkey -algorithm ed25519 -out guilded-release-ed25519.pem`; the raw public key is the last 32 bytes of `openssl pkey -in guilded-release-ed25519.pem -pubout -outform DER`, in base64.)
2. Paste the line it prints (`{ id: "...", publicKey: "..." }`) into `RELEASE_PUBLIC_KEYS` in `companion-app/release-keys.cjs`, merge, and ship that companion. Only companions from that release on can check signatures.
3. Set `GUILDED_RELEASE_SIGNING_KEY` to the `.pem` path in your own shell or user environment (never in `.env.local` or any file in the repository).

### Every release

After step 2 of "What each release must do" (the new `companionDirect` and `addonZips` checksums are in `site/releases.json`), run `npm run release:sign` and commit the file with the pointer change. It signs only those fields, checks the result against the keys in `release-keys.cjs` and exits 1 if the key is not listed there. `npm run release:verify-signature` checks the file (add `-- --require` to fail on a missing signature); `scripts/verify-release-artifacts.mjs` and `tests/companion-release-signature.test.ts` fail on a wrong one. Any later edit of a checksum needs `release:sign` again.

### Enforcement is on since 9.6.0

Owner OK on 6 December 2026: companions built from 9.6.0 on have `REQUIRE_RELEASE_SIGNATURE = true` (`SIGNATURES_REQUIRED_SINCE = "9.6.0"` in `release-keys.cjs`). Companions 9.5.12-9.5.14 still accept unsigned releases; the update from them to 9.6.0 is checked the old way. From then on, for every release:

- `addonZips` lists **Guilded, GuildedDungeons and GuildedDuels** zips of the new version. A companion updates each of the three that is installed and takes its checksum only from the signed list; a missing Duels entry means a member's Guilded Duels never updates.
- From the first release after 10.2.0, `addonZips` lists those three addons' zips for **every WoW version** (`-forever`, `-classic-era`, `-classic-tbc`, `-classic-mists`, `-retail`; take them from the release's `SHA256SUMS`): the companion installs the zip of the watched game folder's version (docs/plans/OTHER_WOW_VERSIONS.md, S1b).
- Keep the entries of every version from 9.6.0 on that members may still run, the Store version above all (the Store lags the direct download). Only the checksums are needed: the zip itself can come from GitHub's release when the website no longer has it. Removing an entry leaves those companions unable to install their addon.
- `npm run release:verify-signature` exits 1 when one of those zips is missing (`missingAddonZips` in `scripts/release-sign.mjs`), and `tests/companion-release-signature.test.ts` fails on the committed file.
- A release the website cannot serve signed (no key, wrong key, unreadable feed) is never installed: the companion keeps running its current version and shows the download page, so a mistake cannot stop a companion, only its update.

### Turning enforcement on

After at least one release with your key in `release-keys.cjs` has reached most members and every `site/releases.json` since then is signed: either add `"requireSignature": true` to the `guilded` block of releases.json (takes effect at the next update check, no release needed), or set `REQUIRE_RELEASE_SIGNATURE = true` in `release-keys.cjs` for the next build. Companions older than the key-carrying release never check signatures.

Before it is turned on:

- **Keep older addon zips listed.** The addon installer fetches the zips of the companion's own version, and the Store version lags the direct download. `addonZips` must keep the entries of every version members may still run (at least the Store version), or those companions answer "The signed release list has no addon for version X". `npm run release:verify-signature` warns about this. Edit the list, then sign again.
- **The feed switch is not a defence against a taken-over feed** (whoever controls releases.json can leave `requireSignature` out). Only the build switch `REQUIRE_RELEASE_SIGNATURE` protects against that.

With enforcement on, an installer downloaded earlier without a valid signature is dropped and fetched again from the signed release (at the next check, start or quit it is not run).

### Key rotation

Add the new public key to `RELEASE_PUBLIC_KEYS` beside the old one, ship that companion, then sign with the new key. Remove the old key a few releases later.

## Backups of the member's saved data (9.5.12)

`companion-app/saved-backups.cjs` keeps gzip copies of every `Guilded*.lua` in each synced account's `WTF\Account\<account>\SavedVariables` under the companion's data folder (`%APPDATA%\Guilded Companion\backups\<account>-<hash>\<time>-<reason>\`; the Store build uses its own data folder). A copy is taken before every addon update, before Standings.lua or Accepted.lua is replaced (at most once an hour), and once a day while WoW is surely closed; identical bytes are never copied twice. Kept: every copy of the last 24 hours (at most 30), the newest of each of the last 7 days, the newest of each week for a month, and always the newest one. Advanced, "Backups of your addon data", lists them with date and size; Restore works only while WoW is closed, copies the current files first ("Before a restore") so it can be undone, checks each file's SHA-256 before writing, and replaces files through a temporary file. Reset this companion removes the backups with the rest of the data folder.

## Getting existing 8.4.6 direct installs onto auto-updates

8.4.6 and earlier only update when the member presses "Update now". They need one last manual update to the first release that contains this updater; from then on it is automatic.

## Delta downloads (T2, off)

`companion-app/delta-update.cjs`, switch `DELTA_DOWNLOADS = false`. When on, the background download of an update starts from the installer kept from the running version (`update-rollback.cjs`, the same file a rollback uses) and fetches only the parts that changed, by HTTP `Range` from the website's copy, then checks the rebuilt file against the same size and SHA-256 a full download must match. Those values are the signed ones, so signature enforcement is unchanged. Anything unexpected (no kept installer, no chunk list, a server that ignores `Range`, a part that does not match its checksum, more than 60% changed, more than 400 ranges) falls back to the full download, and `startup.log` says why.

- **What a release must publish:** `node scripts/installer-chunks.mjs Guilded.Companion.Setup.X.Y.Z.exe [--compare <previous installer>]` writes `site/downloads/Guilded.Companion.Setup.X.Y.Z.exe.chunks.json` (about 110 KB: a SHA-256 and a size per part, content-defined parts of about 64 KB). Commit it with the release pointer change; the site build publishes it under `/downloads/`. The list is not signed: a wrong list can only make the final check fail.
- **Measured** on four real installers (about 123 MB each): 9.1.5 to 9.3.6 would download 4.4 MB (4%), but 9.3.6 to 9.4.7 and 9.4.7 to 9.5.14 would download 88% and 91%. The installer is one solid compressed stream, so a change near its start shifts everything after it. Until `electron-builder` packs it for differential updates (not changed here: it changes the release artifact), the delta only helps when little changed early in the stream, and the 60% rule then makes it a full download. Check `--compare` before turning the switch on.
- **Addons:** the addon zips are about 0.6 MB, so they are not delta-downloaded.
- Chunking the kept installer reads about 123 MB and takes a few seconds, in 512 KB slices that yield to the window.
