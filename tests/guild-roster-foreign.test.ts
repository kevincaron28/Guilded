import { describe, expect, it } from "vitest";
import { applyGuildData, isForeignRoster } from "../src/services/guild-data.js";
import { parseAddonSnapshot } from "../src/integrations/addon.js";

// 5 December 2026: the addon keeps one guild roster per WoW account, so a member who logged an alt in another guild uploaded
// that guild's 154-member roster to Quebec Gold. It must change nothing here: no rows, no events, no MOTD.

const NOW = new Date("2026-12-05T20:00:00Z");
const AT = Math.floor(NOW.getTime() / 1000) - 600;

function rosterDb(inGuild: number) {
  const stored = Array.from({ length: inGuild }, (_, i) => ({ id: `r${i}`, name: `Member${i} Test`, nameKey: `member${i} test`, wowId: null, level: 60, className: "MAGE",
    rankName: null, rankIndex: null, lastOnlineAt: null, inGuild: true, observedAt: new Date((AT - 3600) * 1000), reportedById: null }));
  const writes: string[] = [];
  const write = (what: string) => async () => { writes.push(what); return { count: 1 }; };
  const none = async () => [];
  const tx = {
    guildRosterEntry: { findMany: async () => stored, upsert: write("roster"), create: write("roster"), update: write("roster"), updateMany: write("roster") },
    character: { findMany: none, update: write("character"), updateMany: write("character") },
    unclaimedCharacter: { findMany: none, update: write("unclaimed"), updateMany: write("unclaimed"), createMany: write("unclaimed") },
    guildEventEntry: { findMany: none, create: write("event") },
    guildText: { findUnique: async () => null, upsert: write("text") },
    characterRankSeen: { upsert: write("rank") }
  };
  return { tx: tx as never, writes };
}

const snapshot = (names: string[]) => parseAddonSnapshot({
  source: "Guilded", exportedAt: NOW, gameEdition: "forever",
  guildRoster: { at: AT, complete: true, members: names.map((name) => ({ name, class: "MAGE", level: 60 })) },
  guildEvents: [{ type: "join", actor: names[0], at: AT }],
  guildInfo: { at: AT, motd: "Another guild's message" }
});

describe("a roster read in another in-game guild", () => {
  it("is recognised when most of its names are not members here", () => {
    const stored = Array.from({ length: 40 }, (_, i) => ({ nameKey: `m${i}`, inGuild: true }));
    expect(isForeignRoster(Array.from({ length: 30 }, (_, i) => `x${i}`), stored)).toBe(true);
    expect(isForeignRoster(Array.from({ length: 30 }, (_, i) => `m${i}`), stored)).toBe(false);
    // A purge keeps only known names: still this guild's roster.
    expect(isForeignRoster(Array.from({ length: 12 }, (_, i) => `m${i}`), stored)).toBe(false);
    // Too little stored to judge (a new server): never foreign.
    expect(isForeignRoster(Array.from({ length: 30 }, (_, i) => `x${i}`), stored.slice(0, 10))).toBe(false);
  });

  it("changes nothing, for a member or an officer", async () => {
    for (const officer of [false, true]) {
      const db = rosterDb(40);
      const result = await applyGuildData(db.tx, "g", { memberId: "m", officer }, snapshot(Array.from({ length: 30 }, (_, i) => `Stranger${i} Other`)), NOW);
      expect(result).toMatchObject({ foreignRoster: 30, left: 0, shrinkRefused: 0, events: 0, text: false, leftEntries: [] });
      expect(db.writes).toEqual([]);
    }
  });

  it("still applies this guild's own roster", async () => {
    const db = rosterDb(40);
    const result = await applyGuildData(db.tx, "g", { memberId: "m", officer: false }, snapshot([...Array.from({ length: 38 }, (_, i) => `Member${i} Test`), "Newcomer One"]), NOW);
    expect(result.foreignRoster).toBe(0);
    expect(result.leftEntries.map((row) => row.name)).toEqual(["Member38 Test", "Member39 Test"]);
  });
});
