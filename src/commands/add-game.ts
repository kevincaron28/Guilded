import { MessageFlags, SlashCommandBuilder, type ChatInputCommandInteraction, type GuildMember } from "discord.js";
import { ensureWelcomePanel } from "../services/onboarding.js";
import { addGameHub, canAddGame, cleanGameName, MAX_GAME_NAME } from "../services/game-hub.js";
import { asLang } from "../i18n.js";
import { prisma } from "../database.js";
import { guildService } from "./context.js";

// "Add a game" (owner, 11 December 2026): /setup game name:Diablo. Server owner or Administrator only.
export const addGameCommand = new SlashCommandBuilder()
  .setName("game")
  .setDescription("Add a game: role and channels.")
  .addStringOption((o) => o.setName("name").setDescription("Game").setRequired(true).setMaxLength(MAX_GAME_NAME));

export async function executeAddGame(interaction: ChatInputCommandInteraction): Promise<void> {
  const guild = interaction.guild;
  if (!guild) return;
  const record = await guildService.ensureGuild(guild.id, guild.name);
  const settings = await guildService.getSettings(record.id);
  const lang = asLang(settings?.language);
  const fr = lang === "fr";
  if (!canAddGame(interaction.member as GuildMember, guild.ownerId)) {
    await interaction.reply({ content: fr ? "Seuls le propriétaire du serveur et les administrateurs peuvent ajouter un jeu." : "Only the server owner or an administrator can add a game.", flags: MessageFlags.Ephemeral });
    return;
  }
  const name = cleanGameName(interaction.options.getString("name", true));
  if (!name) {
    await interaction.reply({ content: fr ? "Donne un nom de jeu avec des lettres ou des chiffres." : "Give a game name with letters or numbers.", flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  try {
    const result = await addGameHub(guild, prisma, record.id, { name }, lang, interaction.user.tag);
    const fresh = await guildService.getSettings(record.id);
    const welcome = fresh?.welcomeChannelId ? await guild.channels.fetch(fresh.welcomeChannelId).catch(() => null) : null;
    if (fresh && welcome?.isTextBased() && "messages" in welcome) await ensureWelcomePanel(welcome, fresh, lang).catch(() => undefined);
    const lines = fr ? [
      `**${name}** : ${result.roleCreated ? "rôle créé" : "rôle existant réutilisé"} (<@&${result.role.id}>), catégorie <#${result.categoryId}>.`,
      result.created.length ? `Salons créés : ${result.created.join(", ")}.` : "Tous les salons existaient déjà.",
      result.offered ? "Les membres le choisissent dans le panneau de bienvenue (choix de jeu)." : "Le menu de jeux est plein (25) : ajoute le rôle à la main dans /setup start, étape 5.",
      "Seuls ce rôle, le Maître de guilde et les officiers voient la catégorie."
    ] : [
      `**${name}**: ${result.roleCreated ? "role created" : "existing role reused"} (<@&${result.role.id}>), category <#${result.categoryId}>.`,
      result.created.length ? `Channels created: ${result.created.join(", ")}.` : "Every channel already existed.",
      result.offered ? "Members pick it on the welcome panel's game menu." : "The game menu is full (25): add the role by hand in /setup start, step 5.",
      "Only this role, the Guild Master and officers see the category."
    ];
    await interaction.editReply({ content: lines.join("\n"), allowedMentions: { parse: [] } });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    await interaction.editReply({ content: fr ? `Le jeu n'a pas pu être ajouté : ${reason}. Le bot a besoin de Gérer les rôles et Gérer les salons.` : `The game could not be added: ${reason}. The bot needs Manage Roles and Manage Channels.` });
  }
}
