import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createProfileEngine } from "../companion/profile-engine.mjs";
import { LEFT_CHECK_MS, LEFT_UNSURE_MS } from "../companion/left-server.mjs";
import { autoOpenDecision, mainStatus, problemHelp } from "../companion/main-status.mjs";
import { companionProblems, problemReport } from "../companion/problems.mjs";
import { CONFIRM_MS } from "../src/services/bot-left-server.js";

const require = createRequire(import.meta.url);
const fr = require("../companion-app/locales/fr.json") as Record<string, string>;
const identity = require("../companion-app/link-identity.cjs");
const catalog = require("../companion-app/i18n.cjs");

interface View {
  running: boolean; syncPhase: string; retryAt: string | null; uploadError: string | null; standingsError: string | null; pendingUpload: boolean; standingsMode: string | null;
  leftServer: { server: string; since: string } | null; profiles: { id: string; leftServer: string | null }[];
}
type Mode = "ok" | "left" | "busy" | "limited" | "gone-without-code" | "signed-out";
const roots: string[] = [];
const engines: { stop: () => Promise<unknown> }[] = [];
afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.stop()));
  vi.unstubAllGlobals(); vi.restoreAllMocks();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

/** The real engine for one or two servers, and a pretend bot that answers each server by its mode. */
function world(ids: string[], modes: Record<string, Mode>) {
  const root = mkdtempSync(join(tmpdir(), "qg-left-"));
  roots.push(root);
  const asked: Record<string, { upload: number; standings: number; check: number }> = {};
  const sent: string[] = [];
  const counts = (id: string) => (asked[id] ??= { upload: 0, standings: 0, check: 0 });
  vi.stubGlobal("fetch", vi.fn(async (input: unknown, options: { body?: string; headers?: Record<string, string> } = {}) => {
    const url = new URL(String(input));
    const upload = url.pathname.endsWith("/addon-imports");
    const body = upload ? JSON.parse(String(options.body)) as { guildDiscordId: string; export: { mark: string } } : null;
    const id = body?.guildDiscordId ?? url.searchParams.get("guild")!;
    counts(id)[upload ? "upload" : url.pathname.endsWith("/standings") ? "standings" : "check"]++;
    switch (modes[id]) {
      case "left":
        expect(options.headers?.["x-companion-left-server"]).toBe("1");
        return Response.json({ error: "Guilded is no longer in the Discord server Night Watch.", code: "bot-not-in-server", server: "Night Watch" }, { status: 410 });
      case "busy": return Response.json({ error: "busy" }, { status: 503, headers: { "retry-after": "30" } });
      case "limited": return Response.json({ error: "Too many" }, { status: 429, headers: { "retry-after": "60" } });
      case "gone-without-code": return Response.json({ error: "Gone" }, { status: 410 });
      case "signed-out": return Response.json({ error: "Pair this companion with /character link." }, { status: 401 });
    }
    if (upload) { sent.push(`${id}:${body!.export.mark}`); return Response.json({ importId: "i", transactionCount: 0, status: "APPLIED", autoApplied: { epgp: 0, discovered: 0 }, protocolVersion: 2 }); }
    return url.pathname.endsWith("/standings") ? Response.json({ protocolVersion: 2, updatedAt: "2027-01-01T00:00:00.000Z", baseGp: 0, standings: [] }) : Response.json({ offers: [] });
  }));
  const files: Record<string, string> = {};
  const save = (id: string, mark: string) => writeFileSync(files[id]!, JSON.stringify({ source: "Guilded", exportedAt: "2027-01-01T00:00:00Z", gameEdition: "forever", wowGuild: "Night Watch", mark, character: { name: "Test One", realm: "R" }, alts: [], epgpTransactions: [], dungeonRuns: [] }));
  const profiles = Object.fromEntries(ids.map((id) => {
    const folder = join(root, id, "WTF", "Account", "ACC", "SavedVariables");
    mkdirSync(folder, { recursive: true });
    mkdirSync(join(root, id, "Interface", "AddOns", "Guilded"), { recursive: true });
    files[id] = join(folder, "Guilded.json");
    save(id, "first");
    return [id, { profileName: id, watchFile: files[id], realm: "R", uploadUrl: "https://bot.test/api/v1/addon-imports", guildDiscordId: id, companionCredential: id.padEnd(43, "x"), syncEnabled: true,
      standingsFile: join(root, id, "Interface", "AddOns", "Guilded", "Standings.lua") }];
  }));
  const config = { ...profiles[ids[0]!], profiles, activeProfile: ids[0] } as Record<string, unknown>;
  const logs: string[] = [];
  const engine = createProfileEngine(config, { onLog: (entry: { level: string; message: string }) => logs.push(`${entry.level}: ${entry.message}`) });
  engines.push(engine);
  return { engine, config, counts, sent, save, logs, state: () => engine.state() as unknown as View, problems: () => companionProblems({ config, state: engine.state(), version: "10.5.0" }) };
}
const settle = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms));

describe("the bot is no longer in this server", () => {
  it("stops uploading, keeps everything, and sends it all when the bot is back", async () => {
    const modes: Record<string, Mode> = { "1": "left" };
    const w = world(["1"], modes);
    const before = JSON.stringify(w.config);
    await w.engine.start();
    await vi.waitFor(() => expect(w.state().leftServer?.server).toBe("Night Watch"));
    await settle();
    // The start's standings request was told so: no upload went out at all, and no retry is planned.
    expect(w.counts("1")).toEqual({ upload: 0, standings: 1, check: 0 });
    expect(w.state()).toMatchObject({ retryAt: null, uploadError: null, standingsError: null, pendingUpload: false, standingsMode: null, running: true });
    expect(w.logs.filter((line) => line.includes("no longer in the Discord server Night Watch"))).toHaveLength(1);
    expect(w.problems()).toEqual([{ id: "bot-left-server", data: { server: "Night Watch", other: false } }]);
    expect(JSON.stringify(w.config)).toBe(before);

    // Sync now asks once, with the small request.
    w.engine.uploadNow();
    await vi.waitFor(() => expect(w.counts("1").check).toBe(1));
    await settle();
    expect(w.counts("1").upload).toBe(0);

    modes["1"] = "ok";
    w.save("1", "played-meanwhile");
    w.engine.uploadNow();
    await vi.waitFor(() => expect(w.sent).toContain("1:played-meanwhile"), { timeout: 4000 });
    await vi.waitFor(() => expect(w.state().syncPhase).toBe("synced"));
    expect(w.state().leftServer).toBeNull();
    expect(w.state().standingsMode).toBe("interval");
    expect(w.problems()).toEqual([]);
    expect(w.logs.some((line) => line.startsWith("ok: Guilded is back in the Discord server Night Watch."))).toBe(true);
  });

  it("notices it at an upload too, and plans one rare check", async () => {
    const modes: Record<string, Mode> = { "1": "ok" };
    const w = world(["1"], modes);
    await w.engine.start();
    await vi.waitFor(() => expect(w.state().syncPhase).toBe("synced"));
    const timers = vi.spyOn(globalThis, "setTimeout");
    modes["1"] = "left";
    w.engine.uploadNow();
    await vi.waitFor(() => expect(w.state().leftServer).toBeTruthy());
    const waits = timers.mock.calls.map((call) => Number(call[1])).filter((ms) => ms > 60_000);
    expect(waits.length).toBeGreaterThan(0);
    for (const ms of waits) {
      expect(ms).toBeGreaterThanOrEqual(LEFT_CHECK_MS * 0.9);
      expect(ms).toBeLessThanOrEqual(LEFT_CHECK_MS * 1.1);
    }
  });

  it("keeps the message through an outage and asks again sooner, after the bot can be sure again", async () => {
    expect(LEFT_UNSURE_MS * 0.9).toBeGreaterThan(CONFIRM_MS);
    const modes: Record<string, Mode> = { "1": "left" };
    const w = world(["1"], modes);
    await w.engine.start();
    await vi.waitFor(() => expect(w.state().leftServer).toBeTruthy());
    modes["1"] = "busy";
    w.engine.uploadNow();
    await vi.waitFor(() => expect(w.counts("1").check).toBe(1));
    await settle();
    expect(w.state().leftServer?.server).toBe("Night Watch");
    expect(w.counts("1").upload).toBe(0);
  });

  it("shows a lost sign-in as one once the bot answers again", async () => {
    const modes: Record<string, Mode> = { "1": "left" };
    const w = world(["1"], modes);
    await w.engine.start();
    await vi.waitFor(() => expect(w.state().leftServer).toBeTruthy());
    modes["1"] = "signed-out";
    w.engine.uploadNow();
    await vi.waitFor(() => expect(w.problems().map((problem) => problem.id)).toEqual(["sign-in-expired"]));
  });

  it.each(["busy", "limited", "gone-without-code"] as Mode[])("never says so for another answer (%s)", async (mode) => {
    const w = world(["1"], { "1": mode });
    await w.engine.start();
    await vi.waitFor(() => expect(w.state().uploadError).toBeTruthy());
    expect(w.state().leftServer).toBeNull();
    expect(w.problems().map((problem) => problem.id)).not.toContain("bot-left-server");
  });

  it("leaves the member's other servers alone", async () => {
    const w = world(["1", "2"], { "1": "ok", "2": "left" });
    await w.engine.start();
    await vi.waitFor(() => expect(w.state().syncPhase).toBe("synced"));
    await vi.waitFor(() => expect(w.state().profiles.find((profile) => profile.id === "2")?.leftServer).toBe("Night Watch"));
    w.save("1", "again");
    w.engine.uploadNow();
    await vi.waitFor(() => expect(w.sent).toContain("1:again"), { timeout: 4000 });
    expect(w.problems()).toEqual([{ id: "bot-left-server", data: { server: "Night Watch", other: true } }]);
    const status = mainStatus({ config: w.config, state: w.state(), problems: w.problems() });
    expect(status.lines.find((line) => line.id === "sync")?.tone).toBe("ok");
    expect(status.needsYou?.detail?.[0]).toContain("Your other servers keep syncing");
  });
});

describe("what the window says", () => {
  const config: Record<string, unknown> = { companionCredential: "x".repeat(43), watchFile: "C:\\WoW\\_forever_\\WTF\\Account\\A\\SavedVariables\\Guilded.lua" };
  const state = { running: true, leftServer: { server: "Night Watch", since: "2027-01-01T12:00:00Z" } };
  const problems = companionProblems({ config, state });
  const status = mainStatus({ config, state, problems });

  it("names the server, pauses the sync line in amber and offers one check, in both languages", () => {
    expect(status.needsYou).toMatchObject({ id: "bot-left-server", tone: "warn", text: ["Guilded is no longer in the Discord server {0}.", "Night Watch"], buttons: [] });
    const sync = status.lines.find((line) => line.id === "sync")!;
    expect(sync).toMatchObject({ tone: "warn", button: { action: "check-server", label: "Check again" } });
    expect(readFileSync("companion-app/renderer/main.js", "utf8")).toContain("case 'check-server':");
    for (const key of [status.needsYou!.text[0], status.needsYou!.detail![0], sync.text[0], sync.detail![0], "Check again"]) expect(fr[key as string], String(key)).toBeTypeOf("string");
    expect(problemHelp(problems[0]!).title).toEqual(["Guilded is no longer in the Discord server {0}.", "Night Watch"]);
    expect(catalog.message("fr", "Guilded is no longer in the Discord server Night Watch.")).toBe("Guilded n’est plus dans le serveur Discord Night Watch.");
    expect(catalog.message("fr", "Guilded is back in the Discord server Night Watch. Syncing again.")).toContain("de retour dans le serveur Discord Night Watch.");
  });

  it("opens the window once, not at every start, and never turns the tray red", () => {
    expect(autoOpenDecision({ key: "", openedAt: 0 }, status, { checked: true, now: 1_000 }).open).toBe(true);
    const seen = mainStatus({ config: { ...config, leftServerShown: "Night Watch" }, state, problems });
    expect(seen.needsYou?.id).toBe("bot-left-server");
    expect(autoOpenDecision({ key: "", openedAt: 0 }, seen, { checked: true, now: 1_000 }).open).toBe(false);
    expect(readFileSync("companion-app/main.cjs", "utf8")).toContain("config.leftServerShown = away");
    expect(identity.memberProblems(problems)).toEqual([]);
    expect(identity.companionHealth({ state })).toEqual({ level: "setup", text: "Guilded is no longer in the Discord server Night Watch." });
  });

  it("never hides an update, and keeps the server's name out of a support report", () => {
    const update = mainStatus({ config: { ...config, autoUpdate: false }, state, problems, update: { version: "10.6.0" } });
    expect(update.needsYou?.id).toBe("companion-update");
    const report = problemReport({ problems, config, state });
    expect(report.text).toContain("bot-left-server");
    expect(report.text).not.toContain("Night Watch");
  });
});
