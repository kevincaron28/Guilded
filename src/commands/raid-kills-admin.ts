import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder, type ChatInputCommandInteraction, type GuildMember } from "discord.js";
import { prisma } from "../database.js";
import { hasPermission } from "../permissions.js";
import { createAuditService } from "../services/audit.js";
import { postToLogChannel } from "../services/housekeeping.js";
import { approveRaidBoss, guildRaidPulls, killCode, RAID_NAME_HINTS, raidKillLine, raidKillRefusals, recentRaidKills, REFUSAL_TEXT, setRaidKillVoid, unknownRaidBosses, type RaidKillRefusal, type VoidResult } from "../services/raid-progress.js";
import { guildService, requireGuildContext } from "./context.js";
import { botOwnerId } from "./owner-season.js";

// Raid kill corrections (audit 2 December 2026, finding #1). Officers void or restore their own guild's kills with
// /lead raid-kills; the bot owner does it for any guild with /guilded-raidkills (owner's server only, services/owner-commands.ts) and
// confirms the raid bosses whose kills may reach the public raid board. A voided kill stays stored for the audit and leaves every board.

type Lang = "en" | "fr";
const pick = (lang: Lang, en: string, fr: string) => (lang === "fr" ? fr : en);
const audit = createAuditService(prisma);

export const raidKillsAdminCommand = new SlashCommandBuilder()
  .setName("raid-kills")
  .setDescription("Fix raid kills")
  .addSubcommand((sub) => sub.setName("list").setDescription("Latest kills and codes"))
  .addSubcommand((sub) => sub.setName("void").setDescription("Void a raid kill")
    .addStringOption((o) => o.setName("code").setDescription("Code from the list").setRequired(true).setMinLength(6).setMaxLength(30))
    .addStringOption((o) => o.setName("reason").setDescription("Why (in the history)").setRequired(true).setMaxLength(200)))
  .addSubcommand((sub) => sub.setName("restore").setDescription("Restore a voided kill")
    .addStringOption((o) => o.setName("code").setDescription("Code from the list").setRequired(true).setMinLength(6).setMaxLength(30)));

function voidReply(result: VoidResult, restore: boolean, lang: Lang): string {
  if (!result.ok) {
    return result.reason === "ambiguous" ? pick(lang, "Several kills end with that code: give more of it.", "Plusieurs victoires finissent par ce code : donne-en davantage.")
      : result.reason === "unchanged" ? (restore ? pick(lang, "That kill is not voided.", "Cette victoire n'est pas annulée.") : pick(lang, "That kill is already voided.", "Cette victoire est déjà annulée."))
        : pick(lang, "No raid kill has that code. See the codes with list.", "Aucune victoire en raid n'a ce code. Vois les codes avec list.");
  }
  const what = `${result.kill.bossName} · ${result.kill.instanceName} (<t:${Math.floor(result.kill.killedAt.getTime() / 1000)}:f>)`;
  return restore ? pick(lang, `Restored: ${what}. It counts again.`, `Rétablie : ${what}. Elle compte de nouveau.`)
    : pick(lang, `Voided: ${what}. It left the raid boards; a resent upload of it changes nothing. Restore it with the same code.`,
      `Annulée : ${what}. Elle a quitté les classements de raid; un nouvel envoi n'y change rien. Rétablis-la avec le même code.`);
}

/** "Onyxia · Onyxia's Lair: 3× too few guild members (last <t:..:R>)" */
export function refusalLine(row: { bossName: string; instanceName: string; instanceId: number; encounterId: number; reason: string; count: number; lastAt: Date }, lang: Lang): string {
  const why = REFUSAL_TEXT[row.reason as RaidKillRefusal | "room"]?.[lang] ?? row.reason;
  return `${row.bossName} · ${row.instanceName} [${row.instanceId}:${row.encounterId}]: ${row.count}× ${why} (<t:${Math.floor(row.lastAt.getTime() / 1000)}:R>)`;
}

/** "Chillhowl: 7 wipes, longest 4:12, best 18 %" */
export function pullLine(row: { bossName: string; wipes: number; longestSec: number | null; bestPct: number | null }, lang: Lang): string {
  const parts = [pick(lang, `${row.wipes} wipe${row.wipes === 1 ? "" : "s"}`, `${row.wipes} wipe${row.wipes === 1 ? "" : "s"}`)];
  if (row.longestSec) parts.push(pick(lang, "longest", "plus long") + ` ${Math.floor(row.longestSec / 60)}:${String(row.longestSec % 60).padStart(2, "0")}`);
  if (row.bestPct != null) parts.push(pick(lang, "best", "meilleur") + ` ${Math.round(row.bestPct * 100)} %`);
  return `${row.bossName}: ${parts.join(", ")}`;
}

/** /lead raid-kills: the officers of this server, for this server's kills only. */
export async function executeRaidKillsAdmin(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const lang: Lang = (await guildService.getSettings(context.guildId))?.language === "fr" ? "fr" : "en";
  const answer = (content: string) => interaction.reply({ content: content.slice(0, 1990), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  if (!interaction.member || !hasPermission(interaction.member as GuildMember, "officer")) {
    await answer(pick(lang, "Only officers can use /lead raid-kills.", "Seuls les officiers peuvent utiliser /lead raid-kills."));
    return;
  }
  const subcommand = interaction.options.getSubcommand();
  if (subcommand === "list") {
    const [rows, approved, refused, pulls] = await Promise.all([recentRaidKills(prisma, context.guildId), prisma.raidBossKnown.findMany(),
      raidKillRefusals(prisma, context.guildId, 8), guildRaidPulls(prisma, context.guildId)]);
    const lines = rows.length ? rows.map((row) => raidKillLine(row, lang, approved))
      : [pick(lang, "No raid kill recorded for this server yet.", "Aucune victoire en raid enregistrée pour ce serveur.")];
    if (pulls.length) lines.push("", pick(lang, "**Pulls (wipes)**", "**Essais (wipes)**"), ...pulls.slice(0, 10).map((row) => pullLine(row, lang)));
    if (refused.length) lines.push("", pick(lang, "**Kills the bot refused, and why**", "**Victoires refusées par le bot, et pourquoi**"), ...refused.map((row) => refusalLine(row, lang)));
    await answer(lines.join("\n"));
    return;
  }
  const restore = subcommand === "restore";
  const reason = restore ? null : interaction.options.getString("reason", true);
  const result = await setRaidKillVoid(prisma, { code: interaction.options.getString("code", true), guildId: context.guildId, actorId: interaction.user.id, reason, restore });
  if (result.ok) {
    await audit.record({ guildId: context.guildId, actorId: interaction.user.id, action: "RAID_OFFICER", entityId: result.kill.id,
      metadata: { action: restore ? "raid-kill-restore" : "raid-kill-void", code: killCode(result.kill.id), boss: result.kill.bossName, reason } });
    if (interaction.guild) await postToLogChannel(interaction.guild, `🐉 ${interaction.user.username}: ${restore ? "restored" : "voided"} the raid kill ${result.kill.bossName} (${killCode(result.kill.id)})${reason ? `: ${reason}` : ""}`);
  }
  await answer(voidReply(result, restore, lang));
}

// ---------------------------------------------------------------------------------------------------------------------------
// The bot owner

export const OWNER_RAID_KILLS_COMMAND = "guilded-raidkills";

export const ownerRaidKillsCommand = new SlashCommandBuilder()
  .setName(OWNER_RAID_KILLS_COMMAND)
  .setDescription("Bot owner: raid kills of every guild, bosses for the public raid board")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand((sub) => sub.setName("list").setDescription("Latest raid kills of every guild, with their codes"))
  .addSubcommand((sub) => sub.setName("unknown").setDescription("Bosses killed that the public board does not know yet"))
  .addSubcommand((sub) => sub.setName("refused").setDescription("Raid kills the checks refused, and why"))
  .addSubcommand((sub) => sub.setName("approve").setDescription("Confirm a raid boss for the public board (or forget it)")
    .addIntegerOption((o) => o.setName("instance").setDescription("Raid instance id").setRequired(true).setMinValue(1).setMaxValue(1_000_000))
    .addIntegerOption((o) => o.setName("boss").setDescription("Boss encounter id").setRequired(true).setMinValue(1).setMaxValue(10_000_000))
    .addStringOption((o) => o.setName("raid-name").setDescription("Raid name shown publicly").setMaxLength(60))
    .addStringOption((o) => o.setName("boss-name").setDescription("Boss name shown publicly").setMaxLength(60))
    .addBooleanOption((o) => o.setName("remove").setDescription("True forgets this boss")))
  .addSubcommand((sub) => sub.setName("void").setDescription("Void any guild's raid kill")
    .addStringOption((o) => o.setName("code").setDescription("Code from the list").setRequired(true).setMinLength(6).setMaxLength(30))
    .addStringOption((o) => o.setName("reason").setDescription("Why (in the history)").setRequired(true).setMaxLength(200)))
  .addSubcommand((sub) => sub.setName("restore").setDescription("Restore a voided kill")
    .addStringOption((o) => o.setName("code").setDescription("Code from the list").setRequired(true).setMinLength(6).setMaxLength(30)));

export async function executeOwnerRaidKills(interaction: ChatInputCommandInteraction): Promise<void> {
  const answer = (content: string) => interaction.reply({ content: content.slice(0, 1990), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  if (interaction.user.id !== await botOwnerId(interaction.client)) {
    await answer("Only the Guilded bot's owner can use this command.");
    return;
  }
  const subcommand = interaction.options.getSubcommand();
  if (subcommand === "list") {
    const [rows, approved] = await Promise.all([recentRaidKills(prisma, null, 20), prisma.raidBossKnown.findMany()]);
    const guilds = new Map((await prisma.guild.findMany({ where: { id: { in: [...new Set(rows.map((row) => row.guildId))] } }, select: { id: true, name: true } })).map((guild) => [guild.id, guild.name]));
    await answer(rows.length ? rows.map((row) => `${raidKillLine(row, "en", approved)} · ${guilds.get(row.guildId) ?? row.guildId}`).join("\n") : "No raid kill recorded yet.");
    return;
  }
  if (subcommand === "refused") {
    const rows = await raidKillRefusals(prisma, null, 20);
    const guilds = new Map((await prisma.guild.findMany({ where: { id: { in: [...new Set(rows.map((row) => row.guildId))] } }, select: { id: true, name: true } })).map((guild) => [guild.id, guild.name]));
    await answer(rows.length ? rows.map((row) => `${refusalLine(row, "en")} · ${guilds.get(row.guildId) ?? row.guildId}`).join("\n") : "No raid kill was refused.");
    return;
  }
  if (subcommand === "unknown") {
    const rows = await unknownRaidBosses(prisma);
    await answer(rows.length
      ? ["Bosses killed by members that the public board does not show yet (approve each real one with its ids):",
        ...rows.slice(0, 25).map((row) => {
          const hint = RAID_NAME_HINTS[row.instanceId]?.bosses[row.encounterId];
          return `[${row.instanceId}:${row.encounterId}] ${row.bossName} · ${row.instanceName} · ${row.guilds} guild(s)${hint ? ` · known as ${hint} (approve without names uses it)` : ""}`;
        })].join("\n")
      : "Every boss killed by members is known.");
    return;
  }
  if (subcommand === "approve") {
    const instanceId = interaction.options.getInteger("instance", true);
    const encounterId = interaction.options.getInteger("boss", true);
    const remove = interaction.options.getBoolean("remove") === true;
    // A raid whose ids are partly known (RAID_NAME_HINTS: Hyjal Summit) gives the names when none is typed.
    const hint = RAID_NAME_HINTS[instanceId];
    const instanceName = interaction.options.getString("raid-name") ?? hint?.name ?? "";
    const bossName = interaction.options.getString("boss-name") ?? hint?.bosses[encounterId] ?? "";
    if (!remove && (!instanceName.trim() || !bossName.trim())) { await answer("Give the raid name and the boss name the public board shows."); return; }
    const done = await approveRaidBoss(prisma, { instanceId, encounterId, instanceName, bossName, actorId: interaction.user.id, remove });
    await answer(remove ? (done ? `Forgotten: [${instanceId}:${encounterId}]. Its kills left the public board.` : `[${instanceId}:${encounterId}] was not approved.`)
      : done ? `Approved: [${instanceId}:${encounterId}] ${bossName.trim()} · ${instanceName.trim()}. Its member kills are on the public board within a minute.` : "Those names are empty once cleaned.");
    return;
  }
  const restore = subcommand === "restore";
  const reason = restore ? null : interaction.options.getString("reason", true);
  const result = await setRaidKillVoid(prisma, { code: interaction.options.getString("code", true), guildId: null, actorId: interaction.user.id, reason, restore });
  if (result.ok) {
    await audit.record({ guildId: result.kill.guildId, actorId: interaction.user.id, action: "RAID_OFFICER", entityId: result.kill.id,
      metadata: { action: restore ? "raid-kill-restore" : "raid-kill-void", by: "owner", code: killCode(result.kill.id), boss: result.kill.bossName, reason } });
  }
  await answer(voidReply(result, restore, "en"));
}
