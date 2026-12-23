// The pure half of prefs.ts (page review 30): the start tabs and how a stored value is read back. Tested without the phone.
import type { ClockStyle } from "./i18n";

export type StartTab = "auto" | "guild" | "stats" | "play" | "news" | "me";
export const START_TABS: StartTab[] = ["auto", "guild", "stats", "play", "news", "me"];
export const parseStartTab = (raw: string | null): StartTab => (START_TABS as string[]).includes(raw ?? "") ? raw as StartTab : "auto";
export const parseClock = (raw: string | null): ClockStyle => (raw === "12" || raw === "24" ? raw : "auto");
