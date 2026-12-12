import { beforeAll, describe, expect, it, vi } from "vitest";
import { ChannelType, PermissionFlagsBits } from "discord.js";
import { guildService } from "../src/commands/context.js";

// One-click setup copies Québec Gold's welcome area, WoW game role gate and channel order (comparison of 12 December 2026).
const settings = { welcomeRoleIds: [] as string[], welcomeChannelId: "w1" as string | null, welcomeDelivery: "CHANNEL", inviteChannelId: "inv" };
vi.mock("../src/commands/context.js", () => ({
  guildService: { getSettings: vi.fn(async () => settings), updateSettings: vi.fn(async (_id: string, data: object) => Object.assign(settings, data)) },
  requireGuildContext: vi.fn()
}));
vi.mock("../src/database.js", () => ({ prisma: {} }));

let setup: typeof import("../src/commands/setup.js");
beforeAll(async () => { setup = await import("../src/commands/setup.js"); }, 120_000);

type Edit = { channel: string; id: string; options: Record<string, boolean> };
function fakeGuild(roleNames: string[]) {
  const roles = new Map(roleNames.map((name, i) => [`r${i}`, { id: `r${i}`, name }]));
  const edits: Edit[] = [];
  const channel = (id: string, name: string, parentId: string | null, everyoneHidden = false, type = ChannelType.GuildText) => ({
    id, name, parentId, type,
    permissionOverwrites: {
      cache: new Map(everyoneHidden ? [["everyone", { deny: { has: (flag: bigint) => flag === PermissionFlagsBits.ViewChannel } }]] : []),
      edit: async (target: string, options: Record<string, boolean>) => { edits.push({ channel: id, id: target, options }); }
    }
  });
  const channels = new Map([
    ["cat-chat", { id: "cat-chat", name: "💬 Chat WoW", parentId: null, type: ChannelType.GuildCategory }],
    ["cat-com", { id: "cat-com", name: "Communauté", parentId: null, type: ChannelType.GuildCategory }],
    ["chat", channel("chat", "chat-guilde", "cat-chat")],
    ["off", channel("off", "Officier WoW", "cat-chat", true, ChannelType.GuildVoice)],
    ["inv", channel("inv", "invitation-guilde", "cat-chat")],
    ["com", channel("com", "chat-communauté", "cat-com")]
  ] as [string, unknown][]);
  const cache = <T>(map: Map<string, T>) => Object.assign(map, {
    find: (fn: (v: T) => boolean) => [...map.values()].find(fn),
    filter: (fn: (v: T) => boolean) => cache(new Map([...map].filter(([, v]) => fn(v)))),
    map: <U>(fn: (v: T) => U) => [...map.values()].map(fn)
  });
  const created: string[] = [];
  const guild = {
    roles: { everyone: { id: "everyone" }, cache: cache(roles), fetch: async () => undefined,
      create: async ({ name }: { name: string }) => { const role = { id: `new-${name}`, name }; roles.set(role.id, role); created.push(name); return role; } },
    channels: { cache: cache(channels), fetch: async () => undefined },
    members: { me: { id: "bot" } }
  };
  return { guild: guild as never, edits, created };
}

describe("one-click setup: Québec Gold's WoW game role", () => {
  it("makes a World of Warcraft role and offers it in the welcome game menu", async () => {
    settings.welcomeRoleIds = [];
    const { guild, created } = fakeGuild([]);
    const result = await setup.ensureWowGameRole(guild, "g1");
    expect(created).toEqual(["World of Warcraft"]);
    expect(result?.created).toBe(true);
    expect(settings.welcomeRoleIds).toEqual(["new-World of Warcraft"]);
  });

  it("reuses an existing WoW role and leaves a server with game roles of its own alone", async () => {
    settings.welcomeRoleIds = [];
    const own = fakeGuild(["WoW"]);
    expect((await setup.ensureWowGameRole(own.guild, "g1"))?.role.name).toBe("WoW");
    expect(own.created).toEqual([]);
    settings.welcomeRoleIds = ["r0"];
    vi.mocked(guildService.updateSettings).mockClear();
    const other = fakeGuild(["Diablo"]);
    expect(await setup.ensureWowGameRole(other.guild, "g1")).toBeNull();
    expect(guildService.updateSettings).not.toHaveBeenCalled();
  });
});

describe("one-click setup: WoW channels behind the game role", () => {
  it("hides open WoW channels from @everyone and shows them to the role, leaving officers, the invite channel and the community alone", async () => {
    settings.welcomeChannelId = "w1";
    const { guild, edits } = fakeGuild(["Officer"]);
    const note = await setup.gateWowChannels(guild, "g1", { id: "wow", name: "World of Warcraft" } as never, "en");
    expect(new Set(edits.map((edit) => edit.channel))).toEqual(new Set(["chat"]));
    expect(edits).toContainEqual({ channel: "chat", id: "everyone", options: { ViewChannel: false } });
    expect(edits).toContainEqual({ channel: "chat", id: "wow", options: { ViewChannel: true, ReadMessageHistory: true } });
    expect(edits).toContainEqual({ channel: "chat", id: "r0", options: { ViewChannel: true, ReadMessageHistory: true } });
    expect(edits.some((edit) => edit.channel === "chat" && edit.id === "bot" && edit.options["ViewChannel"])).toBe(true);
    expect(note).toContain("1 WoW channels");
  });

  it("does nothing while there is no welcome panel to pick the role from", async () => {
    settings.welcomeChannelId = null;
    const { guild, edits } = fakeGuild([]);
    expect(await setup.gateWowChannels(guild, "g1", { id: "wow", name: "WoW" } as never, "fr")).toBe("");
    expect(edits).toEqual([]);
    settings.welcomeChannelId = "w1";
  });
});

describe("one-click setup: Québec Gold's channel order", () => {
  const position = (group: string[], name: string) => group.findIndex((entry) => entry.split("|").includes(name.replace(/-/g, "")));
  it("puts the chat channels before sign-ups and the race board right after the weekly recap", () => {
    const [, , info, raid, , boards] = setup.qgChannelOrder();
    expect(position(info!, "invitation-guilde")).toBe(0);
    expect(position(raid!, "chat-wow")).toBe(0);
    expect(position(raid!, "chat-guilde")).toBeLessThan(position(raid!, "inscriptions-raid"));
    expect(position(raid!, "inscriptions-raid")).toBeLessThan(position(raid!, "wow-pvp"));
    expect(position(boards!, "course-au-60")).toBe(1);
    expect(position(boards!, "statistiques-jcj")).toBeLessThan(position(boards!, "resultats-jcj"));
    expect(position(boards!, "resultats-jcj")).toBeLessThan(position(boards!, "classement-duels"));
  });
});
