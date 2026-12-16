"use strict";
const net = require("node:net");

// Guilded 10.1: raid plans as the member's Discord status (Discord Rich Presence).
// The bot says which raid the signed-in member answered "I'm in" to next (GET /api/v1/me/raid-status, src/services/raid-status.ts);
// this file turns it into a status ("Raiding Hyjal tonight / with Pull Before Ready", a "View the guild" button) and hands it to the
// Discord app running on the same PC through Discord's local IPC pipe. Nothing leaves the PC except that one question to the bot.
// On by default (rule 5); the member turns it off in Advanced > Discord status (config.discordStatus = false), officers turn it off
// for the whole server there too. When Discord is not running nothing happens; the next refresh tries again.
// The status disappears by itself when the companion closes (Discord clears it when the pipe closes).

const OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 };
const REFRESH_MS = 5 * 60_000;
const MAX_FRAME = 64 * 1024;

function encodeFrame(op, payload) {
  const json = Buffer.from(JSON.stringify(payload), "utf8");
  const header = Buffer.alloc(8);
  header.writeInt32LE(op, 0);
  header.writeInt32LE(json.length, 4);
  return Buffer.concat([header, json]);
}

/** Splits received bytes into whole frames; `rest` is the start of an unfinished one. */
function decodeFrames(buffer) {
  const frames = [];
  let offset = 0;
  while (buffer.length - offset >= 8) {
    const op = buffer.readInt32LE(offset);
    const length = buffer.readInt32LE(offset + 4);
    if (length < 0 || length > MAX_FRAME) throw new Error("Discord sent a frame that is too large.");
    if (buffer.length - offset - 8 < length) break;
    const text = buffer.subarray(offset + 8, offset + 8 + length).toString("utf8");
    let data = null;
    try { data = JSON.parse(text); } catch { data = null; }
    frames.push({ op, data });
    offset += 8 + length;
  }
  return { frames, rest: buffer.subarray(offset) };
}

/** Where the Discord app listens: a named pipe on Windows, a socket in the runtime folder elsewhere. */
function pipePath(index, platform = process.platform, env = process.env) {
  if (platform === "win32") return `\\\\?\\pipe\\discord-ipc-${index}`;
  const base = (env.XDG_RUNTIME_DIR || env.TMPDIR || env.TMP || env.TEMP || "/tmp").replace(/\/+$/, "");
  return `${base}/discord-ipc-${index}`;
}

/**
 * A small Discord IPC client: handshake, SET_ACTIVITY, clear. One connection, made again when Discord restarts.
 * @param {{ connect?: (path: string) => import("node:net").Socket, platform?: string, env?: Record<string, string | undefined>, pid?: number, timeoutMs?: number }} [options]
 */
function createDiscordIpc(options = {}) {
  const connect = options.connect ?? ((path) => net.createConnection(path));
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const pid = options.pid ?? process.pid;
  const timeoutMs = options.timeoutMs ?? 3_000;
  let socket = null, clientId = null, buffered = Buffer.alloc(0), nonce = 0;
  const waiting = new Map();

  function drop() {
    const old = socket;
    socket = null; clientId = null; buffered = Buffer.alloc(0);
    for (const done of waiting.values()) done(null);
    waiting.clear();
    if (old) { try { old.destroy(); } catch { /* already closed */ } }
  }

  function onData(chunk) {
    let decoded;
    try { decoded = decodeFrames(Buffer.concat([buffered, chunk])); } catch { drop(); return; }
    buffered = decoded.rest;
    for (const frame of decoded.frames) {
      if (frame.op === OP.PING) { try { socket?.write(encodeFrame(OP.PONG, frame.data ?? {})); } catch { drop(); } continue; }
      if (frame.op === OP.CLOSE) { drop(); return; }
      const key = frame.data?.evt === "READY" ? "ready" : frame.data?.nonce;
      const done = key ? waiting.get(key) : undefined;
      if (done) { waiting.delete(key); done(frame.data); }
    }
  }

  function answer(key) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => { waiting.delete(key); resolve(null); }, timeoutMs);
      timer.unref?.();
      waiting.set(key, (data) => { clearTimeout(timer); resolve(data); });
    });
  }

  async function open(id) {
    for (let index = 0; index < 10; index += 1) {
      const candidate = await new Promise((resolve) => {
        let settled = false;
        const finish = (value) => { if (!settled) { settled = true; resolve(value); } };
        let attempt;
        try { attempt = connect(pipePath(index, platform, env)); } catch { finish(null); return; }
        attempt.once("connect", () => finish(attempt));
        attempt.once("error", () => { try { attempt.destroy(); } catch { /* closed */ } finish(null); });
        const timer = setTimeout(() => { try { attempt.destroy(); } catch { /* closed */ } finish(null); }, timeoutMs);
        timer.unref?.();
      });
      if (!candidate) continue;
      socket = candidate;
      socket.on("data", onData);
      socket.on("error", () => { if (socket === candidate) drop(); });
      socket.on("close", () => { if (socket === candidate) drop(); });
      const ready = answer("ready");
      socket.write(encodeFrame(OP.HANDSHAKE, { v: 1, client_id: id }));
      const data = await ready;
      if (data?.evt === "READY" && socket === candidate) { clientId = id; return true; }
      drop();
    }
    return false;
  }

  /** Shows `activity` on the member's profile. False when Discord is not running or refused it. */
  async function setActivity(id, activity) {
    if (socket && clientId !== id) drop();
    if (!socket && !(await open(id))) return false;
    const key = `g${++nonce}`;
    const reply = answer(key);
    try { socket.write(encodeFrame(OP.FRAME, { cmd: "SET_ACTIVITY", args: { pid, activity }, nonce: key })); } catch { drop(); return false; }
    const data = await reply;
    return Boolean(data) && data.evt !== "ERROR";
  }

  /** Takes the status off and lets go of Discord (it clears a status when the pipe closes too). */
  async function clear() {
    if (!socket) return;
    const key = `g${++nonce}`;
    const reply = answer(key);
    try { socket.write(encodeFrame(OP.FRAME, { cmd: "SET_ACTIVITY", args: { pid }, nonce: key })); await reply; } catch { /* closing anyway */ }
    drop();
  }

  return { setActivity, clear, close: drop, connected: () => socket !== null };
}

const WORDS = {
  en: { now: "Raiding {0} now", tonight: "Raiding {0} tonight", today: "Raiding {0} today", tomorrow: "Raiding {0} tomorrow", with: "with {0}", view: "View the guild", get: "Get Guilded" },
  fr: { now: "En raid : {0}", tonight: "Raid {0} ce soir", today: "Raid {0} aujourd'hui", tomorrow: "Raid {0} demain", with: "avec {0}", view: "Voir la guilde", get: "Obtenir Guilded" }
};
const fill = (text, value) => text.replace("{0}", () => value);
const dayKey = (date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
const httpsUrl = (value) => {
  if (typeof value !== "string" || value.length > 512) return null;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password ? url.href : null; } catch { return null; }
};
// Discord asks for 2 to 128 characters in each line.
const line = (text) => { const value = String(text).replace(/\s+/g, " ").trim().slice(0, 128); return value.length >= 2 ? value : `${value}  `.slice(0, 2); };

/** When, in the member's own clock: "now" (started), "tonight" (today from 5 PM), "today", "tomorrow". */
function whenWord(raid, now = new Date()) {
  if (raid.live) return "now";
  const starts = new Date(raid.startsAt);
  if (!Number.isFinite(starts.getTime())) return "today";
  if (dayKey(starts) === dayKey(now) || starts.getTime() <= now.getTime()) return starts.getHours() >= 17 ? "tonight" : "today";
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return dayKey(starts) === dayKey(tomorrow) ? "tomorrow" : "today";
}

/**
 * The Rich Presence activity for the bot's answer, or null when there is nothing to show.
 * @param {any} answer GET /api/v1/me/raid-status
 */
function statusActivity(answer, now = new Date()) {
  const raid = answer?.raid;
  if (!raid || typeof raid.title !== "string" || typeof raid.group !== "string") return null;
  const words = WORDS[raid.language === "fr" ? "fr" : "en"];
  const site = httpsUrl(answer.siteUrl);
  const activity = {
    details: line(fill(words[whenWord(raid, now)], raid.title)),
    state: line(fill(words.with, raid.group)),
    instance: false
  };
  const startedAt = Date.parse(raid.startedAt ?? "");
  const startsAt = Date.parse(raid.startsAt ?? "");
  // A raid under way counts up from its start; one later today counts down to the pull.
  if (raid.live && Number.isFinite(startedAt)) activity.timestamps = { start: startedAt };
  else if (Number.isFinite(startsAt) && startsAt > now.getTime() && startsAt - now.getTime() <= 12 * 3_600_000) activity.timestamps = { end: startsAt };
  if (site) activity.assets = { large_image: new URL("brand/logo-400.png", site).href, large_text: "Guilded" };
  const buttons = [];
  const guildUrl = httpsUrl(raid.guildUrl);
  if (guildUrl) buttons.push({ label: words.view, url: guildUrl });
  if (site) buttons.push({ label: words.get, url: site });
  if (buttons.length) activity.buttons = buttons;
  return activity;
}

/**
 * The refresh loop: asks the bot every few minutes, shows or clears the status, and remembers what it last saw for the window.
 * @param {{ getConfig: () => any, request: (url: URL, options: any) => Promise<{ response: { ok: boolean, status: number }, body: any }>,
 *   headers: () => Record<string, string>, ipc?: ReturnType<typeof createDiscordIpc>, onChange?: (kind: string, value?: string) => void,
 *   refreshMs?: number, now?: () => Date }} deps
 */
function createDiscordStatus(deps) {
  const ipc = deps.ipc ?? createDiscordIpc();
  const now = deps.now ?? (() => new Date());
  const onChange = deps.onChange ?? (() => undefined);
  let timer = null, running = null, shown = null;
  let last = { officer: false, serverOn: true, raid: null, discord: false, checkedAt: null, error: null };

  const signedIn = (config) => typeof config?.companionCredential === "string" && config.companionCredential.length >= 32;
  const endpoint = (config) => {
    const url = new URL("/api/v1/me/raid-status", config.uploadUrl || "https://guilded.kcaron.top");
    if (config.guildDiscordId) url.searchParams.set("guild", String(config.guildDiscordId));
    return url;
  };
  const hide = async () => {
    if (shown !== null) onChange("cleared");
    shown = null;
    await ipc.clear();
  };

  async function refreshOnce() {
    const config = deps.getConfig();
    if (config?.discordStatus === false || !signedIn(config)) { last = { ...last, raid: null, discord: false }; await hide(); return; }
    let answer = null;
    try {
      const { response, body } = await deps.request(endpoint(config), { headers: deps.headers() });
      // 404: an older bot without this question, or a server the member left. Either way: nothing to show.
      if (!response.ok) { last = { ...last, raid: null, error: response.status === 404 ? null : `HTTP ${response.status}`, checkedAt: now().toISOString() }; await hide(); return; }
      answer = body;
    } catch (error) {
      // Offline: keep whatever is shown; the next refresh tries again.
      last = { ...last, error: error instanceof Error ? error.message : String(error), checkedAt: now().toISOString() };
      return;
    }
    const activity = statusActivity(answer, now());
    last = { officer: answer?.officer === true, serverOn: answer?.serverOn !== false, raid: answer?.raid ?? null, discord: last.discord, checkedAt: now().toISOString(), error: null };
    if (!activity || typeof answer?.applicationId !== "string" || !/^\d{5,30}$/.test(answer.applicationId)) { last.discord = false; await hide(); return; }
    const key = JSON.stringify([answer.applicationId, activity]);
    const ok = await ipc.setActivity(answer.applicationId, activity);
    last.discord = ok;
    if (ok && shown !== key) onChange("shown", answer.raid.title);
    shown = ok ? key : null;
  }

  /** One refresh at a time; a second call while one runs waits for it. */
  function refresh() {
    if (!running) running = refreshOnce().catch(() => undefined).finally(() => { running = null; });
    return running;
  }

  return {
    refresh,
    start() { void refresh(); if (!timer) { timer = setInterval(() => void refresh(), deps.refreshMs ?? REFRESH_MS); timer.unref?.(); } },
    stop() { if (timer) clearInterval(timer); timer = null; void hide(); },
    status() { return { on: deps.getConfig()?.discordStatus !== false, signedIn: signedIn(deps.getConfig()), ...last }; },
    /** Officers: the whole server's switch. */
    async setServer(on) {
      const config = deps.getConfig();
      if (!signedIn(config) || !config.guildDiscordId) return { ok: false, error: "Sign in with Discord in the companion first." };
      const { response, body } = await deps.request(new URL("/api/v1/me/raid-status", config.uploadUrl || "https://guilded.kcaron.top"), {
        method: "POST", headers: { ...deps.headers(), "content-type": "application/json" }, body: JSON.stringify({ guild: String(config.guildDiscordId), on })
      });
      if (!response.ok) return { ok: false, error: typeof body?.error === "string" ? body.error : `HTTP ${response.status}` };
      last = { ...last, serverOn: body?.serverOn !== false };
      void refresh();
      return { ok: true, serverOn: last.serverOn };
    }
  };
}

module.exports = { createDiscordStatus, createDiscordIpc, statusActivity, whenWord, encodeFrame, decodeFrames, pipePath, OP, REFRESH_MS };
