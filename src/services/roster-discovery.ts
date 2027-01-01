import type { Prisma } from "../generated/prisma/client.js";
import { mergeProfessionSkills } from "./profession-names.js";
import type { AddonCharacter } from "../integrations/addon.js";
import { syncProfessionSnapshot } from "./profession-snapshot.js";
import { findCharacter } from "./character-match.js";
import { normalizeClassName, normalizeRaceName } from "./character-import.js";
import { gameEditionOf } from "./game-edition.js";
import { guildRankUpdate } from "./guild-rank.js";
import { characterKey } from "../../companion/character-identity.mjs";
import { parseWowId } from "./character-ref.js";
import { firstNameGhosts } from "./character-copies.js";

// Characters that addons reveal through the guild digest (name, class, race,
// level, spec, professions). A character already linked to a Discord member is
// refreshed; any other is remembered as "unclaimed" until it is linked
// (automatically by Discord name, or with /character link).

export const nameKey = (name: string) => name.trim().toLowerCase();

type Tx = Prisma.TransactionClient;
type Linked = {
  id: string; name: string; realm: string; gameEdition?: string; memberId?: string; wowId?: bigint | null;
  // What the caller already read (the guild's characters): lets an unchanged character skip its write.
  className?: string | null; race?: string | null; spec?: string | null; displayName?: string | null;
  guildRankName?: string | null; guildRankIndex?: number | null; guildRankAt?: Date | null; professionsUpdatedAt?: Date | null;
  // Required: without them a days-old relayed copy overwrote the real level (19 Dec 2026: a 60 fell to 38, its return counted as +22).
  level: number | null; lastSeenAt: Date | null;
};

// Last seen only moves forward when the move means something (an hour): every character in every officer upload used to be
// one UPDATE plus its profession statements, thousands per upload.
const SEEN_REFRESH_MS = 60 * 60_000;
const sameStored = (existing: Linked, data: Record<string, unknown>): boolean => {
  if (!(existing.lastSeenAt instanceof Date) || Date.now() - existing.lastSeenAt.getTime() >= SEEN_REFRESH_MS) return false;
  for (const [key, value] of Object.entries(data)) {
    if (key === "lastSeenAt" || key === "guildRankAt") continue;
    if (!(key in existing) || (existing as Record<string, unknown>)[key] !== value) return false;
  }
  return true;
};

// A relayed digest carries the rank its sender last saw, possibly days old (a peer copy): it is dated by its own reading time and never
// replaces a rank stored from a newer reading (20 Nov 2026: a stale copy lowered a rank, the next roster "promoted" it again).
const rankIsNewer = (storedAt: Date | null | undefined, at: Date) => !(storedAt instanceof Date) || storedAt < at;

export interface DiscoveryResult {
  refreshed: number;
  discovered: number;
}

export async function applyDiscoveredCharacters(tx: Tx, guildId: string, entries: readonly AddonCharacter[], linked: readonly Linked[]): Promise<DiscoveryResult> {
  const result: DiscoveryResult = { refreshed: 0, discovered: 0 };
  // The game id decides first, as it does when the uploader's own character is linked (character-pairing.ts): with two rows of one character
  // the level went to the row holding the id and the professions to the row with the reported realm (28 Dec 2026).
  const linkedRow = (entry: AddonCharacter) => findCharacter(linked, entry.name, entry.realm, gameEditionOf(entry), parseWowId(entry.id))
    ?? findCharacter(linked, entry.name, entry.realm, gameEditionOf(entry));
  // An old "Lebowski" beside "Lebowski Holyroller" in one saved file is what a pre-8.5 addon left there, not another character.
  const ghosts = firstNameGhosts(entries.filter((entry) => gameEditionOf(entry) === "forever").map((entry) => entry.name));
  entries = entries.filter((entry) => gameEditionOf(entry) !== "forever" || !ghosts.has(nameKey(entry.name)));
  const seen = new Set<string>();
  const touched: string[] = [];
  // The unclaimed rows of everyone not linked, in one read (it was one per entry). Test doubles without findMany read one by one.
  const unlinkedKeys = entries.filter((entry) => !linkedRow(entry)).map((entry) => characterKey(entry.name, entry.realm, gameEditionOf(entry))).filter(Boolean);
  const preloaded = unlinkedKeys.length && typeof tx.unclaimedCharacter.findMany === "function"
    ? new Map((await tx.unclaimedCharacter.findMany({ where: { guildId, nameKey: { in: unlinkedKeys } }, select: { id: true, nameKey: true, professionsUpdatedAt: true, lastSeenAt: true, className: true, race: true, level: true, spec: true, displayName: true, guildRankName: true, guildRankAt: true } })).map((row) => [row.nameKey, row]))
    : null;
  for (const entry of entries) {
    const gameEdition = gameEditionOf(entry);
    const key = characterKey(entry.name, entry.realm, gameEdition);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const professions = mergeProfessionSkills(entry.professions);
    const className = entry.class ? normalizeClassName(entry.class) : "";
    const race = entry.race ? normalizeRaceName(entry.race) : null;
    const level = entry.level >= 1 ? entry.level : null;
    const spec = entry.spec || null;
    const existing = linkedRow(entry);
    // A relayed digest can be days old: its own time (observedAt) is the last seen, never "now", and neither last seen nor level moves backwards.
    const seenAt = entry.observedAt && entry.observedAt.getTime() < Date.now() ? entry.observedAt : new Date();
    if (existing) {
      const forward = !(existing.lastSeenAt instanceof Date) || seenAt > existing.lastSeenAt;
      const data = { ...(entry.displayName ? { displayName: entry.displayName } : {}), ...(className ? { className } : {}), ...(race ? { race } : {}),
        ...(level && level > (existing.level ?? 0) ? { level } : {}), ...(spec ? { spec } : {}), ...(rankIsNewer(existing.guildRankAt, seenAt) ? guildRankUpdate(entry, seenAt) : {}), ...(forward ? { lastSeenAt: seenAt } : {}) };
      if (Object.keys(data).length && !sameStored(existing, data)) await tx.character.update({ where: { id: existing.id }, data });
      await syncProfessionSnapshot(tx, guildId, existing, professions, entry.professionsComplete === true && (Boolean(entry.professionsAt) || !existing.professionsUpdatedAt), entry.professionsAt ?? new Date(),
        "professionsUpdatedAt" in existing ? { professionsUpdatedAt: existing.professionsUpdatedAt ?? null } : undefined);
      result.refreshed++;
      continue;
    }
    if (!className) continue;
    const before = preloaded ? preloaded.get(key) ?? null : await tx.unclaimedCharacter.findUnique({ where: { guildId_nameKey: { guildId, nameKey: key } }, select: { id: true, professionsUpdatedAt: true, lastSeenAt: true, className: true, race: true, level: true, spec: true } });
    const at = entry.professionsAt ?? new Date();
    const knownAt = before?.professionsUpdatedAt ?? null, dated = Boolean(entry.professionsAt);
    // A list without its own date never replaces a dated one ("now" would make an old copy look new).
    // Nothing complete stored yet: take a list only when it has something (an empty relay never replaces a partial one); a complete newer one always.
    const acceptProfessions = knownAt ? entry.professionsComplete === true && dated && at > knownAt : !before || professions.length > 0;
    // Nothing new about someone already remembered, seen within the hour: no field write. Their last seen is still refreshed for the
    // whole upload below (one updateMany): the sole-newcomer auto-link counts the characters an upload brought by last seen.
    const stored = before as { guildRankAt?: Date | null; lastSeenAt?: Date | null; className?: string; race?: string | null; level?: number | null; spec?: string | null; displayName?: string | null; guildRankName?: string | null } | null;
    if (preloaded && stored && !acceptProfessions && stored.lastSeenAt instanceof Date && Date.now() - stored.lastSeenAt.getTime() < SEEN_REFRESH_MS
      && stored.className === className && (stored.race ?? null) === race && (stored.level ?? null) === level && (stored.spec ?? null) === spec
      && (!entry.displayName || stored.displayName === entry.displayName) && (entry.guildRankName === undefined || stored.guildRankName === entry.guildRankName)) { if (!entry.observedAt) touched.push((before as { id: string }).id); continue; }
    const extras = {
      ...(entry.displayName ? { displayName: entry.displayName } : {}),
      ...(acceptProfessions ? { professions: professions as unknown as Prisma.InputJsonValue, ...(entry.professionsComplete === true ? { professionsUpdatedAt: at } : {}) } : {}),
      // 8.5 C5: the rank the officer's upload reported (omitted by older uploads, which keep the last one).
      ...(entry.guildRankName !== undefined && rankIsNewer(stored?.guildRankAt, seenAt) ? { guildRankName: entry.guildRankName, guildRankAt: seenAt } : {})
    };
    const lastSeen = stored?.lastSeenAt instanceof Date && stored.lastSeenAt >= seenAt ? {} : { lastSeenAt: seenAt };
    // A poorer or older digest never erases what is stored: only what it carries is written, the level only upward.
    const update = {
      name: entry.name, realm: entry.realm, className, gameEdition,
      ...(race ? { race } : {}), ...(level && level > (stored?.level ?? 0) ? { level } : {}), ...(spec ? { spec } : {}), ...extras, ...lastSeen
    };
    await tx.unclaimedCharacter.upsert({
      where: { guildId_nameKey: { guildId, nameKey: key } },
      create: { guildId, nameKey: key, professions: professions as unknown as Prisma.InputJsonValue, name: entry.name, realm: entry.realm, className, race, level, spec, gameEdition, ...extras, lastSeenAt: seenAt },
      update
    });
    if (acceptProfessions && entry.professionsComplete === true) {
      const where = { guildId, character: entry.name, realm: entry.realm, profession: { notIn: professions.map((profession) => profession.name) } };
      await tx.recipeKnown.deleteMany({ where });
      await tx.professionCooldown.deleteMany({ where });
    }
    if (!before) result.discovered++;
  }
  for (let from = 0; from < touched.length; from += 1_000) {
    await tx.unclaimedCharacter.updateMany({ where: { id: { in: touched.slice(from, from + 1_000) } }, data: { lastSeenAt: new Date() } });
  }
  return result;
}
