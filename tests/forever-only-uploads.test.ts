import { describe, expect, it, vi } from "vitest";
import { assertForeverEdition, assertSyncedEdition, FOREVER_ONLY_MESSAGE, gameEditionOf, GAME_EDITIONS, SUPPORTED_EDITION, SYNCED_EDITIONS, UNSYNCED_EDITION_MESSAGE } from "../companion/game-edition.mjs";
import { assertSnapshotEdition, GameEditionError } from "../src/services/game-edition.js";
import { validateRun, type DungeonRunInput } from "../src/services/dungeon-rules.js";
import { importCharacter } from "../src/services/character-import.js";
import type { AddonSnapshot } from "../src/integrations/addon.js";

// Stage 6 of docs/plans/FOREVER_ONLY_REMOVAL.md made Guilded WoW Forever only; guild syncs of the other WoW versions
// came back on 22 December 2026 (docs/plans/OTHER_WOW_VERSIONS.md). Guild uploads go only into an in-game guild of the
// same version; personal dungeon runs and dungeon rules stay WoW Forever only.
describe("WoW versions: uploads go only into an in-game guild of the same version", () => {
  it("still parses the removed editions' ids, so stored rows stay readable", () => {
    expect(SUPPORTED_EDITION).toBe("forever");
    expect(GAME_EDITIONS).toContain("retail");
    expect(gameEditionOf({ gameEdition: "classic-era" })).toBe("classic-era");
    expect(gameEditionOf({ interface: 120105 })).toBe("retail");
    expect(gameEditionOf({})).toBe("forever");
  });

  it("refuses with one plain message", () => {
    expect(() => assertForeverEdition("forever")).not.toThrow();
    for (const edition of ["classic-era", "classic-tbc", "classic-mists", "retail"]) expect(() => assertForeverEdition(edition)).toThrow(FOREVER_ONLY_MESSAGE);
  });

  it("addon snapshots: an edition Guilded does not know is refused", () => {
    const snapshot = (gameEdition: string) => ({ gameEdition, alts: [], characters: [], dungeonRuns: [] }) as unknown as AddonSnapshot;
    expect(() => assertSnapshotEdition(snapshot("forever"), "forever")).not.toThrow();
    expect(() => assertSnapshotEdition(snapshot("classic-wrath"), "forever")).toThrow(GameEditionError);
    expect(() => assertSyncedEdition("classic-wrath")).toThrow(UNSYNCED_EDITION_MESSAGE);
  });

  // docs/plans/OTHER_WOW_VERSIONS.md (owner, 22 December 2026: "Finish Discord sync"): every WoW version's guild
  // syncs again, into an in-game guild of the same version only.
  it.each(["classic-era", "classic-tbc", "classic-mists", "retail"])("a %s guild syncs again, and never into a WoW Forever guild", (edition) => {
    expect(SYNCED_EDITIONS).toEqual(["forever", "classic-era", "classic-tbc", "classic-mists", "retail"]);
    expect(() => assertSyncedEdition(edition)).not.toThrow();
    const snapshot = (gameEdition: string) => ({ gameEdition, alts: [], characters: [], dungeonRuns: [] }) as unknown as AddonSnapshot;
    expect(() => assertSnapshotEdition(snapshot(edition), edition as never)).not.toThrow();
    expect(() => assertSnapshotEdition(snapshot(edition), "forever")).toThrow(GameEditionError);
    expect(() => assertSnapshotEdition(snapshot("forever"), edition as never)).toThrow(GameEditionError);
  });

  it("dungeon runs: another WoW version is not a valid run", () => {
    const now = new Date("2026-11-07T20:00:00Z"), nowSec = Math.floor(now.getTime() / 1000);
    const run = (over: Partial<DungeonRunInput> = {}): DungeonRunInput => ({
      id: "QG-1", protocolVersion: 1, state: "COMPLETED", instanceId: 36, name: "The Deadmines", difficultyId: 1,
      startedAt: nowSec - 1800, endedAt: nowSec - 300, reporters: 1,
      players: [{ character: "Kev Stone", realm: "R", deaths: 0, presentSec: 1500, inGuild: true }], ...over
    });
    expect(validateRun(run(), now)).toEqual({ ok: true });
    expect(validateRun(run({ interface: 120105 } as Partial<DungeonRunInput>), now)).toEqual({ ok: false, reason: "WoW Forever only" });
    expect(validateRun(run({ gameEdition: "classic-era" } as Partial<DungeonRunInput>), now)).toEqual({ ok: false, reason: "WoW Forever only" });
  });

  it("character import: an edition Guilded does not know is refused before any database write", async () => {
    const create = vi.fn();
    const db = { member: { findUnique: vi.fn(async () => ({ guildId: "g", guild: { gameEdition: "forever" } })) }, character: { findMany: vi.fn(async () => []), create } };
    const parsed = { name: "Kev", realm: "Realm", className: "Mage", level: 80, gameEdition: "classic-wrath" } as never;
    await expect(importCharacter(db as never, "m", parsed)).rejects.toThrow();
    expect(create).not.toHaveBeenCalled();
  });

  it("character import: a Classic Era character goes only into a Classic Era in-game guild", async () => {
    const create = vi.fn();
    const db = { member: { findUnique: vi.fn(async () => ({ guildId: "g", guild: { gameEdition: "forever" } })) }, character: { findMany: vi.fn(async () => []), create } };
    const parsed = { name: "Kev", realm: "Doomhowl", className: "Mage", level: 60, gameEdition: "classic-era" } as never;
    await expect(importCharacter(db as never, "m", parsed)).rejects.toThrow("Select the matching WoW guild");
    expect(create).not.toHaveBeenCalled();
  });
});
