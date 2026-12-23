import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, SlashCommandBuilder,
  type ButtonInteraction, type ChatInputCommandInteraction, type GuildMember
} from "discord.js";
import { asLang, type Lang } from "../i18n.js";
import { hasPermission } from "../permissions.js";
import { executeBank } from "./bank.js";
import { recruitId } from "./core-recruit.js";
import { guildService, requireGuildContext } from "./context.js";
import { executeDni } from "./do-not-invite.js";
import { executeDungeonAdmin } from "./dungeon-admin.js";
import { officerAccess } from "./officer-tools.js";
import { executePromotion } from "./promotion.js";
import { executeRaidKillsAdmin } from "./raid-kills-admin.js";
import type { Handler } from "./router.js";

// /officer panel: one message with a button per officer list, so officers stop hunting for commands. It adds no power:
// each button runs the existing command's own read-only list for the clicker (privately), with the same role check as
// the command. Whatever changes something (approve, void, release) stays where it already was.
// One exception: "Recruit for a core" (core-recruit.ts) writes a post, after a private preview.

export const OFFICER_PANEL_PREFIX = "opanel:";

export const officerPanelCommand = new SlashCommandBuilder()
  .setName("officerpanel")
  .setDescription("Buttons for the officer tools.")
  .addBooleanOption((o) => o.setName("post").setDescription("Post it here"));

export interface PanelTool {
  key: string;
  /** The old command name and subcommand its handler expects. */
  command: string;
  sub: string;
  run: Handler;
  label: Record<Lang, string>;
  /** The command that does the rest, shown on the panel. */
  more: string;
}

export const PANEL_TOOLS: readonly PanelTool[] = [
  { key: "promotions", command: "promotion", sub: "list", run: executePromotion, label: { en: "Promotions", fr: "Promotions" }, more: "/officer promotion" },
  { key: "dni", command: "dni", sub: "list", run: executeDni, label: { en: "Do not invite", fr: "Ne pas inviter" }, more: "/mod dni" },
  { key: "bank", command: "bank", sub: "list", run: executeBank, label: { en: "Bank review", fr: "Banque à vérifier" }, more: "/officer bank" },
  { key: "raidkills", command: "raid-kills", sub: "list", run: executeRaidKillsAdmin, label: { en: "Raid kills", fr: "Victoires de raid" }, more: "/lead raid-kills" },
  { key: "sync", command: "dungeon-admin", sub: "sync", run: executeDungeonAdmin, label: { en: "Sync health", fr: "Santé de la synchro" }, more: "/officer dungeon sync" },
  { key: "held", command: "dungeon-admin", sub: "flagged", run: executeDungeonAdmin, label: { en: "Held runs", fr: "Runs retenues" }, more: "/officer dungeon flagged" }
];

export function officerPanelMessage(guildId: string, lang: Lang) {
  const buttons = PANEL_TOOLS.map((tool) => new ButtonBuilder()
    .setCustomId(`${OFFICER_PANEL_PREFIX}${guildId}:${tool.key}`).setLabel(tool.label[lang]).setStyle(ButtonStyle.Secondary));
  const components = [0, 3].map((from) => new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.slice(from, from + 3)));
  components.push(new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder()
    .setCustomId(recruitId(guildId)).setLabel(lang === "fr" ? "Recruter pour un core" : "Recruit for a core").setEmoji("📣").setStyle(ButtonStyle.Primary)));
  const title = lang === "fr" ? "**Outils des officiers**" : "**Officer tools**";
  const intro = lang === "fr"
    ? "Chaque bouton t'affiche la liste, à toi seulement. Pour agir, utilise la commande indiquée."
    : "Each button shows you its list, only to you. To act on something, use the command shown.";
  const lines = PANEL_TOOLS.map((tool) => `• ${tool.label[lang]}${lang === "fr" ? " :" : ":"} \`${tool.more}\``);
  lines.push(lang === "fr" ? "• 📣 Recruter pour un core : prépare le message, te montre l'aperçu, puis le publie"
    : "• 📣 Recruit for a core: prepares the post, shows you a preview, then posts it");
  return { content: `${title}\n${intro}\n${lines.join("\n")}`, components, allowedMentions: { parse: [] as never[] } };
}

export async function executeOfficerPanel(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const lang = asLang((await guildService.getSettings(context.guildId))?.language);
  if (!interaction.member || !hasPermission(interaction.member as GuildMember, "officer")) {
    await interaction.reply({ content: lang === "fr" ? "Seuls les officiers et le maître de guilde peuvent utiliser ces outils." : "Only Officers and Guild Masters can use these tools.", flags: MessageFlags.Ephemeral });
    return;
  }
  const message = officerPanelMessage(context.guildId, lang);
  if (!interaction.options.getBoolean("post")) {
    await interaction.reply({ ...message, flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const channel = interaction.channel;
  const posted = channel && "send" in channel ? await channel.send(message).then(() => true, () => false) : false;
  await interaction.editReply({ content: posted
    ? (lang === "fr" ? "Panneau publié. Seuls les officiers peuvent utiliser ses boutons." : "Panel posted. Only officers can use its buttons.")
    : (lang === "fr" ? "Je ne peux pas écrire dans ce salon." : "I can't post in this channel.") });
}

/** The button seen as the command it stands for: that subcommand, with no option typed. */
export function asCommand(button: ButtonInteraction, command: string, sub: string): ChatInputCommandInteraction {
  const none = () => null;
  const options = {
    getSubcommand: () => sub, getSubcommandGroup: none, get: none, getString: none, getInteger: none, getNumber: none,
    getBoolean: none, getUser: none, getMember: none, getChannel: none, getRole: none, getAttachment: none
  };
  return new Proxy(button, {
    get(target, property) {
      if (property === "commandName") return command;
      if (property === "options") return options;
      const value = Reflect.get(target, property, target) as unknown;
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    }
  }) as unknown as ChatInputCommandInteraction;
}

/** Any step of "Recruit for a core" (its buttons, menus and form). */
export const isCoreRecruitId = (customId: string) => customId.startsWith(OFFICER_PANEL_PREFIX) && customId.split(":")[2] === "recruit";

export async function handleOfficerPanelButton(interaction: ButtonInteraction, tools: readonly PanelTool[] = PANEL_TOOLS): Promise<void> {
  const key = interaction.customId.split(":")[2];
  const tool = tools.find((entry) => entry.key === key);
  if (!tool) return;
  // The panel may be in a channel anyone can read, so the role is checked here before the command checks it again.
  if (!officerAccess(interaction)) {
    await interaction.reply({ content: "Only Officers and Guild Masters can use these tools. / Réservé aux officiers et au maître de guilde.", flags: MessageFlags.Ephemeral });
    return;
  }
  await tool.run(asCommand(interaction, tool.command, tool.sub));
}
