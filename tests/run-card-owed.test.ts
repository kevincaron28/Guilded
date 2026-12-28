import { beforeEach, describe, expect, it, vi } from "vitest";

// 28 December 2026: a small failure after a run was stored (an audit row, a loot lookup, a post that could not be saved) or a restart
// during the apply used to cost its Discord card. The card is owed (PendingRunPost) until it is handed over as a saved job.
const m = vi.hoisted(() => ({
  rows: [] as { id: string; dungeons?: { results: { runRef: string }[] } }[], auditFails: false,
  followUp: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => undefined),
  apply: vi.fn(async () => ({ epgpTransactions: [], readinessSnapshots: [], discovery: { discovered: 0 }, held: { rows: [] }, voided: 0, rejected: [],
    dungeons: { duplicates: 0, malformed: 0, results: ["QG-1", "QG-2"].map((runRef) => ({ runRef, valid: true, state: "COMPLETED", durationSec: 1500, players: ["Kev"], inGuildPlayers: ["Kev"], unlinked: [], achievements: [], personalRecords: [] })) } })),
  enqueue: vi.fn(async (): Promise<unknown> => { throw new Error("database hiccup"); })
}));
vi.mock("../src/database.js", () => ({ prisma: { pendingRunPost: {
  create: async ({ data }: { data: { dungeons: { results: { runRef: string }[] } } }) => { const row = { id: `p${m.rows.length + 1}`, dungeons: data.dungeons }; m.rows.push(row); return row; },
  update: async ({ where, data }: { where: { id: string }; data: { dungeons: { results: { runRef: string }[] } } }) => Object.assign(m.rows.find((r) => r.id === where.id)!, data),
  delete: async ({ where }: { where: { id: string } }) => { m.rows.splice(m.rows.findIndex((r) => r.id === where.id), 1); }
} } }));
vi.mock("../src/config.js", () => ({ config: { COMPANION_API_PORT: 0, COMPANION_API_HOST: "127.0.0.1" } }));
vi.mock("../src/services/import-followup.js", () => ({ followUpImport: m.followUp }));
vi.mock("../src/services/addon-import.js", async (original) => ({ ...await original<object>(), createAddonImportService: () => ({ apply: m.apply }) }));
vi.mock("../src/services/audit.js", async (original) => ({ ...await original<object>(),
  createAuditService: () => ({ record: async () => { if (m.auditFails) throw Object.assign(new Error("pool"), { code: "P2024" }); } }) }));
vi.mock("../src/services/guild.js", async (original) => ({ ...await original<object>(),
  createGuildService: () => ({ ensureGuild: async () => ({ id: "g" }), getSettings: async () => ({ dungeonChannelId: "c", language: "en" }) }) }));
vi.mock("../src/services/discord-jobs.js", async (original) => ({ ...await original<object>(), enqueueDiscordJob: m.enqueue }));

import { autoApplyImportWith, backgroundRunning, drainBackground, startApplyLane } from "../src/companion-api.js";
import { notifyDungeon } from "../src/services/notify.js";
import { EmbedBuilder } from "discord.js";

const input = { guildId: "g", discordId: "d", importId: "i", createdBy: "u", since: new Date(), retried: false, client: { guilds: { fetch: async () => ({ id: "d" }) } } as never };
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
beforeEach(() => { m.rows.length = 0; m.auditFails = false; m.followUp.mockReset(); m.followUp.mockResolvedValue(undefined); });

/** The follow-up as import-followup.ts runs it: the cards are tried, what is still owed is told, then the rest happens. */
const followUp = (owed: string[], after: () => void = () => undefined) => async (...args: unknown[]) => { await (args[3] as { onRunPosts: (refs: string[]) => Promise<void> }).onRunPosts(owed); after(); return undefined; };

describe("the run cards an applied upload owes", () => {
  it("a normal apply runs the follow-up and clears the owed post", async () => {
    await autoApplyImportWith(input); await settle();
    expect(m.followUp).toHaveBeenCalledTimes(1); expect(m.rows).toEqual([]);
  });
  it("an audit row that cannot be written after the commit does not lose the card", async () => {
    m.auditFails = true; vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await autoApplyImportWith(input).catch(() => undefined); await settle();
    expect(m.followUp).toHaveBeenCalledTimes(1);
  });
  it("a follow-up that fails before the card was posted keeps the owed post", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    m.followUp.mockRejectedValue(new Error("lootAward.findMany failed"));
    await autoApplyImportWith(input); await settle();
    expect(m.rows).toHaveLength(1);
  });
  it("a follow-up that fails after the cards were handed over owes nothing: no card is repeated at the next start", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    m.followUp.mockImplementation(followUp([], () => { throw new Error("calendar down"); }));
    await autoApplyImportWith(input); await settle();
    expect(m.rows).toEqual([]);
  });
  it("only the run whose card could not be handed over stays owed", async () => {
    m.followUp.mockImplementation(followUp(["QG-2"]));
    await autoApplyImportWith(input); await settle();
    expect(m.rows.map((row) => row.dungeons?.results.map((run) => run.runRef))).toEqual([["QG-2"]]);
  });
  it("notifyDungeon never throws, and says when a post could not even be saved", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const lost = vi.fn();
    await expect(notifyDungeon({ id: "d", name: "x" } as never, () => ({ embed: new EmbedBuilder().setDescription("x") }), lost)).resolves.toBe(false);
    expect(lost).toHaveBeenCalledTimes(1);
  });
  it("a saved post is handed over even when its delivery fails (the job retries on its own)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.enqueue.mockResolvedValueOnce({ id: "job" } as never); // the delivery then fails: this fake has no discordJob table
    const lost = vi.fn();
    await expect(notifyDungeon({ id: "d", name: "x" } as never, () => ({ embed: new EmbedBuilder().setDescription("x") }), lost)).resolves.toBe(false);
    expect(lost).not.toHaveBeenCalled();
  });
});

describe("the shutdown drain", () => {
  it("waits for an apply that is still running after its upload was answered, and for the one queued behind it", async () => {
    const done: number[] = [];
    const run = async (job: number) => { await new Promise((resolve) => setTimeout(resolve, 60)); done.push(job); return true; };
    void startApplyLane("g:u", 1, run, () => undefined);
    expect(startApplyLane("g:u", 2, run, () => undefined)).toBeNull();
    expect(backgroundRunning()).toBeGreaterThan(0);
    expect(await drainBackground(1_000)).toBe(true);
    expect(done).toEqual([1, 2]);
  });
});
