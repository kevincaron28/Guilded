import { ActionRowBuilder, EmbedBuilder, MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle, type ButtonInteraction, type ModalSubmitInteraction } from "discord.js";
import { prisma } from "../database.js";
import { createAuditService } from "../services/audit.js";
import { MAX_PLAN } from "../services/core-strategy-cards.js";
import { parseStrategyId, saveCoreStrategy, strategySaveId, syncCoreStrategies } from "../services/core-strategies.js";
import { guildLang } from "../services/guild-bank-member.js";
import { keepPrivateReply } from "../services/private-reply-cleanup.js";
import { checkCoreAccess } from "./core-access.js";

// The button under each boss of a core's strategies channel, and its form. The core's officers and the guild's raid leaders write;
// the right is checked on the click and again when the form comes back.
export async function handleCoreStrategy(interaction: ButtonInteraction | ModalSubmitInteraction): Promise<void> {
  const id = parseStrategyId(interaction.customId);
  const core = id && interaction.guildId ? await prisma.raidCore.findFirst({ where: { id: id.coreId, guild: { discordId: interaction.guildId } }, select: { id: true, guildId: true, name: true, officerRoleId: true } }) : null;
  if (!id || !core) {
    await interaction.reply({ content: "That raid core is gone. / Ce core n'existe plus.", flags: MessageFlags.Ephemeral });
    return;
  }
  if (!await checkCoreAccess(interaction, core)) return;
  const fr = await guildLang(prisma, core.guildId) === "fr";
  const where = { coreId_raidKey_bossKey: { coreId: core.id, raidKey: id.raid.key, bossKey: id.boss.key } };

  if (interaction.isButton()) {
    const row = await prisma.raidCoreStrategy.findUnique({ where });
    const field = new TextInputBuilder().setCustomId("plan").setLabel(id.raid.guide ? fr ? "Nos notes (vide = retirer)" : "Our notes (blank removes them)" : fr ? "Le plan (vide = retirer)" : "The plan (blank removes it)").setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(MAX_PLAN)
      .setPlaceholder(fr ? "Positions, qui fait quoi, cooldowns, lien d'une vidéo" : "Positions, who does what, cooldowns, a video link");
    if (row?.plan) field.setValue(row.plan);
    await interaction.showModal(new ModalBuilder().setCustomId(strategySaveId(core.id, id.raid.key, id.boss.key, row?.planAt ?? null)).setTitle(id.boss.name.slice(0, 45))
      .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(field)));
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const plan = interaction.fields.getTextInputValue("plan").trim();
  if (await saveCoreStrategy(prisma, { coreId: core.id, raidKey: id.raid.key, bossKey: id.boss.key, plan, stamp: id.stamp }) === "changed") {
    // Their text is handed back, and stays until they close it.
    keepPrivateReply(interaction);
    await interaction.editReply({ content: fr ? `⚠️ Un autre officier a changé le plan de **${id.boss.name}** pendant que tu écrivais. Le sien est gardé. Voici ton texte :`
      : `⚠️ Another officer changed the **${id.boss.name}** plan while you were writing. Theirs is kept. Here is your text:`, embeds: plan ? [new EmbedBuilder().setDescription(plan)] : [] });
    return;
  }
  await createAuditService(prisma).record({ guildId: core.guildId, actorId: interaction.user.id, action: "CORE_OFFICER", entityId: core.id, metadata: { change: plan ? "strategy" : "strategy-removed", name: core.name, boss: id.boss.name } });
  const shown = await syncCoreStrategies(interaction.guild, prisma, core.id, { raidKey: id.raid.key, bossKey: id.boss.key });
  await interaction.editReply({ content: !shown
    ? fr ? "⚠️ Le plan est enregistré, mais je n'ai pas pu mettre sa fiche à jour. Vérifie que je peux écrire dans ce salon." : "⚠️ The plan is saved, but I could not update its card. Check that I can post in that channel."
    : plan ? fr ? `✅ Plan de **${id.boss.name}** enregistré.` : `✅ **${id.boss.name}** plan saved.`
      : fr ? `✅ Plan de **${id.boss.name}** retiré.` : `✅ **${id.boss.name}** plan removed.` });
}
