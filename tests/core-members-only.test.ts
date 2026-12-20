import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChannelType, Collection, PermissionFlagsBits } from "discord.js";
import { compactCoreChannels, createCoreChannels, hideCoreChannels, openAllCoreChannels, setCoreMembersOnly } from "../src/services/core-channels.js";

// The "Members only" switch of /core edit (20 December 2026): a core's signups and roster channel shows only to the
// core, its officers and leadership, and no start, /setup or new core opens it to the guild again.

const VIEW = PermissionFlagsBits.ViewChannel, SEND = PermissionFlagsBits.SendMessages, HISTORY = PermissionFlagsBits.ReadMessageHistory;
const FLAGS = { ViewChannel: VIEW, SendMessages: SEND, ReadMessageHistory: HISTORY } as Record<string, bigint>;

type Entry = { id: string; type: number; allowed: Set<bigint>; denied: Set<bigint>; allow: { has: (flag: bigint) => boolean }; deny: { has: (flag: bigint) => boolean } };
const entry = (id: string, allow: bigint[] = [], deny: bigint[] = [], type = 0): Entry => {
  const allowed = new Set(allow), denied = new Set(deny);
  return { id, type, allowed, denied, allow: { has: (flag) => allowed.has(flag) }, deny: { has: (flag) => denied.has(flag) } };
};

function server(options: { open?: boolean; refuse?: (target: string) => boolean } = {}) {
  let next = 1;
  const edits: { channel: string; target: string }[] = [];
  const channels = new Collection<string, ReturnType<typeof makeChannel>>();
  const makeChannel = (id: string, name: string, type: ChannelType, entries: Entry[]) => {
    const cache = new Collection(entries.map((item) => [item.id, item]));
    const channel = {
      id, name, type, parentId: null as string | null,
      setName: async () => undefined,
      messages: { fetch: async () => new Collection() },
      permissionOverwrites: {
        cache,
        edit: async (target: string, value: Record<string, boolean | null>) => {
          if (options.refuse?.(target)) throw new Error("Missing Permissions");
          edits.push({ channel: id, target });
          const current = cache.get(target) ?? entry(target);
          for (const [name, state] of Object.entries(value)) {
            const flag = FLAGS[name];
            if (!flag) continue;
            current.allowed.delete(flag); current.denied.delete(flag);
            if (state === true) current.allowed.add(flag);
            if (state === false) current.denied.add(flag);
          }
          cache.set(target, current);
        },
        delete: async (target: string) => { cache.delete(target); }
      }
    };
    return channel;
  };
  const add = (id: string, entries: Entry[], type: ChannelType = ChannelType.GuildText) => { const made = makeChannel(id, id, type, entries); channels.set(id, made); return made; };
  const roles = new Collection([["wow", "World of Warcraft"], ["officer", "Officer"], ["leader", "Raid Leader"], ["gm", "Guild Master"], ["core", "Pull"], ["coreofficer", "Officier Pull"], ["othercore", "Weekend"]]
    .map(([id, name]) => [id as string, { id: id as string, name: name as string, mentionable: true }]));
  const guild = {
    id: "g", members: { me: { id: "bot" } },
    roles: { everyone: { id: "everyone", permissions: { has: () => options.open === true } }, cache: roles,
      fetch: async (id?: string) => id ? { ...roles.get(id), edit: async () => undefined, setName: async () => undefined } : roles,
      create: async ({ name }: { name: string }) => { const role = { id: `r${next++}`, name, mentionable: true }; roles.set(role.id, role); return role; } },
    channels: { cache: channels, fetch: async (id?: string) => id ? channels.get(id) ?? null : channels,
      create: async ({ name, type, permissionOverwrites }: { name: string; type: ChannelType; permissionOverwrites: { id: string; allow?: bigint[]; deny?: bigint[] }[] }) => {
        const made = makeChannel(`new${next++}`, name, type, permissionOverwrites.map((item) => entry(item.id, item.allow, item.deny)));
        channels.set(made.id, made);
        return made;
      } }
  };
  const readers = (id: string) => [...channels.get(id)!.permissionOverwrites.cache.values()].filter((item) => item.allow.has(VIEW)).map((item) => item.id).sort();
  return { guild: guild as never, add, channels, edits, readers, roles };
}

const core = { id: "k1", guildId: "g", name: "Pull", membersOnly: true, roleId: "core", officerRoleId: "coreofficer", categoryId: "cat", signupChannelId: "signups", rosterChannelId: "signups",
  lootChannelId: "journal", raidLogChannelId: "journal", chatChannelId: "chat", voiceChannelId: null, attendanceChannelId: "officers", officerChannelId: "officers", applicationChannelId: null, rosterMessageId: "m" };
const database = (cores: Record<string, unknown>[], settings: Record<string, unknown> = { raidSignupChannelId: "guild-signups" }) => ({
  cores,
  guildSettings: { findUnique: async () => settings },
  raidCore: {
    findMany: async () => cores.map((row) => ({ ...row })),
    findUnique: async () => ({ ...cores[0] }),
    findUniqueOrThrow: async () => ({ ...cores[0] }),
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => Object.assign(cores.find((row) => row["id"] === where.id)!, data)
  },
  raidCoreMember: {}
});
/** The guild's signup channel (its audience is the WoW role) and the core's channels as the bot opens them today. */
function quebec(options: Parameters<typeof server>[0] = {}) {
  const fake = server(options);
  fake.add("guild-signups", [entry("everyone", [], [VIEW]), entry("wow", [VIEW, HISTORY]), entry("officer", [VIEW]), entry("gm", [VIEW]), entry("bot", [VIEW, SEND])]);
  const opened = () => [entry("everyone", [], [VIEW, SEND]), entry("wow", [VIEW, HISTORY]), entry("core", [VIEW, HISTORY]), entry("othercore", [VIEW, HISTORY]), entry("gm", [VIEW, SEND]), entry("bot", [VIEW, SEND])];
  fake.add("cat", opened(), ChannelType.GuildCategory);
  fake.add("signups", opened());
  for (const id of ["journal", "officers", "chat"]) fake.add(id, [entry("everyone", [], [VIEW]), entry("gm", [VIEW]), entry("bot", [VIEW])]);
  return fake;
}
const INSIDERS = ["bot", "core", "coreofficer", "gm", "leader", "officer"];

describe("members-only raid cores", () => {
  beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => undefined); });

  it("shows the category and signups only to the core, its officers and leadership", async () => {
    const fake = quebec();
    const result = await hideCoreChannels(fake.guild, database([{ ...core }]) as never, core as never);
    expect(result).toEqual({ changed: 2, failed: [], shared: [] });
    for (const id of ["cat", "signups"]) {
      expect(fake.readers(id)).toEqual(INSIDERS);
      expect(fake.channels.get(id)!.permissionOverwrites.cache.get("everyone")!.deny.has(VIEW)).toBe(true);
    }
    expect(fake.readers("guild-signups")).toContain("wow");
  });

  it("stays hidden on a bot start, /setup or a new core, and settles: a second pass edits nothing", async () => {
    const fake = quebec(), db = database([{ ...core }]) as never;
    await openAllCoreChannels(fake.guild, db, "g");
    expect(fake.readers("signups")).toEqual(INSIDERS);
    const edits = fake.edits.filter((edit) => edit.channel === "signups" || edit.channel === "cat").length;
    await openAllCoreChannels(fake.guild, db, "g");
    await createCoreChannels(fake.guild, db, "k1");
    expect(fake.readers("signups")).toEqual(INSIDERS);
    expect(fake.edits.filter((edit) => edit.channel === "signups" || edit.channel === "cat")).toHaveLength(edits);
  });

  it("stays hidden after /core compact", async () => {
    const fake = quebec();
    await compactCoreChannels(fake.guild, database([{ ...core }]) as never, "k1");
    expect(fake.readers("signups")).toEqual(INSIDERS);
  });

  it("changes nothing for a core that is not members only", async () => {
    const fake = quebec();
    fake.channels.get("signups")!.permissionOverwrites.cache.delete("wow");
    await openAllCoreChannels(fake.guild, database([{ ...core, membersOnly: false }]) as never, "g");
    expect(fake.readers("signups")).toContain("wow");
  });

  it("hides only the members-only core when the server has several", async () => {
    const fake = quebec();
    fake.add("other", [entry("everyone", [], [VIEW, SEND]), entry("bot", [VIEW])]);
    const open = { ...core, id: "k2", membersOnly: false, roleId: "othercore", officerRoleId: null, categoryId: null, signupChannelId: "other", rosterChannelId: "other" };
    await openAllCoreChannels(fake.guild, database([{ ...core }, open]) as never, "g");
    expect(fake.readers("signups")).toEqual(INSIDERS);
    expect(fake.readers("other")).toEqual(expect.arrayContaining(["wow", "othercore"]));
  });

  it("creates a missing signups channel already hidden", async () => {
    const fake = quebec();
    fake.channels.delete("signups");
    const db = database([{ ...core }]);
    const created: string[][] = [];
    const original = (fake.guild as unknown as { channels: { create: (input: never) => Promise<{ id: string }> } }).channels;
    const make = original.create;
    original.create = async (input) => { const channel = await make(input); created.push(fake.readers(channel.id)); return channel; };
    await createCoreChannels(fake.guild, db as never, "k1");
    expect(created).toHaveLength(2); // the signups and the voice channel this core did not have
    for (const readers of created) expect(readers).not.toContain("wow");
    expect(fake.readers(db.cores[0]!["signupChannelId"] as string)).toEqual(INSIDERS);
  });

  it("the switch hides the channels, and gives them back to the guild when turned off", async () => {
    const fake = quebec(), db = database([{ ...core, membersOnly: false }]);
    expect(await setCoreMembersOnly(fake.guild, db as never, "k1", true)).toEqual({ failed: [], shared: [] });
    expect(db.cores[0]!["membersOnly"]).toBe(true);
    expect(fake.readers("signups")).not.toContain("wow");
    expect(await setCoreMembersOnly(fake.guild, db as never, "k1", false)).toEqual({ failed: [], shared: [] });
    expect(db.cores[0]!["membersOnly"]).toBe(false);
    expect(fake.readers("signups")).toEqual(expect.arrayContaining(["wow", "core", "officer"]));
  });

  it("on a server open to @everyone, hides from @everyone and opens again", async () => {
    const fake = server({ open: true });
    for (const id of ["cat", "signups"]) fake.add(id, [entry("everyone", [VIEW, HISTORY], [SEND]), entry("bot", [VIEW, SEND])], id === "cat" ? ChannelType.GuildCategory : ChannelType.GuildText);
    const db = database([{ ...core, membersOnly: false }], {});
    await setCoreMembersOnly(fake.guild, db as never, "k1", true);
    expect(fake.readers("signups")).toEqual(INSIDERS);
    await setCoreMembersOnly(fake.guild, db as never, "k1", false);
    expect(fake.readers("signups")).toContain("everyone");
    expect(fake.channels.get("signups")!.permissionOverwrites.cache.get("everyone")!.deny.has(SEND)).toBe(true);
  });

  it("never hides a channel the guild or an open core also uses", async () => {
    const fake = quebec();
    const onGuildChannel = { ...core, signupChannelId: "guild-signups", rosterChannelId: "guild-signups" };
    expect((await hideCoreChannels(fake.guild, database([onGuildChannel]) as never, onGuildChannel as never)).shared).toEqual(["guild-signups"]);
    expect(fake.readers("guild-signups")).toContain("wow");
    const open = { ...core, id: "k2", membersOnly: false, categoryId: null };
    expect((await hideCoreChannels(fake.guild, database([{ ...core }, open]) as never, core as never)).shared).toEqual(["signups"]);
    expect(fake.readers("signups")).toContain("wow");
  });

  it("leaves the channel as it was when the bot cannot give itself access, and says so", async () => {
    const fake = quebec({ refuse: (target) => target === "bot" });
    fake.channels.get("signups")!.permissionOverwrites.cache.delete("bot");
    const before = fake.readers("signups");
    const result = await hideCoreChannels(fake.guild, database([{ ...core }]) as never, core as never);
    expect(result.failed).toEqual(["signups"]);
    expect(fake.readers("signups")).toEqual(before);
  });

  it("keeps a member an officer let in by hand", async () => {
    const fake = quebec();
    fake.channels.get("signups")!.permissionOverwrites.cache.set("friend", entry("friend", [VIEW], [], 1));
    await hideCoreChannels(fake.guild, database([{ ...core }]) as never, core as never);
    expect(fake.readers("signups")).toContain("friend");
  });
});
