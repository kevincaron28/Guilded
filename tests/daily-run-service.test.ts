import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { ENGINE_VERSION, dailySeed, replay, scoreOf } from "../src/services/daily-run-engine.js";
import { dailyRunFor, dailyRunWeekWinner, streakOf, submitDailyRun } from "../src/services/daily-run.js";

interface Row { id: string; guildId: string; memberId: string; day: string; engineVersion: number; picks: number[]; finished: boolean; won: boolean; rooms: number; hero: string | null; score: number; rounds: number; startedAt: Date; finishedAt: Date | null }

const GUILD = "111111111111111111";
const members = [
  { id: "m1", guildId: "g1", discordUserId: "u1", displayName: "Kev", main: "Lebowski" },
  { id: "m2", guildId: "g1", discordUserId: "u2", displayName: "Ana", main: null },
  { id: "m3", guildId: "g2", discordUserId: "u3", displayName: "Other", main: "Elsewhere" }
];

function fakeDb() {
  const rows: Row[] = [];
  const withMember = (row: Row) => {
    const member = members.find((entry) => entry.id === row.memberId)!;
    return { ...row, member: { displayName: member.displayName, characters: member.main ? [{ name: member.main }] : [] } };
  };
  const matches = (row: Row, where: Record<string, unknown>) => Object.entries(where).every(([key, value]) => {
    if (value && typeof value === "object" && "in" in (value as object)) return ((value as { in: unknown[] }).in).includes(row[key as keyof Row]);
    return row[key as keyof Row] === value;
  });
  const db = {
    rows,
    member: {
      findFirst: async ({ where }: { where: { discordUserId: string; guild: { discordId: string } } }) => {
        const member = members.find((entry) => entry.discordUserId === where.discordUserId && (where.guild.discordId === GUILD ? entry.guildId === "g1" : entry.guildId === "g2"));
        return member ? { id: member.id, guildId: member.guildId } : null;
      }
    },
    dailyDungeonRun: {
      findUnique: async ({ where }: { where: { memberId_day: { memberId: string; day: string } } }) =>
        rows.find((row) => row.memberId === where.memberId_day.memberId && row.day === where.memberId_day.day) ?? null,
      findMany: async ({ where, orderBy }: { where: Record<string, unknown>; orderBy?: unknown }) => {
        let list = rows.filter((row) => matches(row, where)).map(withMember);
        if (Array.isArray(orderBy)) list = list.sort((a, b) => b.score - a.score);
        else if (orderBy) list = list.sort((a, b) => b.day.localeCompare(a.day));
        return list;
      },
      upsert: async ({ where, create, update }: { where: { memberId_day: { memberId: string; day: string } }; create: Omit<Row, "id">; update: Partial<Row> }) => {
        const found = rows.find((row) => row.memberId === where.memberId_day.memberId && row.day === where.memberId_day.day);
        if (found) { Object.assign(found, update); return found; }
        const row = { id: `r${rows.length + 1}`, ...create } as Row;
        rows.push(row);
        return row;
      }
    }
  };
  return db;
}

// 2026-12-07 15:00 UTC is Dungeon day 2026-12-07.
const NOW = new Date("2026-12-07T15:00:00Z");
const DAY = "2026-12-07";
const full = replay(dailySeed(DAY), [0, 0, 0, 0, 0])!.picks;

afterEach(() => { delete process.env["DAILY_RUN"]; });

describe("Daily Dungeon Run service", () => {
  it("gives today's seed and no run before the first pick", async () => {
    const db = fakeDb();
    const answer = await dailyRunFor(db as never, "u1", GUILD, () => true, NOW);
    expect(answer).toMatchObject({ enabled: true, member: true, day: DAY, seed: dailySeed(DAY), engineVersion: ENGINE_VERSION, nextDayAt: "2026-12-08T10:00:00.000Z", me: null, board: [], week: [] });
  });

  it("answers a stranger or a bad guild id without data", async () => {
    const db = fakeDb();
    expect((await dailyRunFor(db as never, "u9", GUILD, () => true, NOW)).member).toBe(false);
    expect((await dailyRunFor(db as never, "u1", "not-a-guild", () => true, NOW)).member).toBe(false);
    expect((await dailyRunFor(db as never, "u1", GUILD, () => false, NOW)).member).toBe(false);
  });

  it("stores the picks as the run goes, scores it at the end and closes the day", async () => {
    const db = fakeDb();
    const first = await submitDailyRun(db as never, "u1", { guild: GUILD, day: DAY, engineVersion: ENGINE_VERSION, picks: [0] }, () => true, NOW);
    expect(first.status).toBe("ok");
    expect(db.rows[0]).toMatchObject({ picks: [0], finished: false, score: 0, hero: "warrior" });
    const done = await submitDailyRun(db as never, "u1", { guild: GUILD, day: DAY, engineVersion: ENGINE_VERSION, picks: full }, () => true, NOW);
    expect(done.status).toBe("ok");
    const expected = scoreOf(replay(dailySeed(DAY), full)!);
    expect(db.rows[0]).toMatchObject({ finished: true, score: expected });
    if (done.status === "ok") {
      expect(done.answer.me).toMatchObject({ finished: true, score: expected });
      expect(done.answer.board).toEqual([{ name: "Lebowski", score: expected, won: false, rooms: 4, hero: "warrior", me: true }]);
      expect(done.answer.streak).toEqual({ current: 1, best: 1 });
    }
    // The same final picks again are fine (a retry); anything else is refused.
    expect((await submitDailyRun(db as never, "u1", { guild: GUILD, day: DAY, engineVersion: ENGINE_VERSION, picks: full }, () => true, NOW)).status).toBe("ok");
    expect((await submitDailyRun(db as never, "u1", { guild: GUILD, day: DAY, engineVersion: ENGINE_VERSION, picks: [1] }, () => true, NOW)).status).toBe("conflict");
  });

  it("refuses a different earlier choice, a wrong version, a closed day and bad picks", async () => {
    const db = fakeDb();
    await submitDailyRun(db as never, "u1", { guild: GUILD, day: DAY, engineVersion: ENGINE_VERSION, picks: [0, 1] }, () => true, NOW);
    expect((await submitDailyRun(db as never, "u1", { guild: GUILD, day: DAY, engineVersion: ENGINE_VERSION, picks: [1, 1, 0] }, () => true, NOW)).status).toBe("conflict");
    expect((await submitDailyRun(db as never, "u1", { guild: GUILD, day: DAY, engineVersion: ENGINE_VERSION + 1, picks: [0, 1, 0] }, () => true, NOW)).status).toBe("version");
    expect((await submitDailyRun(db as never, "u2", { guild: GUILD, day: "2026-12-05", engineVersion: ENGINE_VERSION, picks: [0] }, () => true, NOW)).status).toBe("closed");
    expect((await submitDailyRun(db as never, "u2", { guild: GUILD, day: DAY, engineVersion: ENGINE_VERSION, picks: [3] }, () => true, NOW)).status).toBe("invalid");
    expect((await submitDailyRun(db as never, "u2", { guild: GUILD, day: DAY, engineVersion: ENGINE_VERSION, picks: [] }, () => true, NOW)).status).toBe("invalid");
    expect((await submitDailyRun(db as never, "u2", { guild: GUILD, day: DAY, engineVersion: ENGINE_VERSION, picks: [0, 0, 0, 0, 0, 0] }, () => true, NOW)).status).toBe("invalid");
    expect((await submitDailyRun(db as never, "u9", { guild: GUILD, day: DAY, engineVersion: ENGINE_VERSION, picks: [0] }, () => true, NOW)).status).toBe("gone");
  });

  it("lets yesterday's open run finish for two hours after the change of day, not a new one", async () => {
    const db = fakeDb();
    const evening = new Date("2026-12-08T09:30:00Z"); // still 2026-12-07
    await submitDailyRun(db as never, "u1", { guild: GUILD, day: DAY, engineVersion: ENGINE_VERSION, picks: [0] }, () => true, evening);
    const after = new Date("2026-12-08T11:00:00Z"); // 2026-12-08, within the grace
    const answer = await dailyRunFor(db as never, "u1", GUILD, () => true, after);
    expect(answer.day).toBe("2026-12-08");
    expect(answer.me?.day).toBe(DAY);
    expect((await submitDailyRun(db as never, "u1", { guild: GUILD, day: DAY, engineVersion: ENGINE_VERSION, picks: full }, () => true, after)).status).toBe("ok");
    expect((await submitDailyRun(db as never, "u2", { guild: GUILD, day: DAY, engineVersion: ENGINE_VERSION, picks: [0] }, () => true, after)).status).toBe("closed");
    const late = new Date("2026-12-08T12:30:00Z");
    await submitDailyRun(db as never, "u2", { guild: GUILD, day: "2026-12-08", engineVersion: ENGINE_VERSION, picks: [0] }, () => true, late);
    expect(db.rows.find((row) => row.memberId === "m2")?.day).toBe("2026-12-08");
  });

  it("keeps the boards inside the member's guild and adds up the week", async () => {
    const db = fakeDb();
    const push = (memberId: string, guildId: string, day: string, score: number) =>
      db.rows.push({ id: `${memberId}${day}`, guildId, memberId, day, engineVersion: 1, picks: [0], finished: true, won: false, rooms: 3, hero: "mage", score, rounds: 20, startedAt: NOW, finishedAt: NOW });
    push("m1", "g1", DAY, 3000); push("m2", "g1", DAY, 5000); push("m3", "g2", DAY, 9000);
    push("m1", "g1", "2026-12-06", 4000); push("m1", "g1", "2026-11-20", 9000);
    const answer = await dailyRunFor(db as never, "u2", GUILD, () => true, NOW);
    expect(answer.board.map((row) => [row.name, row.score, row.me])).toEqual([["Ana", 5000, true], ["Lebowski", 3000, false]]);
    expect(answer.week.map((row) => [row.name, row.total, row.runs])).toEqual([["Lebowski", 7000, 2], ["Ana", 5000, 1]]);
    expect(await dailyRunWeekWinner(db as never, "g1", new Date("2026-12-01T10:00:00Z"), new Date("2026-12-08T10:00:00Z"))).toEqual({ name: "Lebowski", total: 7000, runs: 2 });
    expect(await dailyRunWeekWinner(db as never, "g1", new Date("2026-11-01T10:00:00Z"), new Date("2026-11-08T10:00:00Z"))).toBeNull();
    // The weekly report's window (Tuesday 15:00 to Tuesday 15:00 UTC) counts Tuesday's Dungeon day to Monday's, never the new day.
    db.rows.push({ id: "m2new", guildId: "g1", memberId: "m2", day: "2026-12-08", engineVersion: 1, picks: [0], finished: true, won: true, rooms: 5, hero: "mage", score: 9000, rounds: 20, startedAt: NOW, finishedAt: NOW });
    expect(await dailyRunWeekWinner(db as never, "g1", new Date("2026-12-01T15:00:00Z"), new Date("2026-12-08T15:00:00Z"))).toEqual({ name: "Lebowski", total: 7000, runs: 2 });
    expect(await dailyRunWeekWinner(db as never, "g1", new Date("2026-12-08T15:00:00Z"), new Date("2026-12-15T15:00:00Z"))).toEqual({ name: "Ana", total: 9000, runs: 1 });
  });

  it("is off with DAILY_RUN=off", async () => {
    process.env["DAILY_RUN"] = "off";
    const db = fakeDb();
    expect((await dailyRunFor(db as never, "u1", GUILD, () => true, NOW)).enabled).toBe(false);
    expect((await submitDailyRun(db as never, "u1", { guild: GUILD, day: DAY, engineVersion: ENGINE_VERSION, picks: [0] }, () => true, NOW)).status).toBe("gone");
    expect(await dailyRunWeekWinner(db as never, "g1", NOW, NOW)).toBeNull();
  });

  it("counts streaks of consecutive days", () => {
    expect(streakOf([], DAY)).toEqual({ current: 0, best: 0 });
    expect(streakOf(["2026-12-06", "2026-12-05"], DAY)).toEqual({ current: 2, best: 2 });
    expect(streakOf([DAY, "2026-12-06", "2026-12-04", "2026-12-03", "2026-12-02"], DAY)).toEqual({ current: 2, best: 3 });
    expect(streakOf(["2026-12-05"], DAY)).toEqual({ current: 0, best: 1 });
  });

  it("is routed, allow-listed by the Worker and deleted with the member's data", () => {
    expect(readFileSync("src/companion-api.ts", "utf8")).toContain('url.pathname === "/api/v1/me/daily-run"');
    expect(readFileSync("worker/index.mjs", "utf8")).toContain('["/api/v1/me/daily-run", ["GET", "POST"]]');
    expect(readFileSync("src/services/data-deletion.ts", "utf8")).toContain("tx.dailyDungeonRun.deleteMany");
  });
});
