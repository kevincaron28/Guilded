# Guilded: project handoff (6 December 2026)

For a new Claude (for example a claude.ai "Guilded" Project) that takes over the Guilded work with no memory of past
sessions. It gathers what was spread over `CLAUDE.md`, `ROADMAP.md`, `docs/AI_HANDOFF.md`, the docs and the local
memory of the Claude Code sessions on Kevin's PC.

How to read it:
- Facts come from those files. Where two sources disagreed, the newer date wins and the conflict is noted.
- No secret value is in this file. Secrets are named with where they live, never what they are.
- Many recipes below need Kevin's Windows PC (Claude Code desktop, the SSH key, his signed-in Chrome). A claude.ai
  Project without those tools can plan, review and write specs, but cannot deploy, release or click in his accounts.

Contents:
1. What Guilded is
2. Current state (6 December 2026)
3. The owner's standing rules and decisions
4. How to do things (recipes)
5. Open work, prioritized
6. Owner-only steps still owed
7. Gotchas
8. Where to look

---

## 1. What Guilded is

**Guilded** is one product shipped together under one version number (now 9.5.14, next 9.6.0):
- a **Discord bot** (`src/`, TypeScript, Node 24, Prisma 7, PostgreSQL);
- a **WoW addon** for WoW Forever only (`addon/Guilded/`, Lua), plus two standalone addons built from it:
  **Guilded Dungeons** and **Guilded Duels**;
- a **Windows companion** that reads the game's saved files and uploads them (`companion/` engine,
  `companion-app/` Electron app). Microsoft Store first ("Guild Sync Companion", Store ID 9N680XX3QFL9), unsigned
  GitHub/website installer as fallback;
- a **website** (guildedwow.com: static `site/` plus bot pages through a Cloudflare Worker, `worker/index.mjs`);
- a **phone app** (`mobile/`, Expo, Android on Google Play as "Guild Sync Companion", package `top.kcaron.guilded`).
  It has its own version (0.9.0) and does not bump the shared version.

Kevin (the owner) runs it for his WoW guild **Québec Gold** and offers the bot to a few other servers (hosted limit 25).
Québec Gold's Discord is his guild's community, not a Guilded brand space.

WoW Forever (level cap 60) launched 4 November 2026. Its first raids (Barrow Deeps 10, Hyjal Summit 20, Onyxia's Lair 40)
open **9 December 2026, 23:00 UTC**, the same moment Dungeon Season 2 starts.

### Repositories (GitHub owner `kevincaron28`)

| Repo | What | Local clone on Kevin's PC |
|---|---|---|
| `Guilded` (public) | bot, addon, companion, site, Worker, phone app | `C:\Users\Kev\Desktop\Quebec Gold Bot` |
| `pokeflip-studio` | **Cardstead**: Pokémon TCG portfolio, price check, retail drops; web + Android | `Desktop\pokeflip-studio` |
| `Trading-Wow` | **Goblin Ledger** (was "Goldline"): WoW Forever auction house price charts; web + Android | `Desktop\wow-trading` |
| `kcaron` | **kcaron.top**, Kevin's creator site, one page per product | (separate checkout) |
| owner dashboard | dashboard.kcaron.top (separate repo, not on the list above) | `Desktop\owner-dashboard` |
| client sites | `PiedMarinFishing`, `La-Moucherie`, `amelie-site` (cilsetmerveilles.ca): sites Kevin runs ads on | |

`main` is protected on Guilded, Trading-Wow and kcaron (pull request required, no force-push, no deletion). On
pokeflip-studio only force-push and deletion are blocked, because its daily price refresh pushes to main.

### Live addresses

| Address | What |
|---|---|
| https://guildedwow.com | the main Guilded site (Worker `guilded-wow`); `/health` is the bot's health through the Worker |
| https://guilded.kcaron.top | older Guilded host, same Worker; public bot pages work here too |
| `bot.kcaron.top`, `guildedqc.duckdns.org` | the bot server's hostnames (both point at the A1 server); direct requests get 404 by the origin gate |
| https://dl.kcaron.top | R2 bucket `guilded-downloads` (installer mirror) |
| https://kcaron.top | creator site; bot pages 404 there by design |
| https://kcaron.top/goblin-ledger | Goblin Ledger (no domain of its own) |
| `data.kcaron.top` | Goblin Ledger price data (R2 `goblin-ledger-data`) |
| https://cardstead.kcaron.top | Cardstead (Cloudflare Pages) |
| https://dashboard.kcaron.top | owner dashboard (email and password; Kevin sets the password) |
| https://ko-fi.com/wowguilded | supporter tips (remove ads) |

### Where things run

| What | Where |
|---|---|
| Bot, companion API, bot web pages | Oracle "Guilded-A1", Always Free A1 (aarch64, 2 OCPU, 12 GB, Ubuntu 24.04), public `148.116.77.196`, private `10.0.0.228`, region ca-montreal-1. Code `/opt/guilded`, git clone `~/guilded`, service `guilded.service`, Caddy in front. SSH `ssh -i ~/.ssh/guilded_oracle ubuntu@148.116.77.196` (key only on Kevin's PC). Moved there 4 Dec 2026. |
| Database | Oracle "Guilded-DB" (Always Free micro, 1 GB, x86_64), private `10.0.0.145` only, PostgreSQL 18, database and role `guilded`. Reach through the bot server: `ssh -J ubuntu@148.116.77.196 ubuntu@10.0.0.145`. Moved off Aiven 20 Nov 2026; Aiven and Neon settings are kept only as fallbacks. |
| Also on Guilded-DB | uptime cron (every 10 min), Goblin Ledger collector (`goblin-collector.timer`, :30 and :45) |
| Old bot VM | `168.138.70.194`, bot disabled, Caddy forwards to A1. Rollback host only. **Delete after 11 December 2026.** |
| Website | Cloudflare Worker `guilded-wow`; publishes when a PR merges to `main` |
| Installers | A1 `/var/lib/guilded/downloads` and R2 `guilded-downloads` |
| Off-site backups | R2 `guilded-backups` (encrypted nightly dumps, 14 daily + 6 monthly) |
| Cardstead shop checker | Kevin's PC (Task Scheduler "Cardstead shop checker", every 2 min). Shopify blocks cloud IPs. |
| Cardstead backend | Supabase (project functions, crons) |

Oracle is on **Pay As You Go** since 4 Dec 2026 (Kevin added a card); the agreed ceiling is about CA$20.
Cloudflare: Kevin bought **Workers Paid** ($5/month) on 3 Dec 2026, so the 100k requests/day cap no longer applies
(see section 7 for the conflict with older docs).

### Who works on it

`docs/AI_HANDOFF.md` describes three roles: **Kevin** (owner, ideas, approvals), **Grok Bot** (research, design,
website/Worker items marked `Owner: Grok Bot`, marketing, security, testing) and **Claude Code** (main coder for the
addon, companion, phone app and bot). Codex (OpenAI) also worked in the main checkout in October and November; the only
channel with it was the gitignored `backups/CODEX_CLAUDE_COORDINATION_2026-10-25.md`.

Working pattern (Kevin's rule): one **coordinator** (master) session dispatches worker sessions on the cheapest model
that fits, workers report back only to the coordinator, and the coordinator merges, deploys, releases and asks Kevin
the decisions in its own chat.

---

## 2. Current state (6 December 2026)

### Versions

| Part | State |
|---|---|
| Guilded (shared version) | **9.6.0** published 6 Dec 2026 (see the next row). Before it: 9.5.14 (5 Dec, tag at 99ab8245). Protocol 2. |
| Next Guilded release | **9.6.0** (renamed from 9.5.15 by Kevin, 6 Dec). Bump #1472 merged (signature enforcement on). Published 6 Dec: GitHub release v9.6.0 (latest, tag at bbcd9686, signed releases.json); installer on the bot server and R2 (dl.kcaron.top, 122960748 bytes, previous kept as .prev-9.5.14); website downloads and signed release list (#1476); CurseForge in review: Guilded 10084008, Guilded Dungeons 10084009, Guilded Duels 10084010 (its first file). Store 9.6.0.0 package built, submit after Submission 28 clears. |
| Bot live | **412aa3b3** (9.6.0 plus raid sheet sync #1475, off until `GOOGLE_SERVICE_ACCOUNT_FILE` is set), deployed 6 Dec with `--auto-rollback`; migrations `20270408120000_daily_dungeon_run` and `20270409090000_sheet_link` applied. Live = main. |
| CurseForge 9.5.14 | files 10056949 (Guilded), 10056950 (Dungeons), 10056953 (Duels) in review; pointer PR after approval |
| Microsoft Store | Submission 28 (9.5.10.0) in certification. 9.5.14.0 package built (`Desktop\guilded-store-9.5.14`, sha256 c5ba2a73...), not submitted. Partner Center stopped at the Microsoft sign-in in Chrome. |
| Phone app | **0.9.0 passed Google review and is live on production** (EAS build 9ac9d7ca-c463-4ab9-be17-4d3f092da407, bump #1462). The Play tab (#1473) is merged and ships with the next phone build. |
| Cardstead | **4.9.0** (versionCode 40900) on Play **internal testing only** (Android "Remove ads" purchase, #104). Production rollout owed. |
| Goblin Ledger | **1.4.0** (10400): Goblin Ledger went public on 6 Dec: Play production access approved, 1.4.0 (10400) sent for production review (full rollout, 178 countries plus rest of world, managed publishing off, so it goes live when Google approves); the public `v1.4.0` tag is pushed. Name kept as Goblin Ledger by Kevin's choice although Play has Utilia's "Goblin Ledger - WoW AH Tracker" (com.utilia.wow_ah); fallback names researched: Coinmonger, Goldwyrm, Goblin Bourse. Roadmap: an in-game addon replacing TSM (Trading-Wow `docs/plans/ADDON_TSM_REPLACEMENT.md`). |
| `remove_ads` Play products | **Active** at CA$3.99 one-time in Cardstead and Goblin Ledger, with English and French names. On-phone purchase checks owed. Merchant account set up; Kevin owes a payout bank method and the 15% service fee enrollment. |
| Ko-fi | Verification token set on the bot; https://guildedwow.com/api/v1/kofi-webhook answers 401 to a wrong token. `KCARON_SUPPORTER_SECRET` on kcaron.top still owed. |
| Season 2 | Activated 5 Dec: Season 1 ends and Season 2 starts **9 Dec 2026 23:00 UTC** (15:00 Pacific), evidence current-v1, scoring v2 (2% per level) with boss scoring, 33 targets from Season 1 times. Undo before then: `/guilded-season cancel`. |

### Merged on main, not released (goes out as 9.6.0, addon + companion)

- Native WoW UI polish: Guilded tabs on the guild, Social and character windows, full-name Armory link (#1416, #1424),
  and the guild tab docked under Forever's "Preferred play" tab (#1463, found in the 6 Dec in-game recheck).
- To invite window scrolls through every waiting name (#1467).
- Standalone companion sync (#1415), Dungeons-only public score (#1417).
- Companion first run never waits on a sign-in (#1426). Electron 45.6 (#1343, #1430).
- Companion hardening, merged with switches off: signature enforcement (#1447; #1472 turns it on for 9.6.0), fast
  rollback (#1448), saved file parsed in a worker thread (#1449), old backup folders pruned (#1450), compat guard
  limits (#1451), cleanup (#1452), delta download of the installer (#1455).
- `update.sh --auto-rollback` (#1453), typed sign-in code deprecated but not removed (#1454; phone 0.8.0 and the CLI
  companion still use it).

Also in 9.6.0: the To invite window sits above the action bars (#1474) and a character leaving the guild is recorded
(#1469, addon + companion, additive `leftGuild` field).

### Live on the bot since 6 December

Raid templates and temporary raid roles (#1456), officer panel (#1457), Discord native onboarding (#1459), moving a
character to another server (#1460), split of large files (#1458), Ko-fi webhook (#1440). Play App Signing fingerprint in
`assetlinks.json` (#1464, website).

**Not deployed yet:** migration `20270408120000_daily_dungeon_run` (Daily Dungeon Run v1 table and routes, #1466) and
the weekly-report line (#1470). They deploy with 9.6.0.

### 9.6.0 in-game check (6 December 2026)

Passed: the To invite window scrolls with 400 names, search works, and it sits above the action bars (#1474); the guild
tab opens Guild overview (#1463); profession buttons OK. Owed: #1469 leave detection needs a real `/gquit`; the
Dungeons-only score (#1417) needs a second PC.

### Pull requests

Merged on 6 Dec: #1469-#1474 (including the 9.6.0 bump #1472, the v2 design #1471 and the Play tab #1473).
Closed: #1468 (v1 phone screens). Cardstead 4.9.0 (pokeflip-studio #105) is built and on internal testing.

---

## 3. The owner's standing rules and decisions

Each rule has its reason. These are Kevin's decisions unless marked otherwise; the date is when he said it.

### Working with Kevin

| Rule | Why |
|---|---|
| Work only from `docs/AI_HANDOFF.md` "Ready for Claude", top first; keep it current after every item (small docs PR, self-merge when green). | Sessions stop on usage limits; the next one must find the queue without the conversation (5 Dec). |
| ROADMAP.md stays the release and status record; AI_HANDOFF is the work queue. | One place for status, one for work. |
| Ask pending decisions in chat (AskUserQuestion, up to 4 at once, recommended option first). | Kevin said "ask me the decision here" (7 Nov); board clicks alone do not unblock production actions. |
| Write the report as text before a closing question box. | A wrap-up question ends the turn and the findings were never shown (16 Oct). |
| The coordinator dispatches; it does not do the work itself. Workers on the cheapest fitting model; at most about four active. | Save tokens; ten workers at once hit the usage limit (12-13 Nov). |
| Every worker reports to the coordinator only, never waits on Kevin in its own chat. | "make sure all sessions report to you i want to answer only here" (13 Nov). |
| The coordinator merges green, reviewed PRs itself (every check success or skipped; pin the head sha). | "do the merging yourself" (3 Dec). Deploys and releases keep their gates. |
| Releases and publishing need Kevin's OK in chat. Deploys need a backup and a diff against live. | User-facing announcements and member PCs are affected. |
| Do clicks in Kevin's accounts yourself through his signed-in Chrome where tools allow (Cloudflare, Play Console, Partner Center, AdSense, Discord portal). | "i want you to control everything from now on" (12 Nov). Hard limits stay: no passwords, codes, payment details, CAPTCHAs; stop at sign-in, 2FA, new terms or anything paid; ask for each new public or irreversible action. |
| Keep an up-to-date "what is next" list. Do not re-list settled owner steps: 2FA, R2 key rotation, AHledger permission, the Oracle idle-reclaim question are CLOSED. | Re-listing answered items made Kevin feel work went backwards (5 Dec). |
| Every owner request goes on the roadmap with its status. Clean up after yourself (worktrees, sessions). | "clean up after yourself so we don't clutter" (12 Nov). |
| A worker refused an approval relayed by the coordinator; quoting Kevin's exact words worked. | Safety checks want the owner's own words. |

### Product rules

| Rule | Why |
|---|---|
| New features and options ship **ON by default**, no per-feature opt-in. Compatibility is negotiated by client version, not a user switch. | 6 Nov and 21 Nov ("don't need to opt in every option or feature"). |
| Exception: **layer auto-invite stays OFF** by default; a member turns it on. | #1253 turned it on; Kevin reversed it the same day (22 Nov). |
| No automatic messages or awards without configured opt-in, except: addon guild-chat milestone announcements (on by default, `/guilded announce off`, officer switch wins); one DM confirming linked characters after the first companion link; the one-time 9.3.7 companion DM (ended 24 Nov). | CLAUDE.md owner decisions of 5-6 Nov and 17 Nov. |
| Money is always written in **g s c** (3g 65s 12c), never po/pa/pc, in every language and project. | 27 Nov. |
| Addon French is in **tu** (Québec voice). | Audit decision 3 Dec; shipped 9.5.14. |
| Keep member flows to the fewest steps: one paste or one button; "done automatically + DM + undo" instead of confirm steps. The companion is zero-setup; Discord sign-in is optional. | 21 Oct, 9 Nov. |
| A dungeon run reported by a single player is ranked (normal ingest checks). Never require two reports. Carried **duels** still wait for the other side. Thresholds stay server-side and are never described to members. | 14 Nov ("no we rank it"). |
| Character ids always decide when both sides carry one; no on/off switch for it. | 20 Nov. |
| Time records come only from scoring full clears; one raid board per raid. Race to 60 shows Guilded players first, Armory players behind a filter, no ads on Armory pages. | Audit decisions 3 Dec. |
| The public guild directory may show everything except Discord IDs and private notes; keep the deletion tools. | 15 Nov. |
| Guild bank donations can stay anonymous (opt-out). | 30 Nov (#1327). |
| Never design a Forever feature that writes guild notes or sends chat from a timer; offer copy text the player pastes. | The game refuses addon note edits and timed chat on Forever, even on a click. |
| **No close X on ads.** One discreet banner; supporters remove ads (Ko-fi tip of CA$3+ = 12 months; gift codes). | A custom close button breaks AdSense/AdMob rules (4 Dec). |
| No ad release on Play before the trader switch and consent are in place; certified consent message; no ads after Decline. | Play and Google policy (decisions 2-3 Dec). |
| Keep ads only with a mailbox address set up before March 2027. | Play trader address is public in the EU (3 Dec). |
| Guilded Clash (card game) is **on hold**. Fixing a flaky Clash test is fine; no features, art or balance. The Daily Dungeon Run is a separate small game. | 12 Nov and 20 Nov; reconfirmed by the 6 Dec game pick. |
| Workers Paid for Cloudflare; no iOS for now; one professional consultation in Q1 2027; name a second trusted person (`docs/IF_KEV_IS_AWAY.md`). | Audit decisions 3 Dec. |
| An offline signing key for `releases.json`; signature enforcement on from 9.6.0. | Audit 3 Dec; enforcement after the raid freeze. |
| Store: submit the companion with **every** companion release, without asking. | "always do the store submissions" (7 Nov). |
| Artwork is pre-approved: pick the best variation, wire it in, show Kevin, swap what he dislikes. Keep prompt rules: no official logos, faction crests, title lettering, named characters, no text in images. Keep originals in `Desktop\Guilded-Art`. | 14 Nov. Older per-piece approval applied to Clash card art. |
| No Blizzard names, art or logos in original games (Daily Dungeon Run, Clash). | IP safety. |
| Goblin Ledger: never republish TSM data; respect each price source's terms (see section 7 for the 2 Dec note). Never email ahprice for an export (19 Nov). | Terms of the data sources. |
| Cardstead: no scraping of sites with bot walls (Amazon, Pokémon Center, Walmart, Best Buy), no proxies or evasion; the checker stays on Kevin's PC. Auto-buy extension declined. | Retailer terms (24 Nov). |
| Testers Community credits: Goblin Ledger used one; keep the others; never spend more without asking. | 20 Nov. |
| Daily Goblin digest: a new post each day (do not replace yesterday's). | Cancelled request, 6 Dec. |

### Safety and operations

| Rule | Why |
|---|---|
| **Never start a second bot** (`npm run dev`, `start-bot.bat`, the "Start Quebec Gold Bot" shortcut, another server). | Same token answers every command twice and fights over the database. |
| **Raid launch freeze 8-10 December 2026**: no deploys or server changes except a fix for something broken. | Raid launch and Season 2 start. |
| Never type, paste, print or commit a secret. If Kevin pastes a key in chat, do not enter it; use his paste script (`Desktop\PASTE KEYS.cmd`) or ask him. | Secrets rule; the R2 key posted in chat had to be rotated (24 Nov). |
| Never put Guilded branding on the Québec Gold server. Never change a server's icon, name or banner unless Kevin names that server and image; download the current image first. | 15 Nov: the QG icon was replaced and could not be recovered. |
| Never change Québec Gold's setup ("it is good"). | 3 Dec. |
| **Never `open_application` WoW or Battle.net.** Read evidence from files first; ask Kevin to bring WoW forward. Only one session drives the desktop. | It starts a second WoW client (21 Nov). |
| Never run `wrangler pages` or `wrangler deploy` from the Guilded checkout. Run Cloudflare commands only from each project's own folder with `--project-name`. `wrangler r2 ...` from the Guilded folder is fine. | 23 Nov: it hijacked guilded.kcaron.top for 1 h 40. |
| Diff live before deploying; if the version differs between live and main, stop and ask. | 29 Oct: an accidental 8.1.0 announcement went to every guild. |
| Never bump the version incidentally. | The bump posts "Guilded was updated to vX" in every guild. |
| Worktrees: never `npm ci` in a worktree whose `node_modules` is a junction; never `git worktree remove` before checking `Test-Path <wt>\node_modules` right before. Only the coordinator reinstalls, once, in the main checkout. | Junction deletes emptied the main checkout's packages (16 Oct, 7 Nov, 9 Nov). |
| Silent failures in anything that collects data are unacceptable: watch every step's log, not only the headline one. | Goblin collector indexes froze 15 h unseen (2-3 Dec). |
| Always go through pull requests; direct pushes to main fail. | Rulesets since 3 Dec. |
| Preserve SavedVariables and published artifact bytes; never overwrite a published download. | Members' data; release evidence. |
| Never relax a security control someone else manages; never invent a fallback credential. | CLAUDE.md. |

---

## 4. How to do things (recipes)

All commands run on Kevin's PC unless marked "on the server". Paths with `Desktop\` are under `C:\Users\Kev\Desktop`.
`D:\Kev\Desktop` holds junction targets of some Desktop folders.

### 4.1 Run the checks

Before anything is done, all four:

```
npx tsc --noEmit -p .
npx vitest run
npx eslint .
node addon/Guilded/validate-addon.mjs
```

- Without `.env.local`, 9 bot test files fail on `src/config.ts`'s environment check. Use shell-only placeholders:
  `DISCORD_TOKEN=placeholder DISCORD_CLIENT_ID=123 DISCORD_GUILD_ID=456 DATABASE_URL=postgresql://u:p@localhost:5432/x npx vitest run`.
- A full local vitest run takes 10+ minutes on this PC. Workers run touched tests plus tsc/eslint/validator and let CI
  run the full suite.
- Locally, a few tests fail because of the space in the checkout path (`%20`) and 5 s timeouts. CI decides.
- `tsc` is TypeScript 7 (`@typescript/native`); the `typescript` package is the 6.0 API (`tsc6`) for typescript-eslint
  and `tests/command-handler-coverage.test.ts`. Keep both.
- Lua tests run the real addon files in fengari (`tests/lua/`), fully offline.
- Phone app: from `mobile/`, `npx tsc --noEmit`; its vitest files live under `mobile/src/` and `tests/mobile-*`.

### 4.2 Deploy the bot

1. **Diff live first.** Read the live commit (`curl -s https://guildedwow.com/health` gives the version; server
   `git -C ~/guilded rev-parse HEAD`). Then `git log --oneline --first-parent <live>..origin/main` and compare
   `package.json` versions at both ends. A version change means a release: stop and ask Kevin.
2. **Deploy** from a clean checkout of `main` (same as `redeploy-oracle.bat`):
   ```
   ssh -i ~/.ssh/guilded_oracle ubuntu@148.116.77.196 "cd ~/guilded && sudo bash deploy/update.sh"
   ```
   After raid night, use `sudo bash deploy/update.sh --auto-rollback`.
3. What `deploy/update.sh` does: pulls `main`, **waits for a green "Guilded quality" CI run** (up to 25 min), prepares
   the new version beside the running one (on A1 it builds on the server: the prebuilt tarball is x86_64 only),
   **dumps the database** to `~/guilded-recovery/<UTC>/` (newest 5 kept, checked with `pg_restore --list`), applies
   migrations (`npm run db:update`), swaps, starts, waits for `/health`. Downtime 10-35 s.
4. `--auto-rollback` waits 90 s for `/health` and puts the previous application back if the new one never answers. It
   does nothing when migrations changed (roll back by hand then).
5. Emergency only: `--skip-ci-check`, `--skip-backup` (print loud warnings).
6. Optional off-PC copy of the dump: `MSYS_NO_PATHCONV=1 node backups/encrypt-oracle-recovery.mjs /home/ubuntu/guilded-recovery/<stamp>`
   (the script needs the folder as its argument; it already targets A1).
7. Check `/health` (`"ok":true`, `"database":"ok"`, `"commands":"ok"`, `backupAt` under 30 h), the server HEAD and
   `sudo journalctl -u guilded -n 100 --no-pager`.
8. One deploy at a time. Check progress with `pgrep -af '[d]eploy/update.sh'` in a separate SSH command (a plain pgrep
   in the same command matches itself).
9. Record the deploy in AI_HANDOFF "Done" (commit, time, downtime, dump stamp, migrations).

Roll back code: `ls -dt /opt/guilded.previous.*`, stop the service, `sudo bash ~/guilded/deploy/recover-application.sh /opt/guilded.previous.XXXX`, start. Roll back the database only for a migration that damaged data:
procedure in `docs/IF_KEV_IS_AWAY.md` (restore into a new database on Guilded-DB, then swap names).

Server-side helpers: add a hosted server with `sudo npm run pilot -- approve <server id>` in `/opt/guilded` (as root),
then restart; `HOSTED_GUILD_LIMIT` and `HOSTED_GUILD_IDS` live in `/opt/guilded/.env.local` (back it up first).

### 4.3 A full release (addon + companion + bot + site)

Kevin's OK in chat first ("release X"). The coordinator runs it. Recipe used for 9.4.4 to 9.5.14:

1. **Bump PR** (merged last before the tag). Version fields must match or `tests/current-version-docs.test.ts` fails:
   - `package.json` and lock files, `companion-app/package.json`;
   - the three `.toc` files (Guilded, GuildedDungeons, GuildedDuels);
   - `site/release.json` where used, `README.md` "Current version", `ROADMAP.md` "Current stage", `CLAUDE.md` status
     line and top history line, `CHANGELOG.md`;
   - `docs/V<x>_RELEASE_NOTES.md` and `docs/V<x>_RELEASE_ACCEPTANCE.md`.
   - Edit with a CRLF-safe script: many of these files are CRLF in the working tree.
2. **Build** in a clean release worktree at the tag commit (latest: `D:\Kev\Desktop\qgb-rel9512`; create with
   `git -c core.autocrlf=false worktree add`, then `npm ci` in root, `companion-app` and `mobile` in that worktree
   only, and `npx prisma generate`):
   ```
   npm run addon:zip
   npm run dungeons:zip
   npm run duels:zip
   npm run addon:editions          # the -forever zips
   npm run addon:verify-editions
   npm run dist --prefix companion-app
   npm run companion:selftest      # must print {"selfTest":"ok",...}
   ```
   `npm run release:prepare` stops at the dev-only npm audit: run its remaining steps by hand.
   `addon:editions`/sync rewrites line endings of `Shared/*.lua`: `git checkout` them afterwards.
3. **Release folder** `Desktop\guilded-release-<x>`: the zips (Guilded, GuildedDungeons, GuildedDuels), the versioned
   installer **and** the fixed-name copy `Guilded.Companion.Setup.exe` (same bytes), notes, `SHA256SUMS`.
4. **Sign the release list** with the Ed25519 key: `npm run release:sign`, then `npm run release:verify-signature`.
   Private key file: `C:\Users\Kev\.guilded-release\guilded-release-ed25519.pem` (never print, copy or commit it).
   Public key id 78a54941ce4398df (in `release-keys.cjs`). From 9.6.0 the signed `addonZips` must list all three zips;
   `release:verify-signature` exits 1 if one is missing. A second offline copy of `recovery.private.pem` is still owed
   by Kevin (it is a different key: the backup recovery key).
5. **GitHub release** `v<x>` (latest) with every asset. Use `gh` with `GH_TOKEN` taken from `git credential fill`
   (gh is installed but not signed in), or the REST API with that token. In Git Bash set `MSYS_NO_PATHCONV=1`.
6. **Installer to the server and R2:**
   - copy the versioned and fixed-name installers into `/var/lib/guilded/downloads` on A1 (keep `.prev-<old>`; the
     `guilded-prune-downloads.path` unit keeps the 3 newest versioned and 3 `.prev` copies);
   - R2, both names: `npx wrangler r2 object put guilded-downloads/<name> --file <path> --content-type application/vnd.microsoft.portable-executable --remote`
     (`docs/COMPANION_AUTO_UPDATE.md` step 2). R2 was once stale for weeks because this was skipped.
7. **Site PR**: `site/downloads` zip names, `site/releases.json` (version, size, sha256, `addonZips`, signature;
   the file is CRLF), `tests/curseforge-pointer.test.mjs`, docs "published". Merging publishes the site.
   A site PR while CurseForge is a version behind fails the forever-hub visual test unless the previous baselines are
   restored; baselines come from the CI "actual" screenshots.
8. **Deploy the bot** (4.2). The version change posts the one-time update notice in every guild.
9. **CurseForge**: `node scripts/curseforge-upload.mjs` (dry run first), token `CURSEFORGE_API_TOKEN` from the main
   checkout's `.env.local`. Projects: **Guilded 1712677**, **Guilded Dungeons 1754138**, **Guilded Duels 1849264**.
   Files go "in review"; after approval, a pointer PR updates `site/releases.json` `guilded.curseforge` and the test ids.
   authors.curseforge.com freezes in Chrome for minutes: wait, retry in a fresh tab.
10. **Microsoft Store** (every companion release): copy `backups/store-identity.json` into the build worktree,
    `npm run store:package`, delete the copy (the script breaks on the space in the main checkout path). Package
    version X.Y.Z.0, strictly increasing. Only one submission can be in certification: submit after the previous one
    clears. Partner Center in Kevin's Chrome: Start update; upload the msix by serving it from `127.0.0.1:47862`
    (small node server with CORS and `Access-Control-Allow-Private-Network`) and in the page
    `fetch(url, { targetAddressSpace: 'loopback' })` into a `DataTransfer` on `input.fileuploader`; if "Analyzing
    package" sticks, reload the Packages page, remove duplicates, Save; What's new EN/FR (the FR textarea needs a real
    keystroke); "Submit for certification" through the browser tool's ref, not a JS click. Never type credentials: if
    Partner Center asks for a sign-in, Kevin signs in.
11. **Records PR**: ROADMAP, AI_HANDOFF "Done", acceptance doc.

### 4.4 Write a migration (by hand)

1. Edit `prisma/schema.prisma`.
2. Write `prisma/migrations/<YYYYMMDDHHMMSS>_<name>/migration.sql` with plain additive `ALTER TABLE`/`CREATE TABLE`,
   timestamp = next after the newest folder (the folders use future-dated stamps, now `20270408120000`).
3. `npx prisma generate` (offline) so the client in `src/generated/prisma/` matches.
4. Never `prisma migrate dev` or `migrate reset`. Never leave an empty migration folder (P3015). The deploy applies
   migrations itself.

### 4.5 In-game test flow (Kevin's PC)

- WoW Forever folder: `D:\Program Files (x86)\World of Warcraft\_forever_\`.
- Installed versions: `Interface\AddOns\Guilded*\*.toc` (`## Version`).
- Saved data and diagnostics: `WTF\Account\77911595#2\SavedVariables\Guilded.lua` (search `ADDON_ACTION_BLOCKED`,
  `ADDON_ACTION_FORBIDDEN`). Written only at `/reload` or logout: compare file times.
- Taint log: `Logs\taint.log`, only after `/console taintLog 1`, flushed at the next `/reload` (ask for a second reload).
- `WoWChatLog.txt` is written live (buffered about 2 min).
- Before installing a test build, back up the AddOns folders (examples: `backups/addon-before-1416-0927`,
  `Desktop\guilded-addon-backup-9.5.3`). Keep `Standings.lua` in the addon folder: the companion writes it.
- Copy addon files **at character select**, not in the world (two client freezes and disconnects on 20 Nov). Then `/reload`.
- Current state: the test build from main is installed with `NativeUI.lua` appended to `SettingsPage.lua` (test-only;
  any release replaces it).
- Never `open_application` WoW. Ask Kevin to bring WoW forward in window mode. WoW is on the second monitor; screenshots
  can come out black; the game lags 2-5 s behind screenshots. Click empty sky or the chat box to focus (the middle of
  Orgrimmar opened the auction house).
- Typing in WoW chat with computer use: text with spaces or symbols goes through the clipboard (needs the clipboard
  grant); otherwise type words and press space keys.
- Characters: Forever names have a first and last name; always use both (`/ginvite First Last`). Lebowski Banker is a
  Horde character with no guild; use Kevin's officer character (Lebowski Holyroller) for officer and guild features.
- Only Kevin says when WoW control is allowed; when he plays, do not touch the game.
- Launching the companion from the Claude shell: clear `ELECTRON_RUN_AS_NODE` first
  (`Remove-Item Env:ELECTRON_RUN_AS_NODE` in the same PowerShell call), or it runs as plain Node.

### 4.6 Phone app build and Play upload

- Expo project ddda073f-f6bb-4e04-8a78-7ac343e03864, account kevincaron28 (EAS CLI logged in on the PC; use
  `npx.cmd eas-cli`, plain `npx` is blocked by the PowerShell execution policy).
- Store build: from `mobile/`, `eas build -p android --profile production` (run in the background from the main
  checkout on main: EAS archives the whole repo, about 1.4 GB). The auto-mode classifier has blocked agents from
  starting EAS builds before; then Kevin runs it.
- Without Expo build credit: GitHub Actions "Guilded mobile store build (GitHub runner)"
  (`.github/workflows/mobile-store-build.yml`, `eas build --local`); it never uploads to Play; artifact kept 30 days.
- Version: `mobile/app.json` and `mobile/package.json`, `tests/mobile-release.test.ts`. Runtime policy `appVersion`:
  a native change needs a new app version and store build.
- Over-the-air JS updates: `eas update --platform android --channel production --message "..."` (preview channel
  first; `npm run mobile:update` publishes preview). Signed OTA updates need a paid EAS plan and a new store build.
- Play upload in Kevin's Chrome (Play Console, app "Guild Sync Companion"): the `.aab` is about 50 MB and `file_upload`
  caps at 10 MB, so use the loopback trick (local server on `127.0.0.1:47862`, `fetch(url, {targetAddressSpace:'loopback'})`,
  `DataTransfer` on `input[type=file][accept=".aab"]`). Play Console freezes often; batch waits.
- Mobile worktree traps: with a junctioned `node_modules`, `expo export` bundles the main checkout's app; CI's
  `expo install --check` breaks when Expo publishes SDK patches (fix versions from unpkg `bundledNativeModules.json`,
  regenerate the lock with `npm install --package-lock-only --ignore-scripts` in a scratch copy). Clash is kept out of
  store bundles by `mobile/metro.config.js` unless `EXPO_PUBLIC_GUILDED_CLASH=1`.
- Firebase project guilded-c31ca; EAS `GOOGLE_SERVICES_JSON` is set.

### 4.7 Goblin Ledger build without a public release

In `Trading-Wow`, **pushing a `v*` tag publishes a public GitHub release** (APK + Play bundle). To build without
publishing:
- GitHub Actions > "Android APK" (`.github/workflows/android.yml`) > Run workflow (`workflow_dispatch`): the APK and
  `goblin-ledger-<version>.aab` come out as run artifacts only (artifact "goblin-ledger-play-bundle"), signed with the
  upload key from the `GOLDLINE_KEYSTORE_BASE64`/`GOLDLINE_KEYSTORE_PASSWORD` secrets. The run summary prints the
  certificate SHA-256: it must match Play Console > App integrity > Upload key.
- Fallback by hand on the PC (JDK and SDK in `D:\GuildedAndroidLab`), from `docs/PLAY_STORE.md`:
  `npm run build:app && npx cap sync android`, then in `android/` `./gradlew bundlePlayRelease` with `JAVA_HOME`,
  `ANDROID_HOME`, `GOLDLINE_KEYSTORE` (upload key in `Desktop\wow-trading-signing`), its password from Kevin, and
  `GOLDLINE_VERSION_CODE=<major*10000+minor*100+patch>` (without it the versionCode is 1).
- Package `top.kcaron.goldline`. Do not start the emulator or Gradle while Kevin plays WoW on the PC.
- Signed update bundles are in code (#93) but off until Kevin makes a key with `node scripts/sign-update.mjs keygen`
  (`docs/SIGNED_UPDATES.md`).

Cardstead is the same idea: in `pokeflip-studio`, tagging `v<x>` on the merge commit runs the Android release job,
which builds the signed Play bundle as a run artifact (no GitHub release for 4.9.0). Package `top.kcaron.cardstudio`;
signing key in `Desktop\pokeflip-signing`. Pages commands run only from `Desktop\pokeflip-studio`.

### 4.8 Other recipes

- **Bug reports:** `npm run bugs` (needs `.env.local`) writes `bug-inbox.md` (gitignored, holds Discord IDs: never
  commit or paste). Fix through a PR, then `npm run bugs -- resolve REF... --note "..."`.
- **Season commands** (owner-only Discord commands in the owner's home server K Caron Projects; none are registered in
  Québec Gold): `/guilded-season status|season2-review|season2-activate|observations|rules|cancel`.
  `season2-activate` again replaces the stored rules unless `keep_rules: true`.
- **Raid kills:** `/guilded-raidkills unknown`, then `/guilded-raidkills approve` per real boss. Officers void or
  restore with `/lead raid-kills`.
- **Supporters:** `/guilded-console supporter action:add|remove|list` (owner only).
- **Goblin collector health** (on Guilded-DB): `sudo journalctl -u goblin-collector`, look for "published prices",
  "indexes failed", "recaps failed". The `data` branch is amended and force-pushed: judge freshness from the committer
  date or the journal, never the author date.
- **Cardstead checker status:** `node %LOCALAPPDATA%\Cardstead\checker\app\deploy\shop-checker\windows\run-windows.mjs --status`.
  Keep the Supabase cron `shop-checker-tick` paused.
- **After any Cloudflare change:** `curl https://guilded.kcaron.top/api/v1/standings?guild=test` must return the bot's
  403, not "Not found". Bot pages are gzip: `curl --compressed`.
- **Revenue dashboard** (private Claude artifact "Revenue and expenses", https://claude.ai/artifact/LCp5vALFchT6NtQE5Y7FUU):
  rows `data/finance/entries/*`, `data/finance/status/*`, `data/finance/limits/*`, updated with `db_write`
  (`ifVersion` on existing docs). A desktop scheduled task `revenue-limits-refresh` (daily 9:35 local) refreshes the
  limits; AdMob/AdSense/CurseForge numbers are read from the consoles in Chrome.
- **Control Board** (older owner status page, https://claude.ai/artifact/XWXbyp3yjpoWEjJt9Ch33N) was the live roadmap
  in November; since 5 Dec the queue is `docs/AI_HANDOFF.md`.

---

## 5. Open work, prioritized

### 5.1 Before and on raid night (now to 10 December)

1. **9.6.0 release** (addon + companion): bump #1472 merged; in-game check passed (section 2). Run the full recipe
   (4.3) with Kevin's OK; it also deploys the `daily_dungeon_run` migration. Store 9.6.0.0 after Submission 28 clears.
   Published 6 Dec: GitHub release v9.6.0 (latest, tag at bbcd9686, signed releases.json); installer on the bot server and R2 (dl.kcaron.top, 122960748 bytes, previous kept as .prev-9.5.14); website downloads and signed release list (#1476); CurseForge in review: Guilded 10084008, Guilded Dungeons 10084009, Guilded Duels 10084010 (its first file). Store 9.6.0.0 package built, submit after Submission 28 clears.
2. **Raid freeze 8-10 Dec:** no deploys except fixes.
3. **Raid night, 9 Dec 23:00 UTC:** the public raid board holds kills of bosses not in `RAID_CATALOG` (empty: Forever
   raid ids unknown). Run `/guilded-raidkills unknown` in the home server, then `/guilded-raidkills approve` for each
   real boss; earlier kills appear with their real times, no deploy. Desktop scheduled tasks `raid-night-approve-bosses`
   (10 Dec 00:30 Eastern) and `raid-night-approve-bosses-2` (10:00) do this; Kevin approved approving genuine kills and
   holding suspicious ones. Once real boss ids are known, filling `RAID_CATALOG` removes the manual step.
   Checklist: `docs/RAID_LAUNCH_CHECKLIST_2026-12-09.md`: its steps 1-2 are done (Season 2 activated 5 Dec); only the
   map-id check and the kill approvals remain.
4. **Season 2 starts 9 Dec 23:00 UTC.** Week one (from 10 Dec): check endgame boss lists and the map ids of
   **Blackmaw Hold** and **Shaper's Terrace** with `/guilded-season observations` ("Cleared but not rated"). Never guess
   a map id. Add routes with `/guilded-season rules` (keeps current-v1, so routes can still be added).

### 5.2 After raid night

5. Deploys use `--auto-rollback`. After 9.6.0: **412aa3b3** (9.6.0 plus raid sheet sync #1475, off until `GOOGLE_SERVICE_ACCOUNT_FILE` is set), deployed 6 Dec with `--auto-rollback`; migrations `20270408120000_daily_dungeon_run` and `20270409090000_sheet_link` applied. Live = main.
6. **Delete the old bot VM** `168.138.70.194` after 11 December (A1 live since 4 Dec). Check Caddy forwarding is not
   needed (both hostnames point at A1).
7. **Daily Dungeon Run** (phone game):
   - Kevin's decisions (6 Dec): a **survivors-like** (drag to steer one hero who attacks on their own, waves, level-up
     picks of 1 of 3 weapons or passives, awakenings, boss at 4:00, about 5 minutes), **modelled on Survivors of Azeroth
     but original** (no names, art or rules text from that game or Blizzard); and a **Play tab** in the phone app, with
     **Alerts moved into Me as Notifications**.
   - Merged: #1465 (v1 engine), #1466 (v1 table and routes; migration deploys with 9.6.0, `DAILY_RUN=off` hides it),
     #1470 (weekly-report line), #1471 (v2 design: `docs/plans/DAILY_DUNGEON_RUN.md`, plan in section 8), #1473 (Play
     tab, Alerts into Me). Closed: #1468 (v1 phone screens).
   - Next, in order: **engine v2** (fixed 1/30 s integer steps, with its sim), **bot v2** (`log` column, the bot replays
     the phone's input log, replay-time cap test, checkpoints every 30 s, first POST claims the day), **the phone game**
     (react-native-skia + Reanimated: two native modules, so a new store build), **release**.
   - Not decided: community points for streaks (not built).
8. **#1469** (character leaving the guild): merged, ships in 9.6.0; needs a real `/gquit` to confirm.

### 5.3 Phone app

9. **0.9.0 is live on Google Play production.** It carries #1432-#1446 (Today card, raid recap, calendar, reset
   countdowns, no banner for supporters, two guild servers, Me settings page, one alerts button) and the help-call
   channel #1396. The Play tab (#1473) waits for the next store build (likely with the Daily Dungeon Run renderer).
10. From the UX audit (`docs/plans/PHONE_APP_UX_AUDIT_2026-12-06.md`) still open: intro pictures for steps 2-4 (art),
    tap a character on Stats (done in #1443 per ROADMAP), in-app browser for News (native module, store build), French
    "Battle.net" label, the guild member list (`/api/v1/me/guild-roster`, high value, owner yes owed), "Running late /
    On my way", loot during the raid, week strip.
11. Android app links: the Play App Signing SHA-256 is now published by the site build (#1464); verify
    `https://guildedwow.com/.well-known/assetlinks.json` answers.

### 5.4 Website, ads and revenue

12. **AdSense reviews** (Kevin requests them): guildedwow.com about a week after 5 Dec (about 12 Dec) once its sitemap
    is resubmitted in Search Console; kcaron.top a few days after its deploy (kcaron #13). Client sites wait for
    Kevin's facts: PiedMarinFishing #4 (contact address, article accuracy), La-Moucherie #8 (the "Shop opening March
    1st" date, contact email or not, check the Vercel preview), amelie-site #6 (real About facts, phone or address or
    not). Request each review a few days after it deploys. Handover note `adsense-content-handover.md` is in the shared
    notes. Publisher id pub-6948243189424271 (public, in ads.txt).
13. **Supporter removes ads:** done in code everywhere (phone #1434, Cardstead #104, Goblin Ledger #93, kcaron #14,
    Ko-fi webhook #1440 live, verification token set, wrong token answers 401). `remove_ads` active at CA$3.99 one-time
    in Cardstead and Goblin Ledger (English and French names). Owed: on-phone purchase checks; Kevin:
    `KCARON_SUPPORTER_SECRET` on kcaron.top, payout bank method, 15% service fee enrollment.
14. Website: drop the "Direct .exe (unsigned)" button and GitHub zips from `site/pages/download.md` once the Store serves
    the current version (Kevin asked 26 Nov for Store-only links).
15. AdMob apps (banner only, ids public): Guild Sync Companion, Goblin Ledger, Cardstead. After each app is public on
    Play, link it in AdMob to lift limited serving.

### 5.5 Other projects

16. **Goblin Ledger:** Goblin Ledger went public on 6 Dec: Play production access approved, 1.4.0 (10400) sent for production review (full rollout, 178 countries plus rest of world, managed publishing off, so it goes live when Google approves); the public `v1.4.0` tag is pushed. Name kept as Goblin Ledger by Kevin's choice although Play has Utilia's "Goblin Ledger - WoW AH Tracker" (com.utilia.wow_ah); fallback names researched: Coinmonger, Goldwyrm, Goblin Bourse. Roadmap: an in-game addon replacing TSM (Trading-Wow `docs/plans/ADDON_TSM_REPLACEMENT.md`). After it is live: link it in AdMob, check the purchase on a phone. November monthly
    recap needs a manual "Post recap" run (house 113, monthly, 2026-11): it posts to Discord, so Kevin says when.
17. **Cardstead:** 4.9.0 (40900) on internal testing only; production rollout and on-phone purchase check owed. Left: Android push (Firebase), retailer back-in-stock email
    parsing (needs the drops@ mailbox), Resend sign-up and SMTP, `CARDSTEAD_URL` secrets, Supabase Site URL, Play
    Console privacy/deletion URLs, eBay production keys and the Amazon Associates tag on Pages, migration 011.
18. **kcaron.top:** 12 of 14 guide screenshots owed.
19. **Owner dashboard:** Kevin sets the password (one-time link).

### 5.6 Owed checks with a real client or real players

- 9.6.0 in-game recheck (above); in-game checks owed for 9.5.9 to 9.5.14 (`docs/V9_5_*_RELEASE_ACCEPTANCE.md`).
- A real `/gpromote` paste, the invite copy box, two-player tests (On my way → layer join, duel stats exchange),
  battleground board with real matches, raid boss detection on 9 Dec.

### 5.7 Later

- Release signing for the installer and addon zips themselves (not only the list).
- Doc sizes (CLAUDE.md is long).
- Guilded Clash stays on hold. Guilded Duels and kcaron have kept sessions.
- Monetization: bot free and paid tiers later (paid tier stays off).
- Québec Gold emojis: no record of the Trailer Park Boys or Tarantino sets (24 Nov request partly done).
- Desktop clean-up: old release and Store folders; Kevin decides what to delete. Keep `Desktop\guilded-store-9.5.10`
  and `-9.5.14`.

---

## 6. Owner-only steps still owed

Only Kevin can do these (accounts, secrets, payments, decisions). Do not list the settled ones again (2FA, R2 key
rotation, AHledger permission, Oracle idle-reclaim).

| Step | Detail |
|---|---|
| Partner Center sign-in | Then Store 9.5.14.0 (or 9.6.0.0) once Submission 28 clears. |
| Ko-fi | Done 6 Dec (token set, webhook answers). Optional: `SUPPORTER_CODE_SECRET` for gift codes. |
| kcaron.top supporter | `KCARON_SUPPORTER_SECRET` on kcaron.top. |
| Play payments | Merchant account set up and `remove_ads` active (6 Dec). Owed: a **payout bank method**. |
| Goblin Ledger signing key | `node scripts/sign-update.mjs keygen` and list the public key. |
| Google Play 15% service fee | Enroll in the reduced 15% service fee program (owed). |
| AdSense | Request reviews (guildedwow.com about 12 Dec after the sitemap resubmission; kcaron.top in a few days); facts for PiedMarinFishing #4, La-Moucherie #8, amelie-site #6. |
| Google certified consent message | AdMob/AdSense consent (decided 3 Dec). |
| Phone game | Answered 6 Dec (survivors-like, Play tab). Open: community points for streaks; build the guild member list or not. |
| Play rollouts | OK for the production rollout of Cardstead 4.9.0 (Goblin Ledger 1.4.0 is done, 6 Dec). |
| Backups | A second offline copy of `recovery.private.pem` (backup recovery key, `Documents\guilded-backup-keys`). |
| Discord | Item preview webhooks per server; Manage Nicknames in two servers; `/setup start` in K Caron Projects. |
| Cloudflare | Confirm Workers Paid (memory says bought 3 Dec; ROADMAP still asks). |
| Payments mailbox | A mailbox address for the Play trader profile before March 2027 (keep ads only with it). |
| Cardstead | Resend sign-up (then mail.kcaron.top DNS; Kevin pastes the key in Supabase SMTP), `CARDSTEAD_URL` in the Supabase function secrets and the checker's `checker.env`, Supabase Site URL, Play Console privacy/deletion URLs, eBay production keys and Amazon Associates tag on Pages, the drops@ mailbox, migration 011. |
| Goblin Ledger | November recap post (when). |
| Owner dashboard | Set the password. |
| Screenshots | 12 of 14 kcaron.top guide screenshots. |
| Second trusted person | Name one (audit decision); `docs/IF_KEV_IS_AWAY.md` is written for them. |
| Desktop clean-up | Which old release and Store folders to delete. |
| Season commands | Owner-only Discord commands (activation done; raid kill approvals delegated to scheduled tasks). |

---

## 7. Gotchas

### Code and tests

- **Discord command size.** `/setup` and `/config` are merged into one command near Discord's 4000-character total.
  Text added in `src/commands/setup.ts` or `src/commands/settings.ts` can break it with no type error; only
  `tests/commands-shape.test.ts` catches it. Trim wording; do not raise the limit. `/officer` is also near it (raid
  kills moved to `/lead`).
- **French i18n test.** New `tx(lang, "...")`/`T("...")` calls in the files listed in `scripts/i18n-keys.mjs`
  (`SOURCES`: setup.ts, setup-status.ts, craft-board.ts, dungeon-group.ts, poll.ts, raid-core.ts, wcl.ts,
  dungeon-guide.ts, group-alerts.ts, faq.ts) need an entry in `src/i18n-fr.ts`. Addon French lives in `Locale.lua` with
  `\195\169`-style escapes (the validator rejects non-ASCII). Standalone addons: `npm run dungeons:sync`,
  `npm run duels:sync` after shared changes.
- **Version bump docs test** (`tests/current-version-docs.test.ts`), see 4.3.
- **Compatibility.** Wire changes are additive only (optional fields, defaults, new message kinds). Support window
  N-2 minor releases; `MIN_COMPANION` and protocol constants in `src/compat.ts`; never remove a `COMPANION_FEATURES`
  entry or make a known wire field required (`tests/compat-guard.test.ts`). Rules: `docs/COMPAT_POLICY.md`.
- **fengari has 32-bit integers**; WoW's Lua uses doubles. Keep hash/sum arithmetic small (LedgerSync uses a 24-bit
  modulus).
- **The Worker forwards only listed headers and gives up after 20 s.** New headers go in `worker/index.mjs`; long
  polls stay at 12 s. `x-guilded-*` and `x-companion-*` pass, except `x-guilded-origin` (Worker only). New API paths
  must be allow-listed in the Worker (and sometimes bot PATHS and `deploy/Caddyfile`).
- **Prisma 7.** Generated client in `src/generated/prisma/` (gitignored); import from
  `src/generated/prisma/client.js`, never `@prisma/client`; create clients only with `createPrismaClient()` from
  `src/database.ts`. A release worktree needs `npx prisma generate` before tsc after schema changes.
- **Detached characters.** Unlink detaches, it does not delete: rows move under the hidden `detached-<guildId>` member
  with `detachedAt`. `createPrismaClient()` hides them from character lists; queries that must see them name
  `detachedAt` (`DETACHED`, `WITH_DETACHED`). Test fakes lack the filter. Never change `Character.memberId` by hand:
  use `moveCharacter(tx, id, toMemberId, reason)`; new characters through `guildService.addCharacter` or
  `createSelfCharacter`.
- **Privileged intents.** Message Content only when `MESSAGE_CONTENT_INTENT=true`; never make a privileged intent
  unconditional (Discord refuses the login).
- **`Util.lua`** loads first; every module sends addon messages through `ns.comm.send` (the validator fails direct
  `SendAddonMessage`). The send budget is 2 per second after the "messages are limited" flood (9.5.9).
- **WoW Forever refusals:** guild note edits, timed `SendChatMessage`, macro-button `/ginvite`, chat-box invite lines and
  in-combat MOTD reads are refused. What works: a copy box the player copies and pastes. `UnitGUID` works
  (`Player-6800-...`).
- **Game-linked Discord channels** (QG `#chat-wow`, `#chat-guilde`) refuse bot posts (error 20062); cards fall through
  to `#chat-communauté`. The relay posts as Discord provisional accounts: they prove nothing for linking.
- **Blizzard API for Forever:** `guild//québec-gold/roster?namespace=profile-forever-us` (empty realm segment) works and
  returns first names only; `quebec-gold` without the accent is another guild.
- **Phone engine copies:** the Daily Dungeon Run engine exists twice (`src/services/daily-run-engine.ts` and
  `mobile/src/play/engine.ts`); a test fails when they differ.

### Shell and Windows

- **CRLF.** Many files are CRLF in the working tree (`ROADMAP.md`, `site/releases.json`, docs). Scripted multi-line
  edits must normalise CRLF to LF, replace, then restore. Bump and site PRs built with node scripts keep CRLF. Use
  `tr -d '\r'` when reading with shell tools.
- **Bash strips backslashes:** `\\` in Bash commands (even quoted heredocs) arrives as `\`. Use the Write/Edit tools
  for content with backslashes.
- **Git Bash path rewriting:** set `MSYS_NO_PATHCONV=1` for API paths like `/issues/185/comments` and for remote paths.
- PowerShell 5.1: no `&&`; `npx` blocked by execution policy (use `npx.cmd`); piping to `git credential` fails (use a
  temp file + cmd).
- `pg_dump` with the local `.env.local` needs CRLF stripped from the URL.
- Killing a background bash loop on Windows needs Win32_Process; TaskStop alone did not.
- The main checkout may sit on an old branch: run release scripts from a clean worktree at `origin/main`.
- The unauthenticated GitHub API rate-limits wait loops: use the token.

### Operations

- The A1 box is aarch64: prebuilt bot tarballs are x86_64, so `update.sh` builds there. The old 1 GB box froze on full
  `npm ci` (7-8 Nov); A1 has `/etc/systemd/system/guilded.service.d/a1-memory.conf` and `/etc/guilded/deploy-limits.sh`.
- Server disk: installers pruned to the last 3 automatically; `guilded-recovery` keeps the newest 5 dumps.
- Oracle API rate limits: do not retry faster than every 20-30 min.
- Partner Center, Play Console and CurseForge freeze Claude in Chrome for minutes: batch waits, use `find` + refs.
- Chrome blocks plain fetch to 127.0.0.1 from those consoles: `targetAddressSpace: 'loopback'`.
- Saving images from ChatGPT: "Copy image" click, wait about 7 s, PowerShell `[Windows.Forms.Clipboard]::GetImage().Save(...)`;
  back up and restore Kevin's clipboard; ChatGPT virtualises off-screen images.
- The Goblin collector shares the 1 GB DB VM with PostgreSQL (memory limits MemoryHigh 450M, MemoryMax 650M): watch the
  next two runs after any history growth.
- Discord does not keep old server icons: download before replacing.
- Uptime: three monitors (cron on Guilded-DB, GitHub `uptime.yml`, watchdog timers on both servers posting one daily
  report line); webhook addresses only in `/etc/guilded-uptime.env`, `/etc/guilded-watchdog.env` and the GitHub secret
  `UPTIME_DISCORD_WEBHOOK`.

### Where sources disagreed (newer wins)

| Topic | Older | Newer (used here) |
|---|---|---|
| #1456/#1457/#1459/#1460 | held unmerged until after raid night | merged and live on 2d023795 (6 Dec). ROADMAP and AI_HANDOFF updated. |
| Next release name | 9.5.15 | 9.6.0 (Kevin, 6 Dec; #1472 merged). ROADMAP and AI_HANDOFF updated. |
| Daily Dungeon Run design | card roguelite v1 | survivors-like v2 (#1471 merged; v1 code stays until v2 replaces it) |
| Cloudflare plan | `IF_KEV_IS_AWAY.md`: Worker on the free plan; ROADMAP 6 Dec asks Kevin to confirm Workers Paid | memory: Kevin bought Workers Paid 3 Dec; revenue dashboard measures 10M/month. Confirm with Kevin. |
| Website deploy | memory 22 Nov: `npm run worker:deploy` is manual | `IF_KEV_IS_AWAY.md` 5 Dec: merging to main publishes; never run `wrangler deploy` from the repo |
| Play trader status | memory 8 Nov: "not a trader" | switched to Trader on 2 Dec (admob memory); merchant account set up 6 Dec. ROADMAP still lists "trader status" for Kevin. |
| Who merges | older notes: Kevin merges | coordinator merges green PRs (3 Dec) |
| Who deploys | October notes: hand `redeploy-oracle.bat` to Kevin | coordinator deploys with gates (Nov-Dec practice) |
| Card art approval | per-piece approval (8 Nov, Clash) | artwork pre-approved (14 Nov) |
| Database | CLAUDE.md history and October notes: Neon, then Aiven | self-hosted PostgreSQL 18 on Guilded-DB since 20 Nov |
| Bot server | old VM 168.138.70.194 in older recipes | A1 148.116.77.196 since 4 Dec |
| Season 2 date | old "about 18 November" | 9 Dec 23:00 UTC, activated 5 Dec. `RAID_LAUNCH_CHECKLIST` reads as if not scheduled; ROADMAP and AI_HANDOFF now say its steps 1-2 are done. |
| Québec Gold faction | October and 19 Nov notes: Alliance (while testing) | Blizzard API 20 Nov: Horde, 341 members. Unclear which is current in game; check before a faction-specific test. |
| Goblin Ledger price sources | earlier: visible credits (TSM, AHledger), AHledger licence before 10 Dec | Kevin 2 Dec: he has permission from AHledger, wow.gg, Booty Bay Broker, ahprice.com and TSM to merge prices with no visible credit; keep provenance in a private record; Blizzard attribution stays. Settled 5 Dec. |

---

## 8. Where to look

### Start files

| File | What |
|---|---|
| `CLAUDE.md` | rules, status history, sharp edges (auto-loaded by Claude Code) |
| `docs/AI_HANDOFF.md` | the work queue ("Ready for Claude"), done log |
| `ROADMAP.md` | "Start here — 6 December 2026", the owner requests table (24 Nov – 6 Dec), release record |
| `CHANGELOG.md` | release history |
| `docs/IF_KEV_IS_AWAY.md` | ops runbook: where things run, health, deploy, roll back, restore |
| this file | the handoff |

### Code map

| Path | What |
|---|---|
| `src/commands/` | one file per slash command; `index.ts` registers and merges (`MergedCommand`) |
| `src/services/` | business logic; scheduled jobs start in `src/main.ts` |
| `src/setup-names.ts` | every channel `/setup` can create |
| `src/compat.ts` | protocol and `MIN_COMPANION` |
| `src/services/score-card.ts`, `end-cards.ts` | every share card; queued messages store a card definition |
| `src/services/version-announce.ts` | the update notice on a version change |
| `src/services/daily-run-engine.ts` | Daily Dungeon Run engine (v1) |
| `src/services/dungeon-endgame-routes.ts`, `dungeon-rules.ts`, `run-plausibility.ts` | dungeon seasons and trust |
| `src/i18n-fr.ts`, `scripts/i18n-keys.mjs` | French bot text and the checked files |
| `addon/Guilded/` | the addon (`Util.lua` first, `Locale.lua`, `Core.lua` migrations, `validate-addon.mjs`) |
| `companion/` | companion engine (`engine.mjs`, `request.mjs`, `game-edition.mjs`) |
| `companion-app/` | Electron app |
| `mobile/` | Expo phone app (`mobile/README.md`, `app.json`, `metro.config.js`, `src/play/`, `src/clash/`) |
| `site/`, `worker/index.mjs` | website and Worker; `site/releases.json` is the signed release feed |
| `deploy/` | `update.sh`, `auto-rollback.sh`, `recover-application.sh`, `setup-server.sh`, `Caddyfile`, `guilded.service` |
| `scripts/` | release, CurseForge, store, signing, sims, bugs |
| `prisma/` | schema and hand-written migrations |
| `tests/`, `tests/lua/` | vitest and the fengari Lua harness |

### Living docs worth linking

- Setup and ops: `docs/GETTING_STARTED.md`, `docs/DEPLOY_ORACLE.md`, `docs/plans/BOT_MOVE_A1_2026-12-04.md`,
  `docs/OFFSITE_BACKUPS.md`, `docs/RESTORE_DRILL.md`, `docs/UPTIME_MONITOR.md`, `docs/WORKER_QUOTA.md`,
  `docs/CI_RELEASE_DEPLOY.md`, `docs/V5_0_RELEASE_HANDOFF.md`, `RELEASE_CHECKLIST.md` (mostly historical).
- Releases: `docs/COMPANION_AUTO_UPDATE.md`, `docs/RELEASE_CURSEFORGE.md`, `docs/MICROSOFT_STORE_MSIX.md`,
  `docs/V9_5_14_RELEASE_NOTES.md` and `_ACCEPTANCE.md` (latest records), `docs/COMPAT_POLICY.md`.
- Phone: `docs/MOBILE_ANDROID_RELEASE.md`, `docs/ANDROID_PLAY_LAUNCH.md`, `docs/plans/PHONE_APP_UX_AUDIT_2026-12-06.md`,
  `docs/plans/DAILY_DUNGEON_RUN.md` (v2 survivors-like design, section 8 has the plan).
- Raid and seasons: `docs/RAID_LAUNCH_CHECKLIST_2026-12-09.md`, `docs/plans/RAID_BOSSES_RESEARCH_2026-12-04.md`,
  `docs/DUNGEON_SEASON_2_PLAN.md`, `docs/plans/SEASON_2_SCORING_ANALYSIS_2026-11-30.md`, `docs/plans/DUNGEON_SCORING_V2.md`.
- Ads and money: `docs/plans/SUPPORTER_REMOVES_ADS.md`, `docs/plans/ADS_CONSENT.md`, `docs/plans/MONETIZATION.md`,
  `docs/DONATION_SETUP.md`.
- Audits of 2-3 Dec: `docs/plans/AUDIT_2026-12-03_SUMMARY.md` (owner decisions), `AUDIT_2026-12-03_*.md`,
  `AUDIT_2026-12-02_*.md`, `docs/plans/E2E_SYNC_CHECK_2026-12-03.md`.
- Features: `docs/FOREVER_ONLY_FOCUS.md`, `docs/plans/FOREVER_ONLY_REMOVAL.md`, `docs/ZERO_SETUP_COMPANION.md`,
  `docs/ADDON_ONLY_SYNC.md`, `docs/LINKED_ROLES.md`, `docs/WORLD_PVP.md`, `docs/MILESTONES_AND_DUELS.md`,
  `docs/plans/GUILDED_DUELS_ADDON.md`, `docs/plans/CHARACTER_ID_MATCHING_2026-11-20.md`, `docs/BATTLENET_SETUP.md`
  (says Forever profiles are missing: outdated since 20 Nov), `docs/PRIVACY.md`, `docs/TRANSLATING.md`.
- Other repos: Trading-Wow `docs/PLAY_STORE.md`, `docs/COLLECTOR_VM.md`, `docs/SIGNED_UPDATES.md`,
  `docs/KEY_BACKUP.md`; pokeflip-studio `docs/CANADA-STOCK-ALERTS.md`.
- Archived history: `docs/archive/` (not current status).

### Kevin's PC (local only)

| Path | What |
|---|---|
| `C:\Users\Kev\.claude\projects\C--Users-Kev-Desktop-Quebec-Gold-Bot\memory\` | Claude Code session memory (rules, recipes, history) |
| `Desktop\guilded-release-<x>`, `Desktop\guilded-store-<x>` | release and Store packages |
| `D:\Kev\Desktop\qgb-rel9512` | release build worktree |
| `backups/` (gitignored, in the main checkout) | store identity, preflight scripts, cleanup CSVs, coordination file |
| `Desktop\Guilded-Art`, `Desktop\guilded-clash-art`, `D:\GuildedBackups\clash-art` | original artwork |
| `D:\GuildedAndroidLab` | JDK, Android SDK, emulator |
| `~/.ssh/guilded_oracle` | Oracle SSH key (never copy) |
| `C:\Users\Kev\.guilded-release\` | release signing key (never copy or print) |
| `~/.oci/` | Oracle API config and the old A1 retry scripts |
