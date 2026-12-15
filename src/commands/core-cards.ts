import { ChannelType, MessageFlags, type ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../database.js";

/**
 * /core cards (15 Dec 2026, raid-cheers.ts): the raid chat congratulation cards for guild boss kills and raid core members' raid
 * achievements. On by default (ROADMAP rule 5); Raid Leaders turn them off or choose the channel. Without options it shows the setting.
 */
export async function executeCoreCards(interaction: ChatInputCommandInteraction, guildId: string): Promise<void> {
  const enabled = interaction.options.getBoolean("enabled");
  const channel = interaction.options.getChannel("channel");
  const reset = interaction.options.getBoolean("reset_channel") ?? false;
  if (channel && channel.type !== ChannelType.GuildText) throw new Error("Choose a text channel.");
  const data: { raidCheersEnabled?: boolean; raidCheerChannelId?: string | null } = {};
  if (enabled !== null) data.raidCheersEnabled = enabled;
  if (channel) data.raidCheerChannelId = channel.id;
  else if (reset) data.raidCheerChannelId = null;
  const saved = Object.keys(data).length
    ? await prisma.guildSettings.update({ where: { guildId }, data, select: { raidCheersEnabled: true, raidCheerChannelId: true, language: true } })
    : await prisma.guildSettings.findUnique({ where: { guildId }, select: { raidCheersEnabled: true, raidCheerChannelId: true, language: true } });
  const fr = saved?.language === "fr";
  const on = saved?.raidCheersEnabled !== false;
  const where = saved?.raidCheerChannelId ? `<#${saved.raidCheerChannelId}>`
    : fr ? "le salon de discussion du core (sinon un salon nommé chat-raid)" : "the core's chat channel (else a channel named raid-chat)";
  await interaction.reply({ flags: MessageFlags.Ephemeral, content: fr
    ? `Cartes de félicitations du raid (boss vaincus et succès de raid) : **${on ? "activées" : "désactivées"}**. Salon : ${where}.`
    : `Raid chat congratulation cards (boss kills and raid achievements): **${on ? "on" : "off"}**. Channel: ${where}.` });
}
