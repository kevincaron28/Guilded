import { clearLeaderboardCaches } from "../services/leaderboard-cache-hooks.js";
import { bindGuildScope } from "../services/guild-scope.js";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  ModalBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ChatInputCommandInteraction,
  type Guild as DiscordGuild,
  type GuildMember,
  type MessageComponentInteraction,
  MessageFlags,
} from "discord.js";
import type { GuildSettings } from "../generated/prisma/client.js";
import { removeGuildScheduledEvents } from "../services/scheduled-events.js";
import { prisma } from "../database.js";
import { guildService } from "./context.js";
import { BRAND } from "../brand.js";
import { isPermissionRole, type Permission } from "../permissions.js";
import { currentGuildScope } from "../services/guild-scope.js";
import { BG_SETUP_NAMES, COMMUNITY_CATEGORY_NAMES, PVP_SETUP_NAMES, RESET_REQUIRED_CHANNELS, communityChannelNames, isSetupLeftover, categoryNames, channelNames, type CategoryKey } from "../setup-names.js";
import { forgetAnswerSettings } from "./faq.js";
import { ALL_CHANNELS, OPTIONAL_CHANNELS, RETIRED_CHANNELS } from "./setup.js";
import { ARCHIVE_CATEGORY, coreApplicationChannelName, coreChannelNames } from "../services/core-channels.js";
import { BG_SETUP_PARTS, pvpChannelNames } from "../services/battleground-setup.js";
import { RACE_CHANNEL_NAMES } from "../services/race-board.js";
import { COMMUNITY_BOARD_NAMES } from "../services/community-leaderboard.js";
import { keepPrivateReply } from "../services/private-reply-cleanup.js";

// Channels Guilded creates outside ALL_CHANNELS (9.0): found by stored id first, by these names otherwise.
const PUG_BOARD_NAMES = ["pug-board", "tableau-pug"];
const COMMUNITY_VOICE_NAMES = ["Community voice", "Vocal communauté"];
const PVP_CATEGORY_NAMES: string[] = [PVP_SETUP_NAMES.en.category, PVP_SETUP_NAMES.fr.category, BG_SETUP_NAMES.en.category, BG_SETUP_NAMES.fr.category];

// Permanently removes Guilded from a server: deletes the channels and (empty) categories it
// made, wipes every database row for this guild (cascades from the Guild row: raids, EPGP,
// loot, imports, characters, everything), and leaves. Roles are never deleted automatically —
// they can carry permissions used for other things and affect every member who has one, so
// that blast radius is left for an admin to judge by hand. Admin-only, so (like the rest of
// the codebase's officer/admin replies) this stays in English.

export const uninstallCommand = new SlashCommandBuilder()
  .setName("uninstall")
  .setDescription(`Permanently remove ${BRAND.name}: delete what it made and wipe its data (cannot be undone).`);
export const resetCommand = new SlashCommandBuilder().setName("reset").setDescription("Erase channels and guild data; restart setup.");
export const executeSetupReset = (interaction: ChatInputCommandInteraction) => executeUninstall(interaction, true);

const PERMISSION_NAMES: Permission[] = ["guildMaster", "officer", "raidLeader", "dkpOfficer", "lootLeader", "classLeader"];
const CATEGORY_KEYS: CategoryKey[] = ["guild", "info", "raid", "voice", "boards", "dungeon", "craft", "officers"];

function canUninstall(interaction: ChatInputCommandInteraction): boolean {
  const member = interaction.member as GuildMember | null;
  if (!interaction.guild || !member) return false;
  if (interaction.guild.ownerId === interaction.user.id) return true;
  return member.permissions.has(PermissionFlagsBits.Administrator);
}

interface RemovableChannel { id: string; name: string }

interface Impact {
  coreCategories: string[];
  removableChannels: RemovableChannel[];
  keptChannels: string[];
  roleNames: string[];
  counts: { members: number; characters: number; raids: number; epgp: number; loot: number; imports: number; dungeonRuns: number };
}

export async function gatherImpact(guild: DiscordGuild, guildId: string, settings: GuildSettings): Promise<Impact> {
  const scoped = currentGuildScope()?.permissionRoles !== undefined;
  if (!scoped && await prisma.wowGuild?.count({where:{guildId,scopeGuildId:{not:guildId}}}) > 0) throw new Error("Remove the additional in-game guilds first: select each with /character guild and run its uninstall. This keeps another guild's channels and records safe.");
  const removableChannels: RemovableChannel[] = [];
  const keptChannels: string[] = [];
  for (const field of [...ALL_CHANNELS, ...RETIRED_CHANNELS, ...OPTIONAL_CHANNELS]) {
    const id = settings[field];
    if (!id) continue;
    const channel = await guild.channels.fetch(id).catch(() => null);
    if (!channel) continue;
    // One channel can hold several settings (the announcements share the guide channel): list it once.
    if (removableChannels.some(row => row.id === channel.id) || keptChannels.includes(`<#${channel.id}>`)) continue;
    // General signups, guide and FAQ are explicitly included in the reset,
    // using their configured IDs even after a rename. Other channels retain
    // the conservative name check.
    if (RESET_REQUIRED_CHANNELS.includes(field) || channelNames(field).includes(channel.name)) removableChannels.push({ id: channel.id, name: channel.name });
    else keptChannels.push(`<#${channel.id}>`);
  }
  // The welcome channel has no standard name (it's always admin-picked), so never auto-delete it.
  if (settings.welcomeChannelId) {
    const channel = await guild.channels.fetch(settings.welcomeChannelId).catch(() => null);
    if (channel && !removableChannels.some(row => row.id === channel.id) && !keptChannels.includes(`<#${channel.id}>`)) keptChannels.push(`<#${channel.id}>`);
  }

  const coreCategories: string[] = [];
  await guild.channels.fetch();
  // Newer channel types Guilded creates outside ALL_CHANNELS: the stored id first, then (below) the conservative name check.
  const addStored = async (id: string | null | undefined, names: string[]) => {
    if (!id || removableChannels.some(row => row.id === id)) return;
    const channel = await guild.channels.fetch(id).catch(() => null);
    if (!channel) return;
    if (names.includes(channel.name)) removableChannels.push({ id: channel.id, name: channel.name });
    else if (!keptChannels.includes(`<#${channel.id}>`)) keptChannels.push(`<#${channel.id}>`);
  };
  await addStored(settings.bgGroupsChannelId, pvpChannelNames("groups"));
  await addStored(settings.bgResultsChannelId, pvpChannelNames("results"));
  await addStored(settings.bgStatsChannelId, pvpChannelNames("stats"));
  await addStored(settings.duelBoardChannelId, pvpChannelNames("duels"));
  await addStored(settings.raceBoardChannelId, RACE_CHANNEL_NAMES);
  await addStored(settings.adminChannelId, communityChannelNames("admin"));
  await addStored((await prisma.pugBoardGuild?.findUnique({ where: { guildId }, select: { channelId: true } }))?.channelId, PUG_BOARD_NAMES);
  await addStored((await prisma.communityHonors?.findUnique({ where: { guildId }, select: { channelId: true } }))?.channelId, communityChannelNames("honors"));
  for (const season of (await prisma.communitySeason?.findMany({ where: { guildId }, select: { channelId: true, announcementChannelId: true } })) ?? []) {
    await addStored(season.channelId, COMMUNITY_BOARD_NAMES);
    await addStored(season.announcementChannelId, communityChannelNames("activities"));
  }
  // The PvP category is stored; it goes too once it is empty (and only if it still carries Guilded's name).
  if (settings.bgCategoryId) {
    const category = await guild.channels.fetch(settings.bgCategoryId).catch(() => null);
    if (category?.type === ChannelType.GuildCategory && PVP_CATEGORY_NAMES.some(name => category.name === name || category.name.startsWith(`${name} · `))) coreCategories.push(category.id);
  }
  for (const channel of guild.channels.cache.values()) {
    if (scoped) break;
    // Community and PvP categories hold only Guilded's own channels by name: anything else in them is left alone.
    const parent = channel.parentId ? guild.channels.cache.get(channel.parentId) : undefined;
    if (parent?.type !== ChannelType.GuildCategory || channel.type === ChannelType.GuildCategory) continue;
    const inCommunity = Object.values(COMMUNITY_CATEGORY_NAMES).includes(parent.name);
    const inPvp = PVP_CATEGORY_NAMES.some(name => parent.name === name || parent.name.startsWith(`${name} · `));
    const known = inCommunity
      ? (channel.type === ChannelType.GuildText && [...communityChannelNames("activities"), ...communityChannelNames("chat"), ...communityChannelNames("admin"),
        ...communityChannelNames("honors"), ...communityChannelNames("standings"), ...COMMUNITY_BOARD_NAMES].includes(channel.name))
        || (channel.type === ChannelType.GuildVoice && COMMUNITY_VOICE_NAMES.includes(channel.name))
      : inPvp && channel.type === ChannelType.GuildText && BG_SETUP_PARTS.some(part => pvpChannelNames(part).includes(channel.name));
    if (known && !removableChannels.some(row => row.id === channel.id)) removableChannels.push({ id: channel.id, name: channel.name });
    if (inCommunity && !coreCategories.includes(parent.id)) coreCategories.push(parent.id);
    if (inPvp && !coreCategories.includes(parent.id)) coreCategories.push(parent.id);
  }
  for (const category of guild.channels.cache.values()) {
    if (scoped) break;
    if (category.type === ChannelType.GuildCategory && Object.values(COMMUNITY_CATEGORY_NAMES).includes(category.name) && !coreCategories.includes(category.id)) coreCategories.push(category.id);
  }
  // Race board and PUG board channels made by name when no id was stored.
  for (const channel of guild.channels.cache.values()) {
    if (scoped) break;
    if (channel.type !== ChannelType.GuildText || removableChannels.some(row => row.id === channel.id)) continue;
    if (RACE_CHANNEL_NAMES.includes(channel.name) || PUG_BOARD_NAMES.includes(channel.name)) {
      const parentName = channel.parentId ? guild.channels.cache.get(channel.parentId)?.name : undefined;
      if (parentName !== undefined && ([...CATEGORY_KEYS.flatMap(key => categoryNames(key)), "⚜️ Guilded"].includes(parentName) || Object.values(COMMUNITY_CATEGORY_NAMES).includes(parentName))) removableChannels.push({ id: channel.id, name: channel.name });
    }
  }
  for (const channel of guild.channels.cache.values()) {
    if (scoped) break;
    if (channel.type !== ChannelType.GuildText) continue;
    const parentName = channel.parentId ? guild.channels.cache.get(channel.parentId)?.name : undefined;
    if ([...ALL_CHANNELS, ...RETIRED_CHANNELS, ...OPTIONAL_CHANNELS].some(field => isSetupLeftover(field, channel.name, parentName))
      && !removableChannels.some(row => row.id === channel.id)) removableChannels.push({ id: channel.id, name: channel.name });
  }
  for (const category of guild.channels.cache.values()) {
    if (scoped) break;
    if (category.type !== ChannelType.GuildCategory || !(category.name === ARCHIVE_CATEGORY || category.name.startsWith(`${ARCHIVE_CATEGORY} `))) continue;
    coreCategories.push(category.id);
    for (const channel of guild.channels.cache.values()) {
      if (channel.parentId === category.id && /-(roster|signups|butin|loot|rapports|reports|chat|strategies)$/.test(channel.name)
        && !removableChannels.some(row => row.id === channel.id)) removableChannels.push({ id: channel.id, name: channel.name });
    }
  }
  const cores = await prisma.raidCore.findMany({ where: { guildId } });
  for (const core of cores) {
    // A core's channels carry French or English suffixes, depending on the language when they were made.
    const names = coreChannelNames(core.name), english = coreChannelNames(core.name, "en");
    // Since 10 Dec 2026 several columns can name one channel (roster = signups, loot = raid log, attendance = officers).
    const officers = [names.officers, english.officers], raidLog = [names.raidLog, english.raidLog], signups = [names.signups];
    const fields = { rosterChannelId: [names.roster, ...signups], signupChannelId: signups, lootChannelId: [names.loot, english.loot, ...raidLog], raidLogChannelId: [names.reports, english.reports, ...raidLog], chatChannelId: [names.chat], strategyChannelId: [names.strategies], voiceChannelId: [names.voice],
      attendanceChannelId: [names.attendance, english.attendance, ...officers], officerChannelId: officers,
      applicationChannelId: [coreApplicationChannelName(core.name), coreApplicationChannelName(core.name, "en"), ...officers] };
    for (const [field, expected] of Object.entries(fields)) {
      const id = core[field as keyof typeof fields];
      if (!id) continue;
      const channel = await guild.channels.fetch(id).catch(() => null);
      if (!channel) continue;
      if (expected.includes(channel.name) && !removableChannels.some(row => row.id === id)) removableChannels.push({ id, name: channel.name });
      else if (!expected.includes(channel.name) && !removableChannels.some(row => row.id === id) && !keptChannels.includes(`<#${id}>`)) keptChannels.push(`<#${id}>`);
    }
    if (core.categoryId) {
      const category = await guild.channels.fetch(core.categoryId).catch(() => null);
      if (category?.name === names.category) coreCategories.push(category.id);
    }
  }
  await guild.roles.fetch();
  const roleNames = new Set<string>();
  for (const permission of PERMISSION_NAMES) {
    for (const role of guild.roles.cache.values()) {
      if (isPermissionRole(permission, role)) roleNames.add(role.name);
    }
  }
  for (const id of [settings.applicantRoleId, settings.memberRoleId, settings.rulesRoleId, ...settings.welcomeRoleIds]) {
    if (!id) continue;
    const role = guild.roles.cache.get(id);
    if (role) roleNames.add(role.name);
  }

  const [members, characters, raids, epgp, loot, imports, dungeonRuns] = await Promise.all([
    prisma.member.count({ where: { guildId } }),
    prisma.character.count({ where: { member: { guildId } } }),
    prisma.raid.count({ where: { guildId } }),
    prisma.epgpTransaction.count({ where: { guildId } }),
    prisma.lootAward.count({ where: { guildId } }),
    prisma.addonImport.count({ where: { guildId } }),
    prisma.dungeonRun.count({ where: { guildId } })
  ]);
  return { removableChannels: [...new Map(removableChannels.map(row => [row.id, row])).values()], keptChannels: [...new Set(keptChannels)].filter(mention => !removableChannels.some(row => mention === `<#${row.id}>`)), coreCategories: [...new Set(coreCategories)], roleNames: [...roleNames], counts: { members, characters, raids, epgp, loot, imports, dungeonRuns } };
}

function confirmEmbed(guild: DiscordGuild, impact: Impact, reset = false): EmbedBuilder {
  const c = impact.counts;
  const scope = currentGuildScope();
  const scoped = scope?.permissionRoles !== undefined;
  const lines = [
    `**This permanently deletes everything ${BRAND.name} has for "${scoped ? scope.guild.name + " · " + scope.guild.gameEdition : guild.name}". ${reset ? "The bot stays so you can restart setup. Companion pairings are revoked." : scoped ? "Other in-game guilds stay connected." : "The bot leaves this server."} This cannot be undone.**`,
    "Discord events created and linked by Guilded are removed too. Other organizers' events are kept.",
    "",
    `**Database:** ${c.raids} raid(s), ${c.epgp} EPGP entr${c.epgp === 1 ? "y" : "ies"}, ${c.loot} loot award(s), ${c.imports} addon import(s), ` +
      `${c.dungeonRuns} dungeon run(s), ${c.characters} linked character(s) across ${c.members} member record(s) — all deleted.`,
    "",
    impact.removableChannels.length
      ? `**Channels to delete** (configured signup, guide and FAQ channels, plus recognized Guilded channels): ${impact.removableChannels.map((ch) => `#${ch.name}`).join(", ")}. Their categories too, if that empties them.`
      : "**Channels to delete:** none — nothing of mine matched by name.",
    impact.keptChannels.length
      ? `**Left alone** (renamed, or not confidently mine): ${impact.keptChannels.join(", ")}. Delete these yourself if you want them gone.`
      : "",
    "",
    impact.roleNames.length
      ? `**Roles are NOT deleted** (a role can carry permissions used elsewhere and affects every member who has it): ${impact.roleNames.join(", ")}. Remove these yourself in Server Settings → Roles if you want.`
      : "",
    "",
    `Press **Continue**, then type this server's name (**${guild.name}**) exactly to confirm.`
  ].filter((line) => line !== "");
  return new EmbedBuilder().setTitle(`⚠️ ${reset ? "Reset" : "Uninstall"} ${BRAND.name}`).setColor(BRAND.colors.alert).setDescription(lines.join("\n").slice(0, 4000));
}

function confirmModal(guild: DiscordGuild, reset = false): ModalBuilder {
  return new ModalBuilder().setCustomId("uninstall:confirm-modal").setTitle(reset ? "Confirm full reset" : "Confirm uninstall").addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId("name").setLabel("Type the server's name exactly")
        .setPlaceholder(guild.name.slice(0, 100)).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100)
    )
  );
}

async function deleteEmptyCategories(guild: DiscordGuild): Promise<string[]> {
  await guild.channels.fetch();
  const removed: string[] = [];
  for (const key of CATEGORY_KEYS) {
    const names = categoryNames(key);
    const category = guild.channels.cache.find((channel) => channel.type === ChannelType.GuildCategory && names.includes(channel.name));
    if (!category) continue;
    const hasChildren = guild.channels.cache.some((channel) => channel.parentId === category.id);
    if (hasChildren) continue;
    await category.delete(`${BRAND.name} uninstall`).catch(() => undefined);
    removed.push(category.name);
  }
  return removed;
}

export async function performUninstall(guild: DiscordGuild, guildId: string, impact: Impact, reset = false): Promise<string> {
  const scope = currentGuildScope();
  const scoped = scope?.permissionRoles !== undefined;
  if (!scoped && await prisma.wowGuild?.count({where:{guildId,scopeGuildId:{not:guildId}}}) > 0) throw new Error("Additional in-game guilds must be removed first.");
  await removeGuildScheduledEvents(guild, prisma, guildId);
  const deletedChannels: string[] = [];
  for (const { id, name } of impact.removableChannels) {
    const channel = await guild.channels.fetch(id).catch(() => null);
    if (!channel) continue;
    await channel.delete(`${BRAND.name} ${reset ? "reset" : "uninstall"}`);
    deletedChannels.push(name);
  }
  for (const id of impact.coreCategories) {
    await guild.channels.fetch();
    const category = guild.channels.cache.get(id);
    if (category && !guild.channels.cache.some(channel => channel.parentId === id)) await category.delete(`${BRAND.name} reset`);
  }
  const deletedCategories = scoped ? [] : await deleteEmptyCategories(guild);
  try {
    await prisma.$transaction(async tx => {
      await tx.guild.delete({ where: { id: guildId } });
      clearLeaderboardCaches();
      if (reset) {
        const fresh = await tx.guild.create({ data: { discordId: guild.id, name: scoped ? scope.guild.name : guild.name,
          ...(scoped ? { scopeKey: scope.guild.scopeKey, gameEdition: scope.guild.gameEdition } : {}), settings: { create: { dataResetAt: new Date() } } } });
        if (scoped) await tx.wowGuild.update({where:{id:scope.guild.scopeKey},data:{scopeGuildId:fresh.id}});
      } else if (scoped) await tx.wowGuild.delete({where:{id:scope.guild.scopeKey}});
    });
  } catch (error) {
    console.error("Uninstall: could not delete the guild's database row", error);
    throw new Error("Database wipe failed; the bot remains in this server.", { cause: error });
  }

  forgetAnswerSettings(guild.id);
  return [
    `**${BRAND.name} is ${reset ? "reset" : "uninstalled"} for "${scoped ? scope.guild.name + " · " + scope.guild.gameEdition : guild.name}".**`,
    deletedChannels.length ? `Deleted channels: ${deletedChannels.map((n) => `#${n}`).join(", ")}.` : "No channels of mine matched to delete.",
    deletedCategories.length ? `Deleted empty categories: ${deletedCategories.join(", ")}.` : "",
    "All data for this selected guild — raids, EPGP, loot log, imports, characters, recipes and pairings — is gone. Its linked Discord events were removed.",
    impact.keptChannels.length ? `Left alone: ${impact.keptChannels.join(", ")}.` : "",
    impact.roleNames.length ? `Roles left alone: ${impact.roleNames.join(", ")}.` : "",
    reset ? "Select this guild with `/character guild`, run `/setup start`, then pair companions again." : scoped ? "Other in-game guilds remain connected." : "Leaving the server now."
  ].filter((line) => line !== "").join("\n");
}

export async function executeUninstall(interaction: ChatInputCommandInteraction, reset = false): Promise<void> {
  if (!interaction.guild || !interaction.guildId) {
    await interaction.reply({ content: `This command can only be used inside the ${BRAND.name} Discord server.`, flags: MessageFlags.Ephemeral });
    return;
  }
  if (!canUninstall(interaction)) {
    await interaction.reply({ content: "Only the server owner, or someone with the Administrator permission, can uninstall the bot.", flags: MessageFlags.Ephemeral });
    return;
  }
  const guild = interaction.guild;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const record = await guildService.ensureGuild(guild.id, guild.name);
  const guildId = record.id;
  const settings = await guildService.getSettings(guildId);
  if (!settings) {
    await interaction.editReply({ content: `${BRAND.name} has no saved settings for this server.` });
    return;
  }

  const impact = await gatherImpact(guild, guildId, settings);
  await interaction.editReply({
    embeds: [confirmEmbed(guild, impact, reset)],
    files: [{ attachment: Buffer.from([
      `Server: ${guild.name} (${guild.id})`,
      `Selected guild: ${record.name} · ${record.gameEdition} (${guildId})`,
      "All database records for this selected guild will be erased, including character links, professions, recipes, raid and dungeon history, loot, points and companion pairings.",
      "Channels to delete:", ...impact.removableChannels.map(channel => `${channel.name} (${channel.id})`),
      "Channels kept:", ...impact.keptChannels,
      "Roles kept:", ...impact.roleNames,
      reset ? "The bot stays. Select this guild and run /setup start after resetting." : currentGuildScope()?.permissionRoles !== undefined ? "Other guilds stay connected." : "The bot leaves."
    ].join("\n")), name: "guilded-deletion-preview.txt" }],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("uninstall:continue").setLabel("Continue").setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId("uninstall:cancel").setLabel("Cancel").setStyle(ButtonStyle.Secondary)
    )]
  });
  const message = await interaction.fetchReply();
  const collector = message.createMessageComponentCollector({ time: 5 * 60_000, filter: (i) => i.user.id === interaction.user.id });

  let busy = false;
  // A reset can delete the channel these messages live in, and a slow confirmation can outlive
  // Discord's interaction window: those replies are dropped instead of becoming unhandled errors.
  const gone = (error: unknown) => typeof error === "object" && error !== null && "code" in error
    && [10003, 10008, 10062, 40060].includes(Number((error as { code: unknown }).code));
  collector.on("collect", bindGuildScope((i: MessageComponentInteraction) => {
    handleCollect(i).catch((error: unknown) => {
      busy = false;
      if (!gone(error)) console.error("Uninstall confirmation failed", error);
    });
  }));
  const handleCollect = async (i: MessageComponentInteraction) => {
    if (i.customId === "uninstall:cancel") {
      await i.update({ content: "Cancelled. Nothing was changed.", embeds: [], components: [] });
      collector.stop("closed");
      return;
    }
    if (busy || i.customId !== "uninstall:continue" || !i.isButton()) return;
    busy = true;
    await i.showModal(confirmModal(guild, reset));
    const submitted = await i.awaitModalSubmit({ time: 5 * 60_000, filter: (m) => m.user.id === i.user.id && m.customId === "uninstall:confirm-modal" }).catch(() => null);
    if (!submitted) { busy = false; return; }
    if (collector.ended) { await submitted.reply({ content: "Confirmation expired or was cancelled. Run the command again.", flags: MessageFlags.Ephemeral }); return; }
    const typed = submitted.fields.getTextInputValue("name").trim();
    if (typed.toLowerCase() !== guild.name.trim().toLowerCase()) {
      await submitted.reply({ content: `That didn't match "${guild.name}" exactly. Press Continue to try again.`, flags: MessageFlags.Ephemeral });
      busy = false;
      return;
    }
    await submitted.deferReply({ flags: MessageFlags.Ephemeral });
    const administrator = await guild.members.fetch(i.user.id);
    if (guild.ownerId !== i.user.id && !administrator.permissions.has(PermissionFlagsBits.Administrator)) {
      await submitted.editReply({ content: "Administrator permission is required to confirm." });
      collector.stop("closed");
      return;
    }
    collector.stop("done");
    keepPrivateReply(submitted); // the only record of what was deleted
    let result: string;
    try { result = await performUninstall(guild, guildId, impact, reset); }
    catch (error) {
      console.error("Guild reset/uninstall failed", error);
      await submitted.editReply({ content: "Stopped because a channel or database operation failed. Some channels may already be gone. The bot remains here; check its logs before retrying." }).catch(() => undefined);
      await interaction.editReply({ content: "Reset stopped; see the reply above.", embeds: [], components: [] }).catch(() => undefined);
      return;
    }
    await submitted.editReply({ content: result }).catch(() => undefined);
    await interaction.editReply({ content: reset ? "Reset complete. Select this guild and run `/setup start`." : "Uninstall complete — see the reply above.", embeds: [], components: [] }).catch(() => undefined);
    collector.stop("done");
    if (!reset && currentGuildScope()?.permissionRoles === undefined) await guild.leave().catch(() => undefined);
  };

  collector.on("end", bindGuildScope(async (_collected, reason) => {
    if (reason === "closed" || reason === "done") return;
    await interaction.editReply({ content: "Uninstall timed out after 5 minutes — nothing was changed. Run the command again if you want.", embeds: [], components: [] }).catch(() => undefined);
  }));
}
