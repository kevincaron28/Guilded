import { MessageFlags, type ChatInputCommandInteraction, type GuildMember } from "discord.js";
import { prisma } from "../database.js";
import { hasPermission } from "../permissions.js";
import { sheetsClientFromEnv, spreadsheetIdFrom, type SheetsClient } from "../services/google-sheets.js";
import { syncGuildSheet } from "../services/sheet-sync.js";

// /core sheet action:<link|sync|status|unlink> [url]: the Google Sheet the bot keeps filled for this guild's raid cores
// (services/sheet-sync.ts, docs/RAID_SHEET_SYNC.md). Officers only; every answer is private.

const relative = (date: Date | null | undefined, now: Date) => {
  if (!date) return "never";
  const minutes = Math.round((now.getTime() - date.getTime()) / 60_000);
  return minutes < 1 ? "just now" : minutes < 120 ? `${minutes} min ago` : `<t:${Math.floor(date.getTime() / 1000)}:R>`;
};

export async function executeCoreSheet(interaction: ChatInputCommandInteraction, guildId: string, client: SheetsClient | null = sheetsClientFromEnv()): Promise<void> {
  if (!interaction.member || !hasPermission(interaction.member as GuildMember, "officer")) {
    throw new Error("Only Officers, Guild Masters, or Administrators can link the raid sheet.");
  }
  if (!client) {
    await interaction.reply({ content: "The raid sheet sync is off on this bot: its owner has not set up a Google service account yet (docs/RAID_SHEET_SYNC.md).", flags: MessageFlags.Ephemeral });
    return;
  }
  const action = interaction.options.getString("action", true);
  const now = new Date();
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  if (action === "link") {
    const input = interaction.options.getString("url") ?? "";
    const spreadsheetId = spreadsheetIdFrom(input);
    if (!spreadsheetId) {
      await interaction.editReply(`Give the sheet's link in \`url\`. First share the sheet with **${client.email}** as an editor.`);
      return;
    }
    let title: string;
    try {
      title = (await client.tabs(spreadsheetId)).title;
    } catch (error) {
      await interaction.editReply(`${error instanceof Error ? error.message : String(error)}\nShare it with **${client.email}** as an editor, then run this again.`);
      return;
    }
    await prisma.sheetLink.upsert({
      where: { guildId },
      create: { guildId, spreadsheetId, title, linkedBy: interaction.user.id },
      update: { spreadsheetId, title, linkedBy: interaction.user.id, linkedAt: now, syncedAt: null, lastResult: null, error: null, errorAt: null }
    });
    const result = await syncGuildSheet(prisma, client, guildId, now).catch((error: unknown) => error instanceof Error ? error : new Error(String(error)));
    await interaction.editReply(result instanceof Error
      ? `Linked **${title}**, but the first sync failed: ${result.message}`
      : `Linked **${title}**. First sync: ${result?.added ?? 0} rows added, ${result?.updated ?? 0} updated. The bot updates it every 15 minutes and never touches Notes columns.${result?.skipped.length ? `\nSkipped: ${result.skipped.join("; ")}.` : ""}`);
    return;
  }

  const link = await prisma.sheetLink.findUnique({ where: { guildId } });
  if (!link) {
    await interaction.editReply(`No sheet is linked. Share your sheet with **${client.email}** as an editor, then run \`/core sheet action:link url:<the sheet's link>\`.`);
    return;
  }
  if (action === "unlink") {
    await prisma.sheetLink.delete({ where: { guildId } });
    await interaction.editReply(`Unlinked **${link.title ?? "the sheet"}**. Nothing in it was changed; the bot stops writing to it. You can also remove ${client.email} from its sharing.`);
    return;
  }
  if (action === "sync") {
    try {
      const result = await syncGuildSheet(prisma, client, guildId, now);
      await interaction.editReply(`Synced **${link.title ?? "the sheet"}**: ${result?.added ?? 0} rows added, ${result?.updated ?? 0} updated.${result?.skipped.length ? `\nSkipped: ${result.skipped.join("; ")}.` : ""}`);
    } catch (error) {
      await interaction.editReply(`The sync failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    return;
  }
  await interaction.editReply([
    `Sheet: **${link.title ?? link.spreadsheetId}** (https://docs.google.com/spreadsheets/d/${link.spreadsheetId}), linked by <@${link.linkedBy}>.`,
    `Last sync: ${relative(link.syncedAt, now)}${link.lastResult ? ` (${link.lastResult})` : ""}.`,
    link.error ? `Last error ${relative(link.errorAt, now)}: ${link.error}` : "",
    `The bot writes as ${client.email}, every 15 minutes.`
  ].filter(Boolean).join("\n"));
}
