import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, type ChatInputCommandInteraction, type GuildMember } from "discord.js";
import { prisma } from "../database.js";
import { hasPermission } from "../permissions.js";
import { sheetsClientFromEnv, spreadsheetIdFrom, type SheetsClient } from "../services/google-sheets.js";
import { googleOAuthConfig, sheetCreateUrl, sheetTicket } from "../services/sheet-create.js";
import { SHEET_TEMPLATE_COPY_URL, sheetHasCode, sheetLinkCode, syncGuildSheet } from "../services/sheet-sync.js";

// /core sheet action:<create|link|sync|status|unlink> [url]: the Google Sheet the bot keeps filled for this guild's raid cores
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

  if (action === "create") {
    // One click: a private button opens Google's sign-in; the sheet is made in the officer's own Drive (sheet-create.ts).
    const google = googleOAuthConfig(process.env);
    if (!google) {
      await interaction.reply({ content: `Creating a sheet is not set up on this bot yet. Make your own copy of the template instead: ${SHEET_TEMPLATE_COPY_URL}\nThen share it with **${client.email}** as an editor and run \`/core sheet action:link\`.`, flags: MessageFlags.Ephemeral });
      return;
    }
    const linked = await prisma.sheetLink.findUnique({ where: { guildId } });
    const ticket = sheetTicket(google, { guildId, userId: interaction.user.id, title: interaction.guild?.name ?? "Raid Cores" }, now);
    const button = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("Create my sheet").setURL(sheetCreateUrl(google, ticket));
    await interaction.reply({
      content: [
        "Sign in with Google and the bot makes your raid sheet in **your own Drive**, from the Guilded template, then fills it every 15 minutes. "
        + "Guilded only gets access to the sheet it creates, nothing else in your Drive. The button works for 30 minutes and only for this server.",
        linked ? `This server already has **${linked.title ?? "a sheet"}** linked: the new sheet replaces it (the old one is not changed).` : ""
      ].filter(Boolean).join("\n"),
      components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button)],
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  if (action === "link") {
    const input = interaction.options.getString("url") ?? "";
    const spreadsheetId = spreadsheetIdFrom(input);
    if (!spreadsheetId) {
      await interaction.editReply(`Give the sheet's link in \`url\`. No sheet yet? Make your own copy of the template: ${SHEET_TEMPLATE_COPY_URL}\nThen share your copy with **${client.email}** as an editor.`);
      return;
    }
    // One server per sheet: another server's sheet is never written, whoever shared it with the bot.
    const holder = await prisma.sheetLink.findUnique({ where: { spreadsheetId } });
    if (holder && holder.guildId !== guildId) {
      await interaction.editReply(`That sheet is already linked to another server, so this server can't use it. Make your own copy of the template: ${SHEET_TEMPLATE_COPY_URL}`);
      return;
    }
    let title: string;
    try {
      title = (await client.tabs(spreadsheetId)).title;
    } catch (error) {
      await interaction.editReply(`${error instanceof Error ? error.message : String(error)}\nShare it with **${client.email}** as an editor, then run this again.`);
      return;
    }
    // Proof that whoever links the sheet can edit it: a code only this server gets, typed into the sheet.
    if (!holder) {
      const code = sheetLinkCode(guildId, spreadsheetId);
      if (!await sheetHasCode(client, spreadsheetId, code)) {
        await interaction.editReply(`To prove this sheet is yours, type **${code}** into any cell near the top of **${title}** (the template has a "Guilded link code" cell on Teams & Config), then run this same command again. You can delete the code afterwards.`);
        return;
      }
    }
    try {
      await prisma.sheetLink.upsert({
        where: { guildId },
        create: { guildId, spreadsheetId, title, linkedBy: interaction.user.id },
        update: { spreadsheetId, title, linkedBy: interaction.user.id, linkedAt: now, syncedAt: null, lastResult: null, error: null, errorAt: null }
      });
    } catch (error) {
      if ((error as { code?: string }).code !== "P2002") throw error;
      await interaction.editReply(`That sheet is already linked to another server, so this server can't use it. Make your own copy of the template: ${SHEET_TEMPLATE_COPY_URL}`);
      return;
    }
    const result = await syncGuildSheet(prisma, client, guildId, now).catch((error: unknown) => error instanceof Error ? error : new Error(String(error)));
    await interaction.editReply(result instanceof Error
      ? `Linked **${title}**, but the first sync failed: ${result.message}`
      : `Linked **${title}**. First sync: ${result?.added ?? 0} rows added, ${result?.updated ?? 0} updated. The bot updates it every 15 minutes and never touches Notes columns or formulas.${result?.skipped.length ? `\nSkipped: ${result.skipped.join("; ")}.` : ""}`);
    return;
  }

  const link = await prisma.sheetLink.findUnique({ where: { guildId } });
  if (!link) {
    await interaction.editReply(`No sheet is linked. Make your own copy of the template (${SHEET_TEMPLATE_COPY_URL}), share it with **${client.email}** as an editor, then run \`/core sheet action:link url:<your copy's link>\`.`);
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
