#!/usr/bin/env bash
# Update the Guilded bot on the server. Run it from inside the git clone you set the server up from:
#   cd ~/guilded && sudo bash deploy/update.sh
# What it does: pull the new code (with YOUR git login, so a private repository just works), copy it to
# /opt/guilded after a separate install/build succeeds, restart it, and check that it came back.
# Database changes apply by themselves when the bot starts (the service runs npm run db:start first: it runs
# prisma migrate deploy only when the migration files changed, and generates the Prisma client only when the
# prepared application does not already carry it).
# Order: prepare everything (copy, dependencies, client, bundle) while the old bot keeps running; then stop,
# swap directories, start. The downtime is the swap plus the start step plus the bot's own boot.
# Safe to run again. If the new version does not start it tells you how to go back.
#
# Prebuilt releases: GitHub Actions builds the bot (dependencies, Prisma client, companion bundle) for every commit on main
# (.github/workflows/bot-build.yml). By default this script downloads that build for the commit it is deploying, checks its
# checksum and unpacks it, so nothing heavy runs on the small server. If the build is missing it falls back to building here.
#   sudo bash deploy/update.sh                    prebuilt when available, otherwise build on the server
#   sudo bash deploy/update.sh --build-on-server  the old path: npm ci / prisma generate / bundle on this server
#   sudo bash deploy/update.sh --prebuilt         prebuilt only; stop instead of building here
# GUILDED_BUILD_ON_SERVER=1 does the same as --build-on-server.
#
# Two gates run before the bot is stopped (audit 3 December 2026):
#   CI: the commit must have passed the "Guilded quality" workflow on GitHub (waits up to 25 minutes for a running one).
#   Backup: a pg_dump of the database, checked with pg_restore --list, goes to ~/guilded-recovery/<time>/ (newest 5 kept).
# Overrides, for an emergency only, each printed loudly in the deploy log:
#   --skip-ci-check  (GUILDED_SKIP_CI_CHECK=1)   deploy a commit whose CI is red, running or unreadable
#   --skip-backup    (GUILDED_SKIP_BACKUP=1)     no database dump (only with another fresh backup in hand)
# Automatic rollback, off unless asked for (deploy/auto-rollback.sh):
#   --auto-rollback  (GUILDED_AUTO_ROLLBACK=1)   when the new version does not answer /health, put the previous build back
#                                                (not when the database migrations changed)
set -euo pipefail

BUILD_MODE=auto
SKIP_CI_CHECK="${GUILDED_SKIP_CI_CHECK:-0}"
SKIP_BACKUP="${GUILDED_SKIP_BACKUP:-0}"
AUTO_ROLLBACK="${GUILDED_AUTO_ROLLBACK:-0}"
for arg in "$@"; do
  case "$arg" in
    --build-on-server) BUILD_MODE=server ;;
    --prebuilt) BUILD_MODE=prebuilt ;;
    --skip-ci-check) SKIP_CI_CHECK=1 ;;
    --skip-backup) SKIP_BACKUP=1 ;;
    --auto-rollback) AUTO_ROLLBACK=1 ;;
    *) echo "Unknown option: $arg (use --build-on-server, --prebuilt, --skip-ci-check, --skip-backup or --auto-rollback)"; exit 1 ;;
  esac
done
[ "${GUILDED_BUILD_ON_SERVER:-}" = 1 ] && BUILD_MODE=server

if [ "$(id -u)" -ne 0 ]; then echo "Run with sudo:  sudo bash deploy/update.sh"; exit 1; fi

SRC="$(cd "$(dirname "$0")/.." && pwd)"
APP=/opt/guilded
WHO="${SUDO_USER:-root}"
say() { printf '\n== %s\n' "$1"; }

if [ ! -d "$APP" ]; then echo "$APP does not exist. Run deploy/setup-server.sh first."; exit 1; fi
if [ "$(readlink -f "$SRC")" = "$(readlink -f "$APP")" ]; then
  echo "Use a separate source checkout: fetching into the running application is unsafe."
  exit 1
fi
exec 9>"${APP}.update.lock"
flock -n 9 || { echo "Another update or recovery is in progress."; exit 1; }

# The install and build share a small server with the running bot. At normal priority they starved it
# (database queries timed out mid-deploy, 7 November 2026), so this run and everything it starts yield
# CPU and disk to the bot. The restarted bot is started by systemd, at its own normal priority.
renice -n 19 -p $$ >/dev/null 2>&1 || true
ionice -c 3 -p $$ >/dev/null 2>&1 || true

say "Checking the server checkout"
git config --global --add safe.directory "$SRC" >/dev/null 2>&1 || true
BRANCH="$(sudo -u "$WHO" git -C "$SRC" branch --show-current)"
if [ "$BRANCH" != "main" ]; then
  echo "The server checkout is on '$BRANCH', not 'main'. Switch it to main before deploying."
  exit 1
fi
STATUS="$(sudo -u "$WHO" git -C "$SRC" status --porcelain)"
if [ -n "$STATUS" ]; then
  echo "The server checkout has local changes; refusing to overwrite them."
  sudo -u "$WHO" git -C "$SRC" status --short
  exit 1
fi

say "Fetching GitHub main"
BEFORE="$(sudo -u "$WHO" git -C "$SRC" rev-parse --short HEAD)"
sudo -u "$WHO" git -C "$SRC" fetch origin main:refs/remotes/origin/main
sudo -u "$WHO" git -C "$SRC" merge --ff-only origin/main
AFTER="$(sudo -u "$WHO" git -C "$SRC" rev-parse --short HEAD)"
if [ "$BEFORE" = "$AFTER" ]; then echo "Already on the newest code ($AFTER)."; else echo "Updated $BEFORE -> $AFTER"; sudo -u "$WHO" git -C "$SRC" log -10 --oneline "$BEFORE..$AFTER"; fi

# Sourced only now, after the checkout was updated, so this run uses its own version of the helpers.
source "$SRC/deploy/application-update.sh"
source "$SRC/deploy/auto-rollback.sh"

# Nothing is prepared or stopped for a commit that did not pass CI. The checkout may stay ahead of the running bot:
# that changes nothing, and the next run checks the same commit again.
HEAD_SHA="$(sudo -u "$WHO" git -C "$SRC" rev-parse HEAD)"
if [ "$SKIP_CI_CHECK" = 1 ]; then
  say "CI CHECK SKIPPED (--skip-ci-check): deploying $AFTER without a green quality run"
else
  say "Checking CI on $AFTER"
  if ! wait_for_green_ci "$HEAD_SHA"; then
    echo "Not deploying: the running bot was not touched. Fix main (or wait for CI), then run this again."
    echo "Emergency only: sudo bash deploy/update.sh --skip-ci-check"
    exit 1
  fi
fi

# Holding the lock: no other run can be preparing a staging directory, so leftovers are safe to remove.
remove_stale_staging "$APP" || true

# Preparing needs room for a full copy of the application and its dependencies. Stop before any change
# if there is not enough, after pruning old saved applications (see ensure_free_disk).
MIN_FREE_KB=$((3 * 1024 * 1024))
say "Checking free disk space"
if ! ensure_free_disk "$APP" "$MIN_FREE_KB"; then
  echo "Not enough free disk space to prepare the update. The running bot was not touched."
  echo "Free space under $(dirname "$APP") (for example by removing old files), then run this again."
  exit 1
fi

PREPARED=0
if [ "$BUILD_MODE" != server ]; then
  say "Fetching the prebuilt bot from GitHub"
  if prepare_prebuilt_application "$APP" "$WHO" "$(sudo -u "$WHO" git -C "$SRC" rev-parse HEAD)"; then
    PREPARED=1
  else
    if [ -n "${STAGED_APP:-}" ]; then discard_own_staging "$STAGED_APP" || echo "Could not remove the staging directory: $STAGED_APP"; STAGED_APP=""; fi
    if [ "$BUILD_MODE" = prebuilt ]; then
      echo "The prebuilt bot could not be used and --prebuilt was given; the running application was not replaced or stopped."
      exit 1
    fi
    echo "Falling back to building on this server."
  fi
fi

if [ "$PREPARED" != 1 ]; then
  say "Preparing dependencies and the companion interface bundle outside the running application"
  command -v rsync >/dev/null || apt-get install -y rsync
  if ! prepare_application "$SRC" "$APP" guilded; then
    if [ -z "${STAGED_APP:-}" ]; then
      STAGE_NOTE="No staging directory was created."
    elif discard_own_staging "$STAGED_APP"; then
      STAGE_NOTE="This run's private staging directory was removed."
    else
      STAGE_NOTE="Could not remove this run's staging directory: ${STAGED_APP:-not created}."
    fi
    echo "Preparation failed; the running application was not replaced or stopped."
    echo "$STAGE_NOTE"
    exit 1
  fi
fi
# A database dump right before the stop: the start step may migrate, and a migration cannot be undone without one.
# Taken while the old bot still runs (pg_dump reads one consistent snapshot), so it adds no downtime.
if [ "$SKIP_BACKUP" = 1 ]; then
  say "DATABASE BACKUP SKIPPED (--skip-backup): no dump was taken before this deploy"
else
  say "Dumping the database before the switch"
  RECOVERY_DIR="$(recovery_dir_for "$WHO")"
  if ! node "$SRC/scripts/predeploy-backup.mjs" --env "$APP/.env.local" --dir "$RECOVERY_DIR" --app "$APP" \
      --commit "$(sudo -u "$WHO" git -C "$SRC" rev-parse "$BEFORE")" --keep "${GUILDED_RECOVERY_KEEP:-5}"; then
    if [ -n "${STAGED_APP:-}" ]; then discard_own_staging "$STAGED_APP" || echo "Could not remove the staging directory: $STAGED_APP"; fi
    echo "The database dump failed; the running application was not replaced or stopped."
    echo "Fix the dump (the line above says why), or, with another fresh backup in hand: sudo bash deploy/update.sh --skip-backup"
    exit 1
  fi
fi

say "Stopping the bot and activating the prepared application"
STOPPED_AT="$(date +%s)"
systemctl stop guilded
if ! activate_application "$APP" "$STAGED_APP"; then
  echo "Activation failed; service remains stopped. Inspect $APP and ${PREVIOUS_APP:-the staging directory}."
  exit 1
fi
if migrations_changed "$PREVIOUS_APP" "$APP"; then echo "Database migrations changed: the start step applies them."; else echo "Database migrations unchanged: the start step skips them."; fi
chmod 700 "$PREVIOUS_APP"
cp -p /etc/systemd/system/guilded.service "$PREVIOUS_APP/.recovery-service"
echo "Saved application for code recovery: $PREVIOUS_APP"

# Keep the three newest saved applications. The service is already stopped, so a failure here must not stop the script.
prune_previous_applications "$APP" 3 || echo "Could not prune old saved applications; free space manually if needed."

# A changed service file (memory ceiling, OOM protection, restart policy) is installed before the bot starts
# again. The new file is written beside the old one and moved into place in one step. If systemd rejects it,
# the previous file (saved above as .recovery-service) goes back, so the bot still starts with what it had.
UNIT=/etc/systemd/system/guilded.service
if ! cmp -s "$APP/deploy/guilded.service" "$UNIT"; then
  say "Service file changed"
  UNIT_NEW="$(mktemp /etc/systemd/system/.guilded.service.XXXXXXXX)" || UNIT_NEW=""
  if [ -n "$UNIT_NEW" ] && install -m 644 "$APP/deploy/guilded.service" "$UNIT_NEW" && mv -f "$UNIT_NEW" "$UNIT"; then
    if ! systemctl daemon-reload; then
      echo "systemd did not accept the new service file; restoring the previous one."
      cp -p "$PREVIOUS_APP/.recovery-service" "$UNIT" || echo "Could not restore $UNIT: copy $PREVIOUS_APP/.recovery-service back by hand."
      systemctl daemon-reload || true
    fi
  else
    rm -f "${UNIT_NEW:-}"
    echo "Could not install the new service file; the previous one stays in place."
  fi
fi

# Old companion installers in /var/lib/guilded/downloads are pruned by a path unit whenever the folder
# changes (deploy/prune-downloads.sh keeps the three newest), so every release upload cleans up by itself.
# Housekeeping only: a failure here is reported and never stops the deploy.
PRUNE_UNITS_CHANGED=0
for PRUNE_UNIT in guilded-prune-downloads.service guilded-prune-downloads.path; do
  if ! cmp -s "$APP/deploy/$PRUNE_UNIT" "/etc/systemd/system/$PRUNE_UNIT"; then
    if install -m 644 "$APP/deploy/$PRUNE_UNIT" "/etc/systemd/system/$PRUNE_UNIT"; then
      PRUNE_UNITS_CHANGED=1
    else
      echo "Could not install $PRUNE_UNIT; old installers are not pruned automatically."
    fi
  fi
done
if [ "$PRUNE_UNITS_CHANGED" = 1 ]; then
  say "Installer pruning unit changed"
  if systemctl daemon-reload && systemctl enable --now guilded-prune-downloads.path; then
    systemctl start guilded-prune-downloads.service || echo "The first installer prune failed: sudo journalctl -u guilded-prune-downloads -n 20"
  else
    echo "Could not enable guilded-prune-downloads.path; old installers are not pruned automatically."
  fi
fi

# The bot server's own watchdog (deploy/watchdog): a timer that checks /health on this machine, disk, memory, the last
# backup and failed guilded units, and alerts the Discord webhook in /etc/guilded-watchdog.env. The timer is enabled
# only once that file exists (docs/UPTIME_MONITOR.md). Housekeeping only: a failure here never stops the deploy.
WATCHDOG_CHANGED=0
if install -d -m 755 /usr/local/lib/guilded && ! cmp -s "$APP/deploy/watchdog/guilded-watchdog.sh" /usr/local/lib/guilded/guilded-watchdog.sh; then
  install -m 755 "$APP/deploy/watchdog/guilded-watchdog.sh" /usr/local/lib/guilded/guilded-watchdog.sh && WATCHDOG_CHANGED=1 || echo "Could not install the watchdog script."
fi
for WATCHDOG_UNIT in guilded-watchdog.service guilded-watchdog.timer; do
  if ! cmp -s "$APP/deploy/watchdog/$WATCHDOG_UNIT" "/etc/systemd/system/$WATCHDOG_UNIT"; then
    install -m 644 "$APP/deploy/watchdog/$WATCHDOG_UNIT" "/etc/systemd/system/$WATCHDOG_UNIT" && WATCHDOG_CHANGED=1 || echo "Could not install $WATCHDOG_UNIT."
  fi
done
if [ "$WATCHDOG_CHANGED" = 1 ]; then
  say "Watchdog changed"
  systemctl daemon-reload || true
  if [ -f /etc/guilded-watchdog.env ]; then
    systemctl enable --now guilded-watchdog.timer || echo "Could not enable guilded-watchdog.timer."
  else
    echo "Watchdog installed but not enabled: create /etc/guilded-watchdog.env (deploy/watchdog/guilded-watchdog.env.example), then: sudo systemctl enable --now guilded-watchdog.timer"
  fi
fi

# The Caddy config is the repository's deploy/Caddyfile with this server's hostname filled in.
# Only a file setup-server.sh installed (it keeps that line) with a single site is replaced;
# anything else was edited by hand and is left alone. Validated first, the old one kept.
CADDY=/etc/caddy/Caddyfile
if command -v caddy >/dev/null && [ -f "$CADDY" ]; then
  if ! grep -q 'installed by deploy/setup-server.sh' "$CADDY"; then
    echo "$CADDY was edited by hand: left alone. Compare it with $APP/deploy/Caddyfile."
  else
    SITES="$(grep -cE '^[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z0-9.-]+ \{$' "$CADDY" || true)"
    HOST="$(grep -m1 -E '^[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z0-9.-]+ \{$' "$CADDY" | cut -d' ' -f1 || true)"
    if [ "$SITES" != "1" ] || [ -z "$HOST" ]; then
      echo "$CADDY does not have exactly one site: left alone. Compare it with $APP/deploy/Caddyfile."
    else
      NEW_CADDY="$(mktemp)"
      sed "s/YOUR_HOSTNAME/$HOST/" "$APP/deploy/Caddyfile" > "$NEW_CADDY"
      if ! cmp -s "$NEW_CADDY" "$CADDY"; then
        say "Caddy config changed ($HOST)"
        diff -u "$CADDY" "$NEW_CADDY" || true
        if caddy validate --adapter caddyfile --config "$NEW_CADDY" >/dev/null 2>&1; then
          BACKUP="$CADDY.before-$AFTER"
          cp -p "$CADDY" "$BACKUP"
          cp "$NEW_CADDY" "$CADDY"
          chmod 644 "$CADDY"
          if systemctl reload caddy; then
            echo "Caddy reloaded. The previous config is $BACKUP."
          else
            cp -p "$BACKUP" "$CADDY"
            systemctl reload caddy || true
            echo "Caddy refused the new config; the previous one is back. See: sudo journalctl -u caddy -n 30"
          fi
        else
          echo "The new Caddy config does not validate: left the current one. Details:"
          caddy validate --adapter caddyfile --config "$NEW_CADDY" 2>&1 | tail -5 || true
        fi
      fi
      rm -f "$NEW_CADDY"
    fi
  fi
fi

say "Restarting the bot"
systemctl restart guilded

PORT="$(grep -E '^COMPANION_API_PORT=' "$APP/.env.local" 2>/dev/null | tail -1 | cut -d= -f2 | tr -d '"' || true)"
PORT="${PORT:-8787}"
health_commands() {
  curl -sS --max-time 10 "http://127.0.0.1:$PORT/health" 2>/dev/null \
    | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(String(JSON.parse(s).commands??"unknown"))}catch{process.stdout.write("unknown")}})' \
    || echo unknown
}

# With automatic rollback the new version gets longer to answer: a slow start must not be mistaken for a broken one.
HEALTH_WAIT=40
[ "$AUTO_ROLLBACK" != 1 ] || HEALTH_WAIT=90
for i in $(seq 1 "$HEALTH_WAIT"); do
  if curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
    VERSION="$(node -p "require('$APP/package.json').version" 2>/dev/null || echo '?')"
    say "The bot is back (version $VERSION, $AFTER)"
    echo "Downtime: about $(( $(date +%s) - STOPPED_AT )) s from the stop until the bot answered."
    # Discord refuses a server's whole command list when one entry is invalid, and the bot keeps
    # running with the old commands. It says so on /health ("commands"); wait for its answer.
    COMMANDS=pending
    for j in $(seq 1 90); do
      COMMANDS="$(health_commands)"
      [ "$COMMANDS" = "pending" ] || break
      sleep 1
    done
    case "$COMMANDS" in
      ok) echo "Discord accepted the slash commands in every server." ;;
      failed)
        say "Discord refused the new slash commands"
        echo "The bot is running, but members still see the previous commands."
        # Everything since this deploy stopped the old bot; a busy log pushes the line out of any fixed line count.
        journalctl -u guilded --since "@$STOPPED_AT" --no-pager | grep -A8 'Command registration failed' | tail -40 || true
        echo "Fix the command definition (the error above names it), then deploy again."
        exit 2 ;;
      pending)
        say "Command registration did not finish within 90 seconds"
        echo "Check: sudo journalctl -u guilded --since '10 minutes ago' | grep 'Command registration'"
        exit 2 ;;
      *) echo "This bot version does not report command registration on /health." ;;
    esac
    echo "Check it in Discord with /report ping. Logs: sudo journalctl -u guilded -n 50"
    exit 0
  fi
  sleep 1
done

say "The bot did not answer healthy within $HEALTH_WAIT seconds"
curl -sS --max-time 10 "http://127.0.0.1:$PORT/health" || true
echo
journalctl -u guilded -n 30 --no-pager || true
echo
echo "The last lines above usually say why (a missing setting in .env.local, a database error)."
if [ "$AUTO_ROLLBACK" = 1 ]; then
  say "Automatic rollback"
  if auto_rollback "$APP" "${PREVIOUS_APP:-}" "$UNIT" "http://127.0.0.1:$PORT/health"; then
    echo "The deploy of $AFTER FAILED. The previous build is running again."
    echo "Fix or revert on main and pass CI before the next deploy: running this again deploys $AFTER."
    exit 1
  fi
fi
echo "Do not use git checkout $BEFORE with this updater: it requires main and fetches origin/main."
echo "Recovery: prepare and review a revert on main, resolve conflicts, pass CI, then deploy that commit."
echo "For urgent recovery, use the saved application backup and the recovery procedure in docs/V5_0_RELEASE_HANDOFF.md."
echo "Preserve .env.local and backups; do not restore the database over newer writes."
exit 1
