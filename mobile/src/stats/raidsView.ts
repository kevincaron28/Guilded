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
