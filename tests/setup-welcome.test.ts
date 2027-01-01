import { PermissionFlagsBits } from "discord.js";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { missingSetupPermissions, reminderHour, runSetupReminders, SETUP_REMINDER_AFTER_MS, setupWelcomeEmbed, WELCOME_JOIN_WINDOW_MS, welcomeNewServer } from "../src/services/setup-welcome.js";

// A new server's first contact (owner, 4 December 2026): one welcome DM to its owner and the same text in the
// system channel, then one reminder a day later if /setup is still not done, never more.

type Row = { discordGuildId: string; welcomedAt: Date; dmDelivered: boolean; remindedAt: Date | null; halfRemindedAt: Date | null };

function fakeDb() {
  const rows = new Map<string, Row>();
  const state = { setupDone: false };
  const db = {
    setupWelcome: {
      create: vi.fn(async ({ data }: { data: Partial<Row> & { discordGuildId: string; welcomedAt: Date } }) => {
        if (rows.has(data.discordGuildId)) throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
        rows.set(data.discordGuildId, { dmDelivered: false, remindedAt: null, halfRemindedAt: null, ...data });
      }),
      update: vi.fn(async ({ where, data }: { where: { discordGuildId: string }; data: Partial<Row> }) => Object.assign(rows.get(where.discordGuildId)!, data)),
      findMany: vi.fn(async ({ where }: { where?: { welcomedAt: { lte: Date } } }) =>
        [...rows.values()].filter((row) => !where || (row.remindedAt === null && row.welcomedAt <= where.welcomedAt.lte)).map((row) => ({ ...row }))),
      updateMany: vi.fn(async ({ where, data }: { where: { discordGuildId: string; remindedAt?: null; halfRemindedAt?: null }; data: Partial<Row> }) => {
        const row = rows.get(where.discordGuildId);
        if (!row || ("remindedAt" in where && row.remindedAt) || ("halfRemindedAt" in where && row.halfRemindedAt)) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      })
    },
    guildSettings: { findFirst: vi.fn(async () => (state.setupDone ? { id: "settings" } : null)) }
  };
  return { db: db as never, rows, state };
}

function fakeGuild(options: { locale?: string; system?: boolean; dmClosed?: boolean; permissions?: bigint[]; joinedAt?: number | null } = {}) {
  const dm = vi.fn(async () => (options.dmClosed ? Promise.reject(Object.assign(new Error("Cannot send messages to this user"), { code: 50007 })) : {}));
  const post = vi.fn(async () => ({}));
  const granted = options.permissions ?? [PermissionFlagsBits.Administrator];
  const guild = {
    id: "900000000000000001", name: "DPS", ownerId: "owner-7", preferredLocale: options.locale ?? "en-US",
    joinedTimestamp: options.joinedAt === undefined ? Date.now() : options.joinedAt,
    systemChannel: options.system === false ? null : { send: post },
    members: { me: { permissions: { has: (flag: bigint) => granted.includes(flag) } } },
    client: { users: { fetch: vi.fn(async () => ({ bot: false, send: dm })) } }
  };
  return { guild, dm, post };
}

/** Nothing was started: no half-finished setup. */
const none = async () => null;
const description = (mock: ReturnType<typeof vi.fn>, call = 0) => ((mock.mock.calls[call] as unknown as [{ embeds: { data: { description?: string; footer?: { text: string } } }[] }])[0].embeds[0]!.data);

describe("the welcome when the bot joins a new server", () => {
  it("DMs the owner the three steps and posts the same text in the system channel", async () => {
    const { db, rows } = fakeDb();
    const { guild, dm, post } = fakeGuild();
    expect(await welcomeNewServer(db, guild as never, { dmOwner: true })).toBe("sent");
    const text = description(dm).description!;
    expect(text).toContain("Thanks for adding Guilded to **DPS**");
    expect(text).toContain("**1. Run `/setup start`**");
    expect(text).toContain("**2. Your members install the addon**");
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
    expect(text).toContain("guildedwow.com/officers/?lang=fr");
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

  it("names the other permissions the bot uses that its role lacks, such as Create Events", async () => {
    const { db } = fakeDb();
    const { guild, dm } = fakeGuild({ permissions: [PermissionFlagsBits.ManageRoles, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks] });
    await welcomeNewServer(db, guild as never, { dmOwner: true });
    const text = description(dm).description!;
    expect(text).not.toContain("I'm missing");
    expect(text).toContain("Some features also need **View Channels**");
    expect(text).toContain("**Create Events**, **Manage Events**");
  });

  it("tells a Guilded Lite server what works until approval", () => {
    const embed = setupWelcomeEmbed({ serverName: "DPS", lang: "en", kind: "welcome", lite: true, toOwner: true });
    expect(embed.data.description).toContain("**Guilded Lite**: until approval");
  });
});

describe("the one reminder a day later", () => {
  const joined = new Date("2026-12-05T17:00:00Z");
  const later = (ms: number) => new Date(joined.getTime() + ms);
  const clientWith = (guild: unknown) => ({ guilds: { cache: new Map([["900000000000000001", guild]]) } });

  it("waits a full day, then reminds once and never again", async () => {
    const { db } = fakeDb();
    const { guild, dm } = fakeGuild({ joinedAt: joined.getTime() });
    await welcomeNewServer(db, guild as never, { dmOwner: true, now: joined });
    expect(await runSetupReminders(db, clientWith(guild) as never, () => "approved", none, later(SETUP_REMINDER_AFTER_MS - 60_000))).toBe(0);
    expect(await runSetupReminders(db, clientWith(guild) as never, () => "approved", none, later(SETUP_REMINDER_AFTER_MS))).toBe(1);
    expect(await runSetupReminders(db, clientWith(guild) as never, () => "approved", none, later(3 * SETUP_REMINDER_AFTER_MS))).toBe(0);
    expect(dm).toHaveBeenCalledTimes(2);
    expect(description(dm, 1).description).toContain("hasn't finished setting up Guilded");
    expect(description(dm, 1).footer?.text).toContain("This is the only reminder.");
  });

  it("sends nothing when setup was done in the meantime", async () => {
    const { db, state, rows } = fakeDb();
    const { guild, dm } = fakeGuild({ joinedAt: joined.getTime() });
    await welcomeNewServer(db, guild as never, { dmOwner: true, now: joined });
    state.setupDone = true;
    expect(await runSetupReminders(db, clientWith(guild) as never, () => "approved", none, later(SETUP_REMINDER_AFTER_MS))).toBe(0);
    expect(dm).toHaveBeenCalledTimes(1);
    expect(rows.get(guild.id)?.remindedAt).not.toBeNull();
  });

  it("sends nothing to a server waiting for approval or one the bot left", async () => {
    const { db } = fakeDb();
    const { guild, dm } = fakeGuild({ joinedAt: joined.getTime() });
    await welcomeNewServer(db, guild as never, { dmOwner: true, now: joined });
    expect(await runSetupReminders(db, clientWith(guild) as never, () => "blocked", none, later(SETUP_REMINDER_AFTER_MS))).toBe(0);
    const other = fakeDb();
    await welcomeNewServer(other.db, guild as never, { dmOwner: false, now: joined });
    expect(await runSetupReminders(other.db, { guilds: { cache: new Map() } } as never, () => "approved", none, later(SETUP_REMINDER_AFTER_MS))).toBe(0);
    expect(dm).toHaveBeenCalledTimes(1);
  });

  it("uses the system channel when the owner's DMs are closed", async () => {
    const { db } = fakeDb();
    const { guild, post } = fakeGuild({ dmClosed: true, joinedAt: joined.getTime() });
    await welcomeNewServer(db, guild as never, { dmOwner: true, now: joined });
    expect(await runSetupReminders(db, clientWith(guild) as never, () => "approved", none, later(SETUP_REMINDER_AFTER_MS))).toBe(1);
    expect(post).toHaveBeenCalledTimes(2);
    expect(description(post, 1).description).toContain("hasn't finished setting up");
  });
});

describe("the one reminder when setup stopped halfway", () => {
  const joined = new Date("2026-12-05T17:00:00Z");
  const later = new Date(joined.getTime() + SETUP_REMINDER_AFTER_MS);
  const client = (guild: unknown) => ({ guilds: { cache: new Map([["900000000000000001", guild]]) } }) as never;
  const sentTo = (mock: ReturnType<typeof vi.fn>, call: number) => {
    const body = (mock.mock.calls[call] as unknown as [{ embeds: { data: { title?: string; description?: string; footer?: { text: string } } }[]; components: { toJSON(): { components: { custom_id: string; label: string }[] } }[] }])[0];
    return { ...body.embeds[0]!.data, buttons: body.components.flatMap((row) => row.toJSON().components) };
  };

  it("names what is missing, with one button, once", async () => {
    const { db, state } = fakeDb();
    const { guild, dm, post } = fakeGuild({ joinedAt: joined.getTime() });
    await welcomeNewServer(db, guild as never, { dmOwner: true, now: joined });
    state.setupDone = true; // the guide channel is there, so the plain reminder would say nothing
    const half = async () => ({ lang: "en" as const, missing: ["Raid signups channel"], cantPost: [], untouched: false, logChannelId: null, timeZone: "America/Toronto" });
    expect(await runSetupReminders(db, client(guild), () => "approved", half, later)).toBe(1);
    expect(await runSetupReminders(db, client(guild), () => "approved", half, new Date(later.getTime() + 5 * SETUP_REMINDER_AFTER_MS))).toBe(0);
    expect(dm).toHaveBeenCalledTimes(2);
    expect(post).toHaveBeenCalledTimes(1); // the welcome only: members never read this
    const message = sentTo(dm, 1);
    expect(message.description).toContain("• Raid signups channel");
    expect(message.footer?.text).toContain("I won't remind you again.");
    expect(message.buttons.map((button) => [button.custom_id, button.label])).toEqual([[`finish-setup:${guild.id}`, "⚡ Finish setup"]]);
  });
  it("speaks the language chosen in /setup", async () => {
    const { db } = fakeDb();
    const { guild, dm } = fakeGuild({ joinedAt: joined.getTime() });
    await welcomeNewServer(db, guild as never, { dmOwner: true, now: joined });
    await runSetupReminders(db, client(guild), () => "approved", async () => ({ lang: "fr", missing: ["Salon des annonces"], cantPost: [], untouched: false, logChannelId: null, timeZone: "America/Toronto" }), later);
    const message = sentTo(dm, 1);
    expect(message.description).toContain("Il manque encore");
    expect(message.footer?.text).toContain("Je ne te le rappellerai plus");
    expect(message.buttons[0]!.label).toBe("⚡ Terminer la configuration");
  });
  it("goes to the officer log when the owner's messages are closed, never to the members' channel", async () => {
    for (const logChannelId of ["log", null]) {
      const { db } = fakeDb();
      const { guild, post } = fakeGuild({ joinedAt: joined.getTime(), dmClosed: true });
      const log = vi.fn(async () => ({}));
      const withLog = { ...guild, channels: { fetch: async () => ({ isTextBased: () => true, send: log }) } };
      await welcomeNewServer(db, guild as never, { dmOwner: true, now: joined });
      const sent = await runSetupReminders(db, client(withLog), () => "approved", async () => ({ lang: "en", missing: ["Announcements channel"], cantPost: [], untouched: false, logChannelId, timeZone: "America/Toronto" }), later);
      expect(sent).toBe(logChannelId ? 1 : 0);
      expect(log).toHaveBeenCalledTimes(logChannelId ? 1 : 0);
      expect(post).toHaveBeenCalledTimes(1);
    }
  });
  it("waits for the next hour when the server can't be checked, instead of sending the wrong reminder", async () => {
    const { db, rows } = fakeDb();
    const { guild, dm } = fakeGuild({ joinedAt: joined.getTime() });
    await welcomeNewServer(db, guild as never, { dmOwner: true, now: joined });
    expect(await runSetupReminders(db, client(guild), () => "approved", async () => { throw new Error("Discord is away"); }, later)).toBe(0);
    expect(dm).toHaveBeenCalledTimes(1);
    expect(rows.get(guild.id)).toMatchObject({ remindedAt: null, halfRemindedAt: null });
  });
  it("reaches a server from before the welcome once, whether or not it has a row", async () => {
    for (const seeded of [true, false]) {
      const { db, rows } = fakeDb();
      const { guild, dm, post } = fakeGuild({ joinedAt: joined.getTime() - 60 * SETUP_REMINDER_AFTER_MS });
      if (seeded) rows.set(guild.id, { discordGuildId: guild.id, welcomedAt: joined, remindedAt: joined, dmDelivered: false, halfRemindedAt: null });
      const half = async () => ({ lang: "en" as const, missing: ["Raid signups channel"], cantPost: [], untouched: false, logChannelId: null, timeZone: "America/Toronto" });
      const runs = [0, 1, 24, 24 * 30, 24 * 200].map((hours) => new Date(later.getTime() + hours * 3_600_000));
      const sent: number[] = [];
      for (const at of runs) sent.push(await runSetupReminders(db, client(guild), () => "approved", half, at));
      expect(sent).toEqual([1, 0, 0, 0, 0]);
      expect(dm).toHaveBeenCalledTimes(1);
      expect(post).not.toHaveBeenCalled();
    }
  });
  it("never writes at night in the server's own time zone, and sends in the morning", async () => {
    for (const timeZone of ["America/Toronto", "Europe/Paris", "Australia/Sydney"]) {
      const { db } = fakeDb();
      const { guild, dm } = fakeGuild({ joinedAt: joined.getTime() });
      const half = async () => ({ lang: "en" as const, missing: ["Raid signups channel"], cantPost: [], untouched: false, logChannelId: null, timeZone });
      await welcomeNewServer(db, guild as never, { dmOwner: true, now: joined });
      let at = new Date("2026-12-07T00:00:00Z"), sentAt: Date | null = null;
      for (let hour = 0; hour < 24 && !sentAt; hour++, at = new Date(at.getTime() + 3_600_000)) {
        if (await runSetupReminders(db, client(guild), () => "approved", half, at)) sentAt = at;
      }
      const local = Number(new Intl.DateTimeFormat("en-US", { hour: "2-digit", hourCycle: "h23", timeZone }).format(sentAt!));
      expect(local).toBeGreaterThanOrEqual(9);
      expect(local).toBeLessThan(21);
      expect(dm).toHaveBeenCalledTimes(2);
      expect(sentTo(dm, 1).buttons).toHaveLength(1);
    }
    expect(reminderHour(new Date("2026-12-07T05:00:00Z"), "not/a-zone")).toBe(false);
    expect(reminderHour(new Date("2026-12-07T17:00:00Z"), "not/a-zone")).toBe(true);
  });
  it("sends nothing to a blocked server, a finished one, or one added today", async () => {
    const half = async () => ({ lang: "en" as const, missing: ["Raid signups channel"], cantPost: [], untouched: false, logChannelId: null, timeZone: "America/Toronto" });
    const cases = [["blocked", half, joined.getTime()], ["approved", none, joined.getTime()], ["approved", half, later.getTime() - 3_600_000]] as const;
    for (const [tier, state, joinedAt] of cases) {
      const { db, rows } = fakeDb();
      const { guild, dm, post } = fakeGuild({ joinedAt });
      expect(await runSetupReminders(db, client(guild), () => tier, state, later)).toBe(0);
      expect(dm).not.toHaveBeenCalled();
      expect(post).not.toHaveBeenCalled();
      expect(rows.size).toBe(0);
    }
  });
  // 31 December 2026: of four unfinished servers only two were told. One had nothing set up, one a channel closed to the bot.
  it("reaches a server with nothing set up only when it was never told", async () => {
    const untouched = async () => ({ lang: "en" as const, missing: ["Permission roles", "Announcements channel", "Raid signups channel", "Officer log channel"], cantPost: [], untouched: true, logChannelId: null, timeZone: "America/Toronto" });
    const old = joined.getTime() - 60 * SETUP_REMINDER_AFTER_MS;
    for (const [remindedAt, sent] of [["no row", 1], [joined, 1], [later, 0]] as const) {
      const { db, rows } = fakeDb();
      const { guild, dm } = fakeGuild({ joinedAt: old });
      if (remindedAt !== "no row") rows.set(guild.id, { discordGuildId: guild.id, welcomedAt: joined, remindedAt: new Date(remindedAt), dmDelivered: false, halfRemindedAt: null });
      const now = new Date(later.getTime() + SETUP_REMINDER_AFTER_MS);
      expect(await runSetupReminders(db, client(guild), () => "approved", untouched, now)).toBe(sent);
      expect(await runSetupReminders(db, client(guild), () => "approved", untouched, new Date(now.getTime() + SETUP_REMINDER_AFTER_MS))).toBe(0);
      expect(dm).toHaveBeenCalledTimes(sent);
      if (sent) expect(sentTo(dm, 0)).toMatchObject({ description: expect.stringContaining("isn't set up yet"), buttons: [{ label: "⚡ Finish setup" }] });
    }
  });
  it("leaves a newly welcomed server with nothing set up to the plain reminder", async () => {
    const { db } = fakeDb();
    const { guild, dm } = fakeGuild({ joinedAt: joined.getTime() });
    await welcomeNewServer(db, guild as never, { dmOwner: true, now: joined });
    const untouched = async () => ({ lang: "en" as const, missing: ["Permission roles"], cantPost: [], untouched: true, logChannelId: null, timeZone: "America/Toronto" });
    for (const days of [0, 1, 30]) await runSetupReminders(db, client(guild), () => "approved", untouched, new Date(later.getTime() + days * SETUP_REMINDER_AFTER_MS));
    expect(dm).toHaveBeenCalledTimes(2);
    expect(description(dm, 1).description).toContain("**1. Run `/setup start`**");
  });
  it("names a channel the bot can't post in, without a button that could not help", async () => {
    for (const [lang, text] of [["en", "my role can't post there"], ["fr", "mon rôle ne peut pas y publier"]] as const) {
      const { db } = fakeDb();
      const { guild, dm } = fakeGuild({ joinedAt: joined.getTime() });
      const closed = async () => ({ lang, missing: [], cantPost: ["Raid signups channel (#raids)"], untouched: false, logChannelId: null, timeZone: "America/Toronto" });
      expect(await runSetupReminders(db, client(guild), () => "approved", closed, later)).toBe(1);
      const message = sentTo(dm, 0);
      expect(message.description).toContain("Raid signups channel (#raids)");
      expect(message.description).toContain(text);
      expect(message.buttons).toEqual([]);
    }
  });
  it("is the only one: a server told to run /setup that then stops halfway hears nothing more", async () => {
    const { db } = fakeDb();
    const { guild, dm } = fakeGuild({ joinedAt: joined.getTime() });
    await welcomeNewServer(db, guild as never, { dmOwner: true, now: joined });
    expect(await runSetupReminders(db, client(guild), () => "approved", none, later)).toBe(1);
    const half = async () => ({ lang: "en" as const, missing: ["Raid signups channel"], cantPost: [], untouched: false, logChannelId: null, timeZone: "America/Toronto" });
    expect(await runSetupReminders(db, client(guild), () => "approved", half, new Date(later.getTime() + 2 * SETUP_REMINDER_AFTER_MS))).toBe(0);
    expect(dm).toHaveBeenCalledTimes(2);
  });
});

// PR review, 4 December 2026: the servers the bot is already in when this ships (DPS, High Guard, Québec Gold,
// K Caron Projects, ...) get no welcome and no plain reminder. Only a real join after the deploy is welcomed. A setup
// that stopped halfway there gets its one reminder since 31 December 2026 (Kevin: "Yes, add both").
describe("servers the bot was already in", () => {
  it("are not welcomed, even when Discord replays them or they come back from an outage", async () => {
    const { db, rows } = fakeDb();
    const { guild, dm, post } = fakeGuild({ joinedAt: Date.now() - WELCOME_JOIN_WINDOW_MS - 60_000 });
    expect(await welcomeNewServer(db, guild as never, { dmOwner: true })).toBe("joined-before");
    const unknown = fakeGuild({ joinedAt: null });
    expect(await welcomeNewServer(db, unknown.guild as never, { dmOwner: true })).toBe("joined-before");
    expect(dm).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
    expect(unknown.dm).not.toHaveBeenCalled();
    expect(rows.size).toBe(0);
  });

  it("never get the plain reminder: that sweep reads only rows written by a welcome", async () => {
    const { db } = fakeDb();
    const { guild, dm, post } = fakeGuild({ joinedAt: Date.now() - 30 * SETUP_REMINDER_AFTER_MS });
    await welcomeNewServer(db, guild as never, { dmOwner: true });
    const client = { guilds: { cache: new Map([[guild.id, guild]]) } };
    expect(await runSetupReminders(db, client as never, () => "approved", none, new Date(Date.now() + 10 * SETUP_REMINDER_AFTER_MS))).toBe(0);
    expect(dm).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it("are seeded as welcomed and reminded by the migration", () => {
    const sql = readFileSync("prisma/migrations/20270402110000_setup_welcome/migration.sql", "utf8");
    expect(sql).toMatch(/INSERT INTO "SetupWelcome"[\s\S]*SELECT DISTINCT "discordId", CURRENT_TIMESTAMP, false, CURRENT_TIMESTAMP FROM "Guild"/);
    expect(sql).toContain("ON CONFLICT (\"discordGuildId\") DO NOTHING");
  });
});
