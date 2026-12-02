# Uptime monitor on the database server

`.github/workflows/uptime.yml` asks to run every 10 minutes, but GitHub really ran it 1 to 5 times a day (audit of
2 December 2026). The main check is now a small cron script on the second Oracle VM ("Guilded-DB"). It does not run on
the bot's server, so it still alerts when that server is down. The GitHub workflow stays as a second check.

Both servers are in one Oracle tenancy: if the whole tenancy stops, only the GitHub workflow can notice.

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
