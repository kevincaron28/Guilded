import { assertForeverEdition, assertSyncedEdition, EDITION_LABELS, FOREVER_ONLY_MESSAGE, gameEditionOf, isSyncedEdition, SUPPORTED_EDITION, SYNCED_EDITIONS, UNSYNCED_EDITION_MESSAGE, type GameEdition } from "../../companion/game-edition.mjs";
import type { AddonSnapshot } from "../integrations/addon.js";

export { assertForeverEdition, assertSyncedEdition, EDITION_LABELS, FOREVER_ONLY_MESSAGE, gameEditionOf, isSyncedEdition, SUPPORTED_EDITION, SYNCED_EDITIONS, UNSYNCED_EDITION_MESSAGE, type GameEdition };

export class GameEditionError extends Error {}

/** Validate the complete envelope before any linking, relay or ledger writes. */
export function assertSnapshotEdition(snapshot: AddonSnapshot, expected: GameEdition): void {
  try {
    // Only the WoW versions in SYNCED_EDITIONS sync. The snapshot must also match the in-game guild it is uploaded to,
    // so a Classic Era save never lands in a WoW Forever guild (or the other way round).
    assertSyncedEdition(gameEditionOf(snapshot));
    if (gameEditionOf(snapshot) !== expected) throw new Error(`This guild uses ${EDITION_LABELS[expected as keyof typeof EDITION_LABELS] ?? expected}; select a saved file from that WoW version.`);
    for (const character of [snapshot.character, ...snapshot.alts, ...snapshot.characters]) {
      if (!character) continue;
      // Legacy peer records inherit the envelope; explicit metadata must agree.
      if ((character.gameEdition !== undefined || character.interface !== undefined) && gameEditionOf(character) !== expected) {
        throw new Error("The upload contains characters from different WoW editions.");
      }
    }
    for (const raw of snapshot.dungeonRuns) {
      if (!raw || typeof raw !== "object") continue; // Row validation reports malformed runs.
      if (gameEditionOf(raw) !== expected) throw new Error("The upload contains dungeon runs from a different WoW edition.");
    }
  } catch (error) {
    throw new GameEditionError(error instanceof Error ? error.message : "Invalid WoW edition metadata.");
  }
}

type GuildEditionDb = { guild?: { findUnique?: (args: { where: { id: string }; select: { gameEdition: true } }) => Promise<{ gameEdition: string } | null> } };

/**
 * The WoW version of an in-game guild (docs/plans/OTHER_WOW_VERSIONS.md, stage S2): its roster, events and characters
 * are stored under it. WoW Forever when the row cannot be read (a guild created before editions, or a test double).
 */
export async function guildEdition(database: unknown, guildId: string): Promise<GameEdition> {
  const find = (database as GuildEditionDb)?.guild?.findUnique;
  if (typeof find !== "function") return "forever";
  try {
    const row = await find.call((database as GuildEditionDb).guild, { where: { id: guildId }, select: { gameEdition: true } });
    return row?.gameEdition && isSyncedEdition(row.gameEdition) ? row.gameEdition as GameEdition : "forever";
  } catch { return "forever"; }
}
