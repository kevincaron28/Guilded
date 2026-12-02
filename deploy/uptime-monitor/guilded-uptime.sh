#!/usr/bin/env bash
# Guilded uptime check, run by cron every 10 minutes on a server that is NOT the bot's (docs/UPTIME_MONITOR.md).
# Posts to a Discord webhook when /health stops answering "ok", once an hour while it stays down, and when it is back.
# Needs only bash and curl. Reads nothing but the public address; writes only its own state file.
#   guilded-uptime.sh         one check
#   guilded-uptime.sh --test  post a test message, to prove the webhook works
set -u

ENV_FILE="${GUILDED_UPTIME_ENV:-/etc/guilded-uptime.env}"
STATE="${GUILDED_UPTIME_STATE:-/var/lib/guilded-uptime/state}"

# Read, not sourced: the file holds values, never commands. A Windows line ending is dropped.
setting() { grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '\r"' ; }

URL="$(setting HEALTH_URL)"; URL="${URL:-https://guildedwow.com/health}"
WEBHOOK="$(setting DISCORD_WEBHOOK_URL)"
RETRY_WAIT="${GUILDED_UPTIME_WAIT:-20}"
REMIND_SECONDS=3600

log() { echo "$1"; command -v logger >/dev/null 2>&1 && logger -t guilded-uptime -- "$1"; return 0; }

if [ -z "$WEBHOOK" ]; then log "No DISCORD_WEBHOOK_URL in $ENV_FILE: nothing can be alerted."; exit 2; fi

# The webhook address is a secret: it goes to curl on standard input, so it is never in the process list or a log.
# The text is built only from this script's own words, the public address and a status code.
post() {
  printf 'url = "%s"\n' "$WEBHOOK" | curl -K - -fsS --max-time 20 -o /dev/null \
    -H 'content-type: application/json' \
    --data "{\"content\":\"$1\",\"allowed_mentions\":{\"parse\":[]}}" 2>/dev/null
}

if [ "${1:-}" = "--test" ]; then
  if post "✅ Guilded uptime monitor: test message. It checks <$URL> every 10 minutes."; then log "Test message sent."; exit 0; fi
  log "The test message could not be posted. Check the webhook address."; exit 1
fi

# Three tries about 20 seconds apart, so a restart or a network blip is not an outage.
CODE=000
BODY=""
up=0
for attempt in 1 2 3; do
  answer="$(curl -sS --max-time 20 -w '\n%{http_code}' "$URL" 2>/dev/null || true)"
  CODE="${answer##*$'\n'}"
  BODY="${answer%$'\n'*}"
  if [ "$CODE" = 200 ] && [[ "$BODY" == *'"ok":true'* ]]; then up=1; break; fi
  [ "$attempt" = 3 ] || sleep "$RETRY_WAIT"
done

NOW="$(date +%s)"
read -r WAS SINCE ALERTED 2>/dev/null < "$STATE" || true
WAS="${WAS:-up}"; SINCE="${SINCE:-$NOW}"; ALERTED="${ALERTED:-0}"

save() { echo "$1" > "$STATE" || log "Could not write $STATE."; }

# The state changes only after Discord accepted the message, so a message that failed is sent again next time.
if [ "$up" = 1 ]; then
  if [ "$WAS" = down ]; then
    if post "✅ Guilded is back: <$URL> answers again after about $(( (NOW - SINCE) / 60 )) minutes."; then save "up"; log "Recovered."
    else log "Recovered, but the message could not be posted."; fi
  else
    save "up"
  fi
  exit 0
fi

REASON="HTTP $CODE"
[ "$CODE" = 000 ] && REASON="no answer"
[[ "$BODY" == *'"database":"unavailable"'* ]] && REASON="$REASON, database unavailable"

if [ "$WAS" != down ]; then
  if post "🔴 Guilded is down: <$URL> ($REASON), 3 tries."; then save "down $NOW $NOW"; log "Down ($REASON): alerted."
  else log "Down ($REASON), and the alert could not be posted."; fi
elif (( NOW - ALERTED >= REMIND_SECONDS )); then
  if post "🔴 Guilded is still down after about $(( (NOW - SINCE) / 60 )) minutes ($REASON)."; then save "down $SINCE $NOW"; fi
  log "Still down ($REASON)."
else
  log "Still down ($REASON)."
fi
exit 1
