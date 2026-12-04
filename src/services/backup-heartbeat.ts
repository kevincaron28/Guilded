// The off-site backup's last-success times, published on /health (docs/UPTIME_MONITOR.md "Backup freshness").
// scripts/offsite-backup.mjs writes one ISO time per file into systemd's StateDirectory (/var/lib/guilded-backup) after a
// finished backup and after a passed restore test. The bot only reads them; a missing or unreadable file means the field
// is left out, so the outside monitor (scripts/external-uptime.mjs) ignores it instead of alarming.

import { readFileSync } from "node:fs";
import { join } from "node:path";

export const BACKUP_STATE_DIRECTORY = "/var/lib/guilded-backup";
/** The same names as HEARTBEAT_FILES in scripts/offsite-backup.mjs. */
export const BACKUP_HEARTBEAT_FILES = { backupAt: "last-success", restoreTestAt: "last-restore-test" } as const;

export interface BackupHeartbeat { backupAt?: string; restoreTestAt?: string }

function readTime(path: string): string | undefined {
  try {
    const text = readFileSync(path, "utf8").trim();
    const time = Date.parse(text);
    return Number.isFinite(time) ? new Date(time).toISOString() : undefined;
  } catch { return undefined; }
}

/** `backupAt` and `restoreTestAt` for /health, each only when its file holds a readable time. */
export function readBackupHeartbeat(directory = process.env["BACKUP_STATE_DIR"] || BACKUP_STATE_DIRECTORY): BackupHeartbeat {
  const heartbeat: BackupHeartbeat = {};
  for (const [field, file] of Object.entries(BACKUP_HEARTBEAT_FILES) as [keyof BackupHeartbeat, string][]) {
    const time = readTime(join(directory, file));
    if (time) heartbeat[field] = time;
  }
  return heartbeat;
}
