# AI handoff: ideas → research → ready for Claude

> **Newest handoff (17 December 2026):** [HANDOFF_2026-12-17.md](HANDOFF_2026-12-17.md). Read it before this queue: it says where things stand and what to do first today.
>
> **New session?** Read ROADMAP.md "Start here" (newest date) for the current state, then take items from "Ready for Claude" below, top first. Owner rules and recipes: [GUILDED_PROJECT_HANDOFF.md](GUILDED_PROJECT_HANDOFF.md) sections 3 and 4.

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

- **Monetization leftovers** (report `roadmap-2026-12-10/8-monetization.md` in the project files): GoldCandle rewarded "no ads for 24 h" video (Trading-Wow repo), Trash Pull cosmetics, a `remove_ads` price test, CurseForge rewards opt-in (Kevin's account). Kevin picks which, if any.
- **Trash Pull friends, next phase** (report `roadmap-2026-12-10/6-friends-research.md`): phase 1 (share link, QR, one-tap add after co-op) shipped in #1557 and #1564; Play Games friends (`play-games-services` plan) is the next step. Waits for Kevin.

## Ready for Claude

Current state: ROADMAP.md "Start here — 14 December 2026". Take these top first; each is small and needs no owner step unless it says so.

**Settled by Kevin (do not list again):** 2FA (done or not needed), R2 key rotation (done as far as needed), AHledger permission (solved), Oracle idle-reclaim question (answered by Pay As You Go, 4 Dec), in-game Guild Control ranks and Discord roles stay as they are (10 Dec).

### 1. Role grades: avoidable damage (G7), then tuning (G8)
- G7 built on 16 December 2026 (branch `claude/avoidable-damage-grades`, ships with 10.0.3 and a bot redeploy): the addon reads avoidable damage (meter type 8) with each run as an optional `a`, the companion sends `avoidable`, carried records send `ma`, the bot stores `DungeonRunPlayer.meterAvoidable` (migration 20270504090000_meter_avoidable) and every role's grade gives it a fifth (weight 0.25 beside the old parts, lower is better). It counts only in runs where someone took some and once 20 of the group carry it, so a game that leaves type 8 empty changes no grade. Still owed: a real dungeon on 10.0.3 showing `a` on the run (GuildedDB.dungeon.runs[...].players[...].meter.a); Kevin confirms the 20% weight.
- G8: from about 27 December 2026 (two weeks of grades), review the weights and the 20-player minimum against real data. Plan: `docs/plans/ROLE_GRADES_2026-12-13.md`.

### 2. Auto-confirm characters from Battle.net
- Built 16 December 2026 (`src/services/battlenet-confirm.ts`, docs/LINKED_SIGN_INS.md): listed characters already linked to the person get the `battlenet` proof; nothing changes when Blizzard lists none. Left: one real Battle.net sign-in by Kevin after the bot redeploy, then read its `bnet-forever-profile` log line (characters, matched, confirmed).

## In progress

- Built 28 December 2026 (branch `claude/open-raid-attendance`, Kevin: "nothing is posted in presence raid channel for officers", "can we keep track automatically?"): open raids record who came by themselves (the raid's own voice channel at two checks, and the addon's boss kills), and the list is posted once in the officers' raid attendance channel, 30 minutes after the raid ends or 4.5 hours after its start when nobody pressed End (`src/services/open-raid-attendance.ts`). No database change. Merge and bot redeploy wait for Kevin's OK.
- Built 24 December 2026 (branch `claude/weekly-bank-thanks`, Kevin's ask): the weekly recap card thanks the week's guild bank donors, and servers whose weekly report posts get no separate donor cards ([GUILD_BANK_LEDGER.md](GUILD_BANK_LEDGER.md)). Merge and bot redeploy wait for Kevin's OK.
- Merged 23 December 2026 (#1874); live after the next bot redeploy. Weekly recap card redesign (Kevin's pick "One card", 23 December 2026): the bilan-hebdo post is one picture (raid progress from the addons, figures with the change against last week, players, fastest clears in English, records, PvP, level 60s, guild log; zeros and empty parts hidden) and counts the guild's own runs only. Faint panel paintings come next: prompts in the owner's shared files (`panel-art-prompts.md`, six files for `site/card-art/weekly-recap/<key>.jpg`; the card skips a missing file). Merge and bot redeploy wait for Kevin's OK after the preview with the art. Preview: `npx tsx scripts/weekly-recap-preview.ts <dir>`.

- On main by 23 December 2026 (the live list in `src/services/finder-events.ts`, group cards #1872, the linked finder #1876), shipping with 10.3.0 and phone build 42. Live dungeon finder stage 1 (Kevin's go, 22 December 2026): phone and Discord go live. Design and scope: [plans/DUNGEON_FINDER_STAGE1.md](plans/DUNGEON_FINDER_STAGE1.md). Merge, bot deploy and phone 1.3.0 wait for Kevin's OK.

## Done 17 December 2026
- CurseForge pointer: already done on 15 December (#1696: `site/releases.json` points at the public 10.0.2 files 10305589/10305591; stale #1601 closed). Next pointer update comes with 10.1.0's CurseForge files once approved.
- Review of the 10.1 builds (#1731-#1739) on main: types, addon validator and the full test suite pass (only the `mobile/` files that need Expo packages fail in the cloud). One privacy fix: a shared `/guilded runs` or `/guilded profile` card no longer shows runs of a board-hidden character (#1749).

## Done 15 December 2026
- Dependabot: #1561 closed (electron 45.6.1 already on main, shipped in 10.0.2); #1562 closed (no merge base with main, and Reanimated 4.8.1 / Worklets 0.14.1 are outside Expo SDK 58's pins); `dependabot.yml` leaves those two to Expo upgrades (#1693).
- Website leftovers of the 10 December review (#1693): Quebec Gold sample cards as WebP; the bot-only TTFs no longer copied into the built site (the site already loads WOFF2 only). The French PoE2 page is not needed: the PoE2 page left the public site.
- Release signing for the installer and addon zips: already in place. Since 9.5.12 the signature in `site/releases.json` covers the installer (version, size, SHA-256) and every addon zip's SHA-256, and companions 9.6.0+ require it (`companion-app/release-signature.cjs`, `REQUIRE_RELEASE_SIGNATURE`). Authenticode signing of the .exe stays off (no paid certificate, owner decision).

## Done 8–14 December 2026
- Releases 9.6.3 to 10.0.0 published (details per version in CHANGELOG.md and `docs/V*_RELEASE_NOTES.md`); 10.0.1 published 14 December (#1681, #1683).
- Roadmap of 10 December: website and app review fixes (#1557), Trash Pull balance, shorter runs, loot, art, friends phase 1 (#1557, #1564, #1567, #1574), raid speed scoring (#1564), French g/s/c (#1557), raid core "Pull Before Ready" with the standard 4-channel layout (#1567, #1611), linked accounts audit (report in the project files).
- Roadmap of 12 December: phone app 1.2.0 raids like the Discord post, Tools grid, polish (#1645, #1650), how-to video, marketing plan (#1647, then moved to Kevin's "Marketing Team" project), crafting orders like Dragonflight (#1648).
- Role grades and role boards (#1664, #1669, #1671); "Get your guild on this board" and `?ref=` tags (#1666); calendar sign-ups both ways (#1670, #1672, #1675, #1679).

## Done 10 December 2026
- Raid-night boss approvals, second pass (10 Dec, about 15:30 UTC): nothing approved, nothing held. The production database has no raid kill at all (0 `RaidKill` rows, 0 unknown bosses, 0 `RaidBossKnown` rows), so no member upload has stored a kill since raids opened 9 Dec 23:00 UTC. Worth checking: whether raiders' addons record kills (`/guilded raidprogress`) and their companions upload them, or whether uploads are refused (`unknown-boss`, `not-guild-raid`, `no-known-member`). Approve with `/guilded-raidkills unknown` then `approve` once kills arrive.

## Done 7 December 2026
- Published 9.6.1 (bot 173f45fc, 00:3x UTC) and 9.6.2 (GitHub v9.6.2, about 13:40 UTC, site #1507). CurseForge 9.6.1 pointers #1504.
- Bot deploys: a12acbc3 (15:06), 0daa3942 (15:54), 7b68d820 (16:25), 0251547d (16:36), c9b3dab1 (17:32), each with a dump in `~/guilded-recovery/`.
- Merged: #1494-#1520 (Trash Pull phases 1-2, campaign, co-op, raids, art and music; phone 0.11.0 and 0.12.0; GoldCandle rename and Discord alerts; ad-free via Google Play; open raids; points rebalance; linked sign-ins; Settings tabs; stream announcements; 9.6.2 companion Store update fix).
- Phone 0.11.0 live on Play; 0.12.0 in production review. Trash Pull 0.2.0 in closed-test review.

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
