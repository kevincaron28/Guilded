import { displayCharacterName } from "../services/character-display.js";
import { ChannelType, SlashCommandBuilder, type ChatInputCommandInteraction, type GuildMember, MessageFlags } from "discord.js";
import type { RaidRole } from "../generated/prisma/client.js";
import { prisma } from "../database.js";
import { hasCorePermission, hasPermission } from "../permissions.js";
import { runCoreWizard } from "./core-wizard.js";
import { runCoreEditor } from "./core-editor.js";
import { addedText, linkedLine, withPlayerCharacter, type PickedCharacter, type PlayerPrompt } from "./core-link-character.js";
import { saveCoreLoot } from "./core-loot.js";
import { asLootMode, describeRules, effectiveRules, LOOT_MODE_LABEL, LOOT_MODES } from "../services/core-rules.js";
import { executeCoreItems } from "./core-items.js";
import { executeCoreSheet } from "./core-sheet.js";
import { executeCoreCards } from "./core-cards.js";
import { coreSpotLabel, createRaidCoreService, ensureCoreDiscord, removeCoreRosterMessage, syncCoreRoster } from "../services/raid-core.js";
import { compactCoreChannels, coreChannelLanguage, deleteCoreDiscord, renameCoreDiscord } from "../services/core-channels.js";
import { setCoreOfficer } from "../services/core-officers.js";
import { guildService, memberLang, requireGuildContext } from "./context.js";
import { fillCoreWeeklyRaids, saveCoreWeeklySchedule } from "../services/core-weekly-raids.js";
import { parseWeeklySchedule } from "../services/core-weekly-time.js";
import { askHalfDay } from "./core-planning.js";

const coreService = createRaidCoreService(prisma);

const coreOption = (o: import("discord.js").SlashCommandStringOption) =>
  o.setName("core").setDescription("Raid core (start typing its name)").setAutocomplete(true).setRequired(true);
const roleOption = (o: import("discord.js").SlashCommandStringOption) =>
  o.setName("role").setDescription("Their role in the core (default DPS)").addChoices(
    { name: "Tank", value: "TANK" }, { name: "Healer", value: "HEALER" }, { name: "DPS", value: "DPS" });
const characterOption = (o: import("discord.js").SlashCommandStringOption) =>
  o.setName("character").setDescription("The character they bring to this core (one of their linked characters)").setAutocomplete(true);

export const coreCommand = new SlashCommandBuilder()
  .setName("core")
  .setDescription("Raid cores: named rosters whose members get priority at that core's raid signups.")
  .addSubcommand((sub) => sub.setName("setup").setDescription("Guided: name a raid core, pick its players from menus, choose its rules (Raid Leaders). Start here."))
  .addSubcommand((sub) => sub.setName("edit").setDescription("Change a core by clicking: add or move players, roles, the bench, remove, rename (Raid Leaders).")
    .addStringOption(coreOption)
    .addStringOption((o) => o.setName("realm").setDescription("Set the realm this core plays on (\"none\" clears it)").setDescriptionLocalizations({ fr: "Définir le royaume de ce core (« none » l'efface)" }).setMaxLength(60)))
  .addSubcommand((sub) => sub.setName("create").setDescription("Create a raid core with a command (Raid Leaders). /core setup is easier.")
    .addStringOption((o) => o.setName("name").setDescription("e.g. Tuesday MC core").setMinLength(2).setMaxLength(50).setRequired(true))
    .addStringOption((o) => o.setName("description").setDescription("Optional: goals, progression").setMaxLength(300))
    .addStringOption((o) => o.setName("schedule").setDescription("Auto raids, next 6 days: mardi 20h; jeudi 20h (server timezone)")
      .setDescriptionLocalizations({ fr: "Raids auto, 6 prochains jours : mardi 20h; jeudi 20h (heure du serveur)" }).setMaxLength(400))
    .addStringOption((o) => o.setName("realm").setDescription("The realm this core plays on").setDescriptionLocalizations({ fr: "Le royaume de ce core" }).setMaxLength(60)))
  .addSubcommand((sub) => sub.setName("add").setDescription("Add a player to a core (Raid Leaders).")
    .addStringOption(coreOption)
    .addUserOption((o) => o.setName("player").setDescription("Discord member").setRequired(true))
    .addStringOption(roleOption)
    .addBooleanOption((o) => o.setName("bench").setDescription("Put them on the bench (a replacement) instead of the main roster"))
    .addStringOption(characterOption))
  .addSubcommand((sub) => sub.setName("character").setDescription("Set the character a player brings to a core, or a backup character (Raid Leaders).")
    .addStringOption(coreOption)
    .addUserOption((o) => o.setName("player").setDescription("Discord member").setRequired(true))
    .addStringOption(characterOption)
    .addBooleanOption((o) => o.setName("backup").setDescription("Add it as a backup character (e.g. a healer alt) instead"))
    .addStringOption((o) => o.setName("role").setDescription("The backup's role (default DPS)").addChoices(
      { name: "Tank", value: "TANK" }, { name: "Healer", value: "HEALER" }, { name: "DPS", value: "DPS" }))
    .addBooleanOption((o) => o.setName("remove").setDescription("Remove that backup character")))
  .addSubcommand((sub) => sub.setName("remove").setDescription("Remove a player from a core (Raid Leaders).")
    .addStringOption(coreOption)
    .addUserOption((o) => o.setName("player").setDescription("Discord member").setRequired(true)))
  .addSubcommand((sub) => sub.setName("rules").setDescription("A core's point rules. Every core follows the guild's rules unless you change a value here.")
    .addStringOption(coreOption)
    .addIntegerOption((o) => o.setName("attendance").setDescription("EP for attending").setMinValue(0))
    .addIntegerOption((o) => o.setName("late").setDescription("EP for arriving late").setMinValue(0))
    .addIntegerOption((o) => o.setName("boss").setDescription("EP per boss killed").setMinValue(0))
    .addIntegerOption((o) => o.setName("clear").setDescription("Bonus EP for a full clear").setMinValue(0))
    .addIntegerOption((o) => o.setName("base_gp").setDescription("Base GP for this core's PR").setMinValue(0))
    .addIntegerOption((o) => o.setName("decay").setDescription("Decay percent for this core's /lead epgp decay").setMinValue(0).setMaxValue(100))
    .addStringOption((o) => o.setName("loot_mode").setDescription("How this core's loot is decided").addChoices(
      { name: "Follow the guild", value: "DEFAULT" }, ...LOOT_MODES.map((mode) => ({ name: LOOT_MODE_LABEL[mode], value: mode }))))
    .addIntegerOption((o) => o.setName("reserves").setDescription("Soft reserves per player (soft reserves mode, 1 to 5)").setMinValue(1).setMaxValue(5))
    .addIntegerOption((o) => o.setName("offspec_percent").setDescription("Share of the GP an off-spec winner pays (default 50)").setMinValue(0).setMaxValue(100))
    .addIntegerOption((o) => o.setName("min_ep").setDescription("EP needed before a player takes loot priority (0 = off)").setMinValue(0))
    .addStringOption((o) => o.setName("pool").setDescription("Points: shared guild pool, or this core's own pool (applies to future points)").addChoices(
      { name: "Shared guild pool", value: "shared" }, { name: "Its own pool", value: "separate" }))
    .addStringOption((o) => o.setName("schedule").setDescription("Weekly starts: mardi 20h; jeudi 20h. off = stop auto raids")
      .setDescriptionLocalizations({ fr: "Départs hebdomadaires : mardi 20h; jeudi 20h. off = arrêter les raids auto" }).setMaxLength(400))
    .addBooleanOption((o) => o.setName("reset").setDescription("Go back to the guild defaults for every rule (points already in a pool stay there)")))
  .addSubcommand((sub) => sub.setName("items").setDescription("Set GP prices for items (EPGP priority loot): for one core, or the whole guild (Raid Leaders).")
    .addStringOption((o) => o.setName("action").setDescription("What to do").setRequired(true).addChoices(
      { name: "List the prices", value: "list" }, { name: "Set one price", value: "set" }, { name: "Remove one price", value: "remove" },
      { name: "Import a list from a file", value: "import" }, { name: "Remove all prices", value: "clear" }))
    .addStringOption((o) => o.setName("core").setDescription("Raid core (default: the guild-wide prices every core uses)").setAutocomplete(true))
    .addStringOption((o) => o.setName("item").setDescription("Item name or id (to set or remove)").setMaxLength(100))
    .addIntegerOption((o) => o.setName("gp").setDescription("Price in GP (to set)").setMinValue(0).setMaxValue(100000))
    .addAttachmentOption((o) => o.setName("file").setDescription("Text or CSV file, one 'item = price' per line (to import)")))
  .addSubcommand((sub) => sub.setName("show").setDescription("Show one core's roster.")
    .addStringOption(coreOption))
  .addSubcommand((sub) => sub.setName("list").setDescription("All raid cores and how many players each has."))
  .addSubcommand((sub) => sub.setName("post").setDescription("Refresh the roster messages in the roster channel (Raid Leaders).")
    .addStringOption((o) => o.setName("core").setDescription("One core (default: all)").setAutocomplete(true)))
  .addSubcommand((sub) => sub.setName("rename").setDescription("Rename a core (Raid Leaders). Its raids, prices and roster follow.")
    .addStringOption(coreOption)
    .addStringOption((o) => o.setName("name").setDescription("New name").setMinLength(2).setMaxLength(50).setRequired(true)))
  .addSubcommand((sub) => sub.setName("compact").setDescription("Merge a core's channels into signups, raid log and officers (Raid Leaders).")
    .setDescriptionLocalizations({ fr: "Regrouper les salons d'un core : inscriptions, journal, officiers (RL)." })
    .addStringOption(coreOption))
  .addSubcommand((sub) => sub.setName("officer").setDescription("Give or take a core's officer role (Officers). They manage that core only.")
    .setDescriptionLocalizations({ fr: "Donner ou retirer le rôle officier d'un core (officiers). Il gère ce core seulement." })
    .addStringOption(coreOption)
    .addUserOption((o) => o.setName("player").setDescription("Discord member").setRequired(true))
    .addBooleanOption((o) => o.setName("remove").setDescription("Take the role off instead")))
  .addSubcommand((sub) => sub.setName("sheet").setDescription("Keep a Google Sheet filled with core rosters, attendance, loot and kills (Officers).")
    .addStringOption((o) => o.setName("action").setDescription("What to do").setRequired(true).addChoices(
      { name: "Create a new sheet", value: "create" }, { name: "Link a sheet", value: "link" }, { name: "Sync now", value: "sync" }, { name: "Status", value: "status" }, { name: "Unlink", value: "unlink" }))
    .addStringOption((o) => o.setName("url").setDescription("The sheet's link (to link)").setMaxLength(300)))
  .addSubcommand((sub) => sub.setName("cards").setDescription("Raid chat cards for boss kills and raid achievements (RL).")
    .addBooleanOption((o) => o.setName("enabled").setDescription("On or off"))
    .addChannelOption((o) => o.setName("channel").setDescription("Channel (default: chat-raid)").addChannelTypes(ChannelType.GuildText))
    .addBooleanOption((o) => o.setName("reset_channel").setDescription("Back to chat-raid")))
  .addSubcommand((sub) => sub.setName("delete").setDescription("Delete a core, its channels and role (Raid Leaders). Raid records and signups are kept.")
    .setDescriptionLocalizations({ fr: "Supprimer un core, ses salons et son rôle (RL). Les raids et inscriptions sont conservés." })
    .addStringOption(coreOption));

const DENIED = "Only Raid Leaders, Officers, Guild Masters, Administrators, or that core's officers can manage raid cores.";

// Raid Leaders and above change every core. A core's own officers change that core (the subcommands
// that name one core); making, deleting and the guild-wide prices stay with Raid Leaders.
const GUILD_WIDE = new Set(["setup", "create", "delete", "cards"]);
async function requireCoreManager(interaction: ChatInputCommandInteraction, guildId: string, subcommand: string): Promise<void> {
  const member = interaction.member as GuildMember | null;
  if (member && hasPermission(member, "raidLeader")) return;
  const value = interaction.options.getString("core");
  if (member && value && !GUILD_WIDE.has(subcommand)) {
    const core = await prisma.raidCore.findFirst({ where: { guildId, OR: [{ id: value }, { name: { equals: value, mode: "insensitive" } }] }, select: { officerRoleId: true } });
    if (hasCorePermission(member, core, subcommand === "rules" || subcommand === "items" ? "loot" : "roster", "raidLeader")) return;
  }
  throw new Error(DENIED);
}

// Who an officer is changing, for the message that asks for (or links) that player's character.
async function playerPrompt(interaction: ChatInputCommandInteraction, guildId: string, memberId: string): Promise<PlayerPrompt> {
  const user = interaction.options.getUser("player", true);
  const member = interaction.options.getMember("player");
  const core = await coreService.byIdOrName(guildId, interaction.options.getString("core", true));
  return { guildId, core: { id: core.id, name: core.name }, memberId, player: member && "displayName" in member ? member.displayName : user.displayName ?? user.username };
}

export async function executeCore(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const guildId = context.guildId;
  const subcommand = interaction.options.getSubcommand();
  // Only leadership changes a core; members join through the Apply button on its roster.
  if (["setup", "edit", "create", "add", "remove", "character", "post", "delete", "rules", "rename", "compact"].includes(subcommand)) await requireCoreManager(interaction, guildId, subcommand);
  if (subcommand === "officer") {
    // Who manages a core is the guild's decision: Officers and Guild Masters only.
    if (!interaction.member || !hasPermission(interaction.member as GuildMember, "officer")) {
      throw new Error("Only Officers, Guild Masters, or Administrators can give a core's officer role.");
    }
    if (!interaction.guild) throw new Error("Server only.");
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const core = await coreService.byIdOrName(guildId, interaction.options.getString("core", true));
    const target = interaction.options.getUser("player", true);
    const remove = interaction.options.getBoolean("remove") ?? false;
    const lang = (await guildService.getSettings(guildId))?.language === "fr" ? "fr" : "en";
    await interaction.editReply({ content: await setCoreOfficer(interaction.guild, prisma, core, target.id, !remove, interaction.user.id, lang) });
    return;
  }
  if (subcommand === "cards") {
    // Anyone can see the setting; changing it is for Raid Leaders (it covers every core).
    const changing = ["enabled", "channel", "reset_channel"].some((name) => interaction.options.get(name) !== null);
    if (changing) await requireCoreManager(interaction, guildId, subcommand);
    await executeCoreCards(interaction, guildId);
    return;
  }
  if (subcommand === "sheet") {
    await executeCoreSheet(interaction, guildId);
    return;
  }
  if (subcommand === "items") {
    // Anyone can look at the prices; changing them is for Raid Leaders (one core's prices: also its officers).
    if (interaction.options.getString("action", true) !== "list") await requireCoreManager(interaction, guildId, subcommand);
    await executeCoreItems(interaction, guildId);
    return;
  }

  if (subcommand === "setup") {
    await runCoreWizard(interaction);
    return;
  }

  if (subcommand === "edit" && interaction.options.getString("realm")) {
    const realm = interaction.options.getString("realm", true).trim();
    const core = await coreService.setRealm(guildId, interaction.options.getString("core", true), /^(none|aucun)$/i.test(realm) ? null : realm);
    await interaction.reply({ content: core.realm ? `**${core.name}** : royaume **${core.realm}**. Seuls les personnages de ce royaume peuvent s'y inscrire.` : `**${core.name}** : royaume effacé; celui que ses personnages partagent s'applique.`, flags: MessageFlags.Ephemeral });
    return;
  }

  if (subcommand === "edit") {
    await runCoreEditor(interaction, guildId, interaction.options.getString("core", true));
    return;
  }

  if (subcommand === "create") {
    let schedule = interaction.options.getString("schedule");
    parseWeeklySchedule(schedule ?? "");
    // Discord work (a role, a category, four channels) can take longer than the 3 s reply window.
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const settings = await guildService.getSettings(guildId);
    if (schedule) {
      schedule = await askHalfDay(interaction, interaction.user.id, interaction.id, schedule, settings?.language === "fr" ? "fr" : "en");
      if (schedule === null) { await interaction.editReply({ content: settings?.language === "fr" ? "Aucun core créé : la question a expiré. Relance la commande." : "No core was created: the question expired. Run the command again.", components: [] }); return; }
    }
    const created0 = await coreService.create(guildId, interaction.options.getString("name", true), interaction.options.getString("description"), schedule,
      { timezone: settings?.timezone ?? "America/Toronto", createdBy: interaction.user.id });
    const realm = interaction.options.getString("realm")?.trim();
    const core = realm ? await coreService.setRealm(guildId, created0.id, realm) : created0;
    const discord = await ensureCoreDiscord(interaction.guild, prisma, guildId, core.id, { strategies: "make" });
    const created = await fillCoreWeeklyRaids(prisma, guildId, core.id);
    const { runDiscordJobs } = await import("../services/discord-jobs.js");
    await runDiscordJobs(interaction.client);
    const made = await prisma.raidCore.findUnique({ where: { id: core.id } });
    const fr = settings?.language === "fr";
    const say = (en: string, french: string) => fr ? french : en;
    await interaction.editReply({
      content: say(`Core **${core.name}** created. Add your players with \`/core add\`.`, `Core **${core.name}** créé. Ajoute tes joueurs avec \`/core add\`.`)
        + (core.weeklySchedule ? say(`
📅 ${created.length} raid(s) prepared for the next 6 days. Schedule: **${core.schedule}** (${core.weeklyTimezone}). Next week is added automatically. Change the schedule with \`/core edit\`.`,
          `
📅 ${created.length} raid(s) préparé(s) pour les 6 prochains jours. Horaire : **${core.schedule}** (${core.weeklyTimezone}). La prochaine semaine s'ajoute automatiquement. Modifie l'horaire avec \`/core edit\`.`) : "")
        + (!core.weeklySchedule ? say(` Set the automatic schedule in \`/core edit\`, or create a raid with \`/lead create core:${core.name}\`.`, ` Configure l'horaire automatique dans \`/core edit\`, ou crée un raid avec \`/lead create core:${core.name}\`.`) : "")
        + (made?.categoryId ? say(` Its channels are ready${made.chatChannelId ? ` (<#${made.chatChannelId}>)` : ""}.`, ` Ses salons sont prêts${made.chatChannelId ? ` (<#${made.chatChannelId}>)` : ""}.`) : "")
        + (made?.strategyChannelId ? say(` Its officers write the boss plans in <#${made.strategyChannelId}>, which only this core reads.`, ` Ses officiers écrivent les stratégies de boss dans <#${made.strategyChannelId}>, que seul ce core lit.`) : "")
        + (discord.error ? say(` Its channels could not be made: ${discord.error} It uses the shared channels until then (\`/core edit\` > Create channels & role).`, ` Ses salons n'ont pas pu être créés : ${discord.error} Il utilise les salons communs en attendant (\`/core edit\` > Créer salons et rôle).`) : ""),
      components: []
    });
    return;
  }

  if (subcommand === "rename") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const before = await coreService.byIdOrName(guildId, interaction.options.getString("core", true));
    const renamed = await coreService.rename(guildId, before.id, interaction.options.getString("name", true));
    if (interaction.guild) await renameCoreDiscord(interaction.guild, renamed, await coreChannelLanguage(prisma, guildId), before.name);
    await syncCoreRoster(interaction.guild, prisma, guildId, renamed.id);
    await interaction.editReply({ content: `Renamed **${before.name}** to **${renamed.name}**. In game the new name arrives with the next companion upload.` });
    return;
  }

  if (subcommand === "compact") {
    if (!interaction.guild) throw new Error("Server only.");
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const target = await coreService.byIdOrName(guildId, interaction.options.getString("core", true));
    const result = await compactCoreChannels(interaction.guild, prisma, target.id, () => syncCoreRoster(interaction.guild, prisma, guildId, target.id));
    const fr = (await coreChannelLanguage(prisma, guildId)) === "fr";
    const say = (en: string, french: string) => (fr ? french : en);
    const lines = [result.alreadyCompact
      ? say(`**${target.name}** already uses the compact channels.`, `**${target.name}** utilise déjà les salons regroupés.`)
      : say(`**${target.name}** now uses 3 channels besides chat and voice.`, `**${target.name}** utilise maintenant 3 salons en plus du chat et de la voix.`),
    say(`Signups and roster: <#${result.kept.signups}>${result.rosterReposted ? " (roster re-posted and pinned)" : ""}`, `Inscriptions et roster : <#${result.kept.signups}>${result.rosterReposted ? " (roster republié et épinglé)" : ""}`),
    say(`Raid log and loot: <#${result.kept.raidLog}>`, `Journal et butin : <#${result.kept.raidLog}>`),
    say(`Officers, attendance and applications: <#${result.kept.officers}>`, `Officiers, présences et candidatures : <#${result.kept.officers}>`)];
    if (result.deleted.length) lines.push(say(`Deleted (only bot messages): ${result.deleted.join(", ")}`, `Supprimés (messages du bot seulement) : ${result.deleted.join(", ")}`));
    if (result.renamedOld.length) lines.push(say(`Kept because people wrote in them, renamed: ${result.renamedOld.map((row) => `<#${row.id}>`).join(", ")}`, `Gardés car des gens y ont écrit, renommés : ${result.renamedOld.map((row) => `<#${row.id}>`).join(", ")}`));
    await interaction.editReply({ content: lines.join("\n").slice(0, 1990) });
    return;
  }

  if (subcommand === "add" || subcommand === "remove") {
    const user = interaction.options.getUser("player", true);
    const target = await guildService.ensureMember(guildId, user.id, user.username);
    const role = (interaction.options.getString("role") ?? "DPS") as RaidRole;
    const bench = interaction.options.getBoolean("bench") ?? false;
    // No fitting linked character: the officer is asked for one (or links it) and the add goes on with this role and bench.
    const change = subcommand === "add"
      ? await withPlayerCharacter(interaction, () => playerPrompt(interaction, guildId, target.id), interaction.options.getString("character"),
        (character) => coreService.addMember(guildId, interaction.options.getString("core", true), target.id, role, bench, character))
      : { result: await coreService.removeMember(guildId, interaction.options.getString("core", true), target.id), picked: null };
    if (!change) return;
    const { result: core, picked } = change;
    await syncCoreRoster(interaction.guild, prisma, guildId, core.id);
    // Being in several cores is fine: say where else they are, so nobody thinks it was a move.
    const spots = subcommand === "add" ? await coreService.spotsOf(guildId, target.id) : [];
    const others = spots.filter((spot) => spot.coreId !== core.id);
    // Name the character the core got, also when the bot picked it (core's realm, then main).
    const added = spots.find((spot) => spot.coreId === core.id)?.character;
    const character = added ? displayCharacterName(added) : interaction.options.getString("character");
    if (picked) {
      await picked.done(addedText(picked, core.name, role, bench, others.map((spot) => `${spot.core.name}${spot.character ? ` (${displayCharacterName(spot.character)})` : ""}`).join(", ")));
      return;
    }
    await interaction.reply({
      content: subcommand === "add"
        ? `Added ${user.username} to **${core.name}**${character ? ` with ${character}` : ""}${interaction.options.getBoolean("bench") ? " (bench)" : ""}.`
          + (others.length ? ` Also in: ${others.map((spot) => `${spot.core.name}${spot.character ? ` (${displayCharacterName(spot.character)})` : ""}`).join(", ")}.` : "")
        : `Removed ${user.username} from **${core.name}**.`,
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  if (subcommand === "character") {
    const user = interaction.options.getUser("player", true);
    const target = await guildService.ensureMember(guildId, user.id, user.username);
    const coreValue = interaction.options.getString("core", true);
    const name = interaction.options.getString("character");
    let content: string;
    let coreId: string;
    // Asked (or linked) in a private message because the player had no fitting character: the result goes there.
    let picked: PickedCharacter | null = null;
    const say = (en: string, fr: string) => picked?.lang === "fr" ? fr : en;
    const ask = <T>(run: (character: string | null) => Promise<T>) => withPlayerCharacter(interaction, () => playerPrompt(interaction, guildId, target.id), name, run);
    if (interaction.options.getBoolean("backup") || interaction.options.getBoolean("remove")) {
      if (!name) throw new Error("Pick the backup character.");
      if (interaction.options.getBoolean("remove")) {
        const { core, character } = await coreService.removeBackup(guildId, coreValue, target.id, name);
        content = `${displayCharacterName(character)} is no longer a backup of ${user.username} in **${core.name}**.`;
        coreId = core.id;
      } else {
        const role = (interaction.options.getString("role") ?? "DPS") as RaidRole;
        const change = await ask((wanted) => coreService.addBackup(guildId, coreValue, target.id, wanted ?? name, role));
        if (!change) return;
        const { core, character } = change.result;
        picked = change.picked;
        content = say(`${user.username} can also bring **${displayCharacterName(character)}** (${role}) to **${core.name}**.`, `${user.username} peut aussi amener **${displayCharacterName(character)}** (${role}) dans **${core.name}**.`);
        coreId = core.id;
      }
    } else {
      // No character clears it: the roster then shows only their name.
      const change = await ask((wanted) => coreService.setCharacter(guildId, coreValue, target.id, wanted));
      if (!change) return;
      const { core, character } = change.result;
      picked = change.picked;
      content = character ? say(`${user.username} brings **${displayCharacterName(character)}** to **${core.name}**.`, `${user.username} amène **${displayCharacterName(character)}** dans **${core.name}**.`)
        : `Cleared the character for ${user.username} in **${core.name}**.`;
      coreId = core.id;
    }
    await syncCoreRoster(interaction.guild, prisma, guildId, coreId);
    if (picked) await picked.done(linkedLine(picked) + content);
    else await interaction.reply({ content, flags: MessageFlags.Ephemeral });
    return;
  }

  if (subcommand === "rules") {
    const core = await coreService.byIdOrName(guildId, interaction.options.getString("core", true));
    const settings = await guildService.getSettings(guildId);
    const number = (name: string) => interaction.options.getInteger(name);
    const data: Record<string, number | string | boolean | null> = {};
    if (interaction.options.getBoolean("reset")) {
      Object.assign(data, { attendanceEp: null, lateEp: null, bossEp: null, completionEp: null, baseGp: null, decayPercent: null, lootMode: null, reservesPerPlayer: null, offspecPercent: null, minEp: null });
    } else {
      for (const [option, field] of [["attendance", "attendanceEp"], ["late", "lateEp"], ["boss", "bossEp"], ["clear", "completionEp"], ["base_gp", "baseGp"]] as const) {
        if (number(option) !== null) data[field] = number(option);
      }
      if (number("decay") !== null) data["decayPercent"] = (number("decay") ?? 0) / 100;
      if (number("reserves") !== null) data["reservesPerPlayer"] = number("reserves");
      if (number("offspec_percent") !== null) data["offspecPercent"] = number("offspec_percent");
      if (number("min_ep") !== null) data["minEp"] = number("min_ep");
      const mode = interaction.options.getString("loot_mode");
      if (mode) data["lootMode"] = mode === "DEFAULT" ? null : mode;
    }
    let schedule = interaction.options.getString("schedule");
    if (schedule !== null) parseWeeklySchedule(schedule);
    const pool = interaction.options.getString("pool");
    if (settings?.coreLootOnly) {
      if (pool === "shared") throw new Error("Chaque core garde ses propres EP/GP : le pool partagé est désactivé.");
      if (interaction.options.getString("loot_mode") === "DEFAULT") throw new Error(settings.language === "fr" ? "Sur ce serveur, chaque core a sa propre méthode de butin : choisis-en une." : "On this server every core has its own loot method: pick one.");
      data["separatePool"] = true;
      if (data["lootMode"] === null) data["lootMode"] = core.lootMode ?? settings.lootMode;
    }
    if (pool === "separate" && !core.separatePool) data["separatePool"] = true;
    if (pool === "shared" && core.separatePool) {
      // Going back to the shared pool would strand the points already in the core's pool.
      const stranded = await prisma.epgpTransaction.count({ where: { guildId, coreId: core.id } });
      if (stranded > 0) throw new Error(`${core.name} already has ${stranded} entries in its own pool. Those points would disappear from view, so it stays separate.`);
      data["separatePool"] = false;
    }
    if (schedule !== null) await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (schedule) {
      schedule = await askHalfDay(interaction, interaction.user.id, interaction.id, schedule, settings?.language === "fr" ? "fr" : "en");
      if (schedule === null) { await interaction.editReply({ content: settings?.language === "fr" ? "Rien n'a changé : la question a expiré. Relance la commande." : "Nothing changed: the question expired. Run the command again.", components: [] }); return; }
    }
    // The method goes through the same save as the core card's button, so the card, the raids and the recruiting post follow.
    const lootMode = data["lootMode"] as string | null | undefined;
    delete data["lootMode"];
    if (schedule === null) await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    let updated = Object.keys(data).length ? await prisma.raidCore.update({ where: { id: core.id }, data }) : core;
    const lootNote = lootMode === undefined || lootMode === core.lootMode ? null
      : await saveCoreLoot(interaction.guild, guildId, core.id, lootMode === null ? null : asLootMode(lootMode), interaction.user.id);
    if (lootMode !== undefined) updated = { ...updated, lootMode };
    // A new number of reserves shows on the core card too.
    if (lootNote === null && Object.keys(data).length) await syncCoreRoster(interaction.guild, prisma, guildId, core.id);
    if (schedule !== null) {
      updated = { ...updated, ...await saveCoreWeeklySchedule(prisma, guildId, core.id, schedule, interaction.user.id) };
      await fillCoreWeeklyRaids(prisma, guildId, core.id);
      await syncCoreRoster(interaction.guild, prisma, guildId, core.id);
      const { runDiscordJobs } = await import("../services/discord-jobs.js");
      await runDiscordJobs(interaction.client);
    }
    const note = pool === "separate" && data["separatePool"] === true
      ? "\nFrom now on this core's raids pay EP and GP into its own pool (`/epgp balance core:...`). Points already in the guild pool stay there."
      : "";
    const content = (lootNote ? `${lootNote}\n\n` : "") + describeRules(effectiveRules(settings, updated), core.name) + note + (schedule !== null
      ? `\n📅 ${updated.weeklySchedule ? `${updated.schedule} (${updated.weeklyTimezone}) — inscriptions des 6 prochains jours, renouvelées automatiquement.` : "Création automatique arrêtée."} Les raids déjà affichés gardent leurs inscriptions; annule-les avec /lead cancel au besoin.` : "");
    await interaction.editReply({ content: content.slice(0, 2000), components: [] });
    return;
  }

  if (subcommand === "show") {
    const core = await coreService.byIdOrName(guildId, interaction.options.getString("core", true));
    const byRole = (role: RaidRole) => core.members.filter((entry) => entry.role === role && !entry.bench).map(coreSpotLabel).join(", ") || "—";
    const benchNames = core.members.filter((entry) => entry.bench).map((entry) => `${coreSpotLabel(entry)} (${entry.role})`).join(", ");
    const backupNames = core.members.flatMap((entry) => entry.backups.map((backup) => `${entry.member.displayName} · ${displayCharacterName(backup.character)} (${backup.role})`)).join(", ");
    const rules = describeRules(effectiveRules(await guildService.getSettings(guildId), core), core.name);
    await interaction.reply({
      content: `${core.description ? `${core.description}\n` : ""}${rules}\n🛡️ Tanks: ${byRole("TANK")}\n💚 Healers: ${byRole("HEALER")}\n⚔️ DPS: ${byRole("DPS")}${benchNames ? `
🪑 Bench: ${benchNames}` : ""}${backupNames ? `
🔁 Backups: ${backupNames}` : ""}`,
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  if (subcommand === "list") {
    const cores = await coreService.list(guildId);
    const fr = await memberLang(guildId) === "fr";
    const me = await prisma.member.findFirst({ where: { guildId, discordUserId: interaction.user.id }, select: { id: true } });
    // The cores you are in, with your role and character there.
    const mine = (core: (typeof cores)[number]) => {
      const spot = me ? core.members.find((entry) => entry.memberId === me.id) : undefined;
      if (!spot) return "";
      const state = spot.trial ? (fr ? ", à l'essai" : ", trial") : spot.bench ? (fr ? ", réserviste" : ", bench") : "";
      return ` · ${fr ? "toi :" : "you:"} ${spot.role}${spot.character ? ` (${displayCharacterName(spot.character)})` : ""}${state}`;
    };
    await interaction.reply({
      content: cores.length
        ? cores.map((core) => `• **${core.name}** — ${core.members.length} ${fr ? "joueur" : "player"}${core.members.length === 1 ? "" : "s"}, ${core._count.raids} raid${core._count.raids === 1 ? "" : "s"}${mine(core)}`).join("\n").slice(0, 1990)
        : fr ? "Aucun core pour l'instant. Crée-en un avec `/core setup`." : "No raid cores yet. Create one with `/core setup`.",
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  if (subcommand === "post") {
    const value = interaction.options.getString("core");
    const cores = value ? [await coreService.byIdOrName(guildId, value)] : await coreService.list(guildId);
    let posted = 0;
    for (const core of cores) if (await syncCoreRoster(interaction.guild, prisma, guildId, core.id)) posted++;
    await interaction.reply({ content: `Refreshed ${posted} roster message${posted === 1 ? "" : "s"} in each core's roster channel.`, flags: MessageFlags.Ephemeral });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const toDelete = await coreService.byIdOrName(guildId, interaction.options.getString("core", true));
  const pooled = toDelete.separatePool ? await prisma.epgpTransaction.count({ where: { guildId, coreId: toDelete.id } }) : 0;
  if (pooled > 0) throw new Error(`${toDelete.name} has ${pooled} entries in its own point pool. Deleting it would orphan them, so it can't be deleted while it keeps its own points.`);
  const hasDiscord = [toDelete.roleId, toDelete.categoryId, toDelete.rosterChannelId, toDelete.signupChannelId,
    toDelete.lootChannelId, toDelete.raidLogChannelId, toDelete.chatChannelId, toDelete.voiceChannelId, toDelete.officerChannelId, toDelete.strategyChannelId, toDelete.officerRoleId].some(Boolean);
  if (hasDiscord && !interaction.guild) throw new Error("I could not access this Discord server. The core was kept; retry /core delete in the server.");
  const cleanup = hasDiscord && interaction.guild ? await deleteCoreDiscord(interaction.guild, toDelete) : { removed: 0, failed: [] };
  if (cleanup.failed.length > 0) {
    await interaction.editReply({ content: `Could not finish deleting **${toDelete.name}**. The core was kept so you can retry \`/core delete\`. Give the bot Manage Channels and Manage Roles, and place its role above the core role. Could not remove: ${cleanup.failed.join(", ")}.`.slice(0, 1990) });
    return;
  }
  const core = await coreService.remove(guildId, toDelete.id);
  await removeCoreRosterMessage(interaction.guild, prisma, guildId, core.rosterMessageId, core.rosterChannelId);
  // Run from inside the core's own channel, the reply's channel is already gone (Discord 10003/10008): the core is deleted, so that is not a failure.
  try {
    await interaction.editReply({ content: `Deleted raid core **${core.name}**.`
      + (cleanup.removed ? ` Removed ${cleanup.removed} Discord channels/categories/roles.` : "") });
  } catch (error) {
    const code = (error as { code?: unknown }).code;
    if (code !== 10003 && code !== 10008) throw error;
  }
}
