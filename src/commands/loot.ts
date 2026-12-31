import { coreContext } from "../services/core-context.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, SlashCommandBuilder, StringSelectMenuBuilder, type ChatInputCommandInteraction, type MessageComponentInteraction, MessageFlags } from "discord.js";
import { createLootService } from "../services/loot.js";
import { notifications, notify } from "../services/notify.js";
import { createWishlistService } from "../services/wishlist.js";
import { describeReserves } from "../services/reserves.js";
import { placeReserve, removeReserve, type ReserveOutcome } from "../services/reserve-requests.js";
import { characterName } from "../services/character-display.js";
import { prisma } from "../database.js";
import { hasCorePermission } from "../permissions.js";
import { coreForRaid, effectiveRules, LOOT_MODE_LABEL } from "../services/core-rules.js";
import { createItemValueService } from "../services/item-values.js";
import { correctableAwards, correctAward, plusOneCounts, plusOneSnapshot, plusOneText } from "../services/core-loot.js";
import { describePriority, priorityFor } from "../services/loot-priority.js";
import { createAuditService } from "../services/audit.js";
import { guildService, requireGuildContext } from "./context.js";
import { asLang, t, tx, type Lang } from "../i18n.js";
import { LOOT_MODE_LABEL_FR } from "../services/core-rules.js";
import { readPricingPolicy } from "../services/raid-pricing.js";

const lootService = createLootService(prisma);
const wishlistService = createWishlistService(prisma);
const itemValues = createItemValueService(prisma);

export const lootCommand = new SlashCommandBuilder()
  .setName("loot").setDescription("Auction and track raid loot.")
  .addSubcommand((sub) => sub.setName("auction").setDescription("Start a loot auction.")
    .addStringOption((o) => o.setName("item").setDescription("Item name").setRequired(true))
    .addIntegerOption((o) => o.setName("minimum").setDescription("Minimum bid (default: your guild's setting)").setMinValue(1))
    .addIntegerOption((o) => o.setName("increment").setDescription("Bid increment (default: your guild's setting)").setMinValue(1))
    .addIntegerOption((o) => o.setName("duration").setDescription("How long, in seconds (pick one, or type)").setMinValue(1).setMaxValue(86400).setAutocomplete(true))
    .addStringOption((o) => o.setName("boss").setDescription("Boss that dropped it"))
    .addStringOption((o) => o.setName("raid").setDescription("Raid (for loot history)").setAutocomplete(true)))
  .addSubcommand((sub) => sub.setName("award").setDescription("Give an item straight to a player (council or manual award).")
    .addStringOption((o) => o.setName("item").setDescription("Item name").setRequired(true))
    .addUserOption((o) => o.setName("player").setDescription("Who gets it").setRequired(true))
    .addIntegerOption((o) => o.setName("gp").setDescription("GP to charge (default 0)").setMinValue(0))
    .addBooleanOption((o) => o.setName("offspec").setDescription("Off-spec win: charge the core's off-spec share of the price (default 50%)"))
    .addStringOption((o) => o.setName("boss").setDescription("Boss that dropped it"))
    .addStringOption((o) => o.setName("raid").setDescription("Raid (for loot history)").setAutocomplete(true)))
  .addSubcommand((sub) => sub.setName("bid").setDescription("Bid on an active auction.")
    .addStringOption((o) => o.setName("auction").setDescription("Auction (start typing the item)").setAutocomplete(true).setRequired(true))
    .addIntegerOption((o) => o.setName("amount").setDescription("Bid amount").setMinValue(1).setRequired(true)))
  .addSubcommand((sub) => sub.setName("close").setDescription("Close an auction.")
    .addStringOption((o) => o.setName("auction").setDescription("Auction (start typing the item)").setAutocomplete(true).setRequired(true)))
  .addSubcommand((sub) => sub.setName("priority").setDescription("Who gets an item by EPGP, or the raid's +1 list (view, correct).")
    .addStringOption((o) => o.setName("item").setDescription("Item (not needed for a +1 list)").setAutocomplete(true).setMaxLength(100))
    .addStringOption((o) => o.setName("raid").setDescription("Raid, to use its core's roster, prices and pool (start typing its name)").setAutocomplete(true)))
  .addSubcommand((sub) => sub.setName("history").setDescription("View awarded loot.").addStringOption(o => o.setName("core").setDescription("Raid core (defaults to this channel)").setAutocomplete(true)))
  .addSubcommand((sub) => sub.setName("reserves").setDescription("Who soft-reserved what (the list kept in the game addon).")
    .addStringOption((o) => o.setName("item").setDescription("Only this item (part of its name), or one character's reserves").setMaxLength(100)))
  .addSubcommand((sub) => sub.setName("reserve").setDescription("Soft-reserve an item on the loot keeper's open list.")
    .addStringOption((o) => o.setName("item").setDescription("Item link, Wowhead link, number or name").setRequired(true).setAutocomplete(true).setMaxLength(300))
    .addStringOption((o) => o.setName("character").setDescription("Your character (default: your main)").setAutocomplete(true)))
  .addSubcommand((sub) => sub.setName("unreserve").setDescription("Take back one of your soft reserves.")
    .addStringOption((o) => o.setName("item").setDescription("Item link, Wowhead link, number or name").setRequired(true).setAutocomplete(true).setMaxLength(300))
    .addStringOption((o) => o.setName("character").setDescription("Your character (default: your main)").setAutocomplete(true)));

// Officers and above run every auction; a core's officers run the auctions of that core's raids.
function officer(interaction: ChatInputCommandInteraction, core: { officerRoleId: string | null } | null): boolean {
  return !!interaction.member && hasCorePermission(interaction.member as Parameters<typeof hasCorePermission>[0], core, "loot");
}

/** One of the member's own characters: the picked one, else the main. */
async function ownReserveCharacter(memberId: string, picked: string | null) {
  const rows = await prisma.character.findMany({ where: { memberId }, orderBy: [{ isMain: "desc" }, { name: "asc" }], take: 50 });
  if (!picked) return rows[0] ?? null;
  const wanted = picked.trim().toLowerCase();
  const found = rows.find((row) => row.id === picked || row.name.toLowerCase() === wanted || characterName(row).toLowerCase() === wanted);
  if (!found) throw new Error("That character is not one of yours.");
  return found;
}

export function reserveAnswer(lang: Lang, outcome: ReserveOutcome, character: string): string {
  const values = { item: outcome.itemName, character };
  if (outcome.kind === "cancelled") return tx(lang, "Cancelled: **{item}** for **{character}** had not reached the game yet.", values);
  if (outcome.kind === "kept") return tx(lang, "**{item}** stays reserved for **{character}**.", values);
  if (outcome.kind === "removal") return tx(lang, "**{item}** will be removed for **{character}** at the loot keeper's next /reload.", values);
  const lines = [tx(lang, "Asked: **{item}** for **{character}**. It is added at the loot keeper's next /reload; check with /loot reserves.", values)];
  if (outcome.replaced) lines.push(tx(lang, "It replaces your earlier reserve (one per player)."));
  if (!outcome.itemId) lines.push(tx(lang, "Guilded does not know this item's number, so the loot keeper adds it by hand. For an automatic reserve, give its link or its Wowhead address."));
  return lines.join("\n");
}

// The +1 list of a raid, with a menu to correct an award: a wrong one is taken back, or stays without its +1 (bank, enchanter, off-spec).
async function showPlusOnes(interaction: ChatInputCommandInteraction, lang: Lang, guildId: string, raid: { id: string; title: string }): Promise<void> {
  const fr = lang === "fr";
  const list = async () => plusOneText(lang, raid.title, await plusOneCounts(prisma, guildId, raid.id));
  const awards = await correctableAwards(prisma, guildId, raid.id);
  const allowedMentions = { parse: [] };
  await interaction.reply({ content: await list(), flags: MessageFlags.Ephemeral, allowedMentions,
    components: awards.length ? [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId("plus1:award")
      .setPlaceholder(fr ? "Corriger un objet donné…" : "Correct an award…")
      .addOptions(awards.map((award) => ({ value: award.id, label: `${award.name}: ${award.item}`.slice(0, 100), description: award.counts ? "+1" : fr ? "pas compté" : "not counted" }))))] : [] });
  if (!awards.length) return;
  const message = await interaction.fetchReply();
  const wait = (ids: string[]) => message.awaitMessageComponent({ time: 5 * 60_000,
    filter: (value: MessageComponentInteraction) => value.user.id === interaction.user.id && ids.includes(value.customId) }).catch(() => null);
  const picked = await wait(["plus1:award"]);
  const award = picked?.isStringSelectMenu() ? awards.find((row) => row.id === picked.values[0]) : undefined;
  if (!picked || !award) { await interaction.editReply({ components: [] }).catch(() => undefined); return; }
  const button = (id: string, label: string, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
  await picked.update({ content: fr ? `**${award.item}** (${award.name}) : que veux-tu corriger ?` : `**${award.item}** (${award.name}): what should change?`, allowedMentions,
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(
      award.counts ? button("plus1:uncount", fr ? "Garder, sans +1" : "Keep it, no +1") : button("plus1:count", fr ? "Compter un +1" : "Count a +1"),
      button("plus1:remove", fr ? "Retirer de l'historique" : "Remove it", ButtonStyle.Danger), button("plus1:keep", fr ? "Ne rien changer" : "Change nothing"))] });
  const answer = await wait(["plus1:uncount", "plus1:count", "plus1:remove", "plus1:keep"]);
  const change = answer?.customId.slice("plus1:".length);
  if (!answer || (change !== "remove" && change !== "count" && change !== "uncount")) {
    if (answer) await answer.deferUpdate();
    await interaction.editReply({ content: await list(), components: [], allowedMentions }).catch(() => undefined);
    return;
  }
  await answer.deferUpdate();
  const done = await correctAward(prisma, guildId, award.id, change, interaction.user.id);
  if (done) await createAuditService(prisma).record({ guildId, actorId: interaction.user.id, action: "RAID_OFFICER", entityId: raid.id, metadata: { change: `loot ${change}`, awardId: award.id, item: done.item, player: done.name } });
  const note = !done ? (fr ? "Cet objet n'est déjà plus dans l'historique." : "That award is already gone.")
    : change === "remove" ? (fr ? `✅ Retiré : ${done.item} (${done.name}).` : `✅ Removed: ${done.item} (${done.name}).`)
      : change === "count" ? (fr ? `✅ ${done.item} compte maintenant un +1 pour ${done.name}.` : `✅ ${done.item} now counts a +1 for ${done.name}.`)
        : (fr ? `✅ ${done.item} reste à ${done.name}, sans +1.` : `✅ ${done.item} stays with ${done.name}, without a +1.`);
  await interaction.editReply({ content: `${note}\n\n${await list()}`.slice(0, 2000), components: [], allowedMentions });
}

export async function executeLoot(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const subcommand = interaction.options.getSubcommand();
  const lang = asLang((await guildService.getSettings(context.guildId))?.language);
  if (subcommand === "reserves") {
    await interaction.reply({ content: await describeReserves(prisma, context.guildId, interaction.options.getString("item") ?? undefined, new Date(), lang), flags: MessageFlags.Ephemeral });
    return;
  }
  if (subcommand === "reserve" || subcommand === "unreserve") {
    const character = await ownReserveCharacter(context.memberId, interaction.options.getString("character"));
    if (!character) {
      await interaction.reply({ content: tx(lang, "Link your character first (/character link), then reserve."), flags: MessageFlags.Ephemeral });
      return;
    }
    const input = { guildId: context.guildId, memberId: context.memberId, character: character.name, realm: character.realm, item: interaction.options.getString("item", true) };
    const outcome = subcommand === "reserve" ? await placeReserve(prisma, input) : await removeReserve(prisma, input);
    await interaction.reply({ content: reserveAnswer(lang, outcome, characterName(character)), flags: MessageFlags.Ephemeral });
    return;
  }
  const managing = subcommand === "auction" || subcommand === "close" || subcommand === "award" || subcommand === "priority";
  // Loot council can be set for the whole guild (/config loot-mode) or for one
  // core (/core rules); a raid made for a core follows that core's mode.
  const guildSettings = await guildService.getSettings(context.guildId);
  let raidForMode = subcommand === "auction" || subcommand === "award" || subcommand === "priority" ? interaction.options.getString("raid") : null;
  if (subcommand === "bid" || subcommand === "close") {
    const auction = await prisma.auction.findFirst({ where: { id: interaction.options.getString("auction", true), guildId: context.guildId }, select: { raidId: true } });
    raidForMode = auction?.raidId ?? null;
  }
  if (!raidForMode && ["auction", "award", "priority"].includes(subcommand)) {
    const channelCore = await coreContext(prisma, context.guildId, interaction.channelId);
    if (channelCore) {
      const raids = await prisma.raid.findMany({ where: { guildId: context.guildId, coreId: channelCore.id, status: "ACTIVE" }, take: 2 });
      if (raids.length !== 1) throw new Error(tx(lang, "Choose raid: to use this core's loot rules and history."));
      raidForMode = raids[0]?.id ?? null;
    }
  }
  if (raidForMode && !await prisma.raid.findFirst({ where: { id: raidForMode, guildId: context.guildId }, select: { id: true } })) throw new Error(tx(lang, "That raid does not belong to this guild."));
  const raidCore = await coreForRaid(prisma, context.guildId, raidForMode);
  // Checked once the raid (and so its core) is known: a core's officers manage that core's loot only.
  if (managing && !officer(interaction, raidCore)) {
    await interaction.reply({ content: tx(lang, "Only officers, Guild Masters, or administrators can manage auctions."), flags: MessageFlags.Ephemeral });
    return;
  }
  const rules = effectiveRules(guildSettings, raidCore);
  if (guildSettings?.coreLootOnly && ["auction", "award", "priority", "bid"].includes(subcommand) && !raidCore?.separatePool) {
    throw new Error(tx(lang, "Loot is kept per core. Choose raid: with a core raid."));
  }
  const lootMode = rules.lootMode;
  if (subcommand === "priority" && lootMode === "MS_OS_PLUS1") {
    // No points order with this method: the +1 count of the raid is what decides who rolls first.
    if (!raidForMode) throw new Error(tx(lang, "Choose raid: the +1 count is kept per raid."));
    const raid = await prisma.raid.findUniqueOrThrow({ where: { id: raidForMode }, select: { title: true } });
    await showPlusOnes(interaction, lang, context.guildId, { id: raidForMode, title: raid.title });
    return;
  }
  if (subcommand === "priority") {
    const itemName = interaction.options.getString("item");
    if (!itemName) throw new Error(tx(lang, "Choose item: to see who gets it."));
    const result = await priorityFor(prisma, context.guildId, itemName, { coreId: raidCore?.id ?? null, separatePool: rules.separatePool, baseGp: rules.baseGp, minEp: rules.minEp, visibleTies: !!readPricingPolicy(raidCore?.pricingPolicy) });
    await interaction.reply({ content: describePriority(itemName, raidCore?.name ?? null, result).slice(0, 1990), flags: MessageFlags.Ephemeral });
    return;
  }
  if (subcommand === "award") {
    const user = interaction.options.getUser("player", true);
    const target = await guildService.ensureMember(context.guildId, user.id, user.username);
    const itemName = interaction.options.getString("item", true);
    // EPGP priority: an item without an explicit price costs its set price.
    let gp = interaction.options.getInteger("gp");
    const policy = readPricingPolicy(raidCore?.pricingPolicy);
    if (policy && gp === null) throw new Error("This core uses the pricing preset. Use the in-game quote, or enter gp: explicitly from the raid's saved prices. Discord cannot verify equipment metadata from an item name.");
    if (policy && gp !== null && gp > 100000) throw new Error("The preset price cannot exceed 100000 GP.");
    let usedSetPrice = false;
    if (gp === null && lootMode === "PRIORITY") {
      const price = await itemValues.priceOf(context.guildId, raidCore?.id ?? null, { name: itemName });
      if (price !== null) { gp = price; usedSetPrice = true; }
    }
    // Off-spec: the core's share of the price (a GP typed by hand is the price it applies to).
    const offspec = interaction.options.getBoolean("offspec") === true;
    const basePrice = gp ?? 0;
    if (offspec && gp !== null) gp = Math.round(gp * rules.offspecPercent / 100);
    const award = await lootService.awardDirect({
      guildId: context.guildId, memberId: target.id, itemName,
      gp: gp ?? 0, raidId: raidForMode ?? undefined,
      ...(policy && raidCore ? { pricingSnapshot: { preset: policy.preset, edition: policy.edition, revision: raidCore.pricingRevision, coreId: raidCore.id,
        itemLink: itemName, baseGp: basePrice, finalGp: gp ?? 0, response: offspec ? "offspec" : "main", source: "officer", provisional: true, via: "discord" } }
        : lootMode === "MS_OS_PLUS1" ? { pricingSnapshot: plusOneSnapshot(offspec ? "offspec" : "main", "discord") } : {}),
      bossName: interaction.options.getString("boss") ?? undefined, awardedBy: interaction.user.id
    });
    const plus = lootMode === "MS_OS_PLUS1" && raidForMode ? (await plusOneCounts(prisma, context.guildId, raidForMode)).find((row) => row.memberId === target.id)?.plus ?? 0 : null;
    await interaction.reply({ content: tx(lang, "**{item}** awarded to {user}", { item: award.itemName, user: user.username }) + (award.amount ? ` ${tx(lang, "for {amount} GP", { amount: award.amount })}${usedSetPrice ? ` ${tx(lang, "(its set price)")}` : ""}${offspec ? ` (${tx(lang, "off-spec")}, ${rules.offspecPercent}%)` : ""}` : "") + "."
      + (plus === null ? "" : ` ${offspec ? tx(lang, "Off-spec: no +1 ({user} is at +{plus} in this raid).", { user: user.username, plus }) : tx(lang, "{user} is now at +{plus} in this raid.", { user: user.username, plus })}`), allowedMentions: { parse: [] } });
    await notify(interaction.guild, notifications.lootAwarded(award.itemName, award.member.displayName, award.amount), "loot", raidCore?.id ?? null);
    return;
  }
  if (lootMode !== "EPGP" && (subcommand === "auction" || subcommand === "bid")) {
    const how: Record<string, string> = {
      COUNCIL: "officers decide. In game, officers open the loot council (answer BiS, Upgrade, Off-spec or Pass in the popup) and award with `/lead loot award` or in the Council tab; add the item to your `/character wishlist` to state interest.",
      RESERVE: "players reserve items before the raid (`/loot reserve` here or `/guilded reserve` in game) and the reservers of a dropped item roll for it. Officers record the award with `/lead loot award`.",
      PRIORITY: "every item has a set GP price and goes to the highest PR of the players who want it (wishlist here, the popup in game). `/lead loot priority` shows who is next; `/lead loot award` charges the set price.",
      MS_OS_PLUS1: "players roll in game, main spec before off-spec, and whoever already won a main-spec item in the raid (+1) rolls after the others. Officers record the winner with `/lead loot award` (offspec:True when it is off-spec); `/lead loot priority` shows the +1 count of the raid and corrects a mistake."
    };
    await interaction.reply({ content: tx(lang, "This raid uses **{mode}**: {how}", { mode: lang === "fr" ? LOOT_MODE_LABEL_FR[lootMode] : LOOT_MODE_LABEL[lootMode], how: tx(lang, how[lootMode] ?? "") }), flags: MessageFlags.Ephemeral });
    return;
  }
  if (subcommand === "auction") {
    const auction = await lootService.createAuction({
      guildId: context.guildId,
      itemName: interaction.options.getString("item", true),
      minimumBid: interaction.options.getInteger("minimum") ?? guildSettings?.minimumBid ?? 10,
      bidIncrement: interaction.options.getInteger("increment") ?? guildSettings?.bidIncrement ?? 5,
      durationSeconds: interaction.options.getInteger("duration") ?? guildSettings?.auctionDurationSec ?? 60,
      createdBy: interaction.user.id,
      bossName: interaction.options.getString("boss") ?? undefined,
      raidId: raidForMode ?? undefined,
      channelId: interaction.channelId
    });
    const wanting = await wishlistService.countWanting(context.guildId, auction.itemName);
    await interaction.reply(`${tx(lang, "Auction **{item}** started. ID: `{id}`; closes {when}.", { item: auction.itemName, id: auction.id, when: `<t:${Math.floor(auction.closesAt.getTime() / 1000)}:R>` })}${wanting > 0 ? ` ${tx(lang, "Wishlisted by {count} raider(s).", { count: wanting })}` : ""}`);
    return;
  }
  if (subcommand === "bid") {
    const bid = await lootService.placeBid({
      auctionId: interaction.options.getString("auction", true),
      memberId: context.memberId,
      amount: interaction.options.getInteger("amount", true)
    });
    await interaction.reply({ content: tx(lang, "Bid of **{amount} GP** placed.", { amount: bid.amount }), flags: MessageFlags.Ephemeral });
    // Best effort, like the waitlist DMs: closed DMs are ignored.
    if (bid.outbid) {
      await interaction.client.users.send(bid.outbid.discordUserId, t(lang, "dm.outbid", {
        item: bid.auction.itemName, amount: String(bid.amount), when: `<t:${Math.floor(bid.auction.closesAt.getTime() / 1000)}:R>`
      })).catch(() => undefined);
    }
    return;
  }
  if (subcommand === "close") {
    if (!await prisma.auction.findFirst({ where: { id: interaction.options.getString("auction", true), guildId: context.guildId }, select: { id: true } })) throw new Error(tx(lang, "That auction does not belong to this guild."));
    const result = await lootService.closeAuction(interaction.options.getString("auction", true), interaction.user.id);
    await interaction.reply(result.award
      ? tx(lang, "Auction closed. **{item}** awarded for **{amount} GP**.", { item: result.award.itemName, amount: result.award.amount })
      : tx(lang, "Auction closed with no bids."));
    if (result.award) {
      await notify(interaction.guild, notifications.lootAwarded(result.award.itemName, result.award.member.displayName, result.award.amount), "loot", (await coreForRaid(prisma, context.guildId, result.auction.raidId))?.id ?? null);
    }
    return;
  }
  const selectedCore = await coreContext(prisma, context.guildId, interaction.channelId, interaction.options.getString("core"));
  const history = await lootService.getHistory(context.guildId, 20, selectedCore?.id);
  const raidIds = [...new Set(history.map((award) => award.raidId).filter((id): id is string => !!id))];
  const raids = new Map((await prisma.raid.findMany({ where: { guildId: context.guildId, id: { in: raidIds } }, select: { id: true, title: true } }))
    .map((raid) => [raid.id, raid.title]));
  // One line per award: item, boss/raid, winner, GP, their GP before -> after,
  // who awarded it, and when.
  const lines = history.map((award) => {
    const where = [award.bossName, award.raidId ? raids.get(award.raidId) : null].filter(Boolean).join(", ");
    const gpChange = award.gpBefore === null ? "" : ` (GP ${award.gpBefore} → ${award.gpBefore + award.amount})`;
    const by = award.awardedBy ? `, by <@${award.awardedBy}>` : "";
    return `**${award.itemName}**${where ? ` [${where}]` : ""} — <@${award.member.discordUserId}> ${award.amount} GP${gpChange}${by} <t:${Math.floor(award.awardedAt.getTime() / 1000)}:d>`;
  });
  let text = "";
  for (const line of lines) {
    if (text.length + line.length > 1900) break;
    text += `${line}\n`;
  }
  await interaction.reply({ content: text || tx(lang, "No loot has been awarded yet."), allowedMentions: { parse: [] } });
}
