#!/usr/bin/env bash
# Guilded watchdog, run every 3 minutes by guilded-watchdog.timer ON THE BOT SERVER (docs/UPTIME_MONITOR.md).
# The uptime monitor (deploy/uptime-monitor, cron on another server) sees the public address; this one sees the machine:
#   bot      /health on this server answers "ok" (3 tries; skipped while deploy/update.sh holds its lock, up to 30 min)
#   disk     the root file system keeps at least DISK_MIN_PERCENT free (default 10)
#   memory   MemAvailable stays above MEMORY_MIN_PERCENT of the total (default 5)
#   backup   the nightly off-site backup succeeded in the last BACKUP_MAX_HOURS (default 30), once its timer is enabled
#   units    no guilded* systemd unit is in the failed state (a backup, restore test or prune that broke)
#   postgres pg_isready answers (only with POSTGRES_CHECK=on: the database server)
# Once a day, at the first round after DAILY_REPORT_HOUR UTC (default 7; "off" turns it off), it also posts one short
# report line: uptime, disk, memory, last backup and last restore test, and, when CLOUDFLARE_API_TOKEN and
# CLOUDFLARE_ACCOUNT_ID are set (a read-only "Account Analytics: Read" token), yesterday's Worker requests and the R2
# storage, with a warning at WARN_PERCENT (default 80) of the free-plan limits in docs/WORKER_QUOTA.md.
# The same script runs on the database server (deploy/db-vm) with HEALTH_URL=off, POSTGRES_CHECK=on and
# UNIT_PATTERNS="guilded* goblin* postgresql*".
# Posts to the Discord webhook when a check starts failing, again every REMIND_HOURS while it stays failed (1 h for the
# bot, 6 h for the rest), and once when it is fine again. Writes only its own state directory; never restarts anything
# (systemd already restarts a bot that exits: Restart=always in deploy/guilded.service).
#   guilded-watchdog.sh         one round of checks
#   guilded-watchdog.sh --test  post a test message, to prove the webhook works
#   guilded-watchdog.sh --daily post today's report line now (even if it was already sent today), and nothing else
set -u

# systemd hands the root-only settings file over as a credential (LoadCredential=), so the script itself runs unprivileged.
ENV_FILE="${GUILDED_WATCHDOG_ENV:-${CREDENTIALS_DIRECTORY:+$CREDENTIALS_DIRECTORY/env}}"
ENV_FILE="${ENV_FILE:-/etc/guilded-watchdog.env}"
STATE_DIR="${GUILDED_WATCHDOG_STATE:-${STATE_DIRECTORY:-/var/lib/guilded-watchdog}}"
LOCK="${GUILDED_WATCHDOG_LOCK:-/opt/guilded.update.lock}"
MEMINFO="${GUILDED_WATCHDOG_MEMINFO:-/proc/meminfo}"
RETRY_WAIT="${GUILDED_WATCHDOG_WAIT:-15}"
UPTIME_FILE="${GUILDED_WATCHDOG_UPTIME:-/proc/uptime}"
CF_API="${GUILDED_WATCHDOG_CF_API:-https://api.cloudflare.com/client/v4/graphql}"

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
RESTORE_FILE="$(setting RESTORE_TEST_HEARTBEAT_FILE)"; RESTORE_FILE="${GUILDED_WATCHDOG_RESTORE_FILE:-${RESTORE_FILE:-/var/lib/guilded-backup/last-restore-test}}"
UNIT_PATTERNS="$(setting UNIT_PATTERNS)"; UNIT_PATTERNS="${UNIT_PATTERNS:-guilded*}"
POSTGRES_CHECK="$(setting POSTGRES_CHECK)"
DAILY_HOUR="$(setting DAILY_REPORT_HOUR)"
[ "$DAILY_HOUR" = off ] || DAILY_HOUR="$(number "$DAILY_HOUR" 7)"
WARN_PERCENT="$(number "$(setting WARN_PERCENT)" 80)"
# Free-plan limits (docs/WORKER_QUOTA.md, docs/DOWNLOADS_RELIABILITY.md): 100,000 Worker requests a day for the whole
# account, 10 GB of R2 storage.
WORKER_LIMIT="$(number "$(setting WORKER_DAILY_LIMIT)" 100000)"
R2_LIMIT_GB="$(number "$(setting R2_FREE_GB)" 10)"
CF_TOKEN="$(setting CLOUDFLARE_API_TOKEN)"
CF_ACCOUNT="$(setting CLOUDFLARE_ACCOUNT_ID)"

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
  what="<$URL>, disk"; [ "$URL" = off ] && what="disk"
  if post "✅ Guilded watchdog ($SERVER): test message. It checks $what, memory, the nightly backup and failed units every 3 minutes."; then log "Test message sent."; exit 0; fi
  log "The test message could not be posted. Check the webhook address."; exit 1
fi

NOW="${GUILDED_WATCHDOG_NOW:-$(date +%s)}"
FAILED=0

# --- the daily report ---------------------------------------------------------------------------------------------
# "5 h ago" / "3 days ago" for the ISO time on the first line of a heartbeat file; nothing when there is none.
age_of() {
  local text at hours
  text="$(head -1 "$1" 2>/dev/null)"; [ -n "$text" ] || return 1
  at="$(date -d "$text" +%s 2>/dev/null)" || return 1
  hours=$(( (NOW - at) / 3600 )); [ "$hours" -ge 0 ] || hours=0
  if [ "$hours" -lt 48 ]; then echo "$hours h ago"; else echo "$(( hours / 24 )) days ago"; fi
}
thousands() { echo "$1" | sed ':a;s/\B[0-9]\{3\}\>/,&/;ta'; }
# Cloudflare's GraphQL analytics. The token goes to curl on standard input (never in the process list or a log); the
# query and the account id are not secret. Prints the answer without white space, or nothing when the call failed.
cf_query() {
  printf 'header = "Authorization: Bearer %s"\n' "$CF_TOKEN" | curl -K - -sS --max-time 15 \
    -H 'content-type: application/json' --data "$1" "$CF_API" 2>/dev/null | tr -d ' \t\r\n'
}
# Adds every "name":number of a JSON answer.
sum_field() { grep -o "\"$1\":[0-9]*" | cut -d: -f2 | awk '{ s += $1 } END { printf "%.0f", s }'; }

daily_report() {
  local parts=() warnings=() since until secs used total avail answer requests bytes pct gb age backup_set=0
  secs="$(awk '{ printf "%d", $1 }' "$UPTIME_FILE" 2>/dev/null)"; secs="$(number "$secs" 0)"
  if [ "$secs" -ge 86400 ]; then parts+=("up $(( secs / 86400 )) d $(( secs % 86400 / 3600 )) h"); else parts+=("up $(( secs / 3600 )) h $(( secs % 3600 / 60 )) min"); fi
  used="$(df -P / 2>/dev/null | awk 'NR==2 {sub(/%/, "", $5); print $5}')"
  parts+=("disk $(number "$used" 0)% used")
  total="$(awk '/^MemTotal:/ {print $2}' "$MEMINFO" 2>/dev/null)"; avail="$(awk '/^MemAvailable:/ {print $2}' "$MEMINFO" 2>/dev/null)"
  total="$(number "$total" 0)"; avail="$(number "$avail" 0)"
  [ "$total" -gt 0 ] && parts+=("memory $(( avail * 100 / total ))% free of $(( total / 1024 )) MB")
  if [ -f "$BACKUP_FILE" ] || [ "$(systemctl is-enabled guilded-offsite-backup.timer 2>/dev/null)" = enabled ]; then backup_set=1; fi
  if age="$(age_of "$BACKUP_FILE")"; then parts+=("last backup $age"); elif [ "$backup_set" = 1 ]; then parts+=("last backup: none recorded"); fi
  if age="$(age_of "$RESTORE_FILE")"; then parts+=("last restore test $age"); elif [ "$backup_set" = 1 ]; then parts+=("last restore test: none recorded"); fi

  # Cloudflare figures: only with a token and an account id; skipped without a word when the token is not set.
  if [ -n "$CF_TOKEN" ]; then
    since="$(date -u -d "@$(( NOW - 86400 ))" +%Y-%m-%dT00:00:00Z)"; until="$(date -u -d "@$NOW" +%Y-%m-%dT00:00:00Z)"
    if [ -z "$CF_ACCOUNT" ]; then
      parts+=("Cloudflare: CLOUDFLARE_ACCOUNT_ID is not set")
    else
      answer="$(cf_query "$(printf '{"query":"query($a:String!,$s:Time!,$e:Time!){viewer{accounts(filter:{accountTag:$a}){workersInvocationsAdaptive(limit:10000,filter:{datetime_geq:$s,datetime_lt:$e}){sum{requests}dimensions{scriptName}}}}}","variables":{"a":"%s","s":"%s","e":"%s"}}' "$CF_ACCOUNT" "$since" "$until")")"
      if [[ "$answer" == *'"workersInvocationsAdaptive":['* ]]; then
        requests="$(printf '%s' "$answer" | sum_field requests)"; requests="$(number "$requests" 0)"
        pct=$(( requests * 100 / WORKER_LIMIT ))
        parts+=("Workers $(thousands "$requests") requests yesterday ($pct% of $(thousands "$WORKER_LIMIT"))")
        [ "$pct" -ge "$WARN_PERCENT" ] && warnings+=("Workers used $pct% of the free daily limit yesterday (docs/WORKER_QUOTA.md)")
      else
        parts+=("Workers: Cloudflare did not answer")
      fi
      answer="$(cf_query "$(printf '{"query":"query($a:String!,$s:Time!,$e:Time!){viewer{accounts(filter:{accountTag:$a}){r2StorageAdaptiveGroups(limit:1000,filter:{datetime_geq:$s,datetime_lt:$e}){max{payloadSize metadataSize}dimensions{bucketName}}}}}","variables":{"a":"%s","s":"%s","e":"%s"}}' "$CF_ACCOUNT" "$since" "$until")")"
      if [[ "$answer" == *'"r2StorageAdaptiveGroups":['* ]]; then
        bytes="$(printf '%s' "$answer" | awk '{ n = split($0, a, /"(payloadSize|metadataSize)":/); s = 0; for (i = 2; i <= n; i++) s += a[i] + 0; printf "%.0f", s }')"
        bytes="$(number "$bytes" 0)"
        pct=$(( bytes / 10000000 / R2_LIMIT_GB ))
        gb="$(awk -v b="$bytes" 'BEGIN { printf "%.1f", b / 1000000000 }')"
        parts+=("R2 $gb GB stored ($pct% of $R2_LIMIT_GB GB)")
        [ "$pct" -ge "$WARN_PERCENT" ] && warnings+=("R2 storage is at $pct% of the free $R2_LIMIT_GB GB")
      else
        parts+=("R2: Cloudflare did not answer")
      fi
    fi
  fi

  local line icon="📋" joined
  joined="$(printf '%s · ' "${parts[@]}")"; joined="${joined% · }"
  line="Guilded daily ($SERVER): $joined."
  if [ "${#warnings[@]}" -gt 0 ]; then
    icon="⚠️"
    line="$line Warning: $(printf '%s; ' "${warnings[@]}" | sed 's/; $//')."
  fi
  post "$icon $line"
}

if [ "${1:-}" = "--daily" ]; then
  if daily_report; then date -u -d "@$NOW" +%F > "$STATE_DIR/daily" 2>/dev/null; log "Daily report sent."; exit 0; fi
  log "The daily report could not be posted."; exit 1
fi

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
if [ "$URL" = off ]; then
  : # no bot on this server (the database server)
elif [ "$deploying" = 1 ]; then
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

# --- postgres (the database server only)
if [ "$POSTGRES_CHECK" = on ]; then
  pg_ok=0; pg_isready -q -t 10 >/dev/null 2>&1 && pg_ok=1
  judge postgres "$pg_ok" "PostgreSQL does not accept connections (pg_isready). See: systemctl status postgresql@18-main" $(( REMIND_HOURS * 3600 ))
fi

# --- failed units (UNIT_PATTERNS: systemd unit patterns, words split, never expanded as file names)
set -f
failed_units="$(systemctl list-units --state=failed --no-legend --plain $UNIT_PATTERNS 2>/dev/null | awk '$1 != "guilded-watchdog.service" {print $1}' | tr '\n' ' ' | sed 's/ *$//')"
set +f
judge units "$([ -z "$failed_units" ] && echo 1 || echo 0)" "failed units: ${failed_units}. See: systemctl status ${failed_units%% *}" $(( REMIND_HOURS * 3600 ))

# --- the daily report: the first round after DAILY_REPORT_HOUR UTC; sent again next round if Discord refused it.
if [ "$DAILY_HOUR" != off ] && [ "$(( 10#$(date -u -d "@$NOW" +%H) ))" -ge "$DAILY_HOUR" ] \
  && [ "$(cat "$STATE_DIR/daily" 2>/dev/null)" != "$(date -u -d "@$NOW" +%F)" ]; then
  if daily_report; then date -u -d "@$NOW" +%F > "$STATE_DIR/daily" 2>/dev/null; log "Daily report sent."
  else log "The daily report could not be posted; next round tries again."; fi
fi

# A failing check is reported above, not by this unit failing (that would only add itself to the failed units).
[ "$FAILED" = 1 ] && log "Round finished with a failing check."
exit 0
