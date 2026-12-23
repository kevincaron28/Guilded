// The header and tab bar (page review 33, 22 December 2026): how many upcoming raids wait for my answer, and the
// offline line. Pure, so it is tested without the screen.
import { updatedAgo } from "./cache";
import type { Lang } from "./i18n";
import { signable } from "./signups";

/** Upcoming bot raids with no answer of mine yet (in, late, maybe, can't come). Raids I can't answer from the phone don't count. */
export function unansweredCount(raids: { id: string; at: string }[] | null | undefined, answers: Record<string, { status?: string | null } | undefined>, now: number): number {
  return (raids ?? []).filter((raid) => signable(raid.id) && Date.parse(raid.at) > now && !answers[raid.id]?.status).length;
}

/** "Offline · updated 12 min ago" while the app shows saved data because a refresh failed; null otherwise. */
export function offlineLine(snapshot: { stale?: boolean; savedAt?: number } | null | undefined, now: number, lang: Lang): string | null {
  if (!snapshot?.stale || !snapshot.savedAt) return null;
  return `${lang === "fr" ? "Hors ligne" : "Offline"} · ${lang === "fr" ? "mis à jour" : "updated"} ${updatedAgo(snapshot.savedAt, now, lang)}`;
}
