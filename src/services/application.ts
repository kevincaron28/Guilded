import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import { ApplicationStatus, type PrismaClient, type RaidRole } from "../generated/prisma/client.js";
import { CharacterNeededError, officerCharacterText, ownedSignupCharacter } from "./signup-character.js";
import { checkCoreMinimums, hasMinimums, minimumsRefusal } from "./core-minimums.js";
import { MemberAnswerError } from "./member-answer.js";

// Shared with commands/application.ts (the click-to-apply flow) and
// raid-core.ts (the "Apply" button on a core's live roster message).
export const APPLY_PREFIX = "apply-form:";

// Opens the application form straight to one core (skips the "which core?"
// picker), for that core's own roster message.
export function applyToCoreButtonRow(core: { id: string; name: string }, lang: "en" | "fr" = "en") {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`${APPLY_PREFIX}roster:${core.id}`).setLabel(`${lang === "fr" ? "Postuler à" : "Apply to"} ${core.name}`.slice(0, 80)).setEmoji("📋").setStyle(ButtonStyle.Primary)
  );
}

// The card's buttons: all three while pending; after Trial, Approve and Reject stay so the
// trial can be settled later with one click; after Approve or Reject, none.
export function applicationDecisionRows(id: string, status: ApplicationStatus = ApplicationStatus.PENDING) {
  if (status === ApplicationStatus.APPROVED || status === ApplicationStatus.REJECTED) return [];
  const buttons = [new ButtonBuilder().setCustomId(`${APPLY_PREFIX}decide:approve:${id}`).setLabel(status === ApplicationStatus.TRIAL ? "Approve (end trial)" : "Approve").setStyle(ButtonStyle.Success)];
  if (status === ApplicationStatus.PENDING) buttons.push(new ButtonBuilder().setCustomId(`${APPLY_PREFIX}decide:trial:${id}`).setLabel("Trial").setStyle(ButtonStyle.Secondary));
  buttons.push(new ButtonBuilder().setCustomId(`${APPLY_PREFIX}decide:reject:${id}`).setLabel("Reject").setStyle(ButtonStyle.Danger));
  return [new ActionRowBuilder<ButtonBuilder>().addComponents(buttons)];
}

export interface CreateApplicationInput {
  guildId: string;
  memberId: string;
  character: string;
  characterId?: string;
  className: string;
  spec: string;
  experience: string;
  availability: string;
  notes?: string;
  coreId?: string;
  role?: RaidRole;
}

export function createApplicationService(database: PrismaClient) {
  return {
    async create(input: CreateApplicationInput) {
      for (const [label, value] of Object.entries({ character: input.character, className: input.className, spec: input.spec, experience: input.experience, availability: input.availability })) {
        if (typeof value !== "string" || value.trim().length < 2) throw new Error(`${label} is required`);
      }
      const settings = await database.guildSettings?.findUnique({ where: { guildId: input.guildId }, select: { characterSignups: true, language: true } });
      const character = settings?.characterSignups && input.coreId ? await ownedSignupCharacter(database, input.guildId, input.memberId, input.characterId ?? input.character) : null;
      if (input.coreId && await database.raidCore?.findFirst({ where: { id: input.coreId, guildId: input.guildId, archivedAt: { not: null } }, select: { id: true } })) throw new Error("Ce core est archivé et ne prend plus de candidatures. / This core is archived and takes no applications.");
      if (input.coreId && settings?.characterSignups && !await database.raidCore.findFirst({ where: { id: input.coreId, guildId: input.guildId }, select: { id: true } })) throw new Error("Ce core n'est pas dans ce serveur.");
      // The core's minimums (core-minimums.ts): a character known to be below one is refused; what could not be checked goes on the card.
      const minimums = input.coreId ? await database.raidCore?.findFirst({ where: { id: input.coreId, guildId: input.guildId }, select: { name: true, applyMinLevel: true, applyMinItemLevel: true, applyNeedEnchants: true } }) : null;
      let requirementCheck: string | null = null;
      if (minimums && hasMinimums(minimums)) {
        const lang = settings?.language === "fr" ? "fr" : "en";
        const check = await checkCoreMinimums(database, minimums, input.memberId, { id: character?.id ?? input.characterId ?? null, typed: input.character }, lang);
        if (check.failures.length) throw new MemberAnswerError(minimumsRefusal(minimums.name, check.failures, lang));
        requirementCheck = check.lines.join("\n") || null;
      }
      return database.application.create({
        data: {
          guildId: input.guildId,
          memberId: input.memberId,
          character: character ? `${character.name}-${character.realm}` : input.character.trim(),
          ...(character ? { characterId: character.id } : {}),
          className: character?.className ?? input.className.trim(),
          spec: input.spec.trim(),
          experience: input.experience.trim(),
          availability: input.availability.trim(),
          ...(input.notes ? { notes: input.notes.trim() } : {}),
          ...(input.coreId ? { coreId: input.coreId } : {}),
          ...(input.role ? { role: input.role } : {}),
          ...(requirementCheck ? { requirementCheck } : {})
        },
        include: { core: true }
      });
    },

    list(guildId: string, status?: ApplicationStatus) {
      return database.application.findMany({
        where: { guildId, ...(status ? { status } : {}) },
        include: { member: true, core: true },
        orderBy: { createdAt: "desc" }
      });
    },

    get(guildId: string, id: string) {
      return database.application.findFirst({ where: { guildId, id }, include: { member: true, core: true } });
    },

    // Remembers the applications-channel card's message id, so a decision
    // made later with /application approve|reject|trial can update that
    // same card (never throws: losing this is cosmetic, not a data loss).
    async setCardMessage(id: string, messageId: string): Promise<void> {
      await database.application.update({ where: { id }, data: { cardMessageId: messageId } }).catch((error: unknown) => {
        console.error(`Failed to save application card message for ${id}`, error);
      });
    },

    async transition(guildId: string, id: string, status: ApplicationStatus, reviewedBy: string) {
      const application = await database.application.findFirst({ where: { guildId, id }, include: { member: { select: { displayName: true } } } });
      if (!application) throw new Error("Application not found");
      if (application.status !== ApplicationStatus.PENDING && application.status !== ApplicationStatus.TRIAL) {
        throw new Error("This application cannot be changed");
      }
      const settings = await database.guildSettings?.findUnique({ where: { guildId }, select: { characterSignups: true } });
      if (settings?.characterSignups && application.coreId && status !== ApplicationStatus.REJECTED) {
        // Read by the officer deciding, not by the applicant: name the player.
        await ownedSignupCharacter(database, guildId, application.memberId, application.characterId ?? application.character).catch((error: unknown) => {
          throw error instanceof CharacterNeededError ? new MemberAnswerError(officerCharacterText(application.member?.displayName ?? "This player", error.reason)) : error;
        });
      }
      return database.application.update({
        where: { id },
        data: { status, reviewedBy, reviewedAt: new Date() }
      });
    }
  };
}
