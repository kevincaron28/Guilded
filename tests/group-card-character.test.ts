/* eslint-disable @typescript-eslint/no-explicit-any -- Partial Discord fixtures. */
import { beforeEach, describe, expect, it, vi } from "vitest";

// The group finder's Discord buttons (owner, 23 December 2026): join with the character you play (a private picker when you have
// several), and the phone's check that the character can join the group in game (levels first).
const group = { id: "grp", guildId: "scope", title: "Blackrock Depths · 20:00", kind: "DUNGEON", maxSize: 5, status: "OPEN", minLevel: 52, maxLevel: 60, leaderId: "leader", voiceChannelId: null, ruleset: null, faction: null, hardcore: false };
const characters = vi.fn(async (): Promise<any[]> => []);
const existing = vi.fn(async (): Promise<any> => null);
vi.mock("../src/database.js", () => ({ prisma: {
  dungeonGroup: { findFirst: vi.fn(async () => group), findUnique: vi.fn(async () => null) },
  dungeonGroupSignup: { findUnique: existing },
  character: { findMany: characters }
} }));
vi.mock("../src/commands/context.js", () => ({ guildService: {
  ensureGuild: vi.fn(async () => ({ id: "scope" })), getSettings: vi.fn(async () => ({ language: "en" })), ensureMember: vi.fn(async () => ({ id: "member1" })) }, requireGuildContext: vi.fn() }));
const join = vi.fn(async (_g: string, _s: string, _m: string, role: string) => ({ signup: { status: "SIGNED_UP", role }, promoted: [] }));
vi.mock("../src/services/dungeon-group.js", async (original) => {
  const real: any = await original();
  return { ...real, createDungeonGroupService: () => ({ join, leave: vi.fn(), members: vi.fn(async () => []), isFull: vi.fn(async () => false), setMessage: vi.fn() }) };
});
const { handleDungeonGroupButton } = await import("../src/commands/dungeon-group.js");

const pala = { id: "c60", name: "Lebowski", displayName: "Lebowski Holyroller", className: "Paladin", level: 60, realm: "", race: "Human", ruleset: null };
const lowbie = { id: "c40", name: "Petitkev", displayName: null, className: "Mage", level: 40, realm: "", race: "Human", ruleset: null };
const click = (customId: string, values?: string[]): any => ({
  customId, values, guildId: "d1", guild: { id: "d1", name: "QG", channels: { fetch: vi.fn(async () => null) } }, user: { id: "u1", username: "kev" }, member: null,
  isStringSelectMenu: () => !!values, deferReply: vi.fn(async () => undefined), deferUpdate: vi.fn(async () => undefined), editReply: vi.fn(async () => undefined), followUp: vi.fn(async () => undefined), client: { users: { send: vi.fn() } }
});

describe("joining a group from Discord", () => {
  beforeEach(() => { vi.clearAllMocks(); existing.mockResolvedValue(null); });

  it("asks which character when the member has several, and joins nobody yet", async () => {
    characters.mockResolvedValue([pala, lowbie]);
    const i = click("dgrp:grp:HEALER");
    await handleDungeonGroupButton(i);
    expect(join).not.toHaveBeenCalled();
    const reply = i.editReply.mock.calls[0][0];
    expect(reply.content).toBe("Which character do you join with?");
    const menu = reply.components[0].toJSON().components[0];
    expect(menu.custom_id).toBe("dgrp:grp:pick:HEALER");
    expect(menu.options.map((o: any) => o.label)).toEqual(["Lebowski Holyroller", "Petitkev"]);
    expect(menu.options[0].description).toBe("Paladin · lvl 60");
    expect(menu.options[0].default).toBe(true);
  });

  it("joins with the picked character", async () => {
    characters.mockResolvedValue([pala, lowbie]);
    const i = click("dgrp:grp:pick:HEALER", ["c60"]);
    await handleDungeonGroupButton(i);
    expect(i.deferUpdate).toHaveBeenCalled();
    expect(join).toHaveBeenCalledWith("grp", "scope", "member1", "HEALER", "c60");
    expect(i.editReply.mock.calls.at(-1)[0]).toMatchObject({ content: expect.stringContaining("Lebowski Holyroller"), components: [] });
  });

  it("refuses a character outside the group's levels, as the phone does", async () => {
    characters.mockResolvedValue([pala, lowbie]);
    const i = click("dgrp:grp:pick:DPS", ["c40"]);
    await handleDungeonGroupButton(i);
    expect(join).not.toHaveBeenCalled();
    expect(i.editReply.mock.calls.at(-1)[0].content).toBe("Your character is outside this group's levels.");
  });

  it("joins at once with the only character, and keeps a member's character when they change role", async () => {
    characters.mockResolvedValue([pala]);
    await handleDungeonGroupButton(click("dgrp:grp:TANK"));
    expect(join).toHaveBeenLastCalledWith("grp", "scope", "member1", "TANK", "c60");
    existing.mockResolvedValue({ characterId: "c40", role: "TANK" });
    characters.mockResolvedValue([pala, lowbie]);
    await handleDungeonGroupButton(click("dgrp:grp:DPS"));
    expect(join).toHaveBeenLastCalledWith("grp", "scope", "member1", "DPS", "c40");
  });

  it("offers the picker again from Change character, on the member's current role", async () => {
    characters.mockResolvedValue([pala, lowbie]);
    const outsider = click("dgrp:grp:CHAR");
    await handleDungeonGroupButton(outsider);
    expect(outsider.editReply.mock.calls[0][0].content).toBe("Join with a role first, then change your character.");
    existing.mockResolvedValue({ characterId: "c60", role: "HEALER" });
    const i = click("dgrp:grp:CHAR");
    await handleDungeonGroupButton(i);
    const menu = i.editReply.mock.calls[0][0].components[0].toJSON().components[0];
    expect(menu.custom_id).toBe("dgrp:grp:pick:HEALER");
    expect(menu.options.find((o: any) => o.default).value).toBe("c60");
  });
});
