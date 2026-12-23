import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, ModalBuilder, SlashCommandBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle,
  type ButtonInteraction, type ChatInputCommandInteraction, type GuildMember, type GuildTextBasedChannel, type ModalSubmitInteraction, type StringSelectMenuInteraction
} from "discord.js";
import { prisma } from "../database.js";
import { config } from "../config.js";
import { hasPermission } from "../permissions.js";
import {
  COMMUNITY_STREAMER, MAX_COMMUNITY_STREAMS, MAX_STREAMS_PER_MEMBER, PLATFORM_NAMES, addStream, providersFromEnv, resolveYouTubeHandle, streamUrl,
  type AddResult, type StreamPlatform
} from "../services/stream-alerts.js";
import { BRAND } from "../brand.js";

// Go-live announcements (7 December 2026, owner): members add their stream with the pinned buttons in the streams
// channel (/setup > Streams) or with /community stream; officers can add or remove anyone's. Per Discord server.

export const STREAM_PREFIX = "streams:";
export const streamProviders = providersFromEnv(config);
export const enabledPlatforms = (): StreamPlatform[] => streamProviders.providers.map((p) => p.platform);

type Lang = "en" | "fr";
const langOf = async (discordId: string | null): Promise<Lang> => {
  if (!discordId) return "en";
  const row = await prisma.streamAnnounceConfig.findUnique({ where: { discordId }, select: { lang: true } }).catch(() => null);
  return row?.lang === "fr" ? "fr" : "en";
};

const platformList = (lang: Lang) => {
  const on = enabledPlatforms().map((p) => PLATFORM_NAMES[p]);
  return on.length ? on.join(", ") : (lang === "fr" ? "aucune pour l'instant" : "none yet");
};

export function addResultText(result: AddResult, lang: Lang, community = false): string {
  const fr = lang === "fr";
  if (result.ok) {
    const link = streamUrl(result.platform, result.login);
    if (community) return fr ? `✅ Streamer de la communauté ajouté : **${result.displayName}** sur ${PLATFORM_NAMES[result.platform]} (<${link}>). Le bot l'annonce dans le salon des streams quand il joue à WoW en direct, sans mentionner le rôle.`
      : `✅ Community streamer added: **${result.displayName}** on ${PLATFORM_NAMES[result.platform]} (<${link}>). The bot announces it in the streams channel when they stream WoW, without pinging the role.`;
    return fr ? `✅ Ajouté : **${result.displayName}** sur ${PLATFORM_NAMES[result.platform]} (<${link}>). Le bot l'annonce dans le salon des streams quand le direct commence.`
      : `✅ Added: **${result.displayName}** on ${PLATFORM_NAMES[result.platform]} (<${link}>). The bot announces it in the streams channel when the stream starts.`;
  }
  switch (result.reason) {
    case "invalid": return fr ? "Je ne reconnais pas ce lien. Colle le lien de ta chaîne (twitch.tv/nom, kick.com/nom ou youtube.com/@nom) ou ton nom Twitch." : "I don't recognize that. Paste your channel link (twitch.tv/name, kick.com/name or youtube.com/@name) or your Twitch name.";
    case "platform-off": return fr ? `Cette plateforme n'est pas encore active sur le bot. Plateformes actives : ${platformList(lang)}.` : `That platform isn't turned on for the bot yet. Active platforms: ${platformList(lang)}.`;
    case "not-found": return fr ? "Aucune chaîne YouTube avec ce @nom." : "No YouTube channel has that @handle.";
    case "taken": if (result.takenBy === COMMUNITY_STREAMER) return fr ? "Cette chaîne est déjà suivie comme streamer de la communauté." : "That channel is already followed as a community streamer.";
      return fr ? `<@${result.takenBy}> a déjà ajouté cette chaîne. Un officier peut la retirer.` : `<@${result.takenBy}> already added that channel. An officer can remove it.`;
    case "member-limit": if (community) return fr ? `Maximum ${MAX_COMMUNITY_STREAMS} streamers de la communauté. Retires-en un d'abord.` : `At most ${MAX_COMMUNITY_STREAMS} community streamers. Remove one first.`;
      return fr ? `Maximum ${MAX_STREAMS_PER_MEMBER} chaînes par membre. Retires-en une d'abord.` : `At most ${MAX_STREAMS_PER_MEMBER} channels per member. Remove one first.`;
    case "server-limit": return fr ? "Ce serveur a atteint la limite de chaînes suivies." : "This server has reached its limit of followed channels.";
  }
}

const resolveHandle = (handle: string) => streamProviders.youtubeKey ? resolveYouTubeHandle(streamProviders.youtubeKey, handle) : Promise.resolve(null);

// ----- /community stream -----

export const streamCommand = new SlashCommandBuilder()
  .setName("stream")
  .setDescription("Go-live announcements for your Twitch, Kick or YouTube channel.")
  .addSubcommand((sub) => sub.setName("add").setDescription("Announce my stream when I go live.")
    .addStringOption((o) => o.setName("link").setDescription("Channel link or Twitch name").setRequired(true).setMaxLength(200))
    .addUserOption((o) => o.setName("member").setDescription("Officers: someone else's stream"))
    .addBooleanOption((o) => o.setName("community").setDescription("Officers: a streamer who is not a member")))
  .addSubcommand((sub) => sub.setName("remove").setDescription("Stop announcing a stream.")
    .addStringOption((o) => o.setName("link").setDescription("Channel link or name (empty: all of them)").setMaxLength(200))
    .addUserOption((o) => o.setName("member").setDescription("Officers: someone else's stream"))
    .addBooleanOption((o) => o.setName("community").setDescription("Officers: a community streamer")))
  .addSubcommand((sub) => sub.setName("list").setDescription("Streams this server announces."));

export async function executeStream(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guildId || !interaction.guild) return;
  const discordId = interaction.guildId;
  const lang = await langOf(discordId);
  const fr = lang === "fr";
  const sub = interaction.options.getSubcommand();
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const other = interaction.options.getUser("member");
  const community = sub !== "list" && interaction.options.getBoolean("community") === true;
  if (community || (other && other.id !== interaction.user.id)) {
    const member = interaction.member ? await interaction.guild.members.fetch(interaction.user.id).catch(() => null) : null;
    if (!member || !hasPermission(member as GuildMember, "officer")) {
      await interaction.editReply(community
        ? (fr ? "Seuls les officiers peuvent gérer les streamers de la communauté." : "Only officers can manage community streamers.")
        : (fr ? "Seuls les officiers peuvent gérer la chaîne de quelqu'un d'autre." : "Only officers can manage someone else's stream."));
      return;
    }
  }
  const userId = community ? COMMUNITY_STREAMER : other?.id ?? interaction.user.id;

  if (sub === "list") {
    const rows = await prisma.streamAccount.findMany({ where: { discordId }, orderBy: { createdAt: "asc" }, take: 60 });
    if (!rows.length) {
      await interaction.editReply(fr ? "Aucune chaîne n'est suivie. Ajoute la tienne avec /community stream add." : "No channels followed yet. Add yours with /community stream add.");
      return;
    }
    const lines = rows.map((r) => `${r.liveId ? "🔴" : "•"} ${r.userId === COMMUNITY_STREAMER ? (fr ? "Communauté" : "Community") : `<@${r.userId}>`} · ${PLATFORM_NAMES[r.platform as StreamPlatform] ?? r.platform} · [${r.displayName}](<${streamUrl(r.platform as StreamPlatform, r.login)}>)`);
    await interaction.editReply({ content: lines.join("\n").slice(0, 1900), allowedMentions: { parse: [] } });
    return;
  }

  if (sub === "add") {
    const result = await addStream(prisma, { discordId, userId, addedBy: interaction.user.id, input: interaction.options.getString("link", true), enabled: enabledPlatforms(), resolveHandle });
    await interaction.editReply({ content: addResultText(result, lang, community), allowedMentions: { parse: [] } });
    return;
  }

  // remove
  const link = interaction.options.getString("link");
  if (community && !link?.trim()) {
    await interaction.editReply(fr ? "Indique le lien ou le nom du streamer de la communauté à retirer." : "Give the link or name of the community streamer to remove.");
    return;
  }
  const rows = await prisma.streamAccount.findMany({ where: { discordId, userId } });
  const text = link?.trim().toLowerCase();
  const gone = text ? rows.filter((r) => r.login.toLowerCase() === text || r.displayName.toLowerCase() === text || text.includes(r.login.toLowerCase())) : rows;
  if (!gone.length) {
    await interaction.editReply(fr ? "Aucune chaîne correspondante." : "No matching channel.");
    return;
  }
  await prisma.streamAccount.deleteMany({ where: { id: { in: gone.map((r) => r.id) } } });
  await interaction.editReply(fr ? `Retiré : ${gone.map((r) => r.displayName).join(", ")}.` : `Removed: ${gone.map((r) => r.displayName).join(", ")}.`);
}

// ----- The pinned panel in the streams channel -----

export function streamPanel(lang: Lang, pingRoleId: string | null) {
  const fr = lang === "fr";
  const embed = {
    title: fr ? "🔴 Streams de la communauté" : "🔴 Community streams",
    color: BRAND.colors.gold,
    description: (fr
      ? [`Tu streames? Appuie sur **Ajouter mon stream** et colle le lien de ta chaîne. Le bot publie ici quand tu passes en direct, une fois par direct.`,
        `Plateformes : ${platformList(lang)}.`, `Tu quittes le serveur : ta chaîne est retirée toute seule.`, `Aussi : /community stream add, remove, list.`,
        `Officiers : ajoutez un streamer connu qui n'est pas membre avec /community stream add community:True. Il est annoncé quand il joue à WoW, sans mention.`]
      : [`Do you stream? Press **Add my stream** and paste your channel link. The bot posts here when you go live, once per stream.`,
        `Platforms: ${platformList(lang)}.`, `If you leave the server, your channel is removed automatically.`, `Also: /community stream add, remove, list.`,
        `Officers: add a well-known streamer who isn't a member with /community stream add community:True. They're announced when they stream WoW, without a ping.`]).join("\n\n"),
  };
  const buttons = [
    new ButtonBuilder().setCustomId(`${STREAM_PREFIX}add`).setLabel(fr ? "Ajouter mon stream" : "Add my stream").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${STREAM_PREFIX}remove`).setLabel(fr ? "Retirer mon stream" : "Remove my stream").setStyle(ButtonStyle.Secondary)
  ];
  if (pingRoleId) buttons.push(new ButtonBuilder().setCustomId(`${STREAM_PREFIX}ping`).setLabel(fr ? "Me notifier" : "Notify me").setEmoji("🔔").setStyle(ButtonStyle.Secondary));
  return { embeds: [embed], components: [new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons)] };
}

/** Posts (or refreshes) the pinned panel in the server's streams channel. */
export async function ensureStreamPanel(channel: GuildTextBasedChannel, discordId: string): Promise<void> {
  const row = await prisma.streamAnnounceConfig.findUnique({ where: { discordId } });
  if (!row) return;
  const lang: Lang = row.lang === "fr" ? "fr" : "en";
  const panel = streamPanel(lang, row.pingRoleId);
  if (row.panelMessageId) {
    const existing = await channel.messages.fetch(row.panelMessageId).catch(() => null);
    if (existing && await existing.edit(panel).then(() => true, () => false)) return;
  }
  const message = await channel.send(panel);
  await message.pin().catch(() => undefined);
  await prisma.streamAnnounceConfig.update({ where: { discordId }, data: { panelMessageId: message.id } });
}

export async function handleStreamComponent(interaction: ButtonInteraction | ModalSubmitInteraction | StringSelectMenuInteraction): Promise<void> {
  if (!interaction.guildId || !interaction.guild) return;
  const discordId = interaction.guildId;
  const lang = await langOf(discordId);
  const fr = lang === "fr";
  const action = interaction.customId.slice(STREAM_PREFIX.length);

  if (interaction.isButton() && action === "add") {
    const input = new TextInputBuilder().setCustomId("link").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(200)
      .setLabel(fr ? "Lien de ta chaîne ou nom Twitch" : "Your channel link or Twitch name")
      .setPlaceholder("twitch.tv/name · kick.com/name · youtube.com/@name");
    await interaction.showModal(new ModalBuilder().setCustomId(`${STREAM_PREFIX}add-modal`).setTitle(fr ? "Ajouter mon stream" : "Add my stream")
      .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input)));
    return;
  }
  if (interaction.isModalSubmit() && action === "add-modal") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const result = await addStream(prisma, { discordId, userId: interaction.user.id, addedBy: interaction.user.id, input: interaction.fields.getTextInputValue("link"), enabled: enabledPlatforms(), resolveHandle });
    await interaction.editReply({ content: addResultText(result, lang), allowedMentions: { parse: [] } });
    return;
  }
  if (interaction.isButton() && action === "remove") {
    const rows = await prisma.streamAccount.findMany({ where: { discordId, userId: interaction.user.id } });
    if (!rows.length) {
      await interaction.reply({ content: fr ? "Tu n'as aucune chaîne ici." : "You have no channel here.", flags: MessageFlags.Ephemeral });
      return;
    }
    if (rows.length === 1) {
      await prisma.streamAccount.delete({ where: { id: rows[0]!.id } }).catch(() => undefined);
      await interaction.reply({ content: fr ? `Retiré : ${rows[0]!.displayName}.` : `Removed: ${rows[0]!.displayName}.`, flags: MessageFlags.Ephemeral });
      return;
    }
    const menu = new StringSelectMenuBuilder().setCustomId(`${STREAM_PREFIX}remove-pick`).setMinValues(1).setMaxValues(rows.length)
      .setPlaceholder(fr ? "Chaînes à retirer" : "Channels to remove")
      .addOptions(rows.map((r) => ({ label: `${r.displayName} · ${PLATFORM_NAMES[r.platform as StreamPlatform] ?? r.platform}`.slice(0, 100), value: r.id })));
    await interaction.reply({ components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)], flags: MessageFlags.Ephemeral });
    return;
  }
  if (interaction.isStringSelectMenu() && action === "remove-pick") {
    const count = (await prisma.streamAccount.deleteMany({ where: { discordId, userId: interaction.user.id, id: { in: interaction.values } } })).count;
    await interaction.update({ content: fr ? `${count} chaîne(s) retirée(s).` : `Removed ${count} channel(s).`, components: [] });
    return;
  }
  if (interaction.isButton() && action === "ping") {
    const row = await prisma.streamAnnounceConfig.findUnique({ where: { discordId } });
    const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
    if (!row?.pingRoleId || !member) {
      await interaction.reply({ content: fr ? "Aucun rôle de notification n'est choisi." : "No notification role is set.", flags: MessageFlags.Ephemeral });
      return;
    }
    const has = member.roles.cache.has(row.pingRoleId);
    const ok = await (has ? member.roles.remove(row.pingRoleId) : member.roles.add(row.pingRoleId)).then(() => true, () => false);
    const content = !ok ? (fr ? "Le bot ne peut pas donner ce rôle (il doit être sous le rôle du bot)." : "The bot can't give that role (it must be below the bot's role).")
      : has ? (fr ? "🔕 Tu ne seras plus notifié des directs." : "🔕 You won't be pinged for streams any more.")
      : (fr ? "🔔 Tu seras notifié quand un membre passe en direct." : "🔔 You'll be pinged when a member goes live.");
    await interaction.reply({ content, flags: MessageFlags.Ephemeral });
  }
}

