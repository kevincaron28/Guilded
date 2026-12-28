import { beforeEach, describe, expect, it, vi } from "vitest";

// 28 December 2026: the run cards come after several other steps of an import's follow-up; one of those failing used to cost them.
const m = vi.hoisted(() => ({ notifyDungeon: vi.fn(async (_guild: unknown, _post: unknown, onLost?: () => void) => { onLost?.(); return false; }), board: vi.fn(async () => { throw new Error("board down"); }) }));
const down = vi.hoisted(() => async () => { throw new Error("database hiccup"); });
vi.mock("../src/database.js", () => ({ prisma: {
  guild: { findFirst: async () => ({ id: "g1", discordId: "d", scopeKey: "default" }) },
  guildSettings: { findUnique: async () => null }, wowGuild: { findMany: async () => [] }, companionDevice: { groupBy: async () => [] },
  lootAward: { findMany: down }
} }));
vi.mock("../src/services/notify.js", () => ({ notifyDungeon: m.notifyDungeon, notify: vi.fn(async () => undefined), notifications: {} }));
vi.mock("../src/services/profession-directory.js", () => ({ updateProfessionDirectory: down }));
vi.mock("../src/services/race-board.js", () => ({ updateRaceBoard: down }));
vi.mock("../src/services/character-main.js", () => ({ refreshDefaultMains: down }));
vi.mock("../src/services/card-known-guilds.js", () => ({ fillKnownGuilds: down }));
vi.mock("../src/services/dungeon-leaderboard.js", () => ({ updateDungeonLeaderboard: m.board }));
vi.mock("../src/services/dungeon-records.js", async (original) => ({ ...await original<object>(), recordRunHighlights: async () => undefined }));
vi.mock("../src/services/card-public-scores.js", () => ({ applyPublicScores: async () => undefined }));

import { followUpImport } from "../src/services/import-followup.js";

const run = (runRef: string) => ({ runRef, dungeonName: "Maraudon", difficultyId: 1, state: "COMPLETED", valid: true, durationSec: 1300, points: 5, guildRecord: false, previousGuildBest: null, personalRecords: [], players: ["Kev"], inGuildPlayers: ["Kev"], deaths: 0, unlinked: [], achievements: [] });
const result = { discovery: { discovered: 0 }, raids: [], epgpTransactions: [], held: { fresh: 0, rows: [] }, loot: { recordedIds: ["l1"] }, dungeons: { results: [run("QG-1"), run("QG-2")], duplicates: 0, malformed: 0 },
  readinessSnapshots: [], consumables: 0, calendarPlan: { matches: [], unmatched: [], game: null } };
beforeEach(() => { m.notifyDungeon.mockClear(); vi.spyOn(console, "warn").mockImplementation(() => undefined); });

describe("an import's follow-up", () => {
  it("posts every run card although each step before them fails, and tells which posts are still owed before the rest", async () => {
    const onRunPosts = vi.fn(async (owed: string[]) => { expect(m.board).not.toHaveBeenCalled(); expect(owed).toEqual(["QG-1", "QG-2"]); });
    await followUpImport({ id: "d" } as never, "g1", structuredClone(result) as never, { onRunPosts });
    expect(m.notifyDungeon).toHaveBeenCalledTimes(2);
    expect(onRunPosts).toHaveBeenCalledTimes(1);
    expect(m.board).toHaveBeenCalledTimes(1);
  });
});
