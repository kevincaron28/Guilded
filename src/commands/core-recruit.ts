import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelSelectMenuBuilder, ChannelType, EmbedBuilder, MessageFlags, ModalBuilder, PermissionFlagsBits,
  StringSelectMenuBuilder, TextInputBuilder, TextInputStyle,
  type ButtonInteraction, type ChannelSelectMenuInteraction, type Guild as DiscordGuild, type ModalSubmitInteraction, type StringSelectMenuInteraction
} from "discord.js";
import { prisma } from "../database.js";
import { asLang, type Lang } from "../i18n.js";
import { applyToCoreButtonRow } from "../services/application.js";
import { createAuditService } from "../services/audit.js";
import { recruitLootLine } from "../services/core-loot.js";
import { shownSchedule } from "../services/core-weekly-time.js";
import { cleanLine, defaultDraft, parseRecruitText, recruitText, RECRUIT_FIELD_MAX, RECRUIT_FIELDS, type RecruitDraft, type RecruitField } from "../services/core-recruit-post.js";
import { guildFaction } from "../services/guild-faction.js";
import { applicationChannelFor } from "../services/notify.js";
import { WOW_CHAT_NAMES } from "../services/wow-chat.js";
import { hostedPilot } from "../hosted-pilot.js";
import { recruitState } from "../services/raid-recruit.js";
import { officerAccess } from "./officer-tools.js";
import { recruitScreen } from "./raid-recruit.js";

// "Recruit for a core" on /officer panel: pick a core, fill a short form, read the private preview, pick the
// channel, post. Officers only, checked on every step. Nothing is public, and nobody is pinged, until "Post".
// Ids: opanel:<guild>:recruit[:<step>[:<core>[:<channel>]]] (the panel's prefix keeps them in the panel's own guild).

type Db = typeof prisma;
export type RecruitInteraction = ButtonInteraction | StringSelectMenuInteraction | ChannelSelectMenuInteraction | ModalSubmitInteraction;
export interface RecruitDeps { db: Db; faction(guildId: string): Promise<string | null> }
const defaultDeps: RecruitDeps = { db: prisma, faction: (guildId) => guildFaction(prisma, guildId) };

// (27 Dec 2026) A core with upcoming raids first asks what to recruit for: "new" members (the form) or one "raid" (commands/raid-recruit.ts);
// "stop" deletes the core's recruiting post.
type Step = "core" | "form" | "edit" | "channel" | "post" | "cancel" | "new" | "raid" | "stop";
export const recruitId = (guildId: string, step?: Step, coreId?: string, channelId?: string) =>
  ["opanel", guildId, "recruit", step, coreId, channelId].filter(Boolean).join(":");

const CORE_SELECT = { id: true, name: true, schedule: true, raidSize: true, weeklySchedule: true, lootMode: true, reservesPerPlayer: true, lootRulesNote: true, applicationChannelId: true, archivedAt: true, recruitPostChannelId: true, recruitPostMessageId: true } as const;
const SETTINGS_SELECT = { language: true, lootMode: true, timezone: true, notifyChannelId: true, inviteChannelId: true, wowChatChannelId: true, applicationChannelId: true, logChannelId: true } as const;
type Settings = { language: string | null; lootMode?: string | null; timezone?: string | null } & Record<"notifyChannelId" | "inviteChannelId" | "wowChatChannelId" | "applicationChannelId" | "logChannelId", string | null>;
type Core = { id: string; name: string; schedule: string | null; raidSize: number | null; weeklySchedule?: string | null; lootMode: string | null; reservesPerPlayer?: number | null; lootRulesNote: string | null; applicationChannelId: string | null; archivedAt: Date | null; recruitPostChannelId: string | null; recruitPostMessageId: string | null };

const allows = (id: string) => hostedPilot.allows(id);
const pick = (lang: Lang, en: string, fr: string) => (lang === "fr" ? fr : en);
const answer = (interaction: RecruitInteraction, content: string) => interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });

// Where to ask questions: the WoW chat an officer chose, else a channel named like a guild chat, then like a WoW chat.
function chatChannel(guild: DiscordGuild, settings: Settings | null): string | null {
  if (settings?.wowChatChannelId) return settings.wowChatChannelId;
  const names = [...WOW_CHAT_NAMES.filter((name) => name.includes("guild")), ...WOW_CHAT_NAMES];
  for (const name of names) {
    const found = guild.channels.cache.find((channel) => channel.type === ChannelType.GuildText && channel.name.endsWith(name));
    if (found) return found.id;
  }
  return null;
}

const LABELS: Record<RecruitField, [en: string, fr: string]> = {
  intro: ["Introduction", "Présentation"], goal: ["Goal", "Objectif"], schedule: ["Raid days and times", "Jours et heures de raid"],
  needs: ["Roles and classes needed", "Rôles et classes recherchés"], expect: ["What you expect from players", "Ce qu'on attend des joueurs"]
};
const PLACEHOLDERS: Partial<Record<RecruitField, [en: string, fr: string]>> = {
  schedule: ["Tue and Thu, 8 to 11 pm", "Mardi et jeudi, 20 h à 23 h, heure du Québec"],
  needs: ["1 tank, 2 healers, any DPS", "1 tank, 2 heals, DPS toutes classes"]
};

export function recruitModal(guildId: string, core: { id: string; name: string }, draft: RecruitDraft, lang: Lang): ModalBuilder {
  const index = lang === "fr" ? 1 : 0;
  return new ModalBuilder().setCustomId(recruitId(guildId, "form", core.id)).setTitle(pick(lang, `Recruit for ${core.name}`, `Recruter pour ${core.name}`).slice(0, 45))
    .addComponents(RECRUIT_FIELDS.map((name) => {
      const input = new TextInputBuilder().setCustomId(name).setLabel(LABELS[name][index]).setMaxLength(RECRUIT_FIELD_MAX[name])
        .setStyle(name === "schedule" || name === "needs" ? TextInputStyle.Short : TextInputStyle.Paragraph)
        .setRequired(name === "intro" || name === "schedule" || name === "needs");
      const placeholder = PLACEHOLDERS[name]?.[index];
      if (placeholder) input.setPlaceholder(placeholder);
      if (draft[name]) input.setValue(draft[name]);
      return new ActionRowBuilder<TextInputBuilder>().addComponents(input);
    }));
}

// The preview: the post's exact text, and a private note under it (where it goes, where applications land).
function preview(guildId: string, core: Core, content: string, channelId: string | null, settings: Settings | null, lang: Lang) {
  const target = applicationChannelFor(core.applicationChannelId, settings);
  const note = [
    pick(lang, "**Preview, only you see this.** Nothing is posted yet.", "**Aperçu, visible par toi seulement.** Rien n'est encore publié."),
    channelId ? pick(lang, `Will be posted in <#${channelId}>: everyone who can read that channel sees it, the core's name included. Nobody is pinged.`,
      `Sera publié dans <#${channelId}> : tous ceux qui lisent ce salon le voient, avec le nom du core. Personne n'est mentionné.`)
      : pick(lang, "Pick the channel to post it in.", "Choisis le salon où le publier."),
    target ? pick(lang, `Applications will arrive in <#${target}>.`, `Les candidatures arriveront dans <#${target}>.`)
      : pick(lang, "⚠️ No applications channel or officer log is set: nobody would see the applications.", "⚠️ Aucun salon de candidatures ni journal des officiers : personne ne verrait les candidatures.")
  ].join("\n");
  const channels = new ChannelSelectMenuBuilder().setCustomId(recruitId(guildId, "channel", core.id)).setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setPlaceholder(pick(lang, "Channel to post in", "Salon où publier"));
  if (channelId) channels.setDefaultChannels(channelId);
  return {
    content, embeds: [new EmbedBuilder().setColor(0xd4af37).setDescription(note)], allowedMentions: { parse: [] as never[] },
    components: [
      new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(channels),
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(recruitId(guildId, "post", core.id, channelId ?? "none")).setLabel(pick(lang, "Post", "Publier")).setStyle(ButtonStyle.Success).setDisabled(!channelId),
        new ButtonBuilder().setCustomId(recruitId(guildId, "edit", core.id)).setLabel(pick(lang, "Edit", "Modifier")).setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(recruitId(guildId, "cancel", core.id)).setLabel(pick(lang, "Cancel", "Annuler")).setStyle(ButtonStyle.Secondary))
    ]
  };
}

const stopButton = (guildId: string, coreId: string, lang: Lang) =>
  new ButtonBuilder().setCustomId(recruitId(guildId, "stop", coreId)).setLabel(pick(lang, "Stop recruiting", "Arrêter le recrutement")).setStyle(ButtonStyle.Danger);

function choiceScreen(guildId: string, core: Core, raids: { id: string; title: string; scheduledAt: Date; recruitingAt: Date | null }[], timeZone: string, lang: Lang) {
  const posted = core.recruitPostChannelId && core.recruitPostMessageId;
  const lines = [pick(lang, `📣 **${core.name}**: what are you recruiting for?`, `📣 **${core.name}** : tu recrutes pour quoi ?`),
    pick(lang, "• **New members:** a post with an Apply button. You pick the channel after a preview.", "• **Nouveaux membres :** un message avec un bouton pour postuler. Tu choisis le salon après un aperçu."),
    ...(raids.length ? [pick(lang, "• **One raid:** opens that raid's sign-ups outside the core. You choose who sees it on the next screen.", "• **Un raid :** ouvre les inscriptions de ce raid hors du core. Tu choisis qui le voit à l'écran suivant.")] : []),
    ...(posted ? [pick(lang, `A recruiting post is up now in <#${core.recruitPostChannelId}>.`, `Un message de recrutement est en ligne dans <#${core.recruitPostChannelId}>.`)] : []),
    pick(lang, "Nothing is posted yet.", "Rien n'est encore publié.")];
  const when = (date: Date) => date.toLocaleString(lang === "fr" ? "fr-CA" : "en-CA", { timeZone, weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  return {
    content: lines.join("\n"), embeds: [], allowedMentions: { parse: [] as never[] },
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(recruitId(guildId, "new", core.id)).setLabel(pick(lang, "New members", "Nouveaux membres")).setStyle(ButtonStyle.Primary),
        ...(posted ? [stopButton(guildId, core.id, lang)] : [])),
      ...(raids.length ? [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(recruitId(guildId, "raid", core.id))
        .setPlaceholder(pick(lang, "One raid", "Un raid"))
        .addOptions(raids.map((raid) => ({ label: raid.title.slice(0, 100), value: raid.id,
          description: `${when(raid.scheduledAt)} · ${raid.recruitingAt ? pick(lang, "recruiting", "recrutement ouvert") : pick(lang, "core only", "core seulement")}`.slice(0, 100) }))))] : [])
    ]
  };
}

/** True when the core's recruiting post is gone (deleted now, or already deleted by hand). */
async function deleteRecruitPost(guild: DiscordGuild, core: Pick<Core, "recruitPostChannelId" | "recruitPostMessageId">): Promise<boolean> {
  if (!core.recruitPostChannelId || !core.recruitPostMessageId) return true;
  const gone = (error: unknown) => [10003, 10008].includes((error as { code?: number }).code ?? 0);
  try {
    const channel = await guild.channels.fetch(core.recruitPostChannelId);
    if (channel?.isTextBased()) await channel.messages.delete(core.recruitPostMessageId);
    return true;
  } catch (error) {
    return gone(error);
  }
}

// The ids on the message the form was opened from: a step of this tool (the "which core" menu or a preview) or the panel itself.
function sourceIds(interaction: RecruitInteraction): string[] {
  const rows = (interaction.message?.components ?? []) as unknown as { components?: { customId?: string | null }[] }[];
  return rows.flatMap((row) => row.components ?? []).map((part) => part.customId ?? "");
}

export async function handleCoreRecruit(interaction: RecruitInteraction, deps: RecruitDeps = defaultDeps): Promise<void> {
  const [, guildId = "", , step, coreId = "", channelId = ""] = interaction.customId.split(":");
  if (!interaction.guild || !officerAccess(interaction)) {
    await answer(interaction, "Only Officers and Guild Masters can use these tools. / Réservé aux officiers et au maître de guilde.");
    return;
  }
  const { db } = deps;
  const guild = await db.guild.findFirst({ where: { id: guildId, discordId: interaction.guild.id }, select: { id: true, name: true, settings: { select: SETTINGS_SELECT } } });
  if (!guild) throw new Error("That in-game guild is not available in this Discord server.");
  const settings: Settings | null = guild.settings;
  const lang = asLang(settings?.language);
  const forPost = (core: Core) => ({ ...core, schedule: shownSchedule(core, lang), loot: recruitLootLine(core, settings?.lootMode, lang) });
  const openForm = async (from: ButtonInteraction | StringSelectMenuInteraction, core: Core) => {
    const faction = await deps.faction(guildId).catch(() => null);
    await from.showModal(recruitModal(guildId, core, defaultDraft(forPost(core), guild.name, faction, lang), lang));
  };

  // What to recruit for: only asked when there is a choice (an upcoming raid, or a post already up).
  const openCore = async (from: ButtonInteraction | StringSelectMenuInteraction, core: Core) => {
    const raids = await db.raid.findMany({ where: { guildId, coreId: core.id, isTest: false, status: "PLANNED", scheduledAt: { gt: new Date() } }, orderBy: { scheduledAt: "asc" }, take: 25,
      select: { id: true, title: true, scheduledAt: true, recruitingAt: true } });
    const posted = !!(core.recruitPostChannelId && core.recruitPostMessageId);
    if (!raids.length && !posted) { await openForm(from, core); return; }
    const screen = choiceScreen(guildId, core, raids, settings?.timezone ?? "America/Toronto", lang);
    if (from.isStringSelectMenu()) await from.update(screen);
    else await from.reply({ ...screen, flags: MessageFlags.Ephemeral });
  };

  if (!step) {
    if (!interaction.isButton()) return;
    const cores = await db.raidCore.findMany({ where: { guildId, archivedAt: null }, select: CORE_SELECT, orderBy: { name: "asc" }, take: 25 });
    if (!cores.length) { await answer(interaction, pick(lang, "There is no active raid core yet: make one with `/core setup`.", "Aucun core de raid actif : crée-en un avec `/core setup`.")); return; }
    if (cores.length === 1) { await openCore(interaction, cores[0]!); return; }
    const menu = new StringSelectMenuBuilder().setCustomId(recruitId(guildId, "core")).setPlaceholder(pick(lang, "Which core is recruiting?", "Quel core recrute ?"))
      .addOptions(cores.map((core) => ({ label: core.name.slice(0, 100), value: core.id })));
    await interaction.reply({ content: pick(lang, "Which core is ready to recruit?", "Quel core est prêt à recruter ?"), flags: MessageFlags.Ephemeral,
      components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)] });
    return;
  }
  if (step === "cancel" && interaction.isButton()) {
    await interaction.update({ content: pick(lang, "Cancelled: nothing was posted.", "Annulé : rien n'a été publié."), embeds: [], components: [] });
    return;
  }

  const wanted = step === "core" && interaction.isStringSelectMenu() ? interaction.values[0] ?? "" : coreId;
  const core = await db.raidCore.findFirst({ where: { id: wanted, guildId }, select: CORE_SELECT });
  if (!core || core.archivedAt) { await answer(interaction, pick(lang, "That core is archived or gone: nothing was posted.", "Ce core est archivé ou n'existe plus : rien n'a été publié.")); return; }

  if (step === "core" && interaction.isStringSelectMenu()) { await openCore(interaction, core); return; }
  if (step === "new" && interaction.isButton()) { await openForm(interaction, core); return; }
  if (step === "raid" && interaction.isStringSelectMenu()) {
    const state = await recruitState(db, guildId, interaction.values[0] ?? "", allows);
    if (!state || state.raid.coreId !== core.id) { await answer(interaction, pick(lang, "That raid is gone.", "Ce raid n'existe plus.")); return; }
    await interaction.update(recruitScreen(state, lang));
    return;
  }
  if (step === "stop" && interaction.isButton()) {
    await interaction.deferUpdate();
    const removed = await deleteRecruitPost(interaction.guild, core);
    if (!removed) {
      await interaction.followUp({ content: pick(lang, `⚠️ I could not delete the post in <#${core.recruitPostChannelId}>: delete it there yourself.`, `⚠️ Je n'ai pas pu supprimer le message dans <#${core.recruitPostChannelId}> : supprime-le là-bas.`), flags: MessageFlags.Ephemeral });
      return;
    }
    await db.raidCore.update({ where: { id: core.id }, data: { recruitPostChannelId: null, recruitPostMessageId: null } });
    await createAuditService(db).record({ guildId, actorId: interaction.user.id, action: "CORE_OFFICER", entityId: core.id, metadata: { change: "recruit-post-removed", name: core.name } });
    await interaction.editReply({ content: pick(lang, `✅ **${core.name}** stopped recruiting: its post is deleted.`, `✅ **${core.name}** ne recrute plus : son message est supprimé.`), embeds: [], components: [] });
    return;
  }
  if (interaction.isModalSubmit()) {
    const typed = (name: RecruitField) => cleanLine(interaction.fields.getTextInputValue(name), RECRUIT_FIELD_MAX[name]);
    const draft: RecruitDraft = { intro: typed("intro"), goal: typed("goal"), schedule: typed("schedule"), needs: typed("needs"), expect: typed("expect") };
    if (!draft.intro || !draft.schedule || !draft.needs) {
      await answer(interaction, pick(lang, "The introduction, the schedule and the roles needed can't be blank.", "La présentation, l'horaire et les rôles recherchés ne peuvent pas être vides."));
      return;
    }
    const content = recruitText(forPost(core), draft, { inviteChannelId: settings?.inviteChannelId ?? null, chatChannelId: chatChannel(interaction.guild, settings) }, lang);
    const ids = sourceIds(interaction);
    // "Edit" keeps the channel already picked (read back from the preview's own Post button).
    const kept = ids.find((id) => id.includes(":recruit:post:"))?.split(":")[5];
    const payload = preview(guildId, core, content, kept && kept !== "none" ? kept : settings?.notifyChannelId ?? null, settings, lang);
    // Opened from this tool's own private message: that message becomes the preview. Opened from the panel: the panel stays.
    if (interaction.isFromMessage() && ids.some((id) => id.includes(":recruit:"))) await interaction.update(payload);
    else await interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
    return;
  }
  const content = interaction.message.content;
  if (step === "edit" && interaction.isButton()) {
    await interaction.showModal(recruitModal(guildId, core, parseRecruitText(content, lang) ?? defaultDraft(forPost(core), guild.name, null, lang), lang));
    return;
  }
  if (step === "channel" && interaction.isChannelSelectMenu()) {
    await interaction.update(preview(guildId, core, content, interaction.values[0] ?? null, settings, lang));
    return;
  }
  if (step !== "post" || !interaction.isButton()) return;

  await interaction.deferUpdate();
  const failed = (why: string) => interaction.followUp({ content: `⚠️ ${why}`, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  const channel = await interaction.guild.channels.fetch(channelId).catch(() => null);
  const me = interaction.guild.members.me;
  if (!channel?.isTextBased() || !me || !channel.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
    await failed(pick(lang, "I can't post in that channel: pick another one.", "Je ne peux pas écrire dans ce salon : choisis-en un autre."));
    return;
  }
  // The nonce is the preview's own id: a double click posts once.
  const posted = await channel.send({ content, components: [applyToCoreButtonRow(core, lang)], allowedMentions: { parse: [] }, nonce: interaction.message.id, enforceNonce: true }).catch(() => null);
  if (!posted) { await failed(pick(lang, "Discord refused the post. Check the channel, then try again.", "Discord a refusé le message. Vérifie le salon, puis réessaie.")); return; }
  // One recruiting post per core: a new one replaces the old one, so "Stop recruiting" always takes down everything.
  if (core.recruitPostMessageId && core.recruitPostMessageId !== posted.id) await deleteRecruitPost(interaction.guild, core);
  await db.raidCore.update({ where: { id: core.id }, data: { recruitPostChannelId: channelId, recruitPostMessageId: posted.id } });
  await createAuditService(db).record({ guildId, actorId: interaction.user.id, action: "CORE_OFFICER", entityId: core.id,
    metadata: { change: "recruit-post", name: core.name, channelId, messageId: posted.id } });
  await interaction.editReply({ content: pick(lang, `✅ Posted: ${posted.url}\nWhen **${core.name}** is full, press **Stop recruiting**: the post is deleted.`,
    `✅ Publié : ${posted.url}\nQuand **${core.name}** est complet, appuie sur **Arrêter le recrutement** : le message est supprimé.`), embeds: [],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(stopButton(guildId, core.id, lang))] });
}
