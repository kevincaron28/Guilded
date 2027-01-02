import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, ModalBuilder, escapeMarkdown, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle,
  type ButtonInteraction, type GuildMember, type ModalSubmitInteraction, type StringSelectMenuInteraction
} from "discord.js";
import type { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../database.js";
import { hasPermission, isCoreOfficer } from "../permissions.js";
import { createAuditService } from "../services/audit.js";
import { createRaidService } from "../services/raid.js";
import { RAID_PRESETS } from "../services/raid-presets.js";
import { discordEnd, discordWhen, formatRaidTime, typedWhen, whenOf } from "../services/raid-time.js";
import { askWhen } from "./when.js";
import { createCoreApplicationChannel } from "../services/core-channels.js";
import { syncCoreRoster } from "../services/raid-core.js";
import { cleanCharacterName } from "../services/character-display.js";
import { MemberAnswerError } from "../services/member-answer.js";
import { createCoreOneOffRaid } from "../services/core-weekly-raids.js";
import { minimumsText, parseMinimums } from "../services/core-minimums.js";
import { extraLootRules, namesOnlyAMethod } from "../services/core-rules.js";
import { shownSchedule } from "../services/core-weekly-time.js";
import { runCoreEditor } from "./core-editor.js";
import { pickCoreLoot } from "./core-loot.js";
import { editCoreComposition, editCoreSchedule } from "./core-planning.js";
import { officerId, officerModalId, parseOfficerId, parseOfficerModalId, type OfficerAction } from "../services/officer-buttons.js";
import { guildService } from "./context.js";
import { notSignedText, notSignedYet } from "../services/raid-signup-extras.js";
import { nextWeeklyText, syncSignupEmbed } from "./raid.js";
import { gameNamesOf } from "../services/calendar-sync.js";
import { guildEdition } from "../services/game-edition.js";
import { raidLevelMarks, raidLevelOf } from "../services/raid-level.js";
import { looseGameNames } from "../services/raid-mine.js";
import { samePersonKey } from "../services/raid-same-person.js";
import { runCorePlayerEditor } from "./core-players.js";
import { hostedPilot } from "../hosted-pilot.js";
import { isPrivateRaid } from "../services/core-privacy.js";
import { privateRaidNote, recruitState, startRecruiting, stopRecruiting } from "../services/raid-recruit.js";
import { recruitScreen, stoppedNote } from "./raid-recruit.js";

// Officer buttons on the raid signup post and on a core's roster post (see services/officer-buttons.ts).
// Every click and every modal submission re-checks the clicker's current Officer role and that the
// raid or core belongs to this server, answers privately, and writes an audit entry for each change.
// Nothing here messages anyone unless an officer picks the "cancel and ping" confirmation.

type Db = typeof prisma;
const allows = (id: string) => hostedPilot.allows(id);
type OfficerInteraction = ButtonInteraction | ModalSubmitInteraction | StringSelectMenuInteraction;
export interface OfficerDeps {
  db: Db;
  // The internal guild id for this interaction's Discord server.
  guildIdFor(interaction: OfficerInteraction): Promise<string>;
  languageFor(guildId: string): Promise<"en" | "fr">;
  refreshRaid(interaction: OfficerInteraction, guildId: string, raidId: string): Promise<void>;
  refreshCore(interaction: ButtonInteraction | ModalSubmitInteraction, guildId: string, coreId: string): Promise<void>;
}

export const defaultOfficerDeps: OfficerDeps = {
  db: prisma,
  async guildIdFor(interaction) {
    if (!interaction.guild) throw new Error("Server only.");
    return (await guildService.ensureGuild(interaction.guild.id, interaction.guild.name)).id;
  },
  async languageFor(guildId) {
    return (await guildService.getSettings(guildId))?.language === "fr" ? "fr" : "en";
  },
  async refreshRaid(interaction, guildId, raidId) {
    if (interaction.guild) await syncSignupEmbed(interaction.guild, guildId, raidId);
  },
  async refreshCore(interaction, guildId, coreId) {
    await syncCoreRoster(interaction.guild, prisma, guildId, coreId);
  }
};

const pick = (lang: "en" | "fr", en: string, fr: string) => (lang === "fr" ? fr : en);
const reply = (interaction: OfficerInteraction, content: string) =>
  interaction.replied || interaction.deferred
    ? interaction.editReply({ content, components: [] })
    : interaction.reply({ content, flags: MessageFlags.Ephemeral });

// The clicker's current roles, read from this interaction (never from the post's author or an
// earlier check). Officers, Guild Masters and Administrators only; Raid Leaders are not enough.
type AccessInteraction = Pick<OfficerInteraction, "member" | "guild" | "memberPermissions">;

export function officerAccess(interaction: AccessInteraction): boolean {
  return roleAccess(interaction, "officer");
}

function roleAccess(interaction: AccessInteraction, level: "officer" | "raidLeader"): boolean {
  const member = interaction.member;
  if (!member || !interaction.guild) return false;
  if (Array.isArray(member.roles)) {
    const ids = new Set(member.roles);
    return Boolean(interaction.memberPermissions && hasPermission({
      permissions: interaction.memberPermissions,
      roles: { cache: interaction.guild.roles.cache.filter(role => ids.has(role.id)) }
    } as unknown as GuildMember, level));
  }
  return hasPermission(member as GuildMember, level);
}

const DENIED = { en: "Only Officers and Guild Masters can use these tools.", fr: "Seuls les officiers et le maître de guilde peuvent utiliser ces outils." };

// A raid's buttons also answer the officers of the raid's own core (2 December 2026); a core's buttons answer Raid Leaders
// and that core's officers, as /core edit does (21 December 2026). Checked only for a member who holds some role beyond
// @everyone, so a plain member's click still costs no database read. An open raid's signup controls (sig*) and edit form also
// answer the raid's leader and the member who posted it, as its leader panel does.
const LEADER_ACTIONS = new Set(["edit", "sig", "sig-p", "sig-out", "sig-bench", "sig-up"]);
async function raidCoreOfficerAccess(interaction: OfficerInteraction, deps: OfficerDeps, kind: string, entityId: string, action = ""): Promise<boolean> {
  const member = interaction.member;
  if (!member || !interaction.guild) return false;
  const everyone = interaction.guild.id;
  const holdsRoles = Array.isArray(member.roles) ? member.roles.some(id => id !== everyone)
    : (member as GuildMember).roles.cache.some(role => role.id !== everyone);
  if (kind === "core") {
    if (!holdsRoles) return false;
    if (roleAccess(interaction, "raidLeader")) return true;
    const guildId = await deps.guildIdFor(interaction);
    return isCoreOfficer(member as never, await deps.db.raidCore.findFirst({ where: { id: entityId, guildId }, select: { officerRoleId: true } }));
  }
  if (kind !== "raid") return false;
  if (holdsRoles) {
    const guildId = await deps.guildIdFor(interaction);
    const raid = await deps.db.raid.findFirst({ where: { id: entityId, guildId }, select: { core: { select: { officerRoleId: true } } } });
    if (isCoreOfficer(member as never, raid?.core ?? null)) return true;
  }
  if (!LEADER_ACTIONS.has(action)) return false;
  const guildId = await deps.guildIdFor(interaction);
  const raid = await deps.db.raid.findFirst({ where: { id: entityId, guildId }, select: { open: true, createdBy: true, leaderMemberId: true } });
  if (!raid?.open) return false;
  if (raid.createdBy === interaction.user.id) return true;
  const self = raid.leaderMemberId ? await deps.db.member.findFirst({ where: { guildId, discordUserId: interaction.user.id }, select: { id: true } }) : null;
  return Boolean(self && self.id === raid.leaderMemberId);
}

const button = (customId: string, label: string, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(customId).setLabel(label.slice(0, 80)).setStyle(style);
const row = (...buttons: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);
const field = (id: string, label: string, value: string, required: boolean, style = TextInputStyle.Short, max = 100) =>
  new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label.slice(0, 45)).setStyle(style).setRequired(required).setMaxLength(max).setValue(value.slice(0, max)));

async function audit(deps: OfficerDeps, guildId: string, actorId: string, action: "RAID_OFFICER" | "CORE_OFFICER", entityId: string, metadata: Prisma.InputJsonObject) {
  await createAuditService(deps.db).record({ guildId, actorId, action, entityId, metadata });
}

const raidLine = (raid: { title: string; status: string; scheduledAt: Date; plannedEndAt?: Date | null; signupsCloseAt: Date | null }, lang: "en" | "fr") =>
  `**${raid.title}** · <t:${Math.floor(raid.scheduledAt.getTime() / 1000)}:f>${discordEnd(raid.plannedEndAt, lang)} · ${raid.status}${raid.status === "PLANNED" && raid.signupsCloseAt && raid.signupsCloseAt.getTime() <= Date.now() ? ` · 🔒 ${pick(lang, "signups locked", "inscriptions verrouillées")}` : ""}`;

function raidMenu(raid: { id: string; status: string; scheduledAt: Date; signupsCloseAt: Date | null; coreId?: string | null; recruitingAt?: Date | null; repeatWeekly?: boolean; weeklyOccurrence?: string | null }, lang: "en" | "fr") {
  if (raid.status === "CANCELLED") return [row(button(officerId("raid", raid.id, "reopen"), pick(lang, "Reopen raid", "Rouvrir le raid"), ButtonStyle.Success),
    ...(raid.weeklyOccurrence ? [] : [button(officerId("raid", raid.id, "reopen-w"), pick(lang, "🔁 Reopen every week", "🔁 Rouvrir chaque semaine"), ButtonStyle.Success)]))];
  if (raid.status !== "PLANNED") return [];
  const locked = Boolean(raid.signupsCloseAt && raid.signupsCloseAt.getTime() <= Date.now());
  return [row(
    button(officerId("raid", raid.id, "edit"), pick(lang, "Edit details", "Modifier"), ButtonStyle.Primary),
    locked
      ? button(officerId("raid", raid.id, "unlock"), pick(lang, "Unlock signups", "Déverrouiller"))
      : button(officerId("raid", raid.id, "lock"), pick(lang, "Lock signups", "Verrouiller")),
    button(officerId("raid", raid.id, "cancel"), pick(lang, "Cancel raid", "Annuler le raid"), ButtonStyle.Danger),
    button(officerId("raid", raid.id, "missing"), pick(lang, "Not signed yet", "Pas encore inscrits")),
    button(officerId("raid", raid.id, "same"), pick(lang, "Same person", "Même personne"))
  ), row(button(officerId("raid", raid.id, "sig"), pick(lang, "👥 Signups: remove, bench, move up", "👥 Inscrits : retirer, banc, faire monter")),
    // Only a core's raid is private, so only it has something to open to others.
    ...(raid.coreId ? [button(officerId("raid", raid.id, "rec"), raid.recruitingAt ? pick(lang, "📣 Recruiting: change or stop", "📣 Recrutement : changer ou arrêter") : pick(lang, "📣 Recruit", "📣 Recruter"), ButtonStyle.Primary)] : []),
    ...(raid.weeklyOccurrence ? [] : [button(officerId("raid", raid.id, "weekly"), raid.repeatWeekly ? pick(lang, "🔁 Every week: ON", "🔁 Chaque semaine : OUI") : pick(lang, "🔁 Every week: OFF", "🔁 Chaque semaine : NON"))]))];
}

// Everything an officer needs to run a core from its card (owner, 21 Dec 2026): the roster (add, move, bench, remove,
// characters), each player's role, place and spec, the weekly raid dates, size and roles, a one-off raid outside those
// dates, then application minimums, the details, the application channel and archiving. Discord allows 5 buttons a row.
type CoreMenuRow = { id: string; archivedAt: Date | null; applicationChannelId: string | null };
function coreMenu(core: CoreMenuRow, lang: "en" | "fr") {
  const manage = [
    button(officerId("core", core.id, "roster"), pick(lang, "👥 Roster", "👥 Roster"), ButtonStyle.Primary),
    button(officerId("core", core.id, "players"), pick(lang, "🎭 Players: role & spec", "🎭 Joueurs : rôle et spé"), ButtonStyle.Primary),
    button(officerId("core", core.id, "dates"), pick(lang, "📅 Raid dates", "📅 Dates de raid")),
    button(officerId("core", core.id, "oneoff"), pick(lang, "➕ One-off raid", "➕ Raid ponctuel")),
    button(officerId("core", core.id, "size"), pick(lang, "📏 Size & roles", "📏 Taille et rôles"))
  ];
  const loot = button(officerId("core", core.id, "loot"), pick(lang, "🎲 Loot method", "🎲 Méthode de butin"), ButtonStyle.Primary);
  const details = [button(officerId("core", core.id, "edit"), pick(lang, "Edit details", "Modifier"))];
  if (!core.archivedAt) details.unshift(button(officerId("core", core.id, "minimums"), pick(lang, "🎯 Apply minimums", "🎯 Minimums candidatures")));
  if (!core.applicationChannelId) details.push(button(officerId("core", core.id, "appchan"), pick(lang, "Create application channel", "Créer le salon de candidatures")));
  if (!core.archivedAt) details.push(button(officerId("core", core.id, "back"), pick(lang, "♻️ Cancelled raids", "♻️ Raids annulés")));
  details.push(core.archivedAt
    ? button(officerId("core", core.id, "unarchive"), pick(lang, "Unarchive", "Désarchiver"), ButtonStyle.Success)
    : button(officerId("core", core.id, "archive"), pick(lang, "Archive core", "Archiver"), ButtonStyle.Danger));
  return core.archivedAt ? [row(...details)] : [row(...manage), row(loot, ...details.splice(0, 2)), row(...details)];
}

const coreLine = (core: CoreMenuRow & { name: string; applyMinLevel?: number | null; applyMinItemLevel?: number | null; applyNeedEnchants?: boolean }, lang: "en" | "fr") =>
  `**${core.name}**${core.archivedAt ? ` · 🗄️ ${pick(lang, "archived", "archivé")}` : ""} · ${core.applicationChannelId
    ? `${pick(lang, "applications", "candidatures")}: <#${core.applicationChannelId}>` : pick(lang, "applications: common channel", "candidatures : salon commun")}`
  + ` · ${pick(lang, "minimums", "minimums")}: ${minimumsText({ applyMinLevel: core.applyMinLevel ?? null, applyMinItemLevel: core.applyMinItemLevel ?? null, applyNeedEnchants: core.applyNeedEnchants ?? false }, lang)}`;

const SIZES = new Map<number, (typeof RAID_PRESETS)[number]>(RAID_PRESETS.map(preset => [preset.raidSize, preset]));

export async function handleOfficerButton(interaction: ButtonInteraction, deps: OfficerDeps = defaultOfficerDeps): Promise<void> {
  const id = parseOfficerId(interaction.customId);
  if (!id) return;
  // Permission first, before any database access: a member's click costs nothing and reveals nothing.
  if (!officerAccess(interaction) && !await raidCoreOfficerAccess(interaction, deps, id.kind, id.entityId, id.action)) { await interaction.reply({ content: DENIED.en, flags: MessageFlags.Ephemeral }); return; }
  const guildId = await deps.guildIdFor(interaction);
  const lang = await deps.languageFor(guildId);
  const missing = pick(lang, "That raid or core is not on this server any more.", "Ce raid ou ce core n'est plus sur ce serveur.");
  const actorId = interaction.user.id;

  if (id.kind === "raid") {
    const raid = await deps.db.raid.findFirst({ where: { id: id.entityId, guildId } });
    if (!raid) { await reply(interaction, missing); return; }
    const refreshed = async () => deps.refreshRaid(interaction, guildId, raid.id);
    switch (id.action) {
      case "menu":
        await interaction.reply({ content: `${raidLine(raid, lang)}${isPrivateRaid(raid) ? ` · ${pick(lang, "🔒 core only", "🔒 core seulement")}` : ""}${raid.status === "PLANNED" ? await looseGameHint(deps, guildId, raid, lang).catch(() => "") + await tooLowHint(deps, guildId, raid, lang).catch(() => "") : ""}`, components: raidMenu(raid, lang), flags: MessageFlags.Ephemeral });
        return;
      case "edit": {
        if (raid.status !== "PLANNED") { await reply(interaction, pick(lang, "Only planned raids can be edited.", "Seuls les raids prévus peuvent être modifiés.")); return; }
        const timezone = (await guildService.getSettings(guildId))?.timezone ?? "America/Toronto";
        const size = [raid.tankLimit, raid.healerLimit, raid.dpsLimit].every(limit => limit !== null) ? String(raid.tankLimit! + raid.healerLimit! + raid.dpsLimit!) : "";
        await interaction.showModal(new ModalBuilder().setCustomId(officerModalId("raid", raid.id)).setTitle(pick(lang, "Edit raid details", "Modifier le raid")).addComponents(
          field("title", pick(lang, "Title", "Titre"), raid.title, true),
          // Prefilled in a form the time reader takes back, so changing only the hour works.
          field("time", pick(lang, "Date and time (e.g. jan 15 8pm to 11pm)", "Date et heure (ex. 15 janvier 20h à 23h)"), typedWhen(whenOf(raid), timezone, lang), true),
          field("size", pick(lang, "Raid size (10/20/25/30/40, blank = keep)", "Taille (10/20/25/30/40, vide = garder)"), size, false, TextInputStyle.Short, 3),
          field("notes", pick(lang, "Notes", "Notes"), raid.description ?? "", false, TextInputStyle.Paragraph, 1000)));
        return;
      }
      case "cancel":
        if (raid.status === "COMPLETED" || raid.status === "CANCELLED") { await reply(interaction, pick(lang, "This raid cannot be cancelled.", "Ce raid ne peut pas être annulé.")); return; }
        await interaction.update({
          content: `⚠️ ${pick(lang, "Cancel", "Annuler")} ${raidLine(raid, lang)}\n${pick(lang, "The signup post will show Cancelled. Nobody is messaged unless you choose the ping option.", "Le message d'inscription indiquera Annulé. Personne n'est contacté sauf si tu choisis l'option avec mention.")}${raid.repeatWeekly ? `\n${pick(lang, "It repeats weekly: cancelling skips this week and posts the next one, unless you end the repeat.", "Il revient chaque semaine : annuler saute cette semaine et publie le prochain, sauf si tu arrêtes la répétition.")}` : ""}`,
          components: [row(
            button(officerId("raid", raid.id, "cancel-ok"), pick(lang, "Confirm cancel", "Confirmer"), ButtonStyle.Danger),
            button(officerId("raid", raid.id, "cancel-ping"), pick(lang, "Cancel + ping signed-up", "Annuler + mentionner"), ButtonStyle.Danger),
            ...(raid.repeatWeekly ? [button(officerId("raid", raid.id, "cancel-stop"), pick(lang, "Cancel + end weekly", "Annuler + fin hebdo"), ButtonStyle.Danger)] : []),
            button(officerId("raid", raid.id, "menu"), pick(lang, "Keep raid", "Garder")))]
        });
        return;
      case "cancel-ok":
      case "cancel-stop":
      case "cancel-ping": {
        await interaction.deferUpdate();
        const stopRepeating = id.action === "cancel-stop";
        const raids = createRaidService(deps.db);
        const cancelled = await raids.cancel(raid.id, guildId, { stopRepeating });
        const ping = id.action === "cancel-ping";
        await audit(deps, guildId, actorId, "RAID_OFFICER", raid.id, { change: "cancel", title: cancelled.title, ping });
        await refreshed();
        // A weekly raid: cancelling skips this week, so the next one is posted.
        const next = await raids.createNextRepeat(raid.id, guildId);
        if (next) await deps.refreshRaid(interaction, guildId, next.id);
        let pinged = 0;
        if (ping) pinged = await pingSignedUp(interaction, deps, raid, lang);
        await interaction.editReply({ content: `🚫 ${pick(lang, "Cancelled", "Annulé")}: **${cancelled.title}**${ping ? ` · ${pick(lang, `${pinged} member(s) pinged`, `${pinged} membre(s) mentionné(s)`)}` : ""}${next ? `\n${nextWeeklyText(lang, next)}` : ""}${stopRepeating ? `\n${pick(lang, "The weekly repeat is off.", "La répétition hebdomadaire est arrêtée.")}` : ""}`, components: [] });
        return;
      }
      case "reopen":
      case "reopen-w": {
        const weekly = id.action === "reopen-w";
        if (raid.status !== "CANCELLED") { await reply(interaction, pick(lang, "This raid is not cancelled.", "Ce raid n'est pas annulé.")); return; }
        if (!weekly && raid.scheduledAt.getTime() <= Date.now()) { await reply(interaction, pick(lang, "The start time has passed: reopen it every week, or create a new raid.", "L'heure est passée : rouvre-le chaque semaine, ou crée un nouveau raid.")); return; }
        await interaction.deferUpdate();
        let opened;
        try { opened = await createRaidService(deps.db).reopen(raid.id, guildId, { weekly }); }
        catch (error) { await interaction.editReply({ content: `⚠️ ${error instanceof Error ? error.message : String(error)}`, components: [] }); return; }
        await audit(deps, guildId, actorId, "RAID_OFFICER", raid.id, { change: "reopen", title: raid.title, weekly });
        await refreshed();
        const repeats = weekly ? ` · ${pick(lang, "🔁 every week", "🔁 chaque semaine")}` : "";
        await interaction.editReply({ content: `✅ ${pick(lang, "Reopened", "Rouvert")}: **${raid.title}** · <t:${Math.floor(opened.scheduledAt.getTime() / 1000)}:f>${repeats}${raid.coreId ? `\n${await privateRaidNote(deps.db, guildId, raid.coreId, lang)}` : ""}`, components: [] });
        return;
      }
      case "weekly": {
        if (raid.status !== "PLANNED") { await reply(interaction, pick(lang, "Only planned raids can repeat.", "Seuls les raids prévus peuvent se répéter.")); return; }
        if (raid.weeklyOccurrence) { await reply(interaction, pick(lang, "This core's raid dates already repeat it.", "Les dates de raid du core le répètent déjà.")); return; }
        await interaction.deferUpdate();
        const on = !raid.repeatWeekly;
        await deps.db.raid.update({ where: { id: raid.id }, data: { repeatWeekly: on } });
        await audit(deps, guildId, actorId, "RAID_OFFICER", raid.id, { change: "weekly", on, title: raid.title });
        await interaction.editReply({ content: on ? pick(lang, `🔁 **${raid.title}** now repeats every week: the next one is made when this one ends or is cancelled.${raid.coreId ? " Each week starts private to the core." : ""}`,
          `🔁 **${raid.title}** revient maintenant chaque semaine : le suivant est créé quand celui-ci se termine ou est annulé.${raid.coreId ? " Chaque semaine commence privée au core." : ""}`)
          : pick(lang, `**${raid.title}** no longer repeats.`, `**${raid.title}** ne revient plus.`), components: [] });
        return;
      }
      case "lock":
      case "unlock": {
        if (raid.status !== "PLANNED") { await reply(interaction, pick(lang, "Only planned raids can be locked.", "Seuls les raids prévus peuvent être verrouillés.")); return; }
        await interaction.deferUpdate();
        // Locking closes signups now (Can't come and Late still work); unlocking removes the deadline.
        const locking = id.action === "lock";
        await deps.db.raid.update({ where: { id: raid.id }, data: { signupsCloseAt: locking ? new Date() : null } });
        await audit(deps, guildId, actorId, "RAID_OFFICER", raid.id, { change: id.action, previousCloseAt: raid.signupsCloseAt?.toISOString() ?? null });
        await refreshed();
        await interaction.editReply({ content: `${locking ? "🔒" : "🔓"} **${raid.title}** · ${locking ? pick(lang, "signups locked", "inscriptions verrouillées") : pick(lang, "signups unlocked", "inscriptions déverrouillées")}`, components: [] });
        return;
      }
      case "missing":
        // Read-only: who of the raid's core has not answered (mentions shown, nobody pinged).
        await interaction.reply({ content: notSignedText(lang, await notSignedYet(deps.db, raid.id, guildId)), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
        return;
      case "same":
        await interaction.reply({ ...await samePersonStart(deps, guildId, raid, lang), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
        return;
      case "sig":
        await interaction.reply({ ...await signupsStart(deps, raid, lang), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
        return;
      case "rec":
      case "rec-in":
      case "rec-stop": {
        if (!raid.coreId) { await reply(interaction, pick(lang, "This raid has no core: it is already open to the guild.", "Ce raid n'a pas de core : il est déjà ouvert à la guilde.")); return; }
        if (id.action === "rec") {
          const state = await recruitState(deps.db, guildId, raid.id, allows);
          if (!state) { await reply(interaction, missing); return; }
          await interaction.reply({ ...recruitScreen(state, lang), flags: MessageFlags.Ephemeral });
          return;
        }
        await interaction.deferUpdate();
        let note: string;
        if (id.action === "rec-in") {
          const result = await startRecruiting(deps.db, { guildId, raidId: raid.id, by: actorId });
          note = result === "started" ? pick(lang, "✅ Recruiting is open in this Discord.", "✅ Le recrutement est ouvert dans ce Discord.")
            : result === "no-channel" ? pick(lang, "⚠️ Pick a raid sign-up channel in `/setup` first.", "⚠️ Choisis d'abord un salon d'inscription dans `/setup`.") : "";
        } else {
          const stopped = await stopRecruiting(deps.db, { guildId, raidId: raid.id, by: actorId }, allows);
          note = stoppedNote(stopped.outsiders, lang, stopped.unshared);
        }
        await refreshed();
        const state = await recruitState(deps.db, guildId, raid.id, allows);
        await interaction.editReply(state ? recruitScreen(state, lang, note) : { content: note || missing, components: [] });
        return;
      }
      case "sig-out":
      case "sig-bench":
      case "sig-up": {
        const memberId = interaction.customId.split(":")[4] ?? "";
        const member = await deps.db.member.findFirst({ where: { id: memberId, guildId }, select: { id: true, displayName: true } });
        if (!member) { await reply(interaction, pick(lang, "That player is gone; open Signups again.", "Ce joueur n'est plus là ; rouvre Inscrits.")); return; }
        await interaction.deferUpdate();
        const raids = createRaidService(deps.db);
        try {
          if (id.action === "sig-out") await raids.cancelSignup(raid.id, guildId, member.id);
          else await raids.officerSetSignupStatus(raid.id, guildId, member.id, id.action === "sig-up" ? "SIGNED_UP" : "WAITLISTED");
        } catch (error) {
          await interaction.editReply({ content: `⚠️ ${error instanceof Error ? error.message : String(error)}`, components: [] });
          return;
        }
        await audit(deps, guildId, actorId, "RAID_OFFICER", raid.id, { change: id.action, memberId: member.id, title: raid.title });
        await refreshed();
        const done = { "sig-out": pick(lang, "removed from the raid", "retiré du raid"), "sig-bench": pick(lang, "on the bench (waitlist)", "sur le banc (liste d'attente)"), "sig-up": pick(lang, "moved into the raid", "monté dans le raid") }[id.action];
        await interaction.editReply({ content: `✅ **${member.displayName}** · ${done}`, components: [] });
        return;
      }
      default:
        await reply(interaction, missing);
        return;
    }
  }

  const core = await deps.db.raidCore.findFirst({ where: { id: id.entityId, guildId } });
  if (!core) { await reply(interaction, missing); return; }
  switch (id.action) {
    case "menu":
      await interaction.reply({ content: coreLine(core, lang), components: coreMenu(core, lang), flags: MessageFlags.Ephemeral });
      return;
    case "back": {
      // A cancelled raid's own post is removed after a day, or by hand: its core's card still brings it back.
      const cancelled = await deps.db.raid.findMany({ where: { guildId, coreId: core.id, isTest: false, status: "CANCELLED", scheduledAt: { gte: new Date(Date.now() - 14 * 86_400_000) } },
        orderBy: { scheduledAt: "asc" }, take: 25, select: { id: true, title: true, scheduledAt: true, weeklyOccurrence: true } });
      const shown = cancelled.filter(raid => raid.scheduledAt.getTime() > Date.now() || !raid.weeklyOccurrence).slice(0, 5);
      const timezone = (await guildService.getSettings(guildId))?.timezone ?? "America/Toronto";
      await interaction.reply({ flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] },
        content: shown.length ? pick(lang, `**${core.name}** · bring back a cancelled raid, once or every week. It comes back private to the core.`, `**${core.name}** · fais revenir un raid annulé, une fois ou chaque semaine. Il revient privé au core.`)
          : pick(lang, `**${core.name}** has no cancelled raid to bring back.`, `**${core.name}** n'a aucun raid annulé à faire revenir.`),
        components: shown.map(raid => {
          const name = `${raid.title.slice(0, 40)} · ${formatRaidTime(raid.scheduledAt, timezone, lang)}`;
          const past = raid.scheduledAt.getTime() <= Date.now();
          return row(...(past ? [] : [button(officerId("raid", raid.id, "reopen"), name, ButtonStyle.Success)]),
            ...(raid.weeklyOccurrence ? [] : [button(officerId("raid", raid.id, "reopen-w"), past ? `🔁 ${name}` : pick(lang, "🔁 Every week", "🔁 Chaque semaine"), ButtonStyle.Success)]));
        }) });
      return;
    }
    case "players":
      // The officer or raid leader decides who plays what in a core (owner, 21 Dec 2026).
      await runCorePlayerEditor(interaction, guildId, core.id, lang, () => deps.refreshCore(interaction, guildId, core.id));
      return;
    case "roster":
      // The full /core edit screen (add or move as Tank / Healer / DPS on the roster or the bench, remove, characters and backups).
      await runCoreEditor(interaction, guildId, core.id);
      return;
    case "dates":
    case "size": {
      const note = await (id.action === "dates" ? editCoreSchedule : editCoreComposition)(interaction, guildId, core.id);
      if (note) {
        await audit(deps, guildId, actorId, "CORE_OFFICER", core.id, { change: id.action, name: core.name, note: note.slice(0, 300) });
        await deps.refreshCore(interaction, guildId, core.id);
      }
      return;
    }
    case "loot":
      // The core's one loot method: its card, its raids and its recruiting post follow (commands/core-loot.ts).
      await pickCoreLoot(interaction, guildId, core.id);
      return;
    case "oneoff":
      if (core.archivedAt) { await reply(interaction, pick(lang, "This core is archived: unarchive it first.", "Ce core est archivé : désarchive-le d'abord.")); return; }
      await interaction.showModal(new ModalBuilder().setCustomId(officerModalId("core", core.id, "oneoff")).setTitle(pick(lang, "One-off raid", "Raid ponctuel")).addComponents(
        field("time", pick(lang, "Date and time (e.g. saturday 8pm to 11pm)", "Date et heure (ex. samedi 20h à 23h)"), "", true),
        field("title", pick(lang, "Title", "Titre"), `Raid — ${core.name}`, false),
        field("notes", pick(lang, "Notes (optional)", "Notes (facultatif)"), "", false, TextInputStyle.Paragraph, 1000)));
      return;
    case "minimums":
      await interaction.showModal(new ModalBuilder().setCustomId(officerModalId("core", core.id, "minimums")).setTitle(pick(lang, "Application minimums", "Minimums de candidature")).addComponents(
        field("level", pick(lang, "Minimum level (blank = none)", "Niveau minimum (vide = aucun)"), core.applyMinLevel != null ? String(core.applyMinLevel) : "", false, TextInputStyle.Short, 3),
        field("itemLevel", pick(lang, "Minimum item level (blank = none)", "Niveau d'objet minimum (vide = aucun)"), core.applyMinItemLevel != null ? String(core.applyMinItemLevel) : "", false, TextInputStyle.Short, 4),
        field("enchants", pick(lang, "Enchants required? (yes / no)", "Enchantements requis ? (oui / non)"), core.applyNeedEnchants ? pick(lang, "yes", "oui") : pick(lang, "no", "non"), false, TextInputStyle.Short, 3)));
      return;
    case "edit":
      await interaction.showModal(new ModalBuilder().setCustomId(officerModalId("core", core.id)).setTitle(pick(lang, "Edit core details", "Modifier le core")).addComponents(
        field("name", pick(lang, "Name", "Nom"), core.name, true, TextInputStyle.Short, 50),
        field("schedule", pick(lang, "Schedule (shown on the roster)", "Horaire (affiché sur le roster)"), core.schedule ?? "", false),
        field("loot", pick(lang, "Extra loot rules (optional, not the method)", "Règles de butin en plus (pas la méthode)"), extraLootRules(core.lootRulesNote) ?? "", false, TextInputStyle.Paragraph, 300),
        field("officer", pick(lang, "Core officer role (name, id or none)", "Rôle officier du core (nom, id ou aucun)"), core.officerRoleId ? interaction.guild?.roles.cache.get(core.officerRoleId)?.name ?? core.officerRoleId : "", false, TextInputStyle.Short, 100)));
      return;
    case "archive":
      if (core.archivedAt) { await reply(interaction, pick(lang, "Already archived.", "Déjà archivé.")); return; }
      await interaction.update({
        content: `⚠️ ${pick(lang, "Archive", "Archiver")} ${coreLine(core, lang)}\n${pick(lang, "Its roster stops taking applications and automatic weekly raids stop. Members, raids, loot history and channels are kept; you can unarchive any time.", "Le roster n'accepte plus de candidatures et les raids hebdomadaires automatiques s'arrêtent. Membres, raids, historique de butin et salons sont conservés; tu peux désarchiver.")}`,
        components: [row(button(officerId("core", core.id, "archive-ok"), pick(lang, "Confirm archive", "Confirmer"), ButtonStyle.Danger), button(officerId("core", core.id, "menu"), pick(lang, "Keep active", "Garder actif")))]
      });
      return;
    case "archive-ok":
    case "unarchive": {
      const archiving = id.action === "archive-ok";
      if (archiving === Boolean(core.archivedAt)) { await reply(interaction, pick(lang, "Nothing to change.", "Rien à changer.")); return; }
      await interaction.deferUpdate();
      await deps.db.raidCore.update({ where: { id: core.id }, data: { archivedAt: archiving ? new Date() : null } });
      await audit(deps, guildId, actorId, "CORE_OFFICER", core.id, { change: archiving ? "archive" : "unarchive", name: core.name });
      await deps.refreshCore(interaction, guildId, core.id);
      await interaction.editReply({ content: `${archiving ? "🗄️" : "✅"} **${core.name}** · ${archiving ? pick(lang, "archived", "archivé") : pick(lang, "active again", "de nouveau actif")}`, components: [] });
      return;
    }
    case "appchan": {
      if (core.applicationChannelId) { await reply(interaction, coreLine(core, lang)); return; }
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      if (!interaction.guild) throw new Error("Server only.");
      try {
        const result = await createCoreApplicationChannel(interaction.guild, deps.db, core.id);
        await audit(deps, guildId, actorId, "CORE_OFFICER", core.id, { change: "application-channel", channelId: result.channelId, created: result.created });
        await interaction.editReply({ content: `📋 ${pick(lang, "Applications for", "Les candidatures pour")} **${core.name}** → <#${result.channelId}> (${pick(lang, "officers only", "officiers seulement")})` });
      } catch {
        await interaction.editReply({ content: pick(lang, "I could not create the channel: give my role \"Manage Channels\" and try again.", "Je n'ai pas pu créer le salon : donne « Gérer les salons » à mon rôle puis réessaie.") });
      }
      return;
    }
    default:
      await reply(interaction, missing);
  }
}

// Mentions (only) the members still signed up, tentative or waitlisted, in the raid's own signup channel.
// ---- Same person (14 Dec 2026) --------------------------------------------------------------------------------------------
// An officer says an in-game answer of a character linked to nobody ("Frank Shifter 🎮") is a member who signed up on Discord
// ("Frank"), so the post shows them once. Kept for later raids of the server (services/raid-same-person.ts); not a link.

const select = (customId: string, placeholder: string, options: { label: string; value: string; description?: string }[]) =>
  new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(customId).setPlaceholder(placeholder.slice(0, 150))
    .addOptions(options.slice(0, 25).map(option => ({ label: option.label.slice(0, 100), value: option.value.slice(0, 100), ...(option.description ? { description: option.description.slice(0, 100) } : {}) }))));

/** The officer menu's quiet hint: in-game answers nobody is linked to, which may be someone already signed up on Discord. "" when none. */
async function looseGameHint(deps: OfficerDeps, guildId: string, raid: { id: string; calendarUnlinked?: string[] | null }, lang: "en" | "fr"): Promise<string> {
  if (!raid.calendarUnlinked?.length) return "";
  const signups = await deps.db.raidSignup.findMany({ where: { raidId: raid.id, status: { not: "CANCELLED" } },
    select: { memberId: true, status: true, characterId: true, characterName: true, member: { select: { displayName: true, characters: { take: 1, select: { id: true } } } } } });
  const names = signups.length ? await looseGameNames(deps.db, guildId, raid.calendarUnlinked, signups) : [];
  if (!names.length) return "";
  const shown = names.slice(0, 10).map(name => escapeMarkdown(name)).join(", ") + (names.length > 10 ? `, +${names.length - 10}` : "");
  return `\n-# ${pick(lang, `🎮 In game, linked to nobody: ${shown}. If one of them also signed up on Discord, press Same person so they count once.`,
    `🎮 En jeu, liés à personne : ${shown}. Si l'un d'eux s'est aussi inscrit sur Discord, appuie sur Même personne pour qu'il compte une seule fois.`)}`;
}

/** The officer menu's line on who is known to be under the raid's level (services/raid-level.ts). "" when nobody. They are never removed by the bot. */
async function tooLowHint(deps: OfficerDeps, guildId: string, raid: { id: string; title: string; calendarUnlinked?: string[] | null }, lang: "en" | "fr"): Promise<string> {
  if (!raidLevelOf(raid.title, "forever")) return "";
  const signups = await deps.db.raidSignup.findMany({ where: { raidId: raid.id, status: { not: "CANCELLED" } }, select: { memberId: true, characterId: true, status: true, characterName: true, member: { select: { displayName: true } } } });
  const low = await raidLevelMarks(deps.db, guildId, raid.title, await guildEdition(deps.db, guildId), signups, gameNamesOf(raid.calendarUnlinked));
  if (!low?.levels.size) return "";
  const names = [...low.levels].map(([id, level]) => {
    const signup = signups.find(row => row.memberId === id);
    return `${escapeMarkdown(signup ? signup.characterName ?? signup.member.displayName : `${id.slice("game:".length)} 🎮`)} (${level})`;
  });
  const shown = names.slice(0, 10).join(", ") + (names.length > 10 ? `, +${names.length - 10}` : "");
  return `\n-# ${pick(lang, `⬆️ Under level ${low.min}: ${shown}. They keep their place until you move or remove them with Signups.`, `⬆️ Sous le niveau ${low.min} : ${shown}. Ils gardent leur place tant que tu ne les déplaces ou retires pas avec Inscrits.`)}`;
}

export async function samePersonStart(deps: OfficerDeps, guildId: string, raid: { id: string; title: string; calendarUnlinked?: string[] | null }, lang: "en" | "fr") {
  const names = gameNamesOf(raid.calendarUnlinked);
  const marks = await deps.db.raidSamePerson.findMany({ where: { guildId }, select: { id: true, gameName: true, member: { select: { displayName: true } } }, orderBy: { createdAt: "desc" }, take: 25 });
  const components = [];
  if (names.length) components.push(select(officerId("raid", raid.id, "same-g"), pick(lang, "In-game answer (🎮) to match", "Réponse en jeu (🎮) à associer"),
    names.map(name => ({ label: `${name} 🎮`, value: name }))));
  if (marks.length) components.push(select(officerId("raid", raid.id, "same-x"), pick(lang, "Undo: not the same person", "Annuler : pas la même personne"),
    marks.map(mark => ({ label: `${mark.gameName} 🎮 = ${mark.member.displayName}`, value: mark.id }))));
  const intro = pick(lang,
    "**Same person** · pick an in-game answer (🎮, a character linked to nobody), then the Discord member it is. The raid posts, the phone and the addon then show that player once, on this raid and later ones. It is not a character link: nothing is added to their profile.",
    "**Même personne** · choisis une réponse en jeu (🎮, un personnage lié à personne), puis le membre Discord que c'est. Les messages de raid, le téléphone et l'addon montrent alors ce joueur une seule fois, sur ce raid et les suivants. Ce n'est pas un lien de personnage : rien n'est ajouté à son profil.");
  const none = names.length ? "" : `\n${pick(lang, "This raid has no in-game answers from unlinked characters.", "Ce raid n'a aucune réponse en jeu de personnages non liés.")}`;
  return { content: `${intro}${none}`, components };
}

const statusLabel = (status: string, lang: "en" | "fr") => ({
  SIGNED_UP: pick(lang, "in the raid", "dans le raid"), WAITLISTED: pick(lang, "bench (waitlist)", "banc (liste d'attente)"),
  MAYBE: pick(lang, "tentative", "peut-être")
} as Record<string, string>)[status] ?? status;

/** Officer > Signups: every signed-up, tentative and waiting player of the raid (25 at most, in the raid first). */
export async function signupsStart(deps: OfficerDeps, raid: { id: string; title: string }, lang: "en" | "fr") {
  const rows = await deps.db.raidSignup.findMany({ where: { raidId: raid.id, status: { in: ["SIGNED_UP", "MAYBE", "WAITLISTED"] } }, orderBy: { signedUpAt: "asc" },
    select: { memberId: true, role: true, status: true, characterName: true, member: { select: { displayName: true } } } });
  const order = { SIGNED_UP: 0, MAYBE: 1, WAITLISTED: 2 } as Record<string, number>;
  rows.sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3));
  if (!rows.length) return { content: pick(lang, `**${raid.title}** · nobody is signed up yet.`, `**${raid.title}** · personne n'est encore inscrit.`), components: [] };
  const intro = pick(lang, `**${raid.title}** · pick a player to move into the raid, bench (waitlist) or remove. Removing frees the spot for the next on the waitlist.`,
    `**${raid.title}** · choisis un joueur à faire monter dans le raid, mettre sur le banc (liste d'attente) ou retirer. Le retirer libère la place pour le suivant en attente.`);
  const more = rows.length > 25 ? `\n-# ${pick(lang, `The first 25 of ${rows.length} are listed.`, `Les 25 premiers sur ${rows.length} sont listés.`)}` : "";
  return { content: intro + more, components: [select(officerId("raid", raid.id, "sig-p"), pick(lang, "Player", "Joueur"), rows.slice(0, 25).map(entry => ({
    label: entry.member.displayName.slice(0, 100), value: entry.memberId,
    description: `${entry.role} · ${statusLabel(entry.status, lang)}${entry.characterName ? ` · ${cleanCharacterName(entry.characterName)}` : ""}`.slice(0, 100) })))] };
}

/** The officer's picks in the "Same person" menus (string selects carry the offt: prefix too). */
export async function handleOfficerSelect(interaction: StringSelectMenuInteraction, deps: OfficerDeps = defaultOfficerDeps): Promise<void> {
  const id = parseOfficerId(interaction.customId);
  if (!id || id.kind !== "raid") return;
  if (!officerAccess(interaction) && !await raidCoreOfficerAccess(interaction, deps, id.kind, id.entityId, id.action)) { await interaction.reply({ content: DENIED.en, flags: MessageFlags.Ephemeral }); return; }
  const guildId = await deps.guildIdFor(interaction);
  const lang = await deps.languageFor(guildId);
  const raid = await deps.db.raid.findFirst({ where: { id: id.entityId, guildId }, select: { id: true, title: true, calendarUnlinked: true } });
  if (!raid) { await reply(interaction, pick(lang, "That raid is not on this server any more.", "Ce raid n'est plus sur ce serveur.")); return; }
  const value = interaction.values[0] ?? "";
  const done = async (content: string) => { await deps.refreshRaid(interaction, guildId, raid.id); await interaction.editReply({ content, components: [] }); };
  switch (id.action) {
    case "same-g": {
      // Step 2: who this character is. Members signed up on this raid first, then nobody else (the point is the double).
      const signups = await deps.db.raidSignup.findMany({ where: { raidId: raid.id, status: { not: "CANCELLED" } }, orderBy: { signedUpAt: "asc" }, take: 25,
        select: { memberId: true, characterName: true, member: { select: { displayName: true } } } });
      if (!signups.length) { await interaction.update({ content: pick(lang, "Nobody is signed up on Discord for this raid yet.", "Personne n'est encore inscrit sur Discord pour ce raid."), components: [] }); return; }
      await interaction.update({
        content: pick(lang, `**${value} 🎮** is which member?`, `**${value} 🎮** est quel membre ?`),
        components: [select(`${officerId("raid", raid.id, "same-m")}:${value}`.slice(0, 100), pick(lang, "Signed-up member", "Membre inscrit"),
          signups.map(row => ({ label: row.member.displayName, value: row.memberId, ...(row.characterName ? { description: row.characterName } : {}) })))]
      });
      return;
    }
    case "same-m": {
      const gameName = interaction.customId.split(":").slice(4).join(":").trim().slice(0, 40);
      const member = await deps.db.member.findFirst({ where: { id: value, guildId }, select: { id: true, displayName: true } });
      if (!gameName || !member) { await reply(interaction, pick(lang, "That member or answer is gone; open Same person again.", "Ce membre ou cette réponse n'existe plus ; rouvre Même personne.")); return; }
      await interaction.deferUpdate();
      const gameKey = samePersonKey(gameName);
      await deps.db.raidSamePerson.upsert({
        where: { guildId_gameKey: { guildId, gameKey } },
        create: { guildId, memberId: member.id, gameKey, gameName, createdBy: interaction.user.id },
        update: { memberId: member.id, gameName, createdBy: interaction.user.id }
      });
      await audit(deps, guildId, interaction.user.id, "RAID_OFFICER", raid.id, { change: "same-person", gameName, memberId: member.id });
      await done(pick(lang, `✅ **${gameName} 🎮** = **${member.displayName}**: shown once on this raid and later ones. Undo with Same person.`,
        `✅ **${gameName} 🎮** = **${member.displayName}** : montré une seule fois sur ce raid et les suivants. Pour annuler : Même personne.`));
      return;
    }
    case "sig-p": {
      // Step 2 of Signups: what to do with the picked player.
      const signup = await deps.db.raidSignup.findFirst({ where: { raidId: raid.id, memberId: value, status: { not: "CANCELLED" } }, select: { memberId: true, role: true, status: true, characterName: true, member: { select: { displayName: true } } } });
      if (!signup) { await interaction.update({ content: pick(lang, "That player is no longer signed up.", "Ce joueur n'est plus inscrit."), components: [] }); return; }
      const sigButton = (action: "sig-out" | "sig-bench" | "sig-up", label: string, style: ButtonStyle, disabled = false) =>
        button(`${officerId("raid", raid.id, action)}:${signup.memberId}`, label, style).setDisabled(disabled);
      await interaction.update({
        content: `**${signup.member.displayName}**${signup.characterName ? ` · ${cleanCharacterName(signup.characterName)}` : ""} · ${signup.role} · ${statusLabel(signup.status, lang)}`,
        components: [row(
          sigButton("sig-up", pick(lang, "Move into the raid", "Faire monter dans le raid"), ButtonStyle.Success, signup.status === "SIGNED_UP"),
          sigButton("sig-bench", pick(lang, "Bench (waitlist)", "Banc (liste d'attente)"), ButtonStyle.Secondary, signup.status === "WAITLISTED"),
          sigButton("sig-out", pick(lang, "Remove from the raid", "Retirer du raid"), ButtonStyle.Danger))]
      });
      return;
    }
    case "same-x": {
      const mark = await deps.db.raidSamePerson.findFirst({ where: { id: value, guildId }, select: { id: true, gameName: true, memberId: true } });
      if (!mark) { await reply(interaction, pick(lang, "Already removed.", "Déjà retiré.")); return; }
      await interaction.deferUpdate();
      await deps.db.raidSamePerson.delete({ where: { id: mark.id } });
      await audit(deps, guildId, interaction.user.id, "RAID_OFFICER", raid.id, { change: "same-person-undo", gameName: mark.gameName, memberId: mark.memberId });
      await done(pick(lang, `↩️ **${mark.gameName} 🎮** is shown on its own again.`, `↩️ **${mark.gameName} 🎮** est de nouveau montré à part.`));
      return;
    }
    default:
      return;
  }
}

async function pingSignedUp(interaction: ButtonInteraction, deps: OfficerDeps, raid: { id: string; title: string; scheduledAt: Date; signupChannelId: string | null }, lang: "en" | "fr"): Promise<number> {
  const rows = await deps.db.raidSignup.findMany({ where: { raidId: raid.id, status: { in: ["SIGNED_UP", "MAYBE", "WAITLISTED"] } }, select: { member: { select: { discordUserId: true } } } });
  const users = [...new Set(rows.map(entry => entry.member.discordUserId))];
  const channel = raid.signupChannelId ? await interaction.client.channels.fetch(raid.signupChannelId).catch(() => null) : null;
  if (!users.length || !channel?.isTextBased() || !("send" in channel)) return 0;
  const head = pick(lang, `🚫 **${raid.title}** (<t:${Math.floor(raid.scheduledAt.getTime() / 1000)}:f>) is cancelled.`, `🚫 **${raid.title}** (<t:${Math.floor(raid.scheduledAt.getTime() / 1000)}:f>) est annulé.`);
  for (let index = 0; index < users.length; index += 40) {
    const chunk = users.slice(index, index + 40);
    await channel.send({ content: `${index === 0 ? `${head}\n` : ""}${chunk.map(user => `<@${user}>`).join(" ")}`, allowedMentions: { users: chunk } });
  }
  return users.length;
}

// The role named, mentioned or identified by an officer in the core form; "none" clears it.
export function resolveRole(value: string, roles: { cache: { values(): Iterable<{ id: string; name: string }> } }): { id: string | null } | null {
  const text = value.trim();
  if (!text || /^(none|aucun|aucune)$/i.test(text)) return { id: null };
  const id = /^<@&(\d+)>$/.exec(text)?.[1] ?? (/^\d{15,22}$/.test(text) ? text : null);
  const all = [...roles.cache.values()];
  const match = id ? all.find(role => role.id === id) : all.find(role => role.name.toLowerCase() === text.replace(/^@/, "").toLowerCase());
  return match ? { id: match.id } : null;
}

export async function handleOfficerModal(interaction: ModalSubmitInteraction, deps: OfficerDeps = defaultOfficerDeps): Promise<void> {
  const id = parseOfficerModalId(interaction.customId);
  if (!id) return;
  if (!officerAccess(interaction) && !await raidCoreOfficerAccess(interaction, deps, id.kind, id.entityId, id.kind === "raid" ? "edit" : "")) { await interaction.reply({ content: DENIED.en, flags: MessageFlags.Ephemeral }); return; }
  const guildId = await deps.guildIdFor(interaction);
  const lang = await deps.languageFor(guildId);
  const missing = pick(lang, "That raid or core is not on this server any more.", "Ce raid ou ce core n'est plus sur ce serveur.");
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const actorId = interaction.user.id;
  try {
    if (id.kind === "raid") {
      const raid = await deps.db.raid.findFirst({ where: { id: id.entityId, guildId } });
      if (!raid) { await interaction.editReply({ content: missing }); return; }
      const timezone = (await guildService.getSettings(guildId))?.timezone ?? "America/Toronto";
      const title = interaction.fields.getTextInputValue("title").trim();
      const timeText = interaction.fields.getTextInputValue("time").trim();
      const sizeText = interaction.fields.getTextInputValue("size").trim();
      const notes = interaction.fields.getTextInputValue("notes").trim();
      // The size left as it was keeps the raid's own seats: Hyjal Summit's 5 healers went back to 4 when only the hour was changed.
      const seats = [raid.tankLimit, raid.healerLimit, raid.dpsLimit];
      const sameSize = seats.every(limit => limit != null) && Number(sizeText) === seats.reduce<number>((sum, limit) => sum + limit!, 0);
      const preset = sizeText && !sameSize ? SIZES.get(Number(sizeText)) : undefined;
      if (sizeText && !sameSize && !preset) throw new Error(pick(lang, "Raid size must be 10, 20, 25, 30 or 40.", "La taille doit être 10, 20, 25, 30 ou 40."));
      // The box as it was filled in changes nothing; an end taken out of it takes the raid's end off.
      const when = timeText && timeText !== typedWhen(whenOf(raid), timezone, lang) ? await askWhen(interaction, { time: timeText }, { zone: timezone, lang, sameDay: raid.scheduledAt,
        expired: pick(lang, "Nothing was changed: the question expired.", "Rien n'a été modifié : la question a expiré."), confirm: pick(lang, "✅ Yes, move the raid", "✅ Oui, déplacer le raid") }) : undefined;
      if (when === null) return;
      const updated = await createRaidService(deps.db).edit(raid.id, guildId, {
        ...(title && title !== raid.title ? { title } : {}),
        ...(when ? { scheduledAt: when.start, plannedEndAt: when.end } : {}),
        ...(notes !== (raid.description ?? "") ? { description: notes || null } : {}),
        ...(preset ? { tankLimit: preset.tankLimit, healerLimit: preset.healerLimit, dpsLimit: preset.dpsLimit } : {})
      });
      await audit(deps, guildId, actorId, "RAID_OFFICER", raid.id, {
        change: "edit", before: { title: raid.title, scheduledAt: raid.scheduledAt.toISOString() },
        after: { title: updated.title, scheduledAt: updated.scheduledAt.toISOString(), ...(preset ? { size: preset.raidSize } : {}) }
      });
      await deps.refreshRaid(interaction, guildId, raid.id);
      await interaction.editReply({ content: `✅ ${pick(lang, "Updated", "Mis à jour")}: **${updated.title}**${when ? ` · ${discordWhen(whenOf(updated), lang)}` : ""}`, components: [] });
      return;
    }
    const core = await deps.db.raidCore.findFirst({ where: { id: id.entityId, guildId } });
    if (!core) { await interaction.editReply({ content: missing }); return; }
    if (id.form === "oneoff") {
      const timezone = (await guildService.getSettings(guildId))?.timezone ?? "America/Toronto";
      const when = await askWhen(interaction, { time: interaction.fields.getTextInputValue("time") }, { zone: timezone, lang,
        expired: pick(lang, "No raid was made: the question expired.", "Aucun raid créé : la question a expiré."), confirm: pick(lang, "✅ Yes, post the raid", "✅ Oui, publier le raid") });
      if (!when) return;
      let raid;
      try {
        raid = await createCoreOneOffRaid(deps.db, guildId, core.id, { scheduledAt: when.start, plannedEndAt: when.end, title: interaction.fields.getTextInputValue("title"), description: interaction.fields.getTextInputValue("notes"), createdBy: actorId });
      } catch (error) {
        if (error instanceof Error && error.message === "ARCHIVED") throw new MemberAnswerError(pick(lang, "This core is archived: unarchive it first.", "Ce core est archivé : désarchive-le d'abord."));
        throw error;
      }
      await audit(deps, guildId, actorId, "CORE_OFFICER", core.id, { change: "one-off-raid", raidId: raid.id, title: raid.title, scheduledAt: raid.scheduledAt.toISOString() });
      // Posted now in the core's signup channel, as the weekly dates editor does.
      const { runDiscordJobs } = await import("../services/discord-jobs.js");
      await runDiscordJobs(interaction.client).catch(() => undefined);
      await interaction.editReply({ components: [], content: `✅ ${pick(lang, "Raid created", "Raid créé")}: **${raid.title}** · ${discordWhen(whenOf(raid), lang)}\n${await privateRaidNote(deps.db, guildId, core.id, lang)}\n-# ${pick(lang, "Core members get priority, as on its weekly raids.", "Les membres du core ont la priorité, comme pour ses raids hebdomadaires.")}` });
      return;
    }
    if (id.form === "minimums") {
      const data = parseMinimums({ level: interaction.fields.getTextInputValue("level"), itemLevel: interaction.fields.getTextInputValue("itemLevel"), enchants: interaction.fields.getTextInputValue("enchants") }, lang);
      await deps.db.raidCore.update({ where: { id: core.id }, data });
      await audit(deps, guildId, actorId, "CORE_OFFICER", core.id, { change: "minimums", before: { applyMinLevel: core.applyMinLevel, applyMinItemLevel: core.applyMinItemLevel, applyNeedEnchants: core.applyNeedEnchants }, after: { ...data } });
      await deps.refreshCore(interaction, guildId, core.id);
      await interaction.editReply({ content: `🎯 **${core.name}** · ${pick(lang, "minimums", "minimums")}: ${minimumsText(data, lang)}\n-# ${pick(lang,
        "Applications below a known minimum are refused with the reason. When the bot cannot check (no gear check from the addon in the last 24 hours), the application goes through and the card shows ❔.",
        "Les candidatures sous un minimum connu sont refusées avec la raison. Si le bot ne peut pas vérifier (pas de vérification d'équipement de l'addon depuis 24 heures), la candidature passe et la carte affiche ❔.")}` });
      return;
    }
    const name = interaction.fields.getTextInputValue("name").trim();
    if (name.length < 2 || name.length > 50) throw new Error(pick(lang, "A core name is 2 to 50 characters.", "Le nom d'un core fait 2 à 50 caractères."));
    if (name !== core.name && await deps.db.raidCore.findFirst({ where: { guildId, id: { not: core.id }, name: { equals: name, mode: "insensitive" } } })) {
      throw new Error(pick(lang, `A core called "${name}" already exists.`, `Un core nommé « ${name} » existe déjà.`));
    }
    const officerText = interaction.fields.getTextInputValue("officer");
    const role = interaction.guild ? resolveRole(officerText, interaction.guild.roles) : { id: null };
    if (!role) throw new Error(pick(lang, "I could not find that role. Use its exact name, a mention or its id, or \"none\".", "Rôle introuvable. Utilise son nom exact, une mention, son id, ou « aucun »."));
    // A loot method typed here ("MS>OS +1") would be a second one next to the setting: it is not kept, and the answer has the button that sets it.
    const typedLoot = interaction.fields.getTextInputValue("loot").trim().slice(0, 300);
    const methodTyped = namesOnlyAMethod(typedLoot);
    const data = {
      name, schedule: interaction.fields.getTextInputValue("schedule").trim().slice(0, 100) || null,
      lootRulesNote: extraLootRules(typedLoot), officerRoleId: role.id
    };
    await deps.db.raidCore.update({ where: { id: core.id }, data });
    await audit(deps, guildId, actorId, "CORE_OFFICER", core.id, {
      change: "edit", before: { name: core.name, schedule: core.schedule, lootRulesNote: core.lootRulesNote, officerRoleId: core.officerRoleId }, after: data
    });
    if (name !== core.name && interaction.guild) {
      const { renameCoreDiscord, coreChannelLanguage } = await import("../services/core-channels.js");
      await renameCoreDiscord(interaction.guild, { ...core, name, officerRoleId: role.id }, await coreChannelLanguage(deps.db, guildId), core.name);
    }
    await deps.refreshCore(interaction, guildId, core.id);
    const shown = data.schedule !== core.schedule && core.weeklySchedule && data.schedule !== core.weeklySchedule ? shownSchedule({ schedule: core.weeklySchedule, weeklySchedule: core.weeklySchedule }, lang) : null;
    await interaction.editReply({
      content: [`✅ ${pick(lang, "Updated", "Mis à jour")}: **${name}**`,
        methodTyped ? pick(lang, `“${typedLoot}” is a loot method, so I did not save it as an extra rule. This core's method is set with the button below.`,
          `« ${typedLoot} » est une méthode de butin, alors je ne l'ai pas gardé comme règle en plus. La méthode de ce core se choisit avec le bouton ci-dessous.`) : "",
        shown ? pick(lang, `The schedule text changed on the card only: raids are still made for ${shown}. Change that with 📅 Raid dates.`,
          `Le texte de l'horaire change sur la carte seulement : les raids sont encore créés pour ${shown}. Ça se change avec 📅 Dates de raid.`) : ""].filter(Boolean).join("\n"),
      ...(methodTyped ? { components: [row(button(officerId("core", core.id, "loot"), pick(lang, "🎲 Loot method", "🎲 Méthode de butin"), ButtonStyle.Primary))] } : {}),
      allowedMentions: { parse: [] }
    });
  } catch (error) {
    await interaction.editReply({ content: `⚠️ ${error instanceof Error ? error.message : pick(lang, "Could not save.", "Enregistrement impossible.")}` });
  }
}

export type { OfficerAction };
