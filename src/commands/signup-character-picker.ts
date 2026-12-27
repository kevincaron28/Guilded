import { ActionRowBuilder, ButtonBuilder, ButtonStyle, escapeMarkdown, StringSelectMenuBuilder, type ButtonInteraction, type ChatInputCommandInteraction, type MessageComponentInteraction, MessageFlags } from "discord.js";
import { prisma } from "../database.js";
import type { Character } from "../generated/prisma/client.js";
import { CHARACTER_REQUIRED } from "../services/signup-character.js";
import { asLang } from "../i18n.js";
import { characterName } from "../services/character-display.js";
import { askPlayerCharacter, linkedLine, type PlayerPrompt } from "./core-link-character.js";

type PickerInteraction = ButtonInteraction | ChatInputCommandInteraction | MessageComponentInteraction;
type Authorize = (choice: MessageComponentInteraction) => Promise<boolean>;

// A paginated private picker also supports owners with more than Discord's 25 menu options.
// `forPlayer`: an officer picks for someone else (/core edit, /core setup). The texts then name that player, and one with
// no linked character gets the "Link a character" message instead of the member's own instructions.
export function pickSignupCharacter(interaction: PickerInteraction, guildId: string, memberId: string, authorize?: Authorize): Promise<Character | null>;
export function pickSignupCharacter(interaction: PickerInteraction, guildId: string, memberId: string, authorize: Authorize | undefined, allowNone: true): Promise<Character | "none" | null>;
export function pickSignupCharacter(interaction: PickerInteraction, guildId: string, memberId: string, authorize: Authorize | undefined, allowNone: false, forPlayer: PlayerPrompt): Promise<Character | null>;
export async function pickSignupCharacter(interaction: PickerInteraction, guildId: string, memberId: string, authorize?: Authorize, allowNone = false, forPlayer?: PlayerPrompt): Promise<Character | "none" | null> {
  const wasAcknowledged = interaction.replied || interaction.deferred;
  if (!wasAcknowledged) await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const characters = await prisma.character.findMany({ where: { memberId, member: { guildId } }, orderBy: [{ name: "asc" }, { realm: "asc" }] });
  if (!characters.length) {
    // The raid signup buttons: no character is fine, the class is asked under the signup reply instead.
    if (allowNone) return "none" as const;
    if (forPlayer) {
      const asked = await askPlayerCharacter(interaction, forPlayer);
      if (asked) await asked.done(`${linkedLine(asked)}✅ **${escapeMarkdown(asked.player)}** · ${escapeMarkdown(characterName(asked.character))}`);
      return asked?.character ?? null;
    }
    const reply = { content: CHARACTER_REQUIRED, components: [] };
    if (wasAcknowledged) await interaction.followUp({ ...reply, flags: MessageFlags.Ephemeral });
    else await interaction.editReply(reply);
    return null;
  }
  if (characters.length === 1) return characters[0]!;
  const lang = asLang((await prisma.guildSettings.findUnique({ where: { guildId }, select: { language: true } }))?.language);
  const text = (en: string, fr: string) => lang === "fr" ? fr : en;
  let page = 0;
  const player = forPlayer ? `**${escapeMarkdown(forPlayer.player)}**` : "";
  const question = player ? text(`Which character does ${player} bring? Choose its name and realm.`, `Quel personnage ${player} amène-t-il? Choisis son nom et son royaume.`)
    : text("Which character are you bringing? Choose their name and realm.", "Quel personnage amènes-tu? Choisis son nom et son royaume.");
  const screen = () => ({ content: question, allowedMentions: { parse: [] as never[] }, components: [
    new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId("signupchar:choose").setPlaceholder(player ? text("Their character for this core", "Son personnage pour ce core") : text("Your character for this signup", "Ton personnage pour cette inscription"))
      .addOptions(characters.slice(page * 25, (page + 1) * 25).map(character => ({ label: `${characterName(character)} — ${character.realm}`.slice(0, 100), description: character.className.slice(0, 100), value: character.id })))),
    ...(characters.length > 25 ? [new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("signupchar:previous").setLabel(text("Previous", "Précédents")).setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
      new ButtonBuilder().setCustomId("signupchar:next").setLabel(text("Next", "Suivants")).setStyle(ButtonStyle.Secondary).setDisabled((page + 1) * 25 >= characters.length))] : [])
  ] });
  const message = wasAcknowledged ? await interaction.followUp({ ...screen(), flags: MessageFlags.Ephemeral, fetchReply: true })
    : await interaction.editReply(screen());
  const expires = Date.now() + 5 * 60_000;
  while (Date.now() < expires) {
    const choice = await message.awaitMessageComponent({ time: Math.max(1, expires - Date.now()), filter: value => value.user.id === interaction.user.id && value.customId.startsWith("signupchar:") }).catch(() => null);
    if (!choice) break;
    if (authorize && !await authorize(choice)) {
      await interaction.webhook.editMessage(message.id, { components: [] });
      return null;
    }
    if (choice.isStringSelectMenu()) {
      const character = characters.find(value => value.id === choice.values[0]);
      if (!character) { await choice.deferUpdate(); continue; }
      await choice.update({ content: `${text("Selected character", "Personnage choisi")} : **${characterName(character)} — ${character.realm}**.`, components: [] });
      return character;
    }
    page = Math.max(0, Math.min(Math.ceil(characters.length / 25) - 1, page + (choice.customId === "signupchar:next" ? 1 : -1)));
    await choice.update(screen());
  }
  await interaction.webhook.editMessage(message.id, { content: text("Selection expired. No signup was added.", "Choix expiré. Aucune inscription n'a été ajoutée."), components: [] });
  return null;
}
