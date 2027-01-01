import { EmbedBuilder, SlashCommandBuilder, type ChatInputCommandInteraction, MessageFlags } from "discord.js";
import { prisma } from "../database.js";
import { createAuditService } from "../services/audit.js";
import { createEpgpService } from "../services/epgp.js";
import { createMeritService, meritScore } from "../services/merit.js";
import { notifications, notify } from "../services/notify.js";
import { hasCorePermission, hasPermission } from "../permissions.js";
import { effectiveRules } from "../services/core-rules.js";
import { createRaidCoreService } from "../services/raid-core.js";
import { guildService, requireGuildContext } from "./context.js";
import { asLang, tx } from "../i18n.js";
import { BRAND } from "../brand.js";
import { coreContext } from "../services/core-context.js";
import { CORE_REQUIRED } from "../services/core-loot-policy.js";
import { weekStart } from "../services/dungeon-rules.js";

const epgpService = createEpgpService(prisma);
const meritService = createMeritService(prisma);
const auditService = createAuditService(prisma);

// Which point pool: leave empty for the guild pool, or name a raid core that keeps its own.
const poolOption = (o: import("discord.js").SlashCommandStringOption) =>
  o.setName("core").setDescription("Raid core (default: this channel)").setAutocomplete(true);

export const epgpCommand = new SlashCommandBuilder()
  .setName("epgp")
  .setDescription("View and manage EPGP.")
  .addSubcommand((sub) => sub.setName("balance").setDescription("View your EP, GP, and PR by point pool.")
    .addStringOption(poolOption))
  .addSubcommand((sub) => sub.setName("history").setDescription("View recent EPGP history (officers can view anyone's).")
    .addUserOption((o) => o.setName("player").setDescription("Guild member (officers only; default you)"))
    .addStringOption(poolOption))
  .addSubcommand((sub) => sub.setName("leaderboard").setDescription("View the EPGP leaderboard.")
    .addStringOption(poolOption))
  .addSubcommand((sub) => sub.setName("award-ep").setDescription("Award EP to a member.")
    .addUserOption((o) => o.setName("player").setDescription("Guild member").setRequired(true))
    .addIntegerOption((o) => o.setName("amount").setDescription("EP amount").setMinValue(1).setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason (pick one, or type your own)").setMinLength(3).setAutocomplete(true).setRequired(true))
    .addStringOption(poolOption))
  .addSubcommand((sub) => sub.setName("award-gp").setDescription("Award GP for an item.")
    .addUserOption((o) => o.setName("player").setDescription("Guild member").setRequired(true))
    .addIntegerOption((o) => o.setName("amount").setDescription("GP amount").setMinValue(1).setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason (pick one, or type your own)").setMinLength(3).setAutocomplete(true).setRequired(true))
    .addStringOption(poolOption))
  .addSubcommand((sub) => sub.setName("decay").setDescription("Apply EPGP decay to the selected point pool.")
    .addStringOption(poolOption)
    .addBooleanOption((o) => o.setName("weekly").setDescription("Turn automatic decay after every weekly reset on or off (instead of applying it now)")))
  .addSubcommand((sub) => sub.setName("reverse").setDescription("Undo an EPGP entry (adds an opposite one; history kept).")
    .addStringOption((o) => o.setName("entry").setDescription("Entry (start typing a name or reason)").setAutocomplete(true).setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Why it is being reversed (pick or type)").setMinLength(3).setAutocomplete(true).setRequired(true)));

function officer(interaction: ChatInputCommandInteraction): boolean {
  return !!interaction.member && hasPermission(interaction.member as Parameters<typeof hasPermission>[0], "dkpOfficer");
}

export async function executeEpgp(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const subcommand = interaction.options.getSubcommand();
  const settings = await guildService.getSettings(context.guildId);
  const lang = asLang(settings?.language);
  // The pool this command works on: the guild pool, or a core that keeps its own points.
  let coreName = interaction.options.getString("core");
  if (settings?.coreLootOnly && subcommand !== "reverse") {
    const core = await coreContext(prisma, context.guildId, interaction.channelId, coreName);
    if (core) coreName = core.id;
    else if (subcommand === "balance") {
      const cores = (await createRaidCoreService(prisma).list(context.guildId)).filter(core => core.separatePool);
      const lines = await Promise.all(cores.map(async core => {
        const own = await epgpService.getStanding(context.memberId, effectiveRules(settings, core).baseGp, core.id);
        return `**${core.name}** — EP ${own.ep} | GP ${own.gp} | PR ${own.pr.toFixed(3)}`;
      }));
      await interaction.reply({ content: lines.join("\n").slice(0, 1900) || tx(lang, "No core is set up yet. Start with /core setup."), flags: MessageFlags.Ephemeral });
      return;
    } else throw new Error(CORE_REQUIRED);
  }
  // minEp: a core's minimum EP (the guild pool has none).
  let pool: { id: string | null; name: string; baseGp: number; decay: number; minEp: number } = { id: null, name: tx(lang, "Guild pool"), baseGp: settings?.baseGp ?? 0, decay: settings?.epgpDecayPercent ?? 0.1, minEp: 0 };
  if (coreName) {
    const core = await createRaidCoreService(prisma).byIdOrName(context.guildId, coreName);
    if (!core.separatePool) throw new Error(tx(lang, "{name} shares the guild pool. Turn on its own pool with /core rules pool:separate first.", { name: core.name }));
    const rules = effectiveRules(settings, core);
    pool = { id: core.id, name: tx(lang, "{name} pool", { name: core.name }), baseGp: rules.baseGp, decay: rules.decayPercent, minEp: rules.minEp };
  }
  const baseGp = pool.baseGp;
  const standing = await epgpService.getStanding(context.memberId, baseGp, pool.id);
  if (subcommand === "balance") {
    const lines = [`**${pool.name}** — EP: **${standing.ep}** | GP: **${standing.gp}** | PR: **${standing.pr.toFixed(3)}**`];
    if (!coreName) {
      for (const core of (await createRaidCoreService(prisma).list(context.guildId)).filter((c) => c.separatePool)) {
        const other = await epgpService.getStanding(context.memberId, effectiveRules(settings, core).baseGp, core.id);
        lines.push(`**${tx(lang, "{name} pool", { name: core.name })}** — EP: **${other.ep}** | GP: **${other.gp}** | PR: **${other.pr.toFixed(3)}**`);
      }
    }
    await interaction.reply({ content: lines.join("\n"), flags: MessageFlags.Ephemeral });
    return;
  }
  if (subcommand === "history") {
    const other = interaction.options.getUser("player");
    let memberId = context.memberId;
    let shown = standing;
    if (other && other.id !== interaction.user.id) {
      if (!officer(interaction)) {
        await interaction.reply({ content: tx(lang, "Only EPGP officers can view someone else's history."), flags: MessageFlags.Ephemeral });
        return;
      }
      memberId = (await guildService.ensureMember(context.guildId, other.id, other.username)).id;
      shown = await epgpService.getStanding(memberId, baseGp, pool.id);
    }
    const history = await epgpService.getHistory(memberId, 10, pool.id);
    // Entry IDs are shown so officers can pass one to /lead epgp reverse.
    await interaction.reply({
      content: [`${other ? `**${other.username}** - ` : ""}EP: **${shown.ep}** | GP: **${shown.gp}** | PR: **${shown.pr.toFixed(3)}**`,
        ...history.map((row) => `EP ${row.epAmount >= 0 ? "+" : ""}${row.epAmount}, GP ${row.gpAmount >= 0 ? "+" : ""}${row.gpAmount} — ${row.reason} \`${row.id}\``)].join("\n"),
      flags: MessageFlags.Ephemeral
    });
    return;
  }
  if (subcommand === "leaderboard") {
    const members = await prisma.member.findMany({ where: { guildId: context.guildId, status: "ACTIVE" }, orderBy: { displayName: "asc" } });
    const rows = await Promise.all(members.map(async (member) => ({ member, standing: await epgpService.getStanding(member.id, baseGp, pool.id) })));
    const merit = settings?.meritEnabled === true;
    const rates = await meritService.getAttendanceRates(context.guildId);
    const scored = rows.map((row) => {
      const seen = rates.get(row.member.id);
      const rate = seen?.rate ?? 0;
      return { ...row, rate, raids: seen?.raids ?? 0, score: merit ? meritScore(row.standing.pr, rate) : row.standing.pr, belowMin: row.standing.ep < pool.minEp };
    });
    // The loot order (loot-priority.ts): players under the core's minimum EP come last.
    scored.sort((a, b) => Number(a.belowMin) - Number(b.belowMin) || b.score - a.score);
    await interaction.reply({ embeds: [new EmbedBuilder().setTitle(`${BRAND.emoji} ${BRAND.name} EPGP${pool.id ? ` — ${pool.name}` : ""}`).setDescription(
      scored.length
        ? scored.map((row, i) => `${i + 1}. ${row.member.displayName} - EP ${row.standing.ep} | GP ${row.standing.gp} | PR ${row.standing.pr.toFixed(3)} | Att ${Math.round(row.rate * 100)}% (${row.raids})${merit ? ` | Merit ${row.score.toFixed(3)}` : ""}${row.belowMin ? ` | ${tx(lang, "under min EP")}` : ""}`).join("\n")
        : tx(lang, "No EPGP recorded.")
    ).setFooter({ text: tx(lang, merit ? "Ranked by merit = PR x attendance over the last 30 days (raids they were recorded in). Ledger is unaffected." : "Att = attendance over the last 30 days (Present = 1, Late = 0.5) and the raids they were recorded in.") + (baseGp > 0 ? ` ${tx(lang, "PR = EP / (GP + {base} base GP).", { base: baseGp })}` : "") + (pool.minEp > 0 ? ` ${tx(lang, "Under {min} EP: listed last.", { min: pool.minEp })}` : "") })] });
    return;
  }
  // A core that keeps its own points: that core's officers change them too (the guild pool stays with EPGP officers).
  const poolCore = pool.id && subcommand !== "reverse" ? await prisma.raidCore.findUnique({ where: { id: pool.id }, select: { officerRoleId: true } }) : null;
  if (!officer(interaction) && !(interaction.member && hasCorePermission(interaction.member as Parameters<typeof hasPermission>[0], poolCore, "loot", "dkpOfficer"))) {
    await interaction.reply({ content: "Only EPGP officers, Officers, Guild Masters, administrators, or the core's officers can change EPGP.", flags: MessageFlags.Ephemeral });
    return;
  }
  if (subcommand === "decay") {
    if (!settings) throw new Error("Guild settings have not been initialized.");
    const weekly = interaction.options.getBoolean("weekly");
    const pricingCore = pool.id ? await prisma.raidCore.findUnique({ where: { id: pool.id } }) : null;
    if (pricingCore?.pricingPolicy) {
      if (weekly !== null) {
        await prisma.raidCore.update({ where: { id: pricingCore.id }, data: { pricingAutoDecay: weekly, ...(weekly ? { lastPricingDecayAt: new Date() } : {}) } });
        await interaction.reply({ content: `Weekly decay for ${pricingCore.name} is ${weekly ? "on (Tuesday 15:00 UTC)" : "off"}. Nothing was decayed now.`, flags: MessageFlags.Ephemeral });
        return;
      }
      if (await prisma.raid.count({ where: { coreId: pricingCore.id, status: "ACTIVE" } })) throw new Error("Finish the active raid before applying decay to this pool.");
    }
    if (weekly !== null) {
      // Every pool (the guild's and each core's own) decays by its own percent after each reset.
      await prisma.guildSettings.update({ where: { guildId: context.guildId }, data: { autoDecay: weekly, ...(weekly ? { lastAutoDecayAt: new Date() } : {}) } });
      await interaction.reply({ content: weekly
        ? "Automatic decay is **on**: after every weekly reset (Tuesday 15:00 UTC) each point pool decays by its own percent (`/core rules decay` for a core's own pool). Nothing was decayed now."
        : "Guild automatic decay is **off**. Preset cores have their own switch: use this command with core and weekly options.", flags: MessageFlags.Ephemeral });
      return;
    }
    const transactions = await epgpService.applyDecay(context.guildId, pool.decay, interaction.user.id, pool.id,
      pricingCore?.pricingPolicy ? `decay:${pricingCore.id}:${weekStart(new Date()).toISOString().slice(0, 10)}` : undefined);
    await auditService.record({
      guildId: context.guildId,
      actorId: interaction.user.id,
      action: "EPGP_TRANSACTION_CREATED",
      metadata: { type: "DECAY", memberCount: transactions.length, percent: pool.decay, pool: pool.name }
    });
    await interaction.reply({
      content: `Applied ${(pool.decay * 100).toFixed(0)}% EPGP decay to ${transactions.length} member(s) in the ${pool.name}.`,
      flags: MessageFlags.Ephemeral
    });
    await notify(interaction.guild, notifications.decayApplied(Math.round(pool.decay * 100), transactions.length));
    return;
  }
  if (subcommand === "reverse") {
    const entryId = interaction.options.getString("entry", true).replace(/`/g, "").trim();
    const reason = interaction.options.getString("reason", true);
    const reversal = await epgpService.reverseTransaction(entryId, interaction.user.id, `Reversal: ${reason}`, context.guildId);
    await auditService.record({
      guildId: context.guildId,
      actorId: interaction.user.id,
      action: "EPGP_TRANSACTION_CREATED",
      entityId: reversal.id,
      metadata: { type: "REVERSAL", reversedId: entryId, epAmount: reversal.epAmount, gpAmount: reversal.gpAmount, reason }
    });
    await interaction.reply({
      content: `Reversed \`${entryId}\`: EP ${reversal.epAmount >= 0 ? "+" : ""}${reversal.epAmount}, GP ${reversal.gpAmount >= 0 ? "+" : ""}${reversal.gpAmount}. Both entries stay in the history.`,
      flags: MessageFlags.Ephemeral
    });
    const reversedMember = await prisma.member.findUnique({ where: { id: reversal.memberId }, select: { displayName: true } });
    await notify(interaction.guild, notifications.epgpChanged(reversedMember?.displayName ?? "member", reversal.epAmount, reversal.gpAmount, `correction: ${reason}`), "loot");
    return;
  }
  const target = interaction.options.getUser("player", true);
  const targetMember = await guildService.ensureMember(context.guildId, target.id, target.username);
  const amount = interaction.options.getInteger("amount", true);
  const reason = interaction.options.getString("reason", true);
  const transaction = subcommand === "award-ep"
    ? await epgpService.awardEP({ guildId: context.guildId, memberId: targetMember.id, amount, reason, createdBy: interaction.user.id, coreId: pool.id })
    : await epgpService.awardItem({ guildId: context.guildId, memberId: targetMember.id, gp: amount, reason, createdBy: interaction.user.id, coreId: pool.id });
  await auditService.record({ guildId: context.guildId, actorId: interaction.user.id, action: "EPGP_TRANSACTION_CREATED", entityId: transaction.id, metadata: { memberId: targetMember.id, epAmount: transaction.epAmount, gpAmount: transaction.gpAmount, reason } });
  await interaction.reply({ content: `Recorded ${transaction.epAmount ? `${transaction.epAmount} EP` : `${transaction.gpAmount} GP`} for ${target.username}.`, flags: MessageFlags.Ephemeral });
  await notify(interaction.guild, notifications.epgpChanged(targetMember.displayName, transaction.epAmount, transaction.gpAmount, reason), "loot");
}
