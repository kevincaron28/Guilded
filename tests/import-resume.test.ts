import { describe, expect, it, vi } from "vitest";
import { autoApplyMark, RESUME_MAX_AGE_MS, resumeWaitingImports, type WaitingImport } from "../src/services/import-resume.js";
import { compactPayload, createAddonImportService } from "../src/services/addon-import.js";

// 28 December 2026: an upload is answered before it is applied. One a restart left PREVIEWED used to stay so until the same file came
// back, and its runs, points and cards with it. The next start applies it, but only what the bot applies by itself.
const now = new Date("2026-12-28T12:00:00Z"), startedAt = new Date(now.getTime() - 30_000);
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
interface Row { id: string; guildId: string; createdBy: string; pairedMemberId: string | null; status: string; createdAt: Date; payload: Record<string, unknown>; guild: { discordId: string } }
const upload = (id: string, minutes: number, autoApply: string | null, over: Partial<Row> = {}): Row => ({ id, guildId: "g", createdBy: "u1", pairedMemberId: "m1", status: "PREVIEWED", createdAt: ago(minutes),
  payload: autoApply ? { autoApply } : {}, guild: { discordId: "d" }, ...over });

type Where = { [key: string]: unknown; OR?: Where[] };
const matches = (row: Row, where: Where): boolean => Object.entries(where).every(([key, wanted]) => {
  if (key === "OR") return (wanted as Where[]).some((branch) => matches(row, branch));
  if (key === "payload") return row.payload["autoApply"] === (wanted as { equals: string }).equals;
  const value = row[key as keyof Row];
  if (key === "createdAt") { const c = wanted as { gte?: Date; lt?: Date; gt?: Date }; const at = value as Date; return (!c.gte || at >= c.gte) && (!c.lt || at < c.lt) && (!c.gt || at > c.gt); }
  return value === wanted;
});
function setup(rows: Row[], mayApply: (row: WaitingImport) => boolean = () => true) {
  const applied: string[] = [], posted: string[] = [];
  let running = 0, most = 0;
  const db = { addonImport: {
    findMany: async ({ where }: { where: Where }) => rows.filter((row) => matches(row, where)),
    findFirst: async ({ where }: { where: Where }) => rows.find((row) => matches(row, where)) ?? null,
    updateMany: async ({ where, data }: { where: Where; data: Partial<Row> }) => { const hits = rows.filter((row) => matches(row, where)); hits.forEach((row) => Object.assign(row, data)); return { count: hits.length }; }
  } };
  const go = () => resumeWaitingImports(db as never, { now, startedAt, mayApply: async (row) => mayApply(row),
    apply: async (row) => { most = Math.max(most, ++running); await new Promise((resolve) => setTimeout(resolve, 1)); running--; applied.push(row.id); Object.assign(rows.find((r) => r.id === row.id)!, { status: "APPLIED" }); },
    postRuns: async (_row, results) => { posted.push(...results.map((run) => run.runRef)); } });
  return { go, applied, posted, most: () => most };
}

describe("uploads a restart left waiting", () => {
  it("are applied at the next start, oldest first and one at a time", async () => {
    const s = setup([upload("b", 5, "officer", { pairedMemberId: "m2" }), upload("a", 9, "member"), upload("c", 2, "member", { pairedMemberId: "m3" })]);
    expect(await s.go()).toEqual({ applied: 3, replaced: 0, left: 0 });
    expect(s.applied).toEqual(["a", "b", "c"]);
    expect(s.most()).toBe(1);
    expect(await s.go()).toEqual({ applied: 0, replaced: 0, left: 0 });
  });

  it("never touches an import that waits for a person, one that is too old, or one this process is already handling", async () => {
    const s = setup([upload("human", 5, null), upload("old", RESUME_MAX_AGE_MS / 60_000 + 1, "member", { pairedMemberId: "m2" }), upload("live", 0, "member", { pairedMemberId: "m3" })]);
    expect(await s.go()).toEqual({ applied: 0, replaced: 0, left: 0 });
  });

  it("leaves one the bot would not apply by itself any more (automatic imports switched off, the sender left)", async () => {
    const rows = [upload("off", 5, "officer")];
    const s = setup(rows, () => false);
    expect(await s.go()).toEqual({ applied: 0, replaced: 0, left: 1 });
    expect(rows[0]!.status).toBe("PREVIEWED");
  });

  it("follows the lane's rule: a newer whole upload of the same person replaces a waiting one, a later part of a split one is kept", async () => {
    const rows = [upload("first", 9, "member"), upload("part", 8, "member-part"), upload("newer", 5, "member"), upload("other", 7, "member", { pairedMemberId: "m2" }), upload("others-newer", 6, "member", { pairedMemberId: "m2", status: "APPLIED" })];
    const s = setup(rows);
    expect(await s.go()).toEqual({ applied: 2, replaced: 2, left: 0 });
    expect(s.applied).toEqual(["part", "newer"]);
    expect(rows.filter((row) => row.status === "SUPERSEDED").map((row) => row.id)).toEqual(["first", "other"]);
  });

  it("still posts the cards of runs a replaced upload had stored already, unless they are too old to be news", async () => {
    const early = (runRef: string) => ({ autoApply: "member", earlyDungeonResults: [{ runRef }] });
    const s = setup([upload("fresh", 9, "member", { payload: early("QG-fresh") }), upload("newer", 5, "member"),
      upload("stale", 7 * 60, "member", { pairedMemberId: "m2", payload: early("QG-stale") }), upload("newer2", 5, "member", { pairedMemberId: "m2" })]);
    await s.go();
    expect(s.posted).toEqual(["QG-fresh"]);
  });

  it("goes on when one of them fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const s = setup([upload("bad", 9, "member"), upload("good", 5, "member", { pairedMemberId: "m2" })], (row) => { if (row.id === "bad") throw new Error("Discord down"); return true; });
    expect((await s.go()).applied).toBe(1);
    expect(s.applied).toEqual(["good"]);
  });
});

describe("the mark that says the bot applies an upload by itself", () => {
  it("comes from the bot alone, never from the uploaded file, and stays on the compacted row", async () => {
    const created: { payload: Record<string, unknown> }[] = [];
    const service = createAddonImportService({ addonImport: { create: async ({ data }: { data: { payload: Record<string, unknown> } }) => { created.push(data); return data; } } } as never);
    const snapshot = service.parse({ source: "Guilded", exportedAt: "2026-12-28T10:00:00Z", autoApply: "member" });
    await service.record("g", snapshot, "c1", "officer");
    await service.record("g", snapshot, "c2", "u1", "m1", autoApplyMark(false, true));
    expect(created.map((row) => row.payload["autoApply"])).toEqual([undefined, "member-part"]);
    expect(service.parse(created[1]!.payload)).toEqual(expect.not.objectContaining({ autoApply: expect.anything() }));
    expect(compactPayload(created[1]!.payload)).toMatchObject({ compacted: true, autoApply: "member-part" });
    expect(autoApplyMark(true, false)).toBe("officer");
  });
});
