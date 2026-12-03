import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DungeonImportResult } from "../src/services/dungeon-import.js";

const state = vi.hoisted(() => ({ postUnranked: false }));
const notifyDungeon = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<boolean>>(async () => true));
vi.mock("../src/database.js", () => ({ prisma: {
  guildSettings: { findUnique: async () => ({ dungeonHighlightsEnabled: true, dungeonUnrankedPosts: state.postUnranked }) },
  wowGuild: { findMany: async () => [] }, companionDevice: { groupBy: async () => [] }
} }));
vi.mock("../src/services/notify.js", () => ({ notifyDungeon, notify: vi.fn(), notifications: {} }));
vi.mock("../src/services/dungeon-records.js", async (original) => ({ ...await original<object>(), recordRunHighlights: async () => undefined }));
vi.mock("../src/services/card-public-scores.js", () => ({ applyPublicScores: async () => undefined }));
vi.mock("../src/services/card-format.js", async (original) => ({ ...await original<object>(), loadCardTimeZone: async () => undefined }));

import { announceDungeonRuns } from "../src/services/import-followup.js";

const farm: DungeonImportResult = { runRef: "FARM", dungeonName: "Maraudon", difficultyId: 1, state: "COMPLETED", valid: true, durationSec: 1300, points: 0,
  guildRecord: false, previousGuildBest: null, personalRecords: [], players: ["Kev"], deaths: 0, unlinked: [], achievements: [],
  playerDetails: [{ character: "Kev", deaths: 0, presentSec: 1300, points: 0, unrankedReason: "Below level range" }] };
const announce = (guildId?: string) => announceDungeonRuns({} as never, { results: [farm], duplicates: 0, malformed: 0 } as never, guildId);

beforeEach(() => { notifyDungeon.mockClear(); state.postUnranked = false; });

describe("unranked run posts", () => {
  it("posts nothing by default, and still reports a completed run", async () => {
    expect(await announce("g1")).toBe(true);
    expect(notifyDungeon).not.toHaveBeenCalled();
  });
  it("posts when an officer asked for them, and for a simulation with no server", async () => {
    state.postUnranked = true;
    await announce("g1");
    expect(notifyDungeon).toHaveBeenCalledTimes(1);
    state.postUnranked = false;
    await announce();
    expect(notifyDungeon).toHaveBeenCalledTimes(2);
  });
});
