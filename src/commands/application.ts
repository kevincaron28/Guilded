import { cleanCharacterName, displayCharacterName } from "../services/character-display.js";
import { ApplicationStatus, type RaidRole } from "../generated/prisma/client.js";
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, ModalBuilder, SlashCommandBuilder, TextInputBuilder, TextInputStyle,
  type ButtonInteraction, type ChatInputCommandInteraction, type Guild as DiscordGuild, type GuildMember,
  type ModalSubmitInteraction,
  MessageFlags,
} from "discord.js";
import { prisma } from "../database.js";
import { APPLY_PREFIX, applicationDecisionRows, createApplicationService } from "../services/application.js";
import { createRaidCoreService, DEFAULT_TRIAL_DAYS, syncCoreRoster } from "../services/raid-core.js";
import { warnDoNotInvite } from "../services/do-not-invite.js";
import { syncApprovedMemberRoles } from "../services/housekeeping.js";
import { notifyInteractive, resolveNotifyChannel } from "../services/notify.js";
import { hasCorePermission, hasPermission, isCoreOfficer } from "../permissions.js";
import { requireGuildContext, guildService, memberLang } from "./context.js";
import { asLang, type Lang } from "../i18n.js";
import { FOREVER_CLASSES } from "../wow-data.js";
import { className as classFromText } from "../services/recruitment.js";
import { guildEdition } from "../services/game-edition.js";
import { pickedClass } from "./edition-choices.js";
import { pickSignupCharacter } from "./signup-character-picker.js";
import { ownedSignupCharacter } from "../services/signup-character.js";
import { fillSpecsFromApplications } from "../services/application-spec.js";
import { checkCoreMinimums, hasMinimums, minimumsRefusal } from "../services/core-minimums.js";
import { keepPrivateReply } from "../services/private-reply-cleanup.js";

export { APPLY_PREFIX };
export const applicationService = createApplicationService(prisma);
const coreService = createRaidCoreService(prisma);

export const applicationCommand = new SlashCommandBuilder()
  .setName("application").setDescription("Review recruitment applications.")
  .addSubcommand((sub) => sub.setName("list").setDescription("List applications.")
    .addStringOption((o) => o.setName("status").setDescription("Filter status")
      .addChoices(...Object.values(ApplicationStatus).map((status) => ({ name: status, value: status })))))
  .addSubcommand((sub) => sub.setName("view").setDescription("View an application.")
    .addStringOption((o) => o.setName("id").setDescription("Application (start typing the character)").setAutocomplete(true).setRequired(true)))
  .addSubcommand((sub) => sub.setName("approve").setDescription("Approve an application.")
    .addStringOption((o) => o.setName("id").setDescription("Application (start typing the character)").setAutocomplete(true).setRequired(true)))
  .addSubcommand((sub) => sub.setName("reject").setDescription("Reject an application.")
    .addStringOption((o) => o.setName("id").setDescription("Application (start typing the character)").setAutocomplete(true).setRequired(true)))
  .addSubcommand((sub) => sub.setName("trial").setDescription("Move an application to trial.")
    .addStringOption((o) => o.setName("id").setDescription("Application (start typing the character)").setAutocomplete(true).setRequired(true))
    .addIntegerOption((o) => o.setName("days").setDescription("Trial length in days (default 14)").setMinValue(1).setMaxValue(90))
    .addUserOption((o) => o.setName("sponsor").setDescription("Who vouches for them (default: you)")));

export const applyCommand = new SlashCommandBuilder()
  .setName("apply").setDescription("Apply to a raid core.")
  .addStringOption((o) => o.setName("core").setDescription("Raid core you're applying to (start typing its name)").setAutocomplete(true).setRequired(true))
  .addStringOption((o) => o.setName("character").setDescription("Your character and realm").setAutocomplete(true).setRequired(true))
  .addStringOption((o) => o.setName("class").setDescription("Class (pick from the list)").setRequired(true)
    .addChoices(...FOREVER_CLASSES.map((name) => ({ name, value: name }))))
  .addStringOption((o) => o.setName("spec").setDescription("Specialization (pick or type)").setRequired(true).setAutocomplete(true))
  .addStringOption((o) => o.setName("experience").setDescription("Raid experience").setRequired(true))
  .addStringOption((o) => o.setName("availability").setDescription("Availability (pick or type)").setRequired(true).setAutocomplete(true))
  .addStringOption((o) => o.setName("role").setDescription("Your raid role").setRequired(true).addChoices(
    { name: "Tank", value: "TANK" }, { name: "Healer", value: "HEALER" }, { name: "DPS", value: "DPS" }))
  .addStringOption((o) => o.setName("notes").setDescription("Additional notes"));

const ROLES: RaidRole[] = ["TANK", "HEALER", "DPS"];
const ROLE_TEXT: Record<RaidRole, string> = { TANK: "🛡️ Tank", HEALER: "💚 Healer", DPS: "⚔️ DPS" };
const asRole = (value: string | null | undefined): RaidRole | undefined => ROLES.find((role) => role === value);

type Member = Parameters<typeof hasPermission>[0];
function isOfficer(interaction: ChatInputCommandInteraction): boolean {
  return !!interaction.member && hasPermission(interaction.member as Member, "officer");
}
// The cores whose officer role this member holds (they review those cores' applications only).
async function officerCoreIds(member: Member | null, guildId: string): Promise<Set<string>> {
  if (!member) return new Set();
  const cores = await prisma.raidCore.findMany({ where: { guildId, officerRoleId: { not: null } }, select: { id: true, officerRoleId: true } });
  return new Set(cores.filter((core) => isCoreOfficer(member as never, core)).map((core) => core.id));
}

type ApplicationCard = {
  id: string; character: string; className: string; spec: string; experience: string; availability: string;
  notes?: string | null; role?: RaidRole | null; core: { name: string } | null; coreId?: string | null; guildId?: string;
  requirementCheck?: string | null;
};

const DECISION_COLOR: Record<ApplicationStatus, number> = {
  [ApplicationStatus.PENDING]: 0xd4af37, [ApplicationStatus.TRIAL]: 0x5865f2,
  [ApplicationStatus.APPROVED]: 0x2ecc71, [ApplicationStatus.REJECTED]: 0xe74c3c
};
const DECISION_LABEL: Record<Lang, Record<ApplicationStatus, string>> = {
  en: { [ApplicationStatus.PENDING]: "", [ApplicationStatus.TRIAL]: "🧪 Moved to trial", [ApplicationStatus.APPROVED]: "✅ Approved", [ApplicationStatus.REJECTED]: "❌ Rejected" },
  fr: { [ApplicationStatus.PENDING]: "", [ApplicationStatus.TRIAL]: "🧪 Passée à l'essai", [ApplicationStatus.APPROVED]: "✅ Approuvée", [ApplicationStatus.REJECTED]: "❌ Refusée" }
};
// Labels of the card posted in the applications channel (kept here, not in tx(), so the card follows the server language).
const CARD_TEXT: Record<Lang, Record<"title" | "from" | "classSpec" | "role" | "core" | "general" | "experience" | "availability" | "notes" | "decision" | "by" | "id", string>> = {
  en: { title: "Application", from: "From", classSpec: "Class / Spec", role: "Role", core: "Core", general: "General", experience: "Experience", availability: "Availability", notes: "Notes", decision: "Decision", by: "by", id: "Application id" },
  fr: { title: "Candidature", from: "De", classSpec: "Classe / Spécialisation", role: "Rôle", core: "Groupe de raid", general: "Général", experience: "Expérience", availability: "Disponibilités", notes: "Notes", decision: "Décision", by: "par", id: "Id de candidature" }
};

export function applicationEmbed(app: ApplicationCard, applicantId: string, decision?: { status: ApplicationStatus; by: string }, lang: Lang = "en"): EmbedBuilder {
  const c = CARD_TEXT[lang];
  const embed = new EmbedBuilder().setColor(decision ? DECISION_COLOR[decision.status] : DECISION_COLOR.PENDING)
    .setTitle(`📋 ${c.title} — ${cleanCharacterName(app.character)}`)
    .setDescription(`${c.from} <@${applicantId}>`)
    .addFields(
      { name: c.classSpec, value: `${app.className} / ${app.spec}`, inline: true },
      { name: c.role, value: app.role ? ROLE_TEXT[app.role] : "—", inline: true },
      { name: c.core, value: app.core?.name ?? c.general, inline: true },
      { name: c.experience, value: app.experience.slice(0, 500) },
      { name: c.availability, value: app.availability.slice(0, 500) }
    );
  if (app.notes) embed.addFields({ name: c.notes, value: app.notes.slice(0, 500) });
  // The core's minimums as checked when it was sent (✅ met, ❔ could not be checked); below one is refused before it gets here.
  if (app.requirementCheck) embed.addFields({ name: lang === "fr" ? "Minimums du core" : "Core minimums", value: app.requirementCheck.slice(0, 500) });
  if (decision) embed.addFields({ name: c.decision, value: `${DECISION_LABEL[lang][decision.status]} ${c.by} <@${decision.by}>` });
  else embed.setFooter({ text: `${c.id} ${app.id}` });
  return embed;
}

async function cardLang(guildId: string | undefined): Promise<Lang> {
  return guildId ? asLang((await guildService.getSettings(guildId).catch(() => null))?.language) : "en";
}

// What a decision does beyond the application itself: Trial puts the applicant in the core as
// a trial member, Approve makes them a full member (and gives the member role), Reject takes a
// trial member off again. The core's roster message follows. Never throws: the decision stands
// even if Discord refuses a role or the roster message is gone.
export async function applyDecision(
  guild: DiscordGuild | null, guildId: string,
  application: { coreId: string | null; memberId: string; role?: RaidRole | null; character?: string | null; characterId?: string | null; member: { discordUserId: string } },
  status: ApplicationStatus,
  trialTerms: { days: number; sponsorId: string } | null = null
): Promise<void> {
  try {
    if (status === ApplicationStatus.APPROVED && guild) await syncApprovedMemberRoles(guild, guildId, application.member.discordUserId);
    // The spec written on the application, for their characters the addon has not reported one for yet.
    if (status === ApplicationStatus.APPROVED || status === ApplicationStatus.TRIAL) {
      const specless = await Promise.resolve(prisma.character?.findMany?.({ where: { memberId: application.memberId, OR: [{ spec: null }, { spec: "" }] }, select: { id: true, memberId: true, name: true, displayName: true, className: true, spec: true } }) ?? []).catch(() => []);
      await fillSpecsFromApplications(prisma, guildId, specless);
    }
    if (!application.coreId || status === ApplicationStatus.PENDING) return;
    const changed = await coreService.settleApplicant(application.coreId, application.memberId, status, application.role ?? null, application.characterId ?? application.character, trialTerms);
    if (changed) await syncCoreRoster(guild, prisma, guildId, application.coreId);
  } catch (error) {
    console.error("Application decision follow-up failed", error);
  }
}

// Posts a card with Approve / Trial / Reject buttons to the applications
// channel (falls back to the officer log): officers decide right there,
// no /application commands needed. Still available as a fallback
// (/application list|view|approve|reject|trial), e.g. if the card scrolled
// out of view.
export async function announceApplication(guild: DiscordGuild | null, applicantId: string, application: ApplicationCard): Promise<void> {
  const lang = await cardLang(application.guildId);
  const message = await notifyInteractive(guild, () => ({
    embeds: [applicationEmbed(application, applicantId, undefined, lang)],
    components: applicationDecisionRows(application.id)
  }), "application", application.coreId ?? null);
  if (message) await applicationService.setCardMessage(application.id, message.id);
  await warnDoNotInvite(guild, { discordUserId: applicantId, names: [application.character] }, `<@${applicantId}> (${cleanCharacterName(application.character)})`, "application");
}

// After a decision made with /application approve|reject|trial (rather than
// the card's own buttons), updates that same card: shows who decided and
// removes the buttons, so it can't also be clicked afterward. Never throws:
// a decision must stand even if the card was deleted or moved.
export async function syncApplicationCard(
  guild: DiscordGuild | null,
  application: ApplicationCard & { cardMessageId: string | null; member: { discordUserId: string } },
  status: ApplicationStatus,
  by: string
): Promise<void> {
  if (!guild || !application.cardMessageId) return;
  try {
    const lang = await cardLang(application.guildId);
    // The card is in the core's own channel, or in the common one (posted before the core had a channel).
    let message = null;
    for (const coreId of application.coreId ? [application.coreId, null] : [null]) {
      const target = await resolveNotifyChannel(guild, "application", coreId);
      message = target ? await target.channel.messages.fetch(application.cardMessageId).catch(() => null) : null;
      if (message) break;
    }
    if (!message?.editable) return;
    await message.edit({
      embeds: [applicationEmbed(application, application.member.discordUserId, { status, by }, lang)],
      components: applicationDecisionRows(application.id, status)
    });
  } catch (error) {
    console.error("Failed to sync application card", error);
  }
}

export async function executeApply(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const notes = interaction.options.getString("notes");
  const core = await coreService.byIdOrName(context.guildId, interaction.options.getString("core", true));
  const pickedRole = asRole(interaction.options.getString("role"));
  const application = await applicationService.create({
    guildId: context.guildId, memberId: context.memberId,
    character: interaction.options.getString("character", true),
    className: pickedClass(interaction.options.getString("class", true), await guildEdition(prisma, context.guildId)),
    spec: interaction.options.getString("spec", true),
    experience: interaction.options.getString("experience", true),
    availability: interaction.options.getString("availability", true),
    ...(notes ? { notes } : {}),
    coreId: core.id,
    ...(pickedRole ? { role: pickedRole } : {})
  });
  await announceApplication(interaction.guild, interaction.user.id, application);
  keepPrivateReply(interaction); // the application ID
  await interaction.reply({ content: `Application submitted for **${core.name}**. Your application ID is \`${application.id}\`.`, flags: MessageFlags.Ephemeral });
}

export async function executeApplication(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  // Guild officers see every application; a core's officers see and decide that core's applications.
  const member = interaction.member as Member | null;
  const everyCore = isOfficer(interaction);
  const ownCores = everyCore ? new Set<string>() : await officerCoreIds(member, context.guildId);
  if (!everyCore && ownCores.size === 0) {
    await interaction.reply({ content: "Only officers, Guild Masters, administrators, or a core's officers can view or review applications.", flags: MessageFlags.Ephemeral });
    return;
  }
  const mayReview = (app: { core: { officerRoleId: string | null } | null }) => hasCorePermission(member, app.core, "applications");
  const subcommand = interaction.options.getSubcommand();
  if (subcommand === "list") {
    const rawStatus = interaction.options.getString("status") as ApplicationStatus | null;
    const applications = (await applicationService.list(context.guildId, rawStatus ?? undefined)).filter((app) => everyCore || (app.coreId !== null && ownCores.has(app.coreId)));
    const fr = await memberLang(context.guildId) === "fr";
    // Officers only, so the answer is private: it was posted for the whole channel until 31 December 2026.
    await interaction.reply({ flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] }, content: (applications.length
      ? applications.map((app) => `\`${app.id}\` — **${cleanCharacterName(app.character)}** (<@${app.member.discordUserId}>)${app.core ? ` — ${app.core.name}` : ""} — ${app.status}`).join("\n")
      : fr ? "Aucune candidature." : "No applications.").slice(0, 2000) });
    return;
  }
  const id = interaction.options.getString("id", true);
  if (subcommand === "view") {
    const app = await applicationService.get(context.guildId, id);
    if (!app || !mayReview(app)) throw new Error("Application not found");
    await interaction.reply({ flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] }, content: `\`${app.id}\` **${cleanCharacterName(app.character)}** — ${app.status}${app.core ? `\nCore: ${app.core.name}` : ""}\nClass/spec: ${app.className} / ${app.spec}${app.role ? ` (${ROLE_TEXT[app.role]})` : ""}\nExperience: ${app.experience}\nAvailability: ${app.availability}${app.notes ? `\nNotes: ${app.notes}` : ""}`.slice(0, 2000) });
    return;
  }
  const application = await applicationService.get(context.guildId, id);
  if (!application || !mayReview(application)) throw new Error("Application not found");
  const status = ({ approve: ApplicationStatus.APPROVED, reject: ApplicationStatus.REJECTED, trial: ApplicationStatus.TRIAL } as const)[subcommand as "approve" | "reject" | "trial"];
  const updated = await applicationService.transition(context.guildId, id, status, interaction.user.id);
  await applyDecision(interaction.guild, context.guildId, application, status, status === ApplicationStatus.TRIAL
    ? { days: interaction.options.getInteger("days") ?? DEFAULT_TRIAL_DAYS, sponsorId: (interaction.options.getUser("sponsor") ?? interaction.user).id } : null);
  await syncApplicationCard(interaction.guild, application, status, interaction.user.id);
  await interaction.reply(`Application \`${updated.id}\` is now **${updated.status}**.`);
}

// Step 1 of applying from a roster message: the raid role (a form holds at most five fields,
// all taken), then the form with the role carried in its id.
function rolePickerRow(coreId: string) {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(ROLES.map((role) =>
    new ButtonBuilder().setCustomId(`${APPLY_PREFIX}role:${coreId}:${role}`).setLabel(ROLE_TEXT[role]).setStyle(ButtonStyle.Primary)));
}

function applicationModal(core: { id: string; name: string }, role?: RaidRole, character?: { id: string; name: string; realm: string; className: string }) {
  const input = (id: string, label: string, placeholder: string) =>
    new ActionRowBuilder<TextInputBuilder>().addComponents((() => { const field = new TextInputBuilder().setCustomId(id).setLabel(label).setPlaceholder(placeholder).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100);
      if (character && id === "character") field.setValue(`${character.name}-${character.realm}`.slice(0, 100));
      if (character && id === "class") field.setValue(character.className.slice(0, 100));
      return field; })());
  return new ModalBuilder()
    .setCustomId(`${APPLY_PREFIX}submit:${core.id}${role ? `:${role}` : ""}${character ? `:${character.id}` : ""}`)
    .setTitle(`Apply to ${core.name}`.slice(0, 45))
    .addComponents(
      input("character", "Character name", "Thrall"),
      input("class", "Class", "Warrior"),
      input("spec", "Specialization", "Protection"),
      input("experience", "Raid experience", "Cleared MC/BWL in Classic"),
      input("availability", "Availability", "Tue/Thu/Sun 8-11pm server time")
    );
}

// A best-effort match to the classes of the guild's WoW version (English or French); free text
// otherwise, since a modal field can't be a dropdown.
function matchClass(typed: string, edition: string): string {
  return classFromText(typed, edition) ?? typed.trim();
}

// Approve / Trial / Reject on the applications-channel card: officers click
// instead of typing /application approve|reject|trial. Whoever gets there
// first wins — transition() itself refuses a second decision on the same
// application, so two officers clicking at once can't both "win".
async function handleApplyDecision(interaction: ButtonInteraction, decision: string, id: string): Promise<void> {
  if (!interaction.guild) return;
  const denied = "Only officers, Guild Masters, administrators, or this core's officers can review this application.";
  const member = interaction.member as Member | null;
  // A core's officers are checked against the application's own core below.
  if (!member) {
    await interaction.reply({ content: denied, flags: MessageFlags.Ephemeral });
    return;
  }
  const status = ({ approve: ApplicationStatus.APPROVED, reject: ApplicationStatus.REJECTED, trial: ApplicationStatus.TRIAL } as const)[decision as "approve" | "reject" | "trial"];
  if (!status) return;
  const guild = await guildService.ensureGuild(interaction.guild.id, interaction.guild.name);
  const application = await applicationService.get(guild.id, id);
  if (!application) {
    await interaction.reply({ content: "That application no longer exists.", flags: MessageFlags.Ephemeral });
    return;
  }
  if (!hasCorePermission(member, application.core, "applications")) {
    await interaction.reply({ content: denied, flags: MessageFlags.Ephemeral });
    return;
  }
  try {
    const updated = await applicationService.transition(guild.id, id, status, interaction.user.id);
    await interaction.update({
      embeds: [applicationEmbed(application, application.member.discordUserId, { status: updated.status, by: interaction.user.id }, await cardLang(guild.id))],
      components: applicationDecisionRows(application.id, updated.status)
    });
    await applyDecision(interaction.guild, guild.id, application, status, status === ApplicationStatus.TRIAL ? { days: DEFAULT_TRIAL_DAYS, sponsorId: interaction.user.id } : null);
  } catch (error) {
    await interaction.reply({ content: error instanceof Error ? error.message : "Could not update the application.", flags: MessageFlags.Ephemeral }).catch(() => undefined);
  }
}

export async function handleApplyButton(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.guild) return;
  const suffix = interaction.customId.slice(APPLY_PREFIX.length);
  if (suffix.startsWith("character:")) {
    const [, coreId, role, characterId] = suffix.split(":");
    const guild = await guildService.ensureGuild(interaction.guild.id, interaction.guild.name);
    const member = await guildService.ensureMember(guild.id, interaction.user.id, interaction.user.username);
    const core = await coreService.byIdOrName(guild.id, coreId ?? "");
    const character = await ownedSignupCharacter(prisma, guild.id, member.id, characterId);
    // Below the core's minimums: said now, before the form (the form's submit checks again).
    if (hasMinimums(core)) {
      const lang = asLang((await guildService.getSettings(guild.id))?.language);
      const check = await checkCoreMinimums(prisma, core, member.id, { id: character.id }, lang);
      if (check.failures.length) {
        await interaction.update({ content: minimumsRefusal(core.name, check.failures, lang), components: [] });
        return;
      }
    }
    await interaction.showModal(applicationModal(core, asRole(role), character));
    return;
  }
  if (suffix.startsWith("decide:")) {
    const [, decision, id] = suffix.split(":");
    if (decision && id) await handleApplyDecision(interaction, decision, id);
    return;
  }
  // The "Apply" button on a core's own roster message: pick a raid role first (a private
  // message with three buttons), then that core's form. No "which core?" picker needed.
  if (suffix.startsWith("roster:")) {
    const coreId = suffix.slice("roster:".length);
    const core = await prisma.raidCore.findUnique({ where: { id: coreId }, select: { id: true, name: true } });
    if (!core) {
      await interaction.reply({ content: "That core no longer exists.", flags: MessageFlags.Ephemeral });
      return;
    }
    await interaction.reply({ content: `Applying to **${core.name}**: which role do you play?`, components: [rolePickerRow(core.id)], flags: MessageFlags.Ephemeral });
    return;
  }
  if (suffix.startsWith("role:")) {
    const [, coreId, rawRole] = suffix.split(":");
    const core = coreId ? await prisma.raidCore.findUnique({ where: { id: coreId }, select: { id: true, name: true } }) : null;
    if (!core) {
      await interaction.reply({ content: "That core no longer exists.", flags: MessageFlags.Ephemeral });
      return;
    }
    const guild = await guildService.ensureGuild(interaction.guild.id, interaction.guild.name);
    if ((await guildService.getSettings(guild.id))?.characterSignups) {
      const member = await guildService.ensureMember(guild.id, interaction.user.id, interaction.user.username);
      const character = await pickSignupCharacter(interaction, guild.id, member.id);
      if (!character) return;
      const payload = { content: `**${displayCharacterName(character)} — ${character.realm}** : continue ta candidature pour **${core.name}**.`,
        components: [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(`${APPLY_PREFIX}character:${core.id}:${rawRole}:${character.id}`).setLabel("Continuer ma candidature").setStyle(ButtonStyle.Primary))] };
      if (interaction.replied || interaction.deferred) await interaction.editReply(payload);
      else await interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
    } else await interaction.showModal(applicationModal(core, asRole(rawRole)));
  }
}

export async function handleApplyModal(interaction: ModalSubmitInteraction): Promise<void> {
  if (!interaction.guild) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  try {
    const guild = await guildService.ensureGuild(interaction.guild.id, interaction.guild.name);
    const member = await guildService.ensureMember(guild.id, interaction.user.id, (interaction.member as GuildMember | null)?.displayName ?? interaction.user.username);
    const [coreId = "", rawRole, characterId] = interaction.customId.slice(`${APPLY_PREFIX}submit:`.length).split(":");
    const core = await coreService.byIdOrName(guild.id, coreId);
    const role = asRole(rawRole);
    const application = await applicationService.create({
      guildId: guild.id, memberId: member.id,
      character: interaction.fields.getTextInputValue("character"),
      ...(characterId ? { characterId } : {}),
      className: matchClass(interaction.fields.getTextInputValue("class"), await guildEdition(prisma, guild.id)),
      spec: interaction.fields.getTextInputValue("spec"),
      experience: interaction.fields.getTextInputValue("experience"),
      availability: interaction.fields.getTextInputValue("availability"),
      coreId: core.id,
      ...(role ? { role } : {})
    });
    await announceApplication(interaction.guild, interaction.user.id, application);
    keepPrivateReply(interaction); // the application ID
    await interaction.editReply({ content: `Application submitted for **${core.name}**. Your application ID is \`${application.id}\`. An officer will follow up.` });
  } catch (error) {
    await interaction.editReply({ content: error instanceof Error ? error.message : "Could not submit the application." });
  }
}
