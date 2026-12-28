/* eslint-disable @typescript-eslint/no-explicit-any -- Partial Discord fixtures. */
import { beforeEach, describe, expect, it, vi } from "vitest";

// The group finder's Discord buttons (owner, 23 December 2026): join with the character you play (a private picker when you have
// several, joined only by its confirm button since 28 December 2026), and the phone's check that the character can join the group in game (levels first).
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
const alt = { ...pala, id: "c58", name: "Autre", displayName: null, className: "Rogue", level: 58 };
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
    expect(reply.content).toBe("Which character do you join with?\nYou're not in yet: press the green button to confirm.");
    const menu = reply.components[0].toJSON().components[0];
    expect(menu.custom_id).toBe("dgrp:grp:pick:HEALER");
    expect(menu.options.map((o: any) => o.label)).toEqual(["Lebowski Holyroller", "Petitkev"]);
    expect(menu.options[0].description).toBe("Paladin · lvl 60");
    expect(menu.options[0].default).toBe(true);
    // The character already shown can be confirmed: Discord sends nothing when the option already selected is picked (Xaldina, 28 Dec 2026).
    const confirm = reply.components[1].toJSON().components[0];
    expect(confirm).toMatchObject({ custom_id: "dgrp:grp:ok:HEALER:c60", label: "Confirm: Lebowski Holyroller, Healer", disabled: false });
  });

  it("opens on the first character that can join", async () => {
    characters.mockResolvedValue([lowbie, pala]);
    const i = click("dgrp:grp:DPS");
    await handleDungeonGroupButton(i);
    const reply = i.editReply.mock.calls[0][0];
    expect(reply.components[0].toJSON().components[0].options.find((o: any) => o.default).value).toBe("c60");
    expect(reply.components[1].toJSON().components[0].custom_id).toBe("dgrp:grp:ok:DPS:c60");
  });

  it("shows a picked character with its confirm button, and joins nobody yet", async () => {
    characters.mockResolvedValue([pala, alt]);
    const i = click("dgrp:grp:pick:DPS", ["c58"]);
    await handleDungeonGroupButton(i);
    expect(i.deferUpdate).toHaveBeenCalled();
    expect(join).not.toHaveBeenCalled();
    const reply = i.editReply.mock.calls.at(-1)[0];
    expect(reply.components[0].toJSON().components[0].options.find((o: any) => o.default).value).toBe("c58");
    expect(reply.components[1].toJSON().components[0].custom_id).toBe("dgrp:grp:ok:DPS:c58");
  });

  it("joins when confirmed, and says who is in and as what", async () => {
    characters.mockResolvedValue([pala, lowbie]);
    const i = click("dgrp:grp:ok:HEALER:c60");
    await handleDungeonGroupButton(i);
    expect(i.deferUpdate).toHaveBeenCalled();
    expect(i.deferReply).not.toHaveBeenCalled();
    expect(join).toHaveBeenCalledWith("grp", "scope", "member1", "HEALER", "c60");
    expect(i.editReply.mock.calls.at(-1)[0]).toEqual({ content: "✅ **Lebowski Holyroller** · You're in as 💚 Healer.", components: [] });
  });

  it("says the waitlist, and the spot given up, when the new role is full", async () => {
    characters.mockResolvedValue([pala, lowbie]);
    existing.mockResolvedValue({ characterId: "c60", role: "DPS", status: "SIGNED_UP" });
    join.mockResolvedValueOnce({ signup: { status: "WAITLISTED", role: "HEALER" }, promoted: [] });
    const i = click("dgrp:grp:HEALER");
    await handleDungeonGroupButton(i);
    expect(i.editReply.mock.calls.at(-1)[0].content).toBe("⏳ **Lebowski Holyroller** · 💚 Healer is full: you're on the waitlist and will move up if a slot opens. You gave up your ⚔️ DPS spot: press ⚔️ DPS to take it back.");
  });

  it("refuses a character outside the group's levels, as the phone does, and lets another be picked", async () => {
    characters.mockResolvedValue([pala, lowbie]);
    for (const i of [click("dgrp:grp:pick:DPS", ["c40"]), click("dgrp:grp:ok:DPS:c40")]) {
      await handleDungeonGroupButton(i);
      expect(join).not.toHaveBeenCalled();
      const reply = i.editReply.mock.calls.at(-1)[0];
      expect(reply.content).toContain("**Petitkev** · Your character is outside this group's levels.");
      expect(reply.components[0].toJSON().components[0].options).toHaveLength(2);
      expect(reply.components[1].toJSON().components[0].disabled).toBe(true);
    }
  });

  it("joins only with the member's own characters", async () => {
    characters.mockResolvedValue([pala, lowbie]);
    const i = click("dgrp:grp:ok:DPS:someone-else");
    await handleDungeonGroupButton(i);
    expect(join).not.toHaveBeenCalled();
    expect(i.editReply.mock.calls.at(-1)[0].content).toBe("Pick one of your own characters.");
  });

  it("joins at once with the only character, and keeps a member's character when they change role", async () => {
    characters.mockResolvedValue([pala]);
    await handleDungeonGroupButton(click("dgrp:grp:TANK"));
    expect(join).toHaveBeenLastCalledWith("grp", "scope", "member1", "TANK", "c60");
    existing.mockResolvedValue({ characterId: "c40", role: "TANK", status: "SIGNED_UP" });
    characters.mockResolvedValue([pala, lowbie]);
    const i = click("dgrp:grp:DPS");
    await handleDungeonGroupButton(i);
    expect(join).toHaveBeenLastCalledWith("grp", "scope", "member1", "DPS", "c40");
    expect(i.editReply.mock.calls.at(-1)[0].content).toBe("✅ **Petitkev** · You're in as ⚔️ DPS. You no longer hold a 🛡️ Tank spot: one role per player.");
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
    expect(i.editReply.mock.calls[0][0].content).toContain("Nothing changes until you press the green button.");
    expect(menu.options.find((o: any) => o.default).value).toBe("c60");
  });
});
