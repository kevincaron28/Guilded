import type { PrismaClient } from "../generated/prisma/client.js";
import { GEAR_MAX_AGE_MS } from "./character-display.js";
import { MemberAnswerError } from "./member-answer.js";

// Application minimums of a raid core (owner, 21 Dec 2026: "leaders can also have a way to filter applications or put minimums,
// like ilvl enchants"). Officers set them from the core card's Officer menu. An application whose character is known to be
// below a minimum is refused with the reason; when the bot does not know (no level yet, no gear check in the last 24 hours, or a
// character it cannot find) the application goes through and the officers' card says what could not be checked.

export interface CoreMinimums { applyMinLevel: number | null; applyMinItemLevel: number | null; applyNeedEnchants: boolean }
type Lang = "en" | "fr";
type Db = Pick<PrismaClient, "character">;

export const hasMinimums = (core: CoreMinimums) => core.applyMinLevel != null || core.applyMinItemLevel != null || core.applyNeedEnchants;

const pick = (lang: Lang, en: string, fr: string) => (lang === "fr" ? fr : en);

/** "Level 60 · ilvl 55 · enchants" (or "none"), for the Officer menu and the minimums form. */
export function minimumsText(core: CoreMinimums, lang: Lang): string {
  const parts = [
    core.applyMinLevel != null ? pick(lang, `level ${core.applyMinLevel}`, `niveau ${core.applyMinLevel}`) : "",
    core.applyMinItemLevel != null ? `ilvl ${core.applyMinItemLevel}` : "",
    core.applyNeedEnchants ? pick(lang, "enchants", "enchantements") : ""
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : pick(lang, "none", "aucun");
}

/** The minimums form: blank clears a number; enchants takes yes/no (oui/non). Throws a readable error on bad input. */
export function parseMinimums(input: { level: string; itemLevel: string; enchants: string }, lang: Lang): CoreMinimums {
  const number = (text: string, max: number, what: string) => {
    const value = text.trim();
    if (!value) return null;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > max) throw new MemberAnswerError(pick(lang, `${what} must be a whole number from 1 to ${max}, or blank.`, `${what} : un nombre entier de 1 à ${max}, ou vide.`));
    return parsed;
  };
  const enchants = input.enchants.trim().toLowerCase();
  if (enchants && !/^(yes|y|oui|o|no|n|non)$/.test(enchants)) throw new MemberAnswerError(pick(lang, "Enchants: answer yes or no.", "Enchantements : réponds oui ou non."));
  return {
    applyMinLevel: number(input.level, 100, pick(lang, "Minimum level", "Niveau minimum")),
    applyMinItemLevel: number(input.itemLevel, 1000, pick(lang, "Minimum item level", "Niveau d'objet minimum")),
    applyNeedEnchants: /^(yes|y|oui|o)$/.test(enchants)
  };
}

export interface MinimumsCheck {
  /** Known failures: the application is refused. */
  failures: string[];
  /** One line per minimum for the officers' card: ✅ met, ❌ not met, ❔ could not check. Empty without minimums. */
  lines: string[];
}

type CheckedCharacter = {
  name: string; level: number | null;
  readinessSnapshots: { itemLevel: number | null; inspectedAt: Date; findings: { code: string }[] }[];
};
const CHECK_SELECT = {
  name: true, level: true,
  readinessSnapshots: { orderBy: { inspectedAt: "desc" as const }, take: 1, select: { itemLevel: true, inspectedAt: true, findings: { where: { resolved: false }, select: { code: true } } } }
} as const;

/** Pure: the check of one character (or none found) against the minimums. */
export function evaluateMinimums(core: CoreMinimums, character: CheckedCharacter | null, lang: Lang, now = new Date()): MinimumsCheck {
  const failures: string[] = [], lines: string[] = [];
  if (!hasMinimums(core)) return { failures, lines };
  const snapshot = character?.readinessSnapshots[0];
  const fresh = snapshot && now.getTime() - snapshot.inspectedAt.getTime() <= GEAR_MAX_AGE_MS ? snapshot : null;
  const unknown = (what: string) => lines.push(`❔ ${what}: ${pick(lang, "not known", "inconnu")}`);
  if (core.applyMinLevel != null) {
    const what = pick(lang, `Level ${core.applyMinLevel}+`, `Niveau ${core.applyMinLevel}+`);
    if (!character || character.level == null) unknown(what);
    else if (character.level < core.applyMinLevel) {
      lines.push(`❌ ${what}: ${character.level}`);
      failures.push(pick(lang, `level ${character.level} (minimum ${core.applyMinLevel})`, `niveau ${character.level} (minimum ${core.applyMinLevel})`));
    } else lines.push(`✅ ${what}: ${character.level}`);
  }
  if (core.applyMinItemLevel != null) {
    const what = `ilvl ${core.applyMinItemLevel}+`;
    const itemLevel = fresh?.itemLevel != null && fresh.itemLevel > 0 ? Math.floor(fresh.itemLevel) : null;
    if (itemLevel == null) unknown(what);
    else if (itemLevel < core.applyMinItemLevel) {
      lines.push(`❌ ${what}: ${itemLevel}`);
      failures.push(pick(lang, `item level ${itemLevel} (minimum ${core.applyMinItemLevel})`, `niveau d'objet ${itemLevel} (minimum ${core.applyMinItemLevel})`));
    } else lines.push(`✅ ${what}: ${itemLevel}`);
  }
  if (core.applyNeedEnchants) {
    const what = pick(lang, "Enchants", "Enchantements");
    if (!fresh) unknown(what);
    else if (fresh.findings.some((finding) => finding.code === "MISSING_ENCHANTS")) {
      lines.push(`❌ ${what}: ${pick(lang, "missing", "manquants")}`);
      failures.push(pick(lang, "missing enchants", "enchantements manquants"));
    } else lines.push(`✅ ${what}`);
  }
  return { failures, lines };
}

/** The applicant's character: the picked one (id), else theirs named as typed ("Name" or "Name-Realm"), else none. */
export async function checkCoreMinimums(database: Db, core: CoreMinimums, memberId: string, character: { id?: string | null; typed?: string | null }, lang: Lang, now = new Date()): Promise<MinimumsCheck> {
  if (!hasMinimums(core)) return { failures: [], lines: [] };
  let found: CheckedCharacter | null = null;
  if (character.id) found = await database.character.findFirst({ where: { id: character.id, memberId }, select: CHECK_SELECT });
  if (!found && character.typed?.trim()) {
    const typed = character.typed.trim(), bare = typed.replace(/-[^-]*$/, "").trim();
    const names = [...new Set([typed, bare].filter(Boolean))];
    const rows = await database.character.findMany({ where: { memberId, OR: names.flatMap((name) => [
      { name: { equals: name, mode: "insensitive" as const } }, { displayName: { equals: name, mode: "insensitive" as const } }]) }, select: CHECK_SELECT, take: 2 });
    // Two of theirs answer to that name: no guess, the card says it could not check.
    if (rows.length === 1) found = rows[0]!;
  }
  return evaluateMinimums(core, found, lang, now);
}

/** The refusal shown to the applicant. */
export const minimumsRefusal = (coreName: string, failures: string[], lang: Lang) => pick(lang,
  `**${coreName}** asks for more for now: ${failures.join(", ")}. Apply again once your character meets it (a fresh gear check comes from the addon and the companion).`,
  `**${coreName}** demande plus pour l'instant : ${failures.join(", ")}. Recandidate quand ton personnage y arrive (une vérification d'équipement récente vient de l'addon et du compagnon).`);
