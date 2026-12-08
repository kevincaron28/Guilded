import { describe, expect, it, vi } from "vitest";
import { applicationsFor, applyFormFor, decideApplication, submitApplication } from "../src/services/mobile-applications.js";

const guild = { id: "g1", discordId: "123456", name: "Quebec Gold", isTestServer: false };
const listing = { coreId: null, classes: ["Mage"], roles: ["DPS"], note: "Raid Wed", core: null };
const answers = { className: "mage", spec: "Frost", experience: "Cleared MC", availability: "Wed 8pm", role: "DPS" };

function db(over: { listings?: unknown[]; pending?: number; member?: unknown; application?: unknown; apps?: unknown[] } = {}) {
  const created: Record<string, unknown>[] = [];
  const row = (id: string, status: string, coreId: string | null, discord = "other") => ({ id, character: "Mira", className: "Mage", spec: "Frost", role: null, coreId, experience: "x", availability: "y", notes: null, status,
    createdAt: new Date("2026-12-01T00:00:00Z"), reviewedAt: null, core: coreId ? { id: coreId, name: "Core A" } : null, member: { discordUserId: discord } });
  const apps = over.apps ?? [row("a1", "PENDING", null), row("a2", "PENDING", "c1"), row("a3", "APPROVED", null, "user")];
  return {
    created, row,
    guild: { findMany: vi.fn().mockResolvedValue([guild]), findFirst: vi.fn().mockResolvedValue(guild) },
    guildPage: { findFirst: vi.fn().mockResolvedValue({ guild }) },
    recruitmentListing: { findMany: vi.fn().mockResolvedValue(over.listings ?? [listing]) },
    member: {
      findFirst: vi.fn().mockResolvedValue(over.member === undefined ? null : over.member),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "newm", ...data }))
    },
    application: {
      count: vi.fn().mockResolvedValue(over.pending ?? 0),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => { created.push(data); return { id: "app1", coreId: null, ...data }; }),
      findMany: vi.fn(async ({ where }: { where: { status?: { in: string[] }; coreId?: { in: string[] }; member?: unknown } }) => (apps as { status: string; coreId: string | null; member: { discordUserId: string } }[]).filter((a) =>
        (where.member ? a.member.discordUserId === "user" : true) && (!where.status || where.status.in.includes(a.status)) && (!where.coreId || (a.coreId !== null && where.coreId.in.includes(a.coreId))))),
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) => over.application === undefined ? (apps as { id: string }[]).find((a) => a.id === where.id) ?? null : over.application),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "a1", ...data }))
    },
    raidCore: { findFirst: vi.fn().mockResolvedValue(null) },
    guildSettings: { findUnique: vi.fn().mockResolvedValue(null) }
  };
}

describe("apply from the phone", () => {
  it("shows the form for an open guild, by Discord id or public slug, and nothing for a server Guilded does not serve", async () => {
    const form = await applyFormFor(db() as never, "user", { guildDiscordId: "123456" });
    expect(form).toMatchObject({ guildName: "Quebec Gold", open: true, general: true, pending: false, note: "Raid Wed", classes: ["Mage"] });
    expect(await applyFormFor(db() as never, "user", { slug: "quebec-gold" })).toMatchObject({ guildDiscordId: "123456" });
    expect(await applyFormFor(db() as never, "user", { guildDiscordId: "123456" }, () => false)).toBeNull();
    expect(await applyFormFor(db({ listings: [] }) as never, "user", { guildDiscordId: "123456" })).toMatchObject({ open: false });
  });
  it("creates the application for someone who is not a member yet, with an INACTIVE row that opens nothing", async () => {
    const database = db();
    const outcome = await submitApplication(database as never, "user", { guildDiscordId: "123456", character: "Mira-Quebec", answers });
    expect(outcome).toMatchObject({ status: "ok", application: { id: "app1", guildId: "g1" }, guildDiscordId: "123456" });
    expect(database.member.create.mock.calls[0]![0].data).toMatchObject({ guildId: "g1", discordUserId: "user", status: "INACTIVE" });
    expect(database.created[0]).toMatchObject({ guildId: "g1", memberId: "newm", character: "Mira-Quebec", className: "Mage", spec: "Frost" });
  });
  it("reuses an existing member row and refuses a second pending application, a closed guild and bad answers", async () => {
    const existing = db({ member: { id: "m1" } });
    await submitApplication(existing as never, "user", { guildDiscordId: "123456", character: "Mira", answers });
    expect(existing.member.create).not.toHaveBeenCalled();
    expect(await submitApplication(db({ pending: 1 }) as never, "user", { guildDiscordId: "123456", character: "Mira", answers })).toEqual({ status: "pending" });
    expect(await submitApplication(db({ listings: [] }) as never, "user", { guildDiscordId: "123456", character: "Mira", answers })).toEqual({ status: "closed" });
    expect(await submitApplication(db() as never, "user", { guildDiscordId: "123456", character: "Mira", answers: { ...answers, className: "Death Knight" } })).toEqual({ status: "invalid" });
    expect(await submitApplication(db() as never, "user", { guildDiscordId: "123456", character: "M", answers })).toEqual({ status: "invalid" });
    expect(await submitApplication(db() as never, "user", { guildDiscordId: "123456", answers })).toEqual({ status: "invalid" });
    expect(await submitApplication(db() as never, "user", { guildDiscordId: "123456", character: "Mira", answers: { ...answers, role: "WIZARD" } })).toEqual({ status: "invalid" });
    expect(await submitApplication(db() as never, "user", { guildDiscordId: "123456", character: "Mira", answers }, () => false)).toEqual({ status: "gone" });
  });
  it("refuses a core that is not taking applications", async () => {
    expect(await submitApplication(db() as never, "user", { guildDiscordId: "123456", character: "Mira", answers: { ...answers, coreId: "c9" } })).toEqual({ status: "closed" });
  });
});

describe("applications list and decisions", () => {
  it("gives a non-officer only their own applications", async () => {
    const answer = await applicationsFor(db() as never, "user", "123456", null);
    expect(answer).toMatchObject({ officer: false, pending: [], recent: [] });
    expect(answer!.mine.map((a) => a.id)).toEqual(["a3"]);
    expect(answer!.mine[0]!.mine).toBe(true);
  });
  it("gives an officer the pending queue and recent decisions, a core officer only their core's", async () => {
    const all = await applicationsFor(db() as never, "boss", "123456", { all: true });
    expect(all).toMatchObject({ officer: true });
    expect(all!.pending.map((a) => a.id)).toEqual(["a1", "a2"]);
    expect(all!.recent.map((a) => a.id)).toEqual(["a3"]);
    const core = await applicationsFor(db() as never, "boss", "123456", { all: false, coreIds: ["c1"] });
    expect(core!.pending.map((a) => a.id)).toEqual(["a2"]);
  });
  it("accepts and refuses through the service, and keeps a core officer to their core", async () => {
    const database = db();
    const accepted = await decideApplication(database as never, "boss", { guildDiscordId: "123456", applicationId: "a1", decision: "accept" }, { all: true });
    expect(accepted).toMatchObject({ status: "ok", decision: "APPROVED", guildId: "g1" });
    expect(database.application.update.mock.calls[0]![0].data).toMatchObject({ status: "APPROVED", reviewedBy: "boss" });
    const refused = await decideApplication(db() as never, "boss", { guildDiscordId: "123456", applicationId: "a2", decision: "refuse" }, { all: false, coreIds: ["c1"] });
    expect(refused).toMatchObject({ status: "ok", decision: "REJECTED" });
    expect(await decideApplication(db() as never, "boss", { guildDiscordId: "123456", applicationId: "a1", decision: "accept" }, { all: false, coreIds: ["c1"] })).toEqual({ status: "forbidden" });
  });
  it("refuses a decided application, bad input, an unknown application and an unserved guild", async () => {
    expect(await decideApplication(db() as never, "boss", { guildDiscordId: "123456", applicationId: "a3", decision: "accept" }, { all: true })).toEqual({ status: "refused", message: "This application cannot be changed" });
    expect(await decideApplication(db() as never, "boss", { guildDiscordId: "123456", applicationId: "a1", decision: "maybe" }, { all: true })).toEqual({ status: "invalid" });
    expect(await decideApplication(db() as never, "boss", { guildDiscordId: "123456", applicationId: "zz", decision: "accept" }, { all: true })).toEqual({ status: "gone" });
    expect(await decideApplication(db() as never, "boss", { guildDiscordId: "123456", applicationId: "a1", decision: "accept" }, { all: true }, () => false)).toEqual({ status: "gone" });
  });
});
