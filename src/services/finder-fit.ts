import type { RaidRole } from "../generated/prisma/client.js";
import { factionOfRace } from "../../companion/race-faction.mjs";
import { foreverRealmParts } from "./realm-check.js";
import { rolesForClass } from "./raid-signup-extras.js";

// Live dungeon finder stage 1 (docs/plans/DUNGEON_FINDER_STAGE1.md, plan of 17 December 2026 "Only groups you can join"): a player sees
// a group only when the character they chose could join it in game. Every check is here, on the bot, so the phone, the Discord buttons
// and (stage 4) the addon show the same list. A fact the bot does not know never hides a group: an unknown level, faction or ruleset fits.

export const RULESETS = ["normal", "pvp", "rp", "rppvp"] as const;
export type Ruleset = typeof RULESETS[number];
export const asRuleset = (value: unknown): Ruleset | null => typeof value === "string" && (RULESETS as readonly string[]).includes(value.toLowerCase()) ? value.toLowerCase() as Ruleset : null;

export interface FitCharacter { name: string; className: string | null; level: number | null; realm: string | null; ruleset: string | null; race: string | null; hardcore: boolean }
/** What a group asks: its leader's region and ruleset ("americas:pvp", "?:pvp", or null), faction, Hardcore, levels and open roles. */
export interface FitGroup { roles: boolean; minLevel: number | null; maxLevel: number | null; ruleset: string | null; faction: string | null; hardcore: boolean;
  /** Roles with a free seat (a dungeon), or ["DPS"] when any role still has room in a group that takes any role; empty = full. */
  openRoles: readonly RaidRole[] }
export type FitReason = "ruleset" | "faction" | "hardcore" | "level" | "role";

/** Region and ruleset of a character: what its realm says, else the ruleset its member gave. "region:ruleset" with "?" for unknown parts; null when neither is known. */
export function characterRuleset(character: Pick<FitCharacter, "realm" | "ruleset">): string | null {
  const parts = foreverRealmParts(character.realm);
  const ruleset = parts.ruleset ?? asRuleset(character.ruleset);
  if (!parts.region && !ruleset) return null;
  return `${parts.region ?? "?"}:${ruleset ?? "?"}`;
}

/** The character's ruleset is unknown: the phone asks once ("Which ruleset is Lebowski on?"). */
export const needsRuleset = (character: Pick<FitCharacter, "realm" | "ruleset">) => !(foreverRealmParts(character.realm).ruleset ?? asRuleset(character.ruleset));

function sameRuleset(a: string | null, b: string | null): boolean {
  if (!a || !b) return true;
  const [regionA, rulesetA] = a.split(":");
  const [regionB, rulesetB] = b.split(":");
  if (regionA !== "?" && regionB !== "?" && regionA !== regionB) return false;
  return rulesetA === "?" || rulesetB === "?" || rulesetA === rulesetB;
}

export const characterFactionOf = (character: Pick<FitCharacter, "race">): string | null => factionOfRace(character.race ?? null) ?? null;

/** Whether this character could join this group in game, and the first reason it could not. */
export function finderFit(character: FitCharacter, group: FitGroup): { fits: true } | { fits: false; reason: FitReason } {
  if (!sameRuleset(characterRuleset(character), group.ruleset)) return { fits: false, reason: "ruleset" };
  const faction = characterFactionOf(character);
  if (faction && group.faction && faction !== group.faction) return { fits: false, reason: "faction" };
  if (character.hardcore !== group.hardcore) return { fits: false, reason: "hardcore" };
  if (character.level !== null && ((group.minLevel !== null && character.level < group.minLevel) || (group.maxLevel !== null && character.level > group.maxLevel))) return { fits: false, reason: "level" };
  const playable = group.roles ? rolesForClass(character.className) : ["TANK", "HEALER", "DPS"] as RaidRole[];
  if (!group.openRoles.some(role => playable.includes(role))) return { fits: false, reason: "role" };
  return { fits: true };
}
