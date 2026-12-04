import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder, type ChatInputCommandInteraction, type GuildMember } from "discord.js";
import { prisma } from "../database.js";
import { hasPermission } from "../permissions.js";
import { createAuditService } from "../services/audit.js";
import { postToLogChannel } from "../services/housekeeping.js";
import { duelReportersOf, listBoardHides, setBoardHide, setDuelReporterExcluded, setPublicRunVoid, type HideResult, type RunVoidResult } from "../services/public-board-admin.js";
import { guildService, requireGuildContext } from "./context.js";
import { botOwnerId } from "./owner-season.js";
import { guildWhere } from "../services/guild-scope.js";
import { setOutsideGuildHidden } from "../services/armory-outside.js";
import type { Prisma } from "../generated/prisma/client.js";

// Public board corrections (docs/plans/BOARD_PROOF_RELAX_2026-12-02.md). The public boards take single-reporter and addon-only data, so
// officers hide a name of their own roster or void a run of their own server with /setup boards (/lead, /mod and /officer are at Discord's size limit), and the bot owner does it for anyone with
// /guilded-boards (home server only), which also excludes a duel reporter.

type Lang = "en" | "fr";
const pick = (lang: Lang, en: string, fr: string) => (lang === "fr" ? fr : en);
const audit = createAuditService(prisma);

// Mounted as the /setup boards group (/lead, /mod and /officer are at Discord's 4000-character limit and the top-level count is capped).
export const boardsAdminCommand = new SlashCommandBuilder()
  .setName("boards")
  .setDescription("Public boards: hide names, void runs.")
  .addSubcommand((sub) => sub.setName("list").setDescription("Names this server hid"))
  .addSubcommand((sub) => sub.setName("hide").setDescription("Hide a roster name")
    .addStringOption((o) => o.setName("name").setDescription("Character").setRequired(true).setMaxLength(60))
    .addStringOption((o) => o.setName("reason").setDescription("Why").setRequired(true).setMaxLength(200)))
  .addSubcommand((sub) => sub.setName("show").setDescription("Show a name again")
    .addStringOption((o) => o.setName("name").setDescription("Character").setRequired(true).setMaxLength(60)))
  .addSubcommand((sub) => sub.setName("void-run").setDescription("Take a run off")
    .addStringOption((o) => o.setName("run").setDescription("Run address").setRequired(true).setMaxLength(200))
    .addStringOption((o) => o.setName("reason").setDescription("Why").setRequired(true).setMaxLength(200)))
  .addSubcommand((sub) => sub.setName("restore-run").setDescription("Bring a run back")
    .addStringOption((o) => o.setName("run").setDescription("Run address").setRequired(true).setMaxLength(200)));

export function hideReply(result: HideResult, show: boolean, lang: Lang): string {
  if (!result.ok) {
    return result.reason === "not-on-roster" ? pick(lang, "That name is not on this server's roster (linked characters or the in-game roster).", "Ce nom n'est pas dans l'effectif de ce serveur (personnages liés ou liste de guilde du jeu).")
      : result.reason === "not-yours" ? pick(lang, "Another server or the Guilded owner hid that name: only they can show it again.", "Un autre serveur ou le propriétaire de Guilded a masqué ce nom : eux seuls peuvent le rétablir.")
        : pick(lang, "Give a character name.", "Donne un nom de personnage.");
  }
  if (!result.changed) return show ? pick(lang, `${result.name} is not hidden.`, `${result.name} n'est pas masqué.`) : pick(lang, `${result.name} is already hidden.`, `${result.name} est déjà masqué.`);
  return show ? pick(lang, `${result.name} shows on the public pages again within a few minutes.`, `${result.name} réapparaît sur les pages publiques d'ici quelques minutes.`)
    : pick(lang, `${result.name} is hidden on every public page within a few minutes (runs and duels show "Hidden player"). Show it again with show.`,
      `${result.name} est masqué sur toutes les pages publiques d'ici quelques minutes (les donjons et duels affichent « Joueur masqué »). Rétablis-le avec show.`);
}

export function runReply(result: RunVoidResult, restore: boolean, lang: Lang): string {
  if (!result.ok) {
    return result.reason === "not-yours" ? pick(lang, "That run has nobody of this server's roster and was not sent by it.", "Ce donjon n'a personne de l'effectif de ce serveur et n'a pas été envoyé par lui.")
      : pick(lang, "No public run has that address. Copy it from the run's page (…/leaderboards/run/…).", "Aucun donjon public n'a cette adresse. Copie-la depuis la page du donjon (…/leaderboards/run/…).");
  }
  const what = `${result.dungeon} (<t:${Math.floor(result.endedAt.getTime() / 1000)}:f>)`;
  if (!result.changed) return restore ? pick(lang, `${what} is not voided.`, `${what} n'est pas annulé.`) : pick(lang, `${what} is already voided.`, `${what} est déjà annulé.`);
  return restore ? pick(lang, `Restored: ${what}. It counts on the public boards again.`, `Rétabli : ${what}. Il compte de nouveau dans les classements publics.`)
    : pick(lang, `Voided: ${what}. It left every public board; a resent upload changes nothing. Restore it with restore-run.`,
      `Annulé : ${what}. Il a quitté tous les classements publics; un nouvel envoi n'y change rien. Rétablis-le avec restore-run.`);
}

/** /setup boards: the officers of this server, for this server's roster and runs only. */
export async function executeBoardsAdmin(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const lang: Lang = (await guildService.getSettings(context.guildId))?.language === "fr" ? "fr" : "en";
  const answer = (content: string) => interaction.reply({ content: content.slice(0, 1990), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  if (!interaction.member || !hasPermission(interaction.member as GuildMember, "officer")) {
    await answer(pick(lang, "Only officers can use /setup boards.", "Seuls les officiers peuvent utiliser /setup boards."));
    return;
  }
  const subcommand = interaction.options.getSubcommand();
  if (subcommand === "list") {
    const rows = await listBoardHides(prisma, context.guildId);
    await answer(rows.length ? rows.map((row) => `• ${row.name}${row.reason ? ` · ${row.reason}` : ""} · <t:${Math.floor(row.hiddenAt.getTime() / 1000)}:d>`).join("\n")
      : pick(lang, "This server hid no name from the public pages.", "Ce serveur n'a masqué aucun nom des pages publiques."));
    return;
  }
  if (subcommand === "hide" || subcommand === "show") {
    const show = subcommand === "show";
    const reason = show ? null : interaction.options.getString("reason", true);
    const result = await setBoardHide(prisma, { name: interaction.options.getString("name", true), guildId: context.guildId, actorId: interaction.user.id, reason, show });
    if (result.ok && result.changed) {
      await audit.record({ guildId: context.guildId, actorId: interaction.user.id, action: "DUNGEON_ADMIN", entityId: result.name, metadata: { action: show ? "board-show" : "board-hide", name: result.name, reason } });
      if (interaction.guild) await postToLogChannel(interaction.guild, `🙈 ${interaction.user.username}: ${show ? "showed" : "hid"} ${result.name} on the public pages${reason ? `: ${reason}` : ""}`);
    }
    await answer(hideReply(result, show, lang));
    return;
  }
  const restore = subcommand === "restore-run";
  const reason = restore ? null : interaction.options.getString("reason", true);
  const result = await setPublicRunVoid(prisma, { run: interaction.options.getString("run", true), guildId: context.guildId, restore });
  if (result.ok && result.changed) {
    await audit.record({ guildId: context.guildId, actorId: interaction.user.id, action: "DUNGEON_ADMIN", entityId: result.id, metadata: { action: restore ? "public-run-restore" : "public-run-void", dungeon: result.dungeon, reason } });
    if (interaction.guild) await postToLogChannel(interaction.guild, `🗑️ ${interaction.user.username}: ${restore ? "restored" : "voided"} the public run ${result.dungeon} (${result.id})${reason ? `: ${reason}` : ""}`);
  }
  await answer(runReply(result, restore, lang));
}

// ---------------------------------------------------------------------------------------------------------------------------
// The bot owner

export const OWNER_BOARDS_COMMAND = "guilded-boards";

export const ownerBoardsCommand = new SlashCommandBuilder()
  .setName(OWNER_BOARDS_COMMAND)
  .setDescription("Bot owner: hide names, void runs and exclude duel reporters on every public board")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand((sub) => sub.setName("list").setDescription("Hidden names (every server and yours)"))
  .addSubcommand((sub) => sub.setName("hide").setDescription("Hide any character name on every public page")
    .addStringOption((o) => o.setName("name").setDescription("Character name").setRequired(true).setMaxLength(60))
    .addStringOption((o) => o.setName("reason").setDescription("Why (in the history)").setRequired(true).setMaxLength(200))
    .addStringOption((o) => o.setName("realm").setDescription("Only on this realm (empty: any realm)").setMaxLength(60)))
  .addSubcommand((sub) => sub.setName("show").setDescription("Show a hidden name again")
    .addStringOption((o) => o.setName("name").setDescription("Character name").setRequired(true).setMaxLength(60))
    .addStringOption((o) => o.setName("realm").setDescription("The realm it was hidden on (empty: any realm)").setMaxLength(60)))
  .addSubcommand((sub) => sub.setName("void-run").setDescription("Take any public run off the boards")
    .addStringOption((o) => o.setName("run").setDescription("Run page address or id").setRequired(true).setMaxLength(200))
    .addStringOption((o) => o.setName("reason").setDescription("Why (in the history)").setRequired(true).setMaxLength(200)))
  .addSubcommand((sub) => sub.setName("restore-run").setDescription("Bring a voided run back")
    .addStringOption((o) => o.setName("run").setDescription("Run page address or id").setRequired(true).setMaxLength(200)))
  .addSubcommand((sub) => sub.setName("reporters").setDescription("Who reported a character's duels (PC codes and members)")
    .addStringOption((o) => o.setName("name").setDescription("Character name").setRequired(true).setMaxLength(60)))
  .addSubcommand((sub) => sub.setName("exclude").setDescription("Exclude (or restore) a duel reporter from the public ladder")
    .addStringOption((o) => o.setName("who").setDescription("PC code, or member:<id> from reporters").setRequired(true).setMaxLength(60))
    .addBooleanOption((o) => o.setName("restore").setDescription("True lifts the exclusion"))
    .addStringOption((o) => o.setName("note").setDescription("Why").setMaxLength(200)))
  .addSubcommand((sub) => sub.setName("hide-guild").setDescription("Hide a guild that is not on Guilded (its Blizzard roster) from every public page")
    .addStringOption((o) => o.setName("guild").setDescription("In-game guild name").setRequired(true).setMaxLength(40))
    .addStringOption((o) => o.setName("reason").setDescription("Why (in the history)").setMaxLength(200)))
  .addSubcommand((sub) => sub.setName("show-guild").setDescription("Show a hidden guild that is not on Guilded again")
    .addStringOption((o) => o.setName("guild").setDescription("In-game guild name").setRequired(true).setMaxLength(40)));

/** The owner's corrections are recorded in the home server's history (AuditLog needs a server), and always in the bot's log. */
async function ownerAudit(interaction: ChatInputCommandInteraction, entry: { entityId: string; metadata: Prisma.InputJsonObject }): Promise<void> {
  console.info(`Public boards (owner ${interaction.user.id}): ${JSON.stringify(entry.metadata)} ${entry.entityId}`);
  const home = interaction.guildId ? await prisma.guild.findUnique({ where: guildWhere(interaction.guildId), select: { id: true } }).catch(() => null) : null;
  if (home) await audit.record({ guildId: home.id, actorId: interaction.user.id, action: "DUNGEON_ADMIN", entityId: entry.entityId, metadata: { ...entry.metadata, by: "owner" } }).catch(() => undefined);
}

export async function executeOwnerBoards(interaction: ChatInputCommandInteraction): Promise<void> {
  const answer = (content: string) => interaction.reply({ content: content.slice(0, 1990), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  if (interaction.user.id !== await botOwnerId(interaction.client)) {
    await answer("Only the Guilded bot's owner can use this command.");
    return;
  }
  const subcommand = interaction.options.getSubcommand();
  if (subcommand === "list") {
    const rows = await listBoardHides(prisma, null);
    await answer(rows.length ? rows.map((row) => `• ${row.name}${row.realmKey ? ` (${row.realmKey})` : ""} · ${row.guildId ? `server ${row.guildId}` : "owner"}${row.reason ? ` · ${row.reason}` : ""}`).join("\n") : "No name is hidden by an officer or the owner.");
    return;
  }
  if (subcommand === "hide" || subcommand === "show") {
    const show = subcommand === "show";
    const reason = show ? null : interaction.options.getString("reason", true);
    const result = await setBoardHide(prisma, { name: interaction.options.getString("name", true), realm: interaction.options.getString("realm"), guildId: null, actorId: interaction.user.id, reason, show });
    if (result.ok && result.changed) await ownerAudit(interaction, { entityId: result.name, metadata: { action: show ? "board-show" : "board-hide", name: result.name, reason } });
    await answer(hideReply(result, show, "en"));
    return;
  }
  if (subcommand === "hide-guild" || subcommand === "show-guild") {
    const hide = subcommand === "hide-guild";
    const result = await setOutsideGuildHidden(prisma, { name: interaction.options.getString("guild", true), hide, actorId: interaction.user.id });
    if (result?.changed) await ownerAudit(interaction, { entityId: result.name, metadata: { action: hide ? "armory-guild-hide" : "armory-guild-show", reason: interaction.options.getString("reason") ?? null } });
    await answer(!result ? "No guild outside Guilded has that name (the list holds only guilds Guilded met in runs and duels)."
      : !result.changed ? `${result.name} was already ${hide ? "hidden" : "shown"}.`
      : hide ? `Hidden: ${result.name}. Its Blizzard roster left the public pages and is no longer read.` : `Shown again: ${result.name}. Its roster returns after the next Armory read (within 6 hours).`);
    return;
  }
  if (subcommand === "reporters") {
    const rows = await duelReportersOf(prisma, interaction.options.getString("name", true));
    await answer(rows.length ? ["Duel reports for that character (exclude one with `exclude who:`; use the PC code or the member key):", ...rows.map((row) => `• ${row.who}: ${row.reports}`)].join("\n") : "No duel report names that character.");
    return;
  }
  if (subcommand === "exclude") {
    const restore = interaction.options.getBoolean("restore") === true;
    const who = interaction.options.getString("who", true).replace(/^PC\s+/i, "").replace(/\s*\(carried\)$/i, "");
    const key = await setDuelReporterExcluded(prisma, who, !restore, interaction.options.getString("note") ?? "");
    if (key) await ownerAudit(interaction, { entityId: key, metadata: { action: restore ? "duel-include" : "duel-exclude" } });
    await answer(!key ? "No single PC or member matches that. Copy it from `reporters`." : restore ? `Restored: ${key}. Its duels count again on the public ladder.` : `Excluded: ${key}. Its duel reports (and the duels it carried) left the public ladder; new ones are refused.`);
    return;
  }
  const restore = subcommand === "restore-run";
  const reason = restore ? null : interaction.options.getString("reason", true);
  const result = await setPublicRunVoid(prisma, { run: interaction.options.getString("run", true), guildId: null, restore });
  if (result.ok && result.changed) await ownerAudit(interaction, { entityId: result.id, metadata: { action: restore ? "public-run-restore" : "public-run-void", dungeon: result.dungeon, reason } });
  await answer(runReply(result, restore, "en"));
}
