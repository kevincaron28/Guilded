import {
  ActionRowBuilder, LabelBuilder, MessageFlags, ModalBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle,
  type Guild as DiscordGuild, type ButtonInteraction, type ModalSubmitInteraction, type StringSelectMenuInteraction
} from "discord.js";
import type { GuildSettings } from "../generated/prisma/client.js";
import { prisma } from "../database.js";
import { asLang, t, type Lang } from "../i18n.js";
import { isCoreOfficer } from "../permissions.js";
import { createAuditService } from "../services/audit.js";
import { corePrivateChannel } from "../services/core-privacy.js";
import { createCoreOneOffRaid } from "../services/core-weekly-raids.js";
import { FINDER_RAID_PREFIX } from "../services/dungeon-guide.js";
import { MemberAnswerError } from "../services/member-answer.js";
import { DEFAULT_OPEN_RAID_LOOT, OPEN_RAID_LOOT, isOpenRaidLoot, lootLabel } from "../services/open-raid.js";
import { raidPresetLabel, raidPresetsForEdition } from "../services/raid-presets.js";
import { privateRaidNote } from "../services/raid-recruit.js";
import { nextDays, readStartTime, zonedTime } from "../services/raid-time.js";
import { createRaidService } from "../services/raid.js";
import { guildService, requireGuildContext } from "./context.js";
import { checkCoreAccess, hasCurrentPermission } from "./core-access.js";
import { askMorningOrEvening } from "./morning-evening.js";
import { openRaidRefusal } from "./raid-open.js";
import { openRaidPostNote, syncSignupEmbed } from "./raid.js";

// Raids from the group finder (Kevin, 31 December 2026: "should we have the option to create an open raid or even a core raid from the
// research de group channel", "make open raids available for members also to create"). The finder's menu gets "Raid":
//   * a member goes straight to the form and posts an open raid (services/open-raid.ts) in the raid signup channel, for everyone;
//   * a Raid Leader, or an officer of a core, first says who it is for: everyone, or one of the cores they run. A core's raid is made
//     by createCoreOneOffRaid and stays private (services/core-privacy.ts): only an officer's Recruit ever shows it outside the core.
// The same rules as /raid open apply (openRaidRefusal), and every step checks the clicker's roles again.

/** The finder menu's value for raids. Not a FinderActivity: a raid is never stored as a dungeon group. */
export const FINDER_RAID = "RAID";
const FOR_ID = `${FINDER_RAID_PREFIX}for`;
const FORM_ID = `${FINDER_RAID_PREFIX}:`;
const OPEN = "open";
export const FINDER_RAID_DAYS = 14;
const pick = (lang: Lang, en: string, fr: string) => (lang === "fr" ? fr : en);
const zoneOf = (settings: Pick<GuildSettings, "timezone"> | null) => settings?.timezone ?? "America/Toronto";

type Click = ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction;
type Settings = Pick<GuildSettings, "openRaidsLeadersOnly" | "raidSignupChannelId" | "coreChannelId" | "notifyChannelId" | "wowChatChannelId" | "timezone"> | null;
const CORE_SELECT = { id: true, name: true, officerRoleId: true, raidSize: true, tankLimit: true, healerLimit: true, dpsLimit: true, signupChannelId: true, chatChannelId: true } as const;

/** The cores this person may plan a raid for: every one for Raid Leaders and above, else those whose officer role they hold. */
async function coresOf(interaction: Click, guildId: string) {
  const cores = await prisma.raidCore.findMany({ where: { guildId, archivedAt: null }, orderBy: { name: "asc" }, select: CORE_SELECT });
  return hasCurrentPermission(interaction, "raidLeader") ? cores : cores.filter(core => isCoreOfficer(interaction.member as { roles: string[] } | null, core));
}
const mayPostOpen = (interaction: Click, settings: Settings) => hasCurrentPermission(interaction, "raidLeader") || !settings?.openRaidsLeadersOnly;

/** The "Raid" line of the finder's menu, or null when this person could not post any raid here. */
export async function finderRaidChoice(interaction: ButtonInteraction, guildId: string, settings: Settings, lang: Lang) {
  const line = (description: string) => ({ label: "Raid", value: FINDER_RAID, emoji: "🐉", description });
  if (await coresOf(interaction, guildId).then(cores => cores.length > 0)) return line(pick(lang, "Open to everyone, or for a raid core", "Ouvert à tous, ou pour un raid core"));
  // Raid Leaders see it without a signup channel too: the next step tells them how to set one.
  return hasCurrentPermission(interaction, "raidLeader") || (mayPostOpen(interaction, settings) && settings?.raidSignupChannelId)
    ? line(pick(lang, "10 to 40 players, open to everyone", "10 à 40 joueurs, ouvert à tous")) : null;
}

const noChannelText = (lang: Lang) => pick(lang,
  "This server has no raid signup channel yet, so nobody would see the raid. An officer picks one with `/config channel`, or presses **Create missing channels** in `/setup start`.",
  "Ce serveur n'a pas encore de salon d'inscription aux raids, donc personne ne verrait le raid. Un officier en choisit un avec `/config channel`, ou appuie sur **Créer les salons manquants** dans `/setup start`.");

/** Why an open raid can't be posted here by this person, or null. */
async function openProblem(interaction: Click, guildId: string, settings: Settings, lang: Lang): Promise<string | null> {
  return await openRaidRefusal(guildId, interaction.user.id, hasCurrentPermission(interaction, "raidLeader"), settings, lang)
    ?? (settings?.raidSignupChannelId ? null : noChannelText(lang));
}

/** "Raid" picked in the finder's menu: the form for a member, "who is it for?" for whoever runs a core. */
export async function openFinderRaid(interaction: StringSelectMenuInteraction, guildId: string, settings: Settings, lang: Lang): Promise<void> {
  const cores = await coresOf(interaction, guildId);
  if (!cores.length) {
    const problem = await openProblem(interaction, guildId, settings, lang);
    if (problem) await interaction.reply({ content: problem, flags: MessageFlags.Ephemeral });
    else await interaction.showModal(raidForm(lang, settings));
    return;
  }
  const channelName = (id: string | null | undefined) => { const name = id ? interaction.guild?.channels.cache.get(id)?.name : null; return name ? ` #${name}` : null; };
  const publicName = channelName(settings?.raidSignupChannelId);
  const options = [
    ...(mayPostOpen(interaction, settings) ? [{ label: pick(lang, "Open raid", "Raid ouvert"), value: OPEN, emoji: "🌍",
      description: pick(lang, `Everyone can sign up, in${publicName ?? " the raid signup channel"}`, `Tout le monde peut s'inscrire, dans${publicName ?? " le salon d'inscription aux raids"}`).slice(0, 100) }] : []),
    ...cores.slice(0, 24).map(core => {
      const home = corePrivateChannel(core, settings);
      return { label: core.name.slice(0, 100), value: core.id, emoji: "🔒", description: (home
        ? pick(lang, `Core raid: only this core sees it, in${channelName(home) ?? " its own channel"}`, `Raid de core : seul ce core le voit, dans${channelName(home) ?? " son salon"}`)
        : pick(lang, "Core raid: this core has no channel of its own, so nothing is posted", "Raid de core : ce core n'a pas de salon à lui, donc rien n'est publié")).slice(0, 100) };
    })
  ];
  await interaction.update({ content: pick(lang, "Who is this raid for?", "Pour qui est ce raid ?"), components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder().setCustomId(FOR_ID).setPlaceholder(pick(lang, "Everyone, or one raid core", "Tout le monde, ou un raid core")).addOptions(options))] });
}

/** Everyone or a core picked: the form. */
export async function handleFinderRaidSelect(interaction: StringSelectMenuInteraction): Promise<void> {
  if (interaction.customId !== FOR_ID || !interaction.guild) return;
  const guild = await guildService.ensureGuild(interaction.guild.id, interaction.guild.name);
  const settings = await guildService.getSettings(guild.id);
  const lang = asLang(settings?.language);
  const target = interaction.values[0] ?? OPEN;
  if (target === OPEN) {
    const problem = await openProblem(interaction, guild.id, settings, lang);
    if (problem) await interaction.reply({ content: problem, flags: MessageFlags.Ephemeral });
    else await interaction.showModal(raidForm(lang, settings));
    return;
  }
  const core = await prisma.raidCore.findFirst({ where: { id: target, guildId: guild.id, archivedAt: null }, select: CORE_SELECT });
  if (!core) { await interaction.reply({ content: coreGone(lang), flags: MessageFlags.Ephemeral }); return; }
  if (!await checkCoreAccess(interaction, core)) return;
  await interaction.showModal(raidForm(lang, settings, core));
}
const coreGone = (lang: Lang) => pick(lang, "That raid core is not on this server any more.", "Ce raid core n'est plus sur ce serveur.");

const sizeName = (preset: { id: string; name: string; raidSize: number }, lang: Lang) =>
  preset.id.startsWith("group") ? pick(lang, `${preset.raidSize} players`, `${preset.raidSize} joueurs`) : raidPresetLabel(preset);

/** The form: the raid, the day, the time and a note; an open raid also has its loot (the default is already picked). */
export function raidForm(lang: Lang, settings: Settings, core?: { id: string; name: string; raidSize: number | null; tankLimit: number | null; healerLimit: number | null; dpsLimit: number | null }, now = new Date()): ModalBuilder {
  const presets = raidPresetsForEdition();
  const usual = core?.raidSize ? presets.find(preset => preset.raidSize === core.raidSize) : undefined;
  // A raid of the core's own size shows the core's seats, which createCoreOneOffRaid keeps.
  const seats = (preset: (typeof presets)[number]) => core && preset.raidSize === core.raidSize && core.tankLimit != null && core.healerLimit != null && core.dpsLimit != null ? core : preset;
  const raids = new StringSelectMenuBuilder().setCustomId("raid").setPlaceholder(pick(lang, "Pick the raid", "Choisis le raid")).setRequired(true)
    .addOptions(presets.slice(0, 25).map(preset => ({ label: sizeName(preset, lang), value: preset.id, default: preset.id === usual?.id,
      description: `${seats(preset).tankLimit} tanks, ${seats(preset).healerLimit} ${pick(lang, "healers", "heals")}, ${seats(preset).dpsLimit} DPS` })));
  const days = new StringSelectMenuBuilder().setCustomId("day").setPlaceholder(pick(lang, "Pick the day", "Choisis le jour")).setRequired(true)
    .addOptions(nextDays(zoneOf(settings), FINDER_RAID_DAYS, lang, now));
  const time = new TextInputBuilder().setCustomId("time").setPlaceholder(pick(lang, "e.g. 7 pm", "ex. 19h")).setStyle(TextInputStyle.Short).setMaxLength(12).setRequired(true);
  const note = new TextInputBuilder().setCustomId("note").setPlaceholder(pick(lang, "e.g. alts welcome, first bosses only", "ex. rerolls bienvenus, premiers boss seulement")).setStyle(TextInputStyle.Short).setMaxLength(200).setRequired(false);
  const loot = new StringSelectMenuBuilder().setCustomId("loot").setRequired(true)
    .addOptions(OPEN_RAID_LOOT.map(method => ({ label: lootLabel(lang, method)!.slice(0, 100), value: method, default: method === DEFAULT_OPEN_RAID_LOOT })));
  return new ModalBuilder().setCustomId(`${FORM_ID}${core?.id ?? OPEN}`)
    .setTitle((core ? `🔒 ${pick(lang, "Core raid", "Raid de core")} · ${core.name}` : `🌍 ${pick(lang, "Open raid", "Raid ouvert")}`).slice(0, 45))
    .addLabelComponents(
      new LabelBuilder().setLabel("Raid").setDescription(pick(lang, "Sets the number of tanks, healers and DPS", "Fixe le nombre de tanks, heals et DPS")).setStringSelectMenuComponent(raids),
      new LabelBuilder().setLabel(pick(lang, "Day", "Jour")).setStringSelectMenuComponent(days),
      new LabelBuilder().setLabel(pick(lang, "Start time", "Heure de début")).setDescription(pick(lang, `Server time (${zoneOf(settings)})`, `Heure du serveur (${zoneOf(settings)})`).slice(0, 100)).setTextInputComponent(time),
      ...(core ? [] : [new LabelBuilder().setLabel(pick(lang, "Loot", "Butin")).setStringSelectMenuComponent(loot)]),
      new LabelBuilder().setLabel(pick(lang, "Note (optional)", "Note (facultatif)")).setTextInputComponent(note));
}

/** The raid's start from the form, asking morning or evening for a bare "7:00". Null: the question was left unanswered. */
async function startOf(interaction: ModalSubmitInteraction, day: string, typed: string, zone: string, lang: Lang): Promise<Date | null> {
  const clock = readStartTime(typed);
  const date = day.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!clock || !date) throw new MemberAnswerError(pick(lang, `I could not read "${typed}" as a time. Try 7 pm or 19:00, then press **Post a group** again.`,
    `Je n'ai pas compris l'heure « ${typed} ». Essaie 19h ou 19h30, puis appuie encore sur **Créer un groupe**.`));
  const typedStart = zonedTime(Number(date[1]), Number(date[2]), Number(date[3]), clock.hour, clock.minute, zone);
  const start = clock.unclear ? await askMorningOrEvening(interaction, typedStart, zone, lang) : typedStart;
  if (!start) return null;
  if (start.getTime() <= Date.now()) throw new MemberAnswerError(pick(lang, "That time has already passed. Pick a later one: press **Post a group** again.", "Cette heure est déjà passée. Choisis-en une autre : appuie encore sur **Créer un groupe**."));
  return start;
}

/** The form sent: posts the open raid, or plans the core's private one. */
export async function handleFinderRaidModal(interaction: ModalSubmitInteraction): Promise<void> {
  if (!interaction.customId.startsWith(FORM_ID) || !interaction.guild) return;
  const target = interaction.customId.slice(FORM_ID.length);
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const guild = await guildService.ensureGuild(interaction.guild.id, interaction.guild.name);
  const settings = await guildService.getSettings(guild.id);
  const lang = asLang(settings?.language);
  const chosen = (id: string) => interaction.fields.fields.has(id) ? interaction.fields.getStringSelectValues(id)[0] ?? "" : "";
  const preset = raidPresetsForEdition().find(row => row.id === chosen("raid"));
  if (!preset) throw new MemberAnswerError(pick(lang, "Pick a raid from the list.", "Choisis un raid dans la liste."));
  const note = interaction.fields.getTextInputValue("note").replace(/\s+/g, " ").trim();
  // Refused before the morning-or-evening question; the roles are read from this very form, never from the first click.
  const problem = target === OPEN ? await openProblem(interaction, guild.id, settings, lang) : null;
  if (problem) { await interaction.editReply({ content: problem }); return; }
  const core = target === OPEN ? null : await prisma.raidCore.findFirst({ where: { id: target, guildId: guild.id, archivedAt: null }, select: CORE_SELECT });
  if (target !== OPEN && !core) { await interaction.editReply({ content: coreGone(lang) }); return; }
  if (core && !await checkCoreAccess(interaction, core)) return;
  const scheduledAt = await startOf(interaction, chosen("day"), interaction.fields.getTextInputValue("time"), zoneOf(settings), lang);
  if (!scheduledAt) { await interaction.editReply({ content: pick(lang, "No raid was posted: the question expired.", "Aucun raid publié : la question a expiré."), components: [] }); return; }
  const input = { guildId: guild.id, preset, scheduledAt, note, lang };
  const content = core ? await planCoreRaid(interaction, interaction.guild, core, input) : await postOpenRaid(interaction, interaction.guild, chosen("loot"), input);
  await interaction.editReply({ content, components: [] });
}

interface RaidInput { guildId: string; preset: { id: string; name: string; raidSize: number }; scheduledAt: Date; note: string; lang: Lang }
const whenText = (date: Date) => { const at = Math.floor(date.getTime() / 1000); return `<t:${at}:F> (<t:${at}:R>)`; };
const raidName = (preset: RaidInput["preset"], lang: Lang) => preset.id.startsWith("group") ? pick(lang, `${preset.raidSize}-player raid`, `Raid à ${preset.raidSize} joueurs`) : preset.name;

async function postOpenRaid(interaction: ModalSubmitInteraction, discordGuild: DiscordGuild, loot: string, input: RaidInput): Promise<string> {
  const { guildId, lang, scheduledAt } = input;
  // As /raid open: on a server with several in-game guilds, only that guild's members.
  const context = await requireGuildContext(interaction);
  if (!context) return pick(lang, "This only works inside the server.", "Ça ne marche que dans le serveur.");
  const title = raidName(input.preset, lang);
  // Two quick presses of Submit, or the same form sent twice, never post the raid twice.
  if (await prisma.raid.findFirst({ where: { guildId, open: true, createdBy: interaction.user.id, scheduledAt, title, status: "PLANNED", isTest: false }, select: { id: true } })) {
    throw new MemberAnswerError(pick(lang, "You already posted this raid for that time.", "Tu as déjà publié ce raid à cette heure."));
  }
  const raid = await createRaidService(prisma).create({
    guildId, title, scheduledAt, createdBy: interaction.user.id, open: true, preset: input.preset.id, leaderMemberId: context.memberId,
    lootMethod: isOpenRaidLoot(loot) ? loot : DEFAULT_OPEN_RAID_LOOT, ...(isOpenRaidLoot(loot) ? {} : { lootDefault: true }), ...(input.note ? { description: input.note } : {})
  });
  await syncSignupEmbed(discordGuild, guildId, raid.id);
  const settings = await guildService.getSettings(guildId);
  return [`✅ **${raid.title}** · ${whenText(raid.scheduledAt)}`, await openRaidPostNote(discordGuild, raid.id, settings?.raidSignupChannelId, lang),
    pick(lang, "You lead it: pick your role on the post like everyone else. To edit or cancel it, press **👑 Lead** there.",
      "C'est toi qui le mènes : choisis ton rôle sur le message, comme tout le monde. Pour le modifier ou l'annuler, appuie sur **👑 Mener** au même endroit.")].join("\n");
}

async function planCoreRaid(interaction: ModalSubmitInteraction, discordGuild: DiscordGuild, core: { id: string; name: string }, input: RaidInput): Promise<string> {
  const { guildId, lang, scheduledAt } = input;
  if (await prisma.raid.findFirst({ where: { guildId, coreId: core.id, scheduledAt, status: "PLANNED", isTest: false }, select: { id: true } })) {
    throw new MemberAnswerError(pick(lang, `**${core.name}** already has a raid at that time.`, `**${core.name}** a déjà un raid à cette heure.`));
  }
  const raid = await createCoreOneOffRaid(prisma, guildId, core.id, { scheduledAt, title: `${input.preset.id.startsWith("group") ? "Raid" : input.preset.name} — ${core.name}`,
    description: input.note, createdBy: interaction.user.id, preset: input.preset.id });
  await createAuditService(prisma).record({ guildId, actorId: interaction.user.id, action: "CORE_OFFICER", entityId: core.id,
    metadata: { change: "one-off-raid", from: "group-finder", raidId: raid.id, title: raid.title, scheduledAt: raid.scheduledAt.toISOString() } });
  await syncSignupEmbed(discordGuild, guildId, raid.id);
  return [`✅ **${raid.title}** · ${whenText(raid.scheduledAt)}`, await privateRaidNote(prisma, guildId, core.id, lang)].join("\n");
}

/** Someone left the Discord server: their open raids stay, without them as leader. The post asks for a new one and the officers' log says so. */
export async function releaseOpenRaids(discordGuild: DiscordGuild, guildId: string, discordUserId: string, log: (text: (lang: Lang) => string) => Promise<void>): Promise<number> {
  const raids = await prisma.raid.findMany({ where: { guildId, open: true, status: "PLANNED", isTest: false, scheduledAt: { gt: new Date() }, leader: { is: { discordUserId } } },
    select: { id: true, title: true, scheduledAt: true, leaderMemberId: true, leader: { select: { displayName: true } } }, take: 20 });
  for (const raid of raids) {
    const freed = await prisma.raid.updateMany({ where: { id: raid.id, guildId, leaderMemberId: raid.leaderMemberId }, data: { leaderMemberId: null, leaderPromptAt: null } });
    if (!freed.count) continue;
    await syncSignupEmbed(discordGuild, guildId, raid.id).catch((error: unknown) => console.warn("Open raid post not refreshed after its leader left", error));
    await log(lang => t(lang, "openRaid.leaderLeft", { name: raid.leader?.displayName ?? "?", raid: raid.title, when: `<t:${Math.floor(raid.scheduledAt.getTime() / 1000)}:F>` }));
  }
  return raids.length;
}
