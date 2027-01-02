import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleOfficerButton, type OfficerDeps } from "../src/commands/officer-tools.js";
import { withoutNamedDoubles } from "../src/services/calendar-sync.js";
import { officerId } from "../src/services/officer-buttons.js";
import { answerMine, askMine, mineMenu, mineOptions, NONE_MINE } from "../src/services/raid-mine.js";
import { sameNamesFor, samePeopleOf } from "../src/services/raid-same-person.js";
import { signupLayout } from "../src/services/signup-layout.js";

// 1 January 2027, owner: two names on a Hyjal raid "might be the same person ... signed up in game with one character and in Discord
// with the other. How can this be fixed automatically in the future? Make sure it doesn't break anything." The two characters were
// once online together, so they are on two accounts: two friends, or one player with two. Only the player can say.
// The same flow against PostgreSQL, with the real buttons and posts: scripts/verify-raid-one-player.ts.

const claim = vi.hoisted(() => vi.fn());
vi.mock("../src/services/character-autolink.js", () => ({ claimCharacter: claim }));
vi.mock("../src/services/character-main.js", () => ({ refreshDefaultMain: async () => false }));

const answers = ["Georgy Lark [WARRIOR]", "Amy Frost [PRIEST]?", "Passing Stranger [ROGUE]"];
const pirate = { memberId: "m-pirate", status: "SIGNED_UP", characterId: "c-corsair", characterName: "El Corsair", member: { displayName: "Pirate Qc", characters: [{ id: "c-corsair" }] } };
const unclaimed = [
  { id: "u-georgy", name: "Georgy Lark", displayName: "Georgy Lark", realm: "WoW Forever", className: "Warrior", level: 48, gameEdition: "forever" },
  { id: "u-amy", name: "Amy", displayName: "Amy Frost", realm: "WoW Forever", className: "Priest", level: 60, gameEdition: "forever" }
];

const world = { characters: [] as { id: string; name: string; displayName: string | null; memberId: string }[], claims: [] as { memberId: string; nameKey: string; status: string }[], marks: [] as { memberId: string; gameKey: string }[], raid: {} as Record<string, unknown> };
const db = {
  raid: { findFirst: async () => world.raid, findMany: async () => [{ id: "r1", open: false, leaderMemberId: null, calendarUnlinked: answers, signups: [{ id: "s" }] }, { id: "r2", open: false, leaderMemberId: null, calendarUnlinked: ["Passing Stranger"], signups: [] }], updateMany: vi.fn(async () => ({ count: 1 })) },
  raidSignup: { findMany: async () => [pirate] },
  raidSamePerson: { findMany: async () => world.marks },
  unclaimedCharacter: { findMany: async () => unclaimed.filter(row => !world.characters.some(character => character.name === row.name)) },
  character: { findMany: async ({ where }: { where: { memberId?: string } }) => world.characters.filter(row => !where.memberId || row.memberId === where.memberId) },
  characterVerifyClaim: {
    findMany: async ({ where }: { where: { memberId: string } }) => world.claims.filter(row => row.memberId === where.memberId && ["BLOCKED", "REMOVED"].includes(row.status)),
    upsert: vi.fn(async ({ create }: { create: { memberId: string; nameKey: string; status: string } }) => { world.claims.push(create); })
  }
} as never;
const offered = async (memberId: string) => (await mineOptions(db, "g", "r1", memberId)).map(option => option.name);
const shown = async (signups = [pirate]) => withoutNamedDoubles(answers, signups, sameNamesFor(await samePeopleOf(db, "g", answers.map(entry => entry.split(" [")[0]!)), signups));

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(world, { characters: [{ id: "c-corsair", name: "El Corsair", displayName: null, memberId: "m-pirate" }], claims: [], marks: [], raid: { calendarUnlinked: answers, signups: [pirate] } });
  claim.mockImplementation(async (_db: unknown, _guild: string, memberId: string, id: string) => { const row = unclaimed.find(entry => entry.id === id)!; world.characters.push({ id: `c-${id}`, name: row.name, displayName: row.displayName, memberId }); });
});

describe("the question under a private raid answer", () => {
  it("lists every in-game answer the bot knows and nobody is linked to, and never points at one pair", async () => {
    expect(await offered("m-pirate")).toEqual(["Georgy Lark", "Amy Frost"]);
    expect(await offered("m-somebody")).toEqual(["Georgy Lark", "Amy Frost"]);
  });

  it("changes nothing by itself: both names stay, nothing is linked or written", async () => {
    await askMine(db, "g", "r1", "m-pirate", "en");
    expect(await shown()).toEqual(answers);
    expect(claim).not.toHaveBeenCalled();
    expect(world.claims).toEqual([]);
  });

  it("says nothing on a raid with no such answers, or when it can't be read", async () => {
    world.raid = { calendarUnlinked: [], signups: [pirate] };
    expect(await askMine(db, "g", "r1", "m-pirate", "en")).toEqual({ text: "", rows: [] });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await askMine({ raid: { findFirst: async () => { throw new Error("down"); } } } as never, "g", "r1", "m-pirate", "en")).toEqual({ text: "", rows: [] });
  });

  it("speaks English and French, and fits Discord's 25 options", () => {
    const many = Array.from({ length: 24 }, (_, i) => ({ id: `u${i}`, name: `Player ${"x".repeat(90)}${i}`, className: "Mage", level: 60, realm: "", nameKey: `${i}` }));
    const menu = mineMenu("en", "r1", many).rows[0]!.toJSON().components[0] as unknown as { placeholder: string; options: { label: string }[] };
    expect(menu.options).toHaveLength(25);
    expect(menu.options.every(option => option.label.length <= 100)).toBe(true);
    expect(menu.placeholder).toBe("Is one of these characters you?");
    const french = mineMenu("fr", "r1", many.slice(0, 2));
    expect(french.text).toContain("compté une seule fois");
    expect(JSON.stringify(french.rows[0]!.toJSON())).toContain("Aucun n'est à moi");
  });
});

describe("the player's answer", () => {
  it("yes links that one character and shows them once, here and on later raids", async () => {
    const answer = await answerMine(db, "g", "r1", "m-pirate", "u-georgy", ["u-georgy", "u-amy", NONE_MINE]);
    expect(answer).toMatchObject({ kind: "linked", character: { name: "Georgy Lark" }, raidIds: ["r1"] });
    expect(claim).toHaveBeenCalledTimes(1);
    expect(await shown()).toEqual(answers.slice(1));
  });

  it("two friends: none of these keeps both on the raid and is never asked again, for that player only", async () => {
    expect(await answerMine(db, "g", "r1", "m-pirate", NONE_MINE, ["u-georgy", NONE_MINE])).toEqual({ kind: "none", names: ["Georgy Lark"] });
    expect(claim).not.toHaveBeenCalled();
    expect(await shown()).toEqual(answers);
    expect(await offered("m-pirate")).toEqual(["Amy Frost"]); // answered after the menu was shown: not refused unseen
    expect(await offered("m-somebody")).toEqual(["Georgy Lark", "Amy Frost"]);
  });

  it("what an officer took away from a member is not offered to them again", async () => {
    world.claims = [{ memberId: "m-pirate", nameKey: "georgy lark", status: "REMOVED" }];
    expect(await offered("m-pirate")).toEqual(["Amy Frost"]);
  });

  it("a character that is not on this raid's list, or that somebody else just linked, links nothing", async () => {
    expect(await answerMine(db, "g", "r1", "m-pirate", "u-elsewhere", ["u-elsewhere"])).toEqual({ kind: "gone" });
    expect(claim).not.toHaveBeenCalled();
    claim.mockRejectedValueOnce(new Error("Georgy Lark is already linked to someone."));
    expect(await answerMine(db, "g", "r1", "m-pirate", "u-georgy", ["u-georgy"])).toEqual({ kind: "refused", reason: "Georgy Lark is already linked to someone." });
  });
});

describe("an in-game answer of a character that is linked by now", () => {
  const lark = (memberId: string) => ({ id: `c-${memberId}`, name: "Georgy Lark", displayName: null, memberId });
  it("is left out while its player has a sign-up, and comes back when they can't come", async () => {
    world.characters.push(lark("m-pirate"));
    expect(await shown()).toEqual(answers.slice(1));
    expect(await shown([{ ...pirate, status: "CANCELLED" }])).toEqual(answers);
  });
  it("stays when it is somebody else's, or when two members hold that name", async () => {
    world.characters.push(lark("m-friend"));
    expect(await shown()).toEqual(answers);
    world.characters.push(lark("m-pirate"));
    expect(await shown()).toEqual(answers);
  });
  it("an officer's Same person mark works as before", async () => {
    world.marks = [{ memberId: "m-pirate", gameKey: "georgy lark" }];
    expect(await shown()).toEqual(answers.slice(1));
    expect(await offered("m-pirate")).toEqual(["Amy Frost"]);
  });
});

describe("what others see", () => {
  const menuOf = async (raid: Record<string, unknown>, language: "en" | "fr" = "en") => {
    const reply = vi.fn<(payload: { content: string }) => Promise<void>>(async () => undefined);
    const row = { id: "r1", guildId: "g", title: "Hyjal", status: "PLANNED", scheduledAt: new Date(Date.now() + 86_400_000), signupsCloseAt: null, ...raid };
    const deps = { db: { ...(db as object), raid: { findFirst: async () => row } }, guildIdFor: async () => "g", languageFor: async () => language, refreshRaid: vi.fn(), refreshCore: vi.fn() } as unknown as OfficerDeps;
    await handleOfficerButton({ customId: officerId("raid", "r1", "menu"), user: { id: "o" }, guild: { id: "d" }, member: { permissions: { has: () => true }, roles: { cache: { some: () => false } } }, reply } as never, deps);
    return reply.mock.calls[0]![0].content;
  };
  it("officers get a quiet line in the Officer menu, only when there is something to match", async () => {
    expect(await menuOf({ calendarUnlinked: answers })).toContain("linked to nobody: Georgy Lark, Amy Frost, Passing Stranger. If one of them also signed up on Discord, press Same person");
    expect(await menuOf({ calendarUnlinked: answers }, "fr")).toContain("appuie sur Même personne");
    expect(await menuOf({ calendarUnlinked: [] })).not.toContain("🎮");
  });

  it("the post's own 🎮 line says where to answer, only when it has the Class & role button", () => {
    const text = (askMineOn: boolean) => JSON.stringify(signupLayout({ lang: "en", askMine: askMineOn, raid: { id: "r1", title: "Hyjal", description: null, status: "PLANNED", scheduledAt: new Date(), tankLimit: null, healerLimit: null, dpsLimit: null },
      signups: [{ memberId: "game:Georgy Lark", displayName: "Georgy Lark 🎮", role: "DPS", status: "SIGNED_UP", fromGame: true }] } as never, []).components.map(row => (row as unknown as { toJSON(): unknown }).toJSON()));
    expect(text(true)).toContain("is one of them you? press Class & role");
    expect(text(false)).toContain("🎮 signed up in game, not linked to Discord · ❔ role guessed");
  });
});
