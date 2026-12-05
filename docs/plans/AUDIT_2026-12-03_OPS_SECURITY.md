# Audit track 7: operations and security (3 December 2026)

Read-only. Checked: the Guilded checkout (`main` at c0f8a28c and the working tree), `origin/main` of Trading-Wow for the
collector units, session notes on the owner's PC (file names and notes only, no secret file opened), the public GitHub
API, `npm audit`, and public requests to guildedwow.com. No SSH, no production database, no dashboards.

Marks: **High** = seen in code or measured. **Medium** = inferred, or from session notes. "Unknown" = needs a sign-in or SSH.

## Status, 4 December 2026 (branch `claude/audit-ops`)

Done in code, installed by the next deploy: `deploy/update.sh` refuses a commit without a green "Guilded quality" run and
dumps the database before it stops the bot, with `--skip-ci-check` / `--skip-backup` overrides (W2, W5, Medium 1);
pre-deploy dumps keep the newest 5 (the old server held 7.2 GB of them); the nightly off-site dump and the restore test
stream through the encryption instead of writing a plain copy (W4); a watchdog timer on the bot server alerts on a hung
bot, low disk or memory, a stale nightly backup and failed units (W1, W6, Medium 4 for the bot server); Dependabot covers
`/mobile` and `.env.example` lists `GUILDED_ORIGIN_TOKEN` (W9, W3). Still owner steps: branch protection, 2FA and token
scopes, R2 key rotation and bucket lock, key copies in a password manager, the Oracle SSH rule, the desktop shortcut,
Play signing, and a watchdog on the database VM (Medium 4 there).

5 December 2026 (branch `claude/audit-ops-december`): the "December" code items. `docs/IF_KEV_IS_AWAY.md` (runbook),
`deploy/db-vm/setup-db-vm.sh` (rebuilds the database VM, W10, with the watchdog for it), `scripts/release/` (release
steps with dry-run defaults, W11), a daily report line from each watchdog with Worker and R2 figures (Medium 4), and the
Electron download cache in CI (#9). Still owner steps: installing the watchdog on the live database VM, the read-only
Cloudflare token, and a second trusted person with recovery access.

## 1. What exists today

| Area | Today | Where |
|---|---|---|
| Hosting | Bot, companion API and web pages in one process on a 1 GB Oracle VM; PostgreSQL 18 and the Goblin Ledger collector on a second 1 GB VM in the same tenancy; website on a Cloudflare Worker (free plan) | `deploy/guilded.service`, `wrangler.jsonc` |
| Deploy | CI builds a checksummed bot package per `main` commit; `update.sh` prepares beside the running bot, swaps, health-checks, keeps 3 old trees; memory-capped fallback build; manual recovery script | `deploy/update.sh`, `deploy/application-update.sh`, `deploy/recover-application.sh`, `.github/workflows/bot-build.yml` |
| Backups | In-app daily gzip JSON on the bot server (14 kept); nightly encrypted `pg_dump` to private R2 (14 daily, 6 monthly); monthly restore test; hand-run pre-deploy backup from the owner's PC | `src/services/backup.ts`, `scripts/offsite-backup.mjs`, `deploy/offsite-backup/*` |
| Monitoring | Cron on the DB VM every 10 min with a Discord webhook (installed 2 December per session notes); GitHub `uptime.yml` as second check; `/health` now checks the database; errors go to an error-log channel | `deploy/uptime-monitor/*`, `src/companion-api.ts:914-918` |
| CI | Type check, build, tests, lint, addon validator, PostgreSQL integration and restore rehearsal, production-only `npm audit`, packaged companion self-test, mobile checks, visual tests; actions pinned by commit | `.github/workflows/quality.yml`, `visual.yml` |
| Secrets | Server `.env.local` mode 600; `.gitignore` covers env, Firebase and backups; Caddy strips credentials from logs; backup encryption holds public keys only on the server | `.gitignore`, `deploy/Caddyfile`, `docs/OFFSITE_BACKUPS.md` |
| Dependencies | Weekly Dependabot for `/`, `/companion-app`, GitHub Actions | `.github/dependabot.yml` |

Measured on 3 December, 11:12 UTC: `/health` answers 200 with `"database":"ok"` and `"commands":"ok"`, version 9.5.9.
A pattern scan of the tree for token and key shapes found only a test fixture; the history commits the same scan
flagged touch only that fixture. This was a pattern scan, not a full secret scanner.

Strengths worth keeping: the deploy never stops the bot before a prepared copy exists; backup encryption is well
designed; the collector unit has its own memory budget and `OOMScoreAdjust=800`; `npm audit --omit=dev` is clean at the root.

### Re-check of the 2 December findings (`AUDIT_2026-12-02_WEB_OPS.md`)

| # | Finding | Status | Evidence on 3 December |
|---|---|---|---|
| 1 | Uptime check runs a few times a day | **Fixed, with a gap** (Medium) | #1333 merged; monitor installed per session notes, not verified on the server. The GitHub check is still about 2.6 runs a day (one 26 h gap, 2 to 3 December). See W1 |
| 2 | Unsigned auto-update, `main` unprotected | **Open** (High) | `GET /branches/main`: `protected: false`; rulesets `[]`; `CSC_IDENTITY_AUTO_DISCOVERY: 'false'` |
| 3 | Worker free plan near its limit | **Mostly addressed, not measured** | #1335 merged, `docs/WORKER_QUOTA.md` estimates 25,000-30,000 a day. Still no `observability` block in `wrangler.jsonc`; today's count unknown |
| 4 | One person, one PC | **Open** | See W3 |
| 5 | Restore never proven; key copy and R2 rotation | **Open** (Medium) | Notes: monthly test is checksum only; no record of a hand restore or of the rotation. A recovery private key is on the PC; a second copy is unknown |
| 6 | A commit that fails CI can be deployed | **Open** (High) | `update.sh` has no CI check; `bot-build.yml` does not depend on `quality.yml`; `main` was red on d7487c58 (2 December) |
| 7 | Phone app: Play documents, consent age, web consent, OTA signing | **Store forms fixed** per the 2 December summary; consent and OTA points not re-checked here (track 6) | |
| 8 | Stale public pointers | **Half fixed** (High) | Live `releases.json`: Android now links to the Play production listing. `microsoftStore` still 9.4.1, `verifiedAt` 17-18 November |
| 9 | CI fails for outside reasons | **Partly open** | Expo drift fixed (#1339) but will recur at the next Expo patch; no download cache or retry in `windows-package`. Last 30 runs: 6 failures |
| 10 | Docs grown past use | **Open** | `CLAUDE.md` 55 KB, `ROADMAP.md` 135 KB; "Current stage — 24 November" |

Two related bot-audit items: **failures hard to see** is fixed by #1333 (follow-up still open: error reports cannot be
saved while the database is down), and **raid kill forgery** is fixed by #1332.

## 2. Weaknesses, ranked by harm and effort

| Rank | Weakness | Harm | Effort | Sure |
|---|---|---|---|---|
| W1 | The main uptime monitor runs on the database VM | High | S | High |
| W2 | Code reaches production with no gate: unprotected `main`, public repo, auto-pull on the DB VM | Very high | S | High |
| W3 | Recovery depends on one PC: keys, backup scripts, server settings | Very high | M | High / Medium |
| W4 | No database restore has been proven, and the off-site copies can be deleted from the server | Very high | S | Medium |
| W5 | A deploy migrates the database without its own backup or CI check | High | S | High |
| W6 | Silent failures: no "it did not run" alert | High | S | High |
| W7 | Oracle Always Free: one tenancy, idle reclaim, both VMs 1 GB | Very high | S-M | Medium |
| W8 | The server's address is in the public repo; SSH exposure unknown | Medium | S | High / Unknown |
| W9 | Dependency coverage has holes | Medium | S | High |
| W10 | The database server is not described in the repo | Medium | M | Medium |
| W11 | Release process and docs are heavy and partly stale | Medium | M | High |

**W1. Monitor placement.** `docs/UPTIME_MONITOR.md` puts the cron on "Guilded-DB". If that VM dies, is reclaimed or
runs out of memory badly, the database and the main alarm go down together. Only GitHub's check is left, and its recent
runs are 7 to 26 hours apart. The Goblin collector's memory trouble is on that same VM.

**W2. No gate to production.**
- `main` has no protection and no ruleset; Trading-Wow `main` is also `protected: false`.
- `deploy/collector/run.sh` (Trading-Wow) does `git fetch` + `git reset --hard FETCH_HEAD` every run: a push to that
  `main` runs on the Guilded database VM within 30 minutes. The unit is unprivileged and sandboxed, but it shares the
  machine and its network with PostgreSQL.
- The website publishes on merge; members' companions install an unsigned installer whose checksum comes from that
  website (`companion-app/update-check.cjs`).
- One GitHub account or token is therefore enough to reach members' PCs, the website, and the next bot deploy.
- GitHub 2FA, token scopes and secret scanning settings: unknown.

**W3. One PC.**
- The Oracle SSH key (`~/.ssh/guilded_oracle`), `recovery.private.pem` (in Documents) and the CurseForge and Store
  identities live on the owner's PC. I found no record of a second copy.
- `backups/release-7.5.0/preflight.mjs` and `publish-release.mjs` are gitignored (`git ls-files backups` is empty).
- Nightly off-site backup holds the database only. Not in it: `/opt/guilded/.env.local`, `/etc/guilded-backup.env`,
  the extra Caddy site and origin snippets, `/etc/guilded-uptime.env`, `collector.env`. No inventory of these exists;
  `.env.example` does not list `GUILDED_ORIGIN_TOKEN`.
- Loose helper files on the Desktop and Documents (`paste-keys.ps1`, `setup-signing-secrets.ps1`, `secret.txt`; not
  opened) suggest secrets are handled by hand. The owner should check `secret.txt` and move anything real to a
  password manager.
- `start-bot.bat` (`npm.cmd run start:local` in a restart loop) and a "Start Quebec Gold Bot" desktop shortcut
  can start a second bot with a live token if the PC's `.env.local` holds it. `CLAUDE.md` says never to do that.

**W4. Restore and backup safety.**
- `scripts/offsite-backup.mjs:123-125`: without the restore-test private key the monthly test reports "not restored".
  Session notes of 24 November say no key is installed. CI rehearses a restore on test data only.
- The in-app JSON copy has no loader that I could find (`src/services/backup.ts` only writes).
- The bot server's R2 token has object write and delete; `docs/OFFSITE_BACKUPS.md` says a bucket lock is "not needed".
  Anyone with root there can destroy every off-site copy.
- Session notes say R2 keys were posted publicly and set on **both** servers. Rotation is not recorded. Confirm that
  the DB VM's collector key cannot reach `guilded-backups`.
- Up to 24 h of data can be lost (nightly dump, one database).

**W5. Deploy safety.**
- `deploy/update.sh:121-126` stops, swaps and lets the start step migrate (`scripts/db-update-start.mjs`). No dump is
  taken; `docs/CI_RELEASE_DEPLOY.md` leaves it to the person. The hand-run preflight failed unnoticed for many deploys
  until 21 November (session notes).
- If the prebuilt package is missing (for example because the build failed), `update.sh:93-101` falls back to building
  on the 1 GB server, the path that froze it on 7 November.
- A failed health check prints instructions and exits; there is no automatic return to the previous tree
  (`update.sh:239-250`). Migrations make an automatic rollback unsafe, so a backup matters more.

**W6. Nothing notices a job that does not run.** The nightly backup and the restore test report only when the script
runs (`offsite-backup.mjs:166,172`). A disabled timer, full disk or dead VM is silent. I found no disk, memory or
"last backup age" check for either VM. Error reports cannot be stored during a database outage.

**W7. Oracle.** Oracle may reclaim Always Free instances it judges idle
([Always Free resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm)). Pay As You Go was
postponed on 23 November and the replacement A1 machine was never available (`ROADMAP.md:30`). The bot, database,
monitor and Goblin collector all sit in one account. On the DB VM, the collector may take up to 650 MB of 1 GB
(`goblin-collector.service`); the fix for its failures is tracked separately.

**W8. Public address.** The server's public IP is on `main` in `redeploy-oracle.bat:46`,
`scripts/backup-oracle-offsite.mjs:26,38`, `docs/SITE_RELIABILITY_2026-10-29.md:36` and one archived doc, although
`docs/UPTIME_MONITOR.md` says the addresses are not written in the repository. Whether SSH is limited to the owner's
address, and password sign-in off, is unknown: check the Oracle security list.

**W9. Dependencies.**
- `.github/dependabot.yml` has no `/mobile` entry.
- `electron` is a **devDependency** of `companion-app`, so the blocking gate (`npm audit --omit=dev`) never checks the
  runtime that ships to members. `tsx` and `prisma` are devDependencies that run in production
  (`package.json:14`), outside the root gate too.
- `npm audit` today: root 3 high (`wrangler`, `miniflare`, `ws`, dev side); companion-app 1 critical, 1 high,
  6 moderate (packaging tools); mobile 1 critical, 1 moderate, 1 low. None of these block CI.
- Open PRs, both mergeable with all checks green: **#1344** (six dev updates including wrangler and vitest; safe to
  merge) and **#1343** (Electron 45.4.1 → 45.5.0; merge after 9.5.10 is published, or knowingly include it in 9.5.10
  and re-run the install test, PR #1342).
- No Node, PostgreSQL or Ubuntu patch routine is written down for either VM.

**W10. Database VM.** `setup-server.sh` builds the bot server only. Nothing in `deploy/` or the docs records the
PostgreSQL install, access rules, TLS, firewall, automatic security updates or the local dump schedule mentioned in
`docs/OFFSITE_BACKUPS.md`. Rebuilding it after a loss would be from memory.

**W11. Process weight.** A version bump touches about 13 files; `tests/current-version-docs.test.ts` forces the history
in `CLAUDE.md` to grow. `docs/DEPLOY_ORACLE.md:6-7,133` still sends updates to the 5.0 handoff. 247 Markdown files sit
directly in `docs/`, many of them per-release records.

## 3. Good practice (the "competitors" for operations)

| Practice | What good small self-hosted projects do | Where Guilded stands |
|---|---|---|
| Outside monitoring | A checker in another provider ([UptimeRobot](https://uptimerobot.com/pricing/), 5-minute free checks; check its terms) | Same tenancy, on the DB machine |
| Dead man's switch | Each cron job pings a service that alerts on silence ([Healthchecks.io](https://healthchecks.io/)) | None |
| Protected main | Required checks and no force push ([GitHub protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)) | None |
| Build provenance and signing | [GitHub artifact attestations](https://docs.github.com/en/actions/security-for-github-actions/using-artifact-attestations/using-artifact-attestations-to-establish-provenance-for-builds); Windows [code signing](https://www.electronjs.org/docs/latest/tutorial/code-signing) | Checksum only, unsigned |
| Immutable backups | Object lock on the backup bucket ([R2 bucket locks](https://developers.cloudflare.com/r2/buckets/bucket-locks/)) | Not used |
| Restore drills | A real restore on a schedule, with a timed recovery target | Checksum only on production data |
| Point-in-time recovery | WAL archiving ([PostgreSQL docs](https://www.postgresql.org/docs/18/continuous-archiving.html)) | Nightly dumps |

What Guilded already does better than most hobby bots: staged deploys with memory limits, tested deploy scripts
(`tests/deploy-*.test.ts`), encrypted off-site backups with public keys only on the server, pinned actions, a database
check in `/health`, and a compatibility guard for old clients.

Only the Oracle page and UptimeRobot's pricing page were checked by search today; the other links are standard
documentation pages that I did not open.

## 4. Improvements proposed

### Small (before 9 December; each under about an hour)
1. Protect `main` on both repos (require `Guilded quality`, block force push) and confirm 2FA and token scopes: closes the easiest path to members' PCs and both VMs.
2. Add a second monitor outside Oracle: the DB VM cannot report its own death.
3. Restore one real dump by hand and time it: until then the backups are a hope.
4. Rotate the R2 keys, limit each token to one bucket, add a bucket lock of 14 days or more (then check pruning still behaves): a server break-in cannot erase the backups.
5. Put copies of the SSH key, recovery private key and a list of server settings in a password manager plus one offline copy: survives losing the PC.
6. Add a ping to a dead man's switch at the end of the backup and restore-test jobs: silence becomes an alert.
7. Check today's Worker request count and add the `observability` block: launch traffic is the unknown.
8. Raid night freeze: no deploys or collector code changes from 8 to 10 December except fixes: fewer moving parts at launch.
9. Merge #1344; handle #1343 with 9.5.10: keeps the queue empty without changing a release by accident.
10. Check the Oracle SSH rule and password sign-in: the address is public.
11. Remove or rename the "Start Quebec Gold Bot" shortcut: prevents a double bot.

### Medium (December)
1. `update.sh` takes a database dump before a change in migrations, and refuses a commit without a green quality run: safety no longer depends on memory.
2. Move `preflight.mjs` and the release steps into `scripts/` (no secrets), with one release script: anyone with access can release.
3. A one-page "if Kev is away" runbook and a second trusted person with Oracle and Cloudflare recovery access: removes the single point of failure.
4. Daily health report from each VM (disk, free memory, last backup age, failed units) to the error channel: sees trouble before the outage.
5. `deploy/setup-database.sh` and a short DB VM document, including patching: the database server can be rebuilt.
6. Add `/mobile` to Dependabot; gate on Electron advisories separately; list runtime tools as dependencies: the audit covers what runs.
7. Decide Oracle Pay As You Go with a budget alert: lowers reclaim and capacity risk.
8. Replace the IP address in tracked files with an SSH host alias: less to target (history keeps the old value).
9. Cache and retry Electron downloads in CI: fewer false reds.
10. Move release history out of `CLAUDE.md` after loosening the version-docs test: cheaper, safer agent sessions.

### Large (Q1 2027)
1. Sign the installer, or sign the update feed with an offline key: a stolen account can no longer push code to members.
2. WAL archiving to R2 for point-in-time recovery: minutes of loss instead of a day.
3. Move the Goblin collector off the database VM (or a larger A1 / paid VM): one project cannot starve the other's database.
4. A rehearsed full rebuild on a fresh VM from backups and the repo, once: measures the real recovery time.

## Decisions for the owner
- Branch protection now (it adds a pull request check wait to every merge).
- Pay As You Go or stay on Always Free.
- Who the second person is.
- Spend on code signing in 2027.
