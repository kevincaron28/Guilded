import { describe, expect, it, vi } from "vitest";
import {
  isDmReminderDue, notSignedText, notSignedYet, raidReminderDm, rememberRaidRole, rememberedRaidRole, remindLeadMinutes,
  remindReplyText, rolesForClass, runRaidDmReminders, toggleRaidDmReminder
} from "../src/services/raid-signup-extras.js";
import { characterAndMember, signupButtons, signupExtrasOf } from "../src/commands/raid.js";
import { handleOfficerButton, type OfficerDeps } from "../src/commands/officer-tools.js";
import { officerId } from "../src/services/officer-buttons.js";

const NOW = new Date("2026-12-09T22:00:00Z");
const inMinutes = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const DISCORD_ID = "123456789012345678";

describe("class and raid role", () => {
  it("offers only the roles a class can fill", () => {
    expect(rolesForClass("Warrior")).toEqual(["TANK", "DPS"]);
    expect(rolesForClass("Mage")).toEqual(["DPS"]);
    expect(rolesForClass("Priest")).toEqual(["HEALER", "DPS"]);
    expect(rolesForClass("Druid")).toEqual(["TANK", "HEALER", "DPS"]);
    expect(rolesForClass(null)).toEqual(["TANK", "HEALER", "DPS"]);
  });

  function roleDb(rows: { character?: { id: string; raidRole: string | null } | null; signupRole?: string | null; coreRole?: string | null; lastRole?: string | null }) {
    return {
      character: { findFirst: vi.fn(async () => rows.character ?? null), update: vi.fn(async () => ({})) },
      member: { findFirst: vi.fn(async () => ({ signupRole: rows.signupRole ?? null })), updateMany: vi.fn(async () => ({ count: 1 })) },
      raidCoreMember: { findFirst: vi.fn(async () => (rows.coreRole ? { role: rows.coreRole } : null)) },
      raidSignup: { findFirst: vi.fn(async () => (rows.lastRole ? { role: rows.lastRole } : null)) }
    };
  }

  it("remembers the role per character, then per member, then from the core spot and the last sign-up", async () => {
    expect(await rememberedRaidRole(roleDb({ character: { id: "c1", raidRole: "HEALER" }, signupRole: "TANK" }) as never, "g1", "m1")).toBe("HEALER");
    expect(await rememberedRaidRole(roleDb({ character: { id: "c1", raidRole: null }, signupRole: "TANK", coreRole: "DPS" }) as never, "g1", "m1")).toBe("TANK");
    expect(await rememberedRaidRole(roleDb({ coreRole: "HEALER", lastRole: "DPS" }) as never, "g1", "m1")).toBe("HEALER");
    expect(await rememberedRaidRole(roleDb({ lastRole: "TANK" }) as never, "g1", "m1")).toBe("TANK");
    expect(await rememberedRaidRole(roleDb({}) as never, "g1", "m1")).toBeNull();
  });

  it("saves on the character when there is one, else on the member", async () => {
    const withCharacter = roleDb({ character: { id: "c1", raidRole: null } });
    await rememberRaidRole(withCharacter as never, "g1", "m1", "TANK", "c1");
    expect(withCharacter.character.update).toHaveBeenCalledWith({ where: { id: "c1" }, data: { raidRole: "TANK" } });
    expect(withCharacter.member.updateMany).not.toHaveBeenCalled();
    const without = roleDb({});
    await rememberRaidRole(without as never, "g1", "m1", "HEALER");
    expect(without.member.updateMany).toHaveBeenCalledWith({ where: { id: "m1", guildId: "g1" }, data: { signupRole: "HEALER" } });
  });

  it("puts Class & role and Remind me on the post unless officers turned them off", () => {
    const ids = (rows: ReturnType<typeof signupButtons>) => rows.flatMap(row => row.components.map(button => (button.toJSON() as { custom_id: string }).custom_id));
    expect(ids(signupButtons("r1", "PLANNED", "en"))).toEqual(expect.arrayContaining(["raidsignup:r1:CLASSROLE", "raidsignup:r1:REMIND"]));
    const off = ids(signupButtons("r1", "PLANNED", "en", signupExtrasOf({ raidClassRole: false, raidRemindMe: false })));
    expect(off).not.toContain("raidsignup:r1:CLASSROLE");
    expect(off).not.toContain("raidsignup:r1:REMIND");
    expect(signupExtrasOf(null)).toEqual({ classRole: true, remindMe: true, supplies: true });
    expect(signupButtons("r1", "PLANNED", "en").every(row => row.components.length <= 5)).toBe(true);
  });
});

describe("Remind me", () => {
  function remindDb(existing: { sentAt: Date | null } | null, raid = { title: "Molten Core", status: "PLANNED", scheduledAt: inMinutes(600) }, minutes = 30) {
    return {
      raid: { findFirst: vi.fn(async () => raid) },
      guildSettings: { findUnique: vi.fn(async () => ({ raidReminderMinutes: minutes })) },
      raidDmReminder: {
        findUnique: vi.fn(async () => existing),
        upsert: vi.fn(async () => ({})),
        deleteMany: vi.fn(async () => ({ count: 1 }))
      }
    };
  }

  it("toggles: on, then off on the next click", async () => {
    const off = remindDb(null);
    const on = await toggleRaidDmReminder(off as never, "r1", "g1", "m1", NOW);
    expect(on).toEqual({ state: "on", title: "Molten Core", minutes: 30 });
    expect(off.raidDmReminder.upsert).toHaveBeenCalled();
    const again = remindDb({ sentAt: null });
    expect((await toggleRaidDmReminder(again as never, "r1", "g1", "m1", NOW)).state).toBe("off");
    expect(again.raidDmReminder.deleteMany).toHaveBeenCalledWith({ where: { raidId: "r1", memberId: "m1", sentAt: null } });
  });

  it("keeps a sent reminder and refuses a raid that started or was cancelled", async () => {
    expect((await toggleRaidDmReminder(remindDb({ sentAt: NOW }) as never, "r1", "g1", "m1", NOW)).state).toBe("sent");
    expect((await toggleRaidDmReminder(remindDb(null, { title: "MC", status: "CANCELLED", scheduledAt: inMinutes(60) }) as never, "r1", "g1", "m1", NOW)).state).toBe("closed");
    expect((await toggleRaidDmReminder(remindDb(null, { title: "MC", status: "PLANNED", scheduledAt: inMinutes(-5) }) as never, "r1", "g1", "m1", NOW)).state).toBe("closed");
  });

  it("uses the raid reminder time, 60 minutes when reminders are off", () => {
    expect(remindLeadMinutes(30)).toBe(30);
    expect(remindLeadMinutes(0)).toBe(60);
    expect(remindLeadMinutes(null)).toBe(60);
    expect(isDmReminderDue({ now: NOW, scheduledAt: inMinutes(59), minutes: 60 })).toBe(true);
    expect(isDmReminderDue({ now: NOW, scheduledAt: inMinutes(61), minutes: 60 })).toBe(false);
    expect(isDmReminderDue({ now: NOW, scheduledAt: inMinutes(-1), minutes: 60 })).toBe(false);
  });

  it("writes the replies and the private message in both languages", () => {
    expect(remindReplyText("en", { state: "on", title: "MC", minutes: 60 })).toContain("60 minutes");
    expect(remindReplyText("fr", { state: "off", title: "MC", minutes: 60 })).toContain("Rappel annulé");
    const dm = raidReminderDm("en", { title: "MC", scheduledAt: inMinutes(60), guildName: "QG", postUrl: "https://discord.com/channels/1/2/3", signedUp: false });
    expect(dm).toContain("**MC**");
    expect(dm).toContain("not signed up");
    expect(dm).toContain("https://discord.com/channels/1/2/3");
    expect(raidReminderDm("fr", { title: "MC", scheduledAt: inMinutes(60), guildName: "QG", postUrl: null, signedUp: true })).toContain("commence");
  });

  function runDb(reminders: Array<Record<string, unknown>>, claimed = 1) {
    return {
      raidDmReminder: { findMany: vi.fn(async () => reminders), updateMany: vi.fn(async () => ({ count: claimed })) }
    };
  }
  const reminder = (overrides: { settings?: Record<string, unknown>; scheduledAt?: Date; member?: Record<string, unknown> } = {}) => ({
    raidId: "r1", memberId: "m1",
    member: { discordUserId: DISCORD_ID, status: "ACTIVE", ...overrides.member },
    raid: { title: "MC", scheduledAt: overrides.scheduledAt ?? inMinutes(45), signupChannelId: "2", signupMessageId: "3",
      guild: { discordId: "1", name: "QG", settings: { language: "en", raidReminderMinutes: 60, raidRemindMe: true, ...overrides.settings } },
      signups: [{ memberId: "m1", status: "SIGNED_UP" }] }
  });

  it("sends each due reminder once and skips closed DMs quietly", async () => {
    const send = vi.fn(async () => ({}));
    const db = runDb([reminder()]);
    expect(await runRaidDmReminders({ users: { send } } as never, db as never, NOW)).toBe(1);
    expect(db.raidDmReminder.updateMany).toHaveBeenCalledWith({ where: { raidId: "r1", memberId: "m1", sentAt: null }, data: { sentAt: NOW } });
    expect(send).toHaveBeenCalledWith(DISCORD_ID, expect.objectContaining({ content: expect.stringContaining("**MC**") }));
    const closed = vi.fn(async () => { throw new Error("Cannot send messages to this user"); });
    await expect(runRaidDmReminders({ users: { send: closed } } as never, runDb([reminder()]) as never, NOW)).resolves.toBe(0);
  });

  it("waits until the window, and sends nothing when officers turned it off or another run claimed it", async () => {
    const send = vi.fn(async () => ({}));
    const early = runDb([reminder({ scheduledAt: inMinutes(120) })]);
    expect(await runRaidDmReminders({ users: { send } } as never, early as never, NOW)).toBe(0);
    expect(early.raidDmReminder.updateMany).not.toHaveBeenCalled();
    const off = runDb([reminder({ settings: { raidRemindMe: false } })]);
    expect(await runRaidDmReminders({ users: { send } } as never, off as never, NOW)).toBe(0);
    expect(off.raidDmReminder.updateMany).not.toHaveBeenCalled();
    expect(await runRaidDmReminders({ users: { send } } as never, runDb([reminder()], 0) as never, NOW)).toBe(0);
    expect(await runRaidDmReminders({ users: { send } } as never, runDb([reminder({ member: { status: "LEFT" } })]) as never, NOW)).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("Not signed yet", () => {
  const seat = (memberId: string, role: string, bench = false, status = "ACTIVE") => ({
    memberId, role, bench, member: { discordUserId: `1234567890123456${memberId.slice(1).padStart(2, "0")}`, displayName: memberId.toUpperCase(), status },
    character: null
  });
  const raidRow = {
    id: "r1", guildId: "g1", title: "Karazhan", status: "PLANNED", scheduledAt: inMinutes(600), signupsCloseAt: null,
    signups: [{ memberId: "m1", status: "SIGNED_UP" }, { memberId: "m2", status: "MAYBE" }, { memberId: "m3", status: "CANCELLED" }],
    core: { name: "Tuesday", members: [seat("m1", "TANK"), seat("m2", "HEALER"), seat("m3", "DPS"), seat("m4", "DPS"), seat("m5", "HEALER", true), seat("m6", "DPS", false, "LEFT")] }
  };

  it("lists core members with no answer, the bench apart, and Maybe answers", async () => {
    const list = await notSignedYet({ raid: { findFirst: vi.fn(async () => raidRow) } } as never, "r1", "g1");
    expect(list.roster.map(entry => entry.label)).toEqual(["M4"]);
    expect(list.bench.map(entry => entry.label)).toEqual(["M5"]);
    expect(list.maybe.map(entry => entry.label)).toEqual(["M2"]);
    const text = notSignedText("en", list);
    expect(text).toContain("**Not signed yet** (1)");
    expect(text).toContain("<@123456789012345604>");
    expect(text).not.toContain("M6");
    expect(notSignedText("fr", list)).toContain("Pas encore répondu");
  });

  it("explains a raid with no core and says when everyone answered", async () => {
    const none = await notSignedYet({ raid: { findFirst: vi.fn(async () => ({ ...raidRow, core: null })) } } as never, "r1", "g1");
    expect(notSignedText("en", none)).toContain("no core");
    const all = await notSignedYet({ raid: { findFirst: vi.fn(async () => ({ ...raidRow, core: { name: "Tuesday", members: [seat("m1", "TANK")] } })) } } as never, "r1", "g1");
    expect(notSignedText("en", all)).toContain("Every core member has answered");
  });

  it("stays under Discord's message limit", () => {
    const many = Array.from({ length: 200 }, (_, index) => ({ discordUserId: DISCORD_ID, label: `Player number ${index}`, role: "DPS" as const }));
    const text = notSignedText("en", { title: "MC", scheduledAt: NOW, core: "Core", roster: many, bench: [], maybe: [] });
    expect(text.length).toBeLessThanOrEqual(1900);
    expect(text).toContain("more");
  });

  function click(customId: string, officer: boolean) {
    return {
      customId, replied: false, deferred: false, guild: { id: "d1", name: "Q", roles: { cache: new Map() } },
      member: { permissions: { has: () => officer }, roles: { cache: { some: () => false } } },
      user: { id: "u1" }, client: {},
      reply: vi.fn(async () => undefined), editReply: vi.fn(async () => undefined)
    };
  }

  it("answers officers privately from the raid post's Officer menu, and nobody else", async () => {
    const db = { raid: { findFirst: vi.fn(async () => raidRow) } };
    const deps: OfficerDeps = { db: db as never, guildIdFor: async () => "g1", languageFor: async () => "en", refreshRaid: vi.fn(), refreshCore: vi.fn() };
    const officer = click(officerId("raid", "r1", "missing"), true);
    await handleOfficerButton(officer as never, deps);
    expect(officer.reply).toHaveBeenCalledWith(expect.objectContaining({ flags: 64, allowedMentions: { parse: [] }, content: expect.stringContaining("Not signed yet") }));
    const menu = click(officerId("raid", "r1", "menu"), true);
    await handleOfficerButton(menu as never, deps);
    expect(JSON.stringify(menu.reply.mock.calls)).toContain(officerId("raid", "r1", "missing"));
    const member = click(officerId("raid", "r1", "missing"), false);
    const memberDb = { raid: { findFirst: vi.fn(async () => raidRow) } };
    await handleOfficerButton(member as never, { ...deps, db: memberDb as never });
    expect(JSON.stringify(member.reply.mock.calls)).not.toContain("Not signed yet");
  });
});

describe("sign-up post names", () => {
  it("shows a synced nickname that already names the character once, not twice", () => {
    expect(characterAndMember("Lebowski Holyroller", "Kev (Lebowski Holyroller)")).toBe("Kev (Lebowski Holyroller)");
    expect(characterAndMember("Thrall", "Kevin")).toBe("Thrall · Kevin");
  });
});
