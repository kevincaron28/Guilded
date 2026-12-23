import { stat } from "node:fs/promises";
import { readSavedText } from "./saved-file.mjs";

// Streamer mode in the companion window (SM7, 23 December 2026): the companion follows the Guilded addon's switch
// (/guilded streamer, settings.streamerMode in Guilded's saved file, addon/Guilded/Modules/StreamerMode.lua). While it
// is on, the window leaves out your Discord name, and (unless "ids" is turned off in game) the WoW account names and the
// folder path that holds your Windows user name. Nothing it sends or saves changes. The game writes the switch at
// /reload or logout, so the window follows after the next sync.
//
// The saved file is read as text, not parsed: only the settings table's streamerMode and streamerHide are needed, and the
// file can be several megabytes. It is read again only when its size or time changed.

const cache = new Map();

/** GuildedDB's own settings table (depth 1, not a nested "settings" of some other table), as text, or "" without one. */
export function settingsBlock(text) {
  const top = /(?:^|\n)\s*GuildedDB\s*=\s*\{/.exec(text);
  if (!top) return "";
  let depth = 0, inString = false, from = -1;
  for (let i = text.indexOf("{", top.index); i < text.length; i++) {
    const c = text[i];
    if (inString) { if (c === "\\") i++; else if (c === "\"") inString = false; continue; }
    if (depth === 1 && from < 0 && text.startsWith('["settings"]', i)) {
      const brace = /^\["settings"\]\s*=\s*\{/.exec(text.slice(i, i + 40));
      if (brace) { from = i; i += brace[0].length - 1; depth++; continue; }
    }
    if (c === "\"") inString = true;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (from >= 0 && depth === 1) return text.slice(from, i + 1);
      if (depth === 0) return "";
    }
  }
  return "";
}

/**
 * { on, discord, ids } from the saved file's text: on when settings.streamerMode is true; discord and ids say whether
 * those parts are hidden (both are by default, as in game; the member can turn either off with /guilded streamer hide).
 */
export function streamerModeFromText(text) {
  const block = settingsBlock(String(text ?? ""));
  const on = /\["streamerMode"\]\s*=\s*true\b/.test(block.replace(/\["streamerHide"\]\s*=\s*\{[^}]*\}/, ""));
  const hide = /\["streamerHide"\]\s*=\s*\{([^}]*)\}/.exec(block)?.[1] ?? "";
  const part = (name) => !new RegExp(`\\["${name}"\\]\\s*=\\s*false\\b`).test(hide);
  return { on, discord: on && part("discord"), ids: on && part("ids") };
}

/** Streamer mode as Guilded's saved file says it now; off when the file is missing or unreadable. */
export async function readStreamerMode(watchFile) {
  const off = { on: false, discord: false, ids: false };
  if (!watchFile) return off;
  let key;
  try { const info = await stat(watchFile); key = `${info.mtimeMs}:${info.size}`; } catch { return off; }
  const hit = cache.get(watchFile);
  if (hit && hit.key === key) return hit.value;
  let value = off;
  try { value = streamerModeFromText(await readSavedText(watchFile)); } catch { /* unreadable: off */ }
  if (cache.size > 16) cache.clear();
  cache.set(watchFile, { key, value });
  return value;
}
