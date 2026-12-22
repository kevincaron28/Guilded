import type { RaidRole } from "../generated/prisma/client.js";
import { RAID_CATALOG, RAID_NAME_HINTS } from "./raid-progress.js";

// The dungeon group form in separate boxes (owner, 22 December 2026: "when creating a group we should have more input tabs like hour
// dungeon etc with prefill option especially for dungeon on raid selection or bosses if only certain bosses"). Discord's form gets a
// dungeon list, a time box, a roles list, the levels box and a note; the post's title is built from them so group alerts, the phone
// app and the finder keep reading it as before (dungeon name, "Tank", "Heal", "DPS"). Raids: /raid create suggests the raid's bosses.
// Pure rules; the Discord side is commands/dungeon-group.ts.

export interface FinderDungeon { key: string; en: string; fr: string; short: string; min: number; max: number }

// WoW Forever's 5-player dungeons, by level. Each French name is one of group-alerts.ts's DUNGEON_LEVELS names (or contains one),
// so the levels and the alerts find the dungeon in a French title as well.
export const FINDER_DUNGEONS: readonly FinderDungeon[] = [
  { key: "rfc", en: "Ragefire Chasm", fr: "Gouffre de Ragefeu", short: "RFC", min: 13, max: 18 },
  { key: "wc", en: "Wailing Caverns", fr: "Cavernes des lamentations", short: "WC", min: 17, max: 24 },
  { key: "dm", en: "Deadmines", fr: "Les Mortemines", short: "VC", min: 17, max: 26 },
  { key: "sfk", en: "Shadowfang Keep", fr: "Donjon d'Ombrecroc", short: "SFK", min: 22, max: 30 },
  { key: "bfd", en: "Blackfathom Deeps", fr: "Profondeurs de Brassenoire", short: "BFD", min: 24, max: 32 },
  { key: "stocks", en: "Stormwind Stockade", fr: "La Prison", short: "Stocks", min: 24, max: 32 },
  { key: "gnomer", en: "Gnomeregan", fr: "Gnomeregan", short: "Gnomer", min: 29, max: 38 },
  { key: "rfk", en: "Razorfen Kraul", fr: "Kraal de Tranchebauge", short: "RFK", min: 29, max: 38 },
  { key: "sm", en: "Scarlet Monastery", fr: "Monastère Écarlate", short: "SM", min: 30, max: 45 },
  { key: "rfd", en: "Razorfen Downs", fr: "Souilles de Tranchebauge", short: "RFD", min: 37, max: 46 },
  { key: "ulda", en: "Uldaman", fr: "Uldaman", short: "Ulda", min: 41, max: 51 },
  { key: "zf", en: "Zul'Farrak", fr: "Zul'Farrak", short: "ZF", min: 44, max: 54 },
  { key: "mara", en: "Maraudon", fr: "Maraudon", short: "Mara", min: 46, max: 55 },
  { key: "st", en: "Sunken Temple", fr: "Le temple d'Atal'Hakkar", short: "ST", min: 50, max: 56 },
  { key: "brd", en: "Blackrock Depths", fr: "Profondeurs de Rochenoire", short: "BRD", min: 52, max: 60 },
  { key: "lbrs", en: "Lower Blackrock Spire", fr: "Pic de Rochenoire inférieur", short: "LBRS", min: 55, max: 60 },
  { key: "dme", en: "Dire Maul", fr: "Hache-Tripes", short: "DM", min: 56, max: 60 },
  { key: "ubrs", en: "Upper Blackrock Spire", fr: "Pic de Rochenoire supérieur", short: "UBRS", min: 58, max: 60 },
  { key: "scholo", en: "Scholomance", fr: "Scholomance", short: "Scholo", min: 58, max: 60 },
  { key: "strat", en: "Stratholme", fr: "Stratholme", short: "Strat", min: 58, max: 60 }
];
/** The list's last choice: a dungeon not listed, named in the note. */
export const OTHER_DUNGEON = "other";

export const findFinderDungeon = (key: string | null | undefined) => FINDER_DUNGEONS.find(row => row.key === key) ?? null;

const ROLE_WORDS: Record<"en" | "fr", Record<RaidRole, string>> = {
  en: { TANK: "Tank", HEALER: "Healer", DPS: "DPS" },
  fr: { TANK: "Tank", HEALER: "Heal", DPS: "DPS" }
};
const ROLE_ORDER: RaidRole[] = ["TANK", "HEALER", "DPS"];

export interface GroupFormInput { dungeon: string; when?: string | null; roles?: readonly string[]; note?: string | null }

/**
 * The post's title from the form's boxes, e.g. "Profondeurs de Rochenoire · 20h00 · Cherche Tank, Heal · run rapide".
 * Null when the leader picked "Other" with no note (nothing would say which dungeon). Cut to 100 characters.
 */
export function groupFormTitle(input: GroupFormInput, lang: "en" | "fr"): string | null {
  const dungeon = findFinderDungeon(input.dungeon);
  const note = clean(input.note, 60);
  if (!dungeon && !note) return null;
  const roles = ROLE_ORDER.filter(role => input.roles?.includes(role));
  const wanted = roles.length && roles.length < ROLE_ORDER.length
    ? `${lang === "fr" ? "Cherche" : "Need"} ${roles.map(role => ROLE_WORDS[lang][role]).join(", ")}` : "";
  return [dungeon ? dungeon[lang] : "", clean(input.when, 20), wanted, note].filter(Boolean).join(" · ").slice(0, 100);
}

const clean = (text: string | null | undefined, max: number) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// --- raid bosses for /raid create's "bosses" box

/** The "all bosses" suggestion's value. */
export const ALL_BOSSES = "*";

const RAID_OF_PRESET: Record<string, number> = { barrow: 3052, hyjal: 2981, onyxia: 249 };
// Hyjal Summit's bosses whose encounter id is not known yet (raid-progress.ts): their names are still offered.
const EXTRA_BOSSES: Record<number, string[]> = { 2981: ["Bandalar", "Ancient of Decay", "Tracker Stillwind"] };

/** The bosses of the raid a preset or a title names, or [] when none is known. */
export function raidBosses(preset: string | null | undefined, title: string | null | undefined): string[] {
  const fold = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  let raidId = preset ? RAID_OF_PRESET[preset.trim().toLowerCase()] : undefined;
  if (!raidId && title) {
    const text = fold(title);
    const names: [number, string][] = [
      ...Object.entries(RAID_CATALOG).flatMap(([id, raid]) => [[Number(id), raid.name.en], [Number(id), raid.name.fr]] as [number, string][]),
      ...Object.entries(RAID_NAME_HINTS).map(([id, raid]) => [Number(id), raid.name] as [number, string]),
      [2981, "Hyjal"], [3052, "Barrow"], [249, "Onyxia"], [249, "Ony"]
    ];
    raidId = names.find(([, name]) => new RegExp(`(^|[^a-z])${fold(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z])`).test(text))?.[0];
  }
  if (!raidId) return [];
  const known = RAID_CATALOG[raidId] ? Object.values(RAID_CATALOG[raidId]!.bosses).map(boss => boss.en) : Object.values(RAID_NAME_HINTS[raidId]?.bosses ?? {});
  return [...known, ...(EXTRA_BOSSES[raidId] ?? [])];
}

/**
 * Suggestions for a comma-separated boss list: what is typed before the last comma stays, and each boss not picked yet that fits the
 * last piece is offered after it. The first suggestion is the whole raid when nothing is typed (ALL_BOSSES, expanded by expandBossList,
 * because a long raid's list does not fit a suggestion's 100 characters). At most 25, each at most 100 characters.
 */
export function bossListChoices(bosses: readonly string[], typed: string, lang: "en" | "fr"): { name: string; value: string }[] {
  if (!bosses.length) return [];
  const parts = typed.split(",");
  const last = (parts.pop() ?? "").trim().toLowerCase();
  const picked = parts.map(part => part.trim()).filter(Boolean);
  const pickedLower = new Set(picked.map(name => name.toLowerCase()));
  const choices: { name: string; value: string }[] = [];
  if (!picked.length && !last) choices.push({ name: `${lang === "fr" ? "Tous les boss" : "All bosses"} (${bosses.length})`, value: ALL_BOSSES });
  for (const boss of bosses) {
    if (pickedLower.has(boss.toLowerCase()) || (last && !boss.toLowerCase().includes(last))) continue;
    const value = [...picked, boss].join(", ");
    if (value.length <= 100) choices.push({ name: value, value });
  }
  return choices.slice(0, 25);
}

/** The "bosses" box as typed: the "all bosses" pick (or "all" / "tous") becomes the raid's whole list; anything else stays as typed. */
export function expandBossList(typed: string | null | undefined, preset: string | null | undefined, title: string | null | undefined): string | null {
  const value = typed?.trim();
  if (!value) return null;
  if (![ALL_BOSSES, "all", "tous", "tous les boss", "all bosses"].includes(value.toLowerCase())) return value;
  const bosses = raidBosses(preset, title);
  return bosses.length ? bosses.join(", ") : null;
}
