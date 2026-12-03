import { fileURLToPath } from "node:url";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const realUpdates = require("../companion-app/update-check.cjs");
const i18n = require("../companion-app/i18n.cjs");
// The update-rollback trial marker is written under app.getPath(): keep it out of the source tree (CI fails on changed sources).
const fakeAppDir = mkdtempSync(join(tmpdir(), "guilded-update-flow-"));
const installer = { name: "setup.exe", url: "https://github.com/kevincaron28/Guilded/releases/download/v7.3.0/setup.exe" };
function harness(latest: unknown, locale = 'en', windowsStore = false) {
  const handlers = new Map<string, () => Promise<{ ok: boolean; action?: string }>>();
  const openExternal = vi.fn();
  const updates = { ...realUpdates, fetchLatestRelease: vi.fn(async () => latest), downloadInstaller: vi.fn(), launchInstaller: vi.fn() };
  const quit = vi.fn();
  const timers = vi.fn();
  const frame = { url: new URL("../companion-app/renderer/main.html", import.meta.url).href };
  const contents = { mainFrame: frame, send: vi.fn() };
  const event = { sender: contents, senderFrame: frame };
  const context = {
    ipcTestContents: contents,
    require: (id: string) => id === "electron" ? {
      app: { requestSingleInstanceLock: () => true, whenReady: () => new Promise(() => {}), on: vi.fn(), getVersion: () => "7.2.0", getLocale: () => locale, getPath: () => fakeAppDir, setPath: vi.fn(), quit },
      ipcMain: { handle: (name: string, callback: () => Promise<{ ok: boolean }>) => handlers.set(name, () => (callback as (...args: unknown[]) => Promise<{ ok: boolean }>)(event)) },
      shell: { openExternal }, Notification: { isSupported: () => false }
    } : id === "./ipc-security.cjs" ? require("../companion-app/ipc-security.cjs") : id === "./store-config.cjs" ? require("../companion-app/store-config.cjs") : id === "./i18n.cjs" ? i18n : id === "./update-check.cjs" ? updates : id === "./idle-update.cjs" ? require("../companion-app/idle-update.cjs") : id === "./update-rollback.cjs" ? require("../companion-app/update-rollback.cjs") : id === "./autostart.cjs" ? require("../companion-app/autostart.cjs") : id === "./detect-wow.cjs" ? {} : id === "./link-identity.cjs" ? require("../companion-app/link-identity.cjs") : id === "./disk-space.cjs" ? require("../companion-app/disk-space.cjs") : id === "node:fs" ? { mkdirSync: vi.fn(), writeFileSync: vi.fn() } : require(id),
    process: { argv: [], windowsStore }, __dirname: fileURLToPath(new URL("../companion-app/", import.meta.url)), setTimeout: timers, setInterval: vi.fn(), console
  };
  runInNewContext(readFileSync("companion-app/main.cjs", "utf8") + `
    win = { webContents: ipcTestContents };
    storeConfig = { write: async () => {}, flush: async () => {} };
    engineModules = { validateConfig: () => [] };
    engine = { state: () => ({ botVersion: "7.3.0", running: true }) };
    refreshUpdate();
  `, context);
  return { handlers, updates, openExternal, timers };
}

describe("companion updater handoff", () => {
  it('keeps the updater action intact in French', async () => {
    const h = harness({ version: "7.3.0", url: realUpdates.RELEASES_PAGE }, 'fr-CA');
    expect(await h.handlers.get('install-update')!()).toMatchObject({ ok: true, action: 'download-page', message: i18n.translate('fr', 'The download page opened. Download and run the installer to finish updating.') });
    expect(h.openExternal).toHaveBeenCalledOnce();
  });
  it("uses installer metadata that arrives after the bot announces the same version", async () => {
    const h = harness({ version: "7.3.0", url: realUpdates.RELEASES_PAGE, installer });
    const result = await h.handlers.get("install-update")!();
    expect(result).toMatchObject({ ok: true, action: "installing" });
    expect(h.updates.downloadInstaller).toHaveBeenCalledWith(installer, expect.any(String), expect.any(Object));
    expect(h.updates.launchInstaller).toHaveBeenCalledOnce();
    expect(h.openExternal).not.toHaveBeenCalled();
    expect((await h.handlers.get("install-update")!()).ok).toBe(false);
  });
  it("does not report installing or quit when it only opens a download page", async () => {
    const h = harness({ version: "7.3.0", url: realUpdates.RELEASES_PAGE });
    expect(await h.handlers.get("install-update")!()).toMatchObject({ ok: true, action: "download-page" });
    expect(h.openExternal).toHaveBeenCalledOnce();
    expect(h.updates.downloadInstaller).not.toHaveBeenCalled();
    expect(h.timers).not.toHaveBeenCalled();
  });
  it("allows retry and keeps the app open if Windows refuses the installer", async () => {
    const h = harness({ version: "7.3.0", installer });
    h.updates.launchInstaller.mockRejectedValueOnce(new Error("Access denied"));
    expect((await h.handlers.get("install-update")!()).ok).toBe(false);
    expect(h.timers).not.toHaveBeenCalled();
    expect((await h.handlers.get("install-update")!()).action).toBe("installing");
  });
  it("does not offer an unavailable client just because the backend is newer", async () => {
    const h = harness(null);
    expect(await h.handlers.get("install-update")!()).toMatchObject({ ok: false });
    expect(h.openExternal).not.toHaveBeenCalled();
    expect(h.updates.downloadInstaller).not.toHaveBeenCalled();
  });
  it("Check for updates now offers the new version, installs nothing by itself, and says when nothing could be read", async () => {
    const h = harness({ version: "7.3.0", installer });
    expect(await h.handlers.get("check-updates")!()).toMatchObject({ ok: true, install: true, message: "Version 7.3.0 is out. Press Update now to download and install it." });
    expect(h.updates.launchInstaller).not.toHaveBeenCalled();
    expect(await harness({ version: "7.2.0" }).handlers.get("check-updates")!()).toMatchObject({ ok: true, message: "Your companion is up to date." });
    expect(await harness(null).handlers.get("check-updates")!()).toMatchObject({ ok: false });
  });
  it("awaits spawn and catches asynchronous launch errors", async () => {
    const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
    const spawn = vi.fn(() => child);
    const pending = realUpdates.launchInstaller("setup.exe", spawn);
    child.emit("error", new Error("ENOENT"));
    await expect(pending).rejects.toThrow("ENOENT");
    expect(child.unref).not.toHaveBeenCalled();
    const nextChild = Object.assign(new EventEmitter(), { unref: vi.fn() });
    spawn.mockReturnValueOnce(nextChild);
    const success = realUpdates.launchInstaller("setup.exe", spawn);
    nextChild.emit("spawn");
    await success;
    expect(nextChild.unref).toHaveBeenCalledOnce();
  });
  // Update now lives in Home's version panel (#511); the old hidden banner button is gone (redesign PR 5).
  it("shows the actual outcome the main process reports (download page opened, or installing) in the window", () => {
    const script = readFileSync("companion-app/renderer/main.js", "utf8");
    expect(script).toMatch(/case 'install-update': \{ const answer = await api\.installUpdate\(\); say\(answer\?\.message, answer\?\.ok !== false\); return; \}/);
  });
});


it("keeps MSIX updates in Microsoft Store even when GitHub advertises an EXE", async () => {
  const h = harness({ version: "7.3.0", installer }, "en", true);
  expect(await h.handlers.get("install-update")!()).toMatchObject({ ok: true, action: "store" });
  // (9.0.x) Straight to the Guilded Companion listing, not the Store's general Downloads page.
  expect(h.openExternal).toHaveBeenCalledWith("ms-windows-store://pdp/?ProductId=9N680XX3QFL9");
  expect(h.updates.fetchLatestRelease).not.toHaveBeenCalled();
  expect(h.updates.downloadInstaller).not.toHaveBeenCalled();
  expect(h.updates.launchInstaller).not.toHaveBeenCalled();
  expect(h.timers).not.toHaveBeenCalled();
});
