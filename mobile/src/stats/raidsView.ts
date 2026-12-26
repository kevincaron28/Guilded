import type { Lang } from "../i18n";
import type { RaidBoard, RaidKill } from "../publicApi";

const MONTHS = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"]
} as const;

/** "9 December" / "9 décembre" from the server's `opensAt` (UTC). Falls back to the launch date the server announced. */
export function raidOpenDate(opensAt: string | null, lang: Lang): string {
  const at = opensAt ? new Date(opensAt) : new Date(Date.UTC(2026, 11, 9));
  const date = Number.isNaN(at.getTime()) ? new Date(Date.UTC(2026, 11, 9)) : at;
  return `${date.getUTCDate()} ${MONTHS[lang][date.getUTCMonth()]}`;
}

/** What the Raids section shows: the "opens 9 December" note before any kill, a plain empty note after the opening, else the boards. */
export function raidsView(board: RaidBoard): "opens" | "none" | "boards" {
  if (board.guilds.length > 0) return "boards";
  return board.open ? "none" : "opens";
}


export interface GuildRaid { instanceId: number; instance: string; killed: number; known: number; kills: RaidKill[] }

/** One guild's raids from the per-raid boards. Two guilds can share a name, so the public page's address decides when both have one. */
export function guildRaids(board: RaidBoard, guild: { name: string; slug: string | null }): GuildRaid[] {
  return (board.raids ?? []).flatMap((raid) => {
    const row = raid.guilds.find((entry) => guild.slug && entry.slug ? entry.slug === guild.slug : entry.name === guild.name);
    return row ? [{ instanceId: raid.instanceId, instance: raid.instance, killed: row.bosses, known: Math.max(raid.knownBosses, row.bosses), kills: row.kills }] : [];
  });
}

/** A fight length as 4:05, or null when the addon did not time the pull. */
export function fightTime(seconds: number | null): string | null {
  if (!seconds || seconds < 1) return null;
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// Page review 20 (22 Dec 2026, Kevin: "All 6"): the Raids board's search, newest kills, last kill and first kills by raid.

/** Guilds whose name holds the search, any case. */
export function searchRaidGuilds<T extends { name: string }>(rows: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  return q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : [...rows];
}

/** "Last kill today", "yesterday", "3 days ago" (null without a date). */
export function lastKillText(iso: string | null, now: number, lang: Lang): string | null {
  const at = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(at)) return null;
  const days = Math.max(0, Math.floor((now - at) / 86_400_000));
  if (lang === "fr") return days === 0 ? "Dernière victoire aujourd'hui" : days === 1 ? "Dernière victoire hier" : `Dernière victoire il y a ${days} jours`;
  return days === 0 ? "Last kill today" : days === 1 ? "Last kill yesterday" : `Last kill ${days} days ago`;
}

export interface NewestKill { guild: string; slug: string | null; boss: string; instance: string; killedAt: string }
/** The newest boss kills across every guild, from the per-raid boards (each guild's first kill of each boss). */
export function newestKills(board: RaidBoard, count = 5): NewestKill[] {
  const all = (board.raids ?? []).flatMap((raid) => raid.guilds.flatMap((g) => g.kills.flatMap((k) => k.killedAt && Number.isFinite(Date.parse(k.killedAt))
    ? [{ guild: g.name, slug: g.slug, boss: k.boss, instance: raid.instance, killedAt: k.killedAt }] : [])));
  return all.sort((a, b) => Date.parse(b.killedAt) - Date.parse(a.killedAt)).slice(0, count);
}

/** "1 first kill", "3 first kills": bosses this guild killed before every other guild on Guilded. Never the game's real world firsts, which Guilded can't know. */
export function firstKillsText(count: number, lang: Lang): string {
  return lang === "fr" ? `${count} ${count < 2 ? "première victoire" : "premières victoires"}` : `${count} first ${count === 1 ? "kill" : "kills"}`;
}

/** First kills on Guilded grouped by raid, in the order the raids first appear. */
export function firstsByRaid<T extends { instance: string }>(firsts: readonly T[]): { instance: string; firsts: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const f of firsts) groups.set(f.instance, [...(groups.get(f.instance) ?? []), f]);
  return [...groups.entries()].map(([instance, list]) => ({ instance, firsts: list }));
}
