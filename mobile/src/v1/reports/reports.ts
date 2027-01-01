// The gank log and the officers' guild health page: parsing of GET /api/v1/me/gank-log and /api/v1/me/guild-health, and their texts. No React.
import type { Lang } from "../../i18n";

export interface GankRow { kind: "call" | "death"; character: string; zone: string; at: string; cleared: boolean; attackers: { name: string; listed: boolean }[] }
export interface GankLog { on: { gankLog: boolean; enemies: boolean }; lines: GankRow[]; enemies: { name: string; note: string | null }[]; waiting: number }
export interface GuildHealth {
  members: number; characters: number; classes: [string, number][]; levels: { label: string; count: number }[]; withoutCharacter: number; openApplications: number;
  retention: { days: number; joined: number; stillHere: number }[]; inactiveDays: number; inactiveTotal: number; inactive: { name: string; member: string; lastSeen: string | null }[];
}

const obj = (v: unknown): Record<string, unknown> | null => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const arr = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const str = (v: unknown, max = 80): string => typeof v === "string" ? v.slice(0, max) : "";
const num = (v: unknown): number => typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.trunc(v) : 0;

export function parseGankLog(body: unknown): GankLog | null {
  const row = obj(body), on = obj(row?.on);
  if (!row || !on) return null;
  return {
    on: { gankLog: on.gankLog === true, enemies: on.enemies === true },
    lines: arr(row.lines).flatMap((value): GankRow[] => {
      const line = obj(value), at = str(line?.at, 40);
      if (!line || !str(line.character) || !Number.isFinite(Date.parse(at))) return [];
      return [{ kind: line.kind === "death" ? "death" : "call", character: str(line.character, 60), zone: str(line.zone, 60), at, cleared: line.cleared === true,
        attackers: arr(line.attackers).flatMap((one) => { const a = obj(one); return a && str(a.name) ? [{ name: str(a.name, 60), listed: a.listed === true }] : []; }) }];
    }),
    enemies: arr(row.enemies).flatMap((value) => { const e = obj(value); return e && str(e.name) ? [{ name: str(e.name, 60), note: str(e.note, 120) || null }] : []; }),
    waiting: num(row.waiting)
  };
}

/** "Ganked by 🎯 Slasher, Bob", "Called for help: no name seen", "… all clear". */
export function gankText(line: GankRow, lang: Lang): string {
  const fr = lang === "fr";
  const who = line.attackers.length ? line.attackers.map((one) => `${one.listed ? "🎯 " : ""}${one.name}`).join(", ") : fr ? "aucun nom vu" : "no name seen";
  if (line.kind === "death") return `${fr ? "Mort par" : "Killed by"} ${who}`;
  return `${fr ? "Appel à l'aide :" : "Called for help:"} ${who}${line.cleared ? fr ? " · tout va bien" : " · all clear" : ""}`;
}

export function parseGuildHealth(body: unknown): GuildHealth | null {
  const row = obj(body);
  if (!row || typeof row.members !== "number") return null;
  return {
    members: num(row.members), characters: num(row.characters), withoutCharacter: num(row.withoutCharacter), openApplications: num(row.openApplications),
    classes: arr(row.classes).flatMap((value): [string, number][] => Array.isArray(value) && typeof value[0] === "string" ? [[value[0], num(value[1])]] : []),
    levels: arr(row.levels).flatMap((value) => { const l = obj(value); return l && str(l.label) ? [{ label: str(l.label, 20), count: num(l.count) }] : []; }),
    retention: arr(row.retention).flatMap((value) => { const r = obj(value); return r && num(r.joined) ? [{ days: num(r.days), joined: num(r.joined), stillHere: num(r.stillHere) }] : []; }),
    inactiveDays: num(row.inactiveDays) || 30, inactiveTotal: num(row.inactiveTotal),
    inactive: arr(row.inactive).flatMap((value) => { const i = obj(value); return i && str(i.name) ? [{ name: str(i.name, 60), member: str(i.member, 60), lastSeen: Number.isFinite(Date.parse(str(i.lastSeen, 40))) ? str(i.lastSeen, 40) : null }] : []; })
  };
}

/** "45 days ago", "never seen in game" (no addon data yet, so not proof of anything). */
export function seenText(lastSeen: string | null, nowMs: number, lang: Lang): string {
  if (!lastSeen) return lang === "fr" ? "jamais vu en jeu" : "never seen in game";
  const days = Math.max(0, Math.floor((nowMs - Date.parse(lastSeen)) / 86_400_000));
  return lang === "fr" ? `vu il y a ${days} jours` : `seen ${days} days ago`;
}

export const stillHerePercent = (row: { joined: number; stillHere: number }): number => Math.round((row.stillHere / row.joined) * 100);

export const SAMPLE_GANK: unknown = { on: { gankLog: true, enemies: true }, waiting: 1, enemies: [{ name: "Slasher", note: "camps Crossroads" }], lines: [
  { kind: "death", character: "Aelira", zone: "Stranglethorn Vale", at: "2027-01-01T18:20:00Z", cleared: false, attackers: [{ name: "Slasher", listed: true }] },
  { kind: "call", character: "Borin", zone: "The Barrens", at: "2026-12-31T22:05:00Z", cleared: true, attackers: [] }
] };
export const SAMPLE_HEALTH: unknown = { members: 42, characters: 71, classes: [["Warrior", 14], ["Mage", 11], ["Priest", 9]], levels: [{ label: "40-59", count: 20 }, { label: "60+", count: 38 }], withoutCharacter: 3, openApplications: 2,
  retention: [{ days: 30, joined: 50, stillHere: 41 }], inactiveDays: 30, inactiveTotal: 2, inactive: [{ name: "Tomas", member: "tomas", lastSeen: "2026-11-02T20:00:00Z" }, { name: "Ysa", member: "ysa", lastSeen: null }] };
