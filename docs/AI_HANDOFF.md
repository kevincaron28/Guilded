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

Updated 5 December 2026 (05:00 UTC) by the coordinator session, so work can resume if a session stops or hits a limit. Top first. Details are in `docs/plans/AUDIT_2026-12-03_*.md` (merged in #1390).

**Before 9 December (Season 2 and raid launch)**
- All 3 December audit items are merged and the bot parts are live (see Done below). The addon parts (#1398 French in tu, smaller standalone locales) ship with the next addon release, which needs Kevin's OK.

**Owner steps (Kevin)**
- Raid night 9 December: `/guilded-raidkills approve` for each boss.
- 2FA on every account, key rotation, Play app signing fingerprint (AUDIT_2026-12-03_OPS_SECURITY.md).
- In-game checks owed for 9.5.9 to 9.5.13 (see each `docs/V9_5_*_RELEASE_ACCEPTANCE.md`).

**Release follow-ups**
- Store: submit 9.5.13.0 (package in `Desktopguilded-store-9.5.13`) once Submission 28 clears certification.
- CurseForge: after approval, open the pointer PRs: 9.5.12 files 10038837/10038838, 9.5.13 files 10045407/10045408/10045409, Guilded Duels 10041973.
- Old bot VM 168.138.70.194: delete after 11 December (Guilded-A1 at 148.116.77.196 has been live since 4 December; guildedqc.duckdns.org already points at it).

**Phone app and later**
- Phone app: the audit fixes (#1396) are merged; they reach players with the next Play build (the Play update session, supporter + raid alerts, is kept open).
- Doc sizes (CLAUDE.md is long).

**Revenue dashboard** (owner's private artifact; not in this repo)
- Daily task `revenue-limits-refresh` (9:35 local) runs `~/.guilded-stats/refresh-limits.mjs` and reads AdMob, AdSense and CurseForge in Chrome.
- In progress 5 December: read earnings through the AdMob and AdSense reporting APIs (Google Cloud OAuth desktop client, read-only scopes, token kept in `~/.guilded-stats`). Kevin gives consent once. CurseForge has no API and stays a page read.

**Other projects** (each has its own kept session): Goblin Ledger polish, Cardstead polish, kcaron.top polish, Guilded Duels standalone addon, raid boards per raid, Guilded Clash (on hold until the phone app ships).

## In progress

_Empty. Format: item id, PR link, who._

## Done 5 December 2026 (night)
- Bot live a320a833: audit web/ops batch (#1392) and the foreign-roster guard (#1393); 159 roster rows, 275 events and 158 unclaimed names from another in-game guild removed from Québec Gold (CSV backups in `backups/cleanup-2026-12-05/`, git-ignored).
- Season 2 activated: Season 1 ends and Season 2 starts 9 December 2026 23:00 UTC (15:00 Pacific), evidence current-v1, scoring v2 with boss scoring, 33 targets from Season 1 times.
- R2 `guilded-downloads`: 30 old versioned installers (9.0.9 to 9.5.10) deleted; 9.5.11-9.5.13, the latest Setup.exe and the APKs kept. Old versions redirect to their GitHub release asset.
- Audit fixes merged: #1395 (records need a scoring full clear, dungeon names from ids on guild pages, no internal realm ids), #1396 (phone help-call channel, pull-to-refresh, tappable raid rows; migration `20270404090000_mobile_help_channel`), #1397 (`deploy/update.sh` waits for green CI and dumps the database before the switch; streamed off-site dumps; watchdog; Dependabot for `mobile/`), #1398 (addon French in tu, standalone locales trimmed; not released yet).
- Bot live 170173dd (5 December 04:43 UTC, about 17 s downtime) through the new gated deploy: CI checked, dump in `~/guilded-recovery/2026-12-05T04-43-12-463Z`, migration applied.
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
