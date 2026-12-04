import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// Backups of the member's Guilded saved files (companion-app/saved-backups.cjs, 9.5.12).
const backups = createRequire(import.meta.url)("../companion-app/saved-backups.cjs");
const HOUR = 3_600_000, DAY = 24 * HOUR;

const made: string[] = [];
afterEach(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }); });
function setup() {
  const base = mkdtempSync(join(tmpdir(), "guilded-backups-"));
  made.push(base);
  const folder = join(base, "WTF", "Account", "ACCOUNT1", "SavedVariables");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "Guilded.lua"), "GuildedDB = { one = 1 }\n");
  writeFileSync(join(folder, "GuildedDungeons.lua"), "GuildedDungeonsDB = {}\n");
  writeFileSync(join(folder, "OtherAddon.lua"), "Other = {}\n");
  return { root: join(base, "userData", "backups"), folder };
}

describe("taking a copy", () => {
  it("copies only the Guilded saved files, under the companion's folder, and lists them with date and size", async () => {
    const { root, folder } = setup();
    const result = await backups.createBackup({ root, folder, reason: "daily", now: new Date("2026-12-04T10:00:00Z") });
    expect(result).toMatchObject({ created: true, files: 2 });
    const list = await backups.listBackups({ root, folder });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ reason: "daily", at: "2026-12-04T10:00:00.000Z", account: "ACCOUNT1" });
    expect(list[0].files.map((file: { name: string }) => file.name)).toEqual(["Guilded.lua", "GuildedDungeons.lua"]);
    expect(list[0].size).toBe("GuildedDB = { one = 1 }\n".length + "GuildedDungeonsDB = {}\n".length);
    expect(root.includes("userData")).toBe(true);
  });

  it("never copies the same bytes twice, honours the hourly limit, and says when there is nothing to copy", async () => {
    const { root, folder } = setup();
    const at = new Date("2026-12-04T10:00:00Z");
    await backups.createBackup({ root, folder, reason: "standings", now: at });
    expect(await backups.createBackup({ root, folder, reason: "daily", now: new Date(at.getTime() + 2 * HOUR) })).toMatchObject({ created: false, skipped: "unchanged" });
    writeFileSync(join(folder, "Guilded.lua"), "GuildedDB = { two = 2 }\n");
    expect(await backups.createBackup({ root, folder, reason: "standings", now: new Date(at.getTime() + 10 * 60_000), minIntervalMs: backups.STANDINGS_INTERVAL_MS })).toMatchObject({ created: false, skipped: "recent" });
    expect(await backups.createBackup({ root, folder, reason: "standings", now: new Date(at.getTime() + 2 * HOUR), minIntervalMs: backups.STANDINGS_INTERVAL_MS })).toMatchObject({ created: true });
    const empty = join(folder, "..", "..", "EMPTY", "SavedVariables");
    expect(await backups.createBackup({ root, folder: empty, reason: "daily" })).toEqual({ created: false, skipped: "no-files" });
  });

  it("is due once a day", async () => {
    const { root, folder } = setup();
    const at = Date.parse("2026-12-04T10:00:00Z");
    expect(await backups.dailyBackupDue({ root, folder, now: at })).toBe(true);
    await backups.createBackup({ root, folder, reason: "daily", now: new Date(at) });
    expect(await backups.dailyBackupDue({ root, folder, now: at + 2 * HOUR })).toBe(false);
    expect(await backups.dailyBackupDue({ root, folder, now: at + DAY })).toBe(true);
  });
});

describe("rotation", () => {
  it("keeps the last day, one per day for 7 days and one per week for a month, and always the newest", () => {
    const now = Date.parse("2026-12-31T12:00:00Z");
    const list = [];
    for (let hours = 0; hours < 60 * 24; hours += 6) list.push({ id: `b${hours}`, at: new Date(now - hours * HOUR).toISOString() });
    const keep = backups.retainedIds(list, now);
    const kept = list.filter((entry) => keep.has(entry.id)).map((entry) => (now - Date.parse(entry.at)) / HOUR);
    expect(kept.filter((hours) => hours < 24)).toHaveLength(4); // every copy of the last 24 hours
    expect(kept.every((hours) => hours < 31 * 24)).toBe(true); // nothing older than a month
    const days = new Set(kept.filter((hours) => hours < 7 * 24).map((hours) => new Date(now - hours * HOUR).toDateString()));
    expect(days.size).toBeGreaterThanOrEqual(7);
    expect(kept.filter((hours) => hours >= 7 * 24).length).toBeLessThanOrEqual(4);
    expect(kept.length).toBeLessThan(20);
    // A member who stopped playing keeps their last copy whatever its age.
    expect([...backups.retainedIds([{ id: "old", at: new Date(now - 400 * DAY).toISOString() }], now)]).toEqual(["old"]);
  });

  it("prunes old copies from disk when a new one is made", async () => {
    const { root, folder } = setup();
    const start = Date.parse("2026-10-01T12:00:00Z");
    for (let day = 0; day < 45; day++) {
      writeFileSync(join(folder, "Guilded.lua"), `GuildedDB = { day = ${day} }\n`);
      await backups.createBackup({ root, folder, reason: "daily", now: new Date(start + day * DAY) });
    }
    const list = await backups.listBackups({ root, folder });
    expect(list.length).toBeLessThanOrEqual(12);
    expect(list[0].at).toBe(new Date(start + 44 * DAY).toISOString());
    expect(list.every((entry: { at: string }) => start + 44 * DAY - Date.parse(entry.at) < 31 * DAY)).toBe(true);
  }, 60_000);
});

describe("restore", () => {
  it("is refused while WoW runs or when WoW could not be checked, and nothing changes", async () => {
    const { root, folder } = setup();
    const { id } = await backups.createBackup({ root, folder, reason: "daily" });
    writeFileSync(join(folder, "Guilded.lua"), "GuildedDB = { newer = true }\n");
    await expect(backups.restoreBackup({ root, folder, id, wowRunning: true })).rejects.toMatchObject({ code: "wow-running" });
    await expect(backups.restoreBackup({ root, folder, id, wowRunning: undefined })).rejects.toMatchObject({ code: "wow-running" });
    expect(readFileSync(join(folder, "Guilded.lua"), "utf8")).toBe("GuildedDB = { newer = true }\n");
  });

  it("copies the current files first, puts the backup back, and can be undone", async () => {
    const { root, folder } = setup();
    const first = await backups.createBackup({ root, folder, reason: "daily", now: new Date("2026-12-03T10:00:00Z") });
    writeFileSync(join(folder, "Guilded.lua"), "GuildedDB = { lost = true }\n");
    const restored = await backups.restoreBackup({ root, folder, id: first.id, wowRunning: false, now: new Date("2026-12-04T10:00:00Z") });
    expect(restored.restored).toBe(2);
    expect(readFileSync(join(folder, "Guilded.lua"), "utf8")).toBe("GuildedDB = { one = 1 }\n");
    const list = await backups.listBackups({ root, folder });
    expect(list[0]).toMatchObject({ id: restored.undoId, reason: "before-restore" });
    // Undo: the copy made just before brings the replaced file back.
    await backups.restoreBackup({ root, folder, id: restored.undoId, wowRunning: false, now: new Date("2026-12-04T10:05:00Z") });
    expect(readFileSync(join(folder, "Guilded.lua"), "utf8")).toBe("GuildedDB = { lost = true }\n");
    expect(readdirSync(folder).some((name) => name.endsWith(".tmp"))).toBe(false);
  });

  it("refuses a damaged copy or an unknown id without touching the saved files", async () => {
    const { root, folder } = setup();
    const { id } = await backups.createBackup({ root, folder, reason: "daily" });
    const dir = join(root, backups.folderKey(folder), id);
    writeFileSync(join(dir, "Guilded.lua.gz"), "not gzip");
    writeFileSync(join(folder, "Guilded.lua"), "GuildedDB = { keep = true }\n");
    await expect(backups.restoreBackup({ root, folder, id, wowRunning: false })).rejects.toMatchObject({ code: "damaged" });
    await expect(backups.restoreBackup({ root, folder, id: "../../evil", wowRunning: false })).rejects.toMatchObject({ code: "not-found" });
    expect(readFileSync(join(folder, "Guilded.lua"), "utf8")).toBe("GuildedDB = { keep = true }\n");
    expect(existsSync(join(folder, "Guilded.lua"))).toBe(true);
  });
});

describe("wiring", () => {
  const main = readFileSync(new URL("../companion-app/main.cjs", import.meta.url), "utf8");
  it("copies before an addon update, before Standings.lua is written and once a day while WoW is closed", () => {
    expect(main).toMatch(/beforeInstall: \(\) => backupSavedData\("addon-update"\)/);
    expect(main).toMatch(/beforeStandingsWrite: \(engineConfig\) => backupSavedData\("standings"/);
    expect(main).toMatch(/if \(!error && !running\) void maybeDailyBackup\(\)/);
    expect(main).toMatch(/registerIpc\("restore-backup"/);
    expect(JSON.parse(readFileSync("companion-app/package.json", "utf8")).build.files).toEqual(expect.arrayContaining(["saved-backups.cjs", "release-signature.cjs", "release-keys.cjs"]));
  });
  it("writeStandings asks for the copy only when it replaces a file", async () => {
    const source = readFileSync(new URL("../companion/standings.mjs", import.meta.url), "utf8");
    expect(source.match(/await beforeWrite\(options\);/g)).toHaveLength(2);
  });
});
