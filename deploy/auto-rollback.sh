#!/usr/bin/env bash
# Automatic rollback for deploy/update.sh: off unless it is run with --auto-rollback (or GUILDED_AUTO_ROLLBACK=1).
# Needs restore_application and migrations_changed from application-update.sh. Application files and the service unit
# only: the database is never touched, so a deploy that changed the migrations is not rolled back.
ROLLBACK_WAIT_SECONDS="${ROLLBACK_WAIT_SECONDS:-90}"

# auto_rollback <app> <saved previous app> <installed service unit> <health url>
# Returns 0 only when the previous build is back and answers its health check.
auto_rollback() {
  local app="$1" previous="$2" unit="$3" url="$4" waited
  if [ -z "$previous" ] || [ ! -d "$previous" ]; then
    echo "No automatic rollback: the saved previous application is not there."
    return 1
  fi
  if migrations_changed "$previous" "$app"; then
    echo "No automatic rollback: the database migrations changed, and the previous build may not fit the migrated database."
    return 1
  fi
  echo "Rolling back to the previous build: $previous"
  if ! systemctl stop guilded; then echo "Could not stop guilded: nothing was moved."; return 1; fi
  if ! restore_application "$app" "$previous"; then
    echo "Could not restore the previous application; the service is stopped. Inspect $app and $previous."
    return 1
  fi
  echo "The build that failed is kept at $FAILED_APP."
  if [ -f "$app/.recovery-service" ] && ! cmp -s "$app/.recovery-service" "$unit"; then
    if cp -p "$app/.recovery-service" "$unit"; then systemctl daemon-reload || true
    else echo "Could not restore $unit: copy $app/.recovery-service back by hand."; fi
  fi
  # A build that crashed in a loop leaves the unit in the failed state, which would refuse the start.
  systemctl reset-failed guilded >/dev/null 2>&1 || true
  if ! systemctl start guilded; then echo "The previous build did not start: sudo journalctl -u guilded -n 50"; return 1; fi
  for ((waited = 0; waited < ROLLBACK_WAIT_SECONDS; waited++)); do
    if curl -fsS --max-time 5 "$url" >/dev/null 2>&1; then
      echo "The previous build is back and answers its health check."
      return 0
    fi
    sleep 1
  done
  echo "The previous build did not answer healthy either: sudo journalctl -u guilded -n 50"
  return 1
}
