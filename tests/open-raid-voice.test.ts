import { describe, expect, it, vi } from "vitest";
import { ChannelType, Collection, OverwriteType, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { raidVoiceName, raidVoiceOverwrites, raidVoicePhase, runOpenRaidVoice } from "../src/services/open-raid-voice.js";

const start = new Date("2026-12-09T23:00:00Z");
const at = (hours: number) => new Date(start.getTime() + hours * 3_600_000);
const row = (id: string, type: OverwriteType, allow: bigint, deny: bigint) => ({ id, type, allow: new PermissionsBitField(allow), deny: new PermissionsBitField(deny) });

describe("an open raid's own voice channel", () => {
  it("opens 2 hours before, closes once empty after the raid, and at the latest 2 hours after", () => {
    const planned = { status: "PLANNED", scheduledAt: start, endedAt: null };
    expect(raidVoicePhase(planned, at(-3))).toBe("wait");
    expect(raidVoicePhase(planned, at(-2))).toBe("open");
    expect(raidVoicePhase({ ...planned, status: "ACTIVE" }, at(2))).toBe("open");
    expect(raidVoicePhase({ status: "COMPLETED", scheduledAt: start, endedAt: at(3) }, at(4))).toBe("close-empty");
    expect(raidVoicePhase({ status: "COMPLETED", scheduledAt: start, endedAt: at(3) }, at(5))).toBe("close");
    // Nobody pressed End: over 4 hours after the start, like the Discord event.
    expect(raidVoicePhase({ ...planned, status: "ACTIVE" }, at(4.5))).toBe("close-empty");
    expect(raidVoicePhase({ ...planned, status: "CANCELLED" }, at(-1))).toBe("close-empty");
  });

  it("is seen by exactly the sign-up channel's members, without its no-messages rule, and the bot can delete it", () => {
    const cache = new Collection([
      ["everyone", row("everyone", OverwriteType.Role, 0n, PermissionFlagsBits.ViewChannel | PermissionFlagsBits.SendMessages)],
      ["wow", row("wow", OverwriteType.Role, PermissionFlagsBits.ViewChannel, 0n)],
      ["officers", row("officers", OverwriteType.Role, PermissionFlagsBits.SendMessages, 0n)],
      ["bot", row("bot", OverwriteType.Member, PermissionFlagsBits.ViewChannel | PermissionFlagsBits.SendMessages, 0n)]
    ]);
    const rows = raidVoiceOverwrites({ permissionOverwrites: { cache } } as never, "bot");
    expect(rows.find(r => r.id === "everyone")).toMatchObject({ allow: 0n, deny: PermissionFlagsBits.ViewChannel });
    expect(rows.find(r => r.id === "wow")).toMatchObject({ allow: PermissionFlagsBits.ViewChannel, deny: 0n });
    expect(rows.some(r => r.id === "officers")).toBe(false);
    expect((rows.find(r => r.id === "bot")!.allow & PermissionFlagsBits.ManageChannels) !== 0n).toBe(true);
  });

  it("names the channel after the raid within Discord's limit", () => {
    expect(raidVoiceName("  Molten   Core ")).toBe("🔊 Molten Core");
    expect(raidVoiceName("x".repeat(200))).toHaveLength(100);
  });

  function setup(raid: Record<string, unknown>, members: number) {
    const state = { ...raid };
    const voice = { id: "voice-1", isVoiceBased: () => true, members: new Collection(Array.from({ length: members }, (_, i) => [`m${i}`, { user: { bot: false } }])), delete: vi.fn(async () => undefined) };
    const signup = { id: "signups", parentId: "raids", isThread: () => false, permissionOverwrites: { cache: new Collection() } };
    const guild = {
      client: { user: { id: "bot" } },
      channels: {
        fetch: vi.fn(async (id: string) => id === "signups" ? signup : id === "voice-1" && state["tempVoiceChannelId"] === "voice-1" ? voice : null),
        create: vi.fn(async () => ({ id: "voice-1" }))
      }
    };
    const database = {
      raid: {
        findMany: vi.fn(async () => [state]),
        updateMany: vi.fn(async ({ where, data }: { where: { tempVoiceChannelId: unknown }; data: { tempVoiceChannelId: string | null } }) => {
          if (state["tempVoiceChannelId"] !== where.tempVoiceChannelId) return { count: 0 };
          state["tempVoiceChannelId"] = data.tempVoiceChannelId;
          return { count: 1 };
        }),
        findFirst: vi.fn(async () => null)
      },
      guildSettings: { findUnique: vi.fn(async () => ({ raidSignupChannelId: "signups" })) },
      communityActivity: { findFirst: vi.fn(async () => null) },
      discordEventLink: { findUnique: vi.fn(async () => null) },
      discordJob: { findUnique: vi.fn(async () => null), upsert: vi.fn(async () => ({})) }
    };
    const client = { guilds: { cache: new Collection([["discord", guild]]) } };
    return { state, guild, voice, database, run: (now: Date) => runOpenRaidVoice(client as never, database as never, {}, now) };
  }
  const base = { id: "r1", guildId: "g1", title: "Molten Core", status: "PLANNED", scheduledAt: start, endedAt: null, signupChannelId: "signups", tempVoiceChannelId: null, guild: { discordId: "discord" } };

  it("makes the channel once, next to the sign-up channel", async () => {
    const s = setup(base, 0);
    expect(await s.run(at(-1))).toEqual({ opened: 1, closed: 0 });
    expect(s.guild.channels.create).toHaveBeenCalledWith(expect.objectContaining({ name: "🔊 Molten Core", type: ChannelType.GuildVoice, parent: "raids" }));
    expect(s.state["tempVoiceChannelId"]).toBe("voice-1");
    await s.run(at(-0.5));
    expect(s.guild.channels.create).toHaveBeenCalledOnce();
  });

  it("waits for the last player to leave after the raid, then deletes it; 2 hours after, it goes anyway", async () => {
    const busy = setup({ ...base, status: "COMPLETED", endedAt: at(3), tempVoiceChannelId: "voice-1" }, 2);
    expect(await busy.run(at(3.5))).toEqual({ opened: 0, closed: 0 });
    expect(busy.voice.delete).not.toHaveBeenCalled();
    expect(await busy.run(at(5.1))).toEqual({ opened: 0, closed: 1 });
    expect(busy.voice.delete).toHaveBeenCalled();
    expect(busy.state["tempVoiceChannelId"]).toBeNull();
    const empty = setup({ ...base, status: "COMPLETED", endedAt: at(3), tempVoiceChannelId: "voice-1" }, 0);
    expect(await empty.run(at(3.1))).toEqual({ opened: 0, closed: 1 });
  });
});
