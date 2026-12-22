/**
 * The role a raid answer starts on (page review 2, 22 Dec 2026, Kevin: "All 6"): before I answer, the card picks the role of my main
 * (its raid team role, else its spec), else the role I answer with most, instead of showing DPS for everyone. No React here.
 */
import type { CharacterCard } from "./api";
import type { MySignup, RaidRoleName } from "./signups";

const TANK_SPECS = new Set(["protection", "guardian", "blood", "vengeance", "brewmaster"]);
const HEAL_SPECS = new Set(["holy", "discipline", "restoration", "mistweaver", "preservation"]);

/** A spec name as the companion sends it ("Restoration", "Protection"); null when it does not say. */
export function specRole(spec: string | null | undefined): RaidRoleName | null {
  const name = (spec ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (!name) return null;
  if (TANK_SPECS.has(name)) return "TANK";
  if (HEAL_SPECS.has(name)) return "HEALER";
  return "DPS";
}

const asRole = (value: string | null | undefined): RaidRoleName | null => value === "TANK" || value === "HEALER" || value === "DPS" ? value : null;

export interface SuggestedRole { role: RaidRoleName; from: "main" | "answers"; name?: string }

export function suggestedRole(characters: readonly CharacterCard[], answers: Readonly<Record<string, MySignup>>): SuggestedRole | null {
  const main = characters.find((character) => character.isMain && character.current) ?? characters.find((character) => character.isMain);
  const mainRole = main ? asRole(main.cores.find((core) => !core.bench)?.role ?? main.cores[0]?.role) ?? specRole(main.spec) : null;
  if (main && mainRole) return { role: mainRole, from: "main", name: main.displayName || main.name };
  const counts = new Map<RaidRoleName, number>();
  for (const answer of Object.values(answers)) if (answer.role && answer.status && answer.status !== "CANCELLED") counts.set(answer.role, (counts.get(answer.role) ?? 0) + 1);
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return best ? { role: best[0], from: "answers" } : null;
}
