# AI handoff: ideas → research → ready for Claude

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

Updated 5 December 2026 (13:00 UTC, verified against main) by the coordinator session. This is the save point: if a session stops, resume from here. Details: `docs/plans/AUDIT_2026-12-03_*.md`.

**Settled by Kevin (do not list again):** 2FA (done or not needed), R2 key rotation (done as far as needed), AHledger permission (solved), Oracle idle-reclaim question (answered by Pay As You Go, 4 Dec).

**Running now (worker sessions, coordinator merges and deploys)**
1. `standalone-companion`: Guilded Dungeons and Guilded Duels alone link to the companion and sync fully through it. PR pending, then the next addon release.
2. `owner-dashboard-web`: the revenue dashboard online with email + password from any device, every number filled automatically (Google token ready in `~/.guilded-stats/`, non-expiring since the OAuth app went to production).
3. `polish-cardstead-site`: Cardstead site polish on cardstead.kcaron.top.
4. #1412: the outside uptime check alerts when Goblin Ledger's collector heartbeat (`run`) is 3 hours old.

**Still open**
- Goblin Ledger: Play production access applied 5 December 07:23 (Eastern); Google answers by email in about 7 days. Then publish to production (decision 22: 1.2.0 without ads unless the ad gates are done; the closed track has 1.3.0). Keep 12+ testers opted in until the answer.
- Goblin Ledger: the November monthly recap needs a manual "Post recap" run (house 113, monthly, 2026-11). It posts to Discord, so Kevin says when.
- Raid night 9 December: scheduled tasks `raid-night-approve-bosses` (10 Dec 00:30 Eastern) and `-2` (10:00) approve genuine kills with `/guilded-raidkills approve` and hold suspicious ones (Kevin approved).
- Week one of Season 2 (from 10 Dec): verify endgame boss lists and map ids (Blackmaw Hold, Shaper's Terrace).
- Release signing: turn enforcement on and cover installer and addon zips (after the raid launch freeze).
- In-game checks owed for 9.5.9 to 9.5.14 (`docs/V9_5_*_RELEASE_ACCEPTANCE.md`).
- Cardstead: cardstead.kcaron.top is live on Cloudflare Pages; pokeflip-studio #99 merged, #100 (remaining old addresses) merging. Left: set CARDSTEAD_URL in the Supabase function secrets and the shop checker's checker.env, Supabase Site URL to the new address, Play Console privacy/deletion URLs, Resend (Kevin signs up, then the mail.kcaron.top domain and DNS; Kevin pastes the key into Supabase SMTP), eBay keys on Pages before an Android build.

**Code queue (verified against main 5 Dec; full list in ROADMAP "Start here — 5 December 2026")**
1. Before 9 Dec, low risk: honest outer error text (`src/main.ts` ~885), card retry for instant replies (`score-card.ts` ~406), overlap guards on the PUG and poll sweeps, long polls ended at shutdown.
2. Bot data growth: bounded history in `dungeon-import.ts` and `dungeon-evidence-awards.ts`, `DungeonRun(guildId, createdAt)` index, prune DuelResult and GuildBankTransaction, ref-less ledger lines, per-device cap on reported characters.
3. Site: sitemap with dungeons and characters (drop internal docs), local Play badge, HSTS includeSubDomains; leaderboards: "1 report" mark, reached-60 dates, folded empty cards, "Map N" names.
4. Phone: roster and role counts on every raid; ages 13-15 as under the age of consent for ads; one eas-cli version.
5. After the raid freeze: signing enforcement, faster companion rollback, saved file off the main thread, addon backup pruning, compat limits guard, companion cleanup, automatic rollback in `update.sh`, retire the typed sign-in code.
6. Cardstead: every product page per shop, `npm run check` in the release job, eBay and subscription caps.

**Release follow-ups**
- Store: submit the newest package, 9.5.14.0 (`Desktop\guilded-store-9.5.14`, sha256 c5ba2a73), once Submission 28 clears certification. Partner Center stopped at the Microsoft sign-in in Chrome: Kevin signs in first.
- CurseForge pointer PRs after approval: 9.5.12 files 10038837/10038838, 9.5.13 files 10045407/10045408/10045409, Guilded Duels 10041973, 9.5.14 files 10056949/10056950/10056953.
- Old bot VM 168.138.70.194: delete after 11 December (A1 148.116.77.196 live since 4 December).

**Later**
- Phone app: #1396 reaches players with the next Play build (Play update session kept open). Doc sizes (CLAUDE.md is long).
- Other projects with kept sessions: Cardstead, kcaron.top, Guilded Duels, Guilded Clash (on hold until the phone app ships).

## In progress

_Empty. Format: item id, PR link, who._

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
