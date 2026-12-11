import { describe, expect, it, vi } from "vitest";
import { ChannelType, Collection, PermissionFlagsBits } from "discord.js";

vi.mock("../src/database.js", () => ({ prisma: {} }));
const { restrictCorePrivateChannels } = await import("../src/services/core-channels.js");

// Owner standard, 10 December 2026: a core's chat, voice and officers channels belong to the core:
// its members, its officer role (its raid leaders) and the Guild Master. Guild-wide Officers and
// Raid Leaders lose the read an older version gave them; roles an officer added by hand stay.
const view = PermissionFlagsBits.ViewChannel;
type Entry = { id: string; allow: { has: (flag: bigint) => boolean }; deny: { has: (flag: bigint) => boolean } };
const send = PermissionFlagsBits.SendMessages;
const entry = (id: string, allow: boolean, deny = false, denySend = false): Entry => ({ id, allow: { has: (flag) => allow && flag === view },
  deny: { has: (flag) => (deny && flag === view) || (denySend && flag === send) } });

function channel(id: string, type: ChannelType, entries: Entry[]) {
  const cache = new Collection<string, Entry>(entries.map(e => [e.id, e]));
  const edits: [string, Record<string, boolean>][] = [];
  const deleted: string[] = [];
  return { id, type, edits, deleted, permissionOverwrites: { cache,
    edit: async (target: string, perms: Record<string, boolean>) => { edits.push([target, perms]); cache.set(target, entry(target, perms["ViewChannel"] === true, perms["ViewChannel"] === false, perms["SendMessages"] === false)); },
    delete: async (target: string) => { deleted.push(target); cache.delete(target); } } };
}

function guildWith(channels: ReturnType<typeof channel>[]) {
  const roles = [{ id: "everyone", name: "@everyone" }, { id: "gm", name: "Guild Master" }, { id: "off", name: "Officer" }, { id: "rl", name: "Raid Leader" },
    { id: "core", name: "Tuesday" }, { id: "coreoff", name: "Tuesday Officer" }, { id: "friend", name: "Friends" }];
  const cache = new Collection(roles.map(r => [r.id, r]));
  return { roles: { everyone: roles[0], cache }, members: { me: { id: "bot" } },
    channels: { fetch: async (id: string) => channels.find(c => c.id === id) ?? null } };
}

describe("restrictCorePrivateChannels", () => {
  it("takes guild Officers and Raid Leaders off chat, voice and officers, keeps the Guild Master, the core and hand-added roles", async () => {
    const old = () => [entry("everyone", false, true), entry("gm", true), entry("off", true), entry("rl", true), entry("friend", true)];
    const chat = channel("chat", ChannelType.GuildText, [...old(), entry("core", true)]);
    const voice = channel("voice", ChannelType.GuildVoice, [...old(), entry("core", true)]);
    const officers = channel("officers", ChannelType.GuildText, old());
    const guild = guildWith([chat, voice, officers]);
    const changed = await restrictCorePrivateChannels(guild as never, { roleId: "core", officerRoleId: "coreoff", chatChannelId: "chat", voiceChannelId: "voice", officerChannelId: "officers" });
    expect(changed).toBe(3);
    for (const c of [chat, voice, officers]) {
      expect(c.deleted.sort()).toEqual(["off", "rl"]);
      expect(c.permissionOverwrites.cache.has("gm")).toBe(true);
      expect(c.permissionOverwrites.cache.has("friend")).toBe(true);
      expect(c.permissionOverwrites.cache.get("coreoff")?.allow.has(view)).toBe(true);
    }
    expect(chat.permissionOverwrites.cache.get("core")?.allow.has(view)).toBe(true);
    expect(officers.permissionOverwrites.cache.has("core")).toBe(false);
  });

  it("leaves guild Officers on the officers channel of a core without an officer role", async () => {
    const officers = channel("officers", ChannelType.GuildText, [entry("everyone", false, true), entry("gm", true), entry("off", true), entry("rl", true)]);
    await restrictCorePrivateChannels(guildWith([officers]) as never, { roleId: "core", officerRoleId: null, chatChannelId: null, voiceChannelId: null, officerChannelId: "officers" });
    expect(officers.deleted).toEqual(["rl"]);
    expect(officers.permissionOverwrites.cache.has("off")).toBe(true);
  });

  // Owner, 11 December 2026: the journal (raid log and loot) is the core's own; only signups stay guild-wide.
  it("makes the journal the core's own: members read it, the core officers and Guild Master write, the old public reads go", async () => {
    const journal = channel("journal", ChannelType.GuildText, [entry("everyone", true), entry("wow", true), entry("gm", true), entry("off", true), entry("rl", true)]);
    const changed = await restrictCorePrivateChannels(guildWith([journal]) as never, { roleId: "core", officerRoleId: "coreoff", chatChannelId: null, voiceChannelId: null,
      raidLogChannelId: "journal", lootChannelId: "journal", signupChannelId: "signups", categoryId: "category" });
    expect(changed).toBe(1);
    expect(journal.deleted.sort()).toEqual(["off", "rl", "wow"]);
    expect(journal.permissionOverwrites.cache.get("everyone")?.deny.has(view)).toBe(true);
    expect(journal.permissionOverwrites.cache.get("core")?.allow.has(view)).toBe(true);
    expect(journal.permissionOverwrites.cache.get("core")?.deny.has(send)).toBe(true);
    expect(journal.permissionOverwrites.cache.get("coreoff")?.allow.has(view)).toBe(true);
    expect(journal.permissionOverwrites.cache.has("gm")).toBe(true);
  });

  it("leaves a journal alone when it is also the signups channel", async () => {
    const shared = channel("signups", ChannelType.GuildText, [entry("everyone", true), entry("wow", true)]);
    expect(await restrictCorePrivateChannels(guildWith([shared]) as never, { roleId: "core", chatChannelId: null, voiceChannelId: null, raidLogChannelId: "signups", signupChannelId: "signups" })).toBe(0);
    expect(shared.deleted).toEqual([]);
  });
});
