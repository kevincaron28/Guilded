# Guilded system audit: combined ranking (2 December 2026)

This file merges three read-only audits: [bot and data](AUDIT_2026-12-02_BOT.md),
[addon, companion and sync](AUDIT_2026-12-02_CLIENT.md), and [website, Worker, phone and operations](AUDIT_2026-12-02_WEB_OPS.md).
The details and `file:line` evidence are in each report. Nothing has been fixed yet.

The ranking weighs harm to members and data, and the 9 December raid and Season 2 launch, against effort.

## Fix before 9 December (raid launch)

| # | Weakness | Area | Effort | Fix |
|---|---|---|---|---|
| 1 | Anyone can post fake raid boss kills for any guild, without signing in | bot | S-M | Require roster or linked names; keep device-only kills off public boards; check the opening date and the boss list; add a void action |
| 2 | The Worker free plan was 90 % used on 24 Nov (100,000 requests a day); past the limit, the site, sync and sign-in stop until the daily reset | ops | S | Check today's count; take static pages out of `run_worker_first`; decide on the US$5 plan |
| 3 | The uptime check really runs 1 to 5 times a day, not every 10 minutes | ops | S | Add an outside free pinger and keep the workflow as a second check |
| 4 | A refused part of a split upload still shows "synced", and its runs are marked as sent (reproduced) | client | S | Return per-part results; mark only accepted rows; show "needs attention" |
| 5 | Failures are hard to see: logs hashed, companion API 5xx not alerted, `/health` ignores the database | bot | S-M | Keep redacted text; report 5xx; add a database check to `/health` |

## Security and trust (next)

| # | Weakness | Area | Effort | Fix |
|---|---|---|---|---|
| 6 | The companion's silent self-update installs an unsigned installer whose checksum comes from the same feed, and `main` is unprotected | client + ops | S to protect `main`, M to sign | Branch protection, 2FA and token-scope check now; sign the feed or the installer next |
| 7 | Any paired member (not only officers) can rewrite the roster, which can strip Discord roles | bot | M | Departures, new entries and rank changes from officers only; refuse large shrinks |
| 8 | Any paired member can forge guild bank lines and donor cards | bot | M | Officer or chosen-rank gate, or a second witness; show who reported it |
| 9 | Unsigned devices can record fake duels on the global ladder | bot | M | Require challenge and chain for device reports; hold new devices; add an exclude command |
| 10 | Rate limits count a full IPv6 address, not the /64 | bot | S | Use the existing `networkKey()` everywhere |
| 11 | A commit that fails CI can still be deployed | ops | S | Required checks on `main`; `update.sh` refuses a commit without a green run |

## Reliability and data safety

| # | Weakness | Area | Effort | Fix |
|---|---|---|---|---|
| 12 | Backups: one database server, a restore never proven on real data, deploys migrate without their own backup step | bot + ops | S-M | One real restore test; a backup inside `update.sh`; an alert when no nightly backup arrives |
| 13 | The companion's rollback does not cover a first update and needs four failed starts | client | S-M | Keep the current installer from the start; roll back sooner |
| 14 | Refused addon messages are dropped silently, and a call for help still says "sent" | client | S | Retry interactive messages; report the real result |
| 15 | All dungeon traffic counts as "high value" and some chat skips the send budget, which may feed the 9.5.9 flood | client | S | Mark only receipts as high value; route chat through `comm.chat` |
| 16 | A backup code can be built that restore then refuses (4,000,000-character limit) | client | S | Leave `dungeonBoard` out; check the size when building |
| 17 | Two bids at the same moment can both pass, and a late bid can be accepted | bot | S | Lock the auction row in `placeBid` and `closeAuction` |
| 18 | Upload processing and memory grow with history (560 MB heap; the backup loads whole tables) | bot | M | Page the backup; prune old rows; load history once per import |
| 19 | Release, deploy and recovery depend on one person and one PC | ops | M | Scripts into `scripts/`, one release script, a second-person runbook |

## Polish and upkeep

| # | Weakness | Area | Effort |
|---|---|---|---|
| 20 | The website offers Android preview 0.2.0 while the app is 0.8.0 | ops | S |
| 21 | CI fails often for outside reasons (Windows downloads, `expo install --check`, visual baselines) | ops | S |
| 22 | The companion parses the saved file on the main thread (about a 0.6 s freeze per 4 MB) | client | M |
| 23 | The compatibility guard misses tightened limits; long upload lists reject the whole upload | client | S-M |
| 24 | Saved data and addon backups grow without limit in several places | client | S-M |
| 25 | `engine.mjs` is very large, with three near-copies of the upload path | client | L |
| 26 | `CLAUDE.md` and `ROADMAP.md` are too long and partly stale | ops | S |

Already handled since the audits ran: the phone app 0.8.0 store documents and Data safety were updated in Play on 2 Dec (web-ops #7).
