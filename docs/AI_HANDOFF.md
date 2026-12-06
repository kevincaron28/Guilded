# AI handoff: ideas → research → ready for Claude

> **New session? Start with [GUILDED_PROJECT_HANDOFF.md](GUILDED_PROJECT_HANDOFF.md)** (products, owner rules, recipes, open work, owner steps, gotchas), then work from "Ready for Claude" below.

One shared document between Kevin (owner), Grok Bot (research, analysis, design, website/worker, marketing, security, testing) and Claude Code (main coder for the addon, companion apps, mobile app and bot).

**How it works**
1. Kevin drops an idea in **Inbox** (one line is enough).
2. Grok Bot researches and analyses it, then moves it to **Researched** with a recommendation (value, effort, risks, open questions).
3. Once Kevin approves, Grok Bot writes it up in **Ready for Claude** with a spec and acceptance checks. Claude works only from this section.
4. Claude moves the item to **In progress** with the PR link, then to **Done** with the PR and the release it shipped in.

**Rules**
- Claude: pick items from **Ready for Claude**, top first. One PR per item, each with a test. Don't change behaviour beyond the spec. If a spec is unclear, write the question under the item and skip it until it's answered.
- Website/worker items marked `Owner: Grok Bot` are done by Grok Bot, not Claude.
- Green, reviewed PRs merge without asking (owner, 3 December 2026). Deploys and publishing keep their gates: backup, diff live, Kevin's release OK. Deploy only after a backup.
- Keep each item short. Detailed design notes go in `docs/` and get linked from the item.
- `ROADMAP.md` stays the release and status record. This file is the work queue.

---

## Inbox (Kevin's raw ideas)

_Empty. Add one line per idea: date, idea._

## Researched (waiting for Kevin's decision)

_Empty._

## Ready for Claude

Updated 6 December 2026 (verified against main; every owner request since 24 Nov is in ROADMAP "Owner requests, 24 November – 6 December 2026") by the coordinator session. This is the save point: if a session stops, resume from here. Details: `docs/plans/AUDIT_2026-12-03_*.md`.

**Settled by Kevin (do not list again):** 2FA (done or not needed), R2 key rotation (done as far as needed), AHledger permission (solved), Oracle idle-reclaim question (answered by Pay As You Go, 4 Dec).

**State, 6 December 2026 (evening)**
- Bot live ad87a01c (6 Dec 19:36 UTC, 9.6.0 plus Daily Dungeon Run v2 #1478 and raid sheet sync #1475/#1479/#1482; `--auto-rollback`; live = main). Earlier: #1456 raid templates, #1457 officer panel, #1459 Discord onboarding, #1460 character transfer are live. #1458 (split large files) merged.
- Not deployed yet: migration `20270408120000_daily_dungeon_run` (#1466); it deploys with 9.6.0.
- 9.6.0 (renamed from 9.5.15 by Kevin; bump #1472 merged, signature enforcement on): published 6 Dec (GitHub v9.6.0, tag bbcd9686; installer server + R2; website #1476; CurseForge 10084008/10084009/10084010 in review; Store 9.6.0.0 built, submit after Submission 28).
- Phone app 0.9.0 passed Google review and is live on production (#1432-#1446, #1396 help channel). Play tab with Alerts moved into Me as Notifications merged (#1473), ships with the next phone build.
- Cardstead 4.9.0 (40900) on Play internal testing only; Goblin Ledger 1.4.0 (10400) in production review (6 Dec). `remove_ads` active at CA$3.99 one-time in both, English and French names. Merchant account set up.
- Ko-fi verification token set on the bot; https://guildedwow.com/api/v1/kofi-webhook answers 401 to a wrong token.

**Daily Dungeon Run** (Kevin's game pick, 6 Dec: a survivors-like, original). Merged: #1465, #1466, #1470 (v1 engine, routes, weekly line), #1471 (v2 design; plan in `docs/plans/DAILY_DUNGEON_RUN.md` section 8), #1473 (Play tab). #1468 closed. #1478 (engine v2 with its sim, bot v2) merged and live 6 Dec. Phone game (phone 0.10.0): #1480 merged; the store build (versionCode 20) passed internal testing and the production rollout is in Google review (6 Dec).

**Next addon release (9.6.1):** two fixes from the 6 Dec in-game tests are merged and wait for it: a WoW Forever `/gquit` reaches the guild log (the game says "<name> has left the guild.") and the Share bar no longer offers an alt another character's account-wide achievement. Bump, publish and real-client recheck follow the usual release rules.

**Bug: `/guilded restore` freezes the game with a large backup code** (Kevin's in-game test, 6 Dec). Pasting a backup code of about 1.6 MB into the restore box froze the client. Likely the decode or preview runs in one frame (`addon/Guilded/Modules/Backup.lua`, `ns.commandHandlers["restore"]`) and an EditBox that holds megabytes of text. Fix: decode and compare in slices across frames (as the dungeon tracker does since 9.5.13), show progress, and refuse with a clear line above a size limit rather than freeze; also check the backup side makes codes that big only when needed. Add a fengari test with a code of over 1 MB. Ships in the next addon release.

**Still open**
- AdSense: guildedwow.com fixed (#1425 live) and kcaron.top (kcaron #13). Kevin requests review: guildedwow.com about a week after 5 Dec, once its sitemap is resubmitted in Search Console; kcaron.top a few days after its deploy. Open, waiting for Kevin to confirm the facts: PiedMarinFishing #4 (contact info@piedmarinfishing.com, article accuracy), La-Moucherie #8 (the "Shop opening March 1st" date, a contact email or not, check the Vercel preview), amelie-site #6 (real About facts about Amélie, publish a phone number or address or not). Review for each a few days after it deploys. Handover note: `adsense-content-handover.md` in the shared notes.
- Companion first run (#1426 merged, not released): no sign-in needed to finish setup, a visible reason and Try again on network waits. Ships with 9.6.0.
- Play apps: production rollout of Cardstead 4.9.0; on-phone `remove_ads` purchase checks. Kevin: a payout bank method and the 15% service fee enrollment.
- Goblin Ledger went public on 6 Dec: Play production access approved, 1.4.0 (10400) sent for production review (full rollout, 178 countries plus rest of world, managed publishing off, so it goes live when Google approves); the public `v1.4.0` tag is pushed. Name kept as Goblin Ledger by Kevin's choice although Play has Utilia's "Goblin Ledger - WoW AH Tracker" (com.utilia.wow_ah); fallback names researched: Coinmonger, Goldwyrm, Goblin Bourse. Roadmap: an in-game addon replacing TSM (Trading-Wow `docs/plans/ADDON_TSM_REPLACEMENT.md`).
- Goblin Ledger: the November monthly recap needs a manual "Post recap" run (house 113, monthly, 2026-11). It posts to Discord, so Kevin says when.
- Raid night 9 December: scheduled tasks `raid-night-approve-bosses` (10 Dec 00:30 Eastern) and `-2` (10:00) approve genuine kills with `/guilded-raidkills approve` and hold suspicious ones (Kevin approved).
- Week one of Season 2 (from 10 Dec): verify endgame boss lists and map ids (Blackmaw Hold, Shaper's Terrace). `docs/RAID_LAUNCH_CHECKLIST_2026-12-09.md` steps 1-2 are done (Season 2 activated 5 Dec).
- Release signing: enforcement is on from 9.6.0 (#1472). Left: cover the installer and addon zips themselves.
- 9.6.0 in-game check (6 Dec) passed: the To invite window scrolls with 400 names, search works and it sits above the action bars (#1474); the guild tab opens Guild overview (#1463); profession buttons OK. Owed: #1469 leave detection needs a real `/gquit`; the Dungeons-only score (#1417) needs a second PC. The test build is installed in WoW with NativeUI.lua appended to SettingsPage.lua (test-only; any release replaces it). Backup: `backups/addon-before-1416-0927`.
- In-game checks owed for 9.5.9 to 9.5.14 (`docs/V9_5_*_RELEASE_ACCEPTANCE.md`).
- Cardstead: cardstead.kcaron.top is live on Cloudflare Pages; pokeflip-studio #99 merged, #100 (remaining old addresses) merging. Left: set CARDSTEAD_URL in the Supabase function secrets and the shop checker's checker.env, Supabase Site URL to the new address, Play Console privacy/deletion URLs, Resend (Kevin signs up, then the mail.kcaron.top domain and DNS; Kevin pastes the key into Supabase SMTP), eBay keys on Pages before an Android build.

**Code queue (verified against main 5 Dec; full list in ROADMAP "Start here — 5 December 2026")**
1-4 done 5 Dec (#1418, #1421, #1419, #1420, #1422).
5. Hardening #1447-#1454 merged; #1456, #1457, #1459, #1460 merged and live (412aa3b3); signature enforcement on in 9.6.0; deploys use `--auto-rollback`.
6. Cardstead: every product page per shop, `npm run check` in the release job, eBay and subscription caps (done, #101-#103); Android push (Firebase).
8. Supporter removes ads: done everywhere; Ko-fi token set and webhook answering (#1440); `remove_ads` products active. Kevin: `KCARON_SUPPORTER_SECRET` on kcaron.top.
9. Website: drop the unsigned .exe button and GitHub zips from `site/pages/download.md` once the Store serves the current version.

**Release follow-ups**
- Store: submit the newest package, 9.5.14.0 (`Desktop\guilded-store-9.5.14`, sha256 c5ba2a73), once Submission 28 clears certification. Partner Center stopped at the Microsoft sign-in in Chrome: Kevin signs in first.
- CurseForge pointer PRs after approval: 9.5.12 files 10038837/10038838, 9.5.13 files 10045407/10045408/10045409, Guilded Duels 10041973, 9.5.14 files 10056949/10056950/10056953.
- Old bot VM 168.138.70.194: delete after 11 December (A1 148.116.77.196 live since 4 December).

**Later**
- Doc sizes (CLAUDE.md is long).
- Other projects with kept sessions: Cardstead, kcaron.top, Guilded Duels, Guilded Clash (on hold until the phone app ships).

## In progress

_Empty. Format: item id, PR link, who._

## Done 5 December 2026 (day)
- Bot live c920011b (20:58 UTC, 13 s, no migration): #1424 guild tab, #1425 AdSense site content (articles, About, Contact, no ads or sitemap for thin pages), #1426 companion first run. Disk: 6 finished worktrees removed (7.8 GB free); 9.5.11-9.5.13 Store packages deleted (9.5.10 and 9.5.14 kept).
- Bot live 1d8089c7 (16:06 UTC, 34 s, dump 2026-12-05T16-05-36-621Z, migration `20270405090000_dungeon_run_guild_created`): #1415 standalone companion sync, #1417 Dungeons-only public score, #1418 bot hardening, #1420 board polish, #1421 data growth. Site #1419, phone #1422, addon #1416 merged.
- pokeflip-studio #101-#103 merged (shop paging, release check, caps); migration 011 waits for Kevin. Uptime #1412 live.

## Done 5 December 2026 (night)
- Bot live a320a833: audit web/ops batch (#1392) and the foreign-roster guard (#1393); 159 roster rows, 275 events and 158 unclaimed names from another in-game guild removed from Québec Gold (CSV backups in `backups/cleanup-2026-12-05/`, git-ignored).
- Season 2 activated: Season 1 ends and Season 2 starts 9 December 2026 23:00 UTC (15:00 Pacific), evidence current-v1, scoring v2 with boss scoring, 33 targets from Season 1 times.
- R2 `guilded-downloads`: 30 old versioned installers (9.0.9 to 9.5.10) deleted; 9.5.11-9.5.13, the latest Setup.exe and the APKs kept. Old versions redirect to their GitHub release asset.
- Audit fixes merged: #1395 (records need a scoring full clear, dungeon names from ids on guild pages, no internal realm ids), #1396 (phone help-call channel, pull-to-refresh, tappable raid rows; migration `20270404090000_mobile_help_channel`), #1397 (`deploy/update.sh` waits for green CI and dumps the database before the switch; streamed off-site dumps; watchdog; Dependabot for `mobile/`), #1398 (addon French in tu, standalone locales trimmed; not released yet).
- Bot live 170173dd (5 December 04:43 UTC, about 17 s downtime) through the new gated deploy: CI checked, dump in `~/guilded-recovery/2026-12-05T04-43-12-463Z`, migration applied.
- 9.5.14 published: GitHub v9.5.14 latest (tag 99ab8245, #1403), installer sha256 7fdb1def on A1 (+ .prev-9.5.13) and R2, site #1404 (signed feed), bot live 63d5ad4a (11:44 UTC, 17 s, dump 2026-12-05T11-43-31-131Z + encrypted copy), CurseForge 10056949/10056950/10056953 in review, Store package built, not submitted.
- Bot live cbe44b4e (12:26 UTC, 17 s, dump 2026-12-05T12-26-16-410Z, no migrations): #1406 backup paging, #1409 web finish, #1410 self-role menus, #1411 ops runbook and helpers.
- Audit worker PRs merged: #1406, #1409, #1410, #1411 (Guilded), Trading-Wow #92 (collector heartbeat). Records #1408.
- Uptime: GitHub secret `UPTIME_DISCORD_WEBHOOK` set. Google AdMob/AdSense read-only consent done; Revenue Stats OAuth app in production.
- Cardstead moved to cardstead.kcaron.top (Cloudflare Pages, CNAME proxied).
- Watchdog on: `/etc/guilded-watchdog.env` uses the uptime monitor's webhook, `guilded-watchdog.timer` every 3 minutes, test message sent.

## Done

_Format: item id, PR, release._

Moved here in the 16 November 2026 audit (checked against main). Items marked superseded were not built as written.

- **S2**: superseded by the owner decisions of 14 Nov 2026 (single-report runs are ranked; one witness is enough; #872, docs/plans/SINGLE_WITNESS_2026-11-13.md). Not built.
- **S3**: superseded by the same decisions; plausibility checks already exist (`src/services/run-plausibility.ts`, #872). Not built as specified.
- **SEO1**: superseded by R1.6 (French pages at `/fr/`, #756) and the redirect table (#820, #831).
- **SEO2**: superseded: guildedwow.com is the main site (#776); `canonicalRedirect` in `worker/index.mjs` handles the old hosts.
- **CF1**: #894, #937, #957, #1007 (pointer kept current; 9.3.5 files).
- **R0.1**: #737
- **R0.2**: #738
- **R0.3**: #739
- **R0.4**: #743
- **R0.5**: #740
- **R0.6**: #741
- **R0.7**: #742
- **P1**: #748 (site), #755 (companion)
- **R1.1**: #745
- **R1.2**: #751
- **R1.3**: #752
- **R1.4**: #749
- **R1.5**: #750
- **R1.6**: #756
- **R2.1**: #753
- **R2.2**: #754
- **R2.3**: #757
- **R2.4**: #758
- **R2.5**: #759

- **S1** (bot side): `clientAddress()` uses `x-guilded-client-ip` only when the peer is loopback and `x-guilded-origin` equals the `GUILDED_ORIGIN_TOKEN` environment variable (`timingSafeEqual`, length-checked); otherwise it falls back to `x-forwarded-for`. The variable is new on the bot: set it to the same value the Worker sends (`GUILDED_ORIGIN_TOKEN` secret) in the bot's environment, or the header stays ignored. `recordFailure` is called only for a present, well-formed credential. W1 (Worker sets the header) is still open (Grok Bot). PR: branch `claude/security-queue-s1-s8`. Release: not yet.
- **S4**: the Discord client defaults to `allowedMentions: { parse: ["users"], repliedUser: false }`; the two role-ping sends (LFG group post, invite-notify role ping) already pass explicit `roles`. PR: same branch. Release: not yet.
- **S5**: `selfRoleProblem` refuses any role that is a Guilded permission role (EN/FR names, Class Leader variants, scoped role ids); callers pass the role name. PR: same branch. Release: not yet.
- **S6**: `replyWithCommandError` shows `error.message` only for `isMemberAnswer(error)`. PR: same branch. Release: not yet.
- **S8**: `deploy/Caddyfile` log filter deletes the `key` query parameter from `request>uri`. PR: same branch. Release: not yet (copy the Caddyfile to the server on deploy).
