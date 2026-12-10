import { describe, expect, it, vi } from "vitest";
import { ChannelType, Collection } from "discord.js";

vi.mock("../src/database.js", () => ({ prisma: {} }));
const { compactCoreChannels, createCoreChannels, createCoreApplicationChannel, renameCoreDiscord } = await import("../src/services/core-channels.js");

// 10 Dec 2026: a core has signups (+ roster), raid log (+ loot), officers (+ attendance + applications), chat and voice.

type Msg = { author: { bot: boolean }; system?: boolean; delete?: () => Promise<void> };
type Fake = { id: string; name: string; type: ChannelType; parentId: string | null; msgs: Msg[]; permissionsLocked: boolean;
  permissionOverwrites: { cache: Collection<string, unknown>; edit: () => Promise<void> };
  setName: (name: string) => Promise<void>; delete: () => Promise<void>; lockPermissions: () => Promise<void>;
  isTextBased: () => boolean; messages: { fetch: (arg: unknown) => Promise<unknown> } };

function fakeGuild() {
  let next = 1;
  const channels = new Collection<string, Fake>();
  const roles = new Collection<string, { id: string; name: string }>();
  const deletedMessages: string[] = [];
  const make = (name: string, type: ChannelType = ChannelType.GuildText, parentId: string | null = null, msgs: Msg[] = []): Fake => {
    const id = `ch${next++}`;
    const channel: Fake = {
      id, name, type, parentId, msgs, permissionsLocked: true,
      permissionOverwrites: { cache: new Collection(), edit: async () => undefined },
      setName: async (value) => { channel.name = value; },
      delete: async () => { channels.delete(id); },
      lockPermissions: async () => undefined,
      isTextBased: () => type === ChannelType.GuildText,
      messages: { fetch: async (arg: unknown) => {
        if (typeof arg === "string") return { delete: async () => { deletedMessages.push(`${id}:${arg}`); } };
        return new Collection(channel.msgs.map((message, index) => [String(index), message]));
      } }
    };
    channels.set(id, channel);
    return channel;
  };
  const guild = {
    id: "g",
    roles: {
      everyone: { id: "everyone", permissions: { has: () => true } },
      cache: roles,
      fetch: async () => roles,
      create: async ({ name }: { name: string }) => { const role = { id: `r${next++}`, name }; roles.set(role.id, role); return role; }
    },
    members: { me: { id: "bot" } },
    channels: {
      cache: channels,
      fetch: async (id?: string) => (id ? channels.get(id) ?? null : channels),
      create: async ({ name, type, parent }: { name: string; type: ChannelType; parent?: string }) => make(name, type, parent ?? null)
    }
  };
  return { guild, channels, make, roles, deletedMessages };
}

function fakeDatabase(core: Record<string, unknown>, language = "en") {
  const row = { ...core };
  return {
    row,
    guildSettings: { findUnique: async () => ({ language }) },
    raidCore: {
      findMany: async () => [{ ...row }],
      findUniqueOrThrow: async () => ({ ...row }),
      findUnique: async () => ({ ...row }),
      update: async ({ data }: { data: Record<string, unknown> }) => { Object.assign(row, data); return { ...row }; }
    }
  };
}

const empty = { id: "k1", guildId: "gid", name: "Tuesday MC", roleId: null, officerRoleId: null, categoryId: null, rosterChannelId: null, signupChannelId: null, lootChannelId: null, raidLogChannelId: null,
  chatChannelId: null, voiceChannelId: null, attendanceChannelId: null, officerChannelId: null, applicationChannelId: null, rosterMessageId: null };

describe("createCoreChannels, compact layout", () => {
  it("makes signups, raid log, officers, chat and voice, with the shared columns on one channel", async () => {
    const { guild, channels } = fakeGuild();
    const database = fakeDatabase(empty);
    const created = await createCoreChannels(guild as never, database as never, "k1");
    expect(created).toEqual(["⚔️ Tuesday MC", "#tuesday-mc-signups", "#tuesday-mc-raid-log", "#tuesday-mc-officers", "#tuesday-mc-chat", "🔊 Tuesday MC"]);
    expect(channels.size).toBe(6);
    const row = database.row as Record<string, string>;
    expect(row["rosterChannelId"]).toBe(row["signupChannelId"]);
    expect(row["lootChannelId"]).toBe(row["raidLogChannelId"]);
    expect(row["attendanceChannelId"]).toBe(row["officerChannelId"]);
    expect(new Set([row["signupChannelId"], row["raidLogChannelId"], row["officerChannelId"], row["chatChannelId"], row["voiceChannelId"]]).size).toBe(5);
  });

  it("names the log and officers channels in French for a French guild", async () => {
    const { guild } = fakeGuild();
    expect(await createCoreChannels(guild as never, fakeDatabase(empty, "fr") as never, "k1")).toEqual(
      ["⚔️ Tuesday MC", "#tuesday-mc-signups", "#tuesday-mc-journal", "#tuesday-mc-officiers", "#tuesday-mc-chat", "🔊 Tuesday MC"]);
  });

  it("reuses the officers channel for applications instead of making a new channel", async () => {
    const { guild, channels } = fakeGuild();
    const database = fakeDatabase(empty);
    await createCoreChannels(guild as never, database as never, "k1");
    const before = channels.size;
    const result = await createCoreApplicationChannel(guild as never, database as never, "k1");
    expect(channels.size).toBe(before);
    expect(result).toEqual({ channelId: (database.row as Record<string, string>)["officerChannelId"], created: false });
    expect((database.row as Record<string, string>)["applicationChannelId"]).toBe(result.channelId);
  });
});

describe("renameCoreDiscord with shared channels", () => {
  it("renames each channel once, with its compact name", async () => {
    const calls: [string, string][] = [];
    const guild = { channels: { fetch: async (id: string) => ({ setName: async (name: string) => { calls.push([id, name]); } }) }, roles: { fetch: async () => null } };
    await renameCoreDiscord(guild as never, { ...empty, name: "Pull Before Ready", categoryId: "cat", rosterChannelId: "sig", signupChannelId: "sig", lootChannelId: "log", raidLogChannelId: "log",
      chatChannelId: "chat", voiceChannelId: "voice", attendanceChannelId: "off", officerChannelId: "off", applicationChannelId: "off" } as never, "en", "Soiffards");
    expect(calls.filter(([id]) => id === "sig")).toEqual([["sig", "pull-before-ready-signups"]]);
    expect(calls.filter(([id]) => id === "log")).toEqual([["log", "pull-before-ready-raid-log"]]);
    expect(calls.filter(([id]) => id === "off")).toEqual([["off", "pull-before-ready-officers"]]);
    expect(calls).toHaveLength(6);
  });
});

describe("compactCoreChannels", () => {
  function legacy() {
    const world = fakeGuild();
    const { make } = world;
    const category = make("⚔️ Tuesday MC", ChannelType.GuildCategory);
    const bot: Msg = { author: { bot: true } }, person: Msg = { author: { bot: false } };
    const roster = make("tuesday-mc-roster", ChannelType.GuildText, category.id, [bot]);
    const signups = make("tuesday-mc-signups", ChannelType.GuildText, category.id, [bot, person]);
    const loot = make("tuesday-mc-loot", ChannelType.GuildText, category.id, [bot]);
    const reports = make("tuesday-mc-reports", ChannelType.GuildText, category.id, [bot]);
    const chat = make("tuesday-mc-chat", ChannelType.GuildText, category.id, [person]);
    const voice = make("🔊 Tuesday MC", ChannelType.GuildVoice, category.id);
    const attendance = make("tuesday-mc-attendance", ChannelType.GuildText, category.id, [bot, person]);
    const officers = make("tuesday-mc-officers", ChannelType.GuildText, category.id, [person]);
    const applications = make("tuesday-mc-applications", ChannelType.GuildText, category.id, [bot]);
    const database = fakeDatabase({ ...empty, roleId: "r0", categoryId: category.id, rosterChannelId: roster.id, signupChannelId: signups.id, lootChannelId: loot.id, raidLogChannelId: reports.id,
      chatChannelId: chat.id, voiceChannelId: voice.id, attendanceChannelId: attendance.id, officerChannelId: officers.id, applicationChannelId: applications.id, rosterMessageId: "msg-roster" });
    world.roles.set("r0", { id: "r0", name: "Tuesday MC" });
    return { ...world, database, ids: { roster, signups, loot, reports, attendance, officers, applications, chat, voice } };
  }

  it("keeps signups, reports (renamed) and officers, deletes bot-only channels and renames the ones people wrote in", async () => {
    const { guild, channels, database, ids, deletedMessages } = legacy();
    const postRoster = vi.fn(async () => true);
    const result = await compactCoreChannels(guild as never, database as never, "k1", postRoster);
    const row = database.row as Record<string, string | null>;
    expect(row).toMatchObject({ rosterChannelId: ids.signups.id, signupChannelId: ids.signups.id, lootChannelId: ids.reports.id, raidLogChannelId: ids.reports.id,
      attendanceChannelId: ids.officers.id, officerChannelId: ids.officers.id, applicationChannelId: ids.officers.id, rosterMessageId: null });
    expect(ids.reports.name).toBe("tuesday-mc-raid-log");
    expect(postRoster).toHaveBeenCalledTimes(1);
    expect(deletedMessages).toEqual([`${ids.roster.id}:msg-roster`]);
    // Bot-only: roster, loot and applications are deleted. People wrote in attendance: renamed, kept.
    expect(channels.has(ids.roster.id)).toBe(false);
    expect(channels.has(ids.loot.id)).toBe(false);
    expect(channels.has(ids.applications.id)).toBe(false);
    expect(channels.get(ids.attendance.id)?.name).toBe("tuesday-mc-attendance-old");
    expect(result.deleted.sort()).toEqual(["tuesday-mc-applications", "tuesday-mc-loot", "tuesday-mc-roster"]);
    expect(result.renamedOld).toEqual([{ id: ids.attendance.id, name: "tuesday-mc-attendance-old" }]);
    expect(result.alreadyCompact).toBe(false);
    expect(result.rosterReposted).toBe(true);
    // The kept channels, chat and voice are untouched.
    for (const channel of [ids.signups, ids.reports, ids.officers, ids.chat, ids.voice]) expect(channels.has(channel.id)).toBe(true);
  });

  it("is safe to run again and then reports an already compact core", async () => {
    const { guild, database } = legacy();
    await compactCoreChannels(guild as never, database as never, "k1");
    const again = await compactCoreChannels(guild as never, database as never, "k1");
    expect(again.alreadyCompact).toBe(true);
    expect(again.deleted).toEqual([]);
    expect(again.renamedOld).toEqual([]);
  });

  it("keeps a channel it cannot read", async () => {
    const { guild, channels, database, ids } = legacy();
    ids.loot.messages.fetch = async () => { throw new Error("Missing Access"); };
    const result = await compactCoreChannels(guild as never, database as never, "k1");
    expect(channels.get(ids.loot.id)?.name).toBe("tuesday-mc-loot-old");
    expect(result.renamedOld.map((row) => row.id)).toContain(ids.loot.id);
  });
});
