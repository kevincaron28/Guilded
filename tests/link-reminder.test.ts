import { describe, expect, it, vi } from "vitest";
import { HOUR } from "../src/services/game-reminder.js";
import {
  LINK_FIRST_AFTER_MS, LINK_UNTIL_MS, deliverLinkReminder, linkReminderDue, linkReminderMessage, linkReminderOn, runAutoLinkReminders
} from "../src/services/link-reminder.js";

const now = new Date("2026-12-15T12:00:00Z");

function fakeDb(linked: string[] = []) {
  const rows = new Map<string, Record<string, unknown>>();
  const jobs = new Map<string, Record<string, unknown>>();
  const key = (w: { guildId: string; discordUserId: string }) => `${w.guildId}:${w.discordUserId}`;
  return {
    rows, jobs,
    member: {
      findFirst: vi.fn(async ({ where }: { where: { discordUserId: string } }) => linked.includes(where.discordUserId) ? { id: "m" } : null)
    },
    memberOnboarding: {
      findUnique: vi.fn(async ({ where }: { where: { guildId_discordUserId: { guildId: string; discordUserId: string } } }) => rows.get(key(where.guildId_discordUserId)) ?? null),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const k = key(data as never);
        if (rows.has(k)) throw new Error("unique");
        rows.set(k, { remindersStopped: false, dmClosedAt: null, linkReminderAt: null, linkReminderSentAt: null, ...data });
      }),
      updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const row = rows.get(key(where as never));
        if (!row) return { count: 0 };
        for (const field of ["linkReminderAt", "remindersStopped", "dmClosedAt"]) {
          if (field in where && (row[field] ?? null) !== where[field]) return { count: 0 };
        }
        Object.assign(row, data);
        return { count: 1 };
      })
    },
    discordJob: {
      upsert: vi.fn(async ({ where, create }: { where: { guildId_key: { key: string } }; create: Record<string, unknown> }) => {
        if (!jobs.has(where.guildId_key.key)) jobs.set(where.guildId_key.key, create);
      })
    }
  };
}

function fakeMember(id: string, held: string[], hoursAgo: number, bot = false) {
  return {
    id, user: { id, bot }, joinedTimestamp: now.getTime() - hoursAgo * HOUR,
    roles: { cache: { has: (r: string) => held.includes(r) } }, send: vi.fn().mockResolvedValue(undefined)
  };
}

function fakeGuild(members: ReturnType<typeof fakeMember>[], roles = [{ id: "wow", name: "World of Warcraft" }, { id: "poe", name: "Path of Exile 2" }]) {
  const cache = new Map(members.map((m) => [m.id, m]));
  return {
    id: "g1", name: "Quebec Gold", memberCount: members.length,
    roles: { cache: new Map(roles.map((r) => [r.id, r])) },
    members: { cache, fetch: vi.fn(async (id?: string) => id ? cache.get(id) ?? null : cache) }
  };
}

const settings = (extra: Record<string, unknown> = {}) => ({
  linkReminderAuto: true, welcomeDelivery: "DM", inviteWowRoleId: null, inviteChannelId: "invite", language: "en", ...extra
}) as never;

const run = (guild: ReturnType<typeof fakeGuild>, db: ReturnType<typeof fakeDb>, s = settings()) =>
  runAutoLinkReminders({ guilds: { cache: new Map([["g1", guild]]) } } as never, db as never, async () => ({ id: "G", settings: s }), () => true, now);

describe("character link reminder", () => {
  it("is off by default and never on a server set to post the welcome in the channel", () => {
    expect(linkReminderOn(settings({ linkReminderAuto: false }))).toBe(false);
    expect(linkReminderOn(settings({ welcomeDelivery: "CHANNEL" }))).toBe(false);
    expect(linkReminderOn(settings({ welcomeDelivery: "BOTH" }))).toBe(true);
    expect(linkReminderOn(null)).toBe(false);
  });

  it("is due once, three days after joining and before two weeks", () => {
    expect(linkReminderDue(null, LINK_FIRST_AFTER_MS - 1)).toBe(false);
    expect(linkReminderDue(null, LINK_FIRST_AFTER_MS)).toBe(true);
    expect(linkReminderDue(null, LINK_UNTIL_MS)).toBe(false);
    const base = { remindersStopped: false, dmClosedAt: null, linkReminderAt: null, linkReminderSentAt: null };
    expect(linkReminderDue({ ...base, linkReminderAt: now }, LINK_FIRST_AFTER_MS)).toBe(false);
    expect(linkReminderDue({ ...base, remindersStopped: true }, LINK_FIRST_AFTER_MS)).toBe(false);
    expect(linkReminderDue({ ...base, dmClosedAt: now }, LINK_FIRST_AFTER_MS)).toBe(false);
  });

  it("queues only WoW members with no linked character, in the window, once", async () => {
    const members = [
      fakeMember("due", ["wow"], 80),
      fakeMember("linked", ["wow"], 80),
      fakeMember("poeOnly", ["poe"], 80),
      fakeMember("tooNew", ["wow"], 20),
      fakeMember("tooOld", ["wow"], 24 * 20),
      fakeMember("bot", ["wow"], 80, true)
    ];
    const db = fakeDb(["linked"]);
    const guild = fakeGuild(members);
    expect(await run(guild, db)).toBe(1);
    expect([...db.jobs.keys()]).toEqual(["link-reminder:due"]);
    expect(db.jobs.get("link-reminder:due")).toMatchObject({ kind: "LINK_REMINDER" });
    // The next hourly run sends nothing more.
    expect(await run(guild, db)).toBe(0);
  });

  it("queues nothing when the switch is off, DMs are off, or the server has no WoW role", async () => {
    const db = fakeDb();
    const members = [fakeMember("due", ["wow"], 80)];
    expect(await run(fakeGuild(members), db, settings({ linkReminderAuto: false }))).toBe(0);
    expect(await run(fakeGuild(members), db, settings({ welcomeDelivery: "CHANNEL" }))).toBe(0);
    expect(await run(fakeGuild(members, [{ id: "poe", name: "Path of Exile 2" }]), db)).toBe(0);
    expect(db.jobs.size).toBe(0);
  });

  it("delivers the DM with the invite channel and the Stop button, and checks again first", async () => {
    const member = fakeMember("due", ["wow"], 80);
    const guild = fakeGuild([member]);
    const db = fakeDb();
    await run(guild, db);
    const job = { guildId: "G", payload: { discordUserId: "due" }, attempts: 0 };
    expect(await deliverLinkReminder(guild as never, db as never, settings() as never, job)).toBe("sent");
    const sent = member.send.mock.calls[0]![0];
    expect(sent.content).toContain("Quebec Gold");
    expect(sent.content).toContain("<#invite>");
    const ids = sent.components[0].components.map((c: { data: { custom_id?: string; url?: string } }) => c.data.custom_id ?? c.data.url);
    expect(ids).toContain("onboard:stop:g1");
    // Delivered once: a retried job sends nothing.
    expect(await deliverLinkReminder(guild as never, db as never, settings() as never, job)).toBe("skipped");
    expect(member.send).toHaveBeenCalledTimes(1);
  });

  it("skips at delivery when the member linked meanwhile or the server switched DMs off", async () => {
    const member = fakeMember("due", ["wow"], 80);
    const guild = fakeGuild([member]);
    const job = { guildId: "G", payload: { discordUserId: "due" }, attempts: 0 };
    expect(await deliverLinkReminder(guild as never, fakeDb(["due"]) as never, settings() as never, job)).toBe("skipped");
    expect(await deliverLinkReminder(guild as never, fakeDb() as never, settings({ welcomeDelivery: "CHANNEL" }) as never, job)).toBe("skipped");
    expect(member.send).not.toHaveBeenCalled();
  });

  it("remembers closed DMs", async () => {
    const member = fakeMember("due", ["wow"], 80);
    member.send.mockRejectedValue(Object.assign(new Error("closed"), { code: 50007 }));
    const guild = fakeGuild([member]);
    const db = fakeDb();
    await run(guild, db);
    expect(await deliverLinkReminder(guild as never, db as never, settings() as never, { guildId: "G", payload: { discordUserId: "due" }, attempts: 0 })).toBe("dmClosed");
    expect(db.rows.get("G:due")?.["dmClosedAt"]).toBeInstanceOf(Date);
  });

  it("writes French for a French server and leaves the channel line out when there is no invite channel", () => {
    const fr = linkReminderMessage({ inviteChannelId: null, language: "fr" } as never, { id: "g1", name: "Quebec Gold" });
    expect(fr.content).toContain("Tu as choisi");
    expect(fr.content).not.toContain("<#");
  });
});
