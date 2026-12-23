// Page review 18 (22 Dec 2026, Kevin: "All 6"): the Dungeons board's filters, search and highlights, on the phone only.
import type { BoardCharacter, BoardGuild } from "./publicApi";

const key = (text: string | null | undefined) => (text ?? "").trim().toLowerCase();

/** The classes and roles on a board, for its filter chips (in board order, each once). */
export const classesOn = (rows: readonly BoardCharacter[]): string[] => [...new Set(rows.map((r) => r.className).filter((c): c is string => Boolean(c)))];
export const rolesOn = (rows: readonly BoardCharacter[]): string[] => [...new Set(rows.map((r) => r.role).filter((c): c is string => Boolean(c)))];

/** The characters that match the picked class and role and the search (a name or a guild, any case). */
export function filterCharacters(rows: readonly BoardCharacter[], pick: { className?: string | null; role?: string | null; query?: string }): BoardCharacter[] {
  const q = key(pick.query);
  return rows.filter((r) => (!pick.className || r.className === pick.className) && (!pick.role || r.role === pick.role)
    && (!q || key(r.name).includes(q) || key(r.guild).includes(q)));
}

/** The guilds that match the search. */
export const filterGuilds = (rows: readonly BoardGuild[], query?: string): BoardGuild[] => { const q = key(query); return q ? rows.filter((g) => key(g.name).includes(q)) : [...rows]; };

/** A followed player (the Players tab's list), by name in any case. */
export const isFollowed = (name: string, followed: readonly { name: string }[]): boolean => followed.some((f) => key(f.name) === key(name));

/** The guild signed in on this phone, by name in any case (the board shows in-game guild names). */
export const isMyGuild = (name: string | null | undefined, mine: string | null | undefined): boolean => Boolean(key(name)) && key(name) === key(mine);

/** The first ten rows, or all of them once "Show all" is pressed. */
export const FIRST_ROWS = 10;
export const firstRows = <T,>(rows: readonly T[], all: boolean): T[] => all ? [...rows] : rows.slice(0, FIRST_ROWS);

/** A run's time as m:ss (or h:mm:ss), for each dungeon's board. */
export const clock = (sec: number): string => { const s = Math.max(0, Math.round(sec)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`; };
