#!/usr/bin/env bash
# Restore drill (docs/RESTORE_DRILL.md). Runs on the database server: restores /var/tmp/guilded-drill/drill.dump
# into a NEW scratch database, counts rows, then drops that database and removes the dump copy. It never reads or
# changes the live database.
set -euo pipefail
DUMP=/var/tmp/guilded-drill/drill.dump
DB="guilded_drill_$(date -u +%Y%m%d%H%M%S)"
pg() { sudo -u postgres "$@"; }
now() { date +%s.%N; }
since() { awk -v a="$1" -v b="$(now)" 'BEGIN { printf "%.1f", b - a }'; }

CREATED=0
cleanup() {
  if [ "$CREATED" = 1 ]; then
    case "$DB" in guilded_drill_*) pg dropdb --if-exists "$DB" && echo "dropped $DB" ;; esac
  fi
  sudo rm -rf /var/tmp/guilded-drill && echo "removed the dump copy"
}
trap cleanup EXIT

# A running oneshot service is "activating", not "active", so compare the state itself.
case "$(systemctl show -p ActiveState --value goblin-collector.service)" in
  active|activating) echo "The Goblin collector is running; try again when it has finished."; exit 1 ;;
esac
[ "$(pg psql -XAtc "select count(*) from pg_database where datname = '$DB'")" = 0 ] || { echo "$DB already exists"; exit 1; }

echo "dump bytes: $(sudo stat -c %s "$DUMP")"
echo "dump sha256: $(sudo sha256sum "$DUMP" | cut -d' ' -f1)"
echo "tables with data in the dump: $(pg pg_restore --list "$DUMP" | grep -c ' TABLE DATA ')"
echo "memory before (MB available): $(free -m | awk '/^Mem:/ { print $7 }')"

start="$(now)"
pg createdb --template=template0 "$DB"
CREATED=1
pg psql -XAtqc "revoke connect on database $DB from public"
echo "create seconds: $(since "$start")"

restore="$(now)"
pg nice -n 10 pg_restore --no-owner --no-privileges --exit-on-error --dbname "$DB" "$DUMP"
echo "restore seconds: $(since "$restore")"

count="$(now)"
for table in Guild Member Character GuildSettings DungeonRun DungeonRunPlayer DungeonPointTransaction DuelResult AuditLog; do
  echo "count $table $(pg psql -X -d "$DB" -Atc "select count(*) from \"$table\"")"
done
echo "restored tables: $(pg psql -X -d "$DB" -Atc "select count(*) from pg_tables where schemaname = 'public'")"
echo "restored rows, all tables: $(pg psql -X -d "$DB" -Atc "select sum((xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', schemaname, tablename), false, true, '')))[1]::text::bigint) from pg_tables where schemaname = 'public'")"
echo "migrations applied: $(pg psql -X -d "$DB" -Atc 'select count(*) from _prisma_migrations where finished_at is not null and rolled_back_at is null')"
echo "latest migration: $(pg psql -X -d "$DB" -Atc 'select max(migration_name) from _prisma_migrations where finished_at is not null')"
echo "invalid indexes: $(pg psql -X -d "$DB" -Atc 'select count(*) from pg_index where not indisvalid')"
echo "restored size: $(pg psql -XAtc "select pg_size_pretty(pg_database_size('$DB'))")"
echo "count seconds: $(since "$count")"
echo "total seconds: $(since "$start")"
