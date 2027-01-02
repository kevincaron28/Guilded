import { EmbedBuilder, type ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../database.js";
import { config } from "../config.js";
import { guildWhere } from "../services/guild-scope.js";
import { className } from "../services/dungeon-card.js";
import { displayCharacterName } from "../services/character-display.js";
import { loadRoleBoard, ROLE_GRADE_RULES, ROLE_GRADES_BEST, ROLE_GRADES_BETA, type GradeRole, type RoleBoard } from "../services/role-grades.js";
import { BRAND } from "../brand.js";

// (10.0) /leaderboard board:tanks|healers|dps: this guild's role board. Each member's best role grade in each dungeon this season,
// averaged (role-grades.ts). The dungeon rating is unchanged: grades sit beside it, like a Warcraft Logs parse beside a Raider.IO score.

type Lang = "en" | "fr";
const TITLES: Record<GradeRole, [string, string]> = { TANK: ["Tanks", "Tanks"], HEALER: ["Healers", "Soigneurs"], DPS: ["DPS", "DPS"] };
const PARAM: Record<GradeRole, string> = { TANK: "tank", HEALER: "healer", DPS: "dps" };

export function roleBoardEmbed(board: RoleBoard, lang: Lang, options: { siteUrl?: string | null } = {}): EmbedBuilder {
  const fr = lang === "fr";
  const [en, frTitle] = TITLES[board.role];
  const embed = new EmbedBuilder().setColor(BRAND.colors.gold).setTitle(fr ? `Notes par rôle (bêta) : ${frTitle}` : `Role grades (beta): ${en}`);
  if (options.siteUrl) embed.setURL(`${new URL(options.siteUrl).origin}${fr ? "/fr" : ""}/leaderboards/roles/?role=${PARAM[board.role]}`);
  // (27 December 2026) Beta while the timings and weights are tuned (ROLE_GRADES_BETA), with or without rows.
  const beta = fr ? ROLE_GRADES_BETA.fr : ROLE_GRADES_BETA.en;
  if (!board.rows.length) {
    embed.setFooter({ text: beta });
    return embed.setDescription(fr
      ? `Personne n'est encore classé. Un parcours compte ici quand ${ROLE_GRADE_RULES.minCohort} parcours du même rôle et du même donjon se comparent (toutes les guildes ; dès ${ROLE_GRADE_RULES.earlyCohort}, il montre une note provisoire), et un membre apparaît ici avec de tels parcours dans ${ROLE_GRADE_RULES.boardMinDungeons} donjons. Il faut Guilded 10.0 en jeu.`
      : `No one is ranked yet. A run counts here once ${ROLE_GRADE_RULES.minCohort} runs of the same role and dungeon compare (every guild counts; from ${ROLE_GRADE_RULES.earlyCohort} it shows an early grade), and a member shows here with such runs in ${ROLE_GRADE_RULES.boardMinDungeons} dungeons. Needs Guilded 10.0 in game.`);
  }
  const lines = board.rows.slice(0, 15).map((row, index) => `**${index + 1}.** ${displayCharacterName(row.character)}${row.className ? ` (${className(row.className, lang)})` : ""}: **${row.grade}** · ${fr ? "meilleure" : "best"} ${row.best} · ${row.dungeons} ${fr ? "donjons" : "dungeons"}`);
  return embed.setDescription(lines.join("\n"))
    .setFooter({ text: `${fr ? "Note 0-100 face au même rôle (et à sa classe dès qu'assez de parcours le permettent) dans le même donjon cette saison. Ne change pas la cote." : "Grade 0-100 against the same role (and the same class once enough runs allow it) in the same dungeon this season. It does not change the rating."}\n${fr ? ROLE_GRADES_BEST.fr : ROLE_GRADES_BEST.en}\n${beta}` });
}

export async function executeRoleBoard(interaction: ChatInputCommandInteraction, role: GradeRole): Promise<void> {
  const own = interaction.guildId ? await prisma.guild.findUnique({ where: guildWhere(interaction.guildId), select: { id: true, settings: { select: { language: true } } } }) : null;
  const lang: Lang = own?.settings?.language === "fr" ? "fr" : interaction.locale?.startsWith("fr") ? "fr" : "en";
  const board = own ? await loadRoleBoard(prisma, role, { guildId: own.id }) : { role, since: null, rows: [], graded: 0 };
  await interaction.reply({ embeds: [roleBoardEmbed(board, lang, { siteUrl: config.PUBLIC_SITE_URL ?? null })], allowedMentions: { parse: [] } });
}
