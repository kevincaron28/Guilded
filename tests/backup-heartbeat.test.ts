import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BACKUP_HEARTBEAT_FILES, readBackupHeartbeat } from "../src/services/backup-heartbeat.js";
import { HEARTBEAT_FILES, writeHeartbeat } from "../scripts/offsite-backup.mjs";
import { healthProblem } from "../scripts/external-uptime.mjs";

const scratch = () => mkdtempSync(join(tmpdir(), "heartbeat-test-"));

describe("backup heartbeat", () => {
  it("uses the same file names on both sides", () => {
    expect(Object.values(BACKUP_HEARTBEAT_FILES)).toEqual([HEARTBEAT_FILES.backup, HEARTBEAT_FILES.restoreTest]);
  });

  it("is written by the backup script and read back for /health as fields the uptime monitor judges", () => {
    const dir = scratch();
    try {
      expect(readBackupHeartbeat(dir)).toEqual({});
      const when = new Date("2026-12-08T09:30:00.000Z");
      expect(writeHeartbeat("backup", when, dir)).toBe(true);
      expect(readFileSync(join(dir, "last-success"), "utf8")).toBe("2026-12-08T09:30:00.000Z\n");
      expect(readBackupHeartbeat(dir)).toEqual({ backupAt: "2026-12-08T09:30:00.000Z" });
      writeHeartbeat("restoreTest", new Date("2026-12-01T04:00:00.000Z"), dir);
      const heartbeat = readBackupHeartbeat(dir);
      expect(heartbeat).toEqual({ backupAt: "2026-12-08T09:30:00.000Z", restoreTestAt: "2026-12-01T04:00:00.000Z" });
      const health = (fields: object) => JSON.stringify({ ok: true, ...fields });
      expect(healthProblem(health(heartbeat), Date.parse("2026-12-09T00:00:00Z"))).toBeNull();
      expect(healthProblem(health(heartbeat), Date.parse("2026-12-10T00:00:00Z"))).toMatch(/backup is 39 hours old/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("leaves out a missing or unreadable time and never fails without a directory", () => {
    const dir = scratch();
    try {
      writeFileSync(join(dir, "last-success"), "not a time\n");
      expect(readBackupHeartbeat(dir)).toEqual({});
      expect(readBackupHeartbeat(join(dir, "missing"))).toEqual({});
      expect(writeHeartbeat("backup", new Date(), undefined)).toBe(false);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
