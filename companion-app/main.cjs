const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, dialog, shell, Notification, safeStorage, powerMonitor, clipboard } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { spawn, execFile } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const { detectSavedVariables, pickSavedVariables, pickPrimaryAccount, pickerStart, accountsUnder, charactersIn, searchWow } = require("./detect-wow.cjs");
const updates = require("./update-check.cjs");
const idleUpdate = require("./idle-update.cjs");
const rollback = require("./update-rollback.cjs");
const autostart = require("./autostart.cjs");
// Loaded on first use (Store build only): companion-app/store-update.cjs.
const storeUpdatesModule = () => require("./store-update.cjs");
const linkIdentity = require("./link-identity.cjs");
const addonInstallerModule = () => require("./addon-installer.cjs");
const diskSpaceModule = require("./disk-space.cjs");
const configLoadModule = () => require("./config-load.cjs");
// Loaded on first use (one companion per PC, 10.0.1): companion-app/store-copy.cjs.
const storeCopy = () => require("./store-copy.cjs");
const STORE_PACKAGE = process.windowsStore === true;
const STORE_UPDATES = "ms-windows-store://downloadsandupdates";
// The Store build never replaces itself: the Store does that. Also true for any package under WindowsApps.
const STORE_INSTALL = STORE_PACKAGE || /[\\/]WindowsApps[\\/]/i.test(String(process.execPath ?? "")); // same rule as updates.isStoreInstall
let storeConfig;
if (STORE_PACKAGE) {
  const storeDataDirectory = path.join(app.getPath("appData"), "Guilded Companion Store");
  fs.mkdirSync(storeDataDirectory, { recursive: true });
  app.setPath("userData", storeDataDirectory);
}
const i18n = require("./i18n.cjs");
let selectedLanguage;
const language = () => selectedLanguage || i18n.normalizeLanguage(app.getLocale());
const T = (key, ...values) => i18n.translate(language(), key, ...values);
const M = value => i18n.message(language(), value);
const E = (key, ...values) => i18n.translate("en", key, ...values);

// Guilded Companion: a tray app around companion/engine.mjs. The window is
// for setup and a look at what is happening; day to day it lives in the tray.

const DEFAULTS = {
  watchFile: "",
  wowEnabled: true,
  poeEnabled: false,
  poeLogFile: "",
  poeCharacter: "",
  poeLeague: "",
  poeMode: "STANDARD",
  realm: "WoW Forever",
  wowGuild: "",
  uploadUrl: "",
  guildDiscordId: "",
  uploadToken: "",
  pairingCode: "",
  companionCredential: "",
  standingsIntervalMinutes: 2,
  autoUpdate: true
};

// `electron .` includes the app path; an installed executable starts with its
// first option immediately after argv[0]. Keep --hidden on Windows login.
const args = process.argv.slice(process.defaultApp ? 2 : 1);
const startHidden = args.includes("--hidden");
const screenshotPath = (args.find((a) => a.startsWith("--screenshot=")) ?? "").slice("--screenshot=".length);

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
// The installer asks a running companion to save and quit before it replaces any file
// (installer.nsh customCheckAppRunning). With no companion running there is nothing to do:
// never start one from that request.
const QUIT_FOR_UPDATE = "--quit-for-update";
// installer.nsh customInstall leaves this file next to the exe for the start it launches.
const INSTALLER_MARKER = typeof process.execPath === "string" ? path.join(path.dirname(process.execPath), "launched-by-installer") : "";
let launchedByInstaller = false;
try { if (INSTALLER_MARKER && fs.existsSync(INSTALLER_MARKER)) { launchedByInstaller = true; fs.rmSync(INSTALLER_MARKER, { force: true }); } } catch { /* diagnostics only */ }
// How many other Guilded Companion processes of this user run, not counting this one.
function otherCompanions() {
  if (process.platform !== "win32") return Promise.resolve(0);
  const name = path.basename(process.execPath);
  // Process id and parent id of every process with this exe name: Electron's own helpers (GPU,
  // network) share the name and are this process's children, so they do not count.
  const query = "Get-CimInstance Win32_Process -Filter \"Name='" + name.replace(/'/g, "") + "'\" | ForEach-Object { \"$($_.ProcessId),$($_.ParentProcessId)\" }";
  return new Promise((resolve) => execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", query], { windowsHide: true, timeout: 15_000 }, (error, stdout) => {
    if (error) return resolve(0);
    resolve(require("./config-load.cjs").otherProcessCount(String(stdout), process.pid));
  }));
}
async function waitForOtherCompanions() {
  for (let waited = 0; waited <= 20; waited += 1) {
    const others = await otherCompanions();
    if (!others) { pushLog({ time: new Date().toISOString(), level: "info", message: E("No older companion is running; reading the settings.") }); return; }
    if (waited === 0) pushLog({ time: new Date().toISOString(), level: "info", message: E("Waiting for the older companion to close ({0} process(es))...", others) });
    await new Promise((done) => setTimeout(done, 1000));
  }
  pushLog({ time: new Date().toISOString(), level: "warn", message: E("The older companion is still running after 20 s; reading the settings anyway.") });
}
if (args.includes(QUIT_FOR_UPDATE)) { app.exit(0); process.exit(0); }

let win;
function registerIpc(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => {
    const security = require("./ipc-security.cjs");
    security.assertSender(event, win, __dirname);
    security.validateIpc(channel, args);
    return handler(event, ...args);
  });
}
let tray;
let engine;
let engineModules;
let quitting = false;
let config = { ...DEFAULTS };
const logs = [];

const configFile = () => path.join(app.getPath("userData"), "config.secure");
const profileJournalFile = () => path.join(app.getPath("userData"), !config.activeProfile || config.activeProfile === "default" ? "poe-journal.json" : `poe-journal-${config.activeProfile}.json`);
const asset = (name) => path.join(__dirname, "assets", name);

// Settings at start (9.0): logged, backed up before any migration, restored from a backup when the
// file is missing, and never overwritten after a failed read (companion-app/config-load.cjs).
async function loadConfig() {
  // 9.1.3: a direct-download companion with no settings yet takes over the Store companion's, once.
  if (!STORE_PACKAGE) {
    try {
      require("./store-migrate.cjs").migrateStoreSettings({ userData: app.getPath("userData"), localAppData: process.env.LOCALAPPDATA, appData: process.env.APPDATA,
        log: (from, files) => pushLog({ time: new Date().toISOString(), level: "info", message: E("Settings, Discord sign-in and WoW folder were copied from the Microsoft Store version ({0}, {1} files). The Store copy was left as it is.", from, files.length) }) });
    } catch { /* nothing to import */ }
  }
  const loaded = await configLoadModule().loadSavedConfig({
    store: storeConfig, file: configFile(), legacyFile: path.join(app.getPath("userData"), "config.json"),
    isStore: STORE_PACKAGE, defaults: DEFAULTS, version: app.getVersion(),
    log: (level, key, ...values) => { const message = E(key, ...values); pushLog({ time: new Date().toISOString(), level, message }); if (level !== "info") console.warn(message); }
  });
  config = loaded.config;
  if (loaded.source !== "none" || STORE_PACKAGE) return;
  // Carry over the command-line companion's settings when running from the repo.
  if (args.includes("--fresh")) return;
  try {
    const old = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "companion", "companion.config.json"), "utf8"));
    config = { ...DEFAULTS, ...old };
    await saveConfig();
  } catch { /* nothing to import */ }
}

// Startup repair: a saved file picked in a character folder (…\Account\X\<realm>\<character>\SavedVariables)
// never holds GuildedDB, and a blank leftover connection only logs "Not started". Fix both, once, in every
// saved connection (companion/saved-folder.mjs, companion/profiles.mjs). Re-saving keeps the sign-in.
async function repairSavedConfig() {
  let changed = false;
  const paths = engineModules.migrateWatchFiles(config);
  if (paths.changed) {
    const before = config.watchFile;
    config = paths.config;
    changed = true;
    pushLog({ time: new Date().toISOString(), level: "info", message: E("Saved-data folder corrected to the account folder: {0}.", config.watchFile || before) });
  }
  const pruned = engineModules.pruneBlankProfiles(config);
  if (pruned.changed) { config = pruned.config; changed = true; }
  if (changed) await saveConfig();
}

// Every save is logged step by step in startup.log (store-config.cjs); a failure also goes to Activity
// and to the Problems panel ("settings-not-saved").
function saveConfig() {
  const save = storeConfig.write(configFile(), config);
  save.then(() => noteSaveState(), (error) => {
    pushLog({ time: new Date().toISOString(), level: "error", message: E("Settings could not be saved: {0}", error instanceof Error ? error.message : String(error)) });
    noteSaveState();
  });
  return save;
}
let shownSaveState = "";
function settingsSaveState() {
  const status = storeConfig?.status?.() ?? {};
  return status.lastError || status.stuck ? { failed: Boolean(status.lastError), stuck: Boolean(status.stuck), step: status.stuck?.step ?? null } : null;
}
function noteSaveState() {
  const key = JSON.stringify(settingsSaveState());
  if (key === shownSaveState) return;
  shownSaveState = key;
  if (engine) onState(engine.state());
}
// Settings diagnostics: appended to startup.log in the data folder for the whole run (kept under 256 KB).
function settingsLog(line) {
  try { runLog().raw(`${new Date().toISOString()} settings ${line}`); } catch { /* diagnostics only */ }
}

async function loadEngineModules() {
  const dir = app.isPackaged ? path.join(process.resourcesPath, "engine") : path.join(__dirname, "..", "companion");
  const url = (file) => pathToFileURL(path.join(dir, file)).href;
  const [engineModule, standingsModule, requestModule, sheetModule, liveFolderModule, addonInstallModule, wowFolderModule, activeGamesModule] = await Promise.all([import(url("engine.mjs")), import(url("standings.mjs")), import(url("request.mjs")), import(url("sheet-export.mjs")), import(url("live-folder.mjs")), import(url("addon-install.mjs")), import(url("wow-folder.mjs")), import(url("active-games.mjs"))]);
  return { ...engineModule, ...standingsModule, ...requestModule, ...await import(url("profile-engine.mjs")), ...await import(url("group-joins.mjs")), ...await import(url("main-status.mjs")), ...await import(url("profiles.mjs")), ...await import(url("revoke.mjs")), ...await import(url("grm-migration.mjs")), sheetFiles: sheetModule.sheetFilesOffThread, checkSavedFile: liveFolderModule.checkSavedFile, checkInstalledAddon: addonInstallModule.checkInstalledAddon, isOtherEditionFolder: wowFolderModule.isOtherEditionFolder, poeTracking: activeGamesModule.POE_TRACKING_ENABLED, ...await import(url("saved-folder.mjs")), ...await import(url("problems.mjs")), ...await import(url("wow-accounts.mjs")), deviceSync: await import(url("device-sync.mjs")) };
}

// Start-up diagnostics (9.0 release blocker): every line logged before the window is ready also
// goes to startup.log in the data folder (appended, one header line per start, never holds a credential), so a
// start that shows the wrong settings can be explained from that one file.
// Since 9.3.7 every Activity line is written for the whole run (run-log.cjs rotates the file by size), not only until start-up ends.
let runLogInstance = null;
function runLog() {
  runLogInstance ??= require("./run-log.cjs").createRunLog(path.join(app.getPath("userData"), "startup.log"));
  return runLogInstance;
}
function startupLog(entry) {
  try { runLog().line(entry.time, entry.level, entry.message); } catch { /* diagnostics only */ }
}
// Update checks (9.3.2): one line each in startup.log for the whole run, not only until the window is ready,
// so "why is this still the old version" can be read from that file. Diagnostics only; never a secret or a path.
let updateLines = 0;
function updateLine(text) {
  // At most 400 lines a run (the file is rotated only at start): a companion that runs for weeks stays small.
  if (updateLines >= 400) return;
  updateLines += 1;
  if (updateLines === 400) text = "update log limit for this run reached; later lines are not written";
  try { runLog().raw(`${new Date().toISOString()} update ${text}`); } catch { /* diagnostics only */ }
}
function pushLog(entry) {
  startupLog(entry);
  logs.push(entry);
  if (logs.length > 300) logs.shift();
  win?.webContents.send("log", entry);
}

// What the tray icon and the window's header say about the whole app.
// Guilded's own outages read as amber "waiting", never red (8.5 Track L, link-identity.cjs).
function health(state) {
  return linkIdentity.companionHealth({ setupProblems: engineModules.validateConfig(config).length, state });
}

// A newer Guilded release, shown on Overview, in the tray and once as a Windows notification.
let update = null;
let latestRelease = null;

function refreshUpdate() {
  // Store build: only a Store update the API could not install itself shows the banner (F5).
  if (STORE_PACKAGE) { update = storePageUpdate; return; }
  const next = updates.pickUpdate(app.getVersion(), latestRelease);
  // Refresh provider metadata even for the same version; notification dedup is below.
  update = next;
  if (!update || config.updateNotifiedVersion === update.version) return;
  config.updateNotifiedVersion = update.version;
  // Silent updates install by themselves: no Windows notification for a version the member never has to act on.
  if (update.installer && autoUpdateOn()) return;
  void saveConfig().catch(error => pushLog({ time: new Date().toISOString(), level: "error", message: error.message }));
  if (!Notification.isSupported()) return;
  const notice = new Notification({
    title: T("Guilded Companion {0} is available", update.version),
    body: update.installer ? T("You have {0}. Click, then choose Update.", app.getVersion()) : T("You have {0}. Click to open the download page.", app.getVersion()),
    icon: asset("icon.png")
  });
  notice.on("click", () => { if (update?.installer && win) { win.show(); win.focus(); } else void shell.openExternal(update?.url || updates.RELEASES_PAGE); });
  notice.show();
}

// Free disk space (9.0): an update or addon install needs about 600 MB on every drive involved
// (companion-app/disk-space.cjs). When it is short the Problems panel says so and nothing starts.
let diskSpace = null; // the low result, or null when there is enough
function checkDisk(extra = []) {
  const folder = (target) => typeof target === "string" && target ? path.dirname(target) : null;
  const appPath = (name) => { try { return app.getPath(name); } catch { return null; } };
  const result = diskSpaceModule.checkDiskSpace({ paths: [folder(process.execPath), appPath("temp"), appPath("userData"), folder(config.watchFile), ...extra] });
  const next = result.ok ? null : result;
  const changed = (next?.freeMb ?? null) !== (diskSpace?.freeMb ?? null);
  diskSpace = next;
  if (changed && engine) onState(engine.state());
  return result;
}
const lowDiskMessage = (result, translate = T) => translate(diskSpaceModule.LOW_DISK_MESSAGE, result.freeMb, result.neededMb);
let lowDiskLogged = false;
function logLowDisk(result, action) {
  if (lowDiskLogged) return;
  lowDiskLogged = true;
  pushLog({ time: new Date().toISOString(), level: "warn", message: E("{0} was not started.", action) + " " + lowDiskMessage(result, E) });
}

async function fetchLatest() {
  const reasons = [];
  const found = await updates.fetchLatestRelease(undefined, (reason) => reasons.push(reason));
  latestRelease = found ?? latestRelease;
  updateLine(found
    ? `check: running ${app.getVersion()}, the release feed says ${found.version} (from the ${found.source}${found.installer ? "" : ", no checked installer"}${found.signature === "valid" ? ", signature valid" : found.signatureNote ? `, ${found.signatureNote}` : ""})${reasons.length ? "; " + reasons.join("; ") : ""}`
    : `check: running ${app.getVersion()}, no release could be read${reasons.length ? ": " + reasons.join("; ") : ""}`);
  return found;
}
// Returns whether the release feed could be read (the manual check says so instead of trusting an older answer).
async function checkForUpdate() {
  const disk = checkDisk();
  if (STORE_PACKAGE) { updateLine("check: skipped (Microsoft Store build, the Store updates it)"); return false; }
  let found = false;
  try {
    found = !!await fetchLatest();
  } catch (error) {
    updateLine(`check: failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (engine) onState(engine.state());
  updateLine(`check: decision ${updates.describeDecision(autoUpdateDecision())}, auto update ${config.autoUpdate === false ? "off" : "on"}, disk ${disk.ok ? "ok" : `low (${disk.freeMb} MB free of ${disk.neededMb} MB needed)`}`);
  await stageUpdate();
  await installWhenIdle();
  return found;
}

// "Check for updates now" (Advanced and the tray, 9.5.11): a raid-night fix can be pulled instead of waited for. It looks
// at once (and downloads in the background when automatic updates are on); installing stays the member's own click.
let checkingNow = false;
// Store build (9.6.2): ask the Store now (it installs at once when it has the update, even while WoW runs), and read
// the release feed only to say which version is out when the Store has not released it yet. Nothing is downloaded
// from the website. Members reported "an older version" and an Update that did nothing: that was the Store's review delay.
async function storeCheckNow() {
  if (checkingNow) return { ok: false, message: T("Already checking for updates.") };
  checkingNow = true;
  try {
    const [{ decision, check }, found] = await Promise.all([maybeStoreUpdate({ manual: true }), fetchLatest().catch(() => null)]);
    const answer = storeUpdatesModule().storeCheckAnswer({ check, decision, current: app.getVersion(), latest: found?.version ?? latestRelease?.version ?? null, isNewer: updates.isNewer });
    if (answer.kind === "installing") return { ok: true, message: T("Installing version {0} from Microsoft Store. The companion closes and restarts by itself.", answer.version) };
    if (answer.kind === "up-to-date") return { ok: true, message: T("You have the newest version ({0}).", app.getVersion()) };
    // (10.0.1) The website has it now: its page opens, and its installer replaces this Store copy keeping the settings.
    if (answer.kind === "store-behind") {
      await shell.openExternal(storeCopy().downloadPage(language()));
      return { ok: true, message: T("Version {0} is out, but Microsoft Store has not released it yet (Microsoft reviews each version first, which can take a few days). To get it now, download it from the page that just opened and run it: it replaces this Store version and keeps your settings and Discord link.", answer.version) };
    }
    // The Store has an update the companion could not install itself, or the Store could not be asked: its page has Update.
    await shell.openExternal(updates.STORE_LISTING);
    return { ok: answer.kind === "store-update", message: T("Microsoft Store opened at Guilded Companion. Choose Update there (or Get updates in the Library).") };
  } finally { checkingNow = false; }
}
registerIpc("check-updates", async () => {
  if (STORE_INSTALL) return storeCheckNow();
  if (checkingNow || installing) return { ok: false, message: T("The update is already downloading.") };
  checkingNow = true;
  try {
    const found = await checkForUpdate();
    const pending = config.pendingUpdate;
    const answer = updates.versionStatus({ current: app.getVersion(), latest: found ? latestRelease : null, pending, pendingReady: !!pending, autoUpdate: config.autoUpdate !== false, checkFailed: !found });
    if (answer.status === "update-ready") return { ok: true, install: true, message: T("Version {0} is ready. Press Update now to install it.", answer.latest) };
    if (answer.status === "update-available") return { ok: true, install: true, message: T("Version {0} is out. Press Update now to download and install it.", answer.latest) };
    if (answer.status === "up-to-date") return { ok: true, message: T("Your companion is up to date.") };
    return { ok: false, message: T("Could not verify available updates. Try again when the release service is reachable.") };
  } finally { checkingNow = false; }
});

// Store installs: the Guilded Companion listing itself, where the Store shows Update.
registerIpc("open-store-listing", () => shell.openExternal(updates.STORE_LISTING));

// Silent updates for the direct-download build (8.5). The decision lives in update-check.cjs.
const updateDirectory = () => path.join(app.getPath("userData"), "updates");
// Signed releases: when the build (release-keys.cjs) or the last feed read requires signatures, an installer downloaded
// without one is not installed.
const signatureRequired = () => updates.signatureRequired(latestRelease);
const autoUpdateDecision = () => updates.decideAutoUpdate({ store: STORE_INSTALL, packaged: app.isPackaged, platform: process.platform, enabled: config.autoUpdate !== false, current: app.getVersion(), latest: latestRelease, pending: config.pendingUpdate, deviceKey: config.deviceSecret || require("node:os").hostname() });
// What the window says about an update that is not going smoothly (update-check.cjs updateNotice): a failed download, checksum
// or install with the time of the next try, or a checked installer waiting for WoW to close. Cleared by the next good step.
let updateTrouble = null;
const updateNotice = () => {
  const pending = config.pendingUpdate;
  return updates.updateNotice({ rolledBack: rolledBackNotice, trouble: updateTrouble, failure: config.updateFailure, pendingReady: !!pending && updates.isNewer(pending.version, app.getVersion()) && !STORE_INSTALL, wowRunning, version: pending?.version ?? null });
};
const autoUpdateOn = () => !["store", "unpackaged", "disabled"].includes(autoUpdateDecision().reason);
let staging = false;
let installerHandedOff = false; // the update installer, or data removal, already owns this exit
// A download made before signatures were required is dropped and fetched again from the signed release.
async function withoutUnsignedDownload(decision) {
  if (decision.action !== "staged" || !signatureRequired() || config.pendingUpdate?.signed === true) return decision;
  forgetPendingUpdate(config.pendingUpdate?.file);
  await saveConfig();
  return autoUpdateDecision();
}
// The installer kept from this version's own healthy run (update-rollback.cjs): the base of a delta download.
const keptInstallerOfThisVersion = () => { try { const kept = rollback.readKept(trialDir()); return kept && kept.version === app.getVersion() ? kept.file : null; } catch { return null; } };
async function stageUpdate() {
  if (staging || installing) return;
  const decision = await withoutUnsignedDownload(autoUpdateDecision());
  if (decision.action !== "download") return;
  if (rollback.isBanned(trialDir(), decision.update.version)) { updateLine(`download of ${decision.update.version} not started: it failed to run here and was rolled back`); return; }
  if (idleUpdate.inBackoff(config.updateFailure, decision.update.version, Date.now())) { updateLine(`download of ${decision.update.version} not started: its install failed before; next try after ${config.updateFailure.nextAt}`); return; }
  const disk = checkDisk();
  if (!disk.ok) { updateLine(`download not started: only ${disk.freeMb} MB free on ${disk.drive}, ${disk.neededMb} MB needed`); logLowDisk(disk, E("The automatic update")); return; }
  staging = true;
  try {
    fs.mkdirSync(updateDirectory(), { recursive: true });
    const { installer, version } = decision.update;
    const target = path.join(updateDirectory(), installer.name);
    updateLine(`download of ${version} started`);
    // Size and SHA-256 are checked against the release before the file is kept (update-check.cjs).
    await updates.downloadInstaller(installer, target, { previous: keptInstallerOfThisVersion(), report: updateLine });
    config.pendingUpdate = { version, file: target, sha256: installer.sha256, attempts: 0, downloadedAt: new Date().toISOString(), ...(decision.update.signature === "valid" ? { signed: true } : {}) };
    updateTrouble = null;
    await saveConfig();
    updateLine(`download of ${version} finished and checked; it installs when the companion is idle, or at the next quit or start`);
    pushLog({ time: new Date().toISOString(), level: "info", message: E("Guilded Companion {0} was downloaded and checked. It installs when you quit the companion or start it next.", version) });
  } catch (error) {
    // Offline, rate limited or interrupted: stay quiet and try again at the next check.
    updateLine(`download failed: ${error instanceof Error ? error.message : String(error)}`);
    // Shown in the window with the time of the next check (the download is tried again then).
    updateTrouble = { retryAt: new Date(Date.now() + updates.CHECK_INTERVAL_MS).toISOString() };
    if (engine) onState(engine.state());
    pushLog({ time: new Date().toISOString(), level: "info", message: E("Automatic update download skipped: {0}", error instanceof Error ? error.message : String(error)) });
  } finally { staging = false; }
}
// A downloaded update installs by itself when nobody is using the companion (idle-update.cjs): window
// hidden, WoW closed, no sync running. The installer quits and restarts the companion; the restart marker
// keeps the restarted window hidden. Nothing here quits the app: a failed installer leaves it running.
let minimizedAt = null;
const idleUpdateMarkerFile = () => path.join(app.getPath("userData"), idleUpdate.MARKER_NAME);
const idleInstaller = idleUpdate.createIdleInstaller({
  updates,
  currentVersion: () => app.getVersion(),
  directory: () => updateDirectory(),
  eligible: () => !STORE_INSTALL && app.isPackaged && !installerHandedOff && !installing,
  getConfig: () => config,
  saveConfig: () => saveConfig(),
  window: () => ({ visible: !!win && !win.isDestroyed() && win.isVisible(), minimized: !!win && !win.isDestroyed() && win.isMinimized(), minimizedAt }),
  // Unknown counts as busy: a failed or timed-out tasklist is not "WoW is closed", an unreadable state is not "no sync".
  wowRunning: () => idleUpdate.wowBlocks({ running: wowRunning, checkFailed: wowCheckFailed, checked: wowChecked }),
  syncBusy: () => { try { return idleUpdate.syncBlocks({ phase: engine?.state?.()?.syncPhase, addonAutoUpdating: addonUpdater().state().busy }); } catch { return idleUpdate.syncBlocks({ unreadable: true }); } },
  checkDisk: () => checkDisk(),
  writeMarker: (version) => { try { fs.writeFileSync(idleUpdateMarkerFile(), JSON.stringify({ at: new Date().toISOString(), version })); } catch { /* the window may show once */ } },
  clearMarker: () => { try { fs.rmSync(idleUpdateMarkerFile(), { force: true }); } catch { /* none */ } },
  requireSigned: () => signatureRequired(),
  beginTrial: (verdict) => beginUpdateTrial(verdict.version, verdict.file, config.pendingUpdate?.sha256),
  abortTrial: () => abortUpdateTrial(),
  spawn,
  log: (text) => updateLine(text)
});
async function installWhenIdle() {
  const result = await idleInstaller.run();
  if (result.started) pushLog({ time: new Date().toISOString(), level: "info", message: E("Installer started for Guilded Companion {0}; restarting the companion.", result.version) });
}
// Update rollback (9.4 T2, update-rollback.cjs): the marker is written before an installer starts and cleared after
// the new version ran healthily; the installer of a version that ran healthily is kept for the next rollback.
const trialDir = () => app.getPath("userData");
const beginUpdateTrial = (to, file, sha256) => { try { rollback.beginTrial({ dir: trialDir(), from: app.getVersion(), to, toFile: file, toSha256: sha256 }); } catch { /* no rollback for this update */ } };
const abortUpdateTrial = () => { try { rollback.abortTrial(trialDir()); } catch { /* none */ } };
let rolledBackNotice = null;
function forgetPendingUpdate(file) {
  config.pendingUpdate = undefined;
  if (file && !rollback.protectsFile(trialDir(), file)) try { fs.rmSync(file, { force: true }); fs.rmSync(file + ".part", { force: true }); } catch { /* best effort */ }
}
// electron-builder keeps a copy of the installer (about 120 MB) in %LOCALAPPDATA%; the installer
// removes it (installer.nsh customInstall), and so does every start, for a copy an older
// installer left or an install that stopped before its last step.
function removeStaleUpdaterCopy() {
  const local = process.env.LOCALAPPDATA;
  if (!local) return;
  const folder = path.join(local, "guilded-companion-updater");
  try {
    if (!fs.existsSync(folder)) return;
    fs.rmSync(folder, { recursive: true, force: true });
    pushLog({ time: new Date().toISOString(), level: "info", message: E("Removed an old copy of the companion installer to free disk space.") });
  } catch { /* best effort: in use or locked, tried again next start */ }
}
// Runs once at start, before the window: forget a stale download, say "Updated to vX" once after an
// update, or install a downloaded update now. Returns true when the installer took over.
async function startupUpdateStep() {
  if (STORE_INSTALL || !app.isPackaged) return false;
  const current = app.getVersion();
  const previous = config.lastRunVersion;
  config.lastRunVersion = current;
  removeStaleUpdaterCopy();
  rolledBackNotice = rollback.takeResult({ dir: trialDir(), current });
  if (rolledBackNotice) {
    config.pendingUpdate = undefined;
    pushLog({ time: new Date().toISOString(), level: "warn", message: E("Update to {0} failed; back on {1}", rolledBackNotice.failed, rolledBackNotice.back) });
  }
  // A new version counts as healthy after it ran ten minutes (update-rollback.cjs); its installer is then kept for a rollback.
  const healthy = setTimeout(() => { try { if (!rollback.FAST_ROLLBACK || startupDone) rollback.markHealthy({ dir: trialDir(), current }); } catch { /* none */ } }, rollback.HEALTHY_MS);
  healthy.unref?.();
  if (previous && updates.isNewer(current, previous)) {
    pushLog({ time: new Date().toISOString(), level: "info", message: E("Guilded Companion updated to {0}.", current) });
    if (Notification.isSupported()) new Notification({ title: T("Guilded Companion updated to {0}", current), body: T("Your settings and Discord link were kept."), icon: asset("icon.png") }).show();
  }
  if (config.updateFailure && !updates.isNewer(config.updateFailure.version, current)) config.updateFailure = undefined;
  if (config.pendingUpdate && rollback.isBanned(trialDir(), config.pendingUpdate.version)) forgetPendingUpdate(config.pendingUpdate.file);
  const verdict = updates.inspectPending({ pending: config.pendingUpdate, current, directory: updateDirectory(), requireSigned: signatureRequired() });
  updateLine(`start: running ${current}, downloaded update ${verdict.action}${verdict.reason ? ` (${verdict.reason})` : ""}, auto update ${config.autoUpdate === false ? "off" : "on"}`);
  if (verdict.action === "clear") forgetPendingUpdate(config.pendingUpdate?.file);
  if (verdict.action !== "install" || config.autoUpdate === false) { await saveConfig(); return false; }
  // Never start an installer that would fail partway: the update waits until space is freed.
  const disk = checkDisk();
  if (!disk.ok) { logLowDisk(disk, E("The automatic update")); await saveConfig(); return false; }
  config.pendingUpdate = { ...config.pendingUpdate, attempts: (config.pendingUpdate.attempts ?? 0) + 1 };
  await saveConfig();
  beginUpdateTrial(verdict.version, verdict.file, config.pendingUpdate?.sha256);
  try {
    await updates.launchInstaller(verdict.file, spawn);
  } catch (error) {
    abortUpdateTrial();
    pushLog({ time: new Date().toISOString(), level: "error", message: E("Update failed: {0}", error instanceof Error ? error.message : String(error)) });
    return false;
  }
  installerHandedOff = true; quitting = true;
  setTimeout(() => app.quit(), 500);
  return true;
}
// On quit: a downloaded, still-matching update installs silently in the background.
app.on("will-quit", () => {
  try { rollback.cleanQuit({ dir: trialDir(), current: app.getVersion() }); } catch { /* none */ }
  if (installerHandedOff || STORE_INSTALL || !app.isPackaged || config.autoUpdate === false) return;
  const verdict = updates.inspectPending({ pending: config.pendingUpdate, current: app.getVersion(), directory: updateDirectory(), requireSigned: signatureRequired() });
  if (verdict.action === "install" && checkDisk().ok) {
    beginUpdateTrial(verdict.version, verdict.file, config.pendingUpdate?.sha256);
    if (updates.launchInstallerOnExit(verdict.file)) installerHandedOff = true; else abortUpdateTrial();
  }
});

// Microsoft Store build updates itself (8.5, track F5; companion-app/store-update.cjs). Silent on
// Windows 11 and Windows 10 2004+, one small Store prompt on Windows 10 1607-1909, otherwise (or on any
// failure) the Store updates button and banner. Installing closes the app; a one-time task restarts it
// and the marker below keeps that restart in the tray.
let storePageUpdate = null;
let storeUpdateBusy = false;
let storePromptPending = false;
let restartedQuietly = false;
let updateUnfinished = null;
const restartMarkerFile = () => path.join(app.getPath("userData"), "store-update-restart.json");
function readRestartMarker() {
  if (!STORE_PACKAGE) {
    // A direct-download update the companion started while idle (idle-update.cjs): the restart stays in the tray.
    const { quiet, unfinished } = idleUpdate.readMarker(idleUpdateMarkerFile());
    if (unfinished && updates.isNewer(unfinished, app.getVersion())) {
      // The installer closed the companion and did not finish: nothing relaunched it, this is a manual start.
      // The window says so and offers the update again.
      updateUnfinished = unfinished;
      config.updateFailure = idleUpdate.recordFailure(config.updateFailure, unfinished, Date.now());
      updateLine(`start: the update to ${unfinished} did not finish (a leftover restart marker); the window offers it again`);
      pushLog({ time: new Date().toISOString(), level: "warn", message: E("The update to Guilded Companion {0} did not finish. Use Update to try again.", unfinished) });
    }
    if (quiet) pushLog({ time: new Date().toISOString(), level: "info", message: E("Guilded Companion was updated while idle and restarted in the tray.") });
    return quiet;
  }
  try {
    const quiet = storeUpdatesModule().restartedAfterUpdate(JSON.parse(fs.readFileSync(restartMarkerFile(), "utf8")));
    fs.rmSync(restartMarkerFile(), { force: true });
    if (quiet) pushLog({ time: new Date().toISOString(), level: "info", message: E("Guilded Companion was updated by Microsoft Store and restarted.") });
    return quiet;
  } catch { return false; }
}
function wowIsRunning() {
  return new Promise((resolve) => execFile("tasklist", ["/FO", "CSV", "/NH", "/FI", "IMAGENAME eq Wow*"], { windowsHide: true, timeout: 15_000 },
    // A failed or timed-out list counts as running.
    (error, stdout) => resolve(!!error || storeUpdatesModule().wowRunningFrom(stdout))));
}
// `manual` ("Check for updates now", 9.6.2): checks at once and installs even while WoW runs. Returns the decision
// and, when the Store was asked, its answer. STORE_INSTALL (not only process.windowsStore): a Store install that
// Electron did not flag would otherwise get neither the Store updates nor the direct-download ones.
async function maybeStoreUpdate({ manual = false } = {}) {
  const decision = storeUpdatesModule().decideStoreCheck({ store: STORE_INSTALL, platform: process.platform, enabled: config.autoUpdate !== false,
    wowRunning: process.platform === "win32" && STORE_INSTALL && !manual ? await wowIsRunning() : false,
    lastCheckAt: config.storeUpdateCheckedAt, lastFailedAt: config.storeUpdateFailedAt, busy: storeUpdateBusy, manual });
  if (decision.action !== "check") return { decision, check: null };
  storeUpdateBusy = true;
  const now = new Date().toISOString();
  try {
    const check = await storeUpdatesModule().runScript(spawn, storeUpdatesModule().checkScript(), { timeoutMs: 2 * 60 * 1000 });
    config.storeUpdateCheckedAt = now;
    if (!check.ok) config.storeUpdateFailedAt = now;
    const next = storeUpdatesModule().decideStoreInstall(check, { windowVisible: !!win && win.isVisible(), wowRunning: manual ? false : await wowIsRunning(), manual });
    storePromptPending = next.reason === "prompt-needs-window";
    if (!check.ok || check.updates > 0 || manual) updateLine(`store check${manual ? " (asked)" : ""}: ${check.ok ? `${check.updates} update(s)${check.version ? `, ${check.version}` : ""}, silent ${check.silentPresent ? "present" : "absent"}${check.canSilent === false ? " but not allowed by the Store" : ""}` : `failed: ${String(check.error || "unknown")}`}; decision ${next.action} (${next.reason})`);
    if (next.action === "button" && check.ok && check.updates > 0) storePageUpdate = { version: check.version || "", url: STORE_UPDATES };
    if (next.action === "button" && !check.ok) pushLog({ time: now, level: "info", message: E("Microsoft Store update check unavailable: {0}", String(check.error || "unknown")) });
    if (next.action !== "install") return { decision: next, check };
    pushLog({ time: now, level: "info", message: E("Installing Guilded Companion {0} from Microsoft Store. The companion restarts by itself.", check.version || "") });
    fs.writeFileSync(restartMarkerFile(), JSON.stringify({ at: new Date().toISOString(), version: check.version || null }));
    await saveConfig();
    const hwnd = next.method === "prompt" && win ? String(win.getNativeWindowHandle().readBigUInt64LE(0)) : "0";
    const result = await storeUpdatesModule().runScript(spawn, storeUpdatesModule().installScript({ method: next.method, hwnd, exe: path.parse(process.execPath).name }));
    // Still here: the update was declined, failed or had nothing to install. Keep the button.
    fs.rmSync(restartMarkerFile(), { force: true });
    if (!result.ok) { config.storeUpdateFailedAt = new Date().toISOString(); storePageUpdate = { version: check.version || "", url: STORE_UPDATES }; }
    pushLog({ time: new Date().toISOString(), level: result.ok ? "info" : "warn", message: result.ok ? E("Microsoft Store update finished.") : E("Microsoft Store update did not finish ({0}). Choose Open Microsoft Store in Advanced.", String(result.state || result.error || "unknown")) });
    return { decision: result.ok ? next : { action: "button", reason: "install-failed" }, check };
  } catch (error) {
    config.storeUpdateFailedAt = now;
    pushLog({ time: now, level: "warn", message: E("Microsoft Store update check unavailable: {0}", error instanceof Error ? error.message : String(error)) });
    return { decision: { action: "button", reason: "error" }, check: null };
  } finally {
    storeUpdateBusy = false;
    await saveConfig().catch(() => {});
    if (engine) onState(engine.state());
  }
}

// Launch-day check (companion/live-folder.mjs): when the watched file last changed, for the
// Overview status line, and the live game's folder to offer when WoW saves somewhere else.
// Checked at start, after each upload or setup change, and every hour.
let savedFile = null;
let savedFileCheck = 0;
// Several WoW accounts (docs/plans/MULTI_ACCOUNT.md): another account folder of the same install
// with Guilded's data is added by itself, and the window says so once (companion/wow-accounts.mjs).
// foundAccounts: every account folder of the install with its characters, for the window's list.
let foundAccounts = [];
function findAccounts() {
  if (config.wowEnabled === false || !config.watchFile || typeof engineModules?.addFoundAccounts !== "function") return [];
  try {
    return accountsUnder(path.dirname(path.dirname(path.dirname(config.watchFile))), savedNames(), engineModules.isOtherEditionFolder)
      .map((entry) => ({ ...entry, characters: charactersIn(path.dirname(path.dirname(entry.path)), entry.game) }));
  } catch { return []; }
}
const charactersOf = (file) => foundAccounts.find((entry) => samePath(entry.path, file))?.characters ?? [];
function otherAccount() {
  const added = engineModules?.announcedAccount?.(config);
  return added ? { account: added.account, characters: charactersOf(added.path) } : null;
}
async function addAccounts() {
  if (!engine) return;
  const result = engineModules.addFoundAccounts(config, foundAccounts);
  if (!result.added.length) return;
  config = result.config;
  await saveConfig();
  for (const entry of result.added) pushLog({ time: new Date().toISOString(), level: "info", message: E("WoW account {0} found and added, from {1}.", entry.account, entry.path) });
  if (await engine.configure(config)) engine.uploadNow();
  // The app mostly lives in the tray: say it outside the window too (no names while streaming).
  if (Notification.isSupported()) {
    const names = result.added.map((entry) => engineModules.accountLabel({ account: entry.account, characters: charactersOf(entry.path) })).join(", ");
    const notice = new Notification({ title: T("WoW account added"), body: savedFile?.streamerMode?.ids ? T("Click to see it, or to say it is not yours.") : T("{0} syncs by itself now. Click to see it, or to say it is not yours.", names), icon: asset("icon.png") });
    notice.on("click", showWindow);
    notice.show();
  }
}
let lastUploadAt = null;
const french = () => language() === "fr";

async function refreshSavedFile() {
  const ticket = ++savedFileCheck;
  let result = null, addonSeen = null;
  if (config.wowEnabled !== false && config.watchFile) {
    try {
      result = await engineModules.checkSavedFile(config.watchFile, { ignore: config.liveFolderDeclined ?? [] });
      // A build for another edition in this game folder never loads (companion/addon-install.mjs).
      result.addon = await engineModules.checkInstalledAddon(config.watchFile);
      addonSeen = result.addon;
    } catch { /* checked again within the hour */ }
    // The installed addon is read on its own too: a saved-file read that fails must not hide an addon update that is waiting.
    if (!addonSeen) { try { addonSeen = await engineModules.checkInstalledAddon(config.watchFile); } catch { /* checked again soon */ } }
  } else if (config.wowEnabled !== false) {
    // Nothing chosen yet: a fresh PC whose AddOns folder is empty never saves a Guilded.lua to
    // choose. Check the WoW install the app finds so the Problems panel can say so.
    try {
      const found = detectSavedVariables(savedNames(), engineModules.isOtherEditionFolder, wowSearchOptions())[0];
      if (found) { result = { addon: await engineModules.checkInstalledAddon(found.path) }; addonSeen = result.addon; }
      else {
        // WoW installed but never started with this account (Guilded Setup on a fresh PC): the
        // addon can still go in, from the install folder alone.
        const install = searchWow(savedNames(), engineModules.isOtherEditionFolder, wowSearchOptions()).installs[0];
        if (install) { result = { addon: await engineModules.checkInstalledAddon(path.join(install, "_forever_", "WTF", "Account", "-", "SavedVariables", "Guilded.lua")) }; addonSeen = result.addon; }
        // Nothing found: said as searched, so the addon line asks for the WoW folder instead of "Checking…" for ever.
        else result = { addon: null, searched: true };
      }
    } catch { /* checked again later */ }
  }
  addonUpdater().setAddon(addonSeen);
  void addonUpdater().tick();
  if (ticket !== savedFileCheck) return;
  savedFile = result;
  savedFileChecked = true;
  foundAccounts = findAccounts();
  await addAccounts();
  if (engine) { const now = currentState(); trayAndWindowFollow(now.state, now.problems); }
  const candidate = savedFile?.candidate;
  // The app mostly lives in the tray: say it once per folder outside the window too.
  if (candidate && config.liveFolderNotified !== candidate.path) {
    config.liveFolderNotified = candidate.path;
    await saveConfig();
    if (Notification.isSupported()) {
      const notice = new Notification({
        title: french() ? "Vos données WoW sont peut-être ailleurs" : T("Your WoW saved data may have moved"),
        body: french() ? `${candidate.gameFolder} a un fichier plus récent. Cliquez pour changer de dossier.` : T("{0} has a newer file. Click to switch folders.", candidate.gameFolder),
        icon: asset("icon.png")
      });
      notice.on("click", showWindow);
      notice.show();
    }
  }
  if (engine) onState(engine.state());
}

// Problems panel (8.5, companion/problems.mjs): what is wrong right now, each with its fix.
// Whether WoW is open is checked every 20 seconds (tasklist, Windows only); the moment it exits, an addon
// update that was waiting for it runs (maybeAutoUpdateAddon).
let wowRunning = false, wowChecked = false, wowCheckFailed = false;
// A failed or timed-out process list is "unknown", which counts as running: files are never written into a client that may be open.
function checkWowRunning() {
  if (process.platform !== "win32") return;
  execFile("tasklist", ["/FO", "CSV", "/NH", "/FI", "IMAGENAME eq Wow*"], { windowsHide: true, timeout: 15_000 }, (error, stdout) => {
    wowChecked = true; wowCheckFailed = !!error;
    // An unreadable list changes nothing (it is neither an exit nor a start).
    const running = error ? wowRunning : engineModules.wowRunningFrom(stdout);
    if (running !== wowRunning) {
      const exited = wowRunning && !running;
      wowRunning = running;
      if (engine) onState(engine.state());
      if (exited) setTimeout(() => void refreshSavedFile(), 3000);
    }
    // A pending addon update is tried at every look while WoW is surely closed (not only at the moment it exits).
    void addonUpdater().tick();
    // The daily copy of the saved files, only while WoW is surely closed (it may be writing them while it runs).
    if (!error && !running) void maybeDailyBackup();
  });
}
// 4 seconds while an addon update waits for WoW to close (a client closed and reopened inside 20 seconds used to be missed),
// 20 seconds otherwise, and during a back-off after a failed try (the next attempt is its own wait inside the updater).
function scheduleWowCheck() {
  const run = () => { try { checkWowRunning(); } finally { setTimeout(run, addonUpdater().nextLookMs()).unref?.(); } };
  run();
}
let online = true;
function problems(state) {
  if (typeof engineModules?.companionProblems !== "function") return [];
  return engineModules.companionProblems({
    config, state, savedFile, update, version: app.getVersion(), store: STORE_INSTALL, autoUpdate: config.autoUpdate !== false,
    updateAttempts: config.pendingUpdate?.attempts ?? 0, wowRunning, online, diskSpace, settingsSave: settingsSaveState(), addonUpdateFailed: addonUpdater().failed(), updateUnfinished
  });
}
// Install addon / Update addon (8.5, track F3): offered when the watched game folder has no
// Guilded, the wrong build, or one older than this companion (companion-app/addon-installer.cjs).
function addonAction() {
  try {
    return { ...addonInstallerModule().decideAddonInstall({ addon: savedFile?.addon, companionVersion: app.getVersion(), wowRunning, wowEnabled: config.wowEnabled !== false }), installed: savedFile?.addon?.version ?? null };
  } catch { return { action: "none", reason: "error" }; }
}
let shownProblems = "";
function onState(raw) {
  noteDeviceSync(raw);
  const state = { ...raw, zeroSetupFailures, zeroSetup: zeroSetupInfo };
  refreshUpdate(state);
  const status = health(state);
  const found = problems(state);
  win?.webContents.send("state", { state, health: status, update, updateNotice: updateNotice(), savedFile, problems: found, addonAction: addonAction(), otherAccount: otherAccount(), accountRows: accountRowsFor(state) });
  if (tray) {
    // Only problems the member can fix turn the tray red; Guilded's outages stay amber.
    const own = linkIdentity.memberProblems(found);
    const icon = own.length && fs.existsSync(asset("tray-problem.png")) ? "tray-problem.png" : `tray-${own.length ? "error" : status.level}.png`;
    tray.setImage(nativeImage.createFromPath(asset(icon)).resize({ width: 32, height: 32 }));
    tray.setToolTip(`Guilded Companion\n${found.length ? T("{0} problem(s): open to see how to fix", found.length) + "\n" : ""}${M(status.text)}${update ? T("\nUpdate available: {0}", update.version) : ""}${savedFile?.candidate ? T("\nWoW data may have moved: open to check") : ""}`);
  }
  // The red "!" on the taskbar button too, changed only when the list changes.
  const key = linkIdentity.memberProblems(found).map((problem) => problem.id).join(",");
  if (win && key !== shownProblems) {
    shownProblems = key;
    try { win.setOverlayIcon(key ? nativeImage.createFromPath(asset("problem-badge.png")) : null, key ? T("{0} problem(s): open to see how to fix", found.length) : ""); } catch { /* not every Windows shell has overlays */ }
  }
  trayAndWindowFollow(state, found);
  // An upload means the file changed: refresh its date for the status line.
  if (state.lastUpload?.at && state.lastUpload.at !== lastUploadAt) {
    lastUploadAt = state.lastUpload.at;
    void refreshSavedFile();
  }
}

// Automatic setup tries that failed in a row: the window then says why and when it tries again (runZeroSetup).
let zeroSetupFailures = 0;
// What the window shows about automatic setup: { phase: "working" | "ready" | "retry" | "unsupported", reason?, retryAt? }.
let zeroSetupInfo = { phase: "working" };
function currentState() {
  const state = { ...engine.state(), zeroSetupFailures, zeroSetup: zeroSetupInfo };
  return { state, health: health(state), update, savedFile, problems: problems(state), addonAction: addonAction(), updateNotice: updateNotice(), accountRows: accountRowsFor(state) };
}

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createWindow() {
  win = new BrowserWindow({
    // The single window: small and fixed.
    width: 480, height: 600, minWidth: 420, minHeight: 520, resizable: false,
    show: false, autoHideMenuBar: true, backgroundColor: "#15120d",
    title: T("Guilded Companion"), icon: asset("icon.png"),
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, "renderer", "main.html"));
  win.once("ready-to-show", () => { if ((!startHidden && !restartedQuietly) || engineModules.validateConfig(config).length > 0) win.show(); });
  // A Store update prompt (Windows 10 1607-1909) waits for a window the member can see.
  win.on("show", () => { if (storePromptPending) { storePromptPending = false; config.storeUpdateCheckedAt = undefined; void maybeStoreUpdate(); } });
  win.on("minimize", () => { minimizedAt = Date.now(); });
  win.on("restore", () => { minimizedAt = null; });
  win.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    win.hide();
  });
  // Links open in the browser, never inside the app.
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url)) void shell.openExternal(url); return { action: "deny" }; });
}

// The tray status line and the window's "open by itself" rule share the window's own model (redo C3).
function statusInput(state, found) {
  return { config, state, problems: found, savedFile, addonAction: addonAction(), wowRunning, update, updateNotice: updateNotice(), otherAccount: otherAccount() };
}
function statusWords(text) {
  const [key, ...values] = Array.isArray(text) ? text : [];
  return typeof key === "string" ? T(key, ...values) : "";
}
/** One short line for the tray: what needs the member, else the first line that is not green, else "all good". */
function trayStatusLine(status) {
  if (status.needsYou) return statusWords(status.needsYou.text);
  const worst = status.lines.find((entry) => entry.tone === "bad") ?? status.lines.find((entry) => entry.tone === "warn");
  return worst ? statusWords(worst.text) : T("Everything is working.");
}
let trayLine = "";
let autoOpenLatch = { key: "", openedAt: 0 };
let savedFileChecked = false;
function trayAndWindowFollow(state, found) {
  if (!engineModules?.mainStatus) return;
  const status = engineModules.mainStatus(statusInput(state, found));
  const line = trayStatusLine(status);
  if (tray && line !== trayLine) { trayLine = line; buildTrayMenu(); }
  // The window opens by itself only when something needs the member: once per problem, after the first
  // saved-file check has answered (even when it found no WoW), and not more than every 30 minutes.
  const decision = engineModules.autoOpenDecision(autoOpenLatch, status, { checked: savedFileChecked, now: Date.now(), visible: !!win && win.isVisible() });
  if (decision.open && !win) return;
  if (decision.open) showWindow();
  autoOpenLatch = decision.latch;
}

function buildTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: trayLine || T("Everything is working."), enabled: false },
    { type: "separator" },
    { label: T("Open Guilded Companion"), click: showWindow },
    { label: T("Sync now"), click: () => { engine.uploadNow(); void engine.refreshStandings(); } },
    // The answer is shown in the window, under Advanced.
    { label: T("Check for updates now"), click: () => { showWindow(); win?.webContents.send("check-updates-requested"); } },
    {
      label: T("Start with Windows"), type: "checkbox", checked: autostartOn(),
      click: (item) => { void setAutostart(item.checked); }
    },
    { label: T("Quit (stops sending data)"), click: () => { quitting = true; app.quit(); } }
  ]));
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(asset("tray-setup.png")).resize({ width: 32, height: 32 }));
  tray.setToolTip(T("Guilded Companion"));
  tray.on("click", showWindow);
  buildTrayMenu();
  // Rebuilt on right-click so the Start with Windows tick is current.
  tray.on("right-click", buildTrayMenu);
}

// Store build (9.0.8): the package startup task (store-startup.cjs), never a Run registry entry.
// Its last known state; null until Windows answered.
let storeStartupOn = null;
// Direct download: what the Windows Run key really holds (autostart.cjs), read at start and every 5 minutes.
// Electron's getLoginItemSettings() is only a fallback and must be asked with the same args the entry was written with.
let directStartupOn = null, autostartReadWarned = false;
// A failed or timed-out reg query is "unknown": the state we knew stays, and the failure is logged once.
async function refreshAutostart() {
  if (STORE_PACKAGE) return;
  const state = await autostart.readState({ exePath: process.execPath });
  if (state) {
    directStartupOn = state.on; autostartReadWarned = false;
    // Keep exactly one Run entry: a stale `electron.app.Electron` pointing at this exe is removed.
    if (state.entries.some((entry) => entry.name !== autostart.CANONICAL_NAME)) {
      const tidied = await autostart.tidy({ exePath: process.execPath, electronSet: (value) => app.setLoginItemSettings({ openAtLogin: value, args: autostart.ARGS }) }).catch(() => null);
      if (tidied?.removed.length) { directStartupOn = tidied.on; updateLine(`autostart: removed stale Windows startup entries (${tidied.removed.join(", ")}); one entry kept`); }
    }
    return;
  }
  if (!autostartReadWarned) {
    autostartReadWarned = true;
    updateLine("autostart: the Windows Run key could not be read; the Start with Windows box keeps its last known state");
  }
}
function autostartOn() {
  return STORE_PACKAGE ? storeStartupOn === true : (directStartupOn ?? app.getLoginItemSettings({ args: autostart.ARGS }).openAtLogin);
}

async function setAutostart(on) {
  if (STORE_PACKAGE) {
    const startup = require("./store-startup.cjs");
    const result = await startup.setStoreStartup(!!on);
    storeStartupOn = result.on;
    if (result.needsSettings) {
      // Windows keeps this choice (turned off in Windows settings, or by a policy): open the page where the member decides.
      pushLog({ time: new Date().toISOString(), level: "warn", message: E("Windows did not let Guilded Companion change Start with Windows ({0}). Turn Guilded Companion on or off in Windows Settings > Apps > Startup.", result.state ?? "no answer") });
      void startup.openStartupSettings(shell).catch(() => {});
    }
    return storeStartupOn;
  }
  // Writes or removes every entry the companion or its installer ever created, then reports what Windows has.
  const result = await autostart.apply(!!on, { exePath: process.execPath, electronSet: (value) => app.setLoginItemSettings({ openAtLogin: value, args: autostart.ARGS }) });
  if (result !== null) directStartupOn = result;
  return autostartOn();
}

// The Store build starts with Windows by default too (9.0.8; Store installs before it never could, so
// they are asked once with their own flag). A member who turned it off in Windows stays off.
async function storeStartupFirstRun() {
  const startup = require("./store-startup.cjs");
  if (!config.storeStartupAsked) {
    config.storeStartupAsked = true;
    await saveConfig();
    const result = await startup.setStoreStartup(true);
    storeStartupOn = result.on;
    pushLog({ time: new Date().toISOString(), level: result.on ? "info" : "warn", message: result.on ? E("Start with Windows is on: Guilded Companion starts when you sign in to Windows, so your runs always reach Discord.")
      : E("Start with Windows is off ({0}). Turn Guilded Companion on in Windows Settings > Apps > Startup so your runs reach Discord without opening the app.", result.state ?? "no answer") });
  } else {
    storeStartupOn = startup.isOn(await startup.startupState());
  }
}

// "Clean my computer": stop watching, turn off Start with Windows (so the
// registry Run key does not outlive this install), delete the saved config
// (bot address, upload token, companion credential) and Electron's cache
// under userData, then quit. Uninstalling normally (Add/Remove Programs)
// does the same via the nsis "deleteAppDataOnUninstall" option and
// installer.nsh, for anyone who uninstalls without opening the app first.
async function removeAllDataAndQuit(skipPrompt = false) {
  const choice = skipPrompt ? 1 : dialog.showMessageBoxSync(win ?? undefined, {
    type: "warning",
    buttons: [T("Cancel"), T("Remove and quit")],
    defaultId: 0,
    cancelId: 0,
    title: T("Remove all data?"),
    message: T("Stop the companion and remove its saved data from this PC?"),
    detail: T("This revokes your saved online connections, turns off Start with Windows and deletes your local settings and unsent data. Your game files are untouched.")
  });
  if (choice !== 1) return false;
  // Stop requests before revocation, including any outstanding sign-in.
  signIn?.controller.abort(); signIn = null;
  await engine.stop();
  const revocation = await engineModules.revokeSavedConnections(config);
  if (revocation.failed) {
    dialog.showMessageBoxSync(win ?? undefined, {
      type: "warning", buttons: [T("OK")],
      message: T("Some online connections could not be revoked."),
      detail: T("Local data will still be removed. Revoke those connections on the Connected devices page of the Guilded website when the server is reachable.")
    });
  }
  await setAutostart(false);
  installerHandedOff = true; // removing data: never start an installer on the way out
  if (storeConfig) await storeConfig.flush().catch(() => {}); // A failed save has settled; deletion must still work.
  quitting = true;
  // config.json (the token and companion credential) first and on its own:
  // it has no open handle, unlike Chromium's cache files below, which can
  // still be locked while this process is exiting and would otherwise abort
  // the whole recursive delete before reaching it.
  try {
    fs.rmSync(configFile(), { force: true });
  } catch (error) {
    pushLog({ time: new Date().toISOString(), level: "error", message: E("Could not remove the saved settings file: {0}", engineModules.describeError(error)) });
  }
  try {
    fs.rmSync(app.getPath("userData"), { recursive: true, force: true });
  } catch { /* best effort: leftover cache files, not sensitive */ }
  // The Store sign-in is not offered again after a deliberate wipe.
  try { fs.mkdirSync(app.getPath("userData"), { recursive: true }); fs.writeFileSync(path.join(app.getPath("userData"), require("./store-migrate.cjs").IMPORT_MARKER), new Date().toISOString()); } catch { /* best effort */ }
  exitFlushed = true;
  app.quit();
  return true;
}


// The installer asks a running companion to close (installer.nsh customCheckAppRunning) by writing
// quit-for-update in the data folder; nothing is started, so no second window flashes. The
// companion checks for it every second, saves its settings and quits. --quit-for-update on a second
// launch still works the same way.
const QUIT_REQUEST_FILE = "quit-for-update";
const quitRequestPath = () => path.join(app.getPath("userData"), QUIT_REQUEST_FILE);
function quitForUpdate(source) {
  if (quitting) return;
  // before-quit flushes the settings; nothing is written after that.
  const entry = { time: new Date().toISOString(), level: "info", message: E("Closing for an update ({0}).", source) };
  pushLog(entry);
  installerHandedOff = true; // an installer is already running: never start the quit-time one
  quitting = true;
  app.quit();
}
function checkQuitRequest() {
  try {
    if (!fs.existsSync(quitRequestPath())) return;
    fs.rmSync(quitRequestPath(), { force: true });
  } catch { return; }
  quitForUpdate("installer request");
}
app.on("second-instance", (event, argv) => {
  if (Array.isArray(argv) && argv.includes(QUIT_FOR_UPDATE)) { quitForUpdate("second launch"); return; }
  showWindow();
});

// A startup failure must be loud: otherwise the process lives on with no
// window and no tray, holding the single-instance lock, so every later launch
// quits silently and the installer reports the app as "already running".
// True once start-up reached the window and tray.
let startupDone = false;
function failStartup(error) {
  // An update's trial (FAST_ROLLBACK): restart at once instead of showing the box, so the previous version can come back.
  if (!startupDone) {
    try {
      if (rollback.relaunchAfterFailedStart({ dir: app.getPath("userData"), current: app.getVersion() })) {
        pushLog({ time: new Date().toISOString(), level: "error", message: E("Update failed: {0}", error instanceof Error ? error.message : String(error)) });
        app.relaunch();
        app.exit(1);
        return;
      }
    } catch { /* show the box below */ }
  }
  dialog.showErrorBox(T("Guilded Companion could not start"), T("{0}\n\nReinstall Guilded Companion. If this keeps happening, send this message to your guild's officers.", error?.stack ?? error));
  app.exit(1);
}

app.whenReady().then(async () => {
  try {
    try {
      fs.mkdirSync(app.getPath("userData"), { recursive: true });
      const log = path.join(app.getPath("userData"), "startup.log");
      // Kept across starts so the start before this one can still be read; one older file is kept.
      if (fs.existsSync(log) && fs.statSync(log).size > 256 * 1024) fs.renameSync(log, log + ".1");
      runLog().raw(`----- ${new Date().toISOString()} start, pid ${process.pid} -----`);
    } catch { /* diagnostics only */ }
    // A request left by an installer that finished while no companion ran is not for this start.
    try { fs.rmSync(quitRequestPath(), { force: true }); } catch { /* none */ }
    setInterval(checkQuitRequest, 1000).unref?.();
    pushLog({ time: new Date().toISOString(), level: "info", message: E("Starting Guilded Companion {0} from {1} (packaged: {2}, Store: {3}, data folder: {4}, arguments: {5}).", app.getVersion(), process.execPath, app.isPackaged ? "yes" : "no", STORE_INSTALL ? "yes" : "no", app.getPath("userData"), args.join(" ") || "none") });
    pushLog({ time: new Date().toISOString(), level: "info", message: E("Launch: working folder {0}, APPDATA {1}, user {2}, started by the installer: {3}.", process.cwd(), process.env.APPDATA || "?", process.env.USERNAME || "?", launchedByInstaller ? "yes" : "no") });
    // (10.0.1) A Store copy on a PC that also has the website install starts that one instead (store-copy.cjs).
    if (handOffToWebsiteInstall()) return;
    // Started by the installer (9.0 release blocker): the old companion may still be closing. Wait
    // until it is gone before reading the settings, so this start reads and saves them normally.
    if (launchedByInstaller) await waitForOtherCompanions();
    storeConfig = require("./store-config.cjs").createStoreConfig(safeStorage, { log: settingsLog });
    setInterval(noteSaveState, 10_000).unref?.();
    engineModules = await loadEngineModules();
    engineModules.setCompanionVersion(app.getVersion()); // x-companion-version on every API request (docs/COMPAT_POLICY.md)
    await loadConfig();
    // Diagnostics (9.0 release blocker): say if a start-up step left the settings blank.
    const setUp = !configLoadModule().isUnset(config);
    const checkStep = (step) => { if (setUp && configLoadModule().isUnset(config)) pushLog({ time: new Date().toISOString(), level: "error", message: E("Settings became blank after {0}; the saved file was not changed.", step) }); };
    await repairSavedConfig(); checkStep("repairSavedConfig");
    const handedToInstaller = await startupUpdateStep();
    pushLog({ time: new Date().toISOString(), level: "info", message: handedToInstaller ? E("Start-up update step: a downloaded update is installing; this start ends here.") : E("Start-up update step: nothing to install.") });
    if (handedToInstaller) return;
    checkStep("startupUpdateStep");
    try { const preference = JSON.parse(fs.readFileSync(path.join(app.getPath("userData"), "language.json"), "utf8")); if (["en", "fr"].includes(preference.language)) selectedLanguage = preference.language; } catch { /* use system language */ }
    config.poeJournalFile = profileJournalFile();
    engine = engineModules.createProfileEngine(config, {
      profileConfig: (id, current) => ({ ...current, poeJournalFile: path.join(app.getPath("userData"), id === "default" ? "poe-journal.json" : `poe-journal-${id}.json`) }),
      onLog: (entry) => pushLog(entry),
      onState,
      onGroupJoins: (joins) => inviteHelper()(joins),
      // A copy of the member's saved files before Standings.lua (or Accepted.lua) is replaced, at most once an hour.
      beforeStandingsWrite: (engineConfig) => backupSavedData("standings", { folders: backupFolders(engineConfig), minIntervalMs: savedBackups().STANDINGS_INTERVAL_MS })
    });
    await refreshAutostart();
    restartedQuietly = readRestartMarker();
    pushLog({ time: new Date().toISOString(), level: "info", message: E("Ready: {0} connection(s), signed in: {1}, restarted after an update: {2}.", configLoadModule().configSummary(config).connections, configLoadModule().configSummary(config).signedIn ? "yes" : "no", require("./run-log.cjs").restartedText(restartedQuietly, STORE_INSTALL)) });
    createWindow();
    createTray();
    startupDone = true;
    startDiscordStatus();
  } catch (error) {
    failStartup(error);
    return;
  }
  // First run: start with Windows by default, since the whole point is that it just works.
  if (app.isPackaged && !config.autostartAsked) {
    config.autostartAsked = true;
    await saveConfig();
    if (!STORE_PACKAGE) await setAutostart(true);
  }
  if (STORE_PACKAGE) void storeStartupFirstRun().catch((error) => pushLog({ level: "error", time: new Date().toISOString(), message: error.message }));
  await engine.start();
  powerMonitor.on("suspend", () => { void engine.suspend().catch(error => pushLog({ level: "error", time: new Date().toISOString(), message: error.message })); });
  powerMonitor.on("resume", () => { void engine.resume().catch(error => pushLog({ level: "error", time: new Date().toISOString(), message: error.message })); });
  onState(engine.state());
  void refreshSavedFile();
  // Zero-setup companion: no sign-in needed to start syncing (tried again every 5 minutes until it works).
  // 9.1.4: a Discord sign-in left in a Store copy on this PC is taken over once, so the device claim runs.
  // It runs beside the automatic setup, not before it, and only once per PC (a marker file), so it never delays start-up.
  // Each try has a deadline and a failed one comes back within 30 s, then less often (runZeroSetup); never a spinner without end.
  runZeroSetup();
  // (10.0.1) Then a Store copy still on this PC is removed (after the sign-in import, which reads the Store copy's folder).
  void importStoreSignIn().catch((error) => pushLog({ level: "warn", time: new Date().toISOString(), message: E("The Microsoft Store sign-in could not be imported: {0}", error instanceof Error ? error.message : String(error)) }))
    .finally(() => void removeStoreCopy().catch((error) => pushLog({ level: "warn", time: new Date().toISOString(), message: E("The Microsoft Store copy could not be removed: {0}", error instanceof Error ? error.message : String(error)) })));
  if (!STORE_PACKAGE) setInterval(() => void refreshAutostart(), 5 * 60 * 1000).unref?.();
  // Every 5 minutes: a few file dates, so a /reload that did not save Guilded.lua shows up soon.
  setInterval(() => void refreshSavedFile(), 5 * 60 * 1000);
  scheduleWowCheck();
  // Look for a newer release shortly after start, then every few hours.
  setTimeout(() => void checkForUpdate(), 20_000);
  setInterval(() => void checkForUpdate(), updates.CHECK_INTERVAL_MS);
  // A downloaded update waits only for a quiet moment: looked at every 10 minutes, no network needed.
  setInterval(() => void installWhenIdle().catch((error) => updateLine(`install when idle failed: ${error instanceof Error ? error.message : String(error)}`)), 10 * 60 * 1000).unref?.();
  // Store build (F5): look for a Store update a few minutes after start, then every 30 minutes;
  // store-update.cjs keeps it to once every 6 hours and never while WoW runs.
  if (STORE_INSTALL) {
    setTimeout(() => void maybeStoreUpdate(), 3 * 60 * 1000);
    setInterval(() => void maybeStoreUpdate(), 30 * 60 * 1000);
  }

  if (screenshotPath) {
    const capture = () => setTimeout(async () => {
      try {
        const image = await win.webContents.capturePage();
        fs.writeFileSync(screenshotPath, image.toPNG());
        quitting = true;
        app.quit();
      } catch (error) {
        // This timer is outside the startup promise. A failed diagnostic must
        // release the single-instance lock and report failure to its caller.
        console.error("Guilded Companion screenshot failed:", error);
        quitting = true;
        app.exit(1);
      }
    }, 3500);
    // Startup awaits can let the renderer finish before this point.
    if (win.webContents.isLoading()) win.webContents.once("did-finish-load", capture);
    else capture();
    win.show();
  }
}).catch(failStartup);

app.on("window-all-closed", () => { /* stay in the tray */ });
let exitFlushed = false;
app.on("before-quit", event => {
  quitting = true;
  if (storeConfig && !exitFlushed) {
    event.preventDefault();
    storeConfig.flush().then(() => { exitFlushed = true; app.quit(); }).catch(error => {
      quitting = false;
      pushLog({ time: new Date().toISOString(), level: "error", message: E("Settings could not be saved: {0}", error.message) });
      dialog.showErrorBox(T("Guilded Companion could not save settings"), error.message);
    });
  }
});

registerIpc("get-all", () => ({ otherAccount: otherAccount(), focus: { poeTracking: engineModules.poeTracking === true }, config: require("./ipc-security.cjs").rendererConfig(config), language: language(), logs, ...currentState(), storePackage: STORE_PACKAGE, autostart: autostartOn(), version: app.getVersion() }));


registerIpc("set-language", (_event, value) => {
  if (!["en", "fr"].includes(value)) throw new Error("Unsupported language");
  const file = path.join(app.getPath("userData"), "language.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ language: value }));
  selectedLanguage = value;
  if (engine) onState(engine.state());
  return value;
});


// The Overview prompt: watch the live game's file instead (the page words the result), or keep
// this folder and never be asked about that file again.
registerIpc("switch-live-folder", async () => {
  const candidate = savedFile?.candidate;
  if (!candidate) return { ok: false, path: null };
  config = { ...config, watchFile: candidate.path };
  await saveConfig();
  pushLog({ time: new Date().toISOString(), level: "info", message: E("Saved-data file switched to {0} ({1}).", candidate.path, candidate.reason === "beta" ? E("the beta folder is no longer used") : E("the previous file had not changed for 3 days")) });
  const started = await engine.configure(config);
  await refreshSavedFile();
  return { ok: started, path: candidate.path };
});
// "WoW account added": OK keeps it; Not mine stops it for good. The file is the one this process
// added, never a path from the window.
async function answerOtherAccount(yes) {
  const asked = engineModules.announcedAccount(config);
  if (!asked) return { ok: false, account: null };
  config = engineModules.settleAccount(config, asked.path, yes);
  await saveConfig();
  if (!yes) pushLog({ time: new Date().toISOString(), level: "info", message: E("WoW account {0} is not synced (not this member's).", asked.account) });
  const ok = yes ? true : await engine.configure(config);
  onState(engine.state());
  return { ok, account: engineModules.accountLabel({ account: asked.account, characters: charactersOf(asked.path) }) };
}
// Settings › Your WoW folder (plan step 2): a line per account, with a switch beside each further one.
function accountRowsFor(state) {
  try { return typeof engineModules?.accountRows === "function" ? engineModules.accountRows(config, state?.accounts ?? [], foundAccounts) : []; } catch { return []; }
}
registerIpc("account-yes", () => answerOtherAccount(true));
registerIpc("account-no", () => answerOtherAccount(false));

registerIpc("open-storage-settings", () => shell.openExternal("ms-settings:storagesense"));
registerIpc("open-update", () => shell.openExternal(STORE_PACKAGE ? updates.STORE_LISTING : update?.url || updates.RELEASES_PAGE));

// "Update now" (7.2): download the checked installer, run it silently and quit; the installer
// restarts the companion. Settings, the Discord link and the queue stay in the user data folder.
let installing = false;
registerIpc("set-auto-update", async (_event, on) => {
  config.autoUpdate = on;
  if (!on) forgetPendingUpdate(config.pendingUpdate?.file);
  await saveConfig();
  if (on) void checkForUpdate();
  // Store build: turning it back on looks for a Store update now (still never while WoW runs).
  if (on && STORE_INSTALL) { config.storeUpdateCheckedAt = undefined; void maybeStoreUpdate(); }
  return on;
});
registerIpc("install-update", async () => {
  if (STORE_PACKAGE) {
    await shell.openExternal(updates.STORE_LISTING);
    return { ok: true, action: "store", message: T("Microsoft Store opened at Guilded Companion. Choose Update there (or Get updates in the Library).") };
  }
  if (installing) return { ok: false, message: T("The update is already downloading.") };
  installing = true;
  let handedOff = false;
  try {
    // Already downloaded and checked in the background: install it now, no second download.
    const staged = app.isPackaged ? updates.inspectPending({ pending: config.pendingUpdate, current: app.getVersion(), directory: updateDirectory(), requireSigned: signatureRequired() }) : { action: "none" };
    if (staged.action === "install") {
      const disk = checkDisk();
      if (!disk.ok) return { ok: false, message: lowDiskMessage(disk) };
      config.pendingUpdate = { ...config.pendingUpdate, attempts: (config.pendingUpdate.attempts ?? 0) + 1 };
      await saveConfig();
      beginUpdateTrial(staged.version, staged.file, config.pendingUpdate?.sha256);
      try { await updates.launchInstaller(staged.file, spawn); } catch (error) { abortUpdateTrial(); throw error; }
      pushLog({ time: new Date().toISOString(), level: "info", message: E("Installer started for Guilded Companion {0}; restarting the companion.", staged.version) });
      handedOff = true;
      installerHandedOff = true;
      quitting = true;
      setTimeout(() => app.quit(), 500);
      return { ok: true, action: "installing", message: T("Installing Guilded Companion {0}. It restarts by itself in a moment.", staged.version) };
    }
    // Retry metadata on click, including when the startup GitHub request failed.
    await checkForUpdate();
    if (!latestRelease) return { ok: false, message: T("Could not verify available updates. Try again when the release service is reachable.") };
    const selected = update;
    if (!selected) return { ok: true, action: "current", message: T("Your companion is up to date.") };
    const disk = checkDisk();
    if (selected.installer && !disk.ok) return { ok: false, message: lowDiskMessage(disk) };
    if (!selected.installer) {
      await shell.openExternal(selected.url || updates.RELEASES_PAGE);
      pushLog({ time: new Date().toISOString(), level: "info", message: E("Update download page opened; run the installer from that page to finish updating.") });
      return { ok: true, action: "download-page", message: T("The download page opened. Download and run the installer to finish updating.") };
    }
    const target = path.join(app.getPath("temp"), selected.installer.name);
    pushLog({ time: new Date().toISOString(), level: "info", message: E("Downloading Guilded Companion {0} and verifying its checksum.", selected.version) });
    let shown = -1;
    await updates.downloadInstaller(selected.installer, target, { onProgress: (share) => {
      const percent = Math.floor(share * 100);
      if (percent !== shown && percent % 5 === 0) { shown = percent; win?.webContents.send("update-progress", percent); }
    } });
    await saveConfig();
    // NSIS (electron-builder): /S silent, --updated keeps it an upgrade, --force-run starts the new version.
    beginUpdateTrial(selected.version, target, selected.installer.sha256);
    try { await updates.launchInstaller(target, spawn); } catch (error) { abortUpdateTrial(); throw error; }
    pushLog({ time: new Date().toISOString(), level: "info", message: E("Installer started for Guilded Companion {0}; restarting the companion.", selected.version) });
    handedOff = true;
    installerHandedOff = true;
    quitting = true;
    setTimeout(() => app.quit(), 500);
    return { ok: true, action: "installing", message: T("Installing Guilded Companion {0}. It restarts by itself in a moment.", selected.version) };
  } catch (error) {
    pushLog({ time: new Date().toISOString(), level: "error", message: E("Update failed: {0}", error instanceof Error ? error.message : String(error)) });
    return { ok: false, message: T("The update could not be installed: {0} Try again, or use the download page.", error instanceof Error ? error.message : String(error)) };
  } finally {
    if (!handedOff) installing = false;
  }
});


// Zero-setup companion (owner decision, 9 November 2026; docs/ZERO_SETUP_COMPANION.md). With no
// Discord sign-in anywhere, the companion finds the WoW folder, gets a device key from the bot (kept
// in these encrypted settings) and syncs: the bot picks the server from the character's in-game
// guild and keeps the characters as "reported". Sign-in stays optional; an install that is already
// signed in is never changed here.
// (9.1.4) The Store companion's Discord sign-in, for an install that so far has only a device key.
// Windows' DPAPI opens the Store folder's own key; nothing is copied, deleted or sent anywhere.
// (10.0.1) One companion per PC (store-copy.cjs). Store build: a website install on this PC is started instead of this copy.
function handOffToWebsiteInstall() {
  if (!STORE_PACKAGE) return false;
  try {
    const exe = storeCopy().directInstallExe(process.env.LOCALAPPDATA);
    const marker = path.join(app.getPath("userData"), storeCopy().HANDOFF_FILE);
    let last = null;
    try { last = JSON.parse(fs.readFileSync(marker, "utf8")).at ?? null; } catch { /* none */ }
    const decision = storeCopy().decideHandoff({ store: true, platform: process.platform, directExists: !!exe && fs.existsSync(exe), lastHandoffAt: last });
    if (decision.action !== "handoff") {
      if (decision.reason === "handed-off-recently") pushLog({ time: new Date().toISOString(), level: "warn", message: E("The website install of Guilded Companion did not stay open; this Microsoft Store copy runs instead.") });
      return false;
    }
    fs.writeFileSync(marker, JSON.stringify({ at: new Date().toISOString() }));
    const child = spawn(exe, storeCopy().handoffArgs(args), { detached: true, stdio: "ignore", windowsHide: false });
    child.on("error", () => { /* the guard lets the next start run this copy */ });
    child.unref();
    pushLog({ time: new Date().toISOString(), level: "info", message: E("This PC also has the website install of Guilded Companion, which updates itself: it was started instead of this Microsoft Store copy.") });
    setTimeout(() => app.quit(), 500);
    return true;
  } catch { return false; }
}
// Website build: a Store copy left on this PC (its removal at install time failed, or it was installed again later)
// opened instead of this one and stayed on an old version. Removed with the installer's own script, at most once a day.
async function removeStoreCopy() {
  const marker = path.join(app.getPath("userData"), storeCopy().CLEANUP_FILE);
  let last = null;
  try { last = JSON.parse(fs.readFileSync(marker, "utf8")).at ?? null; } catch { /* none */ }
  const decision = storeCopy().decideStoreCleanup({ platform: process.platform, packaged: app.isPackaged, store: STORE_INSTALL, lastAttemptAt: last });
  if (decision.action !== "check") return;
  const script = path.join(process.resourcesPath, "replace-store.ps1");
  if (!fs.existsSync(script)) return;
  const code = await new Promise((resolve) => {
    const child = execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script], { windowsHide: true, timeout: 120_000 }, (error) => resolve(error ? (typeof error.code === "number" ? error.code : -1) : 0));
    child.on("error", () => resolve(-1));
  });
  try { fs.writeFileSync(marker, JSON.stringify({ at: new Date().toISOString(), code })); } catch { /* tried again at the next start */ }
  const result = storeCopy().cleanupResult(code);
  if (result.removed) pushLog({ time: new Date().toISOString(), level: "ok", message: E("The old Microsoft Store copy of Guilded Companion (Guild Sync Companion) was removed, so only this one opens. Its settings were kept.") });
  else if (result.kind === "failed") pushLog({ time: new Date().toISOString(), level: "warn", message: E("The Microsoft Store copy of Guilded Companion (Guild Sync Companion) is still installed and could not be removed. Remove it in Windows Settings > Apps so only this one opens.") });
}
async function importStoreSignIn() {
  if (STORE_PACKAGE || !engine || signIn || configLoadModule().configSummary(config).signedIn) return false;
  const found = await require("./store-migrate.cjs").importStoreCredential({
    config, userData: app.getPath("userData"), localAppData: process.env.LOCALAPPDATA, appData: process.env.APPDATA,
    readSettings: (dir) => require("./store-decrypt.cjs").readStoreSettings(dir, { unprotect: dpapiUnprotect })
  });
  if (!found || signIn || configLoadModule().configSummary(config).signedIn) return false;
  config = { ...config, ...found.patch };
  await saveConfig();
  await engine.configure(config);
  pushLog({ time: new Date().toISOString(), level: "info", message: E("Discord sign-in was taken over from the Microsoft Store version ({0}); the device key was kept.", found.from) });
  return true;
}
function dpapiUnprotect(blob) {
  const script = "Add-Type -AssemblyName System.Security; [Convert]::ToBase64String([System.Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($input.ReadLine()), $null, 'CurrentUser'))";
  return new Promise((resolve, reject) => {
    const child = execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, timeout: 20_000 }, (error, stdout) => error ? reject(error) : resolve(Buffer.from(String(stdout).trim(), "base64")));
    child.stdin.end(blob.toString("base64") + String.fromCharCode(10));
  });
}
let zeroSetupRunning = false;
/** Saves what automatic setup found. False when a sign-in finished or started meanwhile (it wins). */
async function applyZeroSetup(fields) {
  if (configLoadModule().configSummary(config).signedIn || signIn) return false;
  const next = { ...config, ...fields, device: true };
  const changed = ["uploadUrl", "watchFile", "deviceSecret", "device"].some((key) => next[key] !== config[key]);
  if (!changed) return true;
  config = { ...config, uploadUrl: next.uploadUrl, watchFile: next.watchFile, deviceSecret: next.deviceSecret, device: true };
  await saveConfig();
  await engine.configure(config);
  void refreshSavedFile();
  return true;
}
/**
 * One automatic setup try (zero-setup companion, docs/ZERO_SETUP_COMPANION.md). No sign-in is ever needed.
 * Since 9.6.0 the device key comes first and is saved at once: the companion is ready as soon as it has one,
 * and the WoW folder (which a new member may not have yet, before the first login and /reload) is looked for after.
 * @returns {Promise<"ready" | "unsupported" | "skipped" | "busy">} throws when Guilded could not be reached.
 */
async function zeroSetupStep() {
  if (!engine || signIn) return "skipped";
  if (zeroSetupRunning) return "busy";
  const summary = configLoadModule().configSummary(config);
  if (summary.signedIn || config.personal || config.wowEnabled === false || config.zeroSetupOff === true) return "skipped";
  zeroSetupRunning = true;
  try {
    const next = { uploadUrl: config.uploadUrl || engineModules.HOSTED_UPLOAD_URL, watchFile: config.watchFile, deviceSecret: config.deviceSecret };
    // The bot no longer knows this key (its data was reset): get a new one.
    if (/device key is not known/.test(String(engine.state()?.uploadError ?? ""))) delete next.deviceSecret;
    if (!engineModules.deviceSync.hasDeviceKey(next)) {
      const registered = await engineModules.deviceSync.registerDevice(next);
      if (!registered.ok) {
        // An older bot without zero-setup: Sign in with Discord still works as before.
        if (!registered.unsupported) throw new Error(registered.message);
        return "unsupported";
      }
      next.deviceSecret = registered.deviceSecret;
      pushLog({ time: new Date().toISOString(), level: "info", message: E("This companion got its own device key: it syncs without Discord sign-in.") });
    }
    if (!(await applyZeroSetup(next))) return "skipped";
    if (!config.watchFile) {
      try {
        const detected = await detectSavedVariables(savedNames(), engineModules.isOtherEditionFolder, wowSearchOptions());
        const found = detected.filter((entry) => entry.exists);
        const chosen = pickPrimaryAccount(found) || (found.length === 0 ? pickSavedVariables(detected.filter((entry) => !/beta/i.test(entry.game))) : null);
        // Not found (or several accounts): the window offers one folder picker; nothing else to choose.
        if (chosen) await applyZeroSetup({ watchFile: chosen.path });
      } catch (error) {
        pushLog({ time: new Date().toISOString(), level: "warn", message: E("The WoW folder could not be searched: {0}", error instanceof Error ? error.message : String(error)) });
      }
    }
    return "ready";
  } finally {
    zeroSetupRunning = false;
  }
}
let zeroSetupTimer = null;
/** Runs one automatic setup try now (start-up, Try again, a chosen folder, sign-out) and plans the next one. */
function runZeroSetup() {
  if (!engine || !engineModules) return;
  clearTimeout(zeroSetupTimer);
  zeroSetupTimer = null;
  const sync = engineModules.deviceSync;
  const ready = sync.hasDeviceKey(config) && config.device === true;
  if (!ready && zeroSetupInfo.phase !== "working") { zeroSetupInfo = { phase: "working" }; onState(engine.state()); }
  void sync.withZeroSetupDeadline(zeroSetupStep()).then((outcome) => outcome, (error) => ({ error })).then((outcome) => {
    const after = sync.zeroSetupAfter(outcome, { failures: zeroSetupFailures, watchFile: Boolean(config.watchFile) });
    const changed = (after.info && JSON.stringify(after.info) !== JSON.stringify(zeroSetupInfo)) || after.failures !== zeroSetupFailures;
    if (outcome?.error) pushLog({ level: "warn", time: new Date().toISOString(), message: E("Automatic setup will try again at {0}: {1}", new Date(Date.now() + after.delayMs).toLocaleTimeString(), outcome.error instanceof Error ? outcome.error.message : String(outcome.error)) });
    zeroSetupFailures = after.failures;
    if (after.info) zeroSetupInfo = after.info;
    if (changed) onState(engine.state());
    zeroSetupTimer = setTimeout(runZeroSetup, after.delayMs);
    zeroSetupTimer.unref?.();
  });
}

// "Advanced: choose server": when several Discord servers set up the same in-game guild ("" = automatic).
registerIpc("device-choose-server", async (_event, discordId) => {
  if (!engineModules.isDeviceMode(config)) return { ok: false, message: T("Signed-in companions choose their server when they sign in.") };
  config = { ...config, deviceServer: discordId || undefined };
  await saveConfig();
  await engine.configure(config);
  engine.uploadNow();
  return { ok: true, message: T("Saved. Syncing now.") };
});

// A pairing code or a Discord sign-in: both end with the same credential and settings.
async function applyPairing(next, result) {
  if (!result.ok) return result;
  // A sign-in that matched no server answers "public leaderboards only". Applying it to a PC that
  // syncs a guild would stop that sync without a word: keep the guild settings and say what to do.
  // Only a leaderboards choice the member made on the page (personalChosen, newer bots) replaces them.
  if (result.personal && result.personalChosen !== true && syncsGuild()) {
    void Promise.resolve(engineModules.revokeSavedConnections?.({ uploadUrl: result.uploadUrl || next?.uploadUrl || config.uploadUrl || engineModules.HOSTED_UPLOAD_URL, companionCredential: result.companionCredential, guildDiscordId: "" })).catch(() => {});
    pushLog({ time: new Date().toISOString(), level: "warn", message: E("The sign-in was for public leaderboards only, so it was not applied: this PC keeps its guild sync.") });
    return { ok: false, message: T("Nothing changed: that sign-in was for public leaderboards only, which would stop this PC's guild sync. Sign in with the Discord account that is in your guild's Discord server, or join that server first.") };
  }
  // Zero-setup companion: the sign-in claims this PC's device key, so what it reported becomes the
  // member's (confirmed by the next, signed-in upload). The device key is not needed afterwards.
  if (engineModules.deviceSync.hasDeviceKey(config) && !result.personal) {
    const claimed = await engineModules.deviceSync.claimDevice({ ...config, uploadUrl: result.uploadUrl || config.uploadUrl }, result.companionCredential);
    pushLog({ time: new Date().toISOString(), level: claimed.ok ? "info" : "warn", message: claimed.ok ? E("This PC's earlier uploads now belong to your Discord account.") : E("This PC's earlier uploads could not be moved to your Discord account ({0}); your next sync sends them again.", claimed.status ?? "offline") });
  }
  if (engineModules.deviceSync.hasDeviceKey(config) || config.device) config = { ...config, deviceSecret: undefined, device: false, deviceServer: undefined, deviceSynced: undefined };
  // A personal code pairs a personal account (public dungeon runs, no guild).
  config = { ...config, ...next, gameEdition: result.gameEdition, wowGuildId: result.wowGuildId, wowGuildName: result.wowGuildName, ...(result.uploadUrl ? { uploadUrl: result.uploadUrl } : {}), pairingCode: "", companionCredential: result.companionCredential, personal: result.personal === true, guildDiscordId: result.personal ? "" : result.guildDiscordId || next.guildDiscordId || config.guildDiscordId };
  await saveConfig();
  void discordStatus?.refresh();
  const started = await engine.configure(config);
  return {
    ok: true,
    message: started ? result.message : T("{0} Syncing has not started yet: check the WoW folder in Advanced, or press Repair.", M(result.message))
  };
}
/** True when this PC sends a guild's data: a guild sign-in, or a device key the bot has synced to a server. */
function syncsGuild() {
  if (config.companionCredential) return !config.personal && Boolean(config.guildDiscordId);
  if (!config.device || !config.deviceSecret) return false;
  const status = engine?.state()?.device?.status;
  // deviceSynced remembers it across a restart, before the first upload has answered (noteDeviceSync).
  return config.deviceSynced === true || status === "synced" || status === "choose";
}
function noteDeviceSync(state) {
  if (!config.device || config.deviceSynced === true || state?.device?.status !== "synced") return;
  config.deviceSynced = true;
  void saveConfig().catch(() => {}); // a failed save is logged by saveConfig
}


// "Sign in with Discord" (7.2): the browser opens the website, the app waits for the approval.
// Since 8.1 the website sends the browser back to a 127.0.0.1 port with a proof: no code to type.
let signIn = null;
const endSignIn = (current) => { current?.controller.abort(); current?.loopback?.close(); };
// A request the bot forgot (expired, or the bot restarted) is replaced by itself this many times.
const SIGN_IN_RESTARTS = 2;
async function openSignInPage(current) {
  await shell.openExternal(current.started.url);
  // Windows often opens the browser behind this window (and behind WoW): step aside so the page is
  // seen. The proof that comes back through 127.0.0.1 brings the companion forward again.
  if (current.started.automatic && win && !win.isDestroyed() && win.isFocused()) setTimeout(() => { if (signIn === current && win && !win.isDestroyed()) win.minimize(); }, 600);
}
async function beginSignIn(next) {
  // Without a free local port the sign-in still works the 7.2 way, with the code.
  const loopback = require("./sign-in-loopback.cjs").startSignInLoopback({ onProof: () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } } });
  const port = await loopback.ready.catch(() => null);
  if (!port) loopback.close();
  const started = await engineModules.startSignIn({ ...config, ...next }, port ? { loopback: port } : {});
  if (!started.ok) { if (port) loopback.close(); return { started }; }
  return { current: { controller: new AbortController(), started, next, ...(port ? { loopback } : {}) }, started };
}
const signInView = (started, restarted = 0) => ({ ok: true, confirm: started.confirm, url: started.url, expiresAt: started.expiresAt, automatic: started.automatic === true, restarted });
async function startSignInFlow(next, switchAccount = false) {
  endSignIn(signIn);
  signIn = null;
  const begun = await beginSignIn(next);
  if (!begun.current) return begun.started;
  signIn = begun.current;
  // "Not you? Switch" (Track L): the page asks Discord to show the account; the old link is
  // revoked once the new one works.
  if (switchAccount && signIn.started.automatic) {
    const url = new URL(signIn.started.url);
    url.searchParams.set("switch", "1");
    signIn.started = { ...signIn.started, url: url.href };
    signIn.previous = config.companionCredential ? { ...config } : null;
  }
  await openSignInPage(signIn);
  return signInView(signIn.started);
}
registerIpc("sign-in-start", (_event, next) => startSignInFlow(next));
registerIpc("sign-in-switch", () => startSignInFlow({}, true));
registerIpc("sign-in-wait", async () => {
  let current = signIn;
  if (!current) return { ok: false, message: T("Choose Sign in with Discord first.") };
  for (let restarts = 0; ; restarts++) {
    const result = await engineModules.waitForSignIn({ ...config, ...current.next, uploadUrl: current.started.uploadUrl }, current.started.requestId, { signal: current.controller.signal, expiresAt: current.started.expiresAt, proof: () => current.loopback?.proof() });
    current.loopback?.close();
    // "Reopen the page" swapped in a new request: follow it.
    if (current.replacedBy && signIn === current.replacedBy) {
      current = current.replacedBy;
      win?.webContents.send("sign-in-restarted", signInView(current.started, 0));
      continue;
    }
    // Expired or forgotten by the bot (a restart): start a new request and open its page, so the
    // member is never left on a page that can only say "expired".
    if (result.expired && signIn === current && restarts < SIGN_IN_RESTARTS) {
      const begun = await beginSignIn(current.next);
      if (begun.current && signIn === current) {
        signIn = current = begun.current;
        pushLog({ time: new Date().toISOString(), level: "info", message: E("The Discord sign-in expired; a new one was opened in the browser.") });
        await openSignInPage(current);
        win?.webContents.send("sign-in-restarted", signInView(current.started, restarts + 1));
        continue;
      }
      if (begun.current) endSignIn(begun.current);
    }
    if (signIn === current) signIn = null;
    const applied = await applyPairing(current.next, result);
    // A new account or server: forget the old name until /me answers, and revoke the replaced link.
    if (applied.ok) {
      config = { ...config, discordAccount: undefined };
      await saveConfig();
      engine?.setLinkedAccount?.(undefined);
      const previous = current.previous;
      if (previous?.companionCredential && previous.companionCredential !== config.companionCredential) {
        void Promise.resolve(engineModules.revokeSavedConnections?.({ ...previous, profiles: {} })).catch(() => {});
      }
    }
    return applied;
  }
});

// Track L: who is signed in ("Connected as"), their Guilded servers, and the Join button for the
// in-game guild's Discord (from GuildedDB.guildKey in the watched Guilded.lua).
const DISCORD_INVITE = /^https:\/\/(discord\.gg|(www\.)?discord\.com\/invite)\/[\w-]{2,40}$/;
registerIpc("companion-me", () => companionMeFetch());
// One-click claim: the characters an earlier zero-setup install reported, offered once per install (Link / Not now).
registerIpc("claim-offers", () => engineModules.fetchClaimOffers(config));
registerIpc("claim-offer-answer", (_event, answer) => engineModules.answerClaimOffer(config, answer?.deviceId, answer?.action));
async function companionMeFetch() {
  if (!config.companionCredential) return { ok: false, signedOut: true };
  let guild = null;
  if (config.watchFile && config.wowEnabled !== false) {
    try { guild = linkIdentity.guildFromSavedText(await fs.promises.readFile(config.watchFile, "utf8")); } catch { /* not saved yet */ }
  }
  try {
    const url = new URL("/api/v1/companion/me", engineModules.checkUrl(config.uploadUrl || "https://guilded.kcaron.top"));
    if (guild) { url.searchParams.set("guild", guild.name); url.searchParams.set("realm", guild.realm); }
    const { response, body } = await engineModules.requestJson(url, { headers: engineModules.credentialHeaders(config) });
    if (response.status === 404) return { ok: false, unsupported: true, guild };
    if (!response.ok) return { ok: false, error: body.error || T("The bot answered {0}.", response.status), guild };
    const text = (value, max) => typeof value === "string" ? value.slice(0, max) : null;
    const avatar = text(body.account?.avatarUrl, 300);
    const account = { username: text(body.account?.username, 80) || "", displayName: text(body.account?.displayName, 80), avatarUrl: avatar && /^https:\/\/cdn\.discordapp\.com\//.test(avatar) ? avatar : null };
    if (JSON.stringify(config.discordAccount ?? null) !== JSON.stringify(account)) {
      config = { ...config, discordAccount: account };
      await saveConfig();
      engine?.setLinkedAccount?.(account);
    }
    const join = body.join && typeof body.join.serverName === "string"
      ? { serverName: body.join.serverName.slice(0, 100), inviteUrl: typeof body.join.inviteUrl === "string" && DISCORD_INVITE.test(body.join.inviteUrl) ? body.join.inviteUrl : null, joined: body.join.joined === true }
      : null;
    return { ok: true, account, personal: body.personal === true, servers: Array.isArray(body.servers) ? body.servers.filter((name) => typeof name === "string").slice(0, 20) : [], join, guild };
  } catch (error) {
    return { ok: false, unreachable: true, error: engineModules.describeError(error), guild };
  }
}
registerIpc("sign-in-cancel", () => { endSignIn(signIn); signIn = null; return { ok: true }; });


// Leaderboards only: either addon's file; the engine then reads both from that folder.
// Guilded.lua first; a PC with Guilded Dungeons alone (9.3.0) syncs from GuildedDungeons.lua (companion/addon-files.mjs).
// Guilded Duels alone (GuildedDuels.lua) is found last: Guilded's or Guilded Dungeons' file wins when there is one (all are read).
const savedNames = () => (config.personal ? ["GuildedDungeons.lua", "Guilded.lua", "GuildedDuels.lua"] : ["Guilded.lua", "GuildedDungeons.lua", "GuildedDuels.lua"]);
// The WoW search covers every fixed disk (8.5 fresh-PC test: WoW was on D:\Jeux). Windows says
// which drives are local disks once at start; until it answers (or off Windows) every existing
// letter is used. Network and removable drives are left out so a missing share never stalls a search.
let fixedDrives = null;
function readFixedDrives() {
  if (process.platform !== "win32") return;
  execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3').DeviceID -join ','"], { windowsHide: true, timeout: 20_000 }, (error, stdout) => {
    const letters = error ? [] : String(stdout).split(",").map((part) => part.trim()).filter((part) => /^[A-Z]:$/i.test(part));
    if (letters.length) fixedDrives = letters.map((letter) => `${letter.toUpperCase()}\\`);
  });
}
readFixedDrives();
const wowSearchOptions = () => (fixedDrives ? { drives: fixedDrives } : undefined);
// Export to spreadsheet: one CSV file per table (all, or `table`) from Guilded.lua, into a
// folder the player picks.
registerIpc("export-sheets", async (_event, table) => {
  if (!config.watchFile) return { ok: false, message: T("Choose your WoW folder first (Advanced).") };
  let files;
  try { files = (await engineModules.sheetFiles(await fs.promises.readFile(config.watchFile, "utf8"))).filter((file) => !table || file.table === table); }
  catch (error) { return { ok: false, message: T("Could not read {0}: {1}", path.basename(config.watchFile), error.message) }; }
  const result = await dialog.showOpenDialog(win, {
    title: T("Choose a folder for the spreadsheet files"),
    defaultPath: app.getPath("documents"),
    properties: ["openDirectory", "createDirectory"]
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true, message: T("Export cancelled.") };
  const folder = result.filePaths[0];
  try {
    for (const file of files) await fs.promises.writeFile(path.join(folder, file.name), file.text, "utf8");
  } catch (error) { return { ok: false, message: T("Could not save the files: {0}", error.message) }; }
  pushLog({ time: new Date().toISOString(), level: "ok", message: E("Exported {0} spreadsheet files to {1}.", files.length, folder) });
  void shell.openPath(folder);
  return { ok: true, message: T("Saved {0} to {1}.", files.map((file) => `${file.table} (${file.rows})`).join(", "), folder), files: files.map(({ name, table, rows }) => ({ name, table, rows })) };
});
registerIpc("upload-now", () => { engine.uploadNow(); return true; });
registerIpc("convert-grm", (_event, options) => require("./grm-import.cjs").createGRMConverter({ dialog, fs: fs.promises, convertGRM: engineModules.convertGRM, getWindow: () => win, T })(options));
registerIpc("set-autostart", (_event, on) => setAutostart(on));
// Guilded 10.1: the member's next raid as their Discord status (discord-status.cjs). On unless the member turns it off here;
// officers turn it off for the whole server from the same section.
let discordStatus = null;
function startDiscordStatus() {
  discordStatus = require("./discord-status.cjs").createDiscordStatus({
    getConfig: () => config,
    request: (url, options) => engineModules.requestJson(url, options, undefined, 10_000),
    headers: () => engineModules.credentialHeaders(config),
    onChange: (kind, title) => pushLog({ time: new Date().toISOString(), level: "info", message: kind === "shown" ? E("Discord status: your raid {0} is on your Discord profile.", title ?? "") : E("Discord status: cleared.") })
  });
  discordStatus.start();
}
registerIpc("discord-status-get", async () => { await discordStatus?.refresh(); return discordStatus?.status() ?? { on: config.discordStatus !== false, signedIn: false }; });
registerIpc("set-discord-status", async (_event, on) => {
  config.discordStatus = on;
  await saveConfig();
  await discordStatus?.refresh();
  return discordStatus?.status() ?? { on };
});
registerIpc("set-server-raid-status", async (_event, on) => {
  if (!discordStatus) return { ok: false, error: T("Not ready yet.") };
  try { const answer = await discordStatus.setServer(on); return answer.ok ? answer : { ...answer, error: T(answer.error) }; } catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) }; }
});
// Party invite helper (companion/group-joins.mjs): somebody joined a group this player leads while WoW is open. On unless turned off here.
let inviteHelperInstance = null;
function inviteHelper() {
  inviteHelperInstance ??= engineModules.createInviteHelper({
    enabled: () => config.inviteHelper !== false,
    gameOpen: () => wowRunning,
    streaming: () => savedFile?.streamerMode?.on === true,
    copy: (line) => clipboard.writeText(line),
    text: T,
    notify: ({ title, body, line }) => {
      if (!Notification.isSupported()) return;
      const notice = new Notification({ title, body, icon: asset("icon.png") });
      // Something else was copied since: a click puts the line back.
      if (line) notice.on("click", () => clipboard.writeText(line));
      notice.show();
    }
  });
  return inviteHelperInstance;
}
registerIpc("invite-helper-get", () => config.inviteHelper !== false);
registerIpc("set-invite-helper", async (_event, on) => { config.inviteHelper = on === true; await saveConfig(); return config.inviteHelper; });
registerIpc("remove-data", () => removeAllDataAndQuit());
registerIpc("toggle-tracking", async () => {
  config.syncEnabled = config.syncEnabled === false;
  await saveConfig();
  await engine.configure(config);
  onState(engine.state());
  return currentState();
});

registerIpc("open-connections", () => shell.openExternal(new URL("/me/connections", engineModules.checkUrl(config.uploadUrl || "https://guilded.kcaron.top")).href));
// Try again: the sync, and automatic setup at once when this PC is not set up yet.
registerIpc("recover-sync", () => { if (!configLoadModule().configSummary(config).signedIn && !(engineModules.deviceSync.hasDeviceKey(config) && config.device === true)) runZeroSetup(); return engine.resume(); });

// Problems panel: Copy report for the developer. Built here from the allowlisted summary
// (companion/problems.mjs, companion/sync-status.mjs) and put on the clipboard; the page only
// shows it. No path, name, server message or credential is in it.
registerIpc("copy-problem-report", () => {
  const state = engine.state();
  const report = engineModules.problemReport({ problems: problems(state), config, state, evidence: state.syncEvidence ?? {}, companionVersion: app.getVersion() });
  clipboard.writeText(report.text);
  pushLog({ time: new Date().toISOString(), level: "info", message: E("Report {0} copied for the developer.", report.reference) });
  return { reference: report.reference, text: report.text };
});
// Downloads this release's Forever zip, checks it against the release's SHA256SUMS, refuses while
// WoW runs, backs up an existing Guilded folder and puts the new one in AddOns.
let addonInstalling = false;

// Backups of the member's Guilded saved files (9.5.12, saved-backups.cjs): before every addon update, before Standings.lua is
// written, once a day while WoW is closed, and before a Restore. Kept under the companion's data folder (userData\backups).
const savedBackups = () => require("./saved-backups.cjs");
const backupsRoot = () => savedBackups().backupRoot(app.getPath("userData"));
// The SavedVariables folder of every WoW account this connection syncs (one per account, no repeats).
function backupFolders(source = config) {
  if (!source || source.wowEnabled === false || !source.watchFile) return [];
  let files = [source.watchFile];
  try { if (typeof engineModules?.accountFiles === "function") files = engineModules.accountFiles(source); } catch { /* the watched file alone */ }
  const folders = new Map();
  for (const file of files) { const folder = savedBackups().savedFolderOf(file); if (folder) folders.set(folder.toLowerCase(), folder); }
  return [...folders.values()];
}
function backupLine(text) { try { runLog().raw(`${new Date().toISOString()} backup ${text}`); } catch { /* diagnostics only */ } }
// Never throws: a failed copy is said in Activity and the work that asked for it goes on (only a Restore needs its copy).
async function backupSavedData(reason, { folders = backupFolders(), minIntervalMs = 0 } = {}) {
  const results = [];
  for (const folder of folders) {
    try {
      const result = await savedBackups().createBackup({ root: backupsRoot(), folder, reason, minIntervalMs });
      backupLine(result.created ? `${reason}: ${result.files} file(s) of ${savedBackups().accountLabel(folder)} copied as ${result.id}` : `${reason}: skipped (${result.skipped})`);
      results.push(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      backupLine(`${reason}: failed: ${message}`);
      pushLog({ time: new Date().toISOString(), level: "warn", message: E("Could not back up your Guilded addon data: {0}", message) });
      results.push({ created: false, error: message });
    }
  }
  return results;
}
let dailyBackupLook = 0, dailyBackupBusy = false;
async function maybeDailyBackup(now = Date.now()) {
  if (dailyBackupBusy || now - dailyBackupLook < 30 * 60_000) return;
  dailyBackupBusy = true;
  dailyBackupLook = now;
  try {
    for (const folder of backupFolders()) {
      if (await savedBackups().dailyBackupDue({ root: backupsRoot(), folder })) await backupSavedData("daily", { folders: [folder] });
    }
  } catch { /* tried again at a later look */ } finally { dailyBackupBusy = false; }
}
// Advanced, "Backups of your addon data": every synced account's copies, newest first.
registerIpc("list-backups", async () => {
  const wowOpen = process.platform === "win32" ? await wowIsRunning() : false;
  const accounts = [];
  for (const folder of backupFolders()) {
    const backups = await savedBackups().listBackups({ root: backupsRoot(), folder }).catch(() => []);
    accounts.push({ key: savedBackups().folderKey(folder), account: savedBackups().accountLabel(folder), backups: backups.map(({ id, at, reason, size }) => ({ id, at, reason, size })) });
  }
  return { wowRunning: wowOpen, accounts };
});
registerIpc("backup-now", async () => {
  const folders = backupFolders();
  if (!folders.length) return { ok: false, message: T("Choose your WoW folder first (Advanced).") };
  const results = await backupSavedData("manual", { folders });
  if (results.some((result) => result.error)) return { ok: false, message: T("Could not back up your Guilded addon data: {0}", results.find((result) => result.error).error) };
  if (results.every((result) => result.skipped === "no-files")) return { ok: false, message: T("There is no Guilded addon data to back up yet. Log in to WoW once with the addon on.") };
  return { ok: true, message: results.some((result) => result.created) ? T("Backup made.") : T("Your addon data has not changed since the last backup.") };
});
// One click restores a copy, only while WoW is closed. The current files are copied first, so the Restore can be undone.
registerIpc("restore-backup", async (_event, { key, id }) => {
  const folder = backupFolders().find((entry) => savedBackups().folderKey(entry) === key);
  if (!folder) return { ok: false, message: T("This backup was not found.") };
  const running = process.platform === "win32" ? await wowIsRunning() : false;
  if (running) return { ok: false, wowRunning: true, message: T("Close World of Warcraft first, then press Restore again.") };
  try {
    const result = await savedBackups().restoreBackup({ root: backupsRoot(), folder, id, wowRunning: running });
    backupLine(`restored ${id} (${result.restored} file(s)); undo copy ${result.undoId ?? "none (no files before)"}`);
    pushLog({ time: new Date().toISOString(), level: "ok", message: E("Guilded addon data of {0} restored from a backup ({1} file(s)). The data from before the restore was backed up too.", savedBackups().accountLabel(folder), result.restored) });
    setTimeout(() => void refreshSavedFile(), 500);
    return { ok: true, message: T("Restored. Your data from just before was backed up too: restore that copy to undo.") };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    backupLine(`restore of ${id} failed: ${message}`);
    if (error?.code === "wow-running") return { ok: false, wowRunning: true, message: T("Close World of Warcraft first, then press Restore again.") };
    if (error?.code === "damaged") return { ok: false, message: T("This backup is damaged and was not restored.") };
    if (error?.code === "not-found") return { ok: false, message: T("This backup was not found.") };
    return { ok: false, message: T("The backup could not be restored: {0}", message) };
  }
});
// Throws with the reason; the IPC, Repair and the automatic update word it their own way.
async function installAddonNow({ refresh = true, force = false } = {}) {
  if (addonInstalling) throw new Error(T("The addon is already being installed."));
  addonInstalling = true;
  try {
    if (refresh) await refreshSavedFile();
    const disk = checkDisk();
    if (!disk.ok) throw new Error(lowDiskMessage(disk));
    const running = process.platform === "win32" ? await wowIsRunning() : false;
    const result = await addonInstallerModule().installAddon({ addon: savedFile?.addon, companionVersion: app.getVersion(), wowRunning: running, force,
      beforeInstall: () => backupSavedData("addon-update"), report: (text) => updateLine(text) });
    pushLog({ time: new Date().toISOString(), level: "info", message: result.backup ? E("Guilded addon {0} installed in {1}. The previous Guilded folder was moved to {2}.", result.version, result.folder, result.backup) : E("Guilded addon {0} installed in {1}.", result.version, result.folder) });
    // Every other installed Guilded addon (GuildedDungeons) goes with it; a failing one is said, never silent.
    for (const extra of (result.updated ?? []).filter((entry) => entry.name !== "Guilded")) pushLog({ time: new Date().toISOString(), level: "info", message: E("Also installed {0} {1} in {2}.", extra.name, result.version, extra.folder) });
    for (const failure of result.failed ?? []) pushLog({ time: new Date().toISOString(), level: "warn", message: E("Could not update {0}: {1}", failure.name, failure.message) });
    return result;
  } catch (error) {
    pushLog({ time: new Date().toISOString(), level: "warn", message: E("The Guilded addon could not be installed: {0}", error instanceof Error ? error.message : String(error)) });
    throw error;
  } finally {
    addonInstalling = false;
    if (engine) onState(engine.state());
  }
}
registerIpc("set-account", async (_event, { file, on }) => {
  const next = engineModules.switchAccount(config, file, on);
  if (next === config) return { ok: false };
  config = engineModules.settleAccount(next, file, true); // answered here: the "added" card goes
  await saveConfig();
  pushLog({ time: new Date().toISOString(), level: "info", message: on ? E("WoW account {0} syncs again.", engineModules.accountName(file)) : E("WoW account {0} was switched off.", engineModules.accountName(file)) });
  const started = await engine.configure(config);
  if (on && started) engine.uploadNow();
  await refreshSavedFile();
  return { ok: started };
});
registerIpc("reinstall-addon", () => installAddonAnswer(true));
registerIpc("install-addon", () => installAddonAnswer(false));
async function installAddonAnswer(force) {
  try {
    const result = await installAddonNow({ force });
    addonUpdater().reset();
    await refreshSavedFile();
    return { ok: true, message: T("Guilded {0} is installed. Start WoW, open AddOns at the character screen, tick Guilded, then log in.", result.version) };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}
// Guilded Setup keeps both up to date (owner batch 3 #3; 9.1.3): the companion updates itself (direct
// build, or F5 on the Store) and the addons follow by themselves: a missing or older Guilded, or an older
// GuildedDungeons beside it, is replaced right away when WoW is closed, otherwise the moment WoW exits
// (checkWowRunning looks again). The old folders are kept in Interface\Guilded backups and a short
// notice says what happened. A failed try is repeated every 10 minutes and, until it works, shows as a
// problem with the manual button as the fallback. "Install updates automatically" off stops all of it.
let addonUpdaterInstance = null;
function addonUpdater() {
  addonUpdaterInstance ??= require("./addon-auto-update.cjs").createAddonAutoUpdater({
    companionVersion: () => app.getVersion(), autoUpdate: () => config.autoUpdate !== false, wowEnabled: () => config.wowEnabled !== false,
    wowBlocked: async () => (process.platform === "win32" ? await wowIsRunning() : false),
    install: () => installAddonNow({ refresh: false }),
    log: (text) => updateLine(text),
    onChange: () => { if (engine) onState(engine.state()); },
    onInstalled: (result) => {
      const names = (result.updated ?? []).map((entry) => entry.name).join(", ");
      pushLog({ time: new Date().toISOString(), level: "ok", message: E("Guilded addons updated to {0} ({1}). Type /reload in WoW, or start it, to use them.", result.version, names || "Guilded") });
      if (Notification.isSupported()) new Notification({ title: T("Guilded addon updated to {0}", result.version), body: T("Start WoW, or type /reload, to use it. Your old version is kept in Interface\\Guilded backups."), icon: asset("icon.png") }).show();
      setTimeout(() => void refreshSavedFile(), 1000);
    }
  });
  return addonUpdaterInstance;
}
// Repair (owner batch 3 #3): re-check the WoW folder, the addon, the sign-in, the link and the
// sync, fix what can be fixed here, and say what was done (companion-app/repair.cjs).
registerIpc("repair", async () => {
  const repair = require("./repair.cjs");
  const results = await repair.runRepair({
    wowEnabled: config.wowEnabled !== false,
    watchFile: () => config.watchFile || null,
    watchedFileExists: async () => { try { await fs.promises.access(path.dirname(config.watchFile)); return true; } catch { return fs.existsSync(path.dirname(path.dirname(config.watchFile))); } },
    searchWow: () => searchWow(savedNames(), engineModules.isOtherEditionFolder, wowSearchOptions()),
    pick: (entries) => pickPrimaryAccount(entries.filter((entry) => entry.exists)) || pickSavedVariables(entries.filter((entry) => !/beta/i.test(entry.game))),
    setWatchFile: async (file) => { config = { ...config, watchFile: file, wowEnabled: true }; await saveConfig(); await engine?.configure(config); },
    addonDecision: async () => { await refreshSavedFile(); return { ...addonInstallerModule().decideAddonInstall({ addon: savedFile?.addon, companionVersion: app.getVersion(), wowRunning: process.platform === "win32" ? await wowIsRunning() : false, wowEnabled: config.wowEnabled !== false }), installed: savedFile?.addon?.version ?? null, companion: app.getVersion() }; },
    settingsSave: () => storeConfig.status(),
    installAddon: () => installAddonNow(),
    diskSpace: () => checkDisk(),
    signedIn: () => Boolean(config.companionCredential),
    me: () => companionMeFetch(),
    syncConfigured: () => engineModules.validateConfig(config).length === 0,
    syncRunning: () => Boolean(engine?.state().running),
    restartSync: async () => { await engine?.configure(config); }
  });
  const summary = repair.repairSummary(results);
  pushLog({ time: new Date().toISOString(), level: summary.failed || summary.needsYou ? "warn" : "ok", message: E("Repair: {0} fixed, {1} need you, {2} failed.", summary.fixed, summary.needsYou, summary.failed) });
  await refreshSavedFile();
  if (engine) onState(engine.state());
  return { results, summary };
});
registerIpc("set-online", (_event, value) => { online = value; if (engine) onState(engine.state()); return true; });
// Folder picker (8.5, track F3): opens at the WoW install folder and finds the account folders
// below whatever the member picks. The account that is clearly the one is saved and watched at once;
// with several, the window lists them and the member can pick another (use-wow-account).
// The accounts of the last pick: use-wow-account takes one of these, never any path from the window.
let pickedAccounts = [];
const samePath = (a, b) => String(a ?? "").replaceAll("\\", "/").toLowerCase() === String(b ?? "").replaceAll("\\", "/").toLowerCase();
const accountChoices = () => (pickedAccounts.length > 1 ? pickedAccounts.map((entry) => ({ path: entry.path, account: entry.account, game: entry.game, exists: entry.exists, savedAt: entry.modifiedMs ? new Date(entry.modifiedMs).toISOString() : null, chosen: samePath(entry.path, config.watchFile) })) : []);
/** Watches this account's saved file from now on: saved, synced, and said in one line. */
async function useAccount(entry) {
  const declined = Array.isArray(config.accountsDeclined) ? config.accountsDeclined.filter((file) => !samePath(file, entry.path)) : undefined;
  config = { ...config, watchFile: entry.path, wowEnabled: true, ...(declined ? { accountsDeclined: declined } : {}) };
  await saveConfig();
  pushLog({ time: new Date().toISOString(), level: "info", message: E("WoW folder chosen: watching {0}.", entry.path) });
  await engine.configure(config);
  // A PC with no device key yet gets one now instead of at the next try.
  runZeroSetup();
  engine.uploadNow();
  await refreshSavedFile();
  return entry.exists ? T("WoW folder saved. Watching the account {0}.", entry.account)
    : T("WoW folder saved for the account {0}. Log in to WoW with Guilded enabled, then type /reload.", entry.account);
}
registerIpc("use-wow-account", async (_event, file) => {
  const entry = pickedAccounts.find((candidate) => samePath(candidate.path, file));
  if (!entry) return { ok: false, message: T("Press Choose folder again."), accounts: [] };
  const message = await useAccount(entry);
  return { ok: true, message, accounts: accountChoices() };
});
registerIpc("pick-wow-folder", async () => {
  const found = searchWow(savedNames(), engineModules.isOtherEditionFolder, wowSearchOptions());
  const start = pickerStart(config.watchFile, found.entries, found.installs);
  const result = await dialog.showOpenDialog(win, {
    title: T("Choose your World of Warcraft folder"),
    ...(start ? { defaultPath: start } : {}),
    properties: ["openDirectory"]
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true, accounts: [] };
  pickedAccounts = accountsUnder(result.filePaths[0], savedNames(), engineModules.isOtherEditionFolder);
  if (!pickedAccounts.length) return { canceled: false, ok: false, message: T("No World of Warcraft account was found in that folder. Log in to the game once, then choose your World of Warcraft folder."), accounts: [] };
  const withData = pickedAccounts.filter((entry) => entry.exists);
  // The account already watched stays, unless it never saved and another one has.
  const current = pickedAccounts.find((entry) => samePath(entry.path, config.watchFile) && (entry.exists || !withData.length));
  const chosen = current || pickPrimaryAccount(withData) || (pickedAccounts.length === 1 ? pickedAccounts[0] : null);
  if (!chosen) return { canceled: false, ok: false, message: T("Several WoW accounts were found. Choose yours below."), accounts: accountChoices() };
  const message = await useAccount(chosen);
  return { canceled: false, ok: true, message, accounts: accountChoices() };
});
