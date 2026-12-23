import { EmbedBuilder } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { asLang, type Lang } from "../i18n.js";
import { reportedFooter } from "./card-format.js";
import { mainCharacterName } from "./nickname-sync.js";
import { clean, mostWanted, type WeekCall } from "./world-pvp-extras.js";
import { BRAND } from "../brand.js";

// Gank log and enemy list (ROADMAP.md E1, E2, E4, E6; requested 15 December 2026). Designed after the Spy addon's
// kill-on-sight list (ideas only: Spy is "All Rights Reserved", nothing of it is copied).
//   - Gank log (E1): every stored call for help as one line, newest first: which guildmate, attacked by whom (the call's
//     attacker names), zone, time and whether it was cleared. Calls are kept seven days (guild-map.ts CALL_DAYS), so the log
//     drops its old lines by itself (E6).
//   - Enemy list (E2): officers keep enemy players with an optional short note; a member suggests a name and an officer lists
//     it. Names only (no class, level or guild), shown to the guild's own members only, never on a public page (E6).
//   - Fill from what is seen (E4): /bg enemy add offers the gank log's attackers, Most wanted and members' suggestions.
//   - In game (E3, 10.1): the listed names and notes go to members' addons in the standings feed (enemiesForAddon); the addon
//     marks them on tooltips, on a guildmate's call for help and in a quiet chat line when one is seen nearby.
//   - Who killed whom (E5, 10.1): a guildmate's world PvP death names its killer when the game told the addon (the death recap's
//     killing blow, or the one enemy player who targeted them); the guild chose to keep the name. Deaths join the gank log for
//     7 days (KILLER_DAYS) and their killers are offered for the list.
// Both are ON by default with an officer off switch (rule 5): /bg world-pvp extra:ganklog|enemies.

export const GANK_LOG_LINES = 10;
export const ENEMY_LIST_MAX = 200;
export const ENEMY_NAME_MAX = 40;
export const ENEMY_NOTE_MAX = 100;
const SHOWN_ENEMIES = 25;

export interface EnemySwitches { gankLog: boolean; enemies: boolean }
export const enemySwitches = (s: { pvpGankLogEnabled?: boolean | null; pvpEnemyListEnabled?: boolean | null } | null | undefined): EnemySwitches =>
  ({ gankLog: s?.pvpGankLogEnabled !== false, enemies: s?.pvpEnemyListEnabled !== false });

/** Pure: a character name typed by a member or read from a call, trimmed to one line; null when nothing usable is left. */
export function enemyName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.replace(/\p{Cc}/gu, "").replace(/\s+/g, " ").trim().slice(0, ENEMY_NAME_MAX);
  return name && /\p{L}/u.test(name) ? name : null;
}
export const enemyKey = (name: string) => name.trim().toLowerCase();
/** Pure: an officer's note, one short line; null when empty. */
export function enemyNote(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const note = raw.replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim().slice(0, ENEMY_NOTE_MAX);
  return note || null;
}

/** A gank log line: a call for help (kind call, the default) or a death with its killer (kind death, attackers = [killer]). */
export interface GankLine { kind?: "call" | "death"; character: string; zone: string; attackers: string[]; calledAt: Date; cleared: boolean }
/** A guildmate's world PvP death with its killer (WorldPvpEvent kind death). */
export interface DeathRow { character: string; zone: string; killer: string; at: Date }

const attackerNames = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const raw of value) {
    const name = raw && typeof raw === "object" ? enemyName((raw as Record<string, unknown>)["name"]) : null;
    if (name && !out.some((n) => enemyKey(n) === enemyKey(name))) out.push(name);
  }
  return out;
};

/** Pure: the gank log, newest first. One line per call (a call without names says so rather than being left out) and per death
 *  whose killer is known. */
export function gankLog(calls: readonly WeekCall[], top = GANK_LOG_LINES, deaths: readonly DeathRow[] = []): GankLine[] {
  const lines: GankLine[] = [
    ...calls.map((call) => ({ kind: "call" as const, character: call.character, zone: call.zone, attackers: attackerNames(call.attackers), calledAt: call.calledAt, cleared: call.clearedAt !== null })),
    ...deaths.flatMap((death) => {
      const killer = enemyName(death.killer);
      return killer ? [{ kind: "death" as const, character: death.character, zone: death.zone, attackers: [killer], calledAt: death.at, cleared: false }] : [];
    })
  ];
  return lines.sort((a, b) => b.calledAt.getTime() - a.calledAt.getTime()).slice(0, top);
}

/** Pure: names the gank log and Most wanted offer for the list (E4), most seen first, without names already listed. */
export function enemyCandidates(calls: readonly WeekCall[], listed: ReadonlySet<string>, suggested: readonly string[] = [], deaths: readonly DeathRow[] = []): string[] {
  const counts = new Map<string, { name: string; n: number }>();
  const add = (name: string, n: number) => {
    const key = enemyKey(name);
    if (listed.has(key)) return;
    const entry = counts.get(key) ?? { name, n: 0 };
    entry.n += n;
    counts.set(key, entry);
  };
  for (const name of suggested) add(name, 1_000);
  for (const wanted of mostWanted(calls, new Set(), 25)) add(wanted.name, 100);
  for (const call of calls) for (const name of attackerNames(call.attackers)) add(name, 1);
  // A killer is surer than a name seen during a call.
  for (const death of deaths) { const name = enemyName(death.killer); if (name) add(name, 10); }
  return [...counts.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).map((entry) => entry.name);
}

export interface EnemyRow { name: string; note: string | null; listed: boolean }

/** Pure: the gank log as Discord lines. Enemy names on the guild's list get a 🎯. Times are Discord timestamps. */
export function gankLogText(lines: readonly GankLine[], listed: ReadonlySet<string>, lang: Lang): string {
  const t = (en: string, french: string) => lang === "fr" ? french : en;
  return lines.map((line) => {
    const who = line.attackers.length
      ? line.attackers.map((name) => `${listed.has(enemyKey(name)) ? "🎯 " : ""}${clean(name)}`).join(", ")
      : t("no name seen", "aucun nom vu");
    const when = `<t:${Math.floor(line.calledAt.getTime() / 1000)}:R>`;
    if (line.kind === "death") return `${when} **${clean(line.character)}** ${t("died to", "tué par")} ${who} — ${clean(line.zone)}`;
    return `${when} **${clean(line.character)}** — ${clean(line.zone)}: ${who}${line.cleared ? t(" (all clear)", " (tout va bien)") : ""}`;
  }).join("\n").slice(0, 1024);
}

/** Pure: the enemy list as Discord lines, alphabetical. */
export function enemyListText(rows: readonly EnemyRow[], lang: Lang): string {
  const listed = rows.filter((row) => row.listed).sort((a, b) => a.name.localeCompare(b.name));
  if (!listed.length) return lang === "fr" ? "Personne pour l'instant." : "Nobody yet.";
  const shown = listed.slice(0, SHOWN_ENEMIES).map((row) => `🎯 ${clean(row.name)}${row.note ? ` — ${clean(row.note).slice(0, 60)}` : ""}`);
  const more = listed.length - shown.length;
  if (more > 0) shown.push(lang === "fr" ? `… et ${more} de plus` : `… and ${more} more`);
  return shown.join("\n").slice(0, 1024);
}

type EnemyDb = Pick<PrismaClient, "guildEnemy">;

export async function listedKeys(db: EnemyDb, guildId: string): Promise<Set<string>> {
  const rows = await db.guildEnemy.findMany({ where: { guildId, listed: true }, select: { nameKey: true } });
  return new Set(rows.map((row) => row.nameKey));
}

export async function enemyRows(db: EnemyDb, guildId: string): Promise<EnemyRow[]> {
  return db.guildEnemy.findMany({ where: { guildId }, select: { name: true, note: true, listed: true }, orderBy: { name: "asc" }, take: ENEMY_LIST_MAX * 2 });
}

export type EnemyOutcome = "added" | "updated" | "suggested" | "already" | "removed" | "missing" | "invalid" | "full";

/** An officer lists a name (a member's suggestion becomes listed, and the suggester's id is dropped). */
export async function addEnemy(db: EnemyDb, guildId: string, rawName: unknown, rawNote: unknown): Promise<{ outcome: EnemyOutcome; name?: string }> {
  const name = enemyName(rawName);
  if (!name) return { outcome: "invalid" };
  const note = enemyNote(rawNote);
  const nameKey = enemyKey(name);
  const existing = await db.guildEnemy.findUnique({ where: { guildId_nameKey: { guildId, nameKey } }, select: { id: true, listed: true, note: true } });
  if (existing) {
    await db.guildEnemy.update({ where: { id: existing.id }, data: { listed: true, suggestedBy: null, name, ...(note !== null ? { note } : {}) } });
    return { outcome: existing.listed ? "updated" : "added", name };
  }
  if (await db.guildEnemy.count({ where: { guildId, listed: true } }) >= ENEMY_LIST_MAX) return { outcome: "full" };
  await db.guildEnemy.create({ data: { guildId, nameKey, name, note, listed: true } });
  return { outcome: "added", name };
}

/** A member suggests a name; an officer lists it with /bg enemy add. */
export async function suggestEnemy(db: EnemyDb, guildId: string, discordUserId: string, rawName: unknown, rawNote: unknown): Promise<{ outcome: EnemyOutcome; name?: string }> {
  const name = enemyName(rawName);
  if (!name) return { outcome: "invalid" };
  const nameKey = enemyKey(name);
  const existing = await db.guildEnemy.findUnique({ where: { guildId_nameKey: { guildId, nameKey } }, select: { id: true } });
  if (existing) return { outcome: "already", name };
  if (await db.guildEnemy.count({ where: { guildId, listed: false } }) >= ENEMY_LIST_MAX) return { outcome: "full" };
  await db.guildEnemy.create({ data: { guildId, nameKey, name, note: enemyNote(rawNote), listed: false, suggestedBy: discordUserId } });
  return { outcome: "suggested", name };
}

/** An officer takes a name off the list, or turns a suggestion down. */
export async function removeEnemy(db: EnemyDb, guildId: string, rawName: unknown): Promise<{ outcome: EnemyOutcome; name?: string }> {
  const name = enemyName(rawName);
  if (!name) return { outcome: "invalid" };
  const done = await db.guildEnemy.deleteMany({ where: { guildId, nameKey: enemyKey(name) } });
  return { outcome: done.count ? "removed" : "missing", name };
}

/** In game (E3): the listed names and notes for members' addons, or null when the officer switch is off. Never throws (null). */
export async function enemiesForAddon(db: Pick<PrismaClient, "guildEnemy" | "guildSettings">, guildId: string): Promise<{ list: { n: string; note?: string }[] } | null> {
  try {
    const settings = await db.guildSettings.findUnique({ where: { guildId }, select: { pvpEnemyListEnabled: true } });
    if (!enemySwitches(settings).enemies) return null;
    const rows = await db.guildEnemy.findMany({ where: { guildId, listed: true }, select: { name: true, note: true }, orderBy: { name: "asc" }, take: ENEMY_LIST_MAX });
    return { list: rows.map((row) => ({ n: row.name, ...(row.note ? { note: row.note.slice(0, 60) } : {}) })) };
  } catch (error) { console.warn("Enemy list for the addon failed", error); return null; }
}

/** The gank log's deaths (E5): the last seven days of guildmates' world PvP deaths whose killer is known. */
export async function loadRecentDeaths(db: Pick<PrismaClient, "worldPvpEvent">, guildId: string, now = new Date()): Promise<DeathRow[]> {
  const rows = await db.worldPvpEvent.findMany({ where: { guildId, kind: "death", killer: { not: null }, at: { gte: new Date(now.getTime() - 7 * 86_400_000), lte: now }, member: { status: "ACTIVE" } },
    select: { at: true, zone: true, killer: true, member: { select: { displayName: true, characters: { select: { name: true, displayName: true, isMain: true } } } } }, orderBy: { at: "desc" }, take: 200 });
  return rows.flatMap((row) => row.killer ? [{ character: mainCharacterName(row.member.characters) ?? row.member.displayName, zone: row.zone ?? "?", killer: row.killer, at: row.at }] : []);
}

type PanelDb = Pick<PrismaClient, "guildHelpCall" | "guildEnemy" | "guildSettings"> & Partial<Pick<PrismaClient, "worldPvpEvent">>;

/** /bg world: the gank log and enemy list embed, for the switches that are on. Null when both are off. Never throws. */
export async function loadGankLogEmbed(db: PanelDb, guildId: string, now = new Date()): Promise<EmbedBuilder | null> {
  try {
    const settings = await db.guildSettings.findUnique({ where: { guildId }, select: { language: true, pvpGankLogEnabled: true, pvpEnemyListEnabled: true } });
    const switches = enemySwitches(settings);
    if (!switches.gankLog && !switches.enemies) return null;
    const lang = asLang(settings?.language);
    const t = (en: string, french: string) => lang === "fr" ? french : en;
    const [calls, rows, deaths] = await Promise.all([
      switches.gankLog ? loadRecentCalls(db, guildId, now) : Promise.resolve([] as WeekCall[]),
      switches.enemies ? enemyRows(db, guildId) : Promise.resolve([] as EnemyRow[]),
      switches.gankLog && db.worldPvpEvent ? loadRecentDeaths({ worldPvpEvent: db.worldPvpEvent }, guildId, now).catch(() => [] as DeathRow[]) : Promise.resolve([] as DeathRow[])
    ]);
    const listed = new Set(rows.filter((row) => row.listed).map((row) => enemyKey(row.name)));
    const embed = new EmbedBuilder().setColor(BRAND.colors.alert).setTitle(t("🗡️ Gank log and enemy list", "🗡️ Journal des embuscades et liste d'ennemis"));
    if (switches.gankLog) {
      const lines = gankLog(calls, GANK_LOG_LINES, deaths);
      embed.addFields({ name: t("Gank log (last 7 days)", "Journal des embuscades (7 derniers jours)"),
        value: lines.length ? gankLogText(lines, listed, lang) : t("No call for help or death in the last 7 days.", "Aucun appel à l'aide ni mort ces 7 derniers jours.") });
    }
    if (switches.enemies) {
      const waiting = rows.filter((row) => !row.listed).length;
      embed.addFields({ name: t("Enemy list", "Liste d'ennemis"), value: enemyListText(rows, lang) });
      if (waiting) embed.addFields({ name: t("Suggestions", "Suggestions"), value: t(`${waiting} waiting for an officer (/bg enemy action:add).`, `${waiting} en attente d'un officier (/bg enemy action:add).`) });
    }
    return embed.setFooter({ text: `${t("Guild members only. Names only.", "Membres de la guilde seulement. Noms seulement.")} ${reportedFooter(lang)}` });
  } catch (error) { console.warn("Gank log failed", error); return null; }
}

/** The gank log's calls: the last seven days (all the table keeps), from guildmates still in the guild. */
export async function loadRecentCalls(db: Pick<PrismaClient, "guildHelpCall">, guildId: string, now = new Date()): Promise<WeekCall[]> {
  return db.guildHelpCall.findMany({ where: { guildId, calledAt: { gte: new Date(now.getTime() - 7 * 86_400_000), lte: now }, member: { status: "ACTIVE" } },
    select: { memberId: true, character: true, zone: true, attackers: true, calledAt: true, clearedAt: true }, orderBy: { calledAt: "desc" }, take: 500 });
}

/** /bg enemy autocomplete: names to offer. For add: suggestions, Most wanted and the gank log's attackers; for remove: the list. */
export async function enemyChoices(db: Pick<PrismaClient, "guildHelpCall" | "guildEnemy"> & Partial<Pick<PrismaClient, "worldPvpEvent">>, guildId: string, action: string, typed: string, now = new Date()): Promise<string[]> {
  const prefix = typed.trim().toLowerCase();
  const rows = await enemyRows(db, guildId);
  let names: string[];
  if (action === "remove") names = rows.map((row) => row.name);
  else {
    const listed = new Set(rows.filter((row) => row.listed).map((row) => enemyKey(row.name)));
    const [calls, deaths] = await Promise.all([loadRecentCalls(db, guildId, now),
      db.worldPvpEvent ? loadRecentDeaths({ worldPvpEvent: db.worldPvpEvent }, guildId, now).catch(() => [] as DeathRow[]) : Promise.resolve([] as DeathRow[])]);
    names = enemyCandidates(calls, listed, action === "add" ? rows.filter((row) => !row.listed).map((row) => row.name) : [], deaths);
  }
  return names.filter((name) => !prefix || name.toLowerCase().includes(prefix)).slice(0, 25);
}
