// The Guilded app's Play door (review 23, 22 December 2026): the board's own row past the top rows, who played today,
// the share line of today's run. Pure, so it is tested without the screen.
import type { Lang } from "../i18n";
import { clock } from "./words";

export const BOARD_ROWS = 20;

/** The rows shown, and my own row with its rank when it sits past them. */
export function pinMine<T extends { me: boolean }>(rows: T[], limit = BOARD_ROWS): { top: T[]; mine: { row: T; rank: number } | null } {
  const top = rows.slice(0, limit);
  const at = rows.findIndex((r) => r.me);
  return { top, mine: at >= limit ? { row: rows[at]!, rank: at + 1 } : null };
}

/** "8 guildmates played today", or null with nobody on the board. */
export function playedToday(lang: Lang, count: number): string | null {
  if (count <= 0) return null;
  if (lang === "fr") return count === 1 ? "1 membre de la guilde a joué aujourd'hui" : `${count} membres de la guilde ont joué aujourd'hui`;
  return count === 1 ? "1 guildmate played today" : `${count} guildmates played today`;
}

/** A short line for the phone's share sheet after today's run. */
export function doorShareText(lang: Lang, day: string, arena: string, mine: { score: number; seconds: number; kills: number; won: boolean }): string {
  const fr = lang === "fr";
  const locale = fr ? "fr-CA" : "en-CA";
  const head = `Guilded · ${fr ? "Donjon du jour" : "Daily Dungeon Run"} ${day} · ${arena}`;
  const kills = `${mine.kills} ${fr ? (mine.kills === 1 ? "victime" : "victimes") : mine.kills === 1 ? "kill" : "kills"}`;
  const boss = mine.won ? ` · ${fr ? "Seigneur vaincu" : "Crypt Lord down"}` : "";
  return `${head}\n${mine.score.toLocaleString(locale)} pts · ${clock(mine.seconds)} · ${kills}${boss}`;
}

export const DOOR_WORDS = {
  changeClass: { en: "Change class", fr: "Changer de classe" },
  shareToday: { en: "Share my score", fr: "Partager mon score" },
  yourPlace: { en: "Your place", fr: "Ta place" }
} as const;
export const dw = (lang: Lang, key: keyof typeof DOOR_WORDS): string => DOOR_WORDS[key][lang];
