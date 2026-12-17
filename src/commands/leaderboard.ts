import { SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import { legacyView } from "./router.js";
import { executeDungeon } from "./dungeon.js";
import { executeCommunity } from "./community.js";
import { executeEpgp } from "./epgp.js";
import { executeBattleground } from "./battleground.js";
import { executeRaidBoard } from "./raid-board.js";
import { executeRoleBoard } from "./role-board.js";
import { executeGraveyardBoard, executeSurvivorsBoard } from "./hardcore-cards.js";

// /leaderboard (commands restructure, November 2026): one obvious place for every board. A thin
// dispatcher: each board is the existing command's own handler, which sees its old name.
export const LEADERBOARD_BOARDS = {
  dungeon: { legacy: "dungeon", sub: "leaderboard", handler: executeDungeon },
  guild: { legacy: "dungeon", sub: "records", handler: executeDungeon },
  pvp: { legacy: "bg", sub: "duels", handler: executeBattleground },
  community: { legacy: "community", sub: "leaderboard", handler: executeCommunity },
  epgp: { legacy: "epgp", sub: "leaderboard", handler: executeEpgp },
  // (December 2026) The public per-raid boards; its own handler, no older command behind it.
  raids: { legacy: "leaderboard", sub: "raids", handler: executeRaidBoard },
  // (10.0) This guild's role grade boards (role-grades.ts).
  tanks: { legacy: "leaderboard", sub: "tanks", handler: (interaction: ChatInputCommandInteraction) => executeRoleBoard(interaction, "TANK") },
  healers: { legacy: "leaderboard", sub: "healers", handler: (interaction: ChatInputCommandInteraction) => executeRoleBoard(interaction, "HEALER") },
  dps: { legacy: "leaderboard", sub: "dps", handler: (interaction: ChatInputCommandInteraction) => executeRoleBoard(interaction, "DPS") },
  // (10.1) Hardcore (hardcore.ts): the guild's fallen characters, and the living ones longest alive.
  graveyard: { legacy: "leaderboard", sub: "graveyard", handler: executeGraveyardBoard },
  survivors: { legacy: "leaderboard", sub: "survivors", handler: executeSurvivorsBoard }
} as const;
export type LeaderboardBoard = keyof typeof LEADERBOARD_BOARDS;

export const leaderboardCommand = new SlashCommandBuilder()
  .setName("leaderboard")
  .setDescription("Boards: dungeon rating (default), records, PvP, community, EPGP, raids, role grades, Hardcore.")
  .setNameLocalizations({ fr: "classement" })
  .setDescriptionLocalizations({ fr: "Classements : donjons (défaut), records, PvP, communauté, EPGP, raids, notes par rôle, Hardcore." })
  .addStringOption((option) => option.setName("board").setDescription("Which board (default: dungeon rating)")
    .setNameLocalizations({ fr: "tableau" }).setDescriptionLocalizations({ fr: "Quel classement (par défaut : donjons)" })
    .addChoices(
      { name: "Dungeon rating", name_localizations: { fr: "Cote des donjons" }, value: "dungeon" },
      { name: "Guild records (fastest clears)", name_localizations: { fr: "Records de la guilde" }, value: "guild" },
      { name: "PvP: duels", name_localizations: { fr: "PvP : duels" }, value: "pvp" },
      { name: "Community points", name_localizations: { fr: "Points de communauté" }, value: "community" },
      { name: "EPGP", value: "epgp" },
      { name: "Raid progress", name_localizations: { fr: "Progression en raid" }, value: "raids" },
      { name: "Role grades: tanks", name_localizations: { fr: "Notes par rôle : tanks" }, value: "tanks" },
      { name: "Role grades: healers", name_localizations: { fr: "Notes par rôle : soigneurs" }, value: "healers" },
      { name: "Role grades: DPS", name_localizations: { fr: "Notes par rôle : DPS" }, value: "dps" },
      { name: "Hardcore: graveyard", name_localizations: { fr: "Hardcore : cimetière" }, value: "graveyard" },
      { name: "Hardcore: longest alive", name_localizations: { fr: "Hardcore : les plus longtemps en vie" }, value: "survivors" }
    ));

/** Which board a /leaderboard call means (dungeon when none or an unknown one is given). */
export function leaderboardBoard(value: string | null): LeaderboardBoard {
  return value && value in LEADERBOARD_BOARDS ? value as LeaderboardBoard : "dungeon";
}

export async function executeLeaderboard(interaction: ChatInputCommandInteraction): Promise<void> {
  const board = LEADERBOARD_BOARDS[leaderboardBoard(interaction.options.getString("board"))];
  await board.handler(legacyView(interaction, board.legacy, board.sub));
}
