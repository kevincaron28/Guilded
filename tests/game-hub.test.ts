import { describe, expect, it } from "vitest";
import { ChannelType, PermissionFlagsBits } from "discord.js";
import { addGameHub, canAddGame, cleanGameName, GAME_HUB_CHANNELS } from "../src/services/game-hub.js";

type Created = { name: string; type: ChannelType; parent?: string; permissionOverwrites?: { id: string; allow?: bigint[]; deny?: bigint[] }[] };

function fakeGuild(existing: { roles?: string[]; channels?: { name: string; type: ChannelType; parentId?: string | null }[] } = {}) {
  let next = 1;
  const roles = new Map<string, { id: string; name: string }>([["everyone", { id: "everyone", name: "@everyone" }]]);
  for (const name of existing.roles ?? []) roles.set(`r${next}`, { id: `r${next++}`, name });
  const channels = new Map<string, { id: string; name: string; type: ChannelType; parentId: string | null }>();
  for (const channel of existing.channels ?? []) channels.set(`c${next}`, { id: `c${next++}`, name: channel.name, type: channel.type, parentId: channel.parentId ?? null });
  const created: Created[] = [];
  const asCollection = <T>(map: Map<string, T>) => ({ find: (fn: (v: T) => boolean) => [...map.values()].find(fn), filter: (fn: (v: T) => boolean) => [...map.values()].filter(fn) });
  const guild = {
    roles: {
      everyone: roles.get("everyone"),
      get cache() { return asCollection(roles); },
      fetch: async () => undefined,
      create: async ({ name }: { name: string }) => { const role = { id: `r${next++}`, name }; roles.set(role.id, role); return role; }
    },
    channels: {
      get cache() { return asCollection(channels); },
      fetch: async () => undefined,
      create: async (options: Created) => { created.push(options); const channel = { id: `c${next++}`, name: options.name, type: options.type, parentId: options.parent ?? null }; channels.set(channel.id, channel); return channel; }
    },
    members: { me: { id: "bot" } }
  };
  return { guild: guild as never, created, roles };
}

function fakeDb(welcomeRoleIds: string[] = []) {
  const state = { welcomeRoleIds };
  return { state, db: { guildSettings: { findUnique: async () => ({ welcomeRoleIds: state.welcomeRoleIds }), update: async ({ data }: { data: { welcomeRoleIds: string[] } }) => { state.welcomeRoleIds = data.welcomeRoleIds; return state; } } } as never };
}

describe("Add a game", () => {
  it("lets only the server owner or an administrator add one", () => {
    const member = (admin: boolean, id = "u1") => ({ id, permissions: { has: (flag: bigint) => admin && flag === PermissionFlagsBits.Administrator } }) as never;
    expect(canAddGame(member(false, "owner"), "owner")).toBe(true);
    expect(canAddGame(member(true), "owner")).toBe(true);
    expect(canAddGame(member(false), "owner")).toBe(false);
  });

  it("cleans the typed name", () => {
    expect(cleanGameName("  Path of   Exile 2 ")).toBe("Path of Exile 2");
    expect(cleanGameName("@#`")).toBeNull();
  });

  it("makes the role, a private category, the channels, and offers the role on the welcome panel", async () => {
    const { guild, created } = fakeGuild({ roles: ["Officier"] });
    const { db, state } = fakeDb(["wow"]);
    const result = await addGameHub(guild, db, "g1", { name: "Diablo" }, "fr", "kev");
    expect(result.roleCreated).toBe(true);
    expect(created[0]).toMatchObject({ name: "Diablo", type: ChannelType.GuildCategory });
    const everyone = created[0]!.permissionOverwrites!.find((o) => o.id === "everyone");
    expect(everyone?.deny).toContain(PermissionFlagsBits.ViewChannel);
    expect(result.created).toHaveLength(GAME_HUB_CHANNELS.length);
    const annonces = created.find((c) => c.name === "annonces")!;
    expect(annonces.permissionOverwrites!.find((o) => o.id === result.role.id)?.deny).toContain(PermissionFlagsBits.SendMessages);
    const officers = created.find((c) => c.name === "Officiers")!;
    expect(officers.type).toBe(ChannelType.GuildVoice);
    expect(officers.permissionOverwrites!.find((o) => o.id === result.role.id)?.deny).toContain(PermissionFlagsBits.ViewChannel);
    expect(state.welcomeRoleIds).toEqual(["wow", result.role.id]);
  });

  it("reuses an existing role, category and channels when run again", async () => {
    const { guild, created } = fakeGuild({ roles: ["diablo"], channels: [{ name: "Diablo", type: ChannelType.GuildCategory }] });
    const { db } = fakeDb();
    const first = await addGameHub(guild, db, "g1", { name: "Diablo" }, "en", "kev");
    expect(first.roleCreated).toBe(false);
    expect(created.every((c) => c.type !== ChannelType.GuildCategory)).toBe(true);
    const again = await addGameHub(guild, db, "g1", { name: "Diablo" }, "en", "kev");
    expect(again.created).toEqual([]);
    expect(again.skipped).toHaveLength(GAME_HUB_CHANNELS.length);
  });
});
