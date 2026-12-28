# Uptime monitors

There are two, because the database server cannot report its own death and both Oracle servers are in one tenancy:

1. A cron script on the second Oracle VM ("Guilded-DB"), described from "What it does" below.
2. A GitHub Actions workflow outside Oracle, `.github/workflows/uptime.yml`.

A third check, the **watchdog**, runs on the bot server itself and watches the machine rather than the address: see
"The watchdog on the bot server" at the end.

## The monitor outside Oracle

`scripts/external-uptime.mjs`, run by the workflow, reads public addresses only:

| Job | Fails when |
|---|---|
| `guilded` | `https://guildedwow.com/health` or the website pages do not answer as expected |
| `goblin` | Goblin Ledger's [status.json](https://raw.githubusercontent.com/kevincaron28/Trading-Wow/data/status.json) cannot be read, its prices are over 12 hours old, or its indexes have stalled, or its recaps made no progress 2 runs in a row, have a recap due for 48 hours or have not run for 2 hours (the Trading-Wow watchdog's rule; a backlog that recaps work through over a few runs is normal) |

The workflow asks to run every 15 minutes, but GitHub starts scheduled runs far less often here (1 to 3 a day in late
November 2026). So each run keeps checking every 10 minutes for 5.5 hours. **There can still be hours with no check**
between one run ending and GitHub starting the next (14 hours on 15 December 2026). So since 16 December 2026 a watch
that ends with everything up starts the next 5.5-hour watch itself (the workflow's `next` job); the schedule only
restarts the chain when it breaks. A run stops at the first failure that survives three tries, and a failed run does
not chain, so an outage is reported again when the schedule next starts a run, not every few minutes.

One run watches both. A Goblin Ledger failure leaves the Guilded watch running until its end; a Guilded failure ends the
run within a minute, because GitHub's email and the next scheduled watch wait for that end (on 28 December 2026 a short
website outage at 01:47 UTC was emailed at 06:45, and Guilded went unwatched in between).

GitHub serves Goblin Ledger's `status.json` and sometimes answers 5xx for a minute, so when it does not answer, that
check gets one more round (10 minutes) before it counts as down. Stale prices still alert at once.

From 23 to 25 December 2026 every watch ended red with everything up, sent a false email and did not start the next one,
and a real failure would have sent no Discord alert: GitHub runs the step with `bash -e`, which stopped it at the first
command that answered non-zero. `tests/uptime-workflow.test.ts` runs the step's own script the same way.

**Alerts.** GitHub emails a failed run (to whoever last changed the schedule; check **Settings > Notifications >
Actions**). For Discord, the owner adds a repository secret named **`UPTIME_DISCORD_WEBHOOK`** (Settings > Secrets and
variables > Actions) holding a webhook address from a private channel in the owner's K Caron Projects server (every failure and ops alert
goes to that server only, never a guild or community server; the same rule holds for `DISCORD_WEBHOOK_URL` of the
uptime monitor and the watchdog on the servers). Test one round by hand: **Actions > Guilded
uptime > Run workflow**.

GitHub switches schedules off after 60 days without activity in a public repository, and emails first.

### Backup freshness

The bot's `/health` publishes when the off-site backup last succeeded, with no new secret, route or account:

- `scripts/offsite-backup.mjs backup` writes the time to `/var/lib/guilded-backup/last-success` after the upload, and
  `restore-test` writes `/var/lib/guilded-backup/last-restore-test` after a restore that passed (a checksum-only run,
  without the restore-test key, leaves it unchanged). Both service units have `StateDirectory=guilded-backup`, so systemd
  creates the folder and passes it as `STATE_DIRECTORY`.
- `/health` adds `"backupAt"` and `"restoreTestAt"` (ISO times) read from those files (`src/services/backup-heartbeat.ts`),
  and leaves each out while its file is missing or unreadable. The website Worker already forwards `/health`.
- The workflow fails when `backupAt` is over 30 hours old (`MAX_BACKUP_AGE_HOURS` in `scripts/external-uptime.mjs`) and
  ignores it while it is absent. `restoreTestAt` is published for people; nothing alarms on it yet.

To turn it on: deploy the bot, then re-install the two service units once (copy `deploy/offsite-backup/*.service` to
`/etc/systemd/system/` and `sudo systemctl daemon-reload`). `backupAt` appears after the next nightly backup. Before
that, the check stays silent, as it was. A different folder: set `BACKUP_STATE_DIR` for both the bot and the backup.

## What it does

Every 10 minutes `deploy/uptime-monitor/guilded-uptime.sh` reads `https://guildedwow.com/health` (three tries, 20 s
apart). Healthy means HTTP 200 and `"ok":true`, which needs Discord connected and the database answering. It posts to a
Discord webhook when that stops, once an hour while it stays down, and once when it is back. A message Discord did not
accept is sent again at the next run. It adds about 144 requests a day to the website Worker.

## Install (once, about 10 minutes)

### 1. Make the webhook (owner, in Discord)

In a channel you watch: **Edit channel > Integrations > Webhooks > New webhook > Copy webhook URL**. Anyone with this
address can post there, so put it only in the server file in step 3. Never paste it in chat or git.

### 2. Copy the files (owner's PC)

The database server has no public way in: connect through the bot server. Add this to `~/.ssh/config`, with the two
addresses and the path of the Oracle key you already use (they are not written in this public repository):

```text
Host guilded-bot
  HostName BOT_PUBLIC_ADDRESS
  User ubuntu
  IdentityFile ~/.ssh/YOUR_ORACLE_KEY

Host guilded-db
  HostName DB_PRIVATE_ADDRESS
  User ubuntu
  IdentityFile ~/.ssh/YOUR_ORACLE_KEY
  ProxyJump guilded-bot
```

Then, from the repository folder on `main`:

```powershell
scp -r deploy/uptime-monitor guilded-db:/tmp/
```

```powershell
ssh guilded-db
```

### 3. Install (on the database server)

```bash
# It must be able to reach the website. A line with 200 is good; if it hangs, the server has no outbound internet.
curl -sS -o /dev/null -w '%{http_code}\n' --max-time 20 https://guildedwow.com/health

sudo apt-get install -y cron curl
cd /tmp/uptime-monitor
sed -i 's/\r$//' guilded-uptime.sh guilded-uptime.cron guilded-uptime.env.example

id guilded-uptime >/dev/null 2>&1 || sudo useradd --system --no-create-home --shell /usr/sbin/nologin guilded-uptime
sudo install -m 755 guilded-uptime.sh /usr/local/bin/guilded-uptime.sh
sudo install -d -o guilded-uptime -g guilded-uptime -m 750 /var/lib/guilded-uptime
# Keeps an existing file: running these steps again never erases the webhook.
sudo test -f /etc/guilded-uptime.env || sudo install -o root -g guilded-uptime -m 640 guilded-uptime.env.example /etc/guilded-uptime.env
sudo nano /etc/guilded-uptime.env     # paste the webhook address after DISCORD_WEBHOOK_URL=
```

### 4. Prove it, then switch it on

```bash
# A message must appear in the Discord channel.
sudo -u guilded-uptime /usr/local/bin/guilded-uptime.sh --test
# One real check: prints nothing when all is well.
sudo -u guilded-uptime /usr/local/bin/guilded-uptime.sh

sudo install -m 644 guilded-uptime.cron /etc/cron.d/guilded-uptime
sudo systemctl enable --now cron
```

To prove the alert and the recovery without stopping anything: add
`HEALTH_URL=https://guildedwow.com/health-test-missing` to `/etc/guilded-uptime.env`, run the check once (about a
minute, a red message appears), delete that line, run it again (a green message appears).

After ten minutes, `sudo journalctl -u cron -n 20` shows the job running. Anything wrong is logged:
`sudo journalctl -t guilded-uptime -n 20`.

## Remove

```bash
sudo rm /etc/cron.d/guilded-uptime /usr/local/bin/guilded-uptime.sh /etc/guilded-uptime.env
sudo rm -r /var/lib/guilded-uptime
sudo userdel guilded-uptime
```

## When it alerts

Follow "If the monitor emails you" in [DEPLOY_ORACLE.md](DEPLOY_ORACLE.md). "database unavailable" in the message means
the bot answers but the database does not: look at the database server before rebooting the bot.

A planned deploy restarts the bot and normally stays inside the three tries.

## The watchdog on the bot server

`deploy/watchdog/guilded-watchdog.sh`, started every 3 minutes by `guilded-watchdog.timer` on the bot server (audit of
3 December 2026, W1 and W6). It sees what the outside monitors cannot: a hung bot behind a working website, a full disk, a
nightly backup that silently stopped running.

| Check | Alerts when |
|---|---|
| bot | `http://127.0.0.1:8787/health` does not answer `"ok":true` (3 tries, 15 s apart). Skipped while `deploy/update.sh` holds its lock, for up to 30 minutes |
| disk | less than 10 % of `/` is free |
| memory | less than 5 % of memory is available |
| backup | `/var/lib/guilded-backup/last-success` is over 30 hours old, or missing while the nightly timer is enabled (the dead man's switch for the backup) |
| units | a `guilded*` unit failed (the backup, the restore test, the installer prune) |
| postgres | only with `POSTGRES_CHECK=on` (the database server): `pg_isready` does not answer |

It posts to the same kind of Discord webhook as the uptime monitor: once when a check starts failing, again every hour
(bot) or 6 hours (others) while it lasts, and once when it is fine again. It never restarts anything: systemd already
restarts a bot that exits (`Restart=always`). It runs as a throwaway unprivileged user; the settings file reaches it as a
systemd credential, so it can stay root-only.

**Install.** `deploy/update.sh` copies the script to `/usr/local/lib/guilded/` and the two units to
`/etc/systemd/system/` on every deploy where they changed. It switches the timer on only once the settings file exists:

```bash
sudo install -m 600 -o root -g root /opt/guilded/deploy/watchdog/guilded-watchdog.env.example /etc/guilded-watchdog.env
sudo nano /etc/guilded-watchdog.env          # paste DISCORD_WEBHOOK_URL (the uptime monitor's webhook is fine)
sudo systemctl daemon-reload && sudo systemctl enable --now guilded-watchdog.timer
sudo systemd-run --wait -p DynamicUser=yes -p LoadCredential=env:/etc/guilded-watchdog.env /usr/local/lib/guilded/guilded-watchdog.sh --test
```

The last line must post a test message. Logs: `sudo journalctl -t guilded-watchdog -n 20`. Thresholds (`DISK_MIN_PERCENT`,
`MEMORY_MIN_PERCENT`, `BACKUP_MAX_HOURS`, `REMIND_HOURS`) and `HEALTH_URL` can be set in the same file. Remove:
`sudo systemctl disable --now guilded-watchdog.timer`.

### The daily report

Once a day, at the first round after `DAILY_REPORT_HOUR` UTC (default 7; `off` turns it off), each watchdog posts one
line, for example:

> 📋 Guilded daily (bot server): up 3 d 11 h · disk 47% used · memory 75% free of 11718 MB · last backup 5 h ago ·
> last restore test 3 days ago · Workers 24,310 requests yesterday (24% of 100,000) · R2 1.5 GB stored (15% of 10 GB).

The Workers and R2 figures appear only when `/etc/guilded-watchdog.env` has `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID`: make a token in Cloudflare (**My Profile > API Tokens > Create Custom Token**) with the single
permission **Account > Account Analytics > Read**, for this account only. Put it on the bot server only, so the figures
are not reported twice. Without the token the line leaves them out silently. The line starts with ⚠️ and names the
limit when yesterday's Worker requests or the R2 storage reach `WARN_PERCENT` (default 80) of the free plan:
100,000 requests a day for the account ([WORKER_QUOTA.md](WORKER_QUOTA.md)) and 10 GB of R2 storage. A report Discord
refused is sent again at the next round. `sudo systemd-run --wait -p DynamicUser=yes -p LoadCredential=env:/etc/guilded-watchdog.env /usr/local/lib/guilded/guilded-watchdog.sh --daily`
posts it now.

### The database server

The same script runs on Guilded-DB with `deploy/db-vm/guilded-watchdog.env.example`: `HEALTH_URL=off` (no bot there),
`POSTGRES_CHECK=on`, and `UNIT_PATTERNS=guilded* goblin* postgresql*` so a failed collector run or PostgreSQL unit
alerts too. `deploy/db-vm/setup-db-vm.sh` installs it with the uptime monitor; on the live server, copy the script and
the two units by hand as in that script's step 5b (`deploy/update.sh` only updates the bot server).
