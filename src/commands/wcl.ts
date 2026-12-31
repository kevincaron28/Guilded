import { EmbedBuilder, SlashCommandBuilder, type ChatInputCommandInteraction, type GuildMember, MessageFlags } from "discord.js";
import { config } from "../config.js";
import { prisma } from "../database.js";
import { createWclClient, parseReportRef } from "../integrations/warcraftlogs.js";
import { hasPermission } from "../permissions.js";
import { notifyEmbed } from "../services/notify.js";
import { isPrivateRaid } from "../services/core-privacy.js";
import { reportUrl, saveReport, summarizeReport, type WclSummary } from "../services/wcl.js";
import { checkReport } from "../services/wcl-check.js";
import { asLang, tx, type Lang } from "../i18n.js";
import { guildService, requireGuildContext } from "./context.js";
import { BRAND } from "../brand.js";

export const wclCommand = new SlashCommandBuilder()
  .setName("wcl")
  .setDescription("Warcraft Logs: pull a raid log into the guild's raid history.")
  .addSubcommand((sub) => sub.setName("report").setDescription("Pull a Warcraft Logs report and post a summary (officers).")
    .addStringOption((o) => o.setName("url").setDescription("Report link or code").setRequired(true))
    .addStringOption((o) => o.setName("raid").setDescription("Link it to a Discord raid").setAutocomplete(true))
    .addBooleanOption((o) => o.setName("post").setDescription("Also post it in the raid logs channel (default: yes)")))
  .addSubcommand((sub) => sub.setName("check").setDescription("Officers only: attendance against the log, flasks, food and deaths for a raid's log.")
    .addStringOption((o) => o.setName("raid").setDescription("The raid; uses the log linked to it").setAutocomplete(true))
    .addStringOption((o) => o.setName("url").setDescription("Or a report link or code")))
  .addSubcommand((sub) => sub.setName("list").setDescription("The most recent Warcraft Logs reports pulled in."));

export function wclEmbed(title: string, url: string, zone: string | null, summary: WclSummary, raidTitle?: string, lang: Lang = "en"): EmbedBuilder {
  const T = (english: string, vars: Record<string, string | number> = {}) => tx(lang, english, vars);
  const bossLines = summary.bosses.map((boss) =>
    `${boss.kills > 0 ? "✅" : "❌"} **${boss.name}**${boss.wipes ? ` — ${T(boss.wipes === 1 ? "{n} wipe" : "{n} wipes", { n: boss.wipes })}` : ""}${boss.bestKillSec !== null ? ` · ${Math.floor(boss.bestKillSec / 60)}:${String(boss.bestKillSec % 60).padStart(2, "0")}` : ""}`);
  const embed = new EmbedBuilder()
    .setColor(BRAND.colors.gold)
    .setTitle(`📜 ${title}`.slice(0, 250))
    .setURL(url)
    .setDescription(bossLines.length ? bossLines.join("\n").slice(0, 3900) : T("No boss fights in this log."))
    .addFields(
      { name: T("Zone"), value: zone ?? T("Unknown"), inline: true },
      { name: T("Duration"), value: `${Math.floor(summary.durationMinutes / 60)}h ${summary.durationMinutes % 60}m`, inline: true },
      { name: T("Bosses"), value: `${T("{killed}/{total} killed", { killed: summary.bossesKilled, total: summary.bosses.length })} · ${T(summary.totalWipes === 1 ? "{n} wipe" : "{n} wipes", { n: summary.totalWipes })}`, inline: true },
      { name: T("Players"), value: String(summary.players.length), inline: true }
    )
    .setFooter({ text: raidTitle ? T("Linked to raid: {raid}", { raid: raidTitle }) : "Warcraft Logs" });
  return embed;
}

export async function executeWcl(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const subcommand = interaction.options.getSubcommand();
  const lang = asLang((await guildService.getSettings(context.guildId))?.language);
  const T = (english: string) => tx(lang, english);

  if (subcommand === "list") {
    const rows = await prisma.warcraftLogsReport.findMany({ where: { guildId: context.guildId }, orderBy: { startedAt: "desc" }, take: 10 });
    await interaction.reply({
      content: rows.length
        ? rows.map((row) => `• [${row.title}](${row.url}) — ${row.zone ?? "?"} · <t:${Math.floor(row.startedAt.getTime() / 1000)}:d>`).join("\n")
        : T("No Warcraft Logs reports pulled in yet. Officers: `/lead wcl-report url:<link>`."),
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  if (!interaction.member || !hasPermission(interaction.member as GuildMember, "officer")) {
    await interaction.reply({ content: T("Only Officers and Guild Masters can pull Warcraft Logs reports."), flags: MessageFlags.Ephemeral });
    return;
  }
  if (!config.WCL_CLIENT_ID || !config.WCL_CLIENT_SECRET) {
    await interaction.reply({
      content: T("Pulling Warcraft Logs reports is not set up on this Guilded bot yet. The report link still works on forever.warcraftlogs.com; to ask for it, use /report bug."),
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  if (subcommand === "check") {
    const raidArg = interaction.options.getString("raid");
    const urlArg = interaction.options.getString("url");
    if (!raidArg && !urlArg) throw new Error("Pick a raid or give a report link.");
    const linked = raidArg ? await prisma.warcraftLogsReport.findFirst({ where: { guildId: context.guildId, raidId: raidArg }, orderBy: { startedAt: "desc" } }) : null;
    if (raidArg && !linked && !urlArg) throw new Error("No Warcraft Logs report is linked to that raid yet. Use /lead wcl-report url:<link> and pick the raid first.");
    const target = parseReportRef(urlArg ?? linked?.code ?? "", linked ? new URL(linked.url).origin : config.WCL_BASE_URL);
    const known = linked ?? await prisma.warcraftLogsReport.findUnique({ where: { guildId_code: { guildId: context.guildId, code: target.code } } });
    const checkClient = createWclClient({ clientId: config.WCL_CLIENT_ID, clientSecret: config.WCL_CLIENT_SECRET });
    const fetched = await checkClient.fetchReport(target);
    const result = await checkReport(prisma, checkClient, { guildId: context.guildId, report: fetched, ref: target, raidId: raidArg ?? known?.raidId ?? null });
    await interaction.editReply({ content: result.text });
    return;
  }
  const ref = parseReportRef(interaction.options.getString("url", true), config.WCL_BASE_URL);
  const raidId = interaction.options.getString("raid");
  const raid = raidId ? await prisma.raid.findFirst({ where: { id: raidId, guildId: context.guildId }, select: { id: true, title: true, coreId: true, recruitingAt: true } }) : null;
  if (raidId && !raid) throw new Error("Raid not found in this guild: pick it from the list.");

  const client = createWclClient({ clientId: config.WCL_CLIENT_ID, clientSecret: config.WCL_CLIENT_SECRET });
  const report = await client.fetchReport(ref);
  const { summary } = await saveReport(prisma, { guildId: context.guildId, report, baseUrl: ref.baseUrl, raidId: raid?.id ?? null, createdBy: interaction.user.id });
  const embed = wclEmbed(report.title, reportUrl(ref.baseUrl, report.code), report.zone?.name ?? null, summary, raid?.title, lang);

  const wantsPost = interaction.options.getBoolean("post") ?? true;
  const privateRaid = !!raid && isPrivateRaid(raid);
  const posted = wantsPost ? await notifyEmbed(interaction.guild, embed, "raidLog", raid?.coreId ?? null, undefined, undefined, privateRaid) : false;
  // The officer-only part (attendance against the log, flasks, food, deaths) is shown only to the officer who asked.
  const check = await checkReport(prisma, client, { guildId: context.guildId, report, ref, raidId: raid?.id ?? null }).catch(() => null);
  const status = wantsPost && !posted && privateRaid ? T("Saved. (This raid is private to its core, which has no raid reports channel of its own, so nothing was posted.)") : wantsPost && !posted ? T("Saved. (No raid logs or announcements channel is set, so nothing was posted.)") : posted ? T("Saved and posted in the raid logs channel.") : T("Saved.");
  await interaction.editReply({ content: `${status}${check ? `\n\n${check.text}` : ""}`.slice(0, 2000), embeds: [embed] });
}

export { summarizeReport };
