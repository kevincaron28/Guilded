import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { LEGACY_ENGINE, choose, createRun, dailySeed, decodeLog, encodeLog, replay, scoreOf, step, type HeroId, type RunState } from "../src/services/daily-run-engine.js";
import { dailyRunFor, dailyRunInReports, dailyRunWeekWinner, extendsLog, scoreAbandonedDailyRuns, streakOf, submitDailyRun } from "../src/services/daily-run.js";

interface Row { id: string; guildId: string; memberId: string; day: string; engineVersion: number; picks: number[]; log?: string | null; finished: boolean; won: boolean; rooms: number; hero: string | null; score: number; rounds: number; startedAt: Date; finishedAt: Date | null }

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
    if (value && typeof value === "object" && "lt" in (value as object)) return String(row[key as keyof Row]) < String((value as { lt: string }).lt);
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
      findFirst: async ({ where }: { where: { day: string; log: { startsWith: string }; member: { discordUserId: { not: string } } } }) =>
        rows.find((row) => row.day === where.day && row.finished && row.log?.startsWith(where.log.startsWith) && members.find((m) => m.id === row.memberId)!.discordUserId !== where.member.discordUserId.not) ?? null,
      findUnique: async ({ where }: { where: { memberId_day: { memberId: string; day: string } } }) =>
        rows.find((row) => row.memberId === where.memberId_day.memberId && row.day === where.memberId_day.day) ?? null,
      findMany: async ({ where, orderBy }: { where: Record<string, unknown>; orderBy?: unknown }) => {
        let list = rows.filter((row) => matches(row, where)).map(withMember);
        if (Array.isArray(orderBy)) list = list.sort((a, b) => b.score - a.score);
        else if (orderBy) list = list.sort((a, b) => b.day.localeCompare(a.day));
        return list;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => Object.assign(rows.find((row) => row.id === where.id)!, data),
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
const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000);

afterEach(() => { delete process.env["DAILY_RUN"]; });

/** An encoded log of a simple player on `day`: turns every `turn` steps, takes the first card, stops at `until` steps or the end. */
function playUntil(day: string, hero: HeroId, until = 10_800, turn = 20): string {
  const run: RunState = createRun(dailySeed(day), hero);
  let n = 0;
  while (run.phase !== "done" && run.tick < until) {
    if (run.phase === "levelup") choose(run, 0);
    else step(run, 1 + (Math.floor(n++ / turn) * 5) % 16);
  }
  while (run.phase === "levelup") choose(run, 0);
  return encodeLog(run.log);
}

describe("Daily Dungeon Run service", () => {
  it("gives today's seed and no run before the first pick", async () => {
    const db = fakeDb();
    const answer = await dailyRunFor(db as never, "u1", GUILD, () => true, NOW);
    expect(answer).toMatchObject({ enabled: true, member: true, day: DAY, seed: dailySeed(DAY), engineVersion: LEGACY_ENGINE, nextDayAt: "2026-12-08T10:00:00.000Z", me: null, board: [], week: [] });
  });

  it("answers a stranger or a bad guild id without data", async () => {
    const db = fakeDb();
    expect((await dailyRunFor(db as never, "u9", GUILD, () => true, NOW)).member).toBe(false);
    expect((await dailyRunFor(db as never, "u1", "not-a-guild", () => true, NOW)).member).toBe(false);
    expect((await dailyRunFor(db as never, "u1", GUILD, () => false, NOW)).member).toBe(false);
  });

  it("claims the run with a hero, stores checkpoints, scores the end and closes the day", async () => {
    const db = fakeDb();
    const body = (log?: string, extra: Record<string, unknown> = {}) => ({ guild: GUILD, day: DAY, engineVersion: LEGACY_ENGINE, hero: "rogue", ...(log ? { log } : {}), ...extra });
    expect((await submitDailyRun(db as never, "u1", body(), () => true, NOW)).status).toBe("ok");
    expect(db.rows[0]).toMatchObject({ log: "3.r...", finished: false, score: 0, hero: "rogue", engineVersion: 3 });
    const done = playUntil(DAY, "rogue");
    const half = playUntil(DAY, "rogue", 60 * 30);
    expect((await submitDailyRun(db as never, "u1", body(half), () => true, minutes(1))).status).toBe("ok");
    expect(db.rows[0]).toMatchObject({ log: half, finished: false, score: 0, rounds: 60 });
    const final = await submitDailyRun(db as never, "u1", body(done), () => true, minutes(6));
    expect(final.status).toBe("ok");
    const run = replay(dailySeed(DAY), decodeLog(done)!)!;
    expect(db.rows[0]).toMatchObject({ finished: true, score: scoreOf(run), rooms: run.kills, won: run.bossDown });
    if (final.status === "ok") {
      expect(final.answer.me).toMatchObject({ finished: true, score: scoreOf(run), log: done, kills: run.kills });
      expect(final.answer.board[0]).toMatchObject({ name: "Lebowski", score: scoreOf(run), me: true, kills: run.kills });
      expect(final.answer.streak).toEqual({ current: 1, best: 1 });
    }
    // The same final log again is a retry; anything else is refused.
    expect((await submitDailyRun(db as never, "u1", body(done), () => true, NOW)).status).toBe("ok");
    expect((await submitDailyRun(db as never, "u1", body(half), () => true, NOW)).status).toBe("conflict");
  });

  it("refuses a run longer than the time since it started, and keeps what was played", async () => {
    const db = fakeDb();
    const send = (log: string | undefined, at: Date, final = false) => submitDailyRun(db as never, "u1", { guild: GUILD, day: DAY, engineVersion: LEGACY_ENGINE, hero: "rogue", ...(log ? { log } : {}), final }, () => true, at);
    await send(undefined, NOW);
    const minute = playUntil(DAY, "rogue", 60 * 30);
    expect(await send(minute, new Date(NOW.getTime() + 2_000), true)).toMatchObject({ status: "conflict" });
    expect(db.rows[0]).toMatchObject({ finished: false, rounds: 0 });
    expect((await send(minute, minutes(1), true)).status).toBe("ok");
    // no signal at the start: the first steps arrive late and count from when they were played
    const late = fakeDb();
    const first = (log: string, at: Date) => submitDailyRun(late as never, "u1", { guild: GUILD, day: DAY, engineVersion: LEGACY_ENGINE, hero: "rogue", log }, () => true, at);
    expect((await first(playUntil(DAY, "rogue", 30 * 30), NOW)).status).toBe("ok");
    expect((await first(minute, new Date(NOW.getTime() + 30_000))).status).toBe("ok");
  });

  it("counts a run only for the player who played it, and never calls a standing hero a copy", async () => {
    const db = fakeDb();
    const send = (user: string, hero: HeroId, log: string) => submitDailyRun(db as never, user, { guild: GUILD, day: DAY, engineVersion: LEGACY_ENGINE, hero, log, final: true }, () => true, NOW);
    const mine = playUntil(DAY, "rogue");
    expect((await send("u1", "rogue", mine)).status).toBe("ok");
    expect(await send("u2", "rogue", mine)).toMatchObject({ status: "conflict" });
    expect(await send("u2", "rogue", playUntil(DAY, "rogue", 60 * 30))).toMatchObject({ status: "conflict" });
    expect(db.rows).toHaveLength(1);
    expect((await send("u2", "rogue", playUntil(DAY, "rogue", 10_800, 23))).status).toBe("ok");
    const still = fakeDb(), stand = playUntil(DAY, "mage", 60 * 30, 1e9);
    for (const user of ["u1", "u2"]) expect((await submitDailyRun(still as never, user, { guild: GUILD, day: DAY, engineVersion: LEGACY_ENGINE, hero: "mage", log: stand, final: true }, () => true, NOW)).status).toBe("ok");
  });

  it("sends today's best guildmates' runs as ghosts, never my own", async () => {
    const db = fakeDb();
    const done = playUntil(DAY, "rogue", 50 * 30);
    await submitDailyRun(db as never, "u1", { guild: GUILD, day: DAY, engineVersion: LEGACY_ENGINE, hero: "rogue", log: done, final: true }, () => true, NOW);
    const mine = await dailyRunFor(db as never, "u1", GUILD, () => true, NOW);
    expect(mine.ghosts).toEqual([]);
    const other = await dailyRunFor(db as never, "u2", GUILD, () => true, NOW);
    expect(other.ghosts).toEqual([{ name: "Lebowski", hero: "rogue", log: done, score: db.rows[0]!.score }]);
  });

  it("scores a run given up with final, without the bonus for being alive", async () => {
    const db = fakeDb();
    const half = playUntil(DAY, "warrior", 45 * 30);
    await submitDailyRun(db as never, "u1", { guild: GUILD, day: DAY, engineVersion: LEGACY_ENGINE, hero: "warrior", log: half, final: true }, () => true, NOW);
    expect(db.rows[0]).toMatchObject({ finished: true, score: scoreOf(replay(dailySeed(DAY), decodeLog(half)!)!), rounds: 45 });
  });

  it("refuses other moves, a wrong version, hero or log, and a closed day", async () => {
    const db = fakeDb();
    const a = playUntil(DAY, "mage", 40 * 30), b = playUntil(DAY, "mage", 40 * 30, 7);
    const send = (user: string, extra: Record<string, unknown>) => submitDailyRun(db as never, user, { guild: GUILD, day: DAY, engineVersion: LEGACY_ENGINE, hero: "mage", ...extra }, () => true, NOW);
    expect((await send("u1", { log: a })).status).toBe("ok");
    expect((await send("u1", { log: b })).status).toBe("conflict");
    expect((await send("u1", { hero: "rogue" })).status).toBe("conflict");
    expect((await send("u2", { engineVersion: 1, picks: [0] })).status).toBe("version");
    expect((await send("u2", { hero: "bard" })).status).toBe("invalid");
    expect((await send("u2", { log: "nonsense" })).status).toBe("invalid");
    expect((await send("u2", { log: a, hero: "warrior" })).status).toBe("invalid");
    expect((await send("u2", { log: "3.m.B1." + "0".repeat(5) + "." })).status).toBe("invalid");
    expect((await send("u2", { day: "2026-12-05" })).status).toBe("closed");
    expect((await send("u9", {})).status).toBe("gone");
  });

  it("lets yesterday's open run finish for two hours after the change of day, then scores it as it stands", async () => {
    const db = fakeDb();
    const evening = new Date("2026-12-08T09:30:00Z"); // still 2026-12-07
    const early = playUntil(DAY, "rogue", 30 * 30), later = playUntil(DAY, "rogue", 50 * 30);
    await submitDailyRun(db as never, "u1", { guild: GUILD, day: DAY, engineVersion: LEGACY_ENGINE, hero: "rogue", log: early }, () => true, evening);
    const after = new Date("2026-12-08T11:00:00Z"); // 2026-12-08, within the grace
    const answer = await dailyRunFor(db as never, "u1", GUILD, () => true, after);
    expect(answer.me).toMatchObject({ day: DAY, log: early });
    expect((await submitDailyRun(db as never, "u1", { guild: GUILD, day: DAY, engineVersion: LEGACY_ENGINE, hero: "rogue", log: later }, () => true, after)).status).toBe("ok");
    expect((await submitDailyRun(db as never, "u2", { guild: GUILD, day: DAY, engineVersion: LEGACY_ENGINE, hero: "rogue" }, () => true, after)).status).toBe("closed");
    expect(await scoreAbandonedDailyRuns(db as never, after)).toBe(0);
    expect(await scoreAbandonedDailyRuns(db as never, new Date("2026-12-08T12:30:00Z"))).toBe(1);
    const run = replay(dailySeed(DAY), decodeLog(later)!)!;
    expect(db.rows[0]).toMatchObject({ finished: true, score: scoreOf(run), rounds: 50 });
    expect(await scoreAbandonedDailyRuns(db as never, new Date("2026-12-08T13:30:00Z"))).toBe(0);
  });

  it("knows when a log continues another", () => {
    const base = { hero: "rogue" as HeroId, moves: [1, 10, 3, 5], picks: [0], rerolls: [] };
    expect(extendsLog(base, base)).toBe(true);
    expect(extendsLog(base, { ...base, moves: [1, 10, 3, 9] })).toBe(true);
    expect(extendsLog(base, { ...base, moves: [1, 10, 3, 9, 4, 2], picks: [0, 2], rerolls: [1] })).toBe(true);
    expect(extendsLog(base, { ...base, moves: [1, 10, 3, 4] })).toBe(false);
    expect(extendsLog(base, { ...base, moves: [1, 11, 3, 5] })).toBe(false);
    expect(extendsLog(base, { ...base, picks: [1] })).toBe(false);
    expect(extendsLog(base, { ...base, hero: "mage" })).toBe(false);
    expect(extendsLog({ ...base, rerolls: [0] }, base)).toBe(false);
  });

  it("keeps the boards inside the member's guild and adds up the week", async () => {
    const db = fakeDb();
    const push = (memberId: string, guildId: string, day: string, score: number) =>
      db.rows.push({ id: `${memberId}${day}`, guildId, memberId, day, engineVersion: LEGACY_ENGINE, picks: [0], finished: true, won: false, rooms: 3, hero: "mage", score, rounds: 20, startedAt: NOW, finishedAt: NOW });
    push("m1", "g1", DAY, 3000); push("m2", "g1", DAY, 5000); push("m3", "g2", DAY, 9000);
    push("m1", "g1", "2026-12-06", 4000); push("m1", "g1", "2026-11-20", 9000);
    const answer = await dailyRunFor(db as never, "u2", GUILD, () => true, NOW);
    expect(answer.board.map((row) => [row.name, row.score, row.me])).toEqual([["Ana", 5000, true], ["Lebowski", 3000, false]]);
    expect(answer.week.map((row) => [row.name, row.total, row.runs])).toEqual([["Lebowski", 7000, 2], ["Ana", 5000, 1]]);
    expect(await dailyRunWeekWinner(db as never, "g1", new Date("2026-12-01T10:00:00Z"), new Date("2026-12-08T10:00:00Z"))).toEqual({ name: "Lebowski", total: 7000, runs: 2 });
    expect(await dailyRunWeekWinner(db as never, "g1", new Date("2026-11-01T10:00:00Z"), new Date("2026-11-08T10:00:00Z"))).toBeNull();
    // The weekly report's window (Tuesday 15:00 to Tuesday 15:00 UTC) counts Tuesday's Dungeon day to Monday's, never the new day.
    db.rows.push({ id: "m2new", guildId: "g1", memberId: "m2", day: "2026-12-08", engineVersion: LEGACY_ENGINE, picks: [0], finished: true, won: true, rooms: 5, hero: "mage", score: 9000, rounds: 20, startedAt: NOW, finishedAt: NOW });
    expect(await dailyRunWeekWinner(db as never, "g1", new Date("2026-12-01T15:00:00Z"), new Date("2026-12-08T15:00:00Z"))).toEqual({ name: "Lebowski", total: 7000, runs: 2 });
    expect(await dailyRunWeekWinner(db as never, "g1", new Date("2026-12-08T15:00:00Z"), new Date("2026-12-15T15:00:00Z"))).toEqual({ name: "Ana", total: 9000, runs: 1 });
  });

  it("is off with DAILY_RUN=off", async () => {
    process.env["DAILY_RUN"] = "off";
    const db = fakeDb();
    expect((await dailyRunFor(db as never, "u1", GUILD, () => true, NOW)).enabled).toBe(false);
    expect((await submitDailyRun(db as never, "u1", { guild: GUILD, day: DAY, engineVersion: LEGACY_ENGINE, hero: "mage" }, () => true, NOW)).status).toBe("gone");
    expect(await scoreAbandonedDailyRuns(db as never, NOW)).toBe(0);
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

describe("Daily Dungeon Run world board (Trash Pull phase 2)", () => {
  type WorldRow = { score: number; won: boolean; hero: string | null; rounds: number; rooms: number; finishedAt: Date; day: string; finished: boolean; engineVersion: number;
    guild: { name: string; isTestServer: boolean; public: boolean }; member: { discordUserId: string; isTest: boolean; main: string | null } };
  const row = (user: string, score: number, extra: Partial<WorldRow> = {}): WorldRow => ({
    score, won: false, hero: "rogue", rounds: 200, rooms: 100, finishedAt: NOW, day: DAY, finished: true, engineVersion: LEGACY_ENGINE,
    guild: { name: "Quebec Gold", isTestServer: false, public: true }, member: { discordUserId: user, isTest: false, main: `Char${user}` }, ...extra
  });
  function worldDb(rows: WorldRow[], hidden: string[] = []) {
    const seen: unknown[] = [];
    return {
      seen,
      dailyDungeonRun: {
        findMany: async (query: { where: { day: string; finished: boolean; engineVersion: number; member: { isTest: boolean }; guild: { isTestServer: boolean; settings: { publicDungeonRuns: boolean } } }; take: number }) => {
          seen.push(query);
          const w = query.where;
          return rows.filter((r) => r.day === w.day && r.finished === w.finished && r.engineVersion === w.engineVersion && r.member.isTest === w.member.isTest
            && r.guild.isTestServer === w.guild.isTestServer && r.guild.public === w.guild.settings.publicDungeonRuns)
            .sort((a, b) => b.score - a.score).slice(0, query.take)
            .map((r) => ({ ...r, guild: { name: r.guild.name }, member: { discordUserId: r.member.discordUserId, characters: r.member.main ? [{ name: r.member.main }] : [] } }));
        }
      },
      publicProfileHidden: { findMany: async ({ where }: { where: { discordUserId: { in: string[] } } }) => where.discordUserId.in.filter((id) => hidden.includes(id)).map((discordUserId) => ({ discordUserId })) }
    };
  }

  it("ranks today's runs across guilds by main character and guild, best first", async () => {
    const { worldBoard } = await import("../src/services/daily-run.js");
    const db = worldDb([row("a", 900), row("b", 1500, { guild: { name: "Other Guild", isTestServer: false, public: true }, won: true }), row("c", 1200)]);
    const world = await worldBoard(db as never, DAY, "c");
    expect(world.map((entry) => [entry.name, entry.guild, entry.score, entry.me])).toEqual([
      ["Charb", "Other Guild", 1500, false], ["Charc", "Quebec Gold", 1200, true], ["Chara", "Quebec Gold", 900, false]
    ]);
    expect(world[0]).toMatchObject({ won: true, hero: "rogue", seconds: 200, kills: 100 });
  });

  it("leaves out private guilds, test servers and members, hidden profiles, players without a main and other days or engines", async () => {
    const { worldBoard } = await import("../src/services/daily-run.js");
    const db = worldDb([
      row("private", 5000, { guild: { name: "Private", isTestServer: false, public: false } }),
      row("test", 4900, { guild: { name: "Test", isTestServer: true, public: true } }),
      row("testMember", 4800, { member: { discordUserId: "testMember", isTest: true, main: "Bot" } }),
      row("hidden", 4700), row("nomain", 4600, { member: { discordUserId: "nomain", isTest: false, main: null } }),
      row("old", 4500, { engineVersion: LEGACY_ENGINE - 1 }), row("yesterday", 4400, { day: "2026-12-06" }),
      row("open", 4300, { finished: false }), row("ok", 100)
    ], ["hidden"]);
    expect((await worldBoard(db as never, DAY)).map((entry) => entry.name)).toEqual(["Charok"]);
  });

  it("shows a player in two guilds once, with the better run, and at most 20 rows", async () => {
    const { worldBoard } = await import("../src/services/daily-run.js");
    const many = Array.from({ length: 30 }, (_, i) => row(`p${i}`, 1000 - i));
    const db = worldDb([row("p0", 2000, { guild: { name: "Second", isTestServer: false, public: true } }), ...many]);
    const world = await worldBoard(db as never, DAY);
    expect(world).toHaveLength(20);
    expect(world.filter((entry) => entry.name === "Charp0")).toEqual([expect.objectContaining({ guild: "Second", score: 2000 })]);
  });

  it("answers the public JSON with today's crypt, once a minute at most", async () => {
    const { createDailyWorldWeb } = await import("../src/services/daily-run.js");
    const db = worldDb([row("a", 900)]);
    const { route } = createDailyWorldWeb(db as never);
    const ctx = (path: string, now = NOW) => ({ request: { path, method: "GET", query: new URLSearchParams() }, now }) as never;
    expect(await route(ctx("/leaderboards/raids.json"), {} as never)).toBeNull();
    const first = await route(ctx("/leaderboards/daily-run.json"), {} as never) as { status: number; headers: Record<string, string>; body: string };
    expect(first.status).toBe(200);
    expect(first.headers["access-control-allow-origin"]).toBe("*");
    expect(JSON.parse(first.body)).toMatchObject({ enabled: true, day: DAY, seed: dailySeed(DAY), engineVersion: LEGACY_ENGINE, world: [{ name: "Chara", score: 900 }] });
    await route(ctx("/leaderboards/daily-run.json", new Date(NOW.getTime() + 30_000)), {} as never);
    expect(db.seen).toHaveLength(1);
    await route(ctx("/leaderboards/daily-run.json", new Date(NOW.getTime() + 61_000)), {} as never);
    expect(db.seen).toHaveLength(2);
  });
});

describe("the Daily Dungeon Run on the Discord weekly report", () => {
  it("stays off until DAILY_RUN_IN_REPORTS=on, while Trash Pull is not out", () => {
    expect(dailyRunInReports({})).toBe(false);
    expect(dailyRunInReports({ DAILY_RUN_IN_REPORTS: "on" })).toBe(true);
    expect(dailyRunInReports({ DAILY_RUN_IN_REPORTS: "on", DAILY_RUN: "off" })).toBe(false);
  });
});
