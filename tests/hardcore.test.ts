/* eslint-disable @typescript-eslint/no-explicit-any */
import { ChannelType } from "discord.js";
import { describe, expect, it } from "vitest";
import { applyHardcoreUpload, deathLine, findHardcoreChannelIds, formatAlive, graveyardEmbed, hardcoreChannel, hardcoreDeathCard, loadGraveyard, loadSurvivors, parseHardcoreUpload, survivorsEmbed } from "../src/services/hardcore.js";
import { exportHardcore } from "../companion/lua-export-content.mjs";
import { hardcoreCardsReply } from "../src/commands/hardcore-cards.js";
import { LEADERBOARD_BOARDS, leaderboardBoard } from "../src/commands/leaderboard.js";

// 10.1 Hardcore death cards (src/services/hardcore.ts): upload rows, one card per death, privacy, the channel and the two boards.

type Row = any;
const NOW = new Date("2026-12-16T20:00:00Z");
const sec = (date: Date) => Math.floor(date.getTime() / 1000);

function fakeDb(options: { settings?: Row | null; members?: Row[] } = {}) {
  const chars: Row[] = [];
  const jobs: Row[] = [];
  const settings = options.settings === undefined ? { hardcoreCardsEnabled: true, hardcoreChannelId: null, achievementChannelId: "ach", notifyChannelId: "notify", language: "en", timezone: null } : options.settings;
  const members = options.members ?? [{ id: "m1", guildId: "g1", status: "ACTIVE", isTest: false, raceHidden: false, displayName: "Kev" }];
  let next = 1;
  const match = (row: Row, where: Row = {}): boolean => Object.entries(where).every(([key, want]) => {
    if (key === "member") { const member = members.find((m) => m.id === row["memberId"]); return !!member && match(member, want as Row); }
    const have = row[key];
    if (want && typeof want === "object" && !(want instanceof Date)) {
      const w: Row = want;
      if ("not" in w) return w.not === null ? have != null : have !== w.not;
      if ("lt" in w) return have instanceof Date && have < w.lt;
      if ("gte" in w) return have instanceof Date && have >= w.gte;
    }
    if (want === null) return have == null;
    return have instanceof Date && want instanceof Date ? have.getTime() === want.getTime() : have === want;
  });
  const withMember = (row: Row) => ({ ...row, member: { displayName: members.find((m) => m.id === row["memberId"])?.displayName } });
  const db: any = {
    guildSettings: { findUnique: async () => settings },
    member: { findFirst: async ({ where }: Row) => members.find((m) => match(m, where)) ?? null },
    discordJob: { upsert: async (args: Row) => { jobs.push(args); return args; } },
    hardcoreCharacter: {
      findUnique: async ({ where }: Row) => { const k = where.guildId_memberId_name_realm; return chars.find((c) => c["guildId"] === k.guildId && c["memberId"] === k.memberId && c["name"] === k.name && c["realm"] === k.realm) ?? null; },
      findFirst: async ({ where }: Row) => chars.find((c) => match(c, where)) ?? null,
      findMany: async ({ where, orderBy, take }: Row) => {
        let rows = chars.filter((c) => match(c, where));
        if (orderBy?.diedAt === "desc") rows = rows.sort((a, b) => b["diedAt"] - a["diedAt"]);
        return rows.slice(0, take ?? 1000).map(withMember);
      },
      count: async ({ where }: Row) => chars.filter((c) => match(c, where)).length,
      create: async ({ data }: Row) => { const row = { id: `c${next++}`, killer: null, zone: null, diedAt: null, announcedAt: null, lateDeath: false, playedSec: null, level: null, className: null, diedLevel: null, ...data }; chars.push(row); return row; },
      update: async ({ where, data }: Row) => { const row = chars.find((c) => c["id"] === where.id)!; Object.assign(row, data); return row; },
      updateMany: async ({ where, data }: Row) => { const rows = chars.filter((c) => match(c, where)); rows.forEach((row) => Object.assign(row, data)); return { count: rows.length }; }
    }
  };
  return { db, chars, jobs };
}

const upload = (extra: Row = {}) => parseHardcoreUpload([{ character: "Grimbo", realm: "Doomhowl", firstSeen: sec(NOW) - 86_400, lastSeen: sec(NOW) - 60, className: "WARRIOR", level: 23, played: 90_000, ...extra }]);

describe("Hardcore death cards", () => {
  it("checks upload rows one by one", () => {
    const rows = parseHardcoreUpload([null, { character: "" }, { character: "Bad Name", firstSeen: 1_800_000_000 }, { character: "Ok", firstSeen: 12 },
      { character: "Grimbo", realm: "Doomhowl", firstSeen: 1_800_000_000, level: 99, className: "warrior", played: -1, zone: "Westfall" }]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ character: "Grimbo", level: null, className: null, played: null, died: null, zone: null });
  });

  it("stores a living character, then queues one card when it dies, never twice", async () => {
    const { db, chars, jobs } = fakeDb();
    expect(await applyHardcoreUpload(db, "g1", "m1", upload(), NOW)).toBe(0);
    expect(chars[0]).toMatchObject({ name: "Grimbo", level: 23, playedSec: 90_000, diedAt: null });
    const died = sec(NOW) - 30;
    expect(await applyHardcoreUpload(db, "g1", "m1", upload({ died, diedLevel: 23, zone: "Westfall" }), NOW)).toBe(1);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].where.guildId_key.key).toBe(`hardcore-death:${chars[0]!["id"]}`);
    expect(jobs[0].create.payload.route).toBe("hardcore");
    expect(jobs[0].create.payload.message.content).toContain("Grimbo");
    // The killer arrives with the next upload: added to the row, no second card, and the death is never undone.
    expect(await applyHardcoreUpload(db, "g1", "m1", upload({ died, killer: "Defias Pillager", zone: "Westfall" }), NOW)).toBe(0);
    expect(await applyHardcoreUpload(db, "g1", "m1", upload({ level: 30 }), NOW)).toBe(0);
    expect(chars[0]).toMatchObject({ killer: "Defias Pillager", level: 23 });
    expect(chars[0]!["diedAt"]).not.toBeNull();
    expect(jobs).toHaveLength(1);
  });

  it("numbers the fallen like the graveyard board: hidden and test members are not counted (17 Dec 2026 review)", async () => {
    const members = [{ id: "m1", guildId: "g1", status: "ACTIVE", isTest: false, raceHidden: false, displayName: "Kev" },
      { id: "m2", guildId: "g1", status: "ACTIVE", isTest: false, raceHidden: true, displayName: "Hidden" },
      { id: "m3", guildId: "g1", status: "ACTIVE", isTest: false, raceHidden: false, displayName: "Ann" }];
    const { db, jobs } = fakeDb({ members });
    await applyHardcoreUpload(db, "g1", "m2", parseHardcoreUpload([{ character: "Shade", firstSeen: sec(NOW) - 86_400, died: sec(NOW) - 300 }]), NOW);
    await applyHardcoreUpload(db, "g1", "m3", parseHardcoreUpload([{ character: "Annie", firstSeen: sec(NOW) - 86_400, died: sec(NOW) - 200 }]), NOW);
    await applyHardcoreUpload(db, "g1", "m1", upload({ died: sec(NOW) - 30 }), NOW);
    // Ann's card is the guild's first fallen (the hidden member's death is not counted); Kev's is the second.
    expect(jobs.map((job) => job.create.payload.card.rows.at(-1).sub)).toEqual(["Fallen #1 of the guild", "Fallen #2 of the guild"]);
  });

  it("gives no card when officers turned it off, to a test member or a hidden profile, or for an old death", async () => {
    const died = { died: sec(NOW) - 30 };
    for (const setup of [{ settings: { hardcoreCardsEnabled: false, language: "en" } }, { members: [{ id: "m1", guildId: "g1", status: "ACTIVE", isTest: true, raceHidden: false, displayName: "T" }] },
      { members: [{ id: "m1", guildId: "g1", status: "ACTIVE", isTest: false, raceHidden: true, displayName: "H" }] }]) {
      const { db, jobs, chars } = fakeDb(setup);
      expect(await applyHardcoreUpload(db, "g1", "m1", upload(died), NOW)).toBe(0);
      expect(jobs).toHaveLength(0);
      expect(chars[0]!["diedAt"]).not.toBeNull(); // still in the graveyard data
    }
    const { db, jobs } = fakeDb();
    expect(await applyHardcoreUpload(db, "g1", "m1", upload({ died: sec(NOW) - 4 * 86_400 }), NOW)).toBe(0);
    expect(jobs).toHaveLength(0);
  });

  it("draws the card and the chat line in both languages", () => {
    const input = { member: "Kev", character: "Grimbo", className: "WARRIOR", level: 23, zone: "Westfall", killer: "Defias Pillager", diedAt: NOW, playedSec: 90_000, firstSeenAt: NOW, late: false, fallenBefore: 2 };
    const card = hardcoreDeathCard(input, "en");
    expect(card.title).toBe("Grimbo");
    expect(card.stats.map((stat) => stat.value)).toEqual(["23", "1d 1h", "Westfall"]);
    expect(card.rows?.[0]).toMatchObject({ name: "Killed by", sub: "Defias Pillager" });
    expect(card.rows?.at(-1)?.sub).toBe("Fallen #3 of the guild");
    expect(hardcoreDeathCard(input, "fr").eyebrow).toContain("Tombé");
    expect(deathLine(input, "en")).toBe("🪦 **Grimbo** (level 23) has fallen, killed by Defias Pillager in Westfall. One life. Rest in peace.");
    expect(deathLine({ ...input, killer: null, zone: null }, "fr")).toBe("🪦 **Grimbo** (niveau 23) est tombé. Une seule vie. Repose en paix.");
    expect(formatAlive(3_000)).toBe("50m");
    expect(formatAlive(3 * 86_400 + 4 * 3600, "fr")).toBe("3j 4h");
  });

  it("picks the chosen channel, then one named like hardcore, then the achievement and notification channels", async () => {
    const text = (id: string, name: string) => ({ id, name, type: ChannelType.GuildText });
    expect(findHardcoreChannelIds([text("1", "general"), text("2", "🪦-graveyard"), text("3", "Hardcore"), { id: "4", name: "hardcore", type: ChannelType.GuildVoice }])).toEqual(["3", "2"]);
    expect(await hardcoreChannel(fakeDb().db, "g1", [text("ach", "achievements"), text("2", "graveyard")])).toBe("2");
    expect(await hardcoreChannel(fakeDb().db, "g1", [text("ach", "achievements")])).toBe("ach");
    expect(await hardcoreChannel(fakeDb({ settings: { hardcoreCardsEnabled: true, hardcoreChannelId: "pick", achievementChannelId: null, notifyChannelId: "notify" } }).db, "g1")).toBe("pick");
    expect(await hardcoreChannel(fakeDb({ settings: { hardcoreCardsEnabled: false, hardcoreChannelId: "pick" } }).db, "g1")).toBeNull();
    expect(await hardcoreChannel(fakeDb({ settings: { hardcoreCardsEnabled: true, hardcoreChannelId: "pick", notifyChannelId: "notify" } }).db, "g1", [], async (id) => id !== "pick")).toBe("notify");
  });

  it("lists the graveyard newest first and the longest alive, without hidden or test members", async () => {
    const members = [{ id: "m1", guildId: "g1", status: "ACTIVE", isTest: false, raceHidden: false, displayName: "Kev" }, { id: "m2", guildId: "g1", status: "ACTIVE", isTest: false, raceHidden: true, displayName: "Hidden" }];
    const { db } = fakeDb({ members });
    await applyHardcoreUpload(db, "g1", "m1", parseHardcoreUpload([
      { character: "Alpha", firstSeen: sec(NOW) - 9000, lastSeen: sec(NOW), level: 30, played: 5000, className: "MAGE" },
      { character: "Beta", firstSeen: sec(NOW) - 9000, lastSeen: sec(NOW), level: 40, played: 9000 },
      { character: "Gamma", firstSeen: sec(NOW) - 9000, lastSeen: sec(NOW), level: 12, died: sec(NOW) - 5000, zone: "Elwynn Forest" },
      { character: "Delta", firstSeen: sec(NOW) - 9000, lastSeen: sec(NOW), level: 18, died: sec(NOW) - 100, killer: "Hogger" }
    ]), NOW);
    await applyHardcoreUpload(db, "g1", "m2", parseHardcoreUpload([{ character: "Secret", firstSeen: sec(NOW) - 9000, level: 60, played: 999_999 }]), NOW);
    const graveyard = await loadGraveyard(db, "g1");
    expect(graveyard.rows.map((row) => row.name)).toEqual(["Delta", "Gamma"]);
    const survivors = await loadSurvivors(db, "g1", NOW);
    expect(survivors.rows.map((row) => row.name)).toEqual(["Beta", "Alpha"]);
    expect(graveyardEmbed(graveyard, "en").data.description).toContain("**Delta** (18): killed by Hogger");
    expect(survivorsEmbed(survivors, "en").data.description).toContain("🥇 **Beta** (40): 2h 30m");
    expect(graveyardEmbed({ rows: [], total: 0 }, "fr").data.description).toContain("Personne n'est encore tombé");
  });

  it("shows the officer setting, and /leaderboard knows both boards", () => {
    expect(hardcoreCardsReply(null)).toContain("Hardcore death cards: **on**");
    expect(hardcoreCardsReply({ hardcoreCardsEnabled: false, hardcoreChannelId: "123", language: "fr" })).toContain("**désactivées**. Salon : <#123>");
    expect(leaderboardBoard("graveyard")).toBe("graveyard");
    expect(LEADERBOARD_BOARDS.survivors.sub).toBe("survivors");
  });

  it("the companion sends own Hardcore characters only when sharing is on", () => {
    const database = { hardcore: { chars: { a: { name: "Grimbo", realm: "Doomhowl", first: 1_800_000_000, last: 1_800_000_100, class: "WARRIOR", level: 23, played: 90_000, died: 1_800_000_060, dlevel: 23, zone: "Westfall", killer: "Defias Pillager" }, b: { name: "", first: 1 } } } };
    expect(exportHardcore(database)).toEqual([{ character: "Grimbo", realm: "Doomhowl", firstSeen: 1_800_000_000, lastSeen: 1_800_000_100, className: "WARRIOR", level: 23, played: 90_000, died: 1_800_000_060, diedLevel: 23, zone: "Westfall", killer: "Defias Pillager" }]);
    expect(exportHardcore({ hardcore: { ...database.hardcore, off: true } })).toEqual([]);
    expect(exportHardcore({})).toEqual([]);
    // What the companion sends, the bot reads back.
    expect(parseHardcoreUpload(exportHardcore(database))[0]).toMatchObject({ character: "Grimbo", killer: "Defias Pillager", diedLevel: 23 });
  });
});
