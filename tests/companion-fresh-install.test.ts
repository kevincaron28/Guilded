// A first-time member installs the companion and never signs in (zero-setup, docs/ZERO_SETUP_COMPANION.md).
// Reported 5 December 2026: the window sat on "Setting this PC up…" until the member signed in with Discord and
// Battle.net. The companion must be ready as soon as it has its device key, say the next step when it waits on
// the game, and give every network wait a deadline with a reason and Try again. These tests run the real
// main.cjs setup code (zeroSetupStep, runZeroSetup) against a fake bot, and the real window model.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as deviceSync from "../companion/device-sync.mjs";
import { mainStatus } from "../companion/main-status.mjs";
import { isOtherEditionFolder } from "../companion/wow-folder.mjs";

const require = createRequire(import.meta.url);
const fr: Record<string, string> = require("../companion-app/locales/fr.json");
const mainUrl = new URL("../companion-app/main.cjs", import.meta.url);
const KEY = "k".repeat(43);
const SAVED = "D:\\Games\\World of Warcraft\\_forever_\\WTF\\Account\\ONE\\SavedVariables\\Guilded.lua";

const folders: string[] = [];
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }); });

type Detected = { path: string; exists: boolean; game: string; account: string; modifiedMs: number; hasDatabase: boolean };
type Register = (config: Record<string, unknown>) => Promise<{ ok: boolean; deviceSecret?: string; unsupported?: boolean; message?: string }>;

/** main.cjs with Electron and the drive search replaced; the bot's /api/v1/device/register is `register`. */
function freshInstall({ detected = [], register, deadlineMs }: { detected?: Detected[]; register: Register; deadlineMs?: number }) {
  const userData = mkdtempSync(path.join(tmpdir(), "guilded-fresh-"));
  folders.push(userData);
  const handlers = new Map<string, (...args: unknown[]) => unknown>();
  const frame = { url: new URL("../companion-app/renderer/main.html", import.meta.url).href };
  const contents = { mainFrame: frame, send: vi.fn() };
  const engine = { configure: vi.fn(async () => true), uploadNow: vi.fn(), resume: vi.fn(async () => {}), state: () => ({}) };
  const storeConfig = { write: vi.fn(async () => {}), status: () => ({}) };
  const registerDevice = vi.fn(register);
  const engineModules = {
    isOtherEditionFolder,
    HOSTED_UPLOAD_URL: "https://example.test/api/v1/addon-imports",
    deviceSync: { ...deviceSync, registerDevice, ...(deadlineMs ? { withZeroSetupDeadline: (work: Promise<unknown>) => deviceSync.withZeroSetupDeadline(work, deadlineMs) } : {}) }
  };
  const timers: number[] = [];
  const states: Record<string, unknown>[] = [];
  const hooks: { setup?: (...args: unknown[]) => void; config?: () => Record<string, unknown>; run?: () => void; signIn?: () => unknown } = {};
  const appRequire = createRequire(mainUrl);
  runInNewContext(readFileSync(mainUrl, "utf8") + `
hooks.setup = (c, w, e, m, s, seen) => { config = c; win = { webContents: w }; engine = e; engineModules = m; storeConfig = s; refreshSavedFile = async () => {};
  onState = (raw) => seen.push({ ...raw, zeroSetupFailures, zeroSetup: zeroSetupInfo }); };
hooks.config = () => config;
hooks.run = () => runZeroSetup();
hooks.signIn = () => signIn;`, {
    hooks,
    // The next try is planned, not run: the test reads its delay.
    setTimeout: (_fn: () => void, ms: number) => { timers.push(ms); return { unref() {} }; },
    clearTimeout: () => {},
    require: (id: string) => id === "electron" ? {
      app: { requestSingleInstanceLock: () => true, whenReady: () => new Promise(() => {}), on: vi.fn(), getPath: () => userData, getLocale: () => "en-US" },
      ipcMain: { handle: (name: string, handler: (...args: unknown[]) => unknown) => handlers.set(name, handler) },
      dialog: {}
    } : id === "node:child_process" ? { spawn: vi.fn(), execFile: vi.fn() }
      : id === "./detect-wow.cjs" ? { ...appRequire(id), detectSavedVariables: () => detected, searchWow: () => ({ entries: detected, installs: [] }) }
        : appRequire(id),
    process: { argv: [], platform: "win32", env: {} }, __dirname: fileURLToPath(new URL("../companion-app/", import.meta.url))
  });
  hooks.setup!({}, contents, engine, engineModules, storeConfig, states);
  const invoke = (channel: string) => handlers.get(channel)!({ sender: contents, senderFrame: frame });
  /** What the window shows now, from the last state the app sent. */
  const window = (savedFile: Record<string, unknown> | null = null) => mainStatus({ config: hooks.config!(), state: states.at(-1) ?? {}, savedFile });
  const settled = (count: number) => vi.waitFor(() => expect(timers).toHaveLength(count));
  return { run: hooks.run!, config: hooks.config!, signIn: hooks.signIn!, invoke, registerDevice, storeConfig, timers, states, window, settled };
}

const line = (status: ReturnType<typeof mainStatus>, id: string) => status.lines.find((entry) => entry.id === id)!;
const translated = (status: ReturnType<typeof mainStatus>) => {
  for (const entry of status.lines) for (const text of [entry.text, entry.detail]) {
    if (Array.isArray(text) && typeof text[0] === "string" && text[0] !== "{0}") expect(fr[text[0]], text[0]).toBeTypeOf("string");
  }
};

describe("a fresh install with no sign-in", () => {
  it("is ready with its device key before WoW has saved anything (no /reload yet), and says the next step", async () => {
    // WoW installed, never logged in with Guilded: no SavedVariables to find yet.
    const app = freshInstall({ register: async () => ({ ok: true, deviceSecret: KEY }) });
    app.run();
    await app.settled(1);
    expect(app.registerDevice).toHaveBeenCalledTimes(1);
    expect(app.config()).toMatchObject({ device: true, deviceSecret: KEY, uploadUrl: "https://example.test/api/v1/addon-imports" });
    expect(app.config()["watchFile"]).toBeUndefined();
    expect(app.config()["companionCredential"]).toBeUndefined();
    expect(app.signIn()).toBeNull();
    expect(app.storeConfig.write).toHaveBeenCalled();
    // Looked for the saved file again every minute until the first /reload makes it.
    expect(app.timers).toEqual([60_000]);
    const status = app.window({ addon: null, searched: true });
    expect(status.lines.filter((entry) => entry.tone === "busy")).toEqual([]);
    expect(line(status, "account")).toMatchObject({ tone: "ok", text: ["This PC, not signed in"], button: { action: "sign-in", label: "Sign in with Discord (optional)" } });
    expect(line(status, "sync")).toMatchObject({ tone: "warn", text: ["Waiting for WoW"], detail: ["Log in to WoW and type /reload once. The companion finds your data by itself."] });
    expect(line(status, "addon")).toMatchObject({ tone: "warn", text: ["Waits for the WoW folder"] });
    translated(status);
  });

  it("is ready and watching the saved file when WoW has already saved it", async () => {
    const app = freshInstall({
      detected: [{ path: SAVED, exists: true, game: "_forever_", account: "ONE", modifiedMs: Date.now(), hasDatabase: true }],
      register: async () => ({ ok: true, deviceSecret: KEY })
    });
    app.run();
    await app.settled(1);
    expect(app.config()).toMatchObject({ device: true, deviceSecret: KEY, watchFile: SAVED });
    expect(app.config()["companionCredential"]).toBeUndefined();
    expect(app.timers).toEqual([300_000]);
    const status = app.window({ addon: { status: "ok", version: "9.5.14" }, changedAt: new Date().toISOString() });
    expect(status.lines.map((entry) => entry.tone)).toEqual(["ok", "ok", "ok", "ok"]);
    expect(line(status, "account").text).toEqual(["This PC, not signed in"]);
    expect(status.syncNow.enabled).toBe(true);
    translated(status);
  });

  it("says why and when when Guilded refuses, offers Try again (not a sign-in), and Try again finishes setup", async () => {
    let answer: Awaited<ReturnType<Register>> = { ok: false, message: "Too many new companions from this network. Try again later." };
    const app = freshInstall({ register: async () => answer });
    app.run();
    await app.settled(1);
    expect(app.timers).toEqual([30_000]);
    expect(app.config()["deviceSecret"]).toBeUndefined();
    const failed = app.window();
    expect(line(failed, "account")).toMatchObject({ tone: "warn", text: ["Not set up yet: trying again at {0}", expect.stringMatching(/\d\d:\d\d/)],
      detail: ["{0}", "Too many new companions from this network. Try again later."], button: { action: "retry-setup", label: "Try again" } });
    expect(failed.lines.some((entry) => (entry.button as { action?: string } | null)?.action === "sign-in")).toBe(false);
    translated(failed);
    answer = { ok: true, deviceSecret: KEY };
    await app.invoke("recover-sync");
    await app.settled(2);
    expect(app.config()).toMatchObject({ device: true, deviceSecret: KEY });
    expect(line(app.window(), "account")).toMatchObject({ tone: "ok", text: ["This PC, not signed in"] });
  });

  it("never waits without end: a register call that does not answer ends at the deadline with a reason", async () => {
    const app = freshInstall({ register: () => new Promise(() => {}), deadlineMs: 20 });
    app.run();
    await app.settled(1);
    expect(app.timers).toEqual([30_000]);
    expect(line(app.window(), "account")).toMatchObject({ tone: "warn", detail: [...deviceSync.ZERO_SETUP_TIMEOUT_REASON], button: { action: "retry-setup" } });
  });

  it("offers Sign in with Discord only when the bot has no zero-setup", async () => {
    const app = freshInstall({ register: async () => ({ ok: false, unsupported: true, message: "no" }) });
    app.run();
    await app.settled(1);
    expect(line(app.window(), "account")).toMatchObject({ tone: "warn", text: ["Not signed in"], button: { action: "sign-in" } });
  });
});

describe("setup retry plan", () => {
  it("comes back soon after a failure, then less often, and stays under the bot's 5 registrations an hour", () => {
    const delays = [1, 2, 3, 4, 5, 9].map(deviceSync.zeroSetupRetryDelayMs);
    expect(delays).toEqual([30_000, 120_000, 300_000, 600_000, 900_000, 900_000]);
    expect(delays.slice(0, 4).reduce<number>((sum, delay) => sum + (delay ?? 0), 0)).toBeLessThan(3_600_000);
  });

  it("words the reasons plainly", () => {
    expect(deviceSync.zeroSetupReason(new deviceSync.ZeroSetupTimeout())).toEqual(["Guilded did not answer within {0} seconds.", 45]);
    expect(deviceSync.zeroSetupReason(Object.assign(new Error("aborted"), { name: "TimeoutError" }))).toEqual(["Guilded did not answer within {0} seconds.", 15]);
    expect(deviceSync.zeroSetupReason(new TypeError("fetch failed"))).toEqual(["Could not reach Guilded. Check this PC's internet connection."]);
    expect(deviceSync.zeroSetupReason(new Error("The bot answered 503."))).toEqual(["{0}", "The bot answered 503."]);
    for (const key of ["Guilded did not answer within {0} seconds.", "Could not reach Guilded. Check this PC's internet connection.", "Guilded did not answer."]) expect(fr[key], key).toBeTypeOf("string");
  });
});
