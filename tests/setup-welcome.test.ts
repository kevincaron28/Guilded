import { PermissionFlagsBits } from "discord.js";
import { describe, expect, it, vi } from "vitest";
import { missingSetupPermissions, runSetupReminders, SETUP_REMINDER_AFTER_MS, setupWelcomeEmbed, welcomeNewServer } from "../src/services/setup-welcome.js";

// A new server's first contact (owner, 4 December 2026): one welcome DM to its owner and the same text in the
// system channel, then one reminder a day later if /setup is still not done, never more.

type Row = { discordGuildId: string; welcomedAt: Date; dmDelivered: boolean; remindedAt: Date | null };

function fakeDb() {
  const rows = new Map<string, Row>();
  const state = { setupDone: false };
  const db = {
    setupWelcome: {
      create: vi.fn(async ({ data }: { data: { discordGuildId: string; welcomedAt: Date } }) => {
        if (rows.has(data.discordGuildId)) throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
        rows.set(data.discordGuildId, { discordGuildId: data.discordGuildId, welcomedAt: data.welcomedAt, dmDelivered: false, remindedAt: null });
      }),
      update: vi.fn(async ({ where, data }: { where: { discordGuildId: string }; data: Partial<Row> }) => Object.assign(rows.get(where.discordGuildId)!, data)),
      findMany: vi.fn(async ({ where }: { where: { welcomedAt: { lte: Date } } }) =>
        [...rows.values()].filter((row) => row.remindedAt === null && row.welcomedAt <= where.welcomedAt.lte).map((row) => ({ discordGuildId: row.discordGuildId }))),
      updateMany: vi.fn(async ({ where, data }: { where: { discordGuildId: string }; data: { remindedAt: Date } }) => {
        const row = rows.get(where.discordGuildId);
        if (!row || row.remindedAt) return { count: 0 };
        row.remindedAt = data.remindedAt;
        return { count: 1 };
      })
    },
    guildSettings: { findFirst: vi.fn(async () => (state.setupDone ? { id: "settings" } : null)) }
  };
  return { db: db as never, rows, state };
}

function fakeGuild(options: { locale?: string; system?: boolean; dmClosed?: boolean; permissions?: bigint[] } = {}) {
  const dm = vi.fn(async () => (options.dmClosed ? Promise.reject(Object.assign(new Error("Cannot send messages to this user"), { code: 50007 })) : {}));
  const post = vi.fn(async () => ({}));
  const granted = options.permissions ?? [PermissionFlagsBits.Administrator];
  const guild = {
    id: "900000000000000001", name: "DPS", ownerId: "owner-7", preferredLocale: options.locale ?? "en-US",
    systemChannel: options.system === false ? null : { send: post },
    members: { me: { permissions: { has: (flag: bigint) => granted.includes(flag) } } },
    client: { users: { fetch: vi.fn(async () => ({ bot: false, send: dm })) } }
  };
  return { guild, dm, post };
}

const description = (mock: ReturnType<typeof vi.fn>, call = 0) => ((mock.mock.calls[call] as unknown as [{ embeds: { data: { description?: string; footer?: { text: string } } }[] }])[0].embeds[0]!.data);

describe("the welcome when the bot joins a new server", () => {
  it("DMs the owner the three steps and posts the same text in the system channel", async () => {
    const { db, rows } = fakeDb();
    const { guild, dm, post } = fakeGuild();
    expect(await welcomeNewServer(db, guild as never, { dmOwner: true })).toBe("sent");
    const text = description(dm).description!;
    expect(text).toContain("Thanks for adding Guilded to **DPS**");
    expect(text).toContain("**1. Run `/setup start`**");
    expect(text).toContain("**2. Invite your members to install the addon and the companion.**");
    expect(text).toContain("**3. Need help?**");
    expect(description(post).description).toBe(text);
    expect(description(dm).footer?.text).toContain("you own DPS");
    expect(rows.get(guild.id)?.dmDelivered).toBe(true);
  });

  it("writes in French for a French server", async () => {
    const { db } = fakeDb();
    const { guild, dm } = fakeGuild({ locale: "fr" });
    await welcomeNewServer(db, guild as never, { dmOwner: true });
    const text = description(dm).description!;
    expect(text).toContain("Merci d'avoir ajouté Guilded à **DPS**");
    expect(text).toContain("**1. Lance `/setup start`**");
    expect(text).toContain("guildedwow.com/start/?lang=fr");
  });

  it("is sent once per server", async () => {
    const { db } = fakeDb();
    const { guild, dm, post } = fakeGuild();
    await welcomeNewServer(db, guild as never, { dmOwner: true });
    expect(await welcomeNewServer(db, guild as never, { dmOwner: true })).toBe("already-welcomed");
    expect(dm).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("says nothing to a server that already ran /setup", async () => {
    const { db, state } = fakeDb();
    state.setupDone = true;
    const { guild, dm, post } = fakeGuild();
    expect(await welcomeNewServer(db, guild as never, { dmOwner: true })).toBe("setup-done");
    expect(dm).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it("skips closed DMs quietly and still posts in the system channel", async () => {
    const { db, rows } = fakeDb();
    const { guild, post } = fakeGuild({ dmClosed: true });
    await expect(welcomeNewServer(db, guild as never, { dmOwner: true })).resolves.toBe("sent");
    expect(post).toHaveBeenCalledTimes(1);
    expect(rows.get(guild.id)?.dmDelivered).toBe(false);
  });

  it("leaves the DM out when the owner already got the approval DM", async () => {
    const { db } = fakeDb();
    const { guild, dm, post } = fakeGuild();
    await welcomeNewServer(db, guild as never, { dmOwner: false });
    expect(dm).not.toHaveBeenCalled();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("warns when the bot was added without the permissions /setup needs", async () => {
    const { db } = fakeDb();
    const { guild, dm } = fakeGuild({ permissions: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks] });
    await welcomeNewServer(db, guild as never, { dmOwner: true });
    expect(description(dm).description).toContain("I'm missing **Manage Roles**, **Manage Channels**");
    expect(missingSetupPermissions(guild as never, "fr")).toEqual(["Gérer les rôles", "Gérer les salons"]);
    expect(missingSetupPermissions(fakeGuild().guild as never, "en")).toEqual([]);
  });

  it("tells a Guilded Lite server what works until approval", () => {
    const embed = setupWelcomeEmbed({ serverName: "DPS", lang: "en", kind: "welcome", lite: true, toOwner: true });
    expect(embed.data.description).toContain("**Guilded Lite**: until approval");
  });
});

describe("the one reminder a day later", () => {
  const joined = new Date("2026-12-05T12:00:00Z");
  const later = (ms: number) => new Date(joined.getTime() + ms);
  const clientWith = (guild: unknown) => ({ guilds: { cache: new Map([["900000000000000001", guild]]) } });

  it("waits a full day, then reminds once and never again", async () => {
    const { db } = fakeDb();
    const { guild, dm } = fakeGuild();
    await welcomeNewServer(db, guild as never, { dmOwner: true, now: joined });
    expect(await runSetupReminders(db, clientWith(guild) as never, () => "approved", later(SETUP_REMINDER_AFTER_MS - 60_000))).toBe(0);
    expect(await runSetupReminders(db, clientWith(guild) as never, () => "approved", later(SETUP_REMINDER_AFTER_MS))).toBe(1);
    expect(await runSetupReminders(db, clientWith(guild) as never, () => "approved", later(3 * SETUP_REMINDER_AFTER_MS))).toBe(0);
    expect(dm).toHaveBeenCalledTimes(2);
    expect(description(dm, 1).description).toContain("hasn't finished setting up Guilded");
    expect(description(dm, 1).footer?.text).toContain("This is the only reminder.");
  });

  it("sends nothing when setup was done in the meantime", async () => {
    const { db, state, rows } = fakeDb();
    const { guild, dm } = fakeGuild();
    await welcomeNewServer(db, guild as never, { dmOwner: true, now: joined });
    state.setupDone = true;
    expect(await runSetupReminders(db, clientWith(guild) as never, () => "approved", later(SETUP_REMINDER_AFTER_MS))).toBe(0);
    expect(dm).toHaveBeenCalledTimes(1);
    expect(rows.get(guild.id)?.remindedAt).not.toBeNull();
  });

  it("sends nothing to a server waiting for approval or one the bot left", async () => {
    const { db } = fakeDb();
    const { guild, dm } = fakeGuild();
    await welcomeNewServer(db, guild as never, { dmOwner: true, now: joined });
    expect(await runSetupReminders(db, clientWith(guild) as never, () => "blocked", later(SETUP_REMINDER_AFTER_MS))).toBe(0);
    const other = fakeDb();
    await welcomeNewServer(other.db, guild as never, { dmOwner: false, now: joined });
    expect(await runSetupReminders(other.db, { guilds: { cache: new Map() } } as never, () => "approved", later(SETUP_REMINDER_AFTER_MS))).toBe(0);
    expect(dm).toHaveBeenCalledTimes(1);
  });

  it("uses the system channel when the owner's DMs are closed", async () => {
    const { db } = fakeDb();
    const { guild, post } = fakeGuild({ dmClosed: true });
    await welcomeNewServer(db, guild as never, { dmOwner: true, now: joined });
    expect(await runSetupReminders(db, clientWith(guild) as never, () => "approved", later(SETUP_REMINDER_AFTER_MS))).toBe(1);
    expect(post).toHaveBeenCalledTimes(2);
    expect(description(post, 1).description).toContain("hasn't finished setting up");
  });
});
