import type { PrismaClient } from "../generated/prisma/client.js";
import { specializationInText } from "../wow-specializations.js";
import { canonicalClass, cleanCharacterName } from "./character-display.js";

interface SpeclessCharacter { id: string; memberId: string; name: string; displayName?: string | null; className: string; spec?: string | null }

const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
// "Lebowski Holyroller-Realm" as typed on an application names the character "Lebowski" (shown "Lebowski Holyroller").
function namesCharacter(typed: string, character: SpeclessCharacter): boolean {
  const name = plain(cleanCharacterName(typed.replace(/-[^-]*$/, "")));
  const own = [character.name, character.displayName].filter((value): value is string => !!value?.trim()).map((value) => plain(cleanCharacterName(value)));
  return !!name && (own.includes(name) || own.includes(name.split(" ")[0]!));
}

// A character with no spec yet (the addon has not reported one) takes the spec its player wrote
// on their guild or core application, so rosters and sign-ups stop saying "spec not set". Only an
// application for that character (by link or by name) that was not rejected counts, newest first,
// and only a spec of the character's own class. The addon's report replaces it on the next sync.
// Returns the characters' new specs by id; never throws (a roster must still post).
export async function fillSpecsFromApplications(database: PrismaClient, guildId: string, characters: SpeclessCharacter[]): Promise<Map<string, string>> {
  const filled = new Map<string, string>();
  const missing = characters.filter((character) => !character.spec?.trim() && canonicalClass(character.className));
  if (!missing.length) return filled;
  try {
    const applications = await database.application?.findMany?.({
      where: { guildId, memberId: { in: [...new Set(missing.map((character) => character.memberId))] }, status: { not: "REJECTED" } },
      select: { memberId: true, characterId: true, character: true, spec: true },
      orderBy: { createdAt: "desc" }
    }) ?? [];
    for (const character of missing) {
      const spec = applications
        .filter((application) => application.memberId === character.memberId
          && (application.characterId === character.id || (!application.characterId && namesCharacter(application.character, character))))
        .map((application) => specializationInText(canonicalClass(character.className), application.spec))
        .find(Boolean);
      if (!spec) continue;
      // Only while still empty: an addon report that arrived meanwhile wins.
      const updated = await database.character.updateMany({ where: { id: character.id, OR: [{ spec: null }, { spec: "" }] }, data: { spec: spec.name } });
      if (updated.count) filled.set(character.id, spec.name);
    }
  } catch (error) {
    console.error("Could not fill specs from applications", error);
  }
  return filled;
}
