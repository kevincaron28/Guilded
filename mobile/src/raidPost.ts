import type { OfficerRoster, RosterPlayer } from "./officerRaid";
import type { RaidSignupRow } from "./raidCounts";
import type { RaidRoleName } from "./signups";
import type { Lang } from "./i18n";

// The phone's raid post (12 Dec 2026, Kevin: "make it look more like the discord message with emojis ... stats for the people joining";
// "why dont we see people that signed up in game and are not linked?"). One model for the card, built from the full sign-up list
// (GET /api/v1/mobile/raid-roster) when it is loaded, else from the rows the standings feed already carries for the nearest raids.
// In-game answers of characters linked to nobody (🎮) sit in their role column, as on the Discord post (bot PR 1636).

export interface PostPlayer {
  name: string; role: RaidRoleName; className?: string; kind?: "MELEE" | "RANGED";
  late?: boolean; game?: boolean; guessed?: boolean; lead?: boolean;
}
export interface PostColumn { role: RaidRoleName; players: PostPlayer[]; cap: number | null; full: boolean; melee: number; ranged: number }
export interface RaidPostModel {
  columns: PostColumn[];
  maybe: PostPlayer[]; waitlist: PostPlayer[]; cantCome: PostPlayer[];
  /** Signed up (the three columns), as the Discord post's "Total". */
  total: number;
  /** Sum of the role caps when every role has one, else null. */
  seats: number | null;
  /** Which marks appear, for the legend under the card. */
  legend: { game: boolean; guessed: boolean; late: boolean; lead: boolean };
  /** Names came from the full list (true) or from the feed's rows, which stop at 40 and leave out who can't come (false). */
  full: boolean;
}

export const POST_ROLES: RaidRoleName[] = ["TANK", "HEALER", "DPS"];
const LETTER: Record<RaidSignupRow["role"], RaidRoleName> = { T: "TANK", H: "HEALER", D: "DPS" };
const byName = (a: PostPlayer, b: PostPlayer) => Number(Boolean(b.lead)) - Number(Boolean(a.lead)) || a.name.localeCompare(b.name);
// Classes that can only deal damage: an unlinked in-game answer of one is surely DPS, any other class was guessed DPS by the bot.
const DPS_ONLY = new Set(["ROGUE", "MAGE", "WARLOCK", "HUNTER"]);
const key = (name: string) => name.split("-")[0]!.trim().toLowerCase();

function fromRow(row: RaidSignupRow): PostPlayer {
  return {
    name: row.name, role: LETTER[row.role],
    ...(row.className ? { className: row.className } : {}),
    ...(row.kind ? { kind: row.kind === "M" ? "MELEE" as const : "RANGED" as const } : {}),
    // The feed has no guessed mark; an unlinked answer of a class that can heal or tank was guessed DPS by the bot.
    ...(row.game ? { game: true, ...(row.role === "D" && !DPS_ONLY.has(row.className ?? "") ? { guessed: true } : {}) } : {})
  };
}
const fromRoster = (player: RosterPlayer): PostPlayer => ({
  name: player.name, role: player.role,
  ...(player.className ? { className: player.className } : {}), ...(player.kind ? { kind: player.kind } : {}),
  ...(player.late ? { late: true } : {}), ...(player.game ? { game: true } : {}), ...(player.guessed ? { guessed: true } : {}), ...(player.lead ? { lead: true } : {})
});

function build(signed: PostPlayer[], maybe: PostPlayer[], waitlist: PostPlayer[], cantCome: PostPlayer[], limits: Record<RaidRoleName, number | null>, full: boolean, leader: string | null): RaidPostModel {
  // The leader gets the crown wherever they answered (an unlinked event maker's crown comes from the bot already).
  const leadKey = leader ? key(leader.replace(/\s*\u{1F3AE}$/u, "")) : null;
  const mark = (list: PostPlayer[]) => list.map((player) => leadKey && key(player.name) === leadKey ? { ...player, lead: true } : player).sort(byName);
  const columns = POST_ROLES.map((role): PostColumn => {
    const players = mark(signed.filter((player) => player.role === role));
    const cap = limits[role];
    return { role, players, cap, full: cap !== null && cap > 0 && players.length >= cap,
      melee: players.filter((player) => player.kind === "MELEE").length, ranged: players.filter((player) => player.kind === "RANGED").length };
  });
  const all = [...signed, ...maybe, ...waitlist];
  const caps = POST_ROLES.map((role) => limits[role]);
  return {
    columns, maybe: mark(maybe), waitlist: mark(waitlist), cantCome: mark(cantCome),
    total: signed.length,
    seats: caps.every((cap) => cap !== null && cap > 0) ? caps.reduce<number>((sum, cap) => sum + (cap ?? 0), 0) : null,
    legend: { game: all.some((p) => p.game), guessed: all.some((p) => p.guessed), late: all.some((p) => p.late), lead: Boolean(leadKey) || all.some((p) => p.lead) },
    full
  };
}

const NO_LIMITS: Record<RaidRoleName, number | null> = { TANK: null, HEALER: null, DPS: null };

/** The card from the feed's rows only (no sign-in, a preview, or before the full list loads). */
export function postFromRows(rows: readonly RaidSignupRow[] | null | undefined, leader: string | null = null): RaidPostModel {
  const players = (rows ?? []).map((row) => ({ row, player: fromRow(row) }));
  const of = (status: RaidSignupRow["status"]) => players.filter(({ row }) => row.status === status).map(({ player }) => player);
  return build(of("S"), of("M"), of("W"), [], NO_LIMITS, false, leader);
}

/** The next raid as the feed's nextRaid block sends it (players with a role name, maybes by name). */
export function postFromNext(players: readonly { name: string; role: string }[], maybe: readonly string[], leader: string | null = null): RaidPostModel {
  const role = (value: string): RaidRoleName => value === "TANK" || value === "HEALER" ? value : "DPS";
  return build(players.map((player) => ({ name: player.name, role: role(player.role) })), maybe.map((name) => ({ name, role: "DPS" as const })), [], [], NO_LIMITS, false, leader);
}

/**
 * The card from the full list. An older bot leaves the in-game answers of unlinked characters out of that list: the feed's rows
 * carry them, so any 🎮 row whose name is not on the list is added (Kevin's 12 Dec screenshot: "Signed up 1" but "Nobody").
 */
export function postFromRoster(roster: OfficerRoster, rows?: readonly RaidSignupRow[] | null, leader: string | null = null): RaidPostModel {
  const listed = new Set([...POST_ROLES.flatMap((role) => roster.signedUp[role]), ...roster.maybe, ...roster.waitlist, ...roster.cantCome].map((player) => key(player.name)));
  const extra = (rows ?? []).filter((row) => row.game && !listed.has(key(row.name)));
  const signed = [...POST_ROLES.flatMap((role) => roster.signedUp[role].map(fromRoster)), ...extra.filter((row) => row.status === "S").map(fromRow)];
  const maybe = [...roster.maybe.map(fromRoster), ...extra.filter((row) => row.status === "M").map(fromRow)];
  return build(signed, maybe, roster.waitlist.map(fromRoster), roster.cantCome.map(fromRoster), roster.raid.limits, true, roster.leader ?? leader);
}

/** "in 2 d 4 h", "in 35 min", "now" — the Discord post's live relative time. */
export function startsIn(at: string, lang: Lang, now = Date.now()): string {
  const ms = Date.parse(at) - now;
  if (!Number.isFinite(ms)) return "";
  if (ms <= 0) return lang === "fr" ? "commencé" : "started";
  const minutes = Math.round(ms / 60_000);
  const days = Math.floor(minutes / 1440), hours = Math.floor((minutes % 1440) / 60), mins = minutes % 60;
  const d = lang === "fr" ? "j" : "d";
  const span = days > 0 ? `${days} ${d}${hours ? ` ${hours} h` : ""}` : hours > 0 ? `${hours} h${mins ? ` ${mins} min` : ""}` : `${Math.max(1, mins)} min`;
  return lang === "fr" ? `dans ${span}` : `in ${span}`;
}

/** Seats still free per capped role, for the "Open spots" line. */
export const openSpots = (model: RaidPostModel): { role: RaidRoleName; open: number }[] =>
  model.columns.flatMap((column) => column.cap !== null && column.cap > column.players.length ? [{ role: column.role, open: column.cap - column.players.length }] : []);

/** Seats left in one role: null when the role has no cap or the caps are not known yet (they come with the full list). */
export const roleRoom = (model: RaidPostModel, role: RaidRoleName): number | null => {
  const column = model.columns.find((item) => item.role === role);
  return column && column.cap !== null && column.cap > 0 ? Math.max(0, column.cap - column.players.length) : null;
};
