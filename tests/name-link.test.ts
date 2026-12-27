import { beforeEach, describe, expect, it, vi } from "vitest";

// Kevin, 27 December 2026: a character whose first AND last name is one member's Discord name is linked without asking, with
// a private message and a "Not mine" button. A first name alone still only asks (his rule of 21 December).

type Row = Record<string, unknown> & { id: string; name: string };
const world = vi.hoisted(() => {
  const state = {
    unclaimed: [] as Row[], characters: [] as Row[], claims: [] as { memberId: string; nameKey: string; status: string }[],
    settings: { language: "en" } as Record<string, unknown>, accepted: new Set<string>(), notice: null as { characterIds: string } | null
  };
  const key = (value: unknown) => String(value ?? "").toLowerCase();
  const db = {
    unclaimedCharacter: {
      findMany: async () => [...state.unclaimed],
      delete: async ({ where }: { where: { id: string } }) => { state.unclaimed = state.unclaimed.filter((row) => row.id !== where.id); }
    },
    guildSettings: { findUnique: async () => state.settings },
    memberOnboarding: { findUnique: async ({ where }: { where: { guildId_discordUserId: { discordUserId: string } } }) => ({ rulesAcceptedAt: state.accepted.has(where.guildId_discordUserId.discordUserId) ? new Date() : null }) },
    memberLinkNotice: { findUnique: async () => state.notice, upsert: vi.fn(async () => ({})) },
    character: {
      count: async ({ where }: { where: { memberId: string } }) => state.characters.filter((row) => row["memberId"] === where.memberId).length,
      findMany: async ({ where }: { where: { memberId: string } }) => state.characters.filter((row) => row["memberId"] === where.memberId),
      findFirst: async ({ where }: { where: { memberId?: string; name?: string | { equals: string }; OR?: { name?: { equals: string }; displayName?: { equals: string } }[] } }) => {
        const named = (row: Row, part: { name?: string | { equals: string }; displayName?: { equals: string } }) =>
          (part.name !== undefined && key(row.name) === key(typeof part.name === "string" ? part.name : part.name.equals)) || (part.displayName !== undefined && key(row["displayName"]) === key(part.displayName.equals));
        return state.characters.find((row) => (!where.memberId || row["memberId"] === where.memberId) && (where.OR ?? [where]).some((part) => named(row, part))) ?? null;
      },
      findUnique: async () => null, update: async () => ({})
    },
    characterVerifyClaim: {
      findFirst: async ({ where }: { where: { memberId: string; nameKey: string; status?: { in: string[] } } }) =>
        state.claims.find((claim) => claim.memberId === where.memberId && claim.nameKey === where.nameKey && (!where.status || where.status.in.includes(claim.status))) ?? null,
      upsert: vi.fn(async ({ create }: { create: { memberId: string; nameKey: string; status: string } }) => { state.claims.push(create); return create; })
    }
  };
  const addCharacter = vi.fn(async (input: { memberId: string; name: string; realm: string; displayName?: string; linkEvidence?: string }) => { state.characters.push({ ...input, id: `c-${input.name}` }); });
  return { state, db, addCharacter };
});
vi.mock("../src/services/guild.js", () => ({ createGuildService: () => ({ addCharacter: world.addCharacter, ensureMember: async (_guildId: string, discordId: string) => ({ id: `m-${discordId}` }) }) }));
vi.mock("../src/services/member-cache.js", () => ({ cacheAllMembers: async () => undefined }));
vi.mock("../src/services/character-main.js", () => ({ refreshDefaultMain: async () => false }));

const { autoLinkUnclaimed, matchFullNames, nameCandidates, statedNames } = await import("../src/services/character-autolink.js");

const row = (id: string, name: string, extra: Record<string, unknown> = {}): Row => ({ id, name, displayName: name, realm: "WoW Forever", className: "Priest", level: 60, gameEdition: "forever", guildId: "g", lastSeenAt: new Date(), ...extra });
const person = (id: string, ...names: string[]) => ({ id, names: names.flatMap(nameCandidates), stated: names.flatMap(statedNames) });

describe("which Discord names are a character's full name", () => {
  const ray = [{ id: "c", name: "Ray Stone" }];
  it.each(["Ray Stone", "ray stone", "[GOLD] Ray Stone", "Ray Stone | Priest", "Ráy  Stone", "ray_stone", "Tank - Ray Stone"])("%s is", (name) => {
    expect(matchFullNames(ray, [person("d1", name), person("d2", "Amy")])).toEqual([{ characterId: "c", discordId: "d1" }]);
  });
  it.each(["Ray", "Stone Ray", "Not Ray Stone", "Ray Stones", "Ray | Stone", "raystone", "Kev (Ray Stone)"])("%s is not, so it is never linked without asking", (name) => {
    expect(matchFullNames(ray, [person("d1", name)])).toEqual([]);
  });
  it("two names of the same person never add up to one", () => {
    expect(matchFullNames(ray, [person("d1", "Ray", "stone")])).toEqual([]);
  });
  it("a second member it could also be makes it a question again", () => {
    expect(matchFullNames(ray, [person("d1", "Ray Stone"), person("d2", "Ray Stone")])).toEqual([]);
    expect(matchFullNames(ray, [person("d1", "Ray Stone"), person("d2", "Stone | Ray")])).toEqual([]);
  });
  it("a first name alone never links, and an old first-name row beside the full one is one character", () => {
    expect(matchFullNames([{ id: "c", name: "Ray" }], [person("d1", "Ray")])).toEqual([]);
    expect(matchFullNames([{ id: "old", name: "Ray", displayName: "Ray Stone" }, { id: "full", name: "Ray Stone" }], [person("d1", "Ray Stone")])).toEqual([{ characterId: "full", discordId: "d1" }]);
  });
});

describe("linking a full name match after an upload", () => {
  const send = vi.fn<(id: string, message: { content: string; components: { toJSON(): unknown }[] }) => Promise<unknown>>(async () => ({}));
  const guild = (...people: [id: string, displayName: string][]) => ({
    name: "Québec Gold", client: { users: { send } },
    members: { cache: new Map(people.map(([id, displayName]) => [id, { id, displayName, user: { bot: false, username: `user${id}`, globalName: null } }])) }
  });
  const run = (...people: [string, string][]) => autoLinkUnclaimed(guild(...people) as never, world.db as never, "g");

  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(world.state, { unclaimed: [row("u1", "Ray Stone")], characters: [], claims: [], settings: { language: "en", nameLinkEnabled: true }, accepted: new Set(), notice: null });
  });

  it("links it as a name match (never as proof) and tells the member, with a Not mine button", async () => {
    expect(await run(["d1", "Ray Stone"])).toEqual([{ character: "Ray Stone", member: "Ray Stone", memberId: "m-d1", linked: true }]);
    expect(world.addCharacter).toHaveBeenCalledTimes(1);
    expect(world.addCharacter.mock.calls[0]![0]).toMatchObject({ memberId: "m-d1", name: "Ray Stone" });
    expect(world.addCharacter.mock.calls[0]![0].linkEvidence).toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);
    const [to, message] = send.mock.calls[0]!;
    expect(to).toBe("d1");
    expect(message.content).toContain("I linked **Ray Stone** to you on **Québec Gold**");
    const buttons = JSON.stringify(message.components.map((component) => component.toJSON()));
    expect(buttons).toContain("Not mine");
    // The existing confirm step, which records the same refusal as the question's "Not mine".
    expect(buttons).toContain("linked:no:c-Ray Stone");
    expect(world.db.memberLinkNotice.upsert).toHaveBeenCalledTimes(1);
  });

  it("speaks French on a French server", async () => {
    world.state.settings = { language: "fr" };
    await run(["d1", "Ray Stone"]);
    expect(send.mock.calls[0]![1].content).toContain("J'ai lié **Ray Stone** à toi");
    expect(JSON.stringify(send.mock.calls[0]![1].components.map((component) => component.toJSON()))).toContain("Pas à moi");
  });

  it("keeps the link when private messages are closed", async () => {
    send.mockRejectedValueOnce(new Error("Cannot send messages to this user"));
    expect(await run(["d1", "Ray Stone"])).toHaveLength(1);
    expect(world.state.characters).toHaveLength(1);
  });

  it("links someone who was asked before and never answered", async () => {
    world.state.claims = [{ memberId: "m-d1", nameKey: "ray stone", status: "ASKED" }];
    expect(await run(["d1", "Ray Stone"])).toMatchObject([{ linked: true }]);
  });

  it.each(["BLOCKED", "REMOVED"])("never links back what the member or an officer unlinked (%s)", async (status) => {
    world.state.claims = [{ memberId: "m-d1", nameKey: "ray stone", status }];
    expect(await run(["d1", "Ray Stone"])).toEqual([]);
    expect(world.addCharacter).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("never takes a character someone already has", async () => {
    world.state.characters = [row("c9", "Ray Stone", { memberId: "m-other" })];
    expect(await run(["d1", "Ray Stone"])).toEqual([]);
    expect(world.addCharacter).not.toHaveBeenCalled();
  });

  it("asks instead when an officer switched it off, and when the rules must be accepted first", async () => {
    world.state.settings = { language: "en", nameLinkEnabled: false };
    const off = await run(["d1", "Ray Stone"]);
    expect(off).toEqual([{ character: "Ray Stone", member: "Ray Stone", memberId: "m-d1" }]);
    expect(send.mock.calls[0]![1].content).toContain("Is this your character?");
    world.state.claims = [];
    world.state.settings = { language: "en", nameLinkEnabled: true, rulesGate: true, rulesChannelId: "rules" };
    expect((await run(["d1", "Ray Stone"]))[0]?.linked).toBeUndefined();
    expect(world.addCharacter).not.toHaveBeenCalled();
    world.state.claims = [];
    world.state.accepted.add("d1");
    expect(await run(["d1", "Ray Stone"])).toMatchObject([{ linked: true }]);
  });

  it("a looser match still only asks: an older character known by its first name, or the names the other way round", async () => {
    world.state.unclaimed = [row("u1", "Ray", { displayName: "Ray Stone" })];
    expect(await run(["d1", "Ray"])).toEqual([{ character: "Ray", member: "Ray", memberId: "m-d1" }]);
    world.state.unclaimed = [row("u2", "Amy Frost")];
    expect(await run(["d2", "Frost Amy"])).toEqual([{ character: "Amy Frost", member: "Frost Amy", memberId: "m-d2" }]);
    expect(world.addCharacter).not.toHaveBeenCalled();
    expect(send.mock.calls[0]![1].content).toContain("Is this your character?");
  });

  it("links at most fifteen per upload and leaves the rest for the next one, unasked", async () => {
    const letters = "abcdefghijklmnopqrst".split("");
    world.state.unclaimed = letters.map((letter) => row(`u-${letter}`, `Player${letter} Stone${letter}`));
    const people = letters.map((letter): [string, string] => [`d-${letter}`, `Player${letter} Stone${letter}`]);
    expect(await run(...people)).toHaveLength(15);
    expect(send).toHaveBeenCalledTimes(15);
    expect(await run(...people)).toHaveLength(5);
  });
});
