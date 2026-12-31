import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";

// Officer tools on the raid signup post and on a core's roster post. Discord cannot hide a button
// from some viewers, so each post carries one small "Officer" entry button; the controls themselves
// live in an ephemeral menu that only opens for a current Officer (re-checked on every click).
export const OFFICER_PREFIX = "offt:";

export type OfficerKind = "raid" | "core";
export type OfficerAction =
  | "menu" | "edit" | "cancel" | "cancel-ok" | "cancel-ping" | "cancel-stop" | "reopen" | "lock" | "unlock"
  | "archive" | "archive-ok" | "unarchive" | "appchan" | "missing"
  // (21 Dec 2026) A core's players: role, main roster or bench, and spec (commands/core-players.ts).
  | "players"
  // (14 Dec 2026) "Same person": pick an in-game answer (same-g), then the member it is (same-m:<name>); same-x removes a mark.
  | "same" | "same-g" | "same-m" | "same-x"
  // (21 Dec 2026) Running a core from its card: the roster editor, weekly raid dates, size and roles, a one-off raid, application
  // minimums. A raid's signups (sig, then sig-out / sig-bench / sig-up on the picked player, the member id as a fifth part).
  // (27 Dec 2026) Recruiting for a core raid: the screen, "Only our Discord", "Stop recruiting" (commands/raid-recruit.ts).
  | "rec" | "rec-in" | "rec-stop"
  // Weekly raids: reopen a cancelled raid as a weekly one, switch the repeat on or off, and a core's cancelled raids to bring back.
  | "reopen-w" | "weekly" | "back"
  | "roster" | "dates" | "loot" | "size" | "oneoff" | "minimums" | "sig" | "sig-p" | "sig-out" | "sig-bench" | "sig-up";

export const officerId = (kind: OfficerKind, entityId: string, action: OfficerAction) => `${OFFICER_PREFIX}${kind}:${entityId}:${action}`;
// The form a modal answers: the details form when absent ("edit"), else "oneoff" or "minimums".
export type OfficerForm = "edit" | "oneoff" | "minimums";
export const officerModalId = (kind: OfficerKind, entityId: string, form: OfficerForm = "edit") =>
  `${OFFICER_PREFIX}m:${kind}:${entityId}${form === "edit" ? "" : `:${form}`}`;

export function parseOfficerId(customId: string): { kind: OfficerKind; entityId: string; action: OfficerAction } | null {
  const [prefix, kind, entityId, action] = customId.split(":");
  if (`${prefix}:` !== OFFICER_PREFIX || (kind !== "raid" && kind !== "core") || !entityId || !action) return null;
  return { kind, entityId, action: action as OfficerAction };
}

export function parseOfficerModalId(customId: string): { kind: OfficerKind; entityId: string; form: OfficerForm } | null {
  const [prefix, marker, kind, entityId, form] = customId.split(":");
  if (`${prefix}:` !== OFFICER_PREFIX || marker !== "m" || (kind !== "raid" && kind !== "core") || !entityId) return null;
  return { kind, entityId, form: form === "oneoff" || form === "minimums" ? form : "edit" };
}

// The one visible button: the controls open only for officers.
export function officerEntryButton(kind: OfficerKind, entityId: string, lang: "en" | "fr") {
  return new ButtonBuilder().setCustomId(officerId(kind, entityId, "menu")).setEmoji("🛡️")
    .setLabel(lang === "fr" ? "Officier" : "Officer").setStyle(ButtonStyle.Secondary);
}

export const officerEntryRow = (kind: OfficerKind, entityId: string, lang: "en" | "fr") =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(officerEntryButton(kind, entityId, lang));
