// Client audit 2 Dec 2026, finding 1: a refused part of a split upload was shown as "synced" and its full dungeon runs were marked as sent,
// so the next upload left them out for good (the bot listed their ids as held from a guildmate's thinner copy). These tests run the real
// engine against a stubbed bot and check the status and what the NEXT upload carries.
import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine } from "../companion/engine.mjs";

const dirs: string[] = [];
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

// Full runs (a diagnostic): pruned on the bot's receipt only once this companion has itself sent them (delta.mjs isFullRun).
function writeRuns(file: string, from: number, to: number) {
  const runs = Array.from({ length: to - from }, (_, k) => { const i = from + k; return `["r${i}"] = { id = "r${i}", state = "COMPLETED", instanceId = 33, name = "Dungeon", difficultyId = 1, endedAt = ${1_700_000_000 + i}, diagnostic = "d" },`; }).join("\n");
  writeFileSync(file, `GuildedDB = { version = 3, epgp = { Kev = { ledger = { { id = "first", epAmount = 5, gpAmount = 0, type = "EP_AWARD", reason = "Raid", at = "2026-10-28T00:00:00Z", by = "Kev" } } } }, dungeon = { runs = {\n${runs}\n} } }`);
}
function savedFile(count: number) {
  const root = mkdtempSync(join(tmpdir(), "qg-part-results-")); dirs.push(root);
  const folder = join(root, "WTF", "Account", "ACC", "SavedVariables");
  mkdirSync(folder, { recursive: true });
  mkdirSync(join(root, "Interface", "AddOns", "Guilded"), { recursive: true });
  const file = join(folder, "Guilded.lua");
  writeRuns(file, 0, count);
  return file;
}

type Body = { export: { dungeonRuns?: Array<{ id: string }>; epgpTransactions?: unknown[] } };
type Answer = (body: Body, part: string | null) => Response;

/** The engine against a bot whose upload answers come from `answer`; the standings say the bot holds every run id (a guildmate's copy). */
async function harness(file: string, held: () => string[]) {
  const bodies: Body[] = [];
  const partHeaders: (string | null)[] = [];
  let answer: Answer = () => Response.json({});
  vi.stubGlobal("fetch", vi.fn(async (url: URL | string, options: { body?: string; headers?: Record<string, string> }) => {
    if (!String(url).includes("addon-imports")) return Response.json({ protocolVersion: 2, updatedAt: "x", baseGp: 0, standings: [], personal: { acceptedRunRefs: held() } });
    const body = JSON.parse(String(options.body)) as Body;
    const part = options.headers?.["x-companion-part"] ?? null;
    bodies.push(body);
    partHeaders.push(part);
    return answer(body, part);
  }));
  const logs: { level: string; message: string }[] = [];
  const engine = createEngine({ watchFile: file, realm: "R", uploadUrl: "https://bot.test/api/v1/addon-imports", guildDiscordId: "1", companionCredential: "x".repeat(43), liveStandings: false }, { onLog: (entry: { level: string; message: string }) => logs.push(entry) });
  await engine.start();
  // One upload: its requests begin with the roster and ledger part (the only one with the ledger).
  const upload = async (next: Answer) => {
    answer = next;
    const before = bodies.length;
    engine.uploadNow();
    await vi.waitFor(() => expect(bodies.length).toBeGreaterThan(before), { timeout: 5000 });
    await vi.waitFor(() => expect(engine.state().pendingUpload).toBe(false), { timeout: 5000 });
    const rounds = bodies.slice(before);
    const start = rounds.map((b) => Boolean(b.export.epgpTransactions)).lastIndexOf(true);
    const mine = rounds.slice(Math.max(0, start));
    return { requests: mine, runs: mine.flatMap((b) => (b.export.dungeonRuns ?? []).map((run) => run.id)), state: engine.state() };
  };
  return { engine, upload, logs, partHeaders };
}

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, k) => `r${from + k}`);
const applied = (extra: Record<string, unknown> = {}) => Response.json({ transactionCount: 1, importId: "i", autoApplied: { epgp: 1, discovered: 0 }, ...extra }, { status: 201 });
const accepted = (body: Body) => ({ part: { accepted: true, received: body.export.dungeonRuns?.length ? { dungeonRuns: body.export.dungeonRuns.length } : {} } });

describe("a refused part of a split upload", () => {
  it("audit reproduction (older bot): run parts refused with 413 are not 'synced' and the next upload carries every run again", async () => {
    const file = savedFile(1000);
    const { engine, upload, logs } = await harness(file, () => range(0, 1000));
    const refuseRuns: Answer = (body) => body.export.epgpTransactions ? applied() : Response.json({ error: "too large" }, { status: 413 });
    const first = await upload(refuseRuns);
    expect(first.runs).toHaveLength(1000);
    expect(first.state.syncPhase).toBe("needs-attention");
    expect(first.state.lastUpload?.message).toContain("1000 dungeonRuns not accepted by the bot (too large)");
    expect(first.state.syncEvidence.acceptedAt).toBeUndefined();
    // Before the fix: 0 runs and "1000 entries the bot already has were not sent again".
    const second = await upload(refuseRuns);
    expect(second.runs).toHaveLength(1000);
    expect(logs.some((l) => /1000 entries the bot already has/.test(l.message))).toBe(false);
    await engine.stop();
  });

  it("a part the bot accepts and one it refuses (per-part answers): only the refused part's runs are sent again", async () => {
    const file = savedFile(1000);
    let ids = range(0, 1000);
    const { engine, upload, partHeaders } = await harness(file, () => ids);
    const allOk: Answer = (body) => applied(accepted(body));
    const first = await upload(allOk);
    expect(first.runs).toHaveLength(1000);
    expect(first.state.syncPhase).toBe("synced");
    // Each request of a split upload says which part it is.
    expect(partHeaders.slice(-first.requests.length)).toEqual(first.requests.map((_, i) => `${i + 1}/${first.requests.length}`));

    // 500 new full runs; the bot (a guildmate's copy) lists them all as held. The part with r1000..r1399 fails to apply.
    writeRuns(file, 0, 1500);
    ids = range(0, 1500);
    const second = await upload((body) => body.export.dungeonRuns?.some((run) => run.id === "r1000")
      ? applied({ autoApplied: null, applyError: "Run storage failed", part: { accepted: false, received: { dungeonRuns: 400 }, reason: "Run storage failed" } })
      : applied(accepted(body)));
    expect(second.runs.sort()).toEqual(range(1000, 1500).sort());
    expect(second.state.syncPhase).toBe("needs-attention");
    expect(second.state.lastUpload?.message).toContain("400 dungeonRuns not accepted by the bot (Run storage failed)");

    const third = await upload(allOk);
    expect(third.runs.sort()).toEqual(range(1000, 1400).sort());
    expect(third.state.syncPhase).toBe("synced");
    await engine.stop();
  });

  it("an older bot is all-or-nothing: one refused part keeps every run of the upload for the next one", async () => {
    const file = savedFile(1000);
    let ids = range(0, 1000);
    const { engine, upload } = await harness(file, () => ids);
    await upload(() => applied());
    writeRuns(file, 0, 1500);
    ids = range(0, 1500);
    const second = await upload((body) => body.export.dungeonRuns?.some((run) => run.id === "r1000") ? Response.json({ error: "too large" }, { status: 413 }) : applied());
    expect(second.runs).toHaveLength(500);
    expect(second.state.syncPhase).toBe("needs-attention");
    const third = await upload(() => applied());
    expect(third.runs.sort()).toEqual(range(1000, 1500).sort());
    await engine.stop();
  });

  it("a busy bot (503) on a run part shows a retry, not 'synced'", async () => {
    const file = savedFile(1000);
    const { engine, upload } = await harness(file, () => []);
    const result = await upload((body) => body.export.epgpTransactions ? applied(accepted(body)) : Response.json({ error: "busy" }, { status: 503 }));
    expect(result.state.syncPhase).toBe("retry");
    expect(result.state.retryAt).toBeTruthy();
    await engine.stop();
  });
});
