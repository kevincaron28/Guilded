import { describe, expect, it, vi } from "vitest";
import type { Guild as DiscordGuild } from "discord.js";
import { clearPendingRunPosts, notePendingRunPosts, pendingPayload, PENDING_MAX_AGE_MS, replayPendingRunPosts as replay, settlePendingRunPosts, summaryFromPayload, type PendingRunPostStore } from "../src/services/pending-run-posts.js";
import type { DungeonImportSummary } from "../src/services/dungeon-import.js";

const run = (runRef: string, state = "COMPLETED") => ({ runRef, dungeonName: "Alcaz Prison", difficultyId: 1, state, valid: true, durationSec: 1500, points: 150, guildRecord: false, previousGuildBest: null, personalRecords: [], players: ["Aethyria"], deaths: 0, unlinked: [], achievements: [] }) as unknown as DungeonImportSummary["results"][number];
const summary = (results: DungeonImportSummary["results"]): DungeonImportSummary => ({ results, duplicates: 0, malformed: 0, receivedAt: new Date("2026-12-12T02:29:29Z") });

function store(rows: { id: string; guildId: string; discordId: string; dungeons: unknown; createdAt: Date }[] = []) {
  const db = {
    rows,
    pendingRunPost: {
      create: vi.fn(async ({ data }: { data: { guildId: string; discordId: string; dungeons: object } }) => { const row = { id: `p${rows.length + 1}`, ...data, createdAt: new Date() }; rows.push(row); return { id: row.id }; }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: { dungeons: object } }) => { Object.assign(rows.find(r => r.id === where.id)!, data); }),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => { const i = rows.findIndex(r => r.id === where.id); if (i >= 0) rows.splice(i, 1); }),
      deleteMany: vi.fn(async ({ where }: { where: { createdAt: { lt: Date } } }) => { const old = rows.filter(r => r.createdAt < where.createdAt.lt); for (const r of old) rows.splice(rows.indexOf(r), 1); return { count: old.length }; }),
      findMany: vi.fn(async ({ where }: { where: { createdAt: { gte: Date; lt: Date } } }) => rows.filter(r => r.createdAt >= where.createdAt.gte && r.createdAt < where.createdAt.lt).sort((a, b) => +a.createdAt - +b.createdAt))
    }
  };
  return db as typeof db & PendingRunPostStore;
}

// The next start of the bot: every row written so far is older than the new process.
const replayPendingRunPosts: typeof replay = (db, deps) => replay(db, { startedAt: new Date(Date.now() + 1000), ...deps });

describe("Run posts owed by an upload survive a restart", () => {
  it("leaves alone a row this same process wrote since it started: its follow-up posts it", async () => {
    const db = store();
    await notePendingRunPosts(db, "g1", "d1", summary([run("QG-now")]));
    const post = vi.fn(async () => true);
    expect(await replay(db, { fetchGuild: async () => ({ id: "d1" }) as DiscordGuild, post })).toBe(0);
    expect(post).not.toHaveBeenCalled();
    expect(db.rows).toHaveLength(1);
  });

  it("keeps only the runs still owed once the others were handed over", async () => {
    const db = store(), dungeons = summary([run("QG-1"), run("QG-2")]);
    const id = await notePendingRunPosts(db, "g1", "d1", dungeons);
    await settlePendingRunPosts(db, id, dungeons, ["QG-2"]);
    expect(summaryFromPayload(db.rows[0]!.dungeons)?.results.map(r => r.runRef)).toEqual(["QG-2"]);
    await settlePendingRunPosts(db, id, dungeons, []);
    expect(db.rows).toEqual([]);
  });

  it("writes nothing for an upload with no completed run to post", async () => {
    const db = store();
    expect(await notePendingRunPosts(db, "g1", "d1", summary([]))).toBeNull();
    expect(await notePendingRunPosts(db, "g1", "d1", undefined)).toBeNull();
    expect(db.pendingRunPost.create).not.toHaveBeenCalled();
  });

  it("keeps the runs as JSON and reads them back, received time included", () => {
    const payload = pendingPayload(summary([run("QG-1")]));
    const back = summaryFromPayload(JSON.parse(JSON.stringify(payload)));
    expect(back?.results[0]?.runRef).toBe("QG-1");
    expect(back?.receivedAt?.toISOString()).toBe("2026-12-12T02:29:29.000Z");
    expect(summaryFromPayload({ results: [] })).toBeNull();
    expect(summaryFromPayload("nope")).toBeNull();
  });

  it("a follow-up that ends removes its row; one cut off by a restart is posted at the next start", async () => {
    const db = store();
    const finished = await notePendingRunPosts(db, "g1", "d1", summary([run("QG-done")]));
    const cutOff = await notePendingRunPosts(db, "g1", "d1", summary([run("QG-alcaz")]));
    await clearPendingRunPosts(db, finished);
    expect(db.rows.map(r => r.id)).toEqual([cutOff]);

    const guild = { id: "d1" } as DiscordGuild;
    const post = vi.fn(async () => true);
    const posted = await replayPendingRunPosts(db, { fetchGuild: async () => guild, post });
    expect(posted).toBe(1);
    expect(post).toHaveBeenCalledWith(guild, expect.objectContaining({ results: [expect.objectContaining({ runRef: "QG-alcaz" })] }), "g1");
    expect(db.rows).toEqual([]);
    // A second start posts nothing again.
    expect(await replayPendingRunPosts(db, { fetchGuild: async () => guild, post })).toBe(0);
  });

  it("drops rows too old to post, and removes a row whose post fails so it is not retried forever", async () => {
    const now = new Date("2026-12-14T09:00:00Z");
    const payload = pendingPayload(summary([run("QG-x")]))!;
    const db = store([
      { id: "old", guildId: "g1", discordId: "d1", dungeons: payload, createdAt: new Date(now.getTime() - PENDING_MAX_AGE_MS - 1000) },
      { id: "bad", guildId: "g2", discordId: "d2", dungeons: payload, createdAt: new Date(now.getTime() - 60_000) }
    ]);
    const post = vi.fn(async () => { throw new Error("Discord down"); });
    const log = vi.fn();
    expect(await replayPendingRunPosts(db, { fetchGuild: async () => ({ id: "d2" }) as DiscordGuild, post, now, log })).toBe(0);
    expect(post).toHaveBeenCalledTimes(1);
    expect(db.rows).toEqual([]);
    expect(log.mock.calls.flat().join("\n")).toMatch(/dropped=1[\s\S]*failed/);
  });

  it("a server the bot left is skipped and its row removed", async () => {
    const db = store([{ id: "gone", guildId: "g1", discordId: "d1", dungeons: pendingPayload(summary([run("QG-y")])), createdAt: new Date() }]);
    const post = vi.fn();
    expect(await replayPendingRunPosts(db, { fetchGuild: async () => null, post })).toBe(0);
    expect(post).not.toHaveBeenCalled();
    expect(db.rows).toEqual([]);
  });
});
