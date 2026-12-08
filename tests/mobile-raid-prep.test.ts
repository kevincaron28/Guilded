import { describe, expect, it, vi } from "vitest";
import { announceDropFor, raidPrepFor, setAttunementFor } from "../src/services/mobile-raid-prep.js";

const NOW = new Date("2026-12-08T12:00:00Z");
function db(member: unknown = { id: "m1", guildId: "g1" }) {
  const upsert = vi.fn().mockResolvedValue({});
  const create = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "d1", ...data }));
  return {
    member: { findFirst: vi.fn(async ({ where }: { where: { id?: string } }) => where.id ? { discordUserId: "user" } : member) },
    character: {
      findMany: vi.fn().mockResolvedValue([{ id: "c1", name: "Mira", displayName: "Mira Dawn", className: "Mage", isMain: true, attunements: [{ name: "molten core" }] }])
    },
    characterAttunement: { findMany: vi.fn().mockResolvedValue([{ name: "Karazhan Key" }]), upsert },
    raidCoreMember: { findMany: vi.fn().mockResolvedValue([
      { role: "DPS", member: { characters: [{ name: "Borin", displayName: null, attunements: [{ name: "Onyxia Key" }] }] } },
      { role: "TANK", member: { characters: [{ name: "Full", displayName: null, attunements: ["Onyxia Key", "Molten Core", "Blackwing Lair", "Naxxramas", "Karazhan Key"].map((name) => ({ name })) }] } }
    ]) },
    worldBuffDrop: {
      findMany: vi.fn().mockResolvedValue([{ id: "d0", buff: "ZANDALAR", dropsAt: new Date("2026-12-08T13:00:00Z"), location: "Stormwind", note: null, createdBy: "user" }]),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }), create
    },
    guildSettings: { findUnique: vi.fn().mockResolvedValue({ raidSignupChannelId: "555", language: "fr" }) }
  };
}

describe("raid prep from the phone", () => {
  it("lists my characters' done and missing attunements, the drops, and no officer list for a member", async () => {
    const answer = await raidPrepFor(db() as never, "user", "123456", false, () => true, NOW);
    expect(answer?.attunements).toEqual(["Onyxia Key", "Molten Core", "Blackwing Lair", "Naxxramas", "Karazhan Key"]);
    expect(answer?.characters[0]).toMatchObject({ name: "Mira Dawn", done: ["Molten Core"], missing: ["Onyxia Key", "Blackwing Lair", "Naxxramas", "Karazhan Key"] });
    expect(answer?.drops[0]).toMatchObject({ buff: "ZANDALAR", mine: true, location: "Stormwind" });
    expect(answer?.officerMissing).toBeNull();
  });
  it("gives officers the raid team's missing attunements, only for those missing some", async () => {
    const answer = await raidPrepFor(db() as never, "user", "123456", true, () => true, NOW);
    expect(answer?.officerMissing).toEqual([{ name: "Borin", role: "DPS", missing: ["Molten Core", "Blackwing Lair", "Naxxramas", "Karazhan Key"] }]);
  });
  it("answers nothing to a non-member, a bad guild id or a guild the pilot does not serve", async () => {
    expect(await raidPrepFor(db(null) as never, "user", "123456", false)).toBeNull();
    expect(await raidPrepFor(db() as never, "user", "abc", false)).toBeNull();
    expect(await raidPrepFor(db() as never, "user", "123456", false, () => false)).toBeNull();
  });
  it("marks an attunement done on my own character, with the offered spelling", async () => {
    const database = db();
    const outcome = await setAttunementFor(database as never, "user", { guildDiscordId: "123456", character: "mira dawn", attunement: " onyxia  key ", done: true });
    expect(outcome).toEqual({ status: "ok", character: "Mira Dawn", attunement: "Onyxia Key", done: true });
    expect(database.characterAttunement.upsert.mock.calls[0]![0]).toMatchObject({ where: { characterId_name: { characterId: "c1", name: "Onyxia Key" } }, create: { completed: true, source: "phone" } });
  });
  it("refuses a bad body, an unknown attunement, someone else's character and a non-member", async () => {
    const database = db();
    expect(await setAttunementFor(database as never, "user", { guildDiscordId: "123456", character: "Mira", attunement: "Onyxia Key", done: "yes" })).toEqual({ status: "invalid" });
    expect(await setAttunementFor(database as never, "user", { guildDiscordId: "123456", character: "Mira", attunement: "Made up", done: true })).toEqual({ status: "invalid" });
    expect(await setAttunementFor(database as never, "user", { guildDiscordId: "123456", character: "Borin", attunement: "Onyxia Key", done: true })).toEqual({ status: "gone" });
    expect(await setAttunementFor(db(null) as never, "user", { guildDiscordId: "123456", character: "Mira", attunement: "Onyxia Key", done: true })).toEqual({ status: "gone" });
    expect(database.characterAttunement.upsert).not.toHaveBeenCalled();
  });
  it("announces a future drop and says where to post it", async () => {
    const database = db();
    const outcome = await announceDropFor(database as never, "user", { guildDiscordId: "123456", buff: "ONYXIA", at: "2026-12-08T20:15:00Z", location: " Stormwind " }, () => true, NOW);
    expect(outcome).toMatchObject({ status: "ok", id: "d1", announceChannelId: "555", language: "fr" });
    expect(database.worldBuffDrop.create.mock.calls[0]![0].data).toMatchObject({ guildId: "g1", buff: "ONYXIA", createdBy: "user", location: "Stormwind" });
  });
  it("refuses an unknown buff, a past time, a time over 7 days away, a bad shape and a non-member", async () => {
    const database = db();
    const ask = (body: Record<string, unknown>, d = database) => announceDropFor(d as never, "user", { guildDiscordId: "123456", buff: "ONYXIA", at: "2026-12-08T20:15:00Z", ...body }, () => true, NOW);
    expect((await ask({ buff: "NOPE" })).status).toBe("invalid");
    expect((await ask({ at: "2026-12-08T11:00:00Z" })).status).toBe("invalid");
    expect((await ask({ at: "2026-12-20T11:00:00Z" })).status).toBe("invalid");
    expect((await ask({ at: "tomorrow" })).status).toBe("invalid");
    expect((await ask({ note: 5 })).status).toBe("invalid");
    expect(await ask({}, db(null))).toEqual({ status: "gone" });
    expect(database.worldBuffDrop.create).not.toHaveBeenCalled();
  });
});
