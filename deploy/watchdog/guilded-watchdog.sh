#!/usr/bin/env bash
# Guilded watchdog, run every 3 minutes by guilded-watchdog.timer ON THE BOT SERVER (docs/UPTIME_MONITOR.md).
# The uptime monitor (deploy/uptime-monitor, cron on another server) sees the public address; this one sees the machine:
#   bot      /health on this server answers "ok" (3 tries; skipped while deploy/update.sh holds its lock, up to 30 min)
#   disk     the root file system keeps at least DISK_MIN_PERCENT free (default 10)
#   memory   MemAvailable stays above MEMORY_MIN_PERCENT of the total (default 5)
#   backup   the nightly off-site backup succeeded in the last BACKUP_MAX_HOURS (default 30), once its timer is enabled
#   units    no guilded* systemd unit is in the failed state (a backup, restore test or prune that broke)
# Posts to the Discord webhook when a check starts failing, again every REMIND_HOURS while it stays failed (1 h for the
# bot, 6 h for the rest), and once when it is fine again. Writes only its own state directory; never restarts anything
# (systemd already restarts a bot that exits: Restart=always in deploy/guilded.service).
#   guilded-watchdog.sh         one round of checks
#   guilded-watchdog.sh --test  post a test message, to prove the webhook works
set -u

# systemd hands the root-only settings file over as a credential (LoadCredential=), so the script itself runs unprivileged.
ENV_FILE="${GUILDED_WATCHDOG_ENV:-${CREDENTIALS_DIRECTORY:+$CREDENTIALS_DIRECTORY/env}}"
ENV_FILE="${ENV_FILE:-/etc/guilded-watchdog.env}"
STATE_DIR="${GUILDED_WATCHDOG_STATE:-${STATE_DIRECTORY:-/var/lib/guilded-watchdog}}"
LOCK="${GUILDED_WATCHDOG_LOCK:-/opt/guilded.update.lock}"
MEMINFO="${GUILDED_WATCHDOG_MEMINFO:-/proc/meminfo}"
RETRY_WAIT="${GUILDED_WATCHDOG_WAIT:-15}"

# Read, not sourced: the file holds values, never commands. A Windows line ending is dropped.
setting() { grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '\r"' ; }
number() { case "$1" in ''|*[!0-9]*) echo "$2" ;; *) echo "$1" ;; esac; }

WEBHOOK="$(setting DISCORD_WEBHOOK_URL)"
URL="$(setting HEALTH_URL)"; URL="${URL:-http://127.0.0.1:8787/health}"
SERVER="$(setting SERVER_NAME)"; SERVER="${SERVER:-bot server}"
DISK_MIN="$(number "$(setting DISK_MIN_PERCENT)" 10)"
MEMORY_MIN="$(number "$(setting MEMORY_MIN_PERCENT)" 5)"
BACKUP_MAX_HOURS="$(number "$(setting BACKUP_MAX_HOURS)" 30)"
BACKUP_FILE="$(setting BACKUP_HEARTBEAT_FILE)"; BACKUP_FILE="${GUILDED_WATCHDOG_BACKUP_FILE:-${BACKUP_FILE:-/var/lib/guilded-backup/last-success}}"
REMIND_HOURS="$(number "$(setting REMIND_HOURS)" 6)"

log() { echo "$1"; command -v logger >/dev/null 2>&1 && logger -t guilded-watchdog -- "$1"; return 0; }

if [ -z "$WEBHOOK" ]; then log "No DISCORD_WEBHOOK_URL in $ENV_FILE: nothing can be alerted."; exit 2; fi
mkdir -p "$STATE_DIR" 2>/dev/null || true

# The webhook address is a secret: it goes to curl on standard input, so it is never in the process list or a log.
# The text is built only from this script's own words, numbers, unit names and the configured names.
post() {
  local text="${1//\"/\'}"
  printf 'url = "%s"\n' "$WEBHOOK" | curl -K - -fsS --max-time 20 -o /dev/null \
    -H 'content-type: application/json' \
    --data "{\"content\":\"$text\",\"allowed_mentions\":{\"parse\":[]}}" 2>/dev/null
}

if [ "${1:-}" = "--test" ]; then
  if post "✅ Guilded watchdog ($SERVER): test message. It checks <$URL>, disk, memory, the nightly backup and failed units every 3 minutes."; then log "Test message sent."; exit 0; fi
  log "The test message could not be posted. Check the webhook address."; exit 1
fi

NOW="$(date +%s)"
FAILED=0

# judge NAME OK(0/1) "problem text" REMIND_SECONDS
# State per check: "up", or "down SINCE LAST_ALERT". It changes only after Discord accepted the message, so a message
# that failed is sent again on the next round.
judge() {
  local name="$1" ok="$2" problem="$3" remind="$4" file="$STATE_DIR/$1" was since alerted
  was=""; since=""; alerted=""
  read -r was since alerted 2>/dev/null < "$file" || true
  was="${was:-up}"; since="${since:-$NOW}"; alerted="${alerted:-0}"
  if [ "$ok" = 1 ]; then
    if [ "$was" = down ]; then
      if post "✅ Guilded watchdog ($SERVER): $name is fine again after about $(( (NOW - since) / 60 )) minutes."; then echo up > "$file"; log "$name recovered."
      else log "$name recovered, but the message could not be posted."; fi
    else
      echo up > "$file" 2>/dev/null || log "Could not write $file."
    fi
    return 0
  fi
  FAILED=1
  if [ "$was" != down ]; then
    if post "🔴 Guilded watchdog ($SERVER): $problem"; then echo "down $NOW $NOW" > "$file"; log "$name: $problem (alerted)."
    else log "$name: $problem (the alert could not be posted)."; fi
  elif (( NOW - alerted >= remind )); then
    if post "🔴 Guilded watchdog ($SERVER), still after about $(( (NOW - since) / 60 )) minutes: $problem"; then echo "down $since $NOW" > "$file"; fi
    log "$name still failing: $problem"
  else
    log "$name still failing: $problem"
  fi
}

# --- bot: skipped while a deploy holds the update lock (it stops the bot on purpose), unless that lock is 30+ min old.
deploying=0
if [ -r "$LOCK" ] && exec {lockfd}<"$LOCK"; then
  if ! flock -n -s "$lockfd" 2>/dev/null; then
    age=$(( NOW - $(stat -c %Y "$LOCK" 2>/dev/null || echo "$NOW") ))
    [ "$age" -lt 1800 ] && deploying=1
  fi
  exec {lockfd}<&-
fi
if [ "$deploying" = 1 ]; then
  log "A deploy is running: the bot check waits for the next round."
else
  up=0; code=000; body=""
  for attempt in 1 2 3; do
    answer="$(curl -sS --max-time 15 -w '\n%{http_code}' "$URL" 2>/dev/null || true)"
    code="${answer##*$'\n'}"; body="${answer%$'\n'*}"
    if [ "$code" = 200 ] && [[ "$body" == *'"ok":true'* ]]; then up=1; break; fi
    [ "$attempt" = 3 ] || sleep "$RETRY_WAIT"
  done
  reason="HTTP $code"
  [ "$code" = 000 ] && reason="no answer"
  [[ "$body" == *'"database":"unavailable"'* ]] && reason="$reason, database unavailable"
  judge bot "$up" "the bot does not answer <$URL> ($reason, 3 tries)." 3600
fi

# --- disk
used="$(df -P / 2>/dev/null | awk 'NR==2 {sub(/%/, "", $5); print $5}')"
used="$(number "$used" 0)"
free=$(( 100 - used ))
judge disk "$([ "$free" -ge "$DISK_MIN" ] && echo 1 || echo 0)" "only ${free}% of the disk is free (alert below ${DISK_MIN}%)." $(( REMIND_HOURS * 3600 ))

# --- memory
total="$(awk '/^MemTotal:/ {print $2}' "$MEMINFO" 2>/dev/null)"; avail="$(awk '/^MemAvailable:/ {print $2}' "$MEMINFO" 2>/dev/null)"
total="$(number "$total" 0)"; avail="$(number "$avail" 0)"
if [ "$total" -gt 0 ]; then
  mem_pct=$(( avail * 100 / total ))
  judge memory "$([ "$mem_pct" -ge "$MEMORY_MIN" ] && echo 1 || echo 0)" "only ${mem_pct}% of memory is available (alert below ${MEMORY_MIN}%)." $(( REMIND_HOURS * 3600 ))
fi

# --- backup: judged once the nightly timer is enabled (a server without off-site backups is not alerted every round).
if [ -f "$BACKUP_FILE" ] || [ "$(systemctl is-enabled guilded-offsite-backup.timer 2>/dev/null)" = enabled ]; then
  last="$(head -1 "$BACKUP_FILE" 2>/dev/null)"
  last_at="$(date -d "$last" +%s 2>/dev/null || echo 0)"
  if [ "$last_at" -gt 0 ]; then
    hours=$(( (NOW - last_at) / 3600 ))
    judge backup "$([ "$hours" -lt "$BACKUP_MAX_HOURS" ] && echo 1 || echo 0)" "the last off-site backup finished ${hours} hours ago (alert after ${BACKUP_MAX_HOURS} h). See: journalctl -u guilded-offsite-backup -n 30" $(( REMIND_HOURS * 3600 ))
  else
    judge backup 0 "no finished off-site backup is recorded in $BACKUP_FILE. See: journalctl -u guilded-offsite-backup -n 30" $(( REMIND_HOURS * 3600 ))
  fi
fi

# --- failed units
failed_units="$(systemctl list-units --state=failed --no-legend --plain 'guilded*' 2>/dev/null | awk '$1 != "guilded-watchdog.service" {print $1}' | tr '\n' ' ' | sed 's/ *$//')"
judge units "$([ -z "$failed_units" ] && echo 1 || echo 0)" "failed units: ${failed_units}. See: systemctl status ${failed_units%% *}" $(( REMIND_HOURS * 3600 ))

# A failing check is reported above, not by this unit failing (that would only add itself to the failed units).
[ "$FAILED" = 1 ] && log "Round finished with a failing check."
exit 0
