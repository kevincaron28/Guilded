import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, PermissionFlagsBits, SlashCommandBuilder, type ButtonInteraction, type ChatInputCommandInteraction, type Client, type SlashCommandStringOption, type TextBasedChannel } from "discord.js";
import { config } from "../config.js";
import { prisma } from "../database.js";
import { parseWebhookUrl } from "../services/item-preview-webhook.js";
import { sealSecret } from "../services/secret-box.js";
import { enableAfterStepZero, parseStepZeroButton, runStepZero, stepZeroButtons, type BotWebhook } from "../services/item-preview-step0.js";
import { botOwnerId } from "./owner-season.js";

// /guilded-previews: the bot owner switches Discord-only item previews on or off for a server
// (docs/ITEM_PREVIEWS.md). Owner's server only (services/owner-commands.ts): channels are given by id. Off by default everywhere.
export const OWNER_PREVIEWS_COMMAND = "guilded-previews";

const channelIdOption = (description: string) => (o: SlashCommandStringOption) => o.setName("channel_id").setDescription(description).setRequired(true).setMinLength(15).setMaxLength(25);
const serverIdOption = (o: SlashCommandStringOption) => o.setName("server_id").setDescription("Server id (right-click the server > Copy Server ID)").setRequired(true).setMinLength(15).setMaxLength(25);

export const ownerPreviewsCommand = new SlashCommandBuilder()
  .setName(OWNER_PREVIEWS_COMMAND)
  .setDescription("Bot owner: Discord-only item previews for a linked WoW chat channel")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand(sub => sub.setName("test").setDescription("Step 0: test embed through a temporary webhook, then turn previews on if it passes")
    .addStringOption(channelIdOption("Id of the Blizzard-linked guild chat channel (Copy Channel ID)")))
  .addSubcommand(sub => sub.setName("enable").setDescription("Turn previews on with a webhook you created for the channel")
    .addStringOption(channelIdOption("Id of the linked chat channel to watch (Copy Channel ID)"))
    .addStringOption(o => o.setName("webhook_url").setDescription("Webhook URL of that channel (stored encrypted)").setRequired(true)))
  .addSubcommand(sub => sub.setName("disable").setDescription("Turn previews off (keeps the stored webhook)").addStringOption(serverIdOption))
  .addSubcommand(sub => sub.setName("delete").setDescription("Turn previews off and erase the stored webhook").addStringOption(serverIdOption))
  .addSubcommand(sub => sub.setName("status").setDescription("Show whether previews are on").addStringOption(serverIdOption));

/** A text channel of any server the bot is in, by id: the command runs in the owner's server, the channel is in a guild's. */
async function serverChannel(client: Client, channelId: string | null): Promise<(TextBasedChannel & { guildId: string }) | null> {
  if (!channelId || !/^\d{15,25}$/.test(channelId.trim())) return null;
  const channel = await client.channels.fetch(channelId.trim()).catch(() => null);
  return channel?.isTextBased() && "guildId" in channel && typeof channel.guildId === "string" ? channel as TextBasedChannel & { guildId: string } : null;
}

export async function executeOwnerPreviews(interaction: ChatInputCommandInteraction): Promise<void> {
  const reply = (content: string) => interaction.reply({ content, flags: MessageFlags.Ephemeral });
  if (interaction.user.id !== await botOwnerId(interaction.client)) { await reply("Only the Guilded bot's owner can change item previews."); return; }
  const sub = interaction.options.getSubcommand();
  if (sub === "test") { await runTest(interaction); return; }

  if (sub === "enable") {
    if (!config.ITEM_PREVIEW_SECRET) { await reply("Set ITEM_PREVIEW_SECRET (32+ random characters) in the bot's environment first; the webhook is stored encrypted with it."); return; }
    if (!config.MESSAGE_CONTENT_INTENT) { await reply("Previews need MESSAGE_CONTENT_INTENT=true and the Message Content switch in the Developer Portal."); return; }
    const parts = parseWebhookUrl(interaction.options.getString("webhook_url", true));
    if (!parts) { await reply("That does not look like a Discord webhook URL."); return; }
    const channel = await serverChannel(interaction.client, interaction.options.getString("channel_id", true));
    if (!channel) { await reply("I can't see a text channel with that id. Right-click the channel > Copy Channel ID, in a server I'm in."); return; }
    const guildId = channel.guildId;
    const data = { channelId: channel.id, webhookId: parts.id, webhookSealed: sealSecret(config.ITEM_PREVIEW_SECRET, interaction.options.getString("webhook_url", true).trim()), enabled: true, disabledReason: null, createdBy: interaction.user.id };
    await prisma.itemPreviewConfig.upsert({ where: { discordGuildId: guildId }, create: { discordGuildId: guildId, ...data }, update: data });
    await reply(`Item previews are on for <#${channel.id}>. Run the two live tests in docs/ITEM_PREVIEWS.md before relying on it. Delete the message containing the webhook URL from your Discord client history if you can.`);
    return;
  }
  const guildId = interaction.options.getString("server_id")?.trim() ?? "";
  if (!/^\d{15,25}$/.test(guildId)) { await reply("Give a valid server id."); return; }
  if (sub === "disable") {
    const done = await prisma.itemPreviewConfig.updateMany({ where: { discordGuildId: guildId }, data: { enabled: false, disabledReason: "turned off by the owner" } });
    await reply(done.count ? "Item previews are off." : "Item previews were not set up.");
    return;
  }
  if (sub === "delete") {
    const done = await prisma.itemPreviewConfig.deleteMany({ where: { discordGuildId: guildId } });
    await reply(done.count ? "Item previews are off and the stored webhook is erased. Also delete the webhook in Discord (Channel settings > Integrations)." : "Nothing was stored.");
    return;
  }
  const row = await prisma.itemPreviewConfig.findUnique({ where: { discordGuildId: guildId } });
  await reply(!row ? "Item previews: not set up (off)." : row.enabled ? `Item previews: ON for <#${row.channelId}>.` : `Item previews: OFF${row.disabledReason ? ` (${row.disabledReason})` : ""}.`);
}

type HookChannel = TextBasedChannel & { createWebhook(options: { name: string; reason?: string }): Promise<{ id: string; url: string; delete(reason?: string): Promise<unknown> }> };
async function hookFactory(channel: TextBasedChannel | null | undefined) {
  if (!channel || !("createWebhook" in channel)) throw new Error("no webhooks here");
  return async (_channelId: string, name: string): Promise<BotWebhook> => {
    const hook = await (channel as HookChannel).createWebhook({ name, reason: "Guilded item previews (owner command)" });
    return { id: hook.id, url: hook.url, remove: async () => { await hook.delete("Guilded item previews (owner command)"); } };
  };
}

/** /guilded-previews test: step 0 of docs/ITEM_PREVIEWS.md in one command. */
async function runTest(interaction: ChatInputCommandInteraction): Promise<void> {
  const reply = (content: string) => interaction.editReply({ content });
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  if (!config.ITEM_PREVIEW_SECRET) { await reply("Set ITEM_PREVIEW_SECRET (32+ random characters) in the bot's environment first; the webhook is stored encrypted with it."); return; }
  if (!config.MESSAGE_CONTENT_INTENT) { await reply("Previews need MESSAGE_CONTENT_INTENT=true and the Message Content switch in the Developer Portal."); return; }
  const channel = await serverChannel(interaction.client, interaction.options.getString("channel_id", true));
  if (!channel) { await reply("I can't see a text channel with that id. Right-click the channel > Copy Channel ID, in a server I'm in."); return; }
  const make = await hookFactory(channel).catch(() => null);
  if (!make) { await reply("That channel cannot have webhooks."); return; }
  const result = await runStepZero({ createWebhook: make, fetch: (url, init) => fetch(url, init) }, channel.id);
  if (!result.ok || !result.messageId) {
    await reply(`Step 0 failed at "${result.stage}": ${result.detail}${result.ok ? " The post id was not returned, so the test post must be removed by hand." : ""}`);
    return;
  }
  const ids = stepZeroButtons(channel.id, result.messageId);
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(ids.pass).setLabel("Seen in Discord only: turn previews on").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(ids.fail).setLabel("It showed in WoW chat: keep off").setStyle(ButtonStyle.Danger));
  await interaction.editReply({ content: `${result.detail}\nLook at <#${channel.id}> for the test embed, then check WoW guild chat (it must NOT appear there). Then choose below. Either button removes the test post.`, components: [row] });
}

/** The two buttons under the step-0 result. Owner only; either one deletes the test post. */
export async function handleItemPreviewButton(interaction: ButtonInteraction): Promise<void> {
  const parsed = parseStepZeroButton(interaction.customId);
  if (!parsed) return;
  if (interaction.user.id !== await botOwnerId(interaction.client)) { await interaction.reply({ content: "Only the Guilded bot's owner can do this.", flags: MessageFlags.Ephemeral }); return; }
  await interaction.deferUpdate();
  // The test post is in the guild's channel, the buttons in the owner's server: find the channel by id.
  const channel = await serverChannel(interaction.client, parsed.channelId);
  if (channel) await channel.messages.delete(parsed.messageId).catch(() => undefined);
  const finish = (content: string) => interaction.editReply({ content, components: [] });
  if (parsed.verdict === "bad") { await finish("Previews stay off, and the test post was removed. Nothing was stored."); return; }
  if (!config.ITEM_PREVIEW_SECRET || !channel) { await finish("Previews stay off: the secret or the channel is missing."); return; }
  const make = await hookFactory(channel).catch(() => null);
  if (!make) { await finish("Previews stay off: that channel cannot have webhooks."); return; }
  const guildId = channel.guildId;
  const done = await enableAfterStepZero({ createWebhook: make, secret: config.ITEM_PREVIEW_SECRET,
    save: async row => {
      const data = { ...row, enabled: true, disabledReason: null, createdBy: interaction.user.id };
      await prisma.itemPreviewConfig.upsert({ where: { discordGuildId: guildId }, create: { discordGuildId: guildId, ...data }, update: data });
    } }, parsed.channelId);
  await finish(done.detail);
}
