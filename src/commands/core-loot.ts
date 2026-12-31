import {
  ActionRowBuilder, MessageFlags, StringSelectMenuBuilder,
  type ButtonInteraction, type Guild as DiscordGuild, type MessageComponentInteraction
} from "discord.js";
import { prisma } from "../database.js";
import { asLang, type Lang } from "../i18n.js";
import { createAuditService } from "../services/audit.js";
import { coreLootChangedText, refreshCoreLoot } from "../services/core-loot.js";
import { asLootMode, coreLootText, effectiveRules, LOOT_MODE_HELP, LOOT_MODE_HELP_FR, LOOT_MODES, type LootMode } from "../services/core-rules.js";
import { markGuildChanged } from "../services/standings-feed.js";
import { checkCoreAccess } from "./core-access.js";
import { guildService } from "./context.js";

// The one place a raid core's loot method is changed by clicking: the core card (Officer > Loot method) and /core edit both
// open this menu. /core rules loot_mode:... saves through the same `saveCoreLoot`.

const pick = (lang: Lang, en: string, fr: string) => (lang === "fr" ? fr : en);

/** Saves a core's method, brings its posts in line and answers what changed. `null` follows the guild's default again. */
export async function saveCoreLoot(discordGuild: DiscordGuild | null, guildId: string, coreId: string, lootMode: LootMode | null, actorId: string): Promise<string> {
  const settings = await guildService.getSettings(guildId);
  const before = await prisma.raidCore.findFirstOrThrow({ where: { id: coreId, guildId } });
  const core = await prisma.raidCore.update({ where: { id: before.id }, data: { lootMode, ...(settings?.coreLootOnly ? { separatePool: true } : {}) } });
  await createAuditService(prisma).record({ guildId, actorId, action: "CORE_OFFICER", entityId: core.id, metadata: { change: "loot", name: core.name, before: before.lootMode, after: lootMode } });
  markGuildChanged(guildId);
  return coreLootChangedText(asLang(settings?.language), core, settings?.lootMode, await refreshCoreLoot(discordGuild, prisma, guildId, core.id));
}

/** The menu, in its own private message. Returns the answer it ended on, or null when nothing was picked. */
export async function pickCoreLoot(i: ButtonInteraction, guildId: string, coreId: string): Promise<string | null> {
  if (!await checkCoreAccess(i, coreId)) return null;
  const core = await prisma.raidCore.findFirstOrThrow({ where: { id: coreId, guildId } });
  const settings = await guildService.getSettings(guildId);
  const lang = asLang(settings?.language);
  const selected = effectiveRules(settings, core).lootMode;
  const pickerId = `coreloot:${core.id}`;
  const help = lang === "fr" ? LOOT_MODE_HELP_FR : LOOT_MODE_HELP;
  await i.reply({
    content: pick(lang, `🎲 **${core.name}**: pick its loot method. Its card, its raids and its recruiting post follow; the other cores keep theirs.`,
      `🎲 **${core.name}** : choisis sa méthode de butin. Sa carte, ses raids et son message de recrutement suivent; les autres cores gardent la leur.`),
    components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(pickerId)
      .setPlaceholder(pick(lang, "This core's loot method", "Le butin de ce core"))
      .addOptions(LOOT_MODES.map((value) => ({ value, label: coreLootText(lang, value), description: help[value].slice(0, 100), default: value === selected }))))],
    flags: MessageFlags.Ephemeral
  });
  const message = await i.fetchReply();
  const choice = await message.awaitMessageComponent({ time: 5 * 60_000,
    filter: (value: MessageComponentInteraction) => value.user.id === i.user.id && value.customId === pickerId }).catch(() => null);
  if (!choice?.isStringSelectMenu()) {
    await i.editReply({ content: pick(lang, "Nothing picked in time: the loot method stays as it was.", "Choix expiré : la méthode de butin reste la même."), components: [] });
    return null;
  }
  if (!await checkCoreAccess(choice, core.id)) return null;
  await choice.deferUpdate();
  const answer = await saveCoreLoot(i.guild, guildId, core.id, asLootMode(choice.values[0]), i.user.id);
  await i.editReply({ content: answer, components: [] });
  return answer;
}
