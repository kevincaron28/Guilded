# Guilded 10.5.0: releasing it from the PC

**The go:** Kevin typed "release" in the project on 1 January 2027. It covers Guilded 10.5.0, the companion of #2169 and GoldCandle 0.9.1. Start only when the "Release 10.5.0" pull request and #2169 are merged and the checks on main are green. Do the steps in order. If a step fails, stop there, change nothing else and report the step and its last lines. Never overwrite a published file.

**Steps marked "KEVIN ONLY" are never done by the session**: a password, a code, terms to accept or a sign-in. When one shows up, leave its page open, go on with the next step that does not need it, and report in one line what Kevin has to press and where.

Trash Pull and the phone app are not part of these steps.

## 0. Before the first step

- Main holds #2169: `git log origin/main --oneline --grep="#2169"` prints one line.
- The Quebec Gold Bot folder is on clean `main`. Anything untracked in it stops the bot update.
- Release and build files stay in `D:\GuildedRelease`. The first script makes a fresh copy of main there.
- What needs Kevin, step by step. "Nothing" means that the saved logins on this PC do it; only an expired one stops it.

| Step | KEVIN ONLY |
|---|---|
| 1 Build | Nothing |
| 2 GitHub release | Nothing, unless `gh auth status` says the login expired: a new `gh auth login` is for Kevin |
| 3 Bot | Nothing |
| 4 Installer | Nothing, unless wrangler asks to log in: that page is for Kevin |
| 5 Website | Nothing. The signing key is a file on this PC; if a passphrase is asked, stop and report it |
| 6 CurseForge | Nothing with the saved key. If CurseForge answers 401 or 403, a new key is for Kevin to make. For the page text: a sign-in at authors.curseforge.com, if it asks |
| 7 Microsoft Store | The sign-in at Partner Center with its code, and any agreement or declaration that Partner Center shows |
| 8 Look | Nothing |

## 1. Build the files (Git Bash, about 5 minutes; heavy, so not while a game runs)

```bash
set -eo pipefail
export npm_config_cache='D:\GuildedRelease\npm-cache' ELECTRON_CACHE='D:\GuildedRelease\electron-cache' ELECTRON_BUILDER_CACHE='D:\GuildedRelease\electron-builder-cache' TEMP='D:\GuildedRelease\tmp' TMP='D:\GuildedRelease\tmp'
D=/d/GuildedRelease/guilded-10.5.0-release; OUTW='D:\GuildedRelease\guilded-10.5.0-release-files'
[ -e "$D" ] && { echo "EXISTS - STOP"; exit 1; }
git clone -q -c core.autocrlf=false "$(git -C "/c/Users/Kev/Desktop/Quebec Gold Bot" remote get-url origin)" "$D"
cd "$D"
[ "$(node -p "require('./package.json').version")" = 10.5.0 ] || { echo "MAIN IS NOT 10.5.0 - STOP"; exit 1; }
[ "$(git log -1 --format=%s | cut -c1-14)" = "Release 10.5.0" ] || echo "NOTE: something merged after the release pull request; report it before going on"
npm ci --prefer-offline --no-audit --no-fund >/d/GuildedRelease/tmp/ci-root.log 2>&1 & A=$!
npm ci --prefer-offline --no-audit --no-fund --prefix companion-app >/d/GuildedRelease/tmp/ci-comp.log 2>&1 & B=$!
wait $A || { tail -20 /d/GuildedRelease/tmp/ci-root.log; exit 1; }
wait $B || { tail -20 /d/GuildedRelease/tmp/ci-comp.log; exit 1; }
node scripts/release/build-zips.mjs --apply --out "$OUTW" 2>&1 | tail -4
npm run dist --prefix companion-app 2>&1 | tail -4
npm run companion:selftest 2>&1 | tail -4
node scripts/release/build-zips.mjs --apply --gather-only --out "$OUTW" 2>&1 | tail -2
ls /d/GuildedRelease/guilded-10.5.0-release-files | wc -l; git rev-parse HEAD; echo BUILD_DONE
```

Good when it says `"selfTest":"ok"` and `BUILD_DONE`, and the folder holds 15 zips, the installer under two names and `SHA256SUMS`. The release itself has 21 files: these and the three zips without a WoW version in their name.

## 2. GitHub release (public)

Before the bot, because the post it makes links to this page.

```bash
cd /d/GuildedRelease/guilded-10.5.0-release
gh release view v10.5.0 -R kevincaron28/Guilded >/dev/null 2>&1 && { echo "ALREADY OUT - STOP"; exit 1; }
gh release create v10.5.0 /d/GuildedRelease/guilded-10.5.0-release-files/* -R kevincaron28/Guilded --target "$(git rev-parse HEAD)" --title "Guilded 10.5.0" --notes-file docs/V10_5_0_RELEASE_NOTES.md --latest
gh release view v10.5.0 -R kevincaron28/Guilded --json assets --jq '.assets|length'
```

## 3. Bot (about 15 seconds offline)

From a Command Prompt:

```bat
cd /d "C:\Users\Kev\Desktop\Quebec Gold Bot"
git switch main
git pull --ff-only
redeploy-oracle.bat --yes
```

It backs up the database first and waits for green checks. **The backup is a must.** No new database change is expected: the live bot (435f616f) already has the three of this version. If the backup line does not say it worked, stop and report it. Good when the server's `/health` says ok with `botVersion` 10.5.0. The bot then posts "Guilded 10.5.0 is live" by itself, once per server that has release posts on, with the five lines of `data/releases.json`.

## 4. Installer on the bot's server and the mirror

First without `--apply` to read the plan, then with it. It ends by checking the size the mirror serves.

```bash
node scripts/release/upload-installer.mjs --file 'D:\GuildedRelease\guilded-10.5.0-release-files\Guilded.Companion.Setup.10.5.0.exe'
node scripts/release/upload-installer.mjs --file 'D:\GuildedRelease\guilded-10.5.0-release-files\Guilded.Companion.Setup.10.5.0.exe' --apply
```

## 5. Website and automatic updates (public once merged)

```bash
git switch -c site/10.5.0-feed
node scripts/release/site-feed.mjs --dir 'D:\GuildedRelease\guilded-10.5.0-release-files'
node scripts/release/site-feed.mjs --dir 'D:\GuildedRelease\guilded-10.5.0-release-files' --apply
node scripts/release/sign-feed.mjs --apply
npm run site:build
npx vitest run tests/site-release-line.test.mjs tests/curseforge-pointer.test.mjs tests/companion-auto-update.test.ts tests/companion-release-signature.test.ts
```

All four test files must pass. The signing key's path comes from `GUILDED_RELEASE_SIGNING_KEY` on the PC and is never printed. Commit `site` and `tests`, push the branch, and open the pull request "Website feed: Guilded 10.5.0 (GitHub release, installer, addon zips)". Tell the coordinator its number: it is merged from the cloud once green. The website, and the companions that update themselves, follow.

## 6. CurseForge (public once CurseForge approves)

If 10.5.0 is already on the Files page of Guilded, Guilded Dungeons or Guilded Duels, stop.

```bash
node scripts/release/curseforge.mjs --dir 'D:\GuildedRelease\guilded-10.5.0-release-files'
node scripts/release/curseforge.mjs --dir 'D:\GuildedRelease\guilded-10.5.0-release-files' --apply
```

The first line is a dry run: go on only when it names 15 files and no error. Keep the printed links for the website once the files are approved.

### GoldCandle 0.9.1 (beta, its own project)

```bash
npm run goldcandle:zip
node scripts/curseforge-upload.mjs --goldcandle --dry-run
node scripts/curseforge-upload.mjs --goldcandle
```

Go on after the dry run only when it names GoldCandle 0.9.1, one file and no error. `CURSEFORGE_API_TOKEN` comes from `.env.local` of the Quebec Gold Bot folder; never print it. Once CurseForge approves the file, a pull request adds a `goldcandle` entry to `data/releases.json` (docs/RELEASE_POSTS.md).

## 7. Microsoft Store (public once Microsoft approves)

Look at the state of 10.4.0.0 first. If it is still in certification, leave it alone: submit 10.5.0.0 after it passes.

`npm run store:package`, then `STORE-STEPS.txt` in `Desktop\guilded-store-10.5.0` (docs/MICROSOFT_STORE_MSIX.md, "Updating the Store"). It is submitted in Partner Center in Kevin's Chrome, where the owner is signed in. **KEVIN ONLY:** if it asks to sign in, for a code, or to accept an agreement, stop there and report it. The Store version is 10.5.0.0.

## 8. Look at it, then report

| Look at | It is right when |
|---|---|
| The bot's `/health` | ok, 10.5.0 |
| The release post on Kevin's test server or his own server | One post, with five lines |
| github.com, the Guilded releases page | 10.5.0 is Latest, 21 files |
| guildedwow.com, home and download pages | 10.5.0, January 1, 2027 |
| The companion on this PC | It offers or installs 10.5.0, then brings the 10.5.0 addon (with WoW closed) |
| CurseForge | Three projects with five new files each, approved or under review; GoldCandle 0.9.1 beta in its own project |
| The second WoW account in that companion | If it asks about it, leave Add or Not mine to Kevin |
| Partner Center | 10.5.0.0 in certification |

## If something is wrong afterwards

- Bot: `docs/DEPLOY_ORACLE.md`, going back to the version before; the database changes only add.
- Companion and website: revert the website pull request. Companions then stop offering 10.5.0; those already updated stay.
- GitHub: mark v10.4.0 as Latest again. Don't replace files of a published release.
- CurseForge: archive the 10.5.0 files there.
