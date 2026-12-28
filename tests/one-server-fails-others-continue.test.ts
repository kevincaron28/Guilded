import { describe, expect, it, vi } from "vitest";
import { publishGuildRuns, type PublicRunStore } from "../src/services/public-runs.js";
import { rotateOfficialSeasons, type OfficialWindow } from "../src/services/official-seasons.js";
import { finalizeClosingSeasons } from "../src/services/dungeon-admin.js";
vi.mock("../src/services/dungeon-stats.js", async (original) => ({ ...await original<object>(), leaderboard: async () => [] }));
vi.mock("../src/services/dungeon-rating.js", async (original) => ({ ...await original<object>(), dungeonRating: async () => [] }));
import { provisionalSeasonRules } from "../src/services/dungeon-bracket-season.js";

// 28 December 2026: one failing server, or a fixed "newest N" window, used to starve the rest of a shared job at every pass.
const now = new Date("2026-11-20T20:00:00Z"), end = Math.floor(now.getTime() / 1000) - 3600;
const row = (guildId: string, i: number) => ({ guildId, runRef: `QG-${guildId}-${i}`, createdAt: now, protocolVersion: 1, state: "COMPLETED", instanceId: 389, dungeonName: "Ragefire Chasm", difficultyId: 1,
  startedAt: new Date((end - i * 3000 - 1500) * 1000), endedAt: new Date((end - i * 3000) * 1000), reporters: 1, recorder: null, completedBy: "final boss", reporterNames: ["Kev Gold"], competitionData: { encounters: [] },
  players: [{ character: "Kev Gold", member: null, class: "MAGE", role: "DPS", deaths: 0, presentSec: 1500, inGuild: true, guild: null }] });
function database(rows: ReturnType<typeof row>[], guilds: string[]) {
  return { guildSettings: { findMany: async () => guilds.map((guildId) => ({ guildId, publicDungeonRunsSince: null, guild: { gameEdition: "forever" } })) }, officialSeason: { findFirst: async () => null },
    dungeonRun: { findMany: async ({ where, take }: { where: { guildId: string; runRef?: { notIn: string[] } }; take?: number }) => rows.filter((r) => r.guildId === where.guildId && !where.runRef?.notIn.includes(r.runRef)).sort((a, b) => +b.endedAt - +a.endedAt).slice(0, take) } } as never;
}
function memory(fail?: string) {
  const refs: { key: string; ref: string }[] = [];
  const store = { findRun: async () => null, createRun: async (s: { runRef: string }, u: { key: string }) => { if (u.key === fail) throw Object.assign(new Error("timeout"), { code: "P2028" }); refs.push({ key: u.key, ref: s.runRef }); },
    addUpload: async () => ({ agree: true, duplicate: true }), uploadsSince: async () => 0, storedRefs: async (key: string) => refs.filter((r) => r.key === key).map((r) => r.ref).slice(-500) } as unknown as PublicRunStore;
  return { refs, store };
}

describe("one server that fails does not hold back the others", () => {
  it("public runs: a run uploaded late still reaches the public boards when the guild has 200 newer runs", async () => {
    const m = memory(), rows = Array.from({ length: 210 }, (_, i) => row("g1", i));
    for (let tick = 0; tick < 3; tick++) await publishGuildRuns(database(rows, ["g1"]), m.store, now);
    expect(m.refs.length).toBe(210);
  });
  it("public runs: the other guilds still publish, and the failure is reported", async () => {
    const m = memory("guild:g1");
    const failed = vi.fn();
    expect(await publishGuildRuns(database([row("g1", 0), row("g2", 0)], ["g1", "g2"]), m.store, now, failed)).toBe(1);
    expect(m.refs.map((r) => r.key)).toEqual(["guild:g2"]);
    expect(failed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: "P2028" }), "g1");
  });
  it("season change: the others move and are returned for their cards", async () => {
    const windows = [{ number: 3, name: "Season 3", start: new Date(now.getTime() - 1000), end: null, rules: { rules: provisionalSeasonRules().rules, additions: [] } }] as unknown as OfficialWindow[];
    const started: string[] = [];
    const db = { guildSettings: { findMany: async () => ["bad", "good"].map((guildId) => ({ guildId, guild: { discordId: guildId } })) }, dungeonSeason: { findFirst: async () => null } } as never;
    const start = vi.fn(async (guildId: string) => { if (guildId === "bad") throw new Error("Mixed active season policies require review before rotation."); started.push(guildId); });
    const failed = vi.fn();
    expect(await rotateOfficialSeasons(db, windows, now, () => true, async () => undefined, start as never, failed)).toEqual([{ guildId: "good", season: "Season 3", ended: null }]);
    expect(started).toEqual(["good"]);
    expect(failed).toHaveBeenCalledExactlyOnceWith(expect.any(Error), "bad");
    // Nothing moves without the backup: when it fails, no server is touched and the job hears it once.
    start.mockClear(); failed.mockClear();
    const backup = vi.fn(async () => { throw new Error("disk full"); });
    await expect(rotateOfficialSeasons(db, windows, now, () => true, backup, start as never, failed)).rejects.toThrow("disk full");
    expect([backup.mock.calls.length, start.mock.calls.length, failed.mock.calls.length]).toEqual([1, 0, 0]);
  });
  it("season results: the others are finalized and returned for their cards, with a minute for a busy guild", async () => {
    const timeouts: unknown[] = [];
    const seasons = ["bad", "good"].map((id) => ({ id, guildId: id, status: "CLOSING", endsAt: new Date(now.getTime() - 10 * 86_400_000), startsAt: new Date(0), ratingRules: { evidencePolicy: "current-v2" }, guild: { discordId: id } }));
    const db = { dungeonSeason: { findMany: async () => seasons },
      $transaction: async (work: (tx: unknown) => Promise<unknown>, options: { timeout?: number }) => { timeouts.push(options.timeout); return work({ $executeRaw: async () => 0,
        dungeonSeason: { findFirst: async ({ where }: { where: { id: string } }) => { if (where.id === "bad") throw Object.assign(new Error("expired"), { code: "P2028" }); return seasons[1]; }, update: async () => ({}) },
        member: { count: async () => 0 }, guildSettings: { findUnique: async () => null } }); } } as never;
    const failed = vi.fn();
    expect(await finalizeClosingSeasons(db, now, undefined, failed)).toEqual(["good"]);
    expect(failed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: "P2028" }), "bad");
    expect(timeouts).toEqual([60_000, 60_000]);
  });
});
