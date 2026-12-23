import { describe, expect, it } from "vitest";
import { guildEdition } from "../src/services/game-edition.js";
import { guildKnownNames } from "../src/services/raid-progress.js";
import { takeGuildSnapshot } from "../src/services/stat-snapshots.js";

// Discord sync for the other WoW versions, stage S2 (docs/plans/OTHER_WOW_VERSIONS.md): a guild's roster, events and
// raid kills are read under the guild's own WoW version, never WoW Forever's alone.
const guildTable = (gameEdition: string | null) => ({ findUnique: async () => (gameEdition === null ? null : { gameEdition }) });

describe("guildEdition", () => {
  it("reads the in-game guild's WoW version", async () => {
    expect(await guildEdition({ guild: guildTable("classic-era") }, "g")).toBe("classic-era");
    expect(await guildEdition({ guild: guildTable("retail") }, "g")).toBe("retail");
  });
  it("falls back to WoW Forever for a missing row, an unknown version or no guild table", async () => {
    expect(await guildEdition({ guild: guildTable(null) }, "g")).toBe("forever");
    expect(await guildEdition({ guild: guildTable("classic-wrath") }, "g")).toBe("forever");
    expect(await guildEdition({}, "g")).toBe("forever");
    expect(await guildEdition({ guild: { findUnique: async () => { throw new Error("down"); } } }, "g")).toBe("forever");
  });
});

describe("a Classic Era guild's own data", () => {
  it("counts the roster and the day's joins and leaves of the guild's version", async () => {
    const asked: unknown[] = [];
    const db = {
      guild: guildTable("classic-era"),
      member: { count: async () => 1 },
      character: { findMany: async () => [] },
      memberActivityTotal: { aggregate: async () => ({ _sum: { messages: 0, voiceSeconds: 0 } }), count: async () => 0 },
      raid: { count: async () => 0 }, dungeonRun: { count: async () => 0 },
      guildRosterEntry: { count: async ({ where }: { where: { gameEdition: string } }) => { asked.push(where.gameEdition); return 7; } },
      guildEventEntry: { count: async ({ where }: { where: { gameEdition: string } }) => { asked.push(where.gameEdition); return 1; } },
      guildStatSnapshot: { findFirst: async () => null, findUnique: async () => null, upsert: async () => undefined },
      guildSettings: { findUnique: async () => ({ statsEnabled: true }), update: async () => undefined }
    };
    const snapshot = await takeGuildSnapshot(db as never, "g", 10, new Date("2026-12-22T12:00:00Z"));
    expect(snapshot).toMatchObject({ inGuildMembers: 7, joins: 1, leaves: 1 });
    expect(asked).toEqual(["classic-era", "classic-era", "classic-era"]);
  });

  it("knows a raid kill's players by name although the roster keys carry the realm", async () => {
    const db = {
      guild: guildTable("classic-era"),
      guildRosterEntry: { findMany: async ({ where }: { where: { gameEdition: string } }) => (where.gameEdition === "classic-era" ? [{ nameKey: "thrall-whitemane" }] : []) },
      character: { findMany: async () => [] }
    };
    const known = await guildKnownNames(db as never, "g");
    expect(known.has("thrall-whitemane")).toBe(true);
    expect(known.has("thrall")).toBe(true);
  });

  it("keeps a WoW Forever guild's names as they are", async () => {
    const db = { guild: guildTable("forever"), guildRosterEntry: { findMany: async () => [{ nameKey: "jaina proudmoore" }] }, character: { findMany: async () => [] } };
    expect([...await guildKnownNames(db as never, "g")]).toEqual(["jaina proudmoore"]);
  });
});
