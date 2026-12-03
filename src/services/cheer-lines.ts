// One congratulation or announcement line, in the server's language, never repeating the last few (line-picker.ts).
// Celebratory text only: errors, setup, privacy, moderation and officer tools never use it.

import type { Lang } from "../i18n.js";
import { ENGLISH_LINES } from "./cheer-en.js";
import { quebecLine, type VoiceEvent } from "./fr-quebec-voice.js";
import { currentGuildScope } from "./guild-scope.js";
import { pickIndex } from "./line-picker.js";

/** `key` names the occurrence (a member and rank, a run, a week...): the same key keeps the same line. */
export function cheerLine(lang: Lang, event: VoiceEvent, key: string, vars: Record<string, string | number> = {}, server = currentGuildScope()?.guild.id ?? ""): string {
  if (lang === "fr") return quebecLine(event, key, vars, undefined, server);
  const pool = ENGLISH_LINES[event];
  return pool[pickIndex(`${server}|en:${event}`, key, pool.length)]!.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}
