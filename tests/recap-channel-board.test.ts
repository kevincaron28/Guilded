import { beforeEach, describe, expect, it, vi } from "vitest";

// The live refresh (updateRaceBoard, as the RACE_BOARD job calls it) with the race in the recap channel, and without.
const state = vi.hoisted(() => ({ settings: {} as Record<string, unknown>, hall: [] as Record<string, unknown>[], roster: [] as Record<string, unknown>[] }));
vi.mock("../src/config.js", () => ({ config: { PUBLIC_SITE_URL: "https://guildedwow.com" } }));
vi.mock("../src/database.js", () => ({ prisma: {
  character: { findMany: async () => [] }, unclaimedCharacter: { findMany: async () => state.roster }, guildRosterEntry: { findMany: async () => [] },
  levelRaceEntry: { findMany: async () => [], upsert: async () => ({}), deleteMany: async () => ({}) }, memberMilestone: { findMany: async () => [] },
  ladderSnapshot: { findMany: async () => [], findFirst: async () => null, upsert: async () => ({}), createMany: async () => ({}), deleteMany: async () => ({}) }, guildSettings: { findUnique: async () => ({ timezone: "America/Toronto" }) },
  raceHallEntry: { findMany: async () => [...state.hall], create: async ({ data }: { data: object }) => { const made = { id: `h${state.hall.length}`, removed: false, posted: false, messageId: null, ...data }; state.hall.push(made); return made; },
    update: async ({ where, data }: { where: { id: string }; data: object }) => Object.assign(state.hall.find(row => row["id"] === where.id)!, data) }
} }));
vi.mock("../src/services/guild.js", () => ({ createGuildService: () => ({ ensureGuild: async () => ({ id: "g", gameEdition: "forever" }), getSettings: async () => state.settings,
  updateSettings: async (_id: string, data: object) => Object.assign(state.settings, data) }) }));
import { HALL_CARD_FILE, updateRaceBoard } from "../src/services/race-board.js";

interface Sent { content?: string; embeds: { data: { title?: string; description?: string } }[]; files: { name?: string | null }[] }
function server(messages = new Map<string, Record<string, unknown>>(), failing: Error | null = null) {
  const sent: Sent[] = [];
  const channel = { id: "recap", isTextBased: () => true, messages: { fetch: vi.fn(async (arg: string | { limit: number }) => {
    if (typeof arg !== "string") return { find: () => undefined };
    if (failing) throw failing;
    const found = messages.get(arg);
    if (!found) throw Object.assign(new Error("Unknown Message"), { code: 10008 });
    return found;
  }) }, send: vi.fn(async (payload: Sent) => { sent.push(payload); const id = `m${sent.length}`, message = { id, author: { id: "bot" }, editable: true, pinned: false, edit: vi.fn(async () => undefined), pin: vi.fn(async () => undefined), channel, client: { user: { id: "bot" } } }; messages.set(id, message); return message; }) };
  const guild = { id: "d", name: "Québec Gold", client: { user: { id: "bot" } }, channels: { fetch: async () => channel }, members: { cache: new Map(), fetch: async () => null } };
  return { guild: guild as never, channel, sent, messages };
}
const settings = (over: object = {}) => ({ raceBoardEnabled: true, raceBoardChannelId: "recap", weeklyReportChannelId: "recap", recapChannelEnabled: true, raceBoardMessageId: null, language: "fr", timezone: "America/Toronto", raceBoardTop: 50, raceEnded: false,
  raceHallBackfilledAt: new Date("2026-11-10T00:00:00Z"), publicDungeonRuns: true, ...over });

describe("refreshing the race in the recap channel", () => {
  beforeEach(() => {
    state.settings = settings();
    state.hall = [];
    state.roster = [{ nameKey: "aria stone", name: "Aria Stone", displayName: null, className: "Mage", race: "Orc", level: 60, professions: [], lastSeenAt: new Date() }, { nameKey: "bo vale", name: "Bo Vale", displayName: null, className: "Rogue", race: "Troll", level: 58, professions: [], lastSeenAt: new Date() }];
  });
  it("posts one pinned race post with the full list's link, then the new 60 as its picture and one line, and draws the race again with them on it", async () => {
    const s = server();
    expect(await updateRaceBoard(s.guild, true)).toBe(true);
    expect(s.sent).toHaveLength(2);
    expect(s.sent[0]!.embeds[0]!.data.title).toBe("🏁 Course au niveau 60");
    expect(s.sent[0]!.embeds[0]!.data.description).toContain("https://guildedwow.com/leaderboards/levels/?guild=g&lang=fr");
    expect(s.sent[1]!.embeds).toEqual([]);
    expect(s.sent[1]!.content).toContain("60");
    expect(s.sent[1]!.files[0]!.name).toBe(HALL_CARD_FILE);
    const race = s.messages.get("m1") as { pin: ReturnType<typeof vi.fn>; edit: ReturnType<typeof vi.fn> };
    expect(race.pin).toHaveBeenCalledOnce();
    expect(race.edit).toHaveBeenCalledOnce();
    expect(state.settings["raceBoardMessageId"]).toBe("m1");
    // The next refresh edits the same post and posts nothing.
    expect(await updateRaceBoard(s.guild, true)).toBe(true);
    expect(s.sent).toHaveLength(2);
    expect(race.edit).toHaveBeenCalledTimes(2);
  }, 30_000);
  it("never posts a second race post because Discord failed to give the first one", async () => {
    state.settings = settings({ raceBoardMessageId: "m9" });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const s = server(new Map(), Object.assign(new Error("Service Unavailable"), { code: 0 }));
    await expect(updateRaceBoard(s.guild, true)).rejects.toThrow("Service Unavailable");
    expect(s.sent).toHaveLength(0);
    quiet.mockRestore();
  });
  it("leaves every other server as it was: usual board, full level 60 post, no pin", async () => {
    state.settings = settings({ recapChannelEnabled: false });
    const s = server();
    expect(await updateRaceBoard(s.guild, true)).toBe(true);
    expect(s.sent[0]!.embeds[0]!.data.description ?? "").not.toContain("guildedwow.com/leaderboards/levels");
    expect(s.sent[1]!.embeds).toHaveLength(1);
    expect((s.messages.get("m1") as { pin: ReturnType<typeof vi.fn> }).pin).not.toHaveBeenCalled();
  }, 30_000);
});
