import { describe, expect, it, vi } from "vitest";
import {
  addEnemy, enemiesForAddon, enemyCandidates, enemyChoices, enemyKey, enemyListText, enemyName, enemyNote, enemySwitches, gankLog, gankLogText,
  loadGankLogEmbed, loadRecentDeaths, removeEnemy, suggestEnemy, ENEMY_LIST_MAX, GANK_LOG_LINES
} from "../src/services/enemy-list.js";
import { enemiesToLua, standingsToLua } from "../companion/standings-format.mjs";
import { enemyReply } from "../src/commands/battleground.js";
import type { WeekCall } from "../src/services/world-pvp-extras.js";

const NOW = new Date("2026-12-15T12:00:00Z");
const call = (character: string, minutesAgo: number, attackers: unknown[], extra: Partial<WeekCall> = {}): WeekCall =>
  ({ memberId: character, character, zone: "Duskwood", attackers, calledAt: new Date(NOW.getTime() - minutesAgo * 60_000), clearedAt: null, ...extra });

describe("names and notes", () => {
  it("keeps one trimmed line, refuses names without a letter, caps the length", () => {
    expect(enemyName("  Gank \n Heavyhand ")).toBe("Gank Heavyhand");
    expect(enemyName("1234")).toBeNull();
    expect(enemyName(42)).toBeNull();
    expect(enemyName("x".repeat(80))).toHaveLength(40);
    expect(enemyNote("  camps\nthe Crossroads ")).toBe("camps the Crossroads");
    expect(enemyNote("   ")).toBeNull();
    expect(enemyKey(" GANK ")).toBe("gank");
  });
  it("switches are on unless an officer turned them off", () => {
    expect(enemySwitches(null)).toEqual({ gankLog: true, enemies: true });
    expect(enemySwitches({ pvpGankLogEnabled: false, pvpEnemyListEnabled: true })).toEqual({ gankLog: false, enemies: true });
  });
});

describe("gank log (E1)", () => {
  const calls = [
    call("Aria", 90, [{ name: "Gank", class: "ROGUE", level: 60 }, { name: "gank" }, { name: "Slyfox" }]),
    call("Bo", 5, [], { clearedAt: NOW }),
    call("Cy", 30, ["bad", { name: "" }, { name: "Thug" }])
  ];
  it("one line per call, newest first, names only, duplicates folded", () => {
    const lines = gankLog(calls);
    expect(lines.map((line) => [line.character, line.attackers, line.cleared])).toEqual([["Bo", [], true], ["Cy", ["Thug"], false], ["Aria", ["Gank", "Slyfox"], false]]);
    expect(JSON.stringify(lines)).not.toMatch(/ROGUE|60/);
  });
  it("marks listed enemies, says when no name was seen, and neutralises links and mentions", () => {
    const text = gankLogText(gankLog([...calls, call("Dee", 1, [{ name: "@everyone discord.gg/x" }])]), new Set(["gank"]), "en");
    expect(text).toContain("🎯 Gank");
    expect(text).toContain("no name seen");
    expect(text).toContain("(all clear)");
    expect(text).not.toContain("@everyone");
    expect(text).not.toContain("discord.gg/");
    expect(gankLogText(gankLog(calls), new Set(), "fr")).toContain("aucun nom vu");
  });
});

describe("enemy list text (E2)", () => {
  it("shows listed names alphabetically with their notes, never suggestions", () => {
    const text = enemyListText([{ name: "Zed", note: null, listed: true }, { name: "Amy", note: "healer", listed: true }, { name: "Wait", note: null, listed: false }], "en");
    expect(text.split("\n")).toEqual(["🎯 Amy — healer", "🎯 Zed"]);
    expect(enemyListText([], "fr")).toBe("Personne pour l'instant.");
  });
  it("folds a long list", () => {
    const rows = Array.from({ length: 30 }, (_, n) => ({ name: `Enemy${String(n).padStart(2, "0")}`, note: null, listed: true }));
    expect(enemyListText(rows, "en")).toContain("… and 5 more");
  });
});

describe("fill from what is seen (E4)", () => {
  it("offers suggestions first, then Most wanted, then the gank log's attackers, without names already listed", () => {
    const calls = [
      call("A", 1, [{ name: "Gank" }, { name: "Listed" }]), call("B", 2, [{ name: "Gank" }]), call("C", 3, [{ name: "gank" }, { name: "Once" }])
    ];
    expect(enemyCandidates(calls, new Set(["listed"]), ["Pending"])).toEqual(["Pending", "Gank", "Once"]);
  });
});

function fakeDb(rows: { id: string; guildId: string; nameKey: string; name: string; note: string | null; listed: boolean; suggestedBy: string | null }[] = []) {
  let id = rows.length;
  const guildEnemy = {
    findUnique: vi.fn(async ({ where }: { where: { guildId_nameKey: { guildId: string; nameKey: string } } }) =>
      rows.some((row) => row.guildId === where.guildId_nameKey.guildId && row.nameKey === where.guildId_nameKey.nameKey) ? { ...rows.find((row) => row.guildId === where.guildId_nameKey.guildId && row.nameKey === where.guildId_nameKey.nameKey)! } : null),
    findMany: vi.fn(async ({ where }: { where: { guildId: string; listed?: boolean } }) =>
      rows.filter((row) => row.guildId === where.guildId && (where.listed === undefined || row.listed === where.listed))),
    count: vi.fn(async ({ where }: { where: { guildId: string; listed: boolean } }) => rows.filter((row) => row.guildId === where.guildId && row.listed === where.listed).length),
    create: vi.fn(async ({ data }: { data: Omit<(typeof rows)[number], "id"> }) => { const row = { id: `e${++id}`, ...data, note: data.note ?? null, suggestedBy: data.suggestedBy ?? null }; rows.push(row); return row; }),
    update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<(typeof rows)[number]> }) => { const row = rows.find((r) => r.id === where.id)!; Object.assign(row, data); return row; }),
    deleteMany: vi.fn(async ({ where }: { where: { guildId: string; nameKey: string } }) => {
      const before = rows.length;
      for (let n = rows.length - 1; n >= 0; n--) if (rows[n]!.guildId === where.guildId && rows[n]!.nameKey === where.nameKey) rows.splice(n, 1);
      return { count: before - rows.length };
    })
  };
  return { rows, db: { guildEnemy } };
}

describe("officers keep the list, members suggest", () => {
  it("a suggestion keeps the suggester until an officer lists it", async () => {
    const f = fakeDb();
    expect((await suggestEnemy(f.db as never, "g1", "u1", "Gank", "camps the road")).outcome).toBe("suggested");
    expect(f.rows[0]).toMatchObject({ listed: false, suggestedBy: "u1", note: "camps the road" });
    expect((await suggestEnemy(f.db as never, "g1", "u2", "gank", null)).outcome).toBe("already");
    expect((await addEnemy(f.db as never, "g1", "GANK", null)).outcome).toBe("added");
    expect(f.rows[0]).toMatchObject({ listed: true, suggestedBy: null, name: "GANK", note: "camps the road" });
    expect((await addEnemy(f.db as never, "g1", "Gank", "new note")).outcome).toBe("updated");
    expect(f.rows[0]!.note).toBe("new note");
  });
  it("removes a name or says it was not there, and refuses a name that is not one", async () => {
    const f = fakeDb([{ id: "e1", guildId: "g1", nameKey: "gank", name: "Gank", note: null, listed: true, suggestedBy: null }]);
    expect((await removeEnemy(f.db as never, "g1", " gank ")).outcome).toBe("removed");
    expect((await removeEnemy(f.db as never, "g1", "gank")).outcome).toBe("missing");
    expect((await addEnemy(f.db as never, "g1", "!!!", null)).outcome).toBe("invalid");
  });
  it("stops at the list's size", async () => {
    const rows = Array.from({ length: ENEMY_LIST_MAX }, (_, n) => ({ id: `e${n}`, guildId: "g1", nameKey: `n${n}`, name: `N${n}`, note: null, listed: true, suggestedBy: null }));
    const f = fakeDb(rows);
    expect((await addEnemy(f.db as never, "g1", "Another", null)).outcome).toBe("full");
  });
  it("answers in both languages", () => {
    const en = (english: string) => english, fr = (_: string, french: string) => french;
    expect(enemyReply("added", "Gank", en)).toContain("enemy list");
    expect(enemyReply("suggested", "Gank", fr)).toContain("suggéré");
    expect(enemyReply("invalid", "", en)).toContain("not a character name");
  });
});

describe("panel and autocomplete", () => {
  const settings = (on: { pvpGankLogEnabled?: boolean; pvpEnemyListEnabled?: boolean } = {}) => ({ findUnique: vi.fn(async () => ({ language: "en", pvpGankLogEnabled: true, pvpEnemyListEnabled: true, ...on })) });
  const helpCalls = (calls: WeekCall[]) => ({ findMany: vi.fn(async () => calls) });
  it("shows the gank log and the list to members, with the waiting suggestions counted", async () => {
    const f = fakeDb([
      { id: "e1", guildId: "g1", nameKey: "gank", name: "Gank", note: "healer", listed: true, suggestedBy: null },
      { id: "e2", guildId: "g1", nameKey: "wait", name: "Wait", note: null, listed: false, suggestedBy: "u1" }
    ]);
    const db = { ...f.db, guildSettings: settings(), guildHelpCall: helpCalls([call("Aria", 3, [{ name: "Gank" }])]) };
    const embed = (await loadGankLogEmbed(db as never, "g1", NOW))!.toJSON();
    const text = JSON.stringify(embed);
    expect(text).toContain("🎯 Gank");
    expect(text).toContain("1 waiting for an officer");
    expect(text).toContain("Guild members only");
    expect(text).not.toContain("u1");
    const where = (db.guildHelpCall.findMany.mock.calls[0] as unknown as [{ where: Record<string, unknown> }])[0].where;
    expect(where).toMatchObject({ guildId: "g1", member: { status: "ACTIVE" } });
  });
  it("is gone when both switches are off, and reads nothing for a switched-off part", async () => {
    const f = fakeDb();
    const off = { ...f.db, guildSettings: settings({ pvpGankLogEnabled: false, pvpEnemyListEnabled: false }), guildHelpCall: helpCalls([]) };
    expect(await loadGankLogEmbed(off as never, "g1", NOW)).toBeNull();
    const logOnly = { ...f.db, guildSettings: settings({ pvpEnemyListEnabled: false }), guildHelpCall: helpCalls([]) };
    expect(JSON.stringify((await loadGankLogEmbed(logOnly as never, "g1", NOW))!.toJSON())).not.toContain("Enemy list");
    expect(f.db.guildEnemy.findMany).not.toHaveBeenCalled();
  });
  it("offers names to add and, for remove, the list itself", async () => {
    const f = fakeDb([{ id: "e1", guildId: "g1", nameKey: "gank", name: "Gank", note: null, listed: true, suggestedBy: null }]);
    const db = { ...f.db, guildHelpCall: helpCalls([call("Aria", 3, [{ name: "Gank" }, { name: "Slyfox" }])]) };
    expect(await enemyChoices(db as never, "g1", "add", "", NOW)).toEqual(["Slyfox"]);
    expect(await enemyChoices(db as never, "g1", "remove", "ga", NOW)).toEqual(["Gank"]);
  });
});

describe("deaths with their killer in the gank log (10.1, E5)", () => {
  const death = (character: string, minutesAgo: number, killer: string) => ({ character, zone: "Silverpine Forest", killer, at: new Date(NOW.getTime() - minutesAgo * 60_000) });
  it("a death is a line of its own, newest first, and its killer is offered for the list first", () => {
    const lines = gankLog([call("Aria", 10, [{ name: "Slyfox" }])], GANK_LOG_LINES, [death("Bo", 2, "Stabby"), death("Cy", 1, "1234")]);
    expect(lines.map((line) => [line.kind, line.character, line.attackers])).toEqual([["death", "Bo", ["Stabby"]], ["call", "Aria", ["Slyfox"]]]);
    const text = gankLogText(lines, new Set(["stabby"]), "en");
    expect(text).toContain("**Bo** died to 🎯 Stabby — Silverpine Forest");
    expect(gankLogText(lines, new Set(), "fr")).toContain("tué par Stabby");
    expect(enemyCandidates([call("Aria", 10, [{ name: "Slyfox" }])], new Set(), [], [death("Bo", 2, "Stabby")])).toEqual(["Stabby", "Slyfox"]);
  });
  it("reads the last 7 days of guildmates' deaths with a killer, named by the member's main", async () => {
    const findMany = vi.fn(async () => [
      { at: NOW, zone: null, killer: "Stabby", member: { displayName: "Discord Bo", characters: [{ name: "Alt", displayName: null, isMain: false }, { name: "Bo", displayName: null, isMain: true }] } },
      { at: NOW, zone: "Duskwood", killer: "Thug", member: { displayName: "Discord Cy", characters: [] } }
    ]);
    expect(await loadRecentDeaths({ worldPvpEvent: { findMany } } as never, "g1", NOW)).toEqual([
      { character: "Bo", zone: "?", killer: "Stabby", at: NOW }, { character: "Discord Cy", zone: "Duskwood", killer: "Thug", at: NOW }]);
    const where = (findMany.mock.calls[0] as unknown as [{ where: Record<string, unknown> }])[0].where;
    expect(where).toMatchObject({ guildId: "g1", kind: "death", killer: { not: null }, member: { status: "ACTIVE" } });
  });
});

describe("the enemy list in game (10.1, E3)", () => {
  const settings = (enabled: boolean) => ({ findUnique: vi.fn(async () => ({ pvpEnemyListEnabled: enabled })) });
  it("sends listed names with their notes, never suggestions, and nothing when the officers turned the list off", async () => {
    const f = fakeDb([
      { id: "e1", guildId: "g1", nameKey: "gank", name: "Gank", note: "healer", listed: true, suggestedBy: null },
      { id: "e2", guildId: "g1", nameKey: "wait", name: "Wait", note: null, listed: false, suggestedBy: "u1" }
    ]);
    expect(await enemiesForAddon({ ...f.db, guildSettings: settings(true) } as never, "g1")).toEqual({ list: [{ n: "Gank", note: "healer" }] });
    expect(await enemiesForAddon({ ...f.db, guildSettings: settings(false) } as never, "g1")).toBeNull();
  });
  it("the companion writes GuildedEnemies, cleaned, and nil without a list", () => {
    expect(enemiesToLua(null)).toEqual(["GuildedEnemies = nil"]);
    const lua = enemiesToLua({ list: [{ n: "Gank", note: "camps |cffff0000the road" }, { n: "" }, { n: "Quiet" }] }, "2027-05-03T00:00:00Z").join("\n");
    expect(lua).toBe('GuildedEnemies = { updatedAt = "2027-05-03T00:00:00Z", list = { { n = "Gank", note = "camps cffff0000the road" }, { n = "Quiet" } } }');
    expect(standingsToLua({ updatedAt: "x", standings: [], enemies: { list: [{ n: "Gank" }] } })).toContain('GuildedEnemies = { updatedAt = "x", list = { { n = "Gank" } } }');
    expect(standingsToLua({ updatedAt: "x", standings: [] })).toContain("GuildedEnemies = nil");
  });
});

