#!/usr/bin/env bash
# Rebuild "Guilded-DB", the database server, from a fresh Ubuntu 24.04 Oracle VM (audit 3 December 2026, W10).
# What it sets up, from the settings in use since 20 November 2026 (docs/plans/BOT_MOVE_A1_2026-12-04.md,
# docs/UPTIME_MONITOR.md, docs/RESTORE_DRILL.md):
#   1. PostgreSQL 18 from the PostgreSQL apt repository (pgdg), unattended security updates
#   2. listen on localhost and the private address; pg_hba "hostssl guilded guilded 10.0.0.0/24 scram-sha-256"
#   3. database and role "guilded" (password from --password-file, or a new one in /root/guilded-db-pass)
#   4. iptables: TCP 5432 from the VCN only, saved with netfilter-persistent
#   5. the uptime monitor cron (deploy/uptime-monitor), the watchdog timer (deploy/watchdog, database settings)
#   6. the Goblin Ledger collector timer (Trading-Wow deploy/collector/install.sh)
#   7. optionally restores a dump into the new, empty database (--restore)
#
# Run on the database VM, as root, from a clone of this repository (main):
#   sudo bash deploy/db-vm/setup-db-vm.sh --dry-run            print every step, change nothing (the default)
#   sudo bash deploy/db-vm/setup-db-vm.sh --apply [options]
# Options:
#   --password-file PATH  the guilded role's password, one line (reuse the bot's: then DATABASE_URL needs no change)
#   --restore PATH        pg_restore this custom-format dump into the empty guilded database
#   --skip-collector      do not install the Goblin Ledger collector
#   --vcn CIDR            default 10.0.0.0/24 (VCN "vcn-guilded-disc", ca-montreal-1)
#   --private-ip ADDRESS  default: the first address of `hostname -I` (10.0.0.145 on the live server)
# Safe to run again: it never overwrites a settings file that holds a secret, never drops a database, refuses --restore
# into a database that already has tables, and adds rules only when they are missing. It prints no secret.
# The cloud side is not scripted: create the VM in the bot's VCN with private address 10.0.0.145 (the bot's
# DATABASE_URL uses it) and allow TCP 5432 from 10.0.0.0/24 in the subnet's security list. Runbook: docs/IF_KEV_IS_AWAY.md.
set -euo pipefail

PG_VERSION=18
DB_NAME=guilded
DB_USER=guilded
VCN=10.0.0.0/24
PRIVATE_IP=""
PASSWORD_FILE=""
RESTORE=""
COLLECTOR=1
APPLY=0
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COLLECTOR_REPO="${GOBLIN_REPO:-https://github.com/kevincaron28/Trading-Wow.git}"

while [ $# -gt 0 ]; do
  case "$1" in
    --apply) APPLY=1 ;;
    --dry-run) APPLY=0 ;;
    --password-file) PASSWORD_FILE="${2:?--password-file needs a path}"; shift ;;
    --restore) RESTORE="${2:?--restore needs a dump path}"; shift ;;
    --skip-collector) COLLECTOR=0 ;;
    --vcn) VCN="${2:?--vcn needs a CIDR}"; shift ;;
    --private-ip) PRIVATE_IP="${2:?--private-ip needs an address}"; shift ;;
    *) echo "Unknown option: $1 (see the top of this file)"; exit 1 ;;
  esac
  shift
done

say() { printf '\n== %s\n' "$1"; }
# run CMD...: runs it with --apply, prints it with --dry-run. Never give it a secret as an argument.
run() { if [ "$APPLY" = 1 ]; then "$@"; else printf '+ %s\n' "$*"; fi; }
# write_file PATH MODE OWNER:GROUP < content: replaces a file that holds no secret.
write_file() {
  local path="$1" mode="$2" owner="$3" content
  content="$(cat)"
  if [ "$APPLY" = 1 ]; then
    printf '%s\n' "$content" > "$path.new" && chown "$owner" "$path.new" && chmod "$mode" "$path.new" && mv "$path.new" "$path"
  else
    printf '+ write %s (%s %s):\n%s\n' "$path" "$mode" "$owner" "$(printf '%s\n' "$content" | sed 's/^/    /')"
  fi
}
psql_admin() { sudo -u postgres psql -v ON_ERROR_STOP=1 -Atq "$@"; }

[ "$APPLY" = 0 ] && echo "DRY RUN: nothing is changed. Add --apply to do it."
if [ "$APPLY" = 1 ] && [ "$(id -u)" != 0 ]; then echo "Run as root: sudo bash $0 --apply"; exit 1; fi
[ -f "$REPO_DIR/deploy/uptime-monitor/guilded-uptime.sh" ] || { echo "Run this from a clone of the Guilded repository."; exit 1; }
[ -z "$PASSWORD_FILE" ] || [ -s "$PASSWORD_FILE" ] || { echo "$PASSWORD_FILE is missing or empty."; exit 1; }
[ -z "$RESTORE" ] || [ -s "$RESTORE" ] || { echo "$RESTORE is missing or empty."; exit 1; }
PRIVATE_IP="${PRIVATE_IP:-$(hostname -I 2>/dev/null | awk '{print $1}')}"
case "$PRIVATE_IP" in ''|*[!0-9.]*) echo "Could not tell the private address; pass --private-ip 10.0.0.145"; exit 1 ;; esac
echo "PostgreSQL $PG_VERSION, database $DB_NAME, role $DB_USER, listening on $PRIVATE_IP, clients from $VCN."

say "1. Packages: PostgreSQL $PG_VERSION (pgdg), cron, iptables-persistent, unattended upgrades"
run env DEBIAN_FRONTEND=noninteractive apt-get update -qq
run env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ca-certificates curl git gnupg cron postgresql-common iptables-persistent unattended-upgrades
if [ ! -f /etc/apt/sources.list.d/pgdg.list ] && [ ! -f /etc/apt/sources.list.d/pgdg.sources ]; then
  run /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
fi
run env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "postgresql-$PG_VERSION" "postgresql-client-$PG_VERSION"
run systemctl enable --now unattended-upgrades.service "postgresql@$PG_VERSION-main.service"

say "2. Listen address, TLS and client rule"
CONF_DIR="/etc/postgresql/$PG_VERSION/main"
# Ubuntu's cluster already has ssl = on with the snakeoil certificate; the bot connects with sslmode=require.
write_file "$CONF_DIR/conf.d/guilded.conf" 644 postgres:postgres <<EOF
# Written by deploy/db-vm/setup-db-vm.sh. The bot server reaches PostgreSQL over the VCN; nothing else does.
listen_addresses = 'localhost,$PRIVATE_IP'
ssl = on
password_encryption = scram-sha-256
# A 1 GB machine shared with the Goblin collector: keep PostgreSQL small.
shared_buffers = 128MB
max_connections = 50
EOF
HBA_LINE="hostssl $DB_NAME $DB_USER $VCN scram-sha-256"
if ! grep -qE "^hostssl[[:space:]]+$DB_NAME[[:space:]]+$DB_USER[[:space:]]+${VCN//./\\.}[[:space:]]" "$CONF_DIR/pg_hba.conf" 2>/dev/null; then
  if [ "$APPLY" = 1 ]; then printf '# Guilded bot server (deploy/db-vm/setup-db-vm.sh)\n%s\n' "$HBA_LINE" >> "$CONF_DIR/pg_hba.conf"; else echo "+ append to $CONF_DIR/pg_hba.conf: $HBA_LINE"; fi
else
  echo "pg_hba.conf already allows $DB_USER from $VCN."
fi
run systemctl restart "postgresql@$PG_VERSION-main.service"

say "3. Role and database"
if [ "$APPLY" = 1 ]; then
  if [ -z "$PASSWORD_FILE" ]; then
    PASSWORD_FILE=/root/guilded-db-pass
    if [ ! -s "$PASSWORD_FILE" ]; then
      (umask 077; openssl rand -base64 33 | tr -d '/+=\n' > "$PASSWORD_FILE")
      echo "New password written to $PASSWORD_FILE (root only). Put it in DATABASE_URL in /opt/guilded/.env.local on the bot server."
    fi
  fi
  if [ "$(psql_admin -c "select 1 from pg_roles where rolname = '$DB_USER'")" != 1 ]; then
    psql_admin -c "create role $DB_USER login"
  fi
  # The password reaches psql on standard input, never as an argument; terse errors never echo the statement.
  { echo '\set VERBOSITY terse'; printf "alter role %s with password '" "$DB_USER"; tr -d '\r\n' < "$PASSWORD_FILE" | sed "s/'/''/g"; printf "';\n"; } | sudo -u postgres psql -v ON_ERROR_STOP=1 -q >/dev/null
  if [ "$(psql_admin -c "select 1 from pg_database where datname = '$DB_NAME'")" != 1 ]; then
    sudo -u postgres createdb --owner "$DB_USER" "$DB_NAME"
  fi
  echo "Role $DB_USER and database $DB_NAME ready."
else
  echo "+ create role $DB_USER (login), set its password from ${PASSWORD_FILE:-a new /root/guilded-db-pass}, create database $DB_NAME owned by it"
fi

if [ -n "$RESTORE" ]; then
  say "3b. Restore $RESTORE"
  if [ "$APPLY" = 1 ]; then
    tables="$(psql_admin -d "$DB_NAME" -c "select count(*) from information_schema.tables where table_schema = 'public'")"
    if [ "$tables" != 0 ]; then echo "Refused: $DB_NAME already has $tables tables. Restore only into an empty database."; exit 1; fi
    install -d -m 700 -o postgres -g postgres /var/tmp/guilded-restore
    install -m 600 -o postgres -g postgres "$RESTORE" /var/tmp/guilded-restore/restore.dump
    # One job: dumps written through a pipe carry no data offsets (docs/OFFSITE_BACKUPS.md).
    time sudo -u postgres pg_restore --exit-on-error --no-owner --no-privileges --role="$DB_USER" --dbname="$DB_NAME" /var/tmp/guilded-restore/restore.dump
    rm -rf /var/tmp/guilded-restore
    echo "Migrations restored (count, latest):"
    psql_admin -d "$DB_NAME" -c 'select count(*), max(migration_name) from "_prisma_migrations"'
  else
    echo "+ pg_restore --exit-on-error --no-owner --no-privileges --role=$DB_USER --dbname=$DB_NAME $RESTORE (refused if $DB_NAME has tables)"
  fi
fi

say "4. iptables: TCP 5432 from $VCN only"
# Oracle's Ubuntu image ends INPUT with a REJECT rule: the new rule goes in front of it.
RULE=(-p tcp -s "$VCN" --dport 5432 -m state --state NEW -j ACCEPT)
if iptables -C INPUT "${RULE[@]}" 2>/dev/null; then
  echo "Already allowed."
else
  at="$(iptables -L INPUT --line-numbers -n 2>/dev/null | awk '$2 == "REJECT" {print $1; exit}' || true)"
  run iptables -I INPUT "${at:-1}" "${RULE[@]}"
  run netfilter-persistent save
fi

say "5a. Uptime monitor (deploy/uptime-monitor, every 10 minutes)"
run sh -c 'id guilded-uptime >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin guilded-uptime'
run install -m 755 "$REPO_DIR/deploy/uptime-monitor/guilded-uptime.sh" /usr/local/bin/guilded-uptime.sh
run install -d -o guilded-uptime -g guilded-uptime -m 750 /var/lib/guilded-uptime
if [ ! -f /etc/guilded-uptime.env ]; then run install -o root -g guilded-uptime -m 640 "$REPO_DIR/deploy/uptime-monitor/guilded-uptime.env.example" /etc/guilded-uptime.env; fi
if grep -qE '^DISCORD_WEBHOOK_URL=.+' /etc/guilded-uptime.env 2>/dev/null; then
  run install -m 644 "$REPO_DIR/deploy/uptime-monitor/guilded-uptime.cron" /etc/cron.d/guilded-uptime
  run systemctl enable --now cron
else
  echo "Not switched on yet: put the webhook in /etc/guilded-uptime.env (docs/UPTIME_MONITOR.md step 3), then run this again."
fi

say "5b. Watchdog (deploy/watchdog, database settings: PostgreSQL, disk, memory, failed units, daily report)"
run install -d -m 755 /usr/local/lib/guilded
run install -m 755 "$REPO_DIR/deploy/watchdog/guilded-watchdog.sh" /usr/local/lib/guilded/guilded-watchdog.sh
run install -m 644 "$REPO_DIR/deploy/watchdog/guilded-watchdog.service" "$REPO_DIR/deploy/watchdog/guilded-watchdog.timer" /etc/systemd/system/
if [ ! -f /etc/guilded-watchdog.env ]; then run install -m 600 -o root -g root "$REPO_DIR/deploy/db-vm/guilded-watchdog.env.example" /etc/guilded-watchdog.env; fi
run systemctl daemon-reload
if grep -qE '^DISCORD_WEBHOOK_URL=.+' /etc/guilded-watchdog.env 2>/dev/null; then
  run systemctl enable --now guilded-watchdog.timer
else
  echo "Not switched on yet: put the webhook in /etc/guilded-watchdog.env (the uptime monitor's is fine), then run this again."
fi

if [ "$COLLECTOR" = 1 ]; then
  say "6. Goblin Ledger collector (Trading-Wow deploy/collector/install.sh; it waits for /etc/goblin-ledger/collector.env)"
  if [ -f /opt/goblin-ledger/app/deploy/collector/install.sh ]; then
    run sudo -u goblin git -C /opt/goblin-ledger/app pull -q --ff-only
    run bash /opt/goblin-ledger/app/deploy/collector/install.sh
  else
    run rm -rf /tmp/goblin-install
    run git clone -q --depth 1 "$COLLECTOR_REPO" /tmp/goblin-install
    run bash /tmp/goblin-install/deploy/collector/install.sh
    run rm -rf /tmp/goblin-install
  fi
fi

say "Checks"
if [ "$APPLY" = 1 ]; then
  pg_isready -h "$PRIVATE_IP" -p 5432 || true
  ss -ltn 'sport = :5432' || true
  systemctl list-timers --no-pager 'guilded*' 'goblin*' || true
fi
cat <<EOF
Then, on the bot server: DATABASE_URL in /opt/guilded/.env.local must point at $PRIVATE_IP with this password and
sslmode=require; restart the bot (sudo systemctl restart guilded) and check that
  curl -s http://127.0.0.1:8787/health
answers "database":"ok". Never start a second bot while the old one may still run.
The nightly local dump runs on the BOT server (/etc/cron.d/guilded-db-backup), and the encrypted off-site copy too.
EOF
