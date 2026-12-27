import { beforeEach, describe, expect, it, vi } from "vitest";

// Kevin, 27 December 2026: /core add for a player with no linked character answered "Pick one of your linked characters",
// as if the officer had none. It now names the player, says which case it is, and links a character right there.

type Row = Record<string, unknown> & { id: string; name: string };
const world = vi.hoisted(() => {
  const state = { characters: [] as Row[], unclaimed: [] as Row[], members: {} as Record<string, string>, language: "en" };
  type Where = { id?: string; memberId?: string; detachedAt?: unknown; OR?: { name?: { startsWith: string }; displayName?: { startsWith: string } }[] };
  const matches = (row: Row, where: Where) => (where.id === undefined || row.id === where.id) && (where.memberId === undefined || row["memberId"] === where.memberId)
    && (where.detachedAt ? Boolean(row["detachedAt"]) : !row["detachedAt"])
    && (!where.OR || where.OR.some((part) => (["name", "displayName"] as const).some((key) => {
      const wanted = part[key]?.startsWith.toLowerCase();
      return wanted !== undefined && String(row[key] ?? "").toLowerCase().startsWith(wanted);
    })));
  const withMember = (row: Row) => ({ ...row, member: { displayName: state.members[String(row["memberId"])] ?? "?" } });
  const prisma = {
    guildSettings: { findUnique: async () => ({ language: state.language }) },
    character: {
      findMany: async ({ where }: { where: Where }) => state.characters.filter((row) => matches(row, where)).map(withMember),
      findFirst: async ({ where }: { where: Where }) => { const row = state.characters.find((entry) => matches(entry, where)); return row ? withMember(row) : null; }
    },
    unclaimedCharacter: {
      findMany: async () => [...state.unclaimed],
      findFirst: async ({ where }: { where: { id: string } }) => state.unclaimed.find((row) => row.id === where.id) ?? null
    }
  };
  const linkUnclaimed = vi.fn(async (_db: unknown, memberId: string, row: Row) => {
    state.unclaimed = state.unclaimed.filter((entry) => entry.id !== row.id);
    state.characters.push({ ...row, id: `linked-${row.id}`, memberId });
    return { isMain: true };
  });
  return { state, prisma, linkUnclaimed };
});
vi.mock("../src/database.js", () => ({ prisma: world.prisma }));
vi.mock("../src/services/character-autolink.js", () => ({ linkUnclaimed: world.linkUnclaimed }));

const { addedText, withPlayerCharacter } = await import("../src/commands/core-link-character.js");
const { findTypedCharacter, linkForPlayer } = await import("../src/services/officer-link.js");
const { CharacterNeededError } = await import("../src/services/signup-character.js");

const row = (id: string, name: string, extra: Record<string, unknown> = {}): Row => ({ id, name, displayName: name, realm: "WoW Forever", className: "Priest", level: 60, gameEdition: "forever", guildId: "g", ...extra });
const prompt = { guildId: "g", core: { id: "core", name: "Pull Before Ready" }, memberId: "daisuke", player: "Daisuke" };

const OFFICER = { permissions: { has: () => true }, roles: { cache: [] } };
const LEADER = { permissions: { has: () => false }, roles: { cache: [{ id: "r", name: "Raid Leader" }] } };
const NOBODY = { permissions: { has: () => false }, roles: { cache: [] } };

/** The officer's presses, in order; after them the message waits forever (an open button). */
function officerRun(events: ReturnType<typeof press>[], member: unknown = OFFICER) {
  const message = { id: "private", awaitMessageComponent: vi.fn(() => { const next = events.shift(); return next ? Promise.resolve(next) : new Promise<never>(() => undefined); }) };
  const shown: { content: string; components: { toJSON(): { components: { custom_id?: string; customId?: string }[] } }[] }[] = [];
  const interaction = {
    user: { id: "kev" }, guild: { id: "discord" }, member, replied: false, deferred: false,
    deferReply: vi.fn(async () => undefined),
    editReply: vi.fn(async (payload: (typeof shown)[number]) => { shown.push(payload); return message; }),
    webhook: { editMessage: vi.fn(async (_id: string, payload: (typeof shown)[number]) => { shown.push(payload); }) }
  };
  return { interaction, shown };
}
function press(customId: string, extra: Record<string, unknown> = {}, member: unknown = OFFICER) {
  return { customId, user: { id: "kev" }, guild: { id: "discord" }, member, replied: false, deferred: false, deferUpdate: vi.fn(async () => undefined), reply: vi.fn(async () => undefined), showModal: vi.fn(async () => undefined),
    isModalSubmit: () => false, isButton: () => !("values" in extra), isStringSelectMenu: () => "values" in extra, ...extra };
}
const typing = (name: string, member: unknown = OFFICER) => press("corelink:link", {
  awaitModalSubmit: vi.fn(async () => press("corelink:form:private", { isModalSubmit: () => true, isButton: () => false, fields: { getTextInputValue: () => name } }, member))
});
/** /core add as Healer on the bench: refused until the player's own character is given, as raid-core.ts does. */
const add = () => vi.fn(async (character: string | null) => {
  const own = world.state.characters.filter((entry) => entry["memberId"] === "daisuke");
  if (!own.some((entry) => entry.id === character)) throw new CharacterNeededError("Pick one of your linked characters", own.length ? "unmatched" : "none");
  return `added ${character}`;
});
const buttons = (payload: { components: { toJSON(): unknown }[] }) => JSON.stringify(payload.components.map((component) => component.toJSON()));

beforeEach(() => {
  world.linkUnclaimed.mockClear();
  Object.assign(world.state, { characters: [], unclaimed: [], members: { daisuke: "Daisuke", amy: "Amy" }, language: "en" });
});

describe("/core add for a player with no linked character", () => {
  it("names the player, links the typed character and finishes the same add", async () => {
    world.state.unclaimed.push(row("u1", "Daisuke Stormhand"));
    const { interaction, shown } = officerRun([typing("daisuke stormhand")]);
    const run = add();
    const done = await withPlayerCharacter(interaction as never, async () => prompt, null, run);
    expect(shown[0]!.content).toContain("**Daisuke** has no linked character to bring to **Pull Before Ready** yet.");
    expect(shown[0]!.content).not.toContain("your linked characters");
    expect(buttons(shown[0]!)).toContain("Link a character");
    expect(world.linkUnclaimed).toHaveBeenCalledWith(world.prisma, "daisuke", expect.objectContaining({ id: "u1" }), { confirmed: true });
    expect(run.mock.calls).toEqual([[null], ["linked-u1"]]);
    expect(done?.result).toBe("added linked-u1");
    expect(addedText(done!.picked!, "Pull Before Ready", "HEALER", true, "")).toBe("🔗 Linked **Daisuke Stormhand** to **Daisuke**.\n✅ **Daisuke** is in **Pull Before Ready** with **Daisuke Stormhand** (Healer, bench).");
  });

  it("speaks French on a French server", async () => {
    world.state.language = "fr";
    world.state.unclaimed.push(row("u1", "Daisuke Stormhand"));
    const { interaction, shown } = officerRun([typing("Personne Inconnue"), typing("Daisuke Stormhand")]);
    const done = await withPlayerCharacter(interaction as never, async () => prompt, null, add());
    expect(shown[0]!.content).toContain("**Daisuke** n'a pas encore de personnage lié à amener dans **Pull Before Ready**.");
    expect(buttons(shown[0]!)).toContain("Lier un personnage");
    expect(shown[1]!.content).toContain("Je ne connais pas encore **Personne Inconnue**");
    expect(addedText(done!.picked!, "Pull Before Ready", "TANK", false, "")).toContain("est maintenant lié à **Daisuke**");
  });

  it("a character nobody reported links nothing and says what the player can do", async () => {
    const { interaction, shown } = officerRun([typing("Nobody Known"), press("corelink:skip")]);
    const run = add();
    expect(await withPlayerCharacter(interaction as never, async () => prompt, null, run)).toBeNull();
    expect(shown[1]!.content).toMatch(/I don't know \*\*Nobody Known\*\* yet[\s\S]*\/character add[\s\S]*private message/);
    expect(shown.at(-1)).toMatchObject({ content: "Nothing was changed for **Daisuke**.", components: [] });
    expect(run).toHaveBeenCalledTimes(1);
    expect(world.linkUnclaimed).not.toHaveBeenCalled();
  });

  it("never takes a character another member holds", async () => {
    world.state.characters.push(row("c9", "Amy Frost", { memberId: "amy" }));
    world.state.unclaimed.push(row("stale", "Amy Frost"));
    const { interaction, shown } = officerRun([typing("Amy Frost"), press("corelink:skip")]);
    expect(await withPlayerCharacter(interaction as never, async () => prompt, null, add())).toBeNull();
    expect(shown[1]!.content).toContain("**Amy Frost** is linked to **Amy**, so I left it there.");
    expect(shown[1]!.content).toContain("/officer character move");
    expect(world.linkUnclaimed).not.toHaveBeenCalled();
    expect(world.state.characters[0]!["memberId"]).toBe("amy");
  });

  it("a first name that fits several reported characters becomes a menu, never a guess", async () => {
    world.state.unclaimed.push(row("u1", "Daisuke Stormhand"), row("u2", "Daisuke Vale"));
    const { interaction, shown } = officerRun([typing("Daisuke"), press("corelink:found", { values: ["u2"] })]);
    const done = await withPlayerCharacter(interaction as never, async () => prompt, null, add());
    expect(buttons(shown[1]!)).toMatch(/Daisuke Stormhand[\s\S]*Daisuke Vale/);
    expect(done?.result).toBe("added linked-u2");
  });

  it("a Raid Leader who can't link sees who to ask, with no button", async () => {
    world.state.unclaimed.push(row("u1", "Daisuke Stormhand"));
    const { interaction, shown } = officerRun([], LEADER);
    expect(await withPlayerCharacter(interaction as never, async () => prompt, null, add())).toBeNull();
    expect(shown[0]!.content).toContain("Only Officers and Guild Masters can link someone else's character");
    expect(shown[0]!.components).toEqual([]);
  });

  it("checks the right to link again on every press", async () => {
    world.state.unclaimed.push(row("u1", "Daisuke Stormhand"));
    const demoted = press("corelink:link", {}, LEADER);
    const { interaction } = officerRun([demoted, press("corelink:skip")]);
    expect(await withPlayerCharacter(interaction as never, async () => prompt, null, add())).toBeNull();
    expect(demoted.showModal).not.toHaveBeenCalled();
    expect(demoted.reply).toHaveBeenCalled();
    const removed = officerRun([typing("Daisuke Stormhand", NOBODY)]);
    expect(await withPlayerCharacter(removed.interaction as never, async () => prompt, null, add())).toBeNull();
    expect(world.linkUnclaimed).not.toHaveBeenCalled();
  });

  it("says the character was linked when the core then refuses it", async () => {
    world.state.unclaimed.push(row("u1", "Daisuke Stormhand"));
    const { interaction, shown } = officerRun([typing("Daisuke Stormhand")]);
    const run = vi.fn(async (character: string | null) => { throw character ? new Error("wrong realm") : new CharacterNeededError("x", "none"); });
    expect(await withPlayerCharacter(interaction as never, async () => prompt, null, run)).toBeNull();
    expect(shown.at(-1)!.content).toBe("Linked **Daisuke Stormhand** to **Daisuke**, but the change did not go through: wrong realm");
  });

  it("leaves every other error alone", async () => {
    const { interaction } = officerRun([]);
    await expect(withPlayerCharacter(interaction as never, async () => prompt, null, async () => { throw new Error("No raid core"); })).rejects.toThrow("No raid core");
    expect(interaction.deferReply).not.toHaveBeenCalled();
  });
});

describe("/core add with a name that isn't the player's", () => {
  beforeEach(() => { world.state.characters.push(row("c1", "Daisuke Stormhand", { memberId: "daisuke" })); });

  it("says so and offers the player's own characters", async () => {
    const { interaction, shown } = officerRun([press("corelink:own", { values: ["c1"] })], LEADER);
    const run = add();
    const done = await withPlayerCharacter(interaction as never, async () => prompt, "Daisuke Stromhand", run);
    expect(shown[0]!.content).toContain("**Daisuke Stromhand** isn't one of **Daisuke**'s linked characters.");
    expect(buttons(shown[0]!)).toContain("Daisuke Stormhand");
    expect(run.mock.calls).toEqual([["Daisuke Stromhand"], ["c1"]]);
    // Nothing was linked, so the result doesn't say it was.
    expect(addedText(done!.picked!, "Pull Before Ready", "DPS", false, "")).toBe("✅ **Daisuke** is in **Pull Before Ready** with **Daisuke Stormhand** (DPS).");
  });

  it("names whose it is when the list's own id belongs to someone else", async () => {
    world.state.characters.push(row("c9", "Amy Frost", { memberId: "amy" }));
    const { interaction, shown } = officerRun([press("corelink:skip")]);
    await withPlayerCharacter(interaction as never, async () => prompt, "c9", add());
    expect(shown[0]!.content).toContain("**Amy Frost** is linked to **Amy**, not to **Daisuke**.");
  });
});

describe("finding and linking the typed character", () => {
  it("ignores case and accents, and keeps an old first-name row beside the full name as one character", async () => {
    world.state.unclaimed.push(row("old", "Émile", { displayName: "Émile Rochon" }), row("full", "Émile Rochon"));
    expect(await findTypedCharacter(world.prisma as never, "g", "daisuke", "emile rochon")).toMatchObject({ kind: "exact", row: { id: "full" } });
  });
  it("points to a move for a character that was unlinked before", async () => {
    world.state.characters.push(row("c5", "Lost Soul", { memberId: "holding", detachedAt: new Date() }));
    expect(await findTypedCharacter(world.prisma as never, "g", "daisuke", "Lost Soul")).toMatchObject({ kind: "unlinked", character: { id: "c5" } });
  });
  it("reads the row again before linking, and gives way when someone was faster", async () => {
    expect(await linkForPlayer(world.prisma as never, "g", "daisuke", "gone")).toEqual({ kind: "gone" });
    world.state.unclaimed.push(row("u1", "Daisuke Stormhand"));
    world.linkUnclaimed.mockImplementationOnce(async () => {
      world.state.characters.push(row("c7", "Daisuke Stormhand", { memberId: "amy" }));
      throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
    });
    expect(await linkForPlayer(world.prisma as never, "g", "daisuke", "u1")).toMatchObject({ kind: "other", character: { id: "c7" } });
  });
});
