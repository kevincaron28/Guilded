import { channelAccessNote } from "./channel-access.js";
import { OfficerCanFixError } from "./setup-status.js";
import { grantable } from "./grantable.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, PermissionFlagsBits, type Guild as DiscordGuild, type TextChannel } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { Lang } from "../i18n.js";
import { hasPermission } from "../permissions.js";
import { BG_SETUP_NAMES, PVP_SETUP_NAMES } from "../setup-names.js";
import { loadGuildScope, runInGuildScope } from "./guild-scope.js";
import { finderIsMerged } from "./group-finder.js";

export const BG_SETUP_PARTS = ["groups", "results", "stats", "duels"] as const;
export type BgSetupPart = typeof BG_SETUP_PARTS[number];
export const BG_SETUP_FIELDS = {
  groups: { channel: "bgGroupsChannelId", message: "bgGroupsMessageId" },
  results: { channel: "bgResultsChannelId", message: "bgResultsMessageId" },
  stats: { channel: "bgStatsChannelId", message: "bgStatsMessageId" },
  // The duel ladder's own channel. Its message is the live board (edited by duel-board.ts), not a static panel.
  duels: { channel: "duelBoardChannelId", message: "duelBoardMessageId" }
} as const;
// Reviewed legacy installation: adopt only the default scope of this exact server.
export const QG_BG_ADOPTION = {
  discordId: "1323321076478119967", category: "1565740141643964497",
  groups: { channel: "1552246570714402827", message: "1565730945766527019" },
  stats: { channel: "1565740142977880104", message: "1565740363321442386" },
  results: { channel: "1565740144299081798", message: "1565740366987005953" }
} as const;
/** Every name a PvP channel may already have: the 8.4 battleground names and the 8.5 PvP names, in both languages. */
export const pvpChannelNames = (part: BgSetupPart): string[] => part === "duels"
  ? [PVP_SETUP_NAMES.en.duels, PVP_SETUP_NAMES.fr.duels]
  : [...new Set([BG_SETUP_NAMES.en[part], BG_SETUP_NAMES.fr[part], PVP_SETUP_NAMES.en[part], PVP_SETUP_NAMES.fr[part],
    ...(part === "stats" ? [PVP_SETUP_NAMES.en.legacyStats, PVP_SETUP_NAMES.fr.legacyStats] : []), ...PVP_FR_BEFORE_QG[part]])];
// French names new servers got before they took Québec Gold's names (12 December 2026); still adopted, never duplicated.
const PVP_FR_BEFORE_QG: Record<BgSetupPart, string[]> = { groups: [], results: ["resultats-pvp"], stats: ["classement-cdb"], duels: [] };
/** The panel parts: every part except the duel ladder, whose message is the live board. */
export type BgPanelPart = Exclude<BgSetupPart, "duels">;
const queues = new Map<string, Promise<unknown>>();
const say = (lang: Lang, en: string, fr: string) => lang === "fr" ? fr : en;
const posting = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks];

// The pinned panels' text, in plain words: what the channel shows and which button to press. Results are always shared
// with the guild (owner decision, 6 November 2026), so there is no privacy button or consent wording any more.
const PANEL_TEXT: Record<BgPanelPart, Record<Lang, string>> = {
  groups: {
    en: "**Find a PvP group.** Press **Create** to start one: it gets its own post here with Tank, Healer and DPS buttons, a waiting list and an optional voice channel, and it closes after 24 hours. **Who's looking** shows the open groups, **My groups** yours, **Upcoming** the ones starting soon.",
    fr: "**Trouver un groupe PvP.** Appuie sur **Créer** pour en lancer un : il a son propre message ici avec les boutons Tank, Heal et DPS, une liste d'attente et un salon vocal facultatif, et il se ferme après 24 h. **Qui cherche** montre les groupes ouverts, **Mes groupes** les tiens, **À venir** ceux qui commencent bientôt."
  },
  results: {
    en: "**Your battleground results.** After each match, the Guilded addon sends your result. Press **My results** to see your history (only you see it). `/bg result` shows one match; `/bg correct` removes a wrong report.",
    fr: "**Tes résultats en champ de bataille.** Après chaque match, l'addon Guilded envoie ton résultat. Appuie sur **Mes résultats** pour voir ton historique (toi seul le vois). `/bg result` montre un match; `/bg correct` retire un rapport erroné."
  },
  stats: {
    en: "**The guild's battleground ladder.** The board below updates by itself: wins, then win rate, by battleground and level bracket, from the members' reports after each match (not verified by Blizzard). Press **Statistics** for more detail.",
    fr: "**Le classement de la guilde en champ de bataille.** Le tableau ci-dessous se met à jour tout seul : victoires, puis taux de victoire, par champ de bataille et tranche de niveaux, d'après les rapports des membres après chaque match (non vérifiés par Blizzard). Appuie sur **Statistiques** pour plus de détails."
  }
};
const PANEL_NOTE: Record<Lang, string> = { en: "Button answers are private: only you see them.", fr: "Les réponses aux boutons sont privées : toi seul les vois." };
/** Panels made before 9.0.5 were found by this footer; it is still recognised so they are edited, never duplicated. */
const legacyMarker = (guildId: string, part: BgPanelPart) => `Guilded BG setup • ${guildId} • ${part}`;
/** True when `message` is this bot's panel for `part` (current text in either language, or the old footer). */
export function isBgPanel(message: { author: { id: string }; content: string; embeds: readonly { footer?: { text?: string | null } | null }[] }, botId: string, guildId: string, part: BgPanelPart): boolean {
  return message.author.id === botId && (Object.values(PANEL_TEXT[part]).includes(message.content) || message.embeds.some(e => e.footer?.text === legacyMarker(guildId, part)));
}

export function bgSetupPanel(part: BgPanelPart, guildId: string, lang: Lang) {
  const fr = lang === "fr";
  const actions = part === "groups" ? [["create", fr ? "Créer" : "Create"], ["looking", fr ? "Qui cherche" : "Who's looking"], ["mine", fr ? "Mes groupes" : "My groups"], ["upcoming", fr ? "À venir" : "Upcoming"]]
    : part === "results" ? [["history", fr ? "Mes résultats" : "My results"]]
    : [["stats", fr ? "Statistiques" : "Statistics"]];
  return { content: PANEL_TEXT[part][lang], embeds: [{ description: PANEL_NOTE[lang] }],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(actions.map(([action, label]) => new ButtonBuilder().setCustomId(`bgui:${guildId}:${action}`).setLabel(label!).setStyle(ButtonStyle.Secondary)))], allowedMentions: { parse: [] } };
}

/**
 * On start: rewrites the saved, pinned PvP panels of this Discord server with the current text and buttons. Edits only
 * a message the bot wrote and the settings point to; never posts, pins or deletes. Returns how many panels changed.
 */
export async function refreshBgPanels(guild: DiscordGuild, db: Pick<PrismaClient, "guildSettings">): Promise<number> {
  const rows = await db.guildSettings.findMany({ where: { guild: { discordId: guild.id } }, select: { guildId: true, language: true,
    bgGroupsChannelId: true, bgGroupsMessageId: true, bgResultsChannelId: true, bgResultsMessageId: true, bgStatsChannelId: true, bgStatsMessageId: true } });
  const botId = guild.client.user?.id;
  let changed = 0;
  for (const row of rows) for (const part of ["groups", "results", "stats"] as const) {
    const fields = BG_SETUP_FIELDS[part], channelId = row[fields.channel], messageId = row[fields.message];
    if (!channelId || !messageId || !botId) continue;
    const channel = await guild.channels.fetch(channelId).catch(() => null);
    if (!channel?.isTextBased()) continue;
    const message = await channel.messages.fetch(messageId).catch(() => null);
    if (!message || message.author.id !== botId || !message.editable) continue;
    const payload = bgSetupPanel(part, row.guildId, row.language === "fr" ? "fr" : "en");
    const buttons = (payload.components[0]!.toJSON().components as { label?: string }[]).map(button => button.label).join("|");
    const shown = message.components.flatMap(rowComponent => "components" in rowComponent ? (rowComponent.components as { label?: string | null }[]).map(button => button.label ?? "") : []).join("|");
    if (message.content === payload.content && message.embeds[0]?.description === payload.embeds[0]!.description && !message.embeds[0]?.footer && shown === buttons) continue;
    await message.edit({ content: payload.content, embeds: payload.embeds, components: payload.components, allowedMentions: { parse: [] } });
    changed++;
  }
  return changed;
}

/** Explicit install/repair only. Never called by normal setup or a background job. */
export async function ensureBattlegroundSetup(guild: DiscordGuild, db: PrismaClient, guildId: string, lang: Lang, actorId: string,
  selection?: { part: BgSetupPart; channelId: string }): Promise<string> {
  const previous = queues.get(guild.id) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(() => install(guild, db, guildId, lang, actorId, selection));
  queues.set(guild.id, next);
  try { return await next; } finally { if (queues.get(guild.id) === next) queues.delete(guild.id); }
}

async function install(guild: DiscordGuild, db: PrismaClient, guildId: string, lang: Lang, actorId: string, selection?: { part: BgSetupPart; channelId: string }): Promise<string> {
  const scope = await loadGuildScope(db, guildId, guild.id);
  const actor = await guild.members.fetch({ user: actorId, force: true });
  if (!runInGuildScope(scope, () => hasPermission(actor, "officer"))) throw new Error(say(lang, "Officer permission is required.", "Permission officier requise."));
  const me = await guild.members.fetchMe();
  await guild.channels.fetch();
  await guild.roles.fetch();
  let settings = await db.guildSettings.findUniqueOrThrow({ where: { guildId } });
  const save = async (data: Parameters<typeof db.guildSettings.update>[0]["data"]) => { settings = await db.guildSettings.update({ where: { guildId }, data }); };
  const fail = (en: string, fr: string): never => { throw new OfficerCanFixError(say(lang, en, fr)); };
  const checkOwner = async (id: string) => {
    // Match every ownership source used by interactionGuildScope, for channels AND parents.
    const [other, core, activity, binding] = await Promise.all([
      db.guildSettings.findFirst({ where: { guildId: { not: guildId }, guild: { discordId: guild.id }, OR: [
        "raidSignupChannelId", "logChannelId", "notifyChannelId", "weeklyReportChannelId", "answerChannelId", "dungeonChannelId", "dungeonLeaderboardChannelId", "dungeonSignupChannelId", "bgCategoryId", "bgGroupsChannelId", "bgResultsChannelId", "bgStatsChannelId", "duelBoardChannelId", "raidLogChannelId", "lootChannelId", "craftChannelId", "craftOrdersChannelId", "craftArchiveChannelId", "craftLadderChannelId", "readinessChannelId", "coreChannelId", "applicationChannelId", "attendanceChannelId", "guideChannelId", "pugChannelId"
      ].map(f => ({ [f]: id })) } }),
      db.raidCore.findFirst({ where: { guildId: { not: guildId }, guild: { discordId: guild.id }, OR: ["categoryId", "rosterChannelId", "signupChannelId", "lootChannelId", "raidLogChannelId", "chatChannelId", "voiceChannelId", "attendanceChannelId", "strategyChannelId"].map(f => ({ [f]: id })) } }),
      db.activityCore.findFirst({ where: { guildId: { not: guildId }, guild: { discordId: guild.id }, channelId: id } }),
      db.wowGuildChannel.findUnique({ where: { discordId_channelId: { discordId: guild.id, channelId: id } } })
    ]);
    if (other || core || activity || (binding && binding.scopeGuildId !== guildId)) fail("This channel belongs to another guild scope. Select a separate channel.", "Ce salon appartient à une autre guilde. Choisis un salon distinct.");
  };
  const fetchChannel = async (id: string) => {
    await checkOwner(id);
    const channel = await guild.channels.fetch(id);
    if (!channel || channel.guild.id !== guild.id) fail("Channel unavailable in this server.", "Salon indisponible sur ce serveur.");
    if (channel!.parentId) await checkOwner(channel!.parentId);
    if (!channel!.permissionsFor(actor)?.has(PermissionFlagsBits.ViewChannel)) fail("You cannot view this channel.", "Tu ne peux pas voir ce salon.");
    return channel!;
  };
  // Repair confirmed deletions only; permission/network failures must never create replacements.
  if (!selection) {
    for (const field of ["bgCategoryId", ...BG_SETUP_PARTS.map(p => BG_SETUP_FIELDS[p].channel)] as const) {
      const id = settings[field];
      if (!id) continue;
      await checkOwner(id);
      const found = await guild.channels.fetch(id).catch((error: unknown) => {
        if ((error as { code?: number }).code === 10003) return null;
        throw error;
      });
      if (!found) {
        const part = BG_SETUP_PARTS.find(p => BG_SETUP_FIELDS[p].channel === field);
        await save({ [field]: null, ...(part ? { [BG_SETUP_FIELDS[part].message]: null } : {}) });
      }
    }
  }
  if (selection) {
    const chosen = await fetchChannel(selection.channelId);
    const blocked = await channelAccessNote(guild, chosen.id, lang);
    if (blocked) throw new OfficerCanFixError(blocked.replace(/^⚠️ /, ""));
    if (chosen.type !== ChannelType.GuildText || !chosen.permissionsFor(me)?.has(posting)) fail("Choose a text channel where I can view, read history, send and embed links.", "Choisis un salon texte où je peux voir, lire l’historique, envoyer et intégrer des liens.");
    const fields = BG_SETUP_FIELDS[selection.part];
    if (BG_SETUP_PARTS.some(p => p !== selection.part && settings[BG_SETUP_FIELDS[p].channel] === chosen.id)) fail("Use a separate channel for each panel.", "Utilise un salon distinct pour chaque panneau.");
    if (settings[fields.channel] !== chosen.id) await save({ [fields.channel]: chosen.id, [fields.message]: null });
    // Selection installs only this panel; no unrelated channel is created.
  }
  let gated: boolean, openCategory = false;
  const legacy = guild.id === QG_BG_ADOPTION.discordId && scope.guild.scopeKey === "default" ? QG_BG_ADOPTION : null;
  let categoryId = settings.bgCategoryId;
  if (!selection && !categoryId && legacy) {
    const category = await fetchChannel(legacy.category);
    if (category.type !== ChannelType.GuildCategory) fail("Legacy category is unavailable; select channels manually.", "Catégorie précédente indisponible; choisis les salons manuellement.");
    categoryId = category.id;
    await save({ bgCategoryId: categoryId });
  }
  // 8.5: channels already named like the battleground or PvP ones (all in one category) are adopted, not duplicated.
  if (!selection && !categoryId && BG_SETUP_PARTS.some(p => !settings[BG_SETUP_FIELDS[p].channel])) {
    const named = guild.channels.cache.filter(c => c.type === ChannelType.GuildText && c.parentId && BG_SETUP_PARTS.some(p => pvpChannelNames(p).includes(c.name)));
    const parents = new Set(named.map(c => c.parentId));
    const parent = parents.size === 1 ? guild.channels.cache.get([...parents][0]!) : undefined;
    if (parent?.type === ChannelType.GuildCategory) { categoryId = parent.id; await save({ bgCategoryId: categoryId }); }
  }
  if (!selection && !categoryId && BG_SETUP_PARTS.some(p => !settings[BG_SETUP_FIELDS[p].channel])) {
    if (!me.permissions.has(PermissionFlagsBits.ManageChannels)) fail("Manage Channels is missing. Use the existing-channel menus instead.", "Gérer les salons manque. Utilise les menus de salons existants.");
    const memberRoleId = scope.memberRoleId ?? settings.memberRoleId;
    // Without a member role the category is visible to everyone (boards stay read-only for members); the note at the end says so.
    gated = Boolean(memberRoleId && memberRoleId !== guild.id && guild.roles.cache.has(memberRoleId));
    openCategory = !gated;
    const name = `${PVP_SETUP_NAMES[lang].category} · ${scope.guild.name} · ${scope.guild.gameEdition}`.slice(0, 100);
    const oldName = `${BG_SETUP_NAMES[lang].category} · ${scope.guild.name} · ${scope.guild.gameEdition}`.slice(0, 100);
    const matches = guild.channels.cache.filter(c => c.type === ChannelType.GuildCategory && (c.name === name || c.name === oldName));
    if (matches.size) fail("An unsaved category has this name. Select its existing channels manually to avoid duplicates.", "Une catégorie non enregistrée porte ce nom. Choisis ses salons manuellement pour éviter les doublons.");
    {
      const category = await guild.channels.create({ name, type: ChannelType.GuildCategory, permissionOverwrites: grantable(guild, gated ? [
        { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: memberRoleId!, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.UseApplicationCommands] },
        { id: me.id, allow: posting }
      ] : [{ id: me.id, allow: posting }]), reason: "Guilded optional battleground setup" });
      categoryId = category.id;
    }
    await save({ bgCategoryId: categoryId });
  }
  const notes: string[] = [];
  for (const part of selection ? [selection.part] : BG_SETUP_PARTS) {
    const fields = BG_SETUP_FIELDS[part];
    // 9.1: with a group finder channel (and the merge on, the default) the PvP groups live in the finder. No pvp-groups channel
    // is created or posted to; one that already exists is reported as safe to archive and left untouched.
    if (part === "groups" && !selection && finderIsMerged(settings)) {
      const old = settings[fields.channel] ?? guild.channels.cache.find(c => c.type === ChannelType.GuildText && (!categoryId || c.parentId === categoryId) && pvpChannelNames("groups").includes(c.name))?.id ?? null;
      if (old) notes.push(say(lang, `<#${old}> (merged into the group finder <#${settings.dungeonSignupChannelId}>, safe to archive)`, `<#${old}> (fusionné dans la recherche de groupe <#${settings.dungeonSignupChannelId}>, peut être archivé)`));
      continue;
    }
    let id = settings[fields.channel];
    if (!id && legacy && !selection && part !== "duels") {
      const old = await fetchChannel(legacy[part].channel);
      if (old.type !== ChannelType.GuildText || old.parentId !== categoryId) fail("Legacy layout changed. Select channels manually.", "La disposition précédente a changé. Choisis les salons manuellement.");
      id = old.id;
      await save({ [fields.channel]: id, [fields.message]: legacy[part].message });
    }
    if (!id) {
      if (!categoryId) fail("Select an existing channel.", "Choisis un salon existant.");
      const category = await fetchChannel(categoryId!);
      if (category.type !== ChannelType.GuildCategory) throw new Error(say(lang, "Saved category is not a category.", "La catégorie enregistrée est invalide."));
      const matches = guild.channels.cache.filter(c => c.type === ChannelType.GuildText && c.parentId === categoryId && pvpChannelNames(part).includes(c.name));
      if (matches.size > 1) fail("Several matching channels exist; select one manually.", "Plusieurs salons correspondent; choisis-en un manuellement.");
      const existing = matches.first();
      if (existing) { await checkOwner(existing.id); id = existing.id; }
      else {
        if (!category.permissionsFor(me)?.has(PermissionFlagsBits.ManageChannels)) fail("Manage Channels is missing. Select an existing channel.", "Gérer les salons manque. Choisis un salon existant.");
        const overwrites = category.permissionOverwrites.cache.map(o => ({ id: o.id, type: o.type, allow: o.allow.bitfield, deny: o.deny.bitfield }));
        if (part !== "groups") {
          const noPosting = PermissionFlagsBits.SendMessages | PermissionFlagsBits.SendMessagesInThreads | PermissionFlagsBits.CreatePublicThreads | PermissionFlagsBits.CreatePrivateThreads;
          if (!overwrites.some(o => o.id === guild.id)) overwrites.push({ id: guild.id, type: 0, allow: 0n, deny: noPosting });
          for (const overwrite of overwrites) {
            if (overwrite.id === me.id) continue;
            overwrite.allow &= ~noPosting;
            overwrite.deny |= noPosting;
          }
        }
        // A category may grant bot access through a role; read-only role denies must not block this bot.
        const botAllow = posting.reduce((bits, bit) => bits | bit, 0n);
        const bot = overwrites.find(o => o.id === me.id);
        if (bot) { bot.allow |= botAllow; bot.deny &= ~botAllow; }
        else overwrites.push({ id: me.id, type: 1, allow: botAllow, deny: 0n });
        const created = await guild.channels.create({ name: PVP_SETUP_NAMES[lang][part === "duels" ? "duels" : part], type: ChannelType.GuildText, parent: category.id,
          permissionOverwrites: grantable(guild, overwrites), reason: "Guilded optional battleground setup" });
        id = created.id;
      }
      await save({ [fields.channel]: id });
    }
    const channel = await fetchChannel(id!);
    if (channel.type !== ChannelType.GuildText || !channel.permissionsFor(me)?.has(posting)) fail("Cannot post this panel. Grant view/history/send/embed access or select another channel.", "Impossible de publier ce panneau. Accorde voir/historique/envoyer/liens ou choisis un autre salon.");
    const text = channel as TextChannel;
    if (part === "duels") { notes.push(`<#${text.id}>`); continue; }
    const payload = bgSetupPanel(part, guildId, lang);
    const savedId = settings[fields.message];
    let message = savedId ? await text.messages.fetch(savedId).catch((error: unknown) => {
      if ((error as { code?: number }).code === 10008) return null;
      throw error;
    }) : null;
    if (message && message.author.id !== me.id) fail("Saved panel is not mine; it was left untouched.", "Le panneau enregistré ne m’appartient pas; il reste intact.");
    if (!message) {
      const recent = await text.messages.fetch({ limit: 100 });
      const pinned = await text.messages.fetchPins();
      const candidates = [...recent.values(), ...pinned.items.map(p => p.message)].filter(m => isBgPanel(m, me.id, guildId, part));
      const unique = [...new Map(candidates.map(m => [m.id, m])).values()];
      if (unique.length > 1) fail("Multiple panels found; repair the saved message ID before retrying.", "Plusieurs panneaux trouvés; corrige l’ID du message avant de réessayer.");
      message = unique[0] ?? null;
    }
    if (message) await message.edit({ content: payload.content, embeds: payload.embeds, components: payload.components, allowedMentions: { parse: [] } });
    else message = await text.send(payload);
    await save({ [fields.message]: message.id });
    if (!message.pinned && text.permissionsFor(me)?.has(PermissionFlagsBits.PinMessages)) await message.pin("Guilded battleground guide");
    notes.push(`<#${text.id}>${message.pinned ? "" : say(lang, " (pin manually)", " (épingler manuellement)")}`);
  }
  const openNote = openCategory ? say(lang, " These channels are visible to everyone because no member role is set: set one in /setup start, step 6, then restrict the PvP category.", " Ces salons sont visibles par tous car aucun rôle membre n'est défini : choisis-en un à l'étape 6 de /setup start, puis restreins la catégorie PvP.") : "";
  return say(lang, `Battleground panels saved: ${notes.join(", ")}. No automation or consent settings changed.${openNote}`, `Panneaux PvP enregistrés : ${notes.join(", ")}. Aucun réglage d’automatisation ou de consentement modifié.${openNote}`);
}


/**
 * `/setup` hook (8.5): when an officer switched the PvP module on, create or repair the PvP category (groups, results,
 * ladder). Returns "" when the module is off, so `/setup` is unchanged for every server that did not opt in.
 */
export async function ensurePvpModule(guild: DiscordGuild, db: PrismaClient, guildId: string, lang: Lang, actorId: string): Promise<string> {
  const settings = await db.guildSettings.findUnique({ where: { guildId }, select: { pvpModuleEnabled: true } });
  if (!settings?.pvpModuleEnabled) return "";
  try {
    const note = await ensureBattlegroundSetup(guild, db, guildId, lang, actorId);
    // Both ladders post as soon as the ladder channel exists (each is a no-op when an officer switched it off).
    const { updateDuelBoard } = await import("./duel-board.js");
    const { updateBgLadder } = await import("./bg-ladder.js");
    await updateDuelBoard(guild).catch(() => false);
    await updateBgLadder(guild).catch(() => false);
    return note;
  }
  catch (error) { return `⚠️ ${say(lang, "PvP channels didn't finish: ", "Les salons PvP n'ont pas fini : ")}${error instanceof Error ? error.message : String(error)}`; }
}
