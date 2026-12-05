# If Kev is away: keeping Guilded running

For a trusted person who has been given access (ops audit of 3 December 2026, W3). It says where everything runs, how
to see whether it is healthy, and how to deploy, roll back and restore. It names **where** each secret lives, never a
value. If you were not given a key or a sign-in listed here, you cannot do that step: wait for Kev rather than work
around it.

**Two rules that matter more than anything below**

1. **Never start a second bot.** Not on your PC (`npm run dev`, `start-bot.bat`, the "Start Quebec Gold Bot" shortcut),
   not on another server. Two processes with one Discord token answer every command twice and fight over the database.
2. **Raid launch freeze: 8 to 10 December 2026.** No deploys or server changes then, except a fix for something broken.

## Where things run

| What | Where | Reached how |
|---|---|---|
| The bot, the companion API, the bot's web pages | Oracle Cloud, "Guilded-A1" (Always Free A1, aarch64, 2 OCPU, 12 GB), Ubuntu 24.04, public `148.116.77.196`, private `10.0.0.228`. Code in `/opt/guilded`, git clone in `~/guilded`, service `guilded.service`, Caddy in front | `ssh -i ~/.ssh/guilded_oracle ubuntu@148.116.77.196` (the address is also in `deploy/bot-server.txt`) |
| The database | Oracle Cloud, "Guilded-DB" (Always Free micro, 1 GB, x86_64), private `10.0.0.145` only, PostgreSQL 18, database and role `guilded` | through the bot server: `ssh -J ubuntu@148.116.77.196 ubuntu@10.0.0.145` (or the `guilded-db` alias in [UPTIME_MONITOR.md](UPTIME_MONITOR.md#2-copy-the-files-owners-pc)) |
| Also on Guilded-DB | the uptime monitor (cron, every 10 min), the Goblin Ledger collector (`goblin-collector.timer`, :30 and :45) | |
| The website guildedwow.com | Cloudflare Worker `guilded-wow` (free plan), static files from `site/`; it forwards the API and the bot's pages to `bot.kcaron.top` | Cloudflare dashboard. It publishes by itself when a PR is merged to `main` |
| Installer downloads | the bot server's `/var/lib/guilded/downloads` and the R2 bucket `guilded-downloads` (`https://dl.kcaron.top`) | |
| Off-site backups | R2 bucket `guilded-backups` (encrypted nightly dumps, 14 daily + 6 monthly) | |
| Old bot server (rollback only, until 11 December 2026) | `168.138.70.194`, bot disabled, Caddy forwards to the A1 server | [BOT_MOVE_A1_2026-12-04.md](plans/BOT_MOVE_A1_2026-12-04.md) |
| Region | `ca-montreal-1`, VCN `vcn-guilded-disc`, subnet `10.0.0.0/24` | |

Hostnames: `bot.kcaron.top` (Cloudflare DNS, "DNS only") and `guildedqc.duckdns.org` (DuckDNS, older companions) both
point at `148.116.77.196`.

## Is it healthy?

From anywhere:

```powershell
curl.exe -s https://guildedwow.com/health
```

Good: `"ok":true`, `"database":"ok"`, `"commands":"ok"`; `backupAt` under 30 hours old.

Alerts reach a Discord channel through three monitors ([UPTIME_MONITOR.md](UPTIME_MONITOR.md)): the uptime cron on
Guilded-DB, the GitHub workflow `uptime.yml`, and the watchdog on each server (bot, disk, memory, last backup, failed
units, PostgreSQL on Guilded-DB). Each watchdog also posts **one report line a day** (after 07:00 UTC): uptime, disk,
memory, last backup, last restore test, and on the bot server yesterday's Worker requests and the R2 storage. A line that
starts with ⚠️ means a free-plan limit is at 80 % or more ([WORKER_QUOTA.md](WORKER_QUOTA.md)).

On the bot server:

```bash
systemctl status guilded --no-pager          # active (running)
curl -s http://127.0.0.1:8787/health          # the same answer without the Worker
sudo journalctl -u guilded -n 100 --no-pager  # the bot's log
sudo journalctl -t guilded-watchdog -n 20     # what the watchdog saw
systemctl list-timers --no-pager 'guilded*'
df -h /; free -m
```

On Guilded-DB:

```bash
pg_isready; systemctl status postgresql@18-main --no-pager
sudo journalctl -u goblin-collector -n 40 --no-pager   # look for "published prices", "indexes failed", "recaps failed"
df -h /; free -m
```

"database unavailable" in an alert means the bot answers but PostgreSQL does not: look at Guilded-DB before restarting
the bot. A bot that exits is restarted by systemd by itself (`Restart=always`).

## Deploy

Only commits on `main` are deployed, and only after their "Guilded quality" CI run is green.

From Kev's PC (or any PC with the SSH key), in a clean checkout of `main`: run `redeploy-oracle.bat`. It is the same as:

```bash
ssh -i ~/.ssh/guilded_oracle ubuntu@148.116.77.196 "cd ~/guilded && sudo bash deploy/update.sh"
```

[`deploy/update.sh`](../deploy/update.sh) pulls `main`, **waits for green CI**, prepares the new version beside the
running one, **dumps the database** to `~/guilded-recovery/<UTC time>/database.dump` (newest 5 kept), then stops,
swaps, starts and checks `/health`. Downtime is about 15 to 30 seconds. If a gate fails it stops before touching the bot.
`--skip-ci-check` and `--skip-backup` exist for emergencies only and print a loud warning.

The website needs no deploy: merging to `main` publishes it. Never run `wrangler deploy` or `wrangler pages` from the
repository (on 23 November 2026 that took over guilded.kcaron.top for 1 h 40).

## Roll back

**The code** (the last deploy broke something, the database is fine). The deploy keeps the 3 previous trees:

```bash
ls -dt /opt/guilded.previous.*                       # newest first
sudo systemctl stop guilded
sudo bash ~/guilded/deploy/recover-application.sh /opt/guilded.previous.XXXXXXXX
sudo systemctl start guilded && sleep 20 && curl -s http://127.0.0.1:8787/health
```

Migrations are additive, so older code normally runs on the newer schema. If it does not, roll back the database too.

**The database** to the moment before the last deploy (loses everything written since: only for a migration that
damaged data). The dump is on the bot server; restore it into a new database on Guilded-DB, then swap names:

```bash
# On your PC (Git Bash), with the guilded-bot and guilded-db aliases. The dump never lands on the PC.
STAMP=2026-12-05T04-40-00-000Z    # the folder name: ssh guilded-bot 'sudo ls ~/guilded-recovery'
ssh guilded-db 'sudo install -d -m 700 -o postgres -g postgres /var/tmp/guilded-rollback'
ssh guilded-bot "sudo cat /home/ubuntu/guilded-recovery/$STAMP/database.dump" | ssh guilded-db "sudo -u postgres sh -c 'umask 077; cat > /var/tmp/guilded-rollback/db.dump'"
ssh guilded-db 'sudo -u postgres createdb -O guilded guilded_restore && sudo -u postgres pg_restore --exit-on-error --no-owner --no-privileges --role=guilded -d guilded_restore /var/tmp/guilded-rollback/db.dump'
# Swap: the bot is stopped for this, and its DATABASE_URL keeps naming "guilded".
ssh guilded-bot 'sudo systemctl stop guilded'
ssh guilded-db "sudo -u postgres psql -c 'alter database guilded rename to guilded_before_rollback' -c 'alter database guilded_restore rename to guilded'"
ssh guilded-bot 'sudo systemctl start guilded'
ssh guilded-db 'sudo rm -rf /var/tmp/guilded-rollback'
```

Keep `guilded_before_rollback` until Kev has looked at it. Roll back the code first if the dump is older than the
running code's migrations.

## Restore after losing a server

- **The database server is gone:** create a VM in the same VCN with private address `10.0.0.145`, allow TCP 5432 from
  `10.0.0.0/24` in the subnet's security list, clone this repository on it and run
  [`deploy/db-vm/setup-db-vm.sh`](../deploy/db-vm/setup-db-vm.sh) (dry run first, then `--apply`), with
  `--password-file` holding the password from the bot's `DATABASE_URL` and `--restore` with the newest dump:
  the nightly one on the bot server (`/var/backups/guilded-db/guilded-*.dump`) or the off-site one, decrypted with the
  recovery key ([OFFSITE_BACKUPS.md](OFFSITE_BACKUPS.md#restoring-after-a-disaster-new-database-vm-or-tenancy)).
  The timed restore drill and its commands: [RESTORE_DRILL.md](RESTORE_DRILL.md) (12 s for `pg_restore` on 3 December 2026).
- **The bot server is gone:** [DEPLOY_ORACLE.md](DEPLOY_ORACLE.md) and `deploy/setup-server.sh` build a new one; the move
  to A1 ([BOT_MOVE_A1_2026-12-04.md](plans/BOT_MOVE_A1_2026-12-04.md)) lists every file to bring back. Then point
  `bot.kcaron.top` (Cloudflare) and `guildedqc.duckdns.org` (DuckDNS) at the new address and update `deploy/bot-server.txt`.
- **The Oracle account is gone:** everything above, in another account or provider, from the off-site R2 dump. Plan on
  hours, not minutes.

## Secrets: where each one lives (never their values)

None of these is in git or in any backup. Copies belong in Kev's password manager plus one offline copy.

| Secret | Lives in | Used by |
|---|---|---|
| Discord bot token, `DATABASE_URL` (holds the DB password), OAuth and session secrets, `GUILDED_ORIGIN_TOKEN`, Battle.net, WCL, AI keys | `/opt/guilded/.env.local` on the bot server (mode 600; key names in `.env.example`) | the bot |
| R2 credentials for backups | `/etc/guilded-backup.env` on the bot server | nightly off-site backup, monthly restore test |
| Backup encryption public keys; optional restore-test private key | `/etc/guilded-backup/*.pem` on the bot server | the same |
| Backup **recovery private key** | Kev's PC, `Documents\guilded-backup-keys\recovery.private.pem` | decrypting an off-site dump |
| Database password for the nightly local dump | `/root/guilded-db-pass` on the bot server (cron `/etc/cron.d/guilded-db-backup`) | `/root/guilded-db-backup.sh` |
| Origin header shared with the website Worker | `/etc/caddy/guilded-origin.caddy` on the bot server, and the Worker secret `GUILDED_ORIGIN_TOKEN` in Cloudflare | Caddy refuses requests without it |
| Discord webhook for alerts; optional read-only Cloudflare analytics token | `/etc/guilded-watchdog.env` on each server, `/etc/guilded-uptime.env` on Guilded-DB | watchdog, uptime monitor |
| Goblin collector: Battle.net client, GitHub token, R2 keys | `/etc/goblin-ledger/collector.env` on Guilded-DB | the collector |
| GitHub Actions secrets `UPTIME_DISCORD_WEBHOOK`, `EXPO_TOKEN`, `GOOGLE_SERVICES_JSON` | GitHub, repository settings | workflows |
| Oracle SSH key | Kev's PC, `~/.ssh/guilded_oracle` | every SSH command here |
| Release signing key (Ed25519, id 78a54941ce4398df) | Kev's PC, `%USERPROFILE%\.guilded-release\guilded-release-ed25519.pem`; path given to scripts through `GUILDED_RELEASE_SIGNING_KEY` | `scripts/release/sign-feed.mjs` |
| CurseForge API token | `CURSEFORGE_API_TOKEN` in Kev's local `.env.local` | `scripts/release/curseforge.mjs` |
| Microsoft Store identity | `backups/store-identity.json` in Kev's checkout (gitignored) | Store packaging |
| Encrypted recovery copies | Kev's PC, `%LOCALAPPDATA%\Guilded Recovery` | |

Accounts behind them: Oracle Cloud (Pay As You Go), Cloudflare (guildedwow.com, kcaron.top, the Worker, R2), GitHub
`kevincaron28`, the Discord developer portal (bot "Guilded#1552"), DuckDNS, CurseForge, Microsoft Partner Center,
Google Play. A second trusted person needs their own recovery access to Oracle and Cloudflare: that is Kev's step.

## Releases

Members' addon and companion releases are not urgent: the bot keeps working with the current ones. If one is needed,
[scripts/release/README.md](../scripts/release/README.md) lists the steps; each helper is a dry run until `--apply`.
Signing and CurseForge need Kev's keys.

## When in doubt

Do nothing irreversible. A bot that is down for an hour costs less than a lost database. Post what you saw (the
`/health` answer, the last 50 journal lines, `df -h`, `free -m`) where Kev will read it.
