# Restore drill

A real production dump, restored into a new scratch database, timed, counted and dropped.

## Result: 3 December 2026

| | |
|---|---|
| Dump | `guilded-20261203-0917.dump`, the nightly dump of 09:17 UTC kept on the bot server |
| Size | 6,852,684 bytes (custom format), 68 MB once restored (live database: 76 MB) |
| Restored on | the database server, PostgreSQL 18.7, 1 GB machine |
| Checks | exit code 0 with `--exit-on-error`; 201 tables (the dump lists 201 with data); 100,864 rows; 234 migrations, latest `20270327090000_armory_outside_guilds`; 0 invalid indexes; copy checksum identical |
| Afterwards | scratch database dropped, dump copy removed, `/health` ok |

| Time | Quiet machine (14:23 UTC) | While the Goblin collector ran (12:34 UTC) |
|---|---|---|
| Copy to the database server | 5 s | 4 s |
| Create the scratch database | 1.9 s | 3.4 s |
| **`pg_restore`** | **12.0 s** | 49.5 s |
| Create, restore and count together | 17.2 s | 59.6 s |

Both runs restored the same dump.

| Table | Restored | Off-site manifest of 03:49 UTC the same day |
|---|---|---|
| Guild | 10 | 10 |
| Member | 169 | 169 |
| Character | 140 | 139 |
| GuildSettings | 10 | 10 |
| DungeonRun | 797 | 795 |
| DungeonRunPlayer | 4104 | 4098 |
| DungeonPointTransaction | 450 | 449 |
| DuelResult | 4 | 4 |
| AuditLog | 5002 | 4978 |

The manifest is 5.5 hours older than the dump, so slightly higher restored counts are expected. The live database was
not queried.

The first run overlapped the collector (the first version of the guard looked for the wrong service state). The script
below now refuses in that case, and the second run is that script, run with the steps below.

**What this does not prove**

- The **off-site R2 copy** has not been decrypted and restored. Only the dump on the bot server was. The monthly test on
  the server downloads the newest R2 dump and checks its checksum, but does not restore it: no restore-test private key
  is installed there. See owner step 1.
- These times are the database only. Rebuilding a lost server (new VM, PostgreSQL, settings, secrets) has not been
  rehearsed or timed.
- The dump is nightly: up to 24 hours of data can be lost.

## Run it again

From Git Bash on the owner's PC, in the repository folder. `guilded-bot` and `guilded-db` are the SSH aliases from
[UPTIME_MONITOR.md](UPTIME_MONITOR.md#2-copy-the-files-owners-pc) (the addresses are not written in this repository).
The dump goes from one server to the other without being written on the PC. It holds members' data: do not save a copy.

Pick a time when the Goblin collector is not running (it starts around :30 and :45 and can take 20 minutes):

```bash
ssh guilded-db 'systemctl show -p ActiveState --value goblin-collector.service'   # "inactive" is good
```

Then:

```bash
set -o pipefail
# 1. The newest nightly dump (the folder is root-only, so root must expand the pattern)
DUMP=$(ssh guilded-bot "sudo sh -c 'ls -1 /var/backups/guilded-db/guilded-*.dump' | tail -1"); echo "$DUMP"
# Stop here if that printed nothing.
ssh guilded-bot "sudo sha256sum ${DUMP:?no dump found}"
# 2. Copy it to a private folder on the database server
ssh guilded-db 'sudo install -d -m 700 -o postgres -g postgres /var/tmp/guilded-drill'
time (ssh guilded-bot "sudo cat ${DUMP:?no dump found}" | ssh guilded-db "sudo -u postgres sh -c 'umask 077; cat > /var/tmp/guilded-drill/drill.dump'")
# 3. Restore, count, drop the scratch database, remove the copy
ssh guilded-db 'bash -s' < scripts/restore-drill.sh
# 4. Only the usual databases are left
ssh guilded-db 'sudo -u postgres psql -Atc "select datname from pg_database order by 1"'
```

Compare the checksum from step 1 with the `dump sha256` line. [scripts/restore-drill.sh](../scripts/restore-drill.sh)
only ever creates and drops a database whose name starts with `guilded_drill_`; it never touches `guilded`. If the SSH
session drops half-way, look for a leftover with step 4 and remove it with
`sudo -u postgres dropdb guilded_drill_...`, then `sudo rm -rf /var/tmp/guilded-drill`.

Do this every few months, and after a PostgreSQL major upgrade.

## Owner's steps

1. **Prove the off-site copy opens with your recovery key** (about 10 minutes, on your PC). Download the newest
   `daily/guilded-YYYY-MM-DD.dump.enc` from the R2 dashboard, then:

   ```powershell
   node scripts/offsite-backup.mjs decrypt guilded-2026-12-03.dump.enc guilded.dump "$env:USERPROFILE\Documents\guilded-backup-keys\recovery.private.pem"
   ```

   "Decrypted and authenticated" is the proof. Delete both files afterwards (they hold members' data).
2. **Rotate the R2 keys.** In Cloudflare R2, create a new token with Object Read & Write limited to the
   `guilded-backups` bucket only, put it in `/etc/guilded-backup.env` on the bot server, run
   `sudo systemctl start guilded-offsite-backup.service`, check `{"stored":...}` in its journal, then delete the old
   token. Give the Goblin collector its own token that cannot reach `guilded-backups`. Remove the old
   `/etc/guilded-backup.env.save*` copies on the server, which may still hold a key.
3. **Add a bucket lock** on `guilded-backups`, so a stolen server key cannot delete the copies. The nightly run prunes
   dailies that are about 14 days old, so lock the `daily/` prefix for 13 days (and `monthly/` for longer if you like).
   A second backup run on the same day will then be refused. Check the backup journal for a few nights.
4. **Password-manager copy**, plus one offline copy: the Oracle SSH key, `recovery.private.pem`, and the contents of
   `/opt/guilded/.env.local`, `/etc/guilded-backup.env`, `/etc/guilded-uptime.env` and the collector's
   `collector.env`. None of these is in any backup.
