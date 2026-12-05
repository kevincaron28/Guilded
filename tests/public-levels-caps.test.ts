import { describe, expect, it, vi } from "vitest";
import { LEVEL_READ_CAPS, loadLevelBoard, noteLevelCap } from "../src/services/public-levels.js";

// Audit 3 Dec 2026 (leaderboards #10): the Race to 60 reads were capped with no order, so a full cap dropped whole guilds
// at random and nobody knew. Now every read takes the highest levels first and a full cap is logged.
describe("Race to 60 read caps", () => {
  it("logs only a source that filled its cap", () => {
    const log = vi.fn();
    expect(noteLevelCap("roster", LEVEL_READ_CAPS.roster - 1, log)).toBe(false);
    expect(noteLevelCap("outside", LEVEL_READ_CAPS.outside, log)).toBe(true);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]![0]).toContain("outside read reached its cap of 40000 rows");
  });

  it("reads every capped source highest level first, within its cap", async () => {
    const reads: Record<string, { orderBy?: unknown; take?: number }> = {};
    const source = (name: string) => ({ findMany: vi.fn(async (args: { orderBy?: unknown; take?: number }) => { reads[name] = args; return []; }) });
    const db = {
      guildSettings: { findMany: vi.fn(async () => [{ guildId: "g1", publicSlug: "qg", guild: { name: "Quebec Gold", discordId: "d1", page: null } }]) },
      character: source("linked"), guildRosterEntry: source("roster"), deviceCharacter: source("device"), armoryRosterEntry: source("armory"),
      publicProfileHidden: { findMany: vi.fn(async () => []) }, webCharacter: { findMany: vi.fn(async () => []) }, publicBoardHide: { findMany: vi.fn(async () => []) }
    };
    await loadLevelBoard(db as never, () => true);
    for (const name of ["linked", "roster", "device", "armory"] as const) {
      expect(reads[name]?.orderBy, name).toEqual([{ level: "desc" }, { name: "asc" }]);
      expect(reads[name]?.take, name).toBe(LEVEL_READ_CAPS[name]);
    }
  });
});
