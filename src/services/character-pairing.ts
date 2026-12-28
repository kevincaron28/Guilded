import { createHash, randomBytes } from "node:crypto";
import { markMemberChanged } from "./member-sync-events.js";
import { mergeProfessionSkills } from "./profession-names.js";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import type { AddonCharacter } from "../integrations/addon.js";
import { findCharacter } from "./character-match.js";
import { isFirstNameOnly } from "./character-copies.js";
import { normalizeClassName, normalizeRaceName } from "./character-import.js";
import { characterKey, foreverSameName } from "../../companion/character-identity.mjs";
import { parseWowId } from "./character-ref.js";
import { clearGuildMembershipCache } from "./guild-participants.js";
import { guildRankUpdate } from "./guild-rank.js";
import { isTransientTransactionStart, isWriteConflict } from "./transaction-retry.js";
import { gameEditionOf } from "./game-edition.js";
import { contestCharacter, evidenceOf, evidenceRank, pairedSince, reattachDetached, type LinkEvidence } from "./character-move.js";

const PAIRING_CODE_LIFETIME_MS = 15 * 60_000;
type Tx = Prisma.TransactionClient;

export function hashCompanionSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

// Creates the exporter's own character (professions + unclaimed cleanup
// included). Shared by the immediate upload-time link (linkPairedCharacter,
// its own transaction) and the apply-time safety net in addon-import.ts
// (already inside its own transaction) so the two never drift apart.
// confirm: the member's own signed-in companion (or an officer) brought it (Character.confirmedAt). For the
// companion that is half of "confirmed": character-trust.ts also wants the guild roster or a guildmate's addon to agree.
// evidence: what proves the link (character-move.ts); the member's own companion when confirm is set, else a name.
// A character that was unlinked before comes back as the same row, with its history.
export async function createSelfCharacter(tx: Tx, guildId: string, memberId: string, self: AddonCharacter, confirm = false, evidence: LinkEvidence = confirm ? "companion" : "named") {
  const back = await reattachDetached(tx, guildId, memberId, { name: self.name, realm: self.realm, gameEdition: gameEditionOf(self) }, evidence);
  const hasMain = (await tx.character.count({ where: { memberId, isMain: true } })) > 0;
  const created = back ? await tx.character.update({
    where: { id: back.character.id },
    data: {
      ...(self.displayName ? { displayName: self.displayName } : {}),
      className: normalizeClassName(self.class as string),
      race: self.race ? normalizeRaceName(self.race) : null,
      level: self.level >= 1 ? self.level : null,
      spec: self.spec || null,
      ...guildRankUpdate(self),
      lastSeenAt: new Date()
    }
  }) : await tx.character.create({
    data: {
      memberId,
      guildId,
      name: self.name,
      gameEdition: gameEditionOf(self),
      ...(self.displayName ? { displayName: self.displayName } : {}),
      realm: self.realm,
      className: normalizeClassName(self.class as string),
      race: self.race ? normalizeRaceName(self.race) : null,
      level: self.level >= 1 ? self.level : null,
      spec: self.spec || null,

      ...guildRankUpdate(self),
      isMain: !hasMain,
      professionsUpdatedAt: self.professionsComplete === true ? self.professionsAt ?? new Date() : null,
      lastSeenAt: new Date(),
      linkEvidence: evidence,
      ...(confirm ? { confirmedAt: new Date() } : {})
    }
  });
  for (const profession of mergeProfessionSkills(self.professions)) {
    await tx.professionSkill.upsert({
      where: { characterId_profession: { characterId: created.id, profession: profession.name } },
      create: { characterId: created.id, profession: profession.name, skillLevel: profession.skillLevel },
      update: { skillLevel: profession.skillLevel }
    });
  }
  await tx.unclaimedCharacter.deleteMany({ where: { guildId, nameKey: characterKey(self.name, self.realm, gameEditionOf(self)) } });
  markMemberChanged({ guildId, memberId });
  return created;
}

/** P2028 (transaction could not start or expired), P2034 (write conflict) or a pool start failure: the transaction did not commit. */
export function isRetryablePairingError(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === "P2028" || isWriteConflict(error) || isTransientTransactionStart(error);
}

export async function linkPairedCharacter(database: PrismaClient, guildId: string, memberId: string, self: AddonCharacter, options: { confirm?: boolean; evidence?: LinkEvidence } = {}) {
  if (!self.class) return "missing-class" as const;
  try {
    // 20 Nov 2026: P2028 (the pool gave no connection in time, or the transaction ran out) rose from 3 to 34 a day under load. The
    // transaction rolls back whole, so one more try after a short pause is safe (writes are upserts; a unique-key race ends in P2002 below).
    const run = () => linkPairedCharacterOnce(database, guildId, memberId, self, options.confirm === true, options.evidence ?? (options.confirm ? "companion" : "named"));
    try { return await run(); } catch (first) {
      if (!isRetryablePairingError(first)) throw first;
      await new Promise<void>((resolve) => { setTimeout(resolve, 300 + Math.floor(Math.random() * 300)); });
      return await run();
    }
  } catch (error) {
    // A parallel request linked this character between our look and our create (unique constraint, P2002):
    // it is linked, so say so and let the upload carry on.
    if ((error as { code?: string } | null)?.code === "P2002") return "already-linked" as const;
    throw error;
  }
}

/**
 * The characters of the server that findCharacter can return for `self`: same edition and, for WoW Forever (full "First Last" names and older
 * bare first names), a name that starts with the same first word. Other editions keep the whole edition's rows (their names carry a realm).
 */
export function pairingCandidatesWhere(guildId: string, self: { name: string; gameEdition?: string | null | undefined; id?: unknown }) {
  const edition = gameEditionOf(self);
  const first = self.name.split("-")[0]?.trim().split(/\s+/)[0] ?? "";
  const id = parseWowId(self.id);
  // Character IDs: an uploader with an id sees the row holding it, plus the rows that have no id yet and share the first name; no first-name sweep over id-bearing rows.
  if (edition === "forever" && first && id !== null) {
    return { guildId, gameEdition: edition, OR: [{ wowId: id }, { wowId: null, name: { startsWith: first, mode: "insensitive" as const } }] };
  }
  return { guildId, gameEdition: edition, ...(edition === "forever" && first ? { name: { startsWith: first, mode: "insensitive" as const } } : {}) };
}

async function linkPairedCharacterOnce(database: PrismaClient, guildId: string, memberId: string, self: AddonCharacter, confirm: boolean, evidence: LinkEvidence) {
  return database.$transaction(async (tx) => {
    // Only the rows that could match this name (it ran over the whole server's characters, joined to their members, for the
    // uploader and again for each alt: 3.6-4.7 s of an upload on 16 November). findCharacter's candidates all share the first name.
    const characters = await tx.character.findMany({ where: pairingCandidatesWhere(guildId, self) });
    // An old saved file still names a character by its first name alone ("Lebowski"), beside this member's full names of that first name:
    // that is a leftover of one of them (which one, nobody recorded), never a new character
    // and never news about an old row. It made the double behind the wrong level 60 card.
    if (gameEditionOf(self) === "forever" && parseWowId(self.id) === null && isFirstNameOnly(self.name)) {
      const first = self.name.trim().normalize("NFC").toLowerCase();
      if (characters.some((row) => row.memberId === memberId && row.name.normalize("NFC").toLowerCase().startsWith(`${first} `))) return "first-name-only" as const;
    }
    const existing = findCharacter(characters, self.name, self.realm, gameEditionOf(self), parseWowId(self.id));
    if (existing && existing.memberId !== memberId) {
      // Another member has it: stronger proof moves it (history kept, both told, undo), equal proof goes
      // to the officers, weaker proof is told once (character-move.ts). Never silent.
      const outcome = await contestCharacter(tx, { guildId, claimantMemberId: memberId, evidence, character: existing });
      return outcome === "moved" ? "linked" as const : "owned-by-another" as const;
    }

    if (existing) {
      // The proof only ever gets stronger here. A row from before the column reads its proof from its verify claim.
      let stronger = evidenceRank(evidence) > evidenceRank(evidenceOf(existing));
      if (stronger && !existing.linkEvidence) {
        const claim = await tx.characterVerifyClaim.findFirst({ where: { guildId, memberId, nameKey: characterKey(self.name, self.realm, gameEditionOf(self)), status: { in: ["LINKED", "PROVISIONAL"] } }, select: { status: true } });
        stronger = evidenceRank(evidence) > evidenceRank(evidenceOf(existing, claim?.status));
      }
      // WoW Forever, 8.5: the member's own upload names this character in full ("Lebowski
      // Holyroller") while the row still has the pre-8.5 first-name key: it takes the full name,
      // so the member's other "Lebowski" alts become their own rows instead of sharing this one.
      const upgradeName = gameEditionOf(self) === "forever" && !existing.name.trim().includes(" ")
        && self.name.trim().includes(" ") && foreverSameName(existing.name, self.name, existing.wowId, parseWowId(self.id));
      await tx.character.update({
        where: { id: existing.id },
        data: {
          ...(upgradeName ? { name: self.name.trim().replace(/\s+/g, " "), legacyName: existing.name } : {}),
          ...(self.displayName ? { displayName: self.displayName } : {}),
          className: normalizeClassName(self.class as string),
          race: self.race ? normalizeRaceName(self.race) : null,
          level: self.level >= 1 ? self.level : null,
          spec: self.spec || null,

          ...guildRankUpdate(self),
          lastSeenAt: new Date(),
          ...(stronger ? { linkEvidence: evidence } : {}),
          ...(confirm && !existing.confirmedAt ? { confirmedAt: new Date() } : {})
        }
      });
      return "already-linked" as const;
    }
    // An officer took this character away from this member (REMOVED), or the member unlinked it themselves
    // (BLOCKED, /character unlink or the "Not mine" button): their uploads must not link it back.
    const declined = await tx.characterVerifyClaim.findFirst({
      where: { guildId, memberId, nameKey: characterKey(self.name, self.realm, gameEditionOf(self)), status: { in: ["REMOVED", "BLOCKED"] } },
      select: { status: true, updatedAt: true }
    });
    // The member's own unlink yields to a pairing made after it, for the characters that pairing reports (never an officer's REMOVED).
    if (declined?.status === "BLOCKED" && await pairedSince(tx, memberId, declined.updatedAt)) {
      await tx.characterVerifyClaim.deleteMany({ where: { guildId, memberId, nameKey: characterKey(self.name, self.realm, gameEditionOf(self)), status: "BLOCKED" } });
    } else if (declined) return declined.status === "BLOCKED" ? "blocked-by-member" as const : "removed-by-officer" as const;
    await createSelfCharacter(tx, guildId, memberId, self, confirm, evidence);
    // A new participant of the server: the cached membership answer of the dungeon-run gate must see it.
    clearGuildMembershipCache(guildId);
    return "linked" as const;
  // 9.0.8: its own budget. The 5 s default ran out while a big upload's import held the database (P2028, 9 November).
  }, { timeout: 15_000, maxWait: 6_000 });
}

// Revokes every credential this member currently has (unlinking them from
// every paired companion). An officer's unlink no longer needs this: it marks
// the character REMOVED, which linkPairedCharacter respects.
export async function revokeCompanionCredentials(database: PrismaClient | Tx, memberId: string): Promise<void> {
  await database.companionCredential.updateMany({ where: { memberId, revokedAt: null }, data: { revokedAt: new Date() } });
}

// A fresh companion credential for this device, retaining other devices: the companion's
// Discord sign-in (companion-signin.ts) uses it after checking the member is in the server.
export async function issueMemberCredential(database: PrismaClient, memberId: string, deviceName = "Paired companion"): Promise<string> {
  const credential = randomBytes(32).toString("base64url");
  await database.$transaction(async (tx) => {
    await tx.companionCredential.create({ data: { memberId, deviceName: cleanDeviceName(deviceName), tokenHash: hashCompanionSecret(credential) } });
  });
  return credential;
}

export async function issueCharacterPairingCode(database: PrismaClient, guildId: string, memberId: string, now = new Date()) {
  const code = randomBytes(6).toString("hex").toUpperCase();
  const expiresAt = new Date(now.getTime() + PAIRING_CODE_LIFETIME_MS);
  await database.characterPairing.upsert({
    where: { guildId_memberId: { guildId, memberId } },
    create: { guildId, memberId, codeHash: hashCompanionSecret(code), expiresAt },
    update: { codeHash: hashCompanionSecret(code), expiresAt, consumedAt: null }
  });
  return { code, expiresAt };
}

// Lets a member connect with the code alone: the server comes from the code. Codes are 48 random
// bits and live 15 minutes, so two servers sharing one is unlikely; then the companion asks for the ID.
export async function findPairingServer(database: PrismaClient, submittedCode: string, now = new Date()): Promise<string | "ambiguous" | null> {
  const rows = await database.characterPairing.findMany({
    where: { codeHash: hashCompanionSecret(submittedCode.trim().toUpperCase()), expiresAt: { gt: now }, consumedAt: null },
    select: { guild: { select: { discordId: true } } },
    take: 2
  });
  const servers = new Set(rows.map((row) => row.guild.discordId));
  if (servers.size > 1) return "ambiguous";
  return rows[0]?.guild.discordId ?? null;
}

export async function exchangeCharacterPairingCode(database: PrismaClient, guildDiscordId: string, submittedCode: string, now = new Date()) {
  const codeHash = hashCompanionSecret(submittedCode.trim().toUpperCase());
  const credential = randomBytes(32).toString("base64url");

  return database.$transaction(async (tx) => {
    const pairing = await tx.characterPairing.findFirst({
      where: { codeHash, guild: { discordId: guildDiscordId }, expiresAt: { gt: now }, consumedAt: null },
      select: { id: true, memberId: true, guild: { select: { id: true, name: true, gameEdition: true } }, member: { select: { discordUserId: true } } }
    });
    if (!pairing) throw new Error("Pairing code is invalid, expired, or already used. Generate a new one with /character link.");

    const consumed = await tx.characterPairing.updateMany({
      where: { id: pairing.id, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now }
    });
    if (consumed.count !== 1) throw new Error("Pairing code is invalid, expired, or already used. Generate a new one with /character link.");

    // Each successful exchange connects one device. Lost devices can be revoked
    // individually (or all at once) from the authenticated connections page.
    await tx.companionCredential.create({
      data: { memberId: pairing.memberId, tokenHash: hashCompanionSecret(credential) }
    });
    return { companionCredential: credential, discordUserId: pairing.member.discordUserId,
      ...(pairing.guild ? { wowGuildId: pairing.guild.id, wowGuildName: pairing.guild.name, gameEdition: pairing.guild.gameEdition } : {}) };
  });
}

export function cleanDeviceName(value: string): string {
  // Strip C0 controls from device labels received from forms.
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\x00-\x1f\x7f]/g, "").trim().slice(0, 80) || "Paired companion";
}
