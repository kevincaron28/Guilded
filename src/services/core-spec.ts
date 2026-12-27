import type { RaidRole } from "../generated/prisma/client.js";
import type { WowSpecialization } from "../wow-specializations.js";
import { canonicalSpecialization } from "../wow-specializations.js";
import { canonicalClass } from "./character-display.js";
import { specRole, specsForRole } from "./dps-kind.js";

// The spec an officer or raid leader sets for a player in a raid core (RaidCoreMember.spec, owner
// request 21 December 2026: "the officer or raid leader is the final boss that decides what goes where
// in a core"). It wins over the spec the addon reports, on the core's roster and as the default spec of
// that player's sign-ups to the core's raids. Empty means the character's own spec.

const ROLES: RaidRole[] = ["TANK", "HEALER", "DPS"];

/** Every spec of a class in the guild's WoW version, tanks first, then healers, then damage. */
export function classSpecs(className: string | null | undefined): WowSpecialization[] {
  return ROLES.flatMap((role) => specsForRole(className, role));
}

/** The raid role a spec plays: tank, healer or DPS (melee and ranged). */
export function specRaidRole(spec: WowSpecialization): RaidRole {
  const role = specRole(spec);
  return role === "TANK" || role === "HEALER" ? role : "DPS";
}

/** The spec named for this class (any spelling, English or French), or null when it is not one of the class's specs in the guild's WoW version. */
export function findClassSpec(className: string | null | undefined, value: string | null | undefined): WowSpecialization | null {
  const known = canonicalSpecialization(canonicalClass(className), value);
  return known && classSpecs(className).some((spec) => spec.key === known.key) ? known : null;
}

/** The saved core spec while it still fits the character's class and the spot's role, else null (it is then cleared). */
export function fittingCoreSpec(className: string | null | undefined, spec: string | null | undefined, role: RaidRole): string | null {
  if (!spec?.trim()) return null;
  return specsForRole(className, role).find((entry) => entry.name === spec)?.name ?? null;
}

/** The character as the core shows it: the officer's spec in place of the reported one. */
export function withCoreSpec<T extends { spec?: string | null }>(character: T, spec: string | null | undefined): T {
  return spec?.trim() ? { ...character, spec } : character;
}
