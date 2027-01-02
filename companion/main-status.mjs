// The companion's single window, as data (companion redo C1; docs/plans/COMPANION_REDO_2026-11-13.md §3-4).
// Four status lines (game found, addon up to date, last sync, synced as) plus one "needs you" line.
// A line is green ("ok"), amber ("warn") or red ("bad"), or "busy" while something is being set up;
// only a line that is not green says why. It is a view over what the companion already knows: the
// problems list (problems.mjs), the engine state, the saved-file check, the addon decision and the update
// check. No new detection and nothing here touches the sync engine.
//
// Text is an English key plus values, translated by the window (locales/fr.json). Buttons carry an
// action name the window maps to an existing IPC call. Pure ESM, shared by the window bundle and tests.

import { accountLabel } from "./wow-accounts.mjs";

/** Tone of each line, worst first. */
const RANK = { bad: 3, warn: 2, busy: 1, ok: 0 };

/** "D:\Games\World of Warcraft\_forever_\WTF\Account\X\SavedVariables\Guilded.lua" -> "D:\…\World of Warcraft\_forever_". */
export function shortGamePath(file) {
  if (typeof file !== "string" || !file) return null;
  const parts = file.split(/[\\/]+/).filter(Boolean);
  // Up to the folder that holds WTF: the game folder (World of Warcraft\_forever_).
  const wtf = parts.findIndex((part) => part.toUpperCase() === "WTF");
  const base = wtf > 0 ? parts.slice(0, wtf) : parts.slice(0, -1);
  if (!base.length) return null;
  const tail = base.slice(-2).join("\\");
  const drive = /^[A-Za-z]:$/.test(base[0]) ? `${base[0]}\\` : "";
  return base.length > 2 ? `${drive}…\\${tail}` : `${drive}${base.slice(drive ? 1 : 0).join("\\")}`;
}

const line = (id, tone, text, detail = null, button = null) => ({ id, tone, text, detail, button });
const has = (problems, id) => problems.find((problem) => problem.id === id) ?? null;

const left = (problems) => has(problems, "bot-left-server");

function wowLine({ config, problems, savedFile, setupAccounts = [] }) {
  if (setupAccounts.length) return line("wow", "warn", ["Found, with {0} accounts", setupAccounts.length], ["Choose yours above."]);
  const path = shortGamePath(config.watchFile);
  const none = has(problems, "saved-file-missing");
  if (config.wowEnabled === false) return line("wow", "warn", ["World of Warcraft is switched off."], null, { action: "pick-wow-folder", label: "Choose folder" });
  if (!config.watchFile && (none?.data.chosen === false || !savedFile?.addon)) return line("wow", "bad", ["WoW not found"], null, { action: "pick-wow-folder", label: "Choose folder" });
  if (!config.watchFile) return line("wow", "ok", ["Found"], null);
  return line("wow", "ok", ["Found"], path ? ["{0}", path] : null);
}

function addonLine({ problems, savedFile, addonAction = null, wowRunning = false, state = {} }) {
  const addon = savedFile?.addon;
  if (has(problems, "addon-missing")) return line("addon", "bad", ["Not installed"], null, { action: "install-addon", label: "Install" });
  if (has(problems, "addon-wrong-edition")) return line("addon", "bad", ["The wrong version is installed"], null, { action: "install-addon", label: "Update addon" });
  if (has(problems, "addon-outdated")) return line("addon", "warn", ["Update ready"], null, { action: "install-addon", label: "Update addon" });
  // The companion updates the addon by itself, as soon as WoW closes.
  if (addonAction?.action === "update" && wowRunning) return line("addon", "warn", ["Update ready, installs when WoW closes"], null);
  if (has(problems, "wow-running-update")) return line("addon", "warn", ["Updated: restart WoW to use it"], null);
  // Searched and no WoW folder yet (fresh PC): the WoW line asks for it; this line does not spin meanwhile.
  if (!addon && savedFile?.searched) return line("addon", "warn", ["Waits for the WoW folder"], null);
  if (!addon) return line("addon", "busy", ["Checking…"], null);
  if (addon.status === "ok") return line("addon", "ok", ["Up to date"], addon.version ? ["Version {0}", addon.version] : (state.addonVersion ? ["Version {0}", state.addonVersion] : null));
  return line("addon", "busy", ["Checking…"], null);
}

/** The last upload time is a value ({ ago: iso }) the window words ("2 min ago"). */
function syncLine({ config, state, problems, setupAccounts = [] }) {
  if (setupAccounts.length) return line("sync", "warn", ["Waiting for you to choose your WoW account"], null);
  const offline = has(problems, "bot-unreachable");
  if (offline) return line("sync", "warn", [offline.data.offline ? "This PC is offline" : "Guilded's server is not answering"], ["Your data waits here and is sent as soon as it is back."], { action: "retry", label: "Try again" });
  // The bot was removed from this server: paused, with one small request for who just invited it back.
  if (left(problems)?.data.other === false) return line("sync", "warn", ["Paused until Guilded is back"], ["Your data waits on this PC."], { action: "check-server", label: "Check again" });
  if (has(problems, "upload-rejected")) return line("sync", "bad", ["Guilded refused the last sync"], null, { action: "problems", label: "See why" });
  if (has(problems, "sign-in-expired")) return line("sync", "warn", ["Waiting for you to sign in again"], null);
  if (has(problems, "saved-file-missing") || has(problems, "saved-file-not-updated")) {
    return line("sync", "warn", ["Waiting: the game has not saved yet"], ["Type /reload in WoW, or log out."]);
  }
  if (state.syncPhase === "uploading") return line("sync", "busy", ["Sending your data…"], null);
  if (!state.running && config.syncEnabled === false) return line("sync", "warn", ["Syncing is paused"], null, { action: "toggle-tracking", label: "Turn on" });
  if (state.device?.status === "no-guild") return line("sync", "warn", ["Waiting for your guild"], ["Your data waits here."]);
  if (state.device?.status === "choose") return line("sync", "warn", ["Waiting for you to choose a server"], null);
  if (state.lastUpload?.at) return line("sync", "ok", [{ ago: state.lastUpload.at }], null);
  // A new member before their first login: no saved file to watch yet. The next step, said plainly.
  if (config.wowEnabled !== false && !config.watchFile) return line("sync", "warn", ["Waiting for WoW"], ["Log in to WoW and type /reload once. The companion finds your data by itself."]);
  return line("sync", "ok", ["Ready. Waiting for your first /reload in WoW."], null);
}

function accountLine({ config, state, problems, me = null }) {
  const linked = Boolean(config.companionCredential);
  const device = !linked && config.device === true && Boolean(config.deviceSecret);
  if (has(problems, "sign-in-expired")) return line("account", "bad", ["Signed out"], null, { action: "sign-in", label: "Sign in with Discord" });
  // Leaderboards only: dungeon runs go out, the guild does not. Said in amber, with the way back.
  if (linked && config.personal) return line("account", "warn", ["Leaderboards only: your guild is not synced"], ["To sync your guild, join its Discord server, then press Switch account."], { action: "sign-in-switch", label: "Switch account" });
  if (linked) {
    const name = me?.account?.displayName || me?.account?.username || null;
    return line("account", "ok", name ? ["{0} (Discord)", name] : ["Signed in with Discord"], null, { action: "sign-in-switch", label: "Switch account" });
  }
  // Without a sign-in the data goes out but nothing comes back into the game: said here, before anyone waits for it.
  // Sign-in is optional: the line says what it adds, never that syncing needs it.
  if (device) return line("account", "ok", ["This PC, not signed in"], state.device?.server ? ["Syncing to {0} without sign-in. Optional: sign in with Discord to confirm your characters and see standings in game.", state.device.server] : ["Syncs without sign-in. Optional: sign in with Discord to confirm your characters and see standings in game."], { action: "sign-in", label: "Sign in with Discord (optional)" });
  // Setting itself up (zero-setup, no sign-in needed). It never spins without end: each try has a deadline in the
  // app (ZERO_SETUP_TIMEOUT_MS), and a failed try says why, when it tries again, and offers Try again, not a sign-in.
  const setup = state.zeroSetup ?? null;
  const zeroSetup = config.wowEnabled !== false && !config.personal && config.zeroSetupOff !== true && state.device?.status !== "unsupported" && setup?.phase !== "unsupported";
  if (zeroSetup && (state.zeroSetupFailures > 0 || setup?.phase === "retry")) {
    const when = setup?.retryAt ? retryClock(setup.retryAt) : "";
    return line("account", "warn", when ? ["Not set up yet: trying again at {0}", when] : ["Not set up yet: trying again soon"],
      Array.isArray(setup?.reason) && setup.reason.length ? setup.reason : ["Guilded did not answer."], { action: "retry-setup", label: "Try again" });
  }
  if (zeroSetup) return line("account", "busy", ["Setting this PC up…"], ["No sign-in needed. This takes a few seconds."]);
  // An older bot without zero-setup (or setup switched off): Sign in with Discord is the way to sync.
  return line("account", "warn", ["Not signed in"], null, { action: "sign-in", label: "Sign in with Discord" });
}

/** Several WoW accounts on this PC: how many sync and who they are. No line with a single account. */
function accountsLine(accounts) {
  if (!Array.isArray(accounts) || accounts.length < 2) return [];
  const on = accounts.filter((row) => row.on);
  const failed = on.find((row) => row.error);
  const text = failed ? ["{0} has a problem", accountLabel(failed)] : on.length === accounts.length ? ["{0} accounts, all synced here", on.length] : ["{0} of {1} accounts synced here", on.length, accounts.length];
  return [line("accounts", failed ? "warn" : "ok", text, ["{0}", on.map(accountLabel).join(" · ")], { action: "accounts", label: "See accounts" })];
}

/** The one thing that needs the member, most urgent first; null when nothing does. */
/** "14:05", or "Nov 20, 14:05" when the time is not today: the clock time of a retry, in this PC's time zone. */
export function retryClock(iso, now = Date.now()) {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const pad = (value) => String(value).padStart(2, "0");
  const clock = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  const today = new Date(now);
  const sameDay = at.getFullYear() === today.getFullYear() && at.getMonth() === today.getMonth() && at.getDate() === today.getDate();
  return sameDay ? clock : `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${clock}`;
}

/** The update line (9.4 T2): a failed download, checksum or install with its next try, or a checked update waiting for WoW to close. */
function updateNoticeItem(notice, now) {
  if (notice?.kind === "rolled-back" && notice.failed && notice.back) return { id: "update-rolled-back", tone: "warn", text: ["Update to {0} failed; back on {1}", notice.failed, notice.back], detail: ["Your settings were kept. It will not try that version again."], buttons: [] };
  if (notice?.kind === "failed" && notice.retryAt) return { id: "update-failed", tone: "warn", text: ["Update failed — retrying at {0}", retryClock(notice.retryAt, now)], detail: ["Syncing is not affected."], buttons: [{ action: "install-update", label: "Try again" }] };
  if (notice?.kind === "ready") return { id: "update-ready", tone: "warn", text: ["Update ready — installs when WoW closes"], detail: null, buttons: [] };
  return null;
}

const LEFT_THIS = "Someone who manages that server can invite the bot again. Syncing then starts again by itself; nothing was deleted.";
const LEFT_OTHER = "Someone who manages that server can invite the bot again. Your other servers keep syncing.";

function needsYou({ config, state, problems, savedFile, update, otherAccount, setupAccounts = [], updateNotice = null, now = Date.now() }) {
  const item = (id, tone, text, detail, buttons) => ({ id, tone, text, detail, buttons });
  const save = has(problems, "settings-not-saved");
  if (save) return item("settings-not-saved", "bad", ["Your settings could not be saved."], ["Restart Windows, then open the companion again."], [{ action: "problems", label: "See how to fix" }]);
  const disk = has(problems, "disk-space-low");
  if (disk) return item("disk-space-low", "bad", ["Not enough disk space: {0} MB free.", disk.data.freeMb], ["Free some space; the companion carries on."], [{ action: "storage", label: "Open Storage settings" }]);
  if (setupAccounts.length) return item("choose-wow-account", "warn", ["Which WoW account is yours?"], ["Nothing is sent until you choose. If another one is yours too, you can add it right after."], setupAccounts.map((entry) => ({ action: "use-wow-account", label: accountLabel(entry), value: entry.file })));
  const unreadable = has(problems, "saved-file-unreadable");
  if (unreadable) {
    return item("saved-file-unreadable", "bad", ["The companion cannot read Guilded's saved file."],
      [unreadable.data.tooBig ? "It is too big. Nothing is sent until this is fixed: update the companion and the addon, then /reload." : "Nothing is sent until this is fixed: update the companion and the addon, then /reload. Keep the file; tell your officer if this stays."], []);
  }
  const parked = has(problems, "parked-record-damaged");
  if (parked) {
    return parked.data.stuck
      ? item("parked-record-damaged", "bad", ["A saved list of runs for other guilds is damaged."], ["Those runs are not sent until it is fixed. Restart the companion; if this stays, tell your officer."], [])
      : item("parked-record-damaged", "warn", ["A saved list of runs for other guilds was damaged and has been reset."], ["Some runs of other guilds may be sent again. A copy was kept next to it as a .bad file."], []);
  }
  if (otherAccount?.account) return item("new-wow-account", "warn", ["New WoW account found: {0}", accountLabel(otherAccount)], ["Nothing from it is sent until you add it. Add it only if you are the one who plays it."], [{ action: "account-add", label: "Add", value: otherAccount.file }, { action: "account-not-mine", label: "Not mine", value: otherAccount.file }]);
  if (state.device?.status === "choose") return item("choose-server", "warn", ["Choose your guild's Discord server."], ["Several servers set up your guild {0}.", state.device.guild?.name ?? ""], [{ action: "choose-server", label: "Choose server" }]);
  if (state.device?.status === "no-guild" && state.device.guild?.name) {
    return item("guild-not-set-up", "warn", ["Your guild {0} isn't set up on Discord yet.", state.device.guild.name], ["Ask an officer to run /setup on your guild's Discord."], [{ action: "copy-officer-message", label: "Copy a message for your officer" }]);
  }
  if (savedFile?.candidate && !has(problems, "saved-file-missing")) return item("folder-moved", "warn", ["Your addon data seems to be in another WoW folder now."], ["Nothing is deleted."], [{ action: "switch-folder", label: "Use the new folder" }]);
  const noticed = updateNoticeItem(updateNotice, now);
  if (noticed) return noticed;
  const outdated = has(problems, "companion-outdated");
  if (outdated || (update && config.autoUpdate === false)) {
    if (outdated?.data.unfinished) return item("companion-update", "warn", ["The update did not finish."], ["Version {0}", outdated.data.latest ?? ""], [{ action: "install-update", label: "Try again" }]);
    return item("companion-update", "warn", ["A new version is out."], ["Version {0}", outdated?.data.latest ?? update?.version ?? ""], [{ action: outdated?.data.store ? "open-store" : "install-update", label: "Update" }]);
  }
  // Last: it can stay for weeks, so it never hides something the member can do here.
  const gone = left(problems);
  if (gone) return item("bot-left-server", "warn", ["Guilded is no longer in the Discord server {0}.", gone.data.server], [gone.data.other ? LEFT_OTHER : LEFT_THIS], []);
  return null;
}

/**
 * @param {{
 *   config?: Record<string, any>, state?: Record<string, any>, problems?: { id: string, data?: Record<string, any> }[],
 *   savedFile?: Record<string, any> | null, addonAction?: { action?: string } | null, wowRunning?: boolean,
 *   update?: { version?: string } | null, updateNotice?: { kind: string, retryAt?: string } | null, now?: number, otherAccount?: { file?: string, account?: string, characters?: string[] } | null,
 *   accounts?: Record<string, any>[], setupAccounts?: { file: string, account: string, characters?: string[] }[],
 *   me?: { account?: { displayName?: string | null, username?: string } } | null
 * }} [input]
 */
export function mainStatus(input = {}) {
  const config = input.config ?? {};
  const state = input.state ?? {};
  const problems = (input.problems ?? []).map((problem) => ({ id: problem.id, data: problem.data ?? {} }));
  const shared = { config, state, problems, savedFile: input.savedFile ?? null, addonAction: input.addonAction ?? null, wowRunning: input.wowRunning === true, setupAccounts: input.setupAccounts ?? [], me: input.me ?? null };
  const lines = [wowLine(shared), addonLine(shared), syncLine(shared), accountLine(shared), ...accountsLine(input.accounts)];
  const needs = needsYou({ ...shared, update: input.update ?? null, otherAccount: input.otherAccount ?? null, updateNotice: input.updateNotice ?? null, now: input.now ?? Date.now() });
  const worst = [...lines.map((entry) => entry.tone), needs?.tone ?? "ok"].reduce((a, b) => (RANK[b] > RANK[a] ? b : a), "ok");
  const linked = Boolean(config.companionCredential);
  const device = !linked && config.device === true && Boolean(config.deviceSecret);
  return {
    lines,
    needsYou: needs,
    // The window opens by itself when something needs the member (redo plan §5, decision 3).
    // A server the bot left is shown once; the window does not open for it again at every start (main.cjs remembers it).
    openWindow: Boolean(needs) && !(needs.id === "bot-left-server" && config.leftServerShown === left(problems)?.data.server) || lines.some((entry) => entry.tone === "bad"),
    tone: worst,
    syncNow: { enabled: (linked || device) && Boolean(config.watchFile) && state.syncPhase !== "uploading", busy: state.syncPhase === "uploading" }
  };
}

const UPDATE_AND_REPORT = ["Update the companion and the addon, then type /reload in WoW. If it stays, press Copy support report below and send it with /report bug in Discord."];

/**
 * One entry of "All problems" in Advanced: what is wrong, the server's reason when it gave one, and what to do.
 * `title` and `fix` are an English key plus values; `reason` is the server's own text (or null).
 * @param {{ id: string, data?: Record<string, any> }} problem
 * @returns {{ id: string, title: any[], reason: string | null, fix: any[] | null }}
 */
export function problemHelp(problem) {
  const id = problem.id;
  const data = problem.data ?? {};
  const help = (title, fix, reason = null) => ({ id, title, reason, fix });
  const addonFix = ["Exit World of Warcraft, then press Reinstall the addon above."];
  const saveFix = ["In WoW, check that the Guilded addon is enabled, then type /reload or log out."];
  switch (id) {
    case "settings-not-saved": return help(["Your settings could not be saved."], ["Restart Windows, then open the companion again."]);
    case "disk-space-low": return help(["Not enough disk space: {0} MB free.", data.freeMb], ["Free some space with Windows Settings > Storage; the companion carries on."]);
    case "sign-in-expired": return help(["Your Discord sign-in expired."], ["Press Switch account above to sign in again."]);
    case "bot-unreachable": return data.offline
      ? help(["This PC is offline"], ["Check your internet connection. Your data waits here and is sent as soon as it is back."])
      : help(["Guilded's server is not answering."], ["Your data waits here and is sent as soon as it is back."]);
    case "bot-left-server": return help(["Guilded is no longer in the Discord server {0}.", data.server], [data.other ? LEFT_OTHER : LEFT_THIS]);
    case "addon-missing": return help(["The Guilded addon is not installed."], addonFix);
    case "addon-wrong-edition": return help(["The wrong version of the addon is installed."], addonFix);
    case "addon-outdated": return help(["Your Guilded addon is older than this companion."], addonFix);
    case "saved-file-missing": return help(["Waiting for WoW to save your addon data."], data.chosen === false ? ["Press Choose folder above and pick your World of Warcraft folder."] : saveFix);
    case "saved-file-not-updated": return data.moved
      ? help(["Your addon data seems to be in another WoW folder now."], ["Press Use the new folder on the main window."])
      : help(["Waiting for WoW to save your addon data."], saveFix);
    case "saved-file-unreadable": return help(["The companion cannot read Guilded's saved file."],
      [data.tooBig ? "It is too big. Nothing is sent until this is fixed: update the companion and the addon, then /reload." : "Nothing is sent until this is fixed: update the companion and the addon, then /reload. Keep the file; tell your officer if this stays."]);
    case "upload-rejected": return help([data.applyError ? "Guilded received your data but could not apply it." : "Guilded refused your last sync."],
      data.status === 403 ? ["Check under Discord above that you signed in to your guild's server, or ask an officer of your guild."]
        : data.applyError || data.status === 413 ? UPDATE_AND_REPORT
          : ["Ask an officer of your guild, or press Copy support report below and send it with /report bug in Discord."],
      typeof data.reason === "string" && data.reason ? data.reason : null);
    case "parked-record-damaged": return data.stuck
      ? help(["A saved list of runs for other guilds is damaged."], ["Those runs are not sent until it is fixed. Restart the companion; if this stays, tell your officer."])
      : help(["A saved list of runs for other guilds was damaged and has been reset."], ["Some runs of other guilds may be sent again. A copy was kept next to it as a .bad file."]);
    case "wow-running-update": return help(["Restart WoW to use the updated addon."], ["Exit World of Warcraft completely, then start it again."]);
    case "companion-outdated": return help([data.unfinished ? "The update did not finish." : "A new version of the companion is out."],
      [data.store ? "Press Open Microsoft Store above." : "Update it from the main window."]);
    default: return help([id], null);
  }
}

/** At least this long between two automatic opens (a member's own click is never limited). */
export const AUTO_OPEN_MIN_INTERVAL_MS = 30 * 60 * 1000;

/**
 * Decides whether the hidden companion opens its window by itself (redo C3).
 * `latch` is { key, openedAt }; the caller keeps the returned latch only if the window really showed.
 * Opens once per problem, only after the first check has answered, and not more often than the interval.
 */
export function autoOpenDecision(latch, status, { checked, now, visible = false, minIntervalMs = AUTO_OPEN_MIN_INTERVAL_MS }) {
  const key = status.openWindow ? [status.needsYou?.id ?? "", ...status.lines.filter((entry) => entry.tone === "bad").map((entry) => entry.id)].join(",") : "";
  if (!checked) return { open: false, latch };
  if (!key) return { open: false, latch: { ...latch, key: "" } };
  if (key === latch.key) return { open: false, latch };
  if (visible) return { open: false, latch: { ...latch, key } };
  if (latch.openedAt && now - latch.openedAt < minIntervalMs) return { open: false, latch };
  return { open: true, latch: { key, openedAt: now } };
}

/**
 * The "Syncing now." / "Trying again." line under the status lines is a progress note, not a result: it
 * must go when the sync it announced has ended (success or failure). The note is { startedAt, sawUploading };
 * `syncNoteStep` says whether it should now be cleared. A click that starts no upload (nothing new to
 * send) clears after a short grace, so the line never lingers.
 */
export const SYNC_NOTE_GRACE_MS = 6000;
export const SYNC_NOTE_MAX_MS = 120000;
export function syncNoteStep(note, phase, now) {
  if (!note) return { note: null, clear: false };
  const age = now - note.startedAt;
  const sawUploading = note.sawUploading || phase === "uploading";
  if (age >= SYNC_NOTE_MAX_MS) return { note: null, clear: true };
  if (phase === "uploading") return { note: { ...note, sawUploading }, clear: false };
  if (sawUploading || age >= SYNC_NOTE_GRACE_MS) return { note: null, clear: true };
  return { note: { ...note, sawUploading }, clear: false };
}
