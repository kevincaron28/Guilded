// Sign-in additions (page review 32, 22 December 2026): how long the code has left, and the "Having trouble?" fixes.
import type { Lang } from "../i18n";

/** "4:12" left until `expiresAt`, or null once it has passed (or the date can't be read). */
export function timeLeft(expiresAt: string, now: number): string | null {
  const end = Date.parse(expiresAt);
  if (!Number.isFinite(end)) return null;
  const s = Math.floor((end - now) / 1000);
  if (s <= 0) return null;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const SIGN_IN_WORDS = {
  expiresIn: { en: "Expires in {time}", fr: "Expire dans {time}" },
  newCode: { en: "Get a new code", fr: "Obtenir un nouveau code" },
  trouble: { en: "Having trouble signing in?", fr: "Un problème pour te connecter ?" },
  fix1: { en: "Use the same Discord account as the Windows companion. A different account sees no characters.", fr: "Prends le même compte Discord que le compagnon Windows. Un autre compte ne voit aucun personnage." },
  fix2: { en: "Your Discord server needs the Guilded bot. Ask an officer if it's not in the list on the page.", fr: "Ton serveur Discord doit avoir le bot Guilded. Demande à un officier s'il n'est pas dans la liste de la page." },
  fix3: { en: "If the page didn't open or nothing happened, press Open the page again, or start over with a new code.", fr: "Si la page ne s'est pas ouverte ou que rien ne se passe, touche Ouvrir la page encore, ou recommence avec un nouveau code." }
} as const;
export const siw = (lang: Lang, key: keyof typeof SIGN_IN_WORDS, vars?: Record<string, string>): string =>
  Object.entries(vars ?? {}).reduce<string>((text, [k, v]) => text.replace(`{${k}}`, v), SIGN_IN_WORDS[key][lang]);
