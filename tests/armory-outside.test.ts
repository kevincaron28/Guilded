/* eslint-disable @typescript-eslint/no-explicit-any -- an in-memory stand-in for the few Prisma calls the outside-guild sync makes */
import { describe, expect, it, vi } from "vitest";
import { OUTSIDE_LIMITS, discoverOutsideGuilds, outsideGuildId, plausibleGuildName, setOutsideGuildHidden, syncOutsideArmory, visibleOutsideGuilds } from "../src/services/armory-outside.js";
import type { ArmoryClient, ArmoryRoster } from "../src/services/blizzard-armory.js";
import { createGuildDirectory, type DirectoryGuild } from "../src/services/guild-directory.js";
import { levelBoardBody, levelBoardJson, mergeLevelRows } from "../src/services/public-levels.js";
import { NOBODY_HIDDEN } from "../src/services/profile-privacy.js";
import { createWebApp } from "../src/services/web-app.js";
import { memoryWebStore } from "./helpers/memory-web-store.js";

// Guilds that are not on Guilded, from Blizzard's Armory (2 December 2026): found only in Guilded's own data, read slowly, shown tagged.

const NOW = new Date("2026-12-10T12:00:00Z");
const DAY = 86_400_000;
interface Guild { slug: string; name: string; status: string; misses: number; seenCount: number; firstSeenAt: Date; lastSeenAt: Date; nextFetchAt: Date; fetchedAt: Date | null; hiddenAt: Date | null; hiddenBy: string | null; faction: string | null; memberCount: number | null }
interface Member { guildSlug: string; wowId: bigint; name: string; level: number | null; classId: number | null }

function fakeDb(seen: { runs?: [string, number][]; duels?: [string, number][]; devices?: [string, number][] } = {}, onGuilded: string[] = []) {
  const guilds: Guild[] = [];
  let members: Member[] = [];
  const grouped = (field: string, rows: [string, number][] = []) => rows.map(([name, count]) => ({ [field]: name, _count: { _all: count } }));
  const db = {
    publicRunPlayer: { groupBy: async () => grouped("guild", seen.runs) },
    dungeonRunPlayer: { groupBy: async () => [] },
    publicDuel: { groupBy: async ({ by }: any) => by[0] === "winnerGuild" ? grouped("winnerGuild", seen.duels) : [] },
    companionDevice: { groupBy: async () => grouped("wowGuildName", seen.devices), findMany: async () => [] },
    wowGuild: { findMany: async () => onGuilded.map((name) => ({ name })) },
    armoryGuild: { findMany: async () => [] },
    armoryOutsideGuild: {
      findMany: async ({ where, take }: any = {}) => guilds.filter((g) => (!where?.status || g.status === where.status) && (where?.hiddenAt !== null || !g.hiddenAt)
        && (!where?.nextFetchAt || g.nextFetchAt <= where.nextFetchAt.lte)).sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime()).slice(0, take ?? 1e9),
      findUnique: async ({ where }: any) => guilds.find((g) => g.slug === where.slug) ?? null,
      findFirst: async ({ where }: any) => guilds.find((g) => g.name.toLowerCase() === where.name.equals.toLowerCase()) ?? null,
      create: async ({ data }: any) => { guilds.push({ status: "pending", misses: 0, fetchedAt: null, hiddenAt: null, hiddenBy: null, faction: null, memberCount: null, ...data }); return null; },
      update: async ({ where, data }: any) => { Object.assign(guilds.find((g) => g.slug === where.slug)!, data); return null; },
      deleteMany: async ({ where }: any) => {
        const before = guilds.length;
        const doomed = guilds.filter((g) => where.OR.some((c: any) => (c.slug && c.slug.in.includes(g.slug)) || (c.lastSeenAt && c.hiddenAt === null && !g.hiddenAt && g.lastSeenAt < c.lastSeenAt.lt)));
        for (const g of doomed) { guilds.splice(guilds.indexOf(g), 1); members = members.filter((m) => m.guildSlug !== g.slug); }
        return { count: before - guilds.length };
      }
    },
    armoryOutsideMember: {
      deleteMany: async ({ where }: any) => { members = members.filter((m) => m.guildSlug !== where.guildSlug); return { count: 0 }; },
      createMany: async ({ data }: any) => { members.push(...data); return { count: data.length }; },
      findMany: async ({ where }: any) => members.filter((m) => where.guildSlug.in.includes(m.guildSlug) && m.level != null)
    },
    $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops)
  };
  return { db: db as never, guilds, members: () => members };
}

const roster = (name: string, list: [string, number, number][] = [["Grim", 60, 1], ["Ash", 22, 8]]): ArmoryRoster =>
  ({ guild: { name, faction: "HORDE" }, members: list.map(([n, level, classId], i) => ({ id: BigInt(500 + i), name: n, level, classId, raceId: 2, rank: i })) });
const client = (answers: Record<string, ArmoryRoster | null>) => {
  const fetchForeverGuildRoster = vi.fn(async (slug: string) => answers[slug] ?? null);
  return { fetchForeverGuildRoster, client: { fetchForeverGuildRoster, fetchForeverGuildSummary: async () => null, fetchForeverCharacterMedia: async () => null } as ArmoryClient };
};
const run = (db: never, c: ArmoryClient, at = NOW, perRun?: number) => syncOutsideArmory(db, c, { now: () => at, sleep: async () => {}, ...(perRun ? { perRun } : {}) });

describe("guilds not on Guilded: discovery", () => {
  it("takes only plausible guild names", () => {
    expect(plausibleGuildName("  Les   Loups ")).toBe("Les Loups");
    expect(plausibleGuildName("Knight's Watch")).toBe("Knight's Watch");
    expect(plausibleGuildName("x")).toBeNull();
    expect(plausibleGuildName("12345")).toBeNull();
    expect(plausibleGuildName("<a href=x>")).toBeNull();
    expect(plausibleGuildName("A".repeat(25))).toBeNull();
  });
  it("finds guilds in runs, duels and companions, never one that is on Guilded", async () => {
    const { db, guilds } = fakeDb({ runs: [["Les Loups", 3], ["Québec Gold", 9]], duels: [["Iron Pact", 2]], devices: [["les loups", 1]] }, ["Québec Gold"]);
    expect(await discoverOutsideGuilds(db, NOW)).toEqual({ added: 2, forgotten: 0 });
    expect(guilds.map((g) => [g.slug, g.name, g.seenCount]).sort()).toEqual([["iron-pact", "Iron Pact", 2], ["les-loups", "Les Loups", 4]]);
  });
  it("forgets a guild nobody met for 60 days and one that joined Guilded, but keeps one the owner hid", async () => {
    const first = fakeDb({ runs: [["Les Loups", 3], ["Iron Pact", 1], ["Old Ones", 1]] });
    await discoverOutsideGuilds(first.db, NOW);
    first.guilds.find((g) => g.slug === "old-ones")!.hiddenAt = NOW;
    const later = new Date(NOW.getTime() + (OUTSIDE_LIMITS.forgetDays + 1) * DAY);
    const again = { ...fakeDb({ runs: [] }, ["Iron Pact"]) };
    // The same stored guilds, seen again later with nothing new: "Les Loups" ages out, "Iron Pact" joined Guilded, "Old Ones" is hidden and stays.
    (again.db as any).armoryOutsideGuild = (first.db as any).armoryOutsideGuild;
    (again.db as any).armoryOutsideMember = (first.db as any).armoryOutsideMember;
    expect((await discoverOutsideGuilds(again.db, later)).forgotten).toBe(2);
    expect(first.guilds.map((g) => g.slug)).toEqual(["old-ones"]);
  });
});

describe("guilds not on Guilded: reading Blizzard slowly", () => {
  it("stores a roster only under the very name it asked for, and reads each guild at most once a day", async () => {
    const { db, guilds, members } = fakeDb({ runs: [["Les Loups", 3], ["Quebec Gold", 1]] });
    const { client: c, fetchForeverGuildRoster } = client({ "les-loups": roster("Les Loups"), "quebec-gold": roster("Québec Gold") });
    expect(await run(db, c)).toMatchObject({ added: 2, synced: 1, missed: 1 });
    expect(guilds.find((g) => g.slug === "les-loups")).toMatchObject({ status: "synced", memberCount: 2, faction: "HORDE" });
    expect(guilds.find((g) => g.slug === "quebec-gold")).toMatchObject({ status: "wrong-guild", misses: 1 });
    expect(members().map((m) => m.name)).toEqual(["Grim", "Ash"]);
    await run(db, c, new Date(NOW.getTime() + 3_600_000));
    expect(fetchForeverGuildRoster).toHaveBeenCalledTimes(2);
    await run(db, c, new Date(NOW.getTime() + DAY + 1));
    expect(fetchForeverGuildRoster).toHaveBeenCalledTimes(3);
  });
  it("asks again after 1, 2, 4 and then 7 days for a guild Blizzard does not know, and never more than the per-run cap", async () => {
    const { db, guilds } = fakeDb({ runs: [["Ghost Guild", 1]] });
    const { client: c } = client({});
    await run(db, c);
    const waits: number[] = [];
    let at = NOW;
    for (let i = 0; i < 4; i++) {
      const g = guilds[0]!;
      waits.push(Math.round((g.nextFetchAt.getTime() - at.getTime()) / DAY));
      at = g.nextFetchAt;
      await run(db, c, at);
    }
    expect(waits).toEqual([1, 2, 4, 7]);
    const many = fakeDb({ runs: Array.from({ length: 10 }, (_, i) => [`Guild ${"abcdefghij"[i]}`, 1] as [string, number]) });
    const spy = client({});
    await run(many.db, spy.client, NOW, 3);
    expect(spy.fetchForeverGuildRoster).toHaveBeenCalledTimes(3);
  });
  it("does nothing at all without Battle.net credentials", async () => {
    const { db, guilds } = fakeDb({ runs: [["Les Loups", 3]] });
    expect(await syncOutsideArmory(db, null)).toEqual({ added: 0, forgotten: 0, synced: 0, missed: 0 });
    expect(guilds).toHaveLength(0);
  });
  it("lets the owner hide a guild: its roster goes, it is not read again, it is not listed", async () => {
    const { db, guilds, members } = fakeDb({ runs: [["Les Loups", 3]] });
    const { client: c, fetchForeverGuildRoster } = client({ "les-loups": roster("Les Loups") });
    await run(db, c);
    expect(await visibleOutsideGuilds(db)).toHaveLength(1);
    expect(await setOutsideGuildHidden(db, { name: "les loups", hide: true, actorId: "owner" })).toEqual({ name: "Les Loups", changed: true });
    expect(members()).toHaveLength(0);
    expect(await visibleOutsideGuilds(db)).toHaveLength(0);
    await run(db, c, new Date(NOW.getTime() + 2 * DAY));
    expect(fetchForeverGuildRoster).toHaveBeenCalledTimes(1);
    expect(await setOutsideGuildHidden(db, { name: "Nobody", hide: true, actorId: "owner" })).toBeNull();
    expect(await setOutsideGuildHidden(db, { name: "Les Loups", hide: false, actorId: "owner" })).toEqual({ name: "Les Loups", changed: true });
    expect(guilds[0]!.hiddenAt).toBeNull();
  });
});

describe("guilds not on Guilded: on the public pages", () => {
  const guilds = [{ id: "g1", name: "Quebec Gold", slug: "quebec-gold" }, { id: outsideGuildId("les-loups"), name: "Les Loups", slug: null, outside: true }, { id: outsideGuildId("iron-pact"), name: "Iron Pact", slug: null, outside: true }];
  const base = { guilds, linked: [], roster: [], device: [], armory: [], hidden: NOBODY_HIDDEN };
  it("adds Blizzard rows of outside guilds, tagged, once per character, and two players of the same first name in two guilds", () => {
    const rows = mergeLevelRows({ ...base,
      roster: [{ guildId: "g1", name: "Kev Caron", level: 60, className: "WARRIOR", wowId: 11n }],
      outside: [{ guildId: outsideGuildId("les-loups"), name: "Kev", level: 58, classId: 1, wowId: 11n }, { guildId: outsideGuildId("les-loups"), name: "Grim", level: 50, classId: 4, wowId: 21n },
        { guildId: outsideGuildId("iron-pact"), name: "Grim", level: 40, classId: 8, wowId: 31n }, { guildId: outsideGuildId("unknown"), name: "Lost", level: 40, classId: 8, wowId: 41n }] });
    expect(rows.map((row) => [row.name, row.guild.name, row.source])).toEqual([["Kev Caron", "Quebec Gold", "reported"], ["Grim", "Les Loups", "armory"], ["Grim", "Iron Pact", "armory"]]);
    const board = { rows, builtAt: NOW };
    const html = levelBoardBody(board, { t: (en: string) => en, lang: "en" }, { className: null, guild: null, armory: true });
    expect(html).toContain(">not on Guilded</span>");
    expect(html).toContain("/leaderboards/levels/?guild=armory%3Ales-loups");
    const only = levelBoardBody(board, { t: (en: string) => en, lang: "en" }, { className: null, guild: outsideGuildId("iron-pact") });
    expect(only.match(/<tr><td>/g)).toHaveLength(1);
    // The default view keeps Blizzard's rows out and says how many there are.
    const own = levelBoardBody(board, { t: (en: string) => en, lang: "en" }, { className: null, guild: null });
    expect(own.match(/<tr><td>/g)).toHaveLength(1);
    expect(own).toContain("2 more from Blizzard");
    expect((levelBoardJson(board)["characters"] as unknown[])).toHaveLength(1);
    expect((levelBoardJson(board, { className: null, guild: null, armory: true })["characters"] as Record<string, unknown>[])[1]).toMatchObject({ guild: "Les Loups", source: "armory", guildOnGuilded: false });
  });
  it("hides hidden profiles and board-hidden first names on outside rows too", () => {
    const hidden = { ...NOBODY_HIDDEN, users: new Set(["u1"]), keys: new Set(["grim stone|"]), names: new Set(["grim stone"]), blankRealm: new Set<string>(), firsts: new Set(["grim|"]) };
    const rows = mergeLevelRows({ ...base, hidden, outside: [{ guildId: outsideGuildId("les-loups"), name: "Grim", level: 50, classId: 4, wowId: 21n }] });
    expect(rows).toEqual([]);
  });
  it("lists outside guilds under the Guilded guilds in the directory, never when filtering by language or recruitment", async () => {
    const own: DirectoryGuild = { id: "g1", name: "Quebec Gold", gameEdition: "forever", language: "fr", slug: null, dungeons: true, cores: [], listings: [] };
    const store = { guilds: async () => [own], outside: async () => [{ slug: "les-loups", name: "Les Loups", faction: "HORDE", memberCount: 42, fetchedAt: NOW }] };
    const web = createWebApp({ auth: null, store: memoryWebStore().store, allows: () => true, postApplication: async () => null, routes: [createGuildDirectory(store).route] });
    const open = async (query: string) => (await web.respond({ method: "GET", path: "/recruitment/guilds/", query: new URLSearchParams(query), headers: {} }))!.body;
    const page = await open("");
    expect(page).toContain("Other WoW Forever guilds");
    expect(page).toContain(">Les Loups</a>");
    expect(page).toContain("armory%3Ales-loups");
    expect(page).toContain(">42</td>");
    expect(await open("language=en")).not.toContain("Les Loups");
    expect(await open("recruiting=1")).not.toContain("Les Loups");
    expect(await open("q=loup")).toContain("Les Loups");
    expect(await open("faction=ALLIANCE")).not.toContain("Les Loups");
  });
});
