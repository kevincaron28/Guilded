import {
  ActionRowBuilder, MessageFlags, ModalBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle,
  type ButtonInteraction, type GuildMember, type ModalSubmitInteraction, type StringSelectMenuInteraction
} from "discord.js";
import { prisma } from "../database.js";
import { asLang, t, type Lang } from "../i18n.js";
import { goldCandleData } from "../services/goldcandle-prices.js";
import { offerSupply, raidSupplies, suppliesEmbed, type OfferResult, type RaidSupplies } from "../services/raid-supplies.js";
import { MAX_SUPPLY_OFFER } from "../services/raid-supplies-data.js";
import { markGuildChanged } from "../services/standings-feed.js";
import { guildService } from "./context.js";

// The Supplies button on a raid sign-up post (roadmap NV1): a private panel with the raid's flasks and food, and "I'll bring it" by item.
// Button "raidsupply:<raid>:open" -> panel; its menu "raidsupply:<raid>:pick" -> a form "raidsupply:<raid>:<item>" asking how many.
// Nothing is posted in the channel and nobody is pinged; the list is services/raid-supplies.ts.
export const RAID_SUPPLY_PREFIX = "raidsupply:";

type Interaction = ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction;

async function scope(interaction: Interaction) {
  const guild = await guildService.ensureGuild(interaction.guild!.id, interaction.guild!.name);
  const member = await guildService.ensureMember(guild.id, interaction.user.id, (interaction.member as GuildMember | null)?.displayName ?? interaction.user.username);
  return { guildId: guild.id, memberId: member.id, lang: asLang((await guildService.getSettings(guild.id))?.language) };
}

function panel(list: RaidSupplies | null, memberId: string, lang: Lang, note = "") {
  if (!list) return { content: note || t(lang, "supplies.none"), embeds: [], components: [] };
  return {
    content: note, embeds: [suppliesEmbed(list, memberId, lang)], allowedMentions: { parse: [] },
    components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder()
      .setCustomId(`${RAID_SUPPLY_PREFIX}${list.id}:pick`).setPlaceholder(t(lang, "supplies.pick"))
      .addOptions(list.items.slice(0, 25).map(item => {
        const mine = item.offers.find(offer => offer.memberId === memberId)?.quantity ?? 0;
        return { label: item.name.slice(0, 100), value: String(item.id), emoji: item.kind === "flask" ? "🧪" : "🍲",
          description: (mine ? t(lang, "supplies.optionMine", { count: mine, left: item.left }) : t(lang, "supplies.option", { left: item.left })).slice(0, 100) };
      })))]
  };
}

const NOTES: Record<OfferResult, "supplies.saved" | "supplies.same" | "supplies.closed" | "reply.buttonOff" | "supplies.none"> = {
  saved: "supplies.saved", unchanged: "supplies.same", closed: "supplies.closed", off: "reply.buttonOff", item: "supplies.none"
};

export async function handleRaidSupplies(interaction: Interaction): Promise<void> {
  const [raidId, action] = interaction.customId.slice(RAID_SUPPLY_PREFIX.length).split(":");
  if (!interaction.guild || !raidId || !action) return;
  if (interaction.isStringSelectMenu()) {
    // The form must be the first answer to the click, so only the language is read before it.
    const itemId = interaction.values[0] ?? "";
    const label = interaction.component.options.find(option => option.value === itemId)?.label ?? "";
    const lang = asLang((await guildService.getSettings((await guildService.ensureGuild(interaction.guild.id, interaction.guild.name)).id))?.language);
    await interaction.showModal(new ModalBuilder().setCustomId(`${RAID_SUPPLY_PREFIX}${raidId}:${itemId}`).setTitle((label || t(lang, "button.supplies")).slice(0, 45))
      .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("quantity")
        .setLabel(t(lang, "supplies.howMany").slice(0, 45)).setStyle(TextInputStyle.Short).setMinLength(1).setMaxLength(3).setRequired(true))));
    return;
  }
  if (interaction.isModalSubmit()) {
    if (interaction.isFromMessage()) await interaction.deferUpdate(); else await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { guildId, memberId, lang } = await scope(interaction);
    const typed = interaction.fields.getTextInputValue("quantity").trim();
    let note: string;
    if (!/^\d{1,3}$/.test(typed) || Number(typed) > MAX_SUPPLY_OFFER) note = t(lang, "supplies.badNumber", { max: MAX_SUPPLY_OFFER });
    else {
      const result = await offerSupply(prisma, { guildId, raidId, memberId, itemId: Number(action), quantity: Number(typed) });
      if (result === "saved") markGuildChanged(guildId); // the list in game follows
      note = result === "saved" && Number(typed) === 0 ? t(lang, "supplies.removed") : t(lang, NOTES[result]);
    }
    await interaction.editReply(panel(await raidSupplies(prisma, goldCandleData, guildId, { raidId }), memberId, lang, note));
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const { guildId, memberId, lang } = await scope(interaction);
  await interaction.editReply(panel(await raidSupplies(prisma, goldCandleData, guildId, { raidId }), memberId, lang));
}
