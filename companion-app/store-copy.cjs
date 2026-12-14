"use strict";
// One companion per PC (10.0.1). Members reported "the update installed but it still opens the old version": the
// Microsoft Store copy (Guild Sync Companion) stayed on the PC beside the website install, and the Store only releases
// a version days after the website (Microsoft reviews each one). The Start menu entry, the taskbar pin or the Store's
// own start-with-Windows task then opened the old Store copy, and a reinstall from the Store gave the old version again.
//
// - The website (direct) build removes a Store copy it finds, at most once a day, with the same script its installer
//   runs (replace-store.ps1: the Store copy's settings are copied out first, then the package is removed). Its installer
//   already did this at install time; this catches a removal that failed then, or a Store copy installed afterwards.
// - The Store build, when a website install is on the PC, starts that one instead and quits, so whatever opens the
//   Store copy ends on the website install (which then removes the Store copy). A guard stops a loop if the website
//   install does not stay up.
// - The Store build's "Check for updates now", when the Store is behind the website, opens the website download page.
const path = require("node:path");

const STORE_PACKAGE_NAME = "Kcaron.GuildedCompanion"; // build-msix.cjs identity name, also in replace-store.ps1
const CLEANUP_EVERY_MS = 24 * 60 * 60 * 1000;
const HANDOFF_GUARD_MS = 3 * 60 * 1000;
const HANDOFF_FILE = "handoff-to-website.json";
const CLEANUP_FILE = "store-copy-cleanup.json";
const DOWNLOAD_PAGE = "https://guilded.kcaron.top/companion/";
/** The website's companion page in the member's language (the French copy lives under /fr/). */
const downloadPage = (language) => language === "fr" ? "https://guilded.kcaron.top/fr/companion/" : DOWNLOAD_PAGE;

/** Where the website installer puts the companion (electron-builder one-click, per user: %LOCALAPPDATA%\Programs\<name>). */
function directInstallExe(localAppData) {
  return typeof localAppData === "string" && localAppData ? path.join(localAppData, "Programs", "guilded-companion", "Guilded Companion.exe") : null;
}

const recent = (at, now, span) => { const t = Date.parse(at ?? ""); return Number.isFinite(t) && now - t >= 0 && now - t < span; };

/** Website build: whether to look for a Store copy to remove now. */
function decideStoreCleanup({ platform, packaged, store, lastAttemptAt = null, now = Date.now() } = {}) {
  if (platform !== "win32") return { action: "skip", reason: "not-windows" };
  if (store) return { action: "skip", reason: "store-build" };
  if (!packaged) return { action: "skip", reason: "unpackaged" };
  if (recent(lastAttemptAt, now, CLEANUP_EVERY_MS)) return { action: "skip", reason: "checked-today" };
  return { action: "check", reason: "due" };
}

/** replace-store.ps1's exit code, in words (the script documents them). */
function cleanupResult(code) {
  if (code === 0) return { kind: "none", removed: false };
  if (code === 10) return { kind: "removed", removed: true };
  if (code === 11) return { kind: "removed-kept-beside", removed: true };
  if (code === 20) return { kind: "failed", removed: false };
  return { kind: "unknown", removed: false };
}

/** Store build: whether to start the website install instead of running this Store copy. */
function decideHandoff({ store, platform, directExists, lastHandoffAt = null, now = Date.now() } = {}) {
  if (!store) return { action: "stay", reason: "not-store" };
  if (platform !== "win32") return { action: "stay", reason: "not-windows" };
  if (!directExists) return { action: "stay", reason: "no-website-install" };
  // The website install was started a moment ago and this Store copy opened again: it did not stay up. Run this one.
  if (recent(lastHandoffAt, now, HANDOFF_GUARD_MS)) return { action: "stay", reason: "handed-off-recently" };
  return { action: "handoff", reason: "website-install-found" };
}

/** The options the website install is started with: a start-with-Windows (hidden) start stays hidden. */
function handoffArgs(args) {
  return Array.isArray(args) && args.includes("--hidden") ? ["--hidden"] : [];
}

module.exports = { STORE_PACKAGE_NAME, CLEANUP_EVERY_MS, HANDOFF_GUARD_MS, HANDOFF_FILE, CLEANUP_FILE, DOWNLOAD_PAGE, downloadPage, directInstallExe, decideStoreCleanup, cleanupResult, decideHandoff, handoffArgs };
