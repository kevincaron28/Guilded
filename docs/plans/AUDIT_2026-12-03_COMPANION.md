# Companion and install path audit, 3 December 2026 (track 4)

Scope: `companion/`, `companion-app/` (Electron), the installer, the Microsoft Store package, self-update, addon auto-install and the upload path.

Read-only. The companion was not launched, the tests were not run, no production data was read, nothing was committed.

**Code read:** checkout `89a8e661` (9.5.9 plus the fixes merged on 2 December). Line numbers are from it. `origin/main` moved to the 9.5.10 release merge during the audit; its only companion change is passing the duel challenge to the addon (`companion/device-receipts.mjs`, `companion/engine.mjs`). On 3 December its acceptance table still shows GitHub, installer, CurseForge and Store as pending.

**Reuses:** [AUDIT_2026-12-02_CLIENT.md](AUDIT_2026-12-02_CLIENT.md) ("client audit" below).

## 1. What exists today

**Two ways to install**

| | Direct download | Microsoft Store ("Guild Sync Companion") |
|---|---|---|
| Package | NSIS one-click, per user, unsigned (`companion-app/package.json:126`), 122.9 MB | MSIX, signed by the Store (`build-msix.cjs`) |
| Update | silent self-update | Store, nudged every 6 h through the Store API (`store-update.cjs`) |
| Start with Windows | Run key, read back from Windows (`autostart.cjs`) | package startup task (`store-startup.cjs`) |

**Install and setup**
- The installer closes a running companion, replaces a Store copy while keeping its settings, restores the uninstall entry after a failed install and keeps member data on uninstall (`installer.nsh`, `replace-store.ps1`).
- No setup screens: it finds WoW on every fixed drive (`detect-wow.cjs`), installs the addon, gets a device key and syncs without a Discord sign-in (`main.cjs:966-972`, `companion/device-sync.mjs`).
- One small EN/FR window with four status lines and a tray menu, plus an Advanced view with Repair, a support report, CSV export and GRM import.

**Self-update** (`update-check.cjs`, `idle-update.cjs`, `update-rollback.cjs`)
- Reads the website's `releases.json`, GitHub as fallback; checks every 4 h; size and SHA-256 checked.
- Installs when idle, at quit or at next start; waits at most 2 h for WoW to close.
- Staged rollout, failure back-off, rollback after repeated failed launches, CI self-test of the packaged app.
- Installer served from the R2 mirror, then the server, then GitHub (`worker/index.mjs` `hostedDownload`).

**Addon auto-install** (`addon-installer.cjs`, `addon-auto-update.cjs`): Forever zip, checksum, safe unzip, previous folder moved to `Interface\Guilded backups`, only while WoW is closed, back-off and five tries.

**Upload path** (`companion/engine.mjs`): folder watch plus a 30 s fallback, split uploads (now with per-part results), gzip, pruning of what the bot holds, jittered retries, 18 s timeout, long-poll standings with back-off. Settings are encrypted with Windows protected storage. The renderer is sandboxed with a strict CSP and validated IPC (`ipc-security.cjs`).

**Numbers:** about 11,900 lines of `.mjs`/`.cjs` in the two folders, about 90 test files matching `companion*`, Electron 45.4.1, electron-builder 26.18.0.

## 2. Weaknesses, ranked by harm and effort

| # | Weakness | Harm | Effort | New? |
|---|---|---|---|---|
| 1 | Self-update and addon install trust one unsigned channel | Very high, unlikely | M | client audit 3, still open |
| 2 | An addon hotfix takes a whole companion release and can reach a raider hours or days later | High on raid nights | S–M | new |
| 3 | Zero-setup PCs get no standings back in game, and the window is green | Medium–high | S (say it) / M (fix) | new |
| 4 | Unsigned installer, and the two download pages disagree on what to pick | Medium: lost installs | S (pages) / M (signing) | partly new |
| 5 | Rollback misses a first update and "healthy" only means "still alive" | High when it happens | S–M | client audit 4 |
| 6 | No copy of the member's saved data is ever kept | High when it happens | S–M | new |
| 7 | Nothing tells a new member what is sent before it is sent | Medium: trust | S | new |
| 8 | Saved file parsed on the app's main thread | Low–medium | M | client audit 7 |
| 9 | Addon backups grow forever | Low | S | client audit 9 |
| 10 | Dead and duplicated code; very large files | Low | S / L | partly new |

**1. One trust root, no signature.** The version, URL and SHA-256 all come from `releases.json` (`update-check.cjs:64-76`), and the installer runs silently. The addon zips are checked the same way (`addon-installer.cjs:239-249`). The checksum catches corruption, not whoever can publish that file (a merge to `main`, the Cloudflare account) or a GitHub release. Store installs are protected for the app, but not for the addon they download.

**2. Hotfix latency.** The companion only installs the addon of its own version (`main.cjs:1465`, `addon-installer.cjs:37-44`). So a one-line Lua fix needs a new 122.9 MB installer and a Store submission. A direct install then waits for the next check (up to 4 h, `update-check.cjs:23`), then up to 2 h for WoW to close (`idle-update.cjs:18`), and the addon itself still needs WoW closed. Store members wait for certification. There is no "Check for updates" control while automatic updates are on: `versionStatus` (`update-check.cjs:271`), written for a version panel, is no longer called by the app.

**3. Standings never come back before a sign-in.** `refreshStandings` returns at once in device mode (`engine.mjs:992`, `:1148`). The companion page promises it "brings standings back to the game" (`site/pages/companion.md`, lead line) and says sign-in is optional. The account line is green "This PC, not signed in" (`companion/main-status.mjs:79`) and does not say what is missing. Guildmates' in-game relay may cover part of this; not checked in game.

**4. SmartScreen and mixed advice.** `site/pages/download.md:14` puts the Store first and labels the .exe "unsigned". `site/pages/companion.md:5` puts the .exe first as the main button and asks the member to click "More info → Run anyway". The project's own note says Store first. The Store also lists the app under a different name than the window shows. `site/releases.json` still records the Store at 9.4.1.

**5. Rollback gaps.** A rollback installer exists only if the running version itself arrived through the updater and stayed up (`update-rollback.cjs:103`); a fresh install has none. It triggers after three failed launches (`:23`), which for a tray app can be days. "Healthy" is ten minutes of process life (`:24`), even if the engine never started.

**6. No saved-data backup.** The companion reads `Guilded.lua` at every save but keeps no copy; the only backups are of its own settings and of addon program files. The in-game backup code can also be too large to restore (client audit 2). For a guild's EP/GP and loot history this is the cheapest safety net available.

**7. Silent first upload.** The one-click installer starts the app, which registers a device and uploads at once. The privacy sentence sits at the bottom of Advanced (`renderer/main.html:59`). The zero-setup behaviour is a deliberate owner decision; the gap is only that nobody is told.

**8. Main-thread parsing.** The engine is imported into the Electron main process (`main.cjs:194`). The client audit measured 624 ms for a 3.9 MB synthetic file; a window freeze is inferred, not observed.

**9. Backups never pruned.** `addon-installer.cjs:190` adds a folder per update; nothing removes one.

**10. Cleanup.**
- `main.cjs:117-131` runs the Store settings import twice (the second block is a copy; harmless because the first leaves nothing to do).
- `addonDownloadUrl` / `addonDownloadMirror` (`companion/problems.mjs:66-77`) describe an `open-addon-download` action that `main.cjs` no longer has; no app code calls them.
- `main.cjs` is about 1,600 lines and `engine.mjs` about 1,180, with three upload paths.
- Neither `.toc` carries `X-Curse-Project-ID` or `X-Wago-ID`, which addon managers can use to recognise an install (benefit not verified).

**Fixed since the client audit:** split uploads reported as synced when a part was refused (finding 1) is fixed in source (#1334, `engine.mjs:464` onward) and ships with 9.5.10.

**Not checked:** a real fresh install, SmartScreen and antivirus behaviour, the Store build, update and rollback on a real PC, a CurseForge or WowUp managed addon folder updated by the companion at the same time.

## 3. Competitors

| Product | Platforms and signing | Does better than us | We do better |
|---|---|---|---|
| [WowUp](https://wowup.io/) ([guide](https://wowup.io/guide/wowup/overview)) | Windows, macOS, Linux; says it is signed by WowUp LLC, macOS notarized; free, open source, Patreon | Signed; Mac and Linux; manages every addon with [hourly auto-update](https://wowup.io/guide/my-addons/addons); backs up interface settings; lists every game version found | Syncs data both ways; no per-addon setup; update rollback and staged rollout (none seen on their pages) |
| [CurseForge app](https://www.curseforge.com/download/app) | Windows, macOS, Linux; standalone or Overwolf; ads, premium from $2.50/month | Where players already get addons; one-click install and updates for everything | No ads, no platform; sets up WoW and the addon by itself. Whether the app fully supports Forever is only confirmed by third-party guides |
| [Raider.IO client](https://raiderio.com/addon) ([install](https://support.raider.io/kb/raider-dot-io-mythic-plus-addon/how-do-i-install-the-raiderio-client)) | Signing not stated; premium | Keeps data inside the addon fresh (up to 8 times a day for patrons); [live tracking](https://raider.io/news/159-introducing-raiderio-live-tracking) from the combat log, so no reload is needed to report a run | Works with no account; guild tools, duels, loot; free for everyone |
| [Archon app](https://www.archon.gg/wow/articles/help/archon-app-help-and-faq), replacing the Warcraft Logs uploader | Premium and video features | Uploads while you play (live logging), can start logging by itself | Nothing to start or enable: `/reload` or logout is enough. (Archon's pages refused the fetch; this comes from search summaries) |
| [TSM Desktop App](https://www.tradeskillmaster.com/app) | Account login; premium | Backs up and restores addon settings, remote backups for premium; CSV export of accounting | No account or password; zero setup. (TSM refuses automated access to its site; this comes from search summaries) |

**Signing options**
- [SignPath Foundation](https://signpath.org/terms.html) is free but requires an OSI-approved licence. Guilded uses PolyForm Noncommercial (`LICENSE`), so it does not qualify as things stand.
- [Microsoft Artifact Signing](https://learn.microsoft.com/windows/apps/package-and-deploy/code-signing-options) accepts individual developers in the USA and Canada, at about US$10 a month. Confirm the price in the Azure calculator. It reduces SmartScreen warnings over time; it does not promise to remove them at once.

**Where the gap is real:** signing, backups, Mac users (the addon works there but nothing syncs for them except through other players), and no data until `/reload`. The last one is a limit of reading SavedVariables; matching live tracking would mean reading the combat log, which is a large change.

## 4. Improvements proposed

### Before 9 December

| Size | Improvement | Why |
|---|---|---|
| S | Finish publishing 9.5.10 (GitHub, installer, Store) and run its two upload checks | The split-upload data-loss fix is not with members until then |
| S | Add "Check for updates now" in Advanced and the tray, reusing `checkForUpdate` and `versionStatus` | A raid-night fix can be pulled instead of waited for |
| S | Make both download pages say the same thing (Store first), and name the Store listing next to the button | New raiders hit fewer warnings and find the app |
| S | Say on the unsigned account line and the companion page that in-game standings need Discord sign-in | The promise matches what happens |
| S | Freeze companion changes from about 6 December except hotfixes, with the 9.5.10 installer kept as the manual way back | A fresh install has no automatic rollback |

### December

| Size | Improvement | Why |
|---|---|---|
| M | Sign `releases.json` offline and verify it in the app with a built-in public key (installer and addon zips) | Closes the largest risk at no recurring cost |
| S | Keep rolling copies of `Guilded.lua` (for example 10 plus one a day for 14 days) with a Restore button that refuses while WoW runs | Cheap protection competitors already offer |
| S | One first-run line: what is sent, where, and a link to turn syncing off | Trust, with no extra step |
| S | Rollback: keep the current installer from the first install; roll back sooner; healthy means the engine started | Covers the 9.3.7 kind of failure |
| S | Keep only the last three addon backups; remove the dead and duplicated code | Less disk use and less confusion |
| S | Correct the Store version in `releases.json` as part of each certification pass | One true record of what members have |

### Q1 2027

| Size | Improvement | Why |
|---|---|---|
| M | Let the addon have its own version line, listed in `releases.json` with a minimum companion version | Lua hotfixes in minutes, no installer or Store wait |
| M | Code-sign the direct installer (Artifact Signing, owner pays) or retire it in favour of the Store plus winget | Ends "Run anyway" |
| M | Give unsigned devices a read-only standings answer for their own guild, if the proof rules allow it | Zero setup becomes truly two-way |
| M | Parse saved files in a worker process | No window freeze with large files |
| L | Split `engine.mjs` and `main.cjs`, one upload path, failure-path tests | Faster, safer changes |
| L | Study live run reporting from the combat log, and a Mac build, only if members ask | Matches Raider.IO and Archon; large cost |

### Decisions for the owner

1. Pay about US$10 a month to sign the direct installer, or push everyone to the Store?
2. Keep an offline signing key for releases (and where its backup lives)?
3. May a not-signed-in PC receive its guild's standings?
4. Should the addon be allowed its own version number?
