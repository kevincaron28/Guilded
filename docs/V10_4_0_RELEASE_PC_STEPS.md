# Guilded 10.4.0: releasing it from the PC

**The go is the merge of the "Release 10.4.0" pull request (#2067), with green checks on main.** It is merged only after the game check of docs/V10_4_0_PC_STEPS.md passed, because Kevin allowed this release on 31 December 2026 on that one condition: "Yes, if it passes". While #2067 is open, do nothing here. Do the steps in order. If a step fails, stop there, change nothing else and report the step and its last lines. Never overwrite a published file.

**Steps marked "KEVIN ONLY" are never done by the session**: a password, a code, terms to accept or a sign-in. When one shows up, leave its page open, go on with the next step that does not need it, and report in one line what Kevin has to press and where.

GoldCandle, Trash Pull and the phone app are not part of these steps.

## 0. Before the first step

- Main holds #2079 (corrections of a +1), so the bot counts items the way the new addon does: `git log origin/main --oneline --grep="#2079"` prints one line. If it prints nothing, report it before step 3.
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
D=/d/GuildedRelease/guilded-10.4.0-release; OUTW='D:\GuildedRelease\guilded-10.4.0-release-files'
[ -e "$D" ] && { echo "EXISTS - STOP"; exit 1; }
git clone -q -c core.autocrlf=false "$(git -C "/c/Users/Kev/Desktop/Quebec Gold Bot" remote get-url origin)" "$D"
cd "$D"
[ "$(node -p "require('./package.json').version")" = 10.4.0 ] || { echo "MAIN IS NOT 10.4.0 - STOP"; exit 1; }
[ "$(git log -1 --format=%s | cut -c1-14)" = "Release 10.4.0" ] || echo "NOTE: something merged after the release pull request; report it before going on"
npm ci --prefer-offline --no-audit --no-fund >/d/GuildedRelease/tmp/ci-root.log 2>&1 & A=$!
npm ci --prefer-offline --no-audit --no-fund --prefix companion-app >/d/GuildedRelease/tmp/ci-comp.log 2>&1 & B=$!
wait $A || { tail -20 /d/GuildedRelease/tmp/ci-root.log; exit 1; }
wait $B || { tail -20 /d/GuildedRelease/tmp/ci-comp.log; exit 1; }
node scripts/release/build-zips.mjs --apply --out "$OUTW" 2>&1 | tail -4
npm run dist --prefix companion-app 2>&1 | tail -4
npm run companion:selftest 2>&1 | tail -4
node scripts/release/build-zips.mjs --apply --gather-only --out "$OUTW" 2>&1 | tail -2
ls /d/GuildedRelease/guilded-10.4.0-release-files | wc -l; git rev-parse HEAD; echo BUILD_DONE
```

Good when it says `"selfTest":"ok"` and `BUILD_DONE`, and the folder holds 15 zips, the installer under two names and `SHA256SUMS` (18 files).

## 2. GitHub release (public)

Before the bot, because the post it makes links to this page.

```bash
cd /d/GuildedRelease/guilded-10.4.0-release
gh release view v10.4.0 -R kevincaron28/Guilded >/dev/null 2>&1 && { echo "ALREADY OUT - STOP"; exit 1; }
gh release create v10.4.0 /d/GuildedRelease/guilded-10.4.0-release-files/* -R kevincaron28/Guilded --target "$(git rev-parse HEAD)" --title "Guilded 10.4.0" --notes-file docs/V10_4_0_RELEASE_NOTES.md --latest
gh release view v10.4.0 -R kevincaron28/Guilded --json assets --jq '.assets|length'
```

## 3. Bot (about 15 seconds offline)

From a Command Prompt:

```bat
cd /d "C:\Users\Kev\Desktop\Quebec Gold Bot"
git switch main
git pull --ff-only
redeploy-oracle.bat --yes
```

It backs up the database first and waits for green checks. **The backup is a must:** this update changes the database (it only adds, the newest is one column for the setup reminder, #2082). If the backup line does not say it worked, stop and report it. Good when the server's `/health` says ok with `botVersion` 10.4.0. The bot then posts by itself, once per server that has release posts on:

> 🔔 Guilded **10.4.0** is live. What's new: (link to the release notes).
> • A raid recap window: bosses, tries, loot and who came, shared only when you press Share
> • Raid supplies: see the flasks and food the next raid needs and say what you'll bring, in the game or on Discord
> • Post dungeon, battleground and world PvP groups to Discord from the game
> • A setup guide for new guild leaders, standings as a table, and an Award button on every bid
> • Fixed: the calendar window that kept coming back, the Ready to promote button, and points for characters with two names

French servers get the same in French (`data/releases.json`).

## 4. Installer on the bot's server and the mirror

First without `--apply` to read the plan, then with it. It ends by checking the size the mirror serves.

```bash
node scripts/release/upload-installer.mjs --file 'D:\GuildedRelease\guilded-10.4.0-release-files\Guilded.Companion.Setup.10.4.0.exe'
node scripts/release/upload-installer.mjs --file 'D:\GuildedRelease\guilded-10.4.0-release-files\Guilded.Companion.Setup.10.4.0.exe' --apply
```

## 5. Website and automatic updates (public once merged)

```bash
git switch -c site/10.4.0-feed
node scripts/release/site-feed.mjs --dir 'D:\GuildedRelease\guilded-10.4.0-release-files'
node scripts/release/site-feed.mjs --dir 'D:\GuildedRelease\guilded-10.4.0-release-files' --apply
node scripts/release/sign-feed.mjs --apply
npm run site:build
npx vitest run tests/site-release-line.test.mjs tests/curseforge-pointer.test.mjs tests/companion-auto-update.test.ts tests/companion-release-signature.test.ts
```

All four test files must pass. The signing key's path comes from `GUILDED_RELEASE_SIGNING_KEY` on the PC and is never printed. Commit `site` and `tests`, push the branch, and open the pull request "Website feed: Guilded 10.4.0 (GitHub release, installer, addon zips)". Tell the coordinator its number: it is merged from the cloud once green. The website, and the companions that update themselves, follow.

## 6. CurseForge (public once CurseForge approves)

Look at the Files page of Guilded, Guilded Dungeons and Guilded Duels first, and report the newest version there: the website's list stopped at 10.1.0. If 10.4.0 is already there, stop. Older versions are not uploaded afterwards.

```bash
node scripts/release/curseforge.mjs --dir 'D:\GuildedRelease\guilded-10.4.0-release-files'
node scripts/release/curseforge.mjs --dir 'D:\GuildedRelease\guilded-10.4.0-release-files' --apply
```

The first line is a dry run: go on only when it names 15 files and no error. Keep the printed links for the website once the files are approved.

### The Guilded page text (public at once; after the upload, not before)

Kevin approved this text on 31 December for the Guilded page only. The upload tool can't set a page's description, so it is done by hand on the site, in Kevin's Chrome.

1. `docs/curseforge/GUILDED_DESCRIPTION_10_4_0.md` holds the whole new page, English then French, ready to paste.
2. Open authors.curseforge.com, project 1712677 (Guilded), its description page. **KEVIN ONLY:** a sign-in, a code or an agreement. The site can freeze for minutes: wait, then try again in a new tab.
3. Read the live text first. It must be the same as `docs/curseforge/GUILDED_DESCRIPTION.md` without its first comment line. If someone changed it since 10 December, change nothing and report the difference.
4. With the editor in Markdown mode, replace all of it with the new file's text, and save.
5. Open the public page: it starts with "One window in the game", the three steps are numbered, the links work, and the French half is there.
6. In the website branch of step 5, or a small pull request of its own, put the new text into `GUILDED_DESCRIPTION.md` under its comment line with the new date, and delete `GUILDED_DESCRIPTION_10_4_0.md`.

Leave the pages of Guilded Dungeons, Guilded Duels and GoldCandle as they are.

## 7. Microsoft Store (public once Microsoft approves)

`npm run store:package`, then `STORE-STEPS.txt` in `Desktop\guilded-store-10.4.0` (docs/MICROSOFT_STORE_MSIX.md, "Updating the Store"). It is submitted in Partner Center in Kevin's Chrome, where the owner is signed in. **KEVIN ONLY:** if it asks to sign in, for a code, or to accept an agreement, stop there and report it. The Store version is 10.4.0.0.

## 8. Look at it, then report

| Look at | It is right when |
|---|---|
| The bot's `/health` | ok, 10.4.0 |
| The release post on Kevin's test server or his own server | One post, with five lines |
| github.com, the Guilded releases page | 10.4.0 is Latest, 18 files |
| guildedwow.com, home and download pages | 10.4.0, December 31, 2026 |
| The companion on this PC | It offers or installs 10.4.0, then brings the 10.4.0 addon (with WoW closed) |
| CurseForge | Three projects with five new files each, approved or under review; the Guilded page opens with the three steps to start |
| Partner Center | 10.4.0.0 in certification |

## If something is wrong afterwards

- Bot: `docs/DEPLOY_ORACLE.md`, going back to the version before; the database changes only add.
- Companion and website: revert the website pull request. Companions then stop offering 10.4.0; those already updated stay.
- GitHub: mark v10.3.0 as Latest again. Don't replace files of a published release.
- CurseForge: archive the 10.4.0 files there.
