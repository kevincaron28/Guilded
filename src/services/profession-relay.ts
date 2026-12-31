import type { PrismaClient } from "../generated/prisma/client.js";
import type { AddonSnapshot } from "../integrations/addon.js";
import { applyDiscoveredCharacters } from "./roster-discovery.js";
import { findCharacter } from "./character-match.js";
import { syncProfessionSnapshot } from "./profession-snapshot.js";
import { applyRecipeData } from "./recipes.js";
import { enqueueDiscordJob } from "./discord-jobs.js";

// Officer uploads may relay guild professions even while ledger imports await review.
// Keep this explicit allowlist separate from apply(): no points, loot, runs or attendance.
export async function relayProfessions(database: PrismaClient, guildId: string, snapshot: AddonSnapshot) {
  return database.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${guildId}, 0))`;
    // The stored level and last seen too: applyDiscoveredCharacters only moves them forward, and a relayed copy can be days old.
    const characters = await tx.character.findMany({ where: { member: { guildId } }, select: { id: true, name: true, displayName: true, realm: true, memberId: true, gameEdition: true, wowId: true, professionsUpdatedAt: true, guildRankAt: true, level: true, lastSeenAt: true } });
    const discovery = await applyDiscoveredCharacters(tx, guildId,
      [...(snapshot.character ? [snapshot.character] : []), ...snapshot.alts, ...snapshot.characters], characters);
    for (const entry of snapshot.readiness) {
      const character = findCharacter(characters, entry.character, entry.realm);
      if (character) await syncProfessionSnapshot(tx, guildId, character, entry.professions,
        entry.professionsComplete === true, entry.professionsAt ?? entry.inspectedAt ?? snapshot.exportedAt);
    }
    const crafting = await applyRecipeData(tx, guildId, { recipes: snapshot.recipes, recipeNames: snapshot.recipeNames, cooldowns: snapshot.cooldowns });
    const settings = await tx.guildSettings.findUnique({ where: { guildId }, select: { craftChannelId: true } });
    if (settings?.craftChannelId) await enqueueDiscordJob(tx, guildId, "professions", "PROFESSIONS");
    return { ...discovery, recipeSets: crafting.recipeSets };
  }, { timeout: 60_000, maxWait: 15_000 });
}
