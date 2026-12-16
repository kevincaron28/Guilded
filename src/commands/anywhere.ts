import { ApplicationIntegrationType, AttachmentBuilder, InteractionContextType, MessageFlags, SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../database.js";
import { config } from "../config.js";
import { BRAND } from "../brand.js";
import { scoreCardPng, type ScoreCard } from "../services/score-card.js";
import { downloadImage } from "../services/card-member.js";
import { cardText, hasAnything, isHiddenProfile, loadAnywhere, profileCard, runsCard, visibleOf, type AnywhereLang } from "../services/anywhere.js";

// 10.1 "Use Guilded anywhere" (services/anywhere.ts has the privacy rules). A global command, installed to a person's own Discord account
// (Add to My Apps), so it is not one more command in every server: servers keep /character profile and /dungeon player. main.ts registers it
// once for the whole application, routes it before any server scope or hosting tier (it reads only the person's own data, in any server or
// DM), and never counts its registration on /health. Discord shows it only once the Developer Portal allows User Install.

export const ANYWHERE_COMMAND = "guilded";

const shareOption = (option: import("discord.js").SlashCommandBooleanOption) => option
  .setName("share").setDescription("Post it for everyone in this chat (public data only). Default: only you see it.")
  .setNameLocalizations({ fr: "partager" })
  .setDescriptionLocalizations({ fr: "Le publier pour tout le monde ici (données publiques seulement). Par défaut : toi seul le vois." });

export const anywhereCommand = new SlashCommandBuilder()
  .setName(ANYWHERE_COMMAND)
  .setDescription("Your Guilded profile and dungeon runs, in any server or DM.")
  .setDescriptionLocalizations({ fr: "Ton profil Guilded et tes donjons, dans n'importe quel serveur ou MP." })
  .setIntegrationTypes(ApplicationIntegrationType.UserInstall)
  .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM, InteractionContextType.PrivateChannel)
  .addSubcommand((sub) => sub.setName("profile").setDescription("Your characters and dungeon totals from every Guilded server.")
    .setNameLocalizations({ fr: "profil" })
    .setDescriptionLocalizations({ fr: "Tes personnages et tes totaux de donjons, de tous tes serveurs Guilded." })
    .addBooleanOption(shareOption))
  .addSubcommand((sub) => sub.setName("runs").setDescription("Your newest dungeon runs and fastest clear.")
    .setNameLocalizations({ fr: "donjons" })
    .setDescriptionLocalizations({ fr: "Tes derniers donjons et ton temps le plus rapide." })
    .addBooleanOption(shareOption));

const langOf = (interaction: ChatInputCommandInteraction): AnywhereLang => interaction.locale?.startsWith("fr") ? "fr" : "en";

function footerText(): string {
  const host = config.PUBLIC_SITE_URL ? new URL(config.PUBLIC_SITE_URL).host : null;
  return host ? `${BRAND.name} · ${host}` : BRAND.name;
}

async function portraitOf(interaction: ChatInputCommandInteraction): Promise<string | undefined> {
  const url = interaction.user.displayAvatarURL({ extension: "png", size: 256, forceStatic: true });
  const image = await downloadImage(url).catch(() => null);
  return image ? image.toString("base64") : undefined;
}

export async function executeAnywhere(interaction: ChatInputCommandInteraction): Promise<void> {
  const lang = langOf(interaction);
  const say = (en: string, fr: string) => lang === "fr" ? fr : en;
  const sub = interaction.options.getSubcommand();
  const asked = interaction.options.getBoolean("share") ?? false;
  // "Hide my profile" wins over share: the person gets their own card privately, with how to show it again.
  const hidden = asked ? await isHiddenProfile(prisma, interaction.user.id) : false;
  const share = asked && !hidden;
  await interaction.deferReply(share ? {} : { flags: MessageFlags.Ephemeral });

  const data = await loadAnywhere(prisma, interaction.user.id);
  if (!hasAnything(data)) {
    await interaction.editReply({ content: say(
      "You have no Guilded profile yet. Join a Discord server that uses Guilded and link your character there with `/character link`.",
      "Tu n'as pas encore de profil Guilded. Rejoins un serveur Discord qui utilise Guilded et lie ton personnage avec `/character link`.") });
    return;
  }
  if (share && sub === "runs" && visibleOf(data, true).runs.length === 0 && data.runs.length > 0) {
    // Nothing public to post: say why privately instead of posting an empty card for everyone.
    await interaction.editReply({ content: say(
      "None of your runs are public yet: your servers don't share their runs publicly (an officer turns it on with `/mod leaderboard`). Run the command without share to see them yourself.",
      "Aucun de tes donjons n'est encore public : tes serveurs ne partagent pas leurs donjons publiquement (un officier l'active avec `/mod leaderboard`). Relance la commande sans partager pour les voir toi-même.") });
    return;
  }
  const person = { name: interaction.user.displayName, portrait: await portraitOf(interaction) };
  const options = { share, lang, footer: footerText() };
  const card: ScoreCard = sub === "runs" ? runsCard(person, data, options) : profileCard(person, data, options);
  const png = await scoreCardPng(card, { branded: true });
  const note = hidden
    ? say("Your profile is hidden from public pages, so only you see this. To share it, show your profile again with `/character privacy action:show`.",
      "Ton profil est masqué des pages publiques, alors toi seul vois ceci. Pour le partager, rends ton profil visible avec `/character privacy action:show`.")
    : null;
  const content = [note, png ? null : cardText(card)].filter(Boolean).join("\n\n");
  await interaction.editReply({
    ...(content ? { content } : {}),
    ...(png ? { files: [new AttachmentBuilder(png, { name: sub === "runs" ? "guilded-runs.png" : "guilded-profile.png" })] } : {}),
    allowedMentions: { parse: [] }
  });
}
