import { describe, expect, it, vi } from "vitest";
import { LEVEL_READ_CAPS, LEVEL_READ_PAGE, loadLevelBoard, noteLevelCap, readLevelPages } from "../src/services/public-levels.js";

// Audit 3 Dec 2026 (leaderboards #10): the Race to 60 reads were capped with no order, so a full cap dropped whole guilds
// at random and nobody knew. Now every read takes the highest levels first, page by page, and only a full ceiling is logged.
describe("Race to 60 read caps", () => {
  it("logs only a source that filled its cap", () => {
    const log = vi.fn();
    expect(noteLevelCap("roster", LEVEL_READ_CAPS.roster - 1, log)).toBe(false);
    expect(noteLevelCap("outside", LEVEL_READ_CAPS.outside, log)).toBe(true);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]![0]).toContain(`outside read reached its cap of ${LEVEL_READ_CAPS.outside} rows`);
  });

  it("reads every page until a short one: nothing past the first page is dropped", async () => {
    const total = LEVEL_READ_PAGE * 2 + 7;
    const all = Array.from({ length: total }, (_, index) => index);
    const read = vi.fn(async ({ skip, take }: { skip: number; take: number }) => all.slice(skip, skip + take));
    const log = vi.fn();
    const rows = await readLevelPages("armory", read, log);
    expect(rows).toEqual(all);
    expect(read).toHaveBeenCalledTimes(3);
    expect(read.mock.calls.map(([page]) => page.skip)).toEqual([0, LEVEL_READ_PAGE, LEVEL_READ_PAGE * 2]);
    expect(log).not.toHaveBeenCalled();
  });

  it("stops at the ceiling and logs it", async () => {
    const read = vi.fn(async ({ take }: { skip: number; take: number }) => Array.from({ length: take }, () => 1));
    const log = vi.fn();
    const rows = await readLevelPages("roster", read, log);
    expect(rows).toHaveLength(LEVEL_READ_CAPS.roster);
    expect(read).toHaveBeenCalledTimes(Math.ceil(LEVEL_READ_CAPS.roster / LEVEL_READ_PAGE));
    expect(log).toHaveBeenCalledTimes(1);
  });

  // The first read of each source is the board; the linked characters are read once more for their full names (lost-letters.ts).
  it("reads every source highest level first, in pages, with a stable order", async () => {
    const reads: Record<string, { orderBy?: unknown; take?: number; skip?: number }> = {};
    const source = (name: string) => ({ findMany: vi.fn(async (args: { orderBy?: unknown; take?: number; skip?: number }) => { reads[name] ??= args; return []; }) });
    const db = {
      guildSettings: { findMany: vi.fn(async () => [{ guildId: "g1", publicSlug: "qg", guild: { name: "Quebec Gold", discordId: "d1", page: null } }]) },
      character: source("linked"), guildRosterEntry: source("roster"), deviceCharacter: source("device"), armoryRosterEntry: source("armory"),
      publicProfileHidden: { findMany: vi.fn(async () => []) }, webCharacter: { findMany: vi.fn(async () => []) }, publicBoardHide: { findMany: vi.fn(async () => []) }
    };
    await loadLevelBoard(db as never, () => true);
    for (const name of ["linked", "roster", "device", "armory"] as const) {
      expect(reads[name]?.orderBy, name).toEqual([{ level: "desc" }, { name: "asc" }, { id: "asc" }]);
      expect(reads[name]?.take, name).toBe(LEVEL_READ_PAGE);
      expect(reads[name]?.skip, name).toBe(0);
    }
  });
});
