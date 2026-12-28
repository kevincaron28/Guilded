/* eslint-disable @typescript-eslint/no-explicit-any -- small fakes of Discord and the database */
import { beforeEach, describe, expect, it, vi } from "vitest";

// A private core raid (docs/CORE_PRIVACY.md) is never named in the guild's announcements: not when a boss dies, not when its EP is
// approved, and its report and Warcraft Logs go to the core's own channel only (`coreOnly`, services/notify.ts).
const h = vi.hoisted(() => ({
  said: [] as string[], reports: [] as { kind: string; coreId: string | null; coreOnly: boolean }[], posted: true,
  raid: {} as any,
  report: { code: "abcdef123456", title: "Log", startTime: Date.now() - 4 * 3_600_000, endTime: Date.now() - 3_600_000, zone: null, owner: null, players: [],
    fights: [{ id: 1, name: "Lucifron", encounterID: 1, kill: true, startTime: 0, endTime: 1000 }] }
}));
vi.mock("../src/config.js", async (original) => { const real = await original<{ config: object }>(); return { ...real, config: { ...real.config, WCL_CLIENT_ID: "id", WCL_CLIENT_SECRET: "secret" } }; });
vi.mock("../src/database.js", async (original) => ({ ...await original<object>(), prisma: {
  raid: { findUnique: async () => ({ ...h.raid }), findFirst: async () => ({ ...h.raid }), findMany: async () => [{ ...h.raid }] },
  raidBoss: { findFirst: async () => ({ id: "b1", raidId: "r1", name: "Lucifron", status: "PENDING" }), update: async () => ({ id: "b1", name: "Lucifron", status: "KILLED" }), updateMany: async () => ({ count: 1 }) },
  epgpTransaction: { findMany: async () => [] }, lootAward: { findMany: async () => [] }, raidSeason: { findFirst: async () => null, findMany: async () => [] }, auditLog: { create: async () => ({}) },
  guildSettings: { findUnique: async () => ({ language: "en", wclGuildId: 1 }), findMany: async () => [{ guildId: "g", wclGuildId: 1, wclBaseUrl: null }] },
  guild: { findUnique: async () => ({ id: "g", discordId: "d" }), findFirst: async () => ({ id: "g", discordId: "d" }), findMany: async () => [] },
  raidCore: { findMany: async () => [] },
  warcraftLogsReport: { findFirst: async () => null, findUnique: async () => null, upsert: async () => ({}), updateMany: async () => ({ count: 1 }) }, character: { findMany: async () => [] }, raidAttendance: { findMany: async () => [] }
} }));
vi.mock("../src/commands/context.js", async (original) => ({ ...await original<object>(), requireGuildContext: async () => ({ guildId: "g", memberId: "m" }), guildService: { getSettings: async () => ({ language: "en" }), ensureGuild: async () => ({ id: "g" }) } }));
vi.mock("../src/services/notify.js", async (original) => ({ ...await original<object>(),
  notify: async (_g: unknown, content: any, kind = "notify") => { if (kind === "notify") h.said.push(typeof content === "string" ? content : content("en")); },
  notifyEmbed: async (_g: unknown, _embed: unknown, kind = "notify", coreId: string | null = null, _consent?: string, _card?: unknown, coreOnly = false) => {
    if (kind === "raidLog") h.reports.push({ kind, coreId, coreOnly });
    return kind !== "raidLog" || h.posted;
  } }));
vi.mock("../src/permissions.js", async (original) => ({ ...await original<object>(), hasPermission: () => true, hasCorePermission: () => true }));
vi.mock("../src/services/ep-award.js", async (original) => ({ ...await original<object>(), applyRaidEpProposal: async () => ({ created: 2, skipped: 0, total: 20, proposal: { title: h.raid.title } }) }));
vi.mock("../src/integrations/warcraftlogs.js", async (original) => ({ ...await original<object>(), createWclClient: () => ({ fetchReport: async () => h.report, fetchDetails: async () => { throw new Error("none"); }, listGuildReports: async () => [h.report] }) }));
vi.mock("../src/services/guild-scope.js", async (original) => ({ ...await original<object>(), withGuildScope: async (_db: unknown, _id: string, work: () => unknown) => work() }));

const setRaid = (over: object = {}) => { h.raid = { id: "r1", guildId: "g", title: "Secret core raid", coreId: "core", recruitingAt: null, status: "COMPLETED", isTest: false, scheduledAt: new Date(h.report.startTime), startedAt: null, endedAt: null, bosses: [], attendance: [], signups: [], ...over }; };
const open = [{ recruitingAt: new Date() }, { coreId: null }];
beforeEach(() => { h.said.length = 0; h.reports.length = 0; h.posted = true; setRaid(); });

const interaction = (sub: string, options: Record<string, string>): any => ({ guild: { id: "d", name: "G" }, member: {}, user: { id: "u" }, customId: "epaward:approve:r1",
  options: { getSubcommand: () => sub, getSubcommandGroup: () => null, getString: (key: string) => options[key] ?? null, getBoolean: () => null, getInteger: () => null },
  reply: vi.fn(async () => undefined), deferReply: vi.fn(async () => undefined), editReply: vi.fn(async () => undefined), followUp: vi.fn(async () => undefined), update: vi.fn(async () => undefined) });

describe("a private core raid in the guild's announcements", () => {
  it("is not named when a boss is marked killed; a raid the guild sees still is", async () => {
    const { executeRaid } = await import("../src/commands/raid.js");
    const kill = () => executeRaid(interaction("boss", { raid: "r1", name: "Lucifron", status: "KILLED" }));
    setRaid({ status: "ACTIVE" });
    await kill();
    expect(h.said).toEqual([]);
    for (const over of open) { setRaid({ status: "ACTIVE", ...over }); await kill(); }
    expect(h.said).toEqual(["💀 **Lucifron** killed (Secret core raid)", "💀 **Lucifron** killed (Secret core raid)"]);
  });

  it("has its report in the core's own channel only, and no EP line in its place when there is none", async () => {
    const { handleEpAwardButton } = await import("../src/commands/ep-award.js");
    h.posted = false;
    await handleEpAwardButton(interaction("", {}));
    expect(h.reports).toEqual([{ kind: "raidLog", coreId: "core", coreOnly: true }]);
    expect(h.said).toEqual([]);
    setRaid(open[0]);
    await handleEpAwardButton(interaction("", {}));
    expect(h.reports[1]).toEqual({ kind: "raidLog", coreId: "core", coreOnly: false });
    expect(h.said).toHaveLength(1);
  });

  it("has a Warcraft Logs report posted by an officer in the core's own channel only, and says when there is none", async () => {
    const { executeWcl } = await import("../src/commands/wcl.js");
    h.posted = false;
    const asked = interaction("report", { url: "abcdef123456ghij", raid: "r1" });
    await executeWcl(asked);
    expect(h.reports).toEqual([{ kind: "raidLog", coreId: "core", coreOnly: true }]);
    expect(asked.editReply.mock.calls[0][0].content).toContain("private to its core");
  });

  it("has a log the bot finds by itself in the core's own channel only", async () => {
    const { runWclDiscovery } = await import("../src/services/wcl-check.js");
    const { prisma } = await import("../src/database.js");
    const discord: any = { guilds: { fetch: async () => ({ id: "d", name: "G" }) } };
    expect(await runWclDiscovery(discord, prisma as never)).toBe(1);
    expect(h.reports).toEqual([{ kind: "raidLog", coreId: "core", coreOnly: true }]);
    setRaid(open[1]);
    await runWclDiscovery(discord, prisma as never);
    expect(h.reports[1]).toEqual({ kind: "raidLog", coreId: null, coreOnly: false });
  });
});
