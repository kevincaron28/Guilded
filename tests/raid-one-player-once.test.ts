import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleOfficerButton, type OfficerDeps } from "../src/commands/officer-tools.js";
import { withoutNamedDoubles } from "../src/services/calendar-sync.js";
import { visibleRaidWhere } from "../src/services/core-privacy.js";
import { officerId } from "../src/services/officer-buttons.js";
import { answerMine, askMine, mineMenu, mineOptions, NONE_MINE, shownMine } from "../src/services/raid-mine.js";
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
  { id: "u-georgy", name: "Georgy Lark", displayName: "Georgy Lark", realm: "WoW Forever", className: "Warrior", level: 48, gameEdition: "forever", guildRankName: null as string | null },
  { id: "u-amy", name: "Amy", displayName: "Amy Frost", realm: "WoW Forever", className: "Priest", level: 60, gameEdition: "forever", guildRankName: null as string | null }
];

const world = { characters: [] as { id: string; name: string; displayName: string | null; memberId: string; guildRankName?: string; guildRankIndex?: number }[], roster: [] as { nameKey: string; rankName: string | null; rankIndex: number | null }[], rankRoles: [] as { rankIndex: number; discordRoleId: string }[], claims: [] as { memberId: string; nameKey: string; status: string }[], marks: [] as { memberId: string; gameKey: string }[], raid: {} as Record<string, unknown>, query: null as unknown };
const db = {
  raid: { findFirst: async (query: unknown) => { world.query = query; return world.raid; }, findMany: async () => [{ id: "r1", open: false, leaderMemberId: null, calendarUnlinked: answers, signups: [{ id: "s" }] }, { id: "r2", open: false, leaderMemberId: null, calendarUnlinked: ["Passing Stranger"], signups: [] }], updateMany: vi.fn(async () => ({ count: 1 })) },
  raidSignup: { findMany: async () => [pirate] },
  raidSamePerson: { findMany: async () => world.marks },
  unclaimedCharacter: { findMany: async () => unclaimed.filter(row => !world.characters.some(character => character.name === row.name)) },
  character: { findMany: async ({ where }: { where: { memberId?: string } }) => world.characters.filter(row => !where.memberId || row.memberId === where.memberId) },
  characterVerifyClaim: {
    findMany: async ({ where }: { where: { memberId: string } }) => world.claims.filter(row => row.memberId === where.memberId),
    upsert: vi.fn(async ({ create, update }: { create: { memberId: string; nameKey: string; status: string }; update: { status?: string } }) => {
      const known = world.claims.find(row => row.memberId === create.memberId && row.nameKey === create.nameKey);
      if (known) Object.assign(known, update); else world.claims.push({ ...create });
    })
  },
  guildRosterEntry: { findMany: async () => world.roster },
  guildRankRole: { findMany: async () => world.rankRoles }
} as never;
const offered = async (memberId: string) => (await mineOptions(db, "g", "r1", memberId)).map(option => option.name);
const shown = async (signups = [pirate]) => withoutNamedDoubles(answers, signups, sameNamesFor(await samePeopleOf(db, "g", answers.map(entry => entry.split(" [")[0]!)), signups));

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(world, { characters: [{ id: "c-corsair", name: "El Corsair", displayName: null, memberId: "m-pirate" }], claims: [], marks: [], roster: [], rankRoles: [], raid: { calendarUnlinked: answers, signups: [pirate] } });
  claim.mockImplementation(async (_db: unknown, _guild: string, memberId: string, id: string) => { const row = unclaimed.find(entry => entry.id === id)!; world.characters.push({ id: `c-${id}`, name: row.name, displayName: row.displayName, memberId }); });
});

describe("the question under a private raid answer", () => {
  it("lists every in-game answer the bot knows and nobody is linked to, and never points at one pair", async () => {
    expect(await offered("m-pirate")).toEqual(["Georgy Lark", "Amy Frost"]);
    expect(await offered("m-somebody")).toEqual(["Georgy Lark", "Amy Frost"]);
  });

  it("changes nothing by itself: both names stay, nothing is linked, and only the asking is remembered", async () => {
    await askMine(db, "g", "r1", "m-pirate", "en", "reply");
    expect(await shown()).toEqual(answers);
    expect(claim).not.toHaveBeenCalled();
    expect(world.claims.map(row => [row.nameKey, row.status])).toEqual([["georgy lark", "ASKED"], ["amy", "ASKED"]]);
  });

  const ids = (menu: Awaited<ReturnType<typeof askMine>>) => menu.rows.flatMap(row => (row.toJSON().components[0] as unknown as { options: { value: string }[] }).options.map(option => option.value));
  it("a sign-up reply asks each player about a character once, ever; only the panel they open keeps the menu, quietly", async () => {
    expect(ids(await askMine(db, "g", "r1", "m-pirate", "en", "reply"))).toEqual(["u-georgy", "u-amy", NONE_MINE]);
    for (const raid of ["r1", "r1", "r2"]) expect(await askMine(db, "g", raid, "m-pirate", "en", "reply")).toEqual({ text: "", rows: [] });
    const panel = await askMine(db, "g", "r1", "m-pirate", "en", "panel");
    expect([panel.text, ids(panel)]).toEqual(["", ["u-georgy", "u-amy", NONE_MINE]]);
    await answerMine(db, "g", "r1", "m-pirate", NONE_MINE, ids(panel));
    expect(await askMine(db, "g", "r1", "m-pirate", "en", "panel")).toEqual({ text: "", rows: [] });
    expect((await askMine(db, "g", "r1", "m-somebody", "en", "panel")).text).not.toBe("");
  });

  it("more in-game answers than one menu holds: the rest is asked on a later press, and can be picked", async () => {
    const crowd = Array.from({ length: 30 }, (_, i) => ({ ...unclaimed[0]!, id: `u-${i}`, name: `Crowd ${String.fromCharCode(97 + i % 26).repeat(3)}${i}`, displayName: null as unknown as string }));
    const before = unclaimed.splice(0, unclaimed.length, ...crowd);
    world.raid = { calendarUnlinked: crowd.map(row => `${row.name} [WARRIOR]`), signups: [pirate] };
    expect(ids(await askMine(db, "g", "r1", "m-pirate", "en", "reply"))).toHaveLength(25);
    expect(ids(await askMine(db, "g", "r1", "m-pirate", "en", "reply"))).toEqual(["u-24", "u-25", "u-26", "u-27", "u-28", "u-29", NONE_MINE]);
    expect(await askMine(db, "g", "r1", "m-pirate", "en", "reply")).toEqual({ text: "", rows: [] });
    expect((await answerMine(db, "g", "r1", "m-pirate", "u-29", ["u-29"])).kind).toBe("linked");
    unclaimed.splice(0, unclaimed.length, ...before);
  });

  it("choosing a spec in the same reply keeps the menu it had, and adds no name that came later", async () => {
    const first = await askMine(db, "g", "r1", "m-pirate", "en", "reply");
    const sent = first.rows.map(row => ({ components: row.components.map(part => ({ customId: "raidmine:r1", options: part.options.map(option => ({ value: option.data.value })) })) }));
    expect(shownMine(sent)).toEqual(["u-georgy", "u-amy"]);
    expect(shownMine([{ components: [{ customId: "raidspec:r1", options: [{ value: "x" }] }] }])).toEqual([]);
    expect(ids(await askMine(db, "g", "r1", "m-pirate", "en", ["u-georgy"]))).toEqual(["u-georgy", NONE_MINE]);
    expect(await askMine(db, "g", "r1", "m-pirate", "en", [])).toEqual({ text: "", rows: [] });
  });

  it("a WoW guild officer's character is never one press away: its in-game rank can give a Discord role", async () => {
    world.roster = [{ nameKey: "georgy lark", rankName: "Council", rankIndex: 2 }, { nameKey: "amy frost", rankName: "Raider", rankIndex: 3 }];
    world.rankRoles = [{ rankIndex: 1, discordRoleId: "officers" }, { rankIndex: 3, discordRoleId: "raiders" }];
    expect(await offered("m-pirate")).toEqual(["Georgy Lark", "Amy Frost"]);
    world.rankRoles.push({ rankIndex: 2, discordRoleId: "officers" });
    expect(await offered("m-pirate")).toEqual(["Amy Frost"]);
    world.roster[1]!.rankIndex = 1;
    expect(await offered("m-pirate")).toEqual([]);
    expect(await answerMine(db, "g", "r1", "m-pirate", "u-amy", ["u-amy"])).toEqual({ kind: "gone" });
    expect(claim).not.toHaveBeenCalled();
    // An officer's own second character: nothing to gain, so it is asked as usual.
    Object.assign(world.characters[0]!, { guildRankName: "Officer", guildRankIndex: 1 });
    expect(await offered("m-pirate")).toEqual(["Georgy Lark", "Amy Frost"]);
  });

  it("only reads a raid this player may see", async () => {
    await offered("m-somebody");
    expect(world.query).toMatchObject({ where: { AND: [visibleRaidWhere("m-somebody")] } });
  });

  it("says nothing on a raid with no such answers, or when it can't be read", async () => {
    world.raid = { calendarUnlinked: [], signups: [pirate] };
    expect(await askMine(db, "g", "r1", "m-pirate", "en", "reply")).toEqual({ text: "", rows: [] });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await askMine({ raid: { findFirst: async () => { throw new Error("down"); } } } as never, "g", "r1", "m-pirate", "en", "reply")).toEqual({ text: "", rows: [] });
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
