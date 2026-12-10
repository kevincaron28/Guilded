import { cleanCharacterName } from "../services/character-display.js";
import { SlashCommandBuilder, type ChatInputCommandInteraction, type GuildMember, MessageFlags } from "discord.js";
import { prisma } from "../database.js";
import { hasPermission } from "../permissions.js";
import { createCraftService } from "../services/craft.js";
import { postToLogChannel } from "../services/housekeeping.js";
import { findProfessionHolders } from "../services/profession-search.js";
import { describeCrafters, findCrafters } from "../services/recipes.js";
import { requireGuildContext } from "./context.js";
import { PROFESSIONS } from "../wow-data.js";
import { postCraftRequest, syncCraftPost } from "./craft-board.js";
import { repairCraftBoardPermissions } from "./setup.js";
import { postCraftOffer, offerService, syncCraftOffer } from "./craft-offers.js";
import { boardLang } from "./craft-board.js";
import { updateProfessionDirectory } from "../services/profession-directory.js";
import { OFFER_LIMITS } from "../services/craft-offers.js";
import { tx } from "../i18n.js";
import { markGuildChanged } from "../services/standings-feed.js";
import { resolveItemKey } from "../services/craft-orders.js";
import { PING_PROFESSIONS, notifyListText } from "./craft-board.js";
import { craftNotifyList, setCraftNotify } from "../services/craft-channels.js";
import { describeRequest, listView, mineView, whoRequestRows } from "./craft-views.js";
import { craftHistoryLines, loadCrafterStandings, updateCraftLadder } from "../services/craft-ladder.js";

const craftService = createCraftService(prisma);

const idOption = (name: string) => (o: import("discord.js").SlashCommandStringOption) =>
  o.setName("id").setDescription(`Request, start typing the item (${name})`).setAutocomplete(true).setRequired(true);

export const craftCommand = new SlashCommandBuilder()
  .setName("craft")
  .setDescription("Ask guild crafters to make something, or pick up requests.")
  .addSubcommand((sub) => sub.setName("request").setDescription("Ask a guild crafter to make an item.")
    .addStringOption((o) => o.setName("item").setDescription("Item to craft (pick from the list, or type your own)").setAutocomplete(true).setMaxLength(100).setRequired(true))
    .addStringOption((o) => o.setName("profession").setDescription("Profession (shows who can make it)")
      .addChoices(...PROFESSIONS.map((name) => ({ name, value: name }))))
    .addIntegerOption((o) => o.setName("quantity").setDescription("How many (default 1)").setMinValue(1).setMaxValue(200))
    .addBooleanOption((o) => o.setName("materials").setDescription("You will provide the materials"))
    .addStringOption((o) => o.setName("note").setDescription("Details, tip, deadline").setMaxLength(300)))
  .addSubcommand((sub) => sub.setName("list").setDescription("Open requests crafters can pick up.")
    .addStringOption((o) => o.setName("profession").setDescription("Only this profession")
      .addChoices(...PROFESSIONS.map((name) => ({ name, value: name })))))
  .addSubcommand((sub) => sub.setName("who").setDescription("Who in the guild can craft an item (from the addon's profession scan).")
    .addStringOption((o) => o.setName("item").setDescription("Item or enchant (pick from the list, or type part of the name)").setAutocomplete(true).setMaxLength(100).setRequired(true)))
  .addSubcommand((sub) => sub.setName("mine").setDescription("Your open requests and the ones you're crafting."))
  .addSubcommand((sub) => sub.setName("done").setDescription("Mark a request you claimed as crafted.").addStringOption(idOption("from /craft mine")))
  .addSubcommand((sub) => sub.setName("release").setDescription("Give a claimed request back to the list.").addStringOption(idOption("from /craft mine")))
  .addSubcommand((sub) => sub.setName("cancel").setDescription("Cancel your request.").addStringOption(idOption("from /craft mine")))
  .addSubcommand((sub) => sub.setName("offer").setDescription("Offer a craft you can make (needs offers turned on).")
    .addStringOption((o) => o.setName("item").setDescription("Item or enchant from your recorded recipes").setAutocomplete(true).setMaxLength(100).setRequired(true))
    .addStringOption((o) => o.setName("price").setDescription("Price or tips welcome (you trade in game)").setMaxLength(100))
    .addBooleanOption((o) => o.setName("materials").setDescription("The buyer brings the materials"))
    .addStringOption((o) => o.setName("note").setDescription("Availability, details").setMaxLength(300))
    .addIntegerOption((o) => o.setName("days").setDescription(`Days the offer lasts (default ${OFFER_LIMITS.defaultDays})`).setMinValue(1).setMaxValue(OFFER_LIMITS.maxDays))
    .addBooleanOption((o) => o.setName("unverified").setDescription("Post an item with no recorded recipe, labelled unverified"))
    .addStringOption((o) => o.setName("profession").setDescription("Profession (unverified offers only)").addChoices(...PROFESSIONS.map((name) => ({ name, value: name })))))
  .addSubcommand((sub) => sub.setName("offers").setDescription("Active crafter offers."))
  .addSubcommand((sub) => sub.setName("withdraw").setDescription("Withdraw your craft offer.")
    .addStringOption((o) => o.setName("id").setDescription("Your offer").setAutocomplete(true).setRequired(true)))
  .addSubcommand((sub) => sub.setName("offer-setting").setDescription("Officers: turn crafter offers on or off for this server.")
    .addBooleanOption((o) => o.setName("enabled").setDescription("On or off").setRequired(true)))
  .addSubcommand((sub) => sub.setName("posts-setting").setDescription("Officers: turn the per-profession posts in the craft forum on or off.")
    .addBooleanOption((o) => o.setName("enabled").setDescription("On or off").setRequired(true)))
  .addSubcommand((sub) => sub.setName("orders-setting").setDescription("Officers: show craft requests on the addon's in-game Orders page.")
    .addBooleanOption((o) => o.setName("enabled").setDescription("On or off").setRequired(true)))
  .addSubcommand((sub) => sub.setName("permissions").setDescription("Officers: put the craft board's permissions right (members talk in posts, only the bot starts them)."))
  .addSubcommand((sub) => sub.setName("notify").setDescription("Get pinged when someone asks for a recipe you know.")
    .addStringOption((o) => o.setName("profession").setDescription("Profession").addChoices(...PING_PROFESSIONS.map((name) => ({ name, value: name }))))
    .addBooleanOption((o) => o.setName("on").setDescription("On or off (default on)")))
  .addSubcommand((sub) => sub.setName("notify-setting").setDescription("Officers: craft orders/archive channels, crafter pings, top crafters.")
    .addBooleanOption((o) => o.setName("orders").setDescription("Orders and archive channels"))
    .addBooleanOption((o) => o.setName("pings").setDescription("Crafter pings"))
    .addBooleanOption((o) => o.setName("ladder").setDescription("Top crafters card")))
  .addSubcommand((sub) => sub.setName("top").setDescription("The guild's top crafters (1 point per finished craft)."))
  .addSubcommand((sub) => sub.setName("history").setDescription("Crafts someone finished.")
    .addUserOption((o) => o.setName("member").setDescription("Default: you")));

const describe = describeRequest;

export async function executeCraft(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const subcommand = interaction.options.getSubcommand();
  const isOfficer = !!interaction.member && hasPermission(interaction.member as GuildMember, "officer");
  const dm = (userId: string, text: string) => interaction.client.users.send(userId, text).catch(() => undefined);

  if (subcommand === "who") {
    const query = interaction.options.getString("item", true);
    const matches = await findCrafters(prisma, context.guildId, query);
    const hint = matches.length ? "" : "\nStill need it? /craft request posts it for every crafter to see.";
    await interaction.reply({ content: describeCrafters(query, matches, await boardLang(context.guildId)) + hint, components: whoRequestRows(matches), flags: MessageFlags.Ephemeral });
    return;
  }

  if (subcommand === "offer-setting") {
    if (!isOfficer) throw new Error("Only Officers or Guild Masters can turn crafter offers on or off.");
    const enabled = interaction.options.getBoolean("enabled", true);
    await offerService.setEnabled(context.guildId, enabled);
    await interaction.reply({ content: enabled ? "Crafter offers are on. Crafters use /craft offer; members answer with the button in the post. Trades happen in game: Guilded never handles gold." : "Crafter offers are off. Existing offers stay readable until they end; nobody can post or answer new ones.", flags: MessageFlags.Ephemeral });
    return;
  }
  if (subcommand === "notify") {
    const lang = await boardLang(context.guildId);
    const profession = interaction.options.getString("profession");
    const list = profession ? await setCraftNotify(prisma, context.guildId, context.memberId, profession, interaction.options.getBoolean("on") ?? true) : await craftNotifyList(prisma, context.memberId);
    await interaction.reply({ content: `${notifyListText(lang, list)}\n${tx(lang, "You are mentioned only when someone asks for a recipe one of your characters knows, at most once every 30 minutes.")}`, flags: MessageFlags.Ephemeral });
    return;
  }
  if (subcommand === "notify-setting") {
    if (!isOfficer) throw new Error("Only Officers or Guild Masters can change these.");
    const lang = await boardLang(context.guildId);
    const orders = interaction.options.getBoolean("orders");
    const pings = interaction.options.getBoolean("pings");
    const ladder = interaction.options.getBoolean("ladder");
    const data = { ...(orders !== null ? { craftOrdersEnabled: orders } : {}), ...(pings !== null ? { craftPingsEnabled: pings } : {}), ...(ladder !== null ? { craftLadderEnabled: ladder } : {}) };
    if (Object.keys(data).length) await prisma.guildSettings.updateMany({ where: { guildId: context.guildId }, data });
    const settings = await prisma.guildSettings.findUnique({ where: { guildId: context.guildId }, select: { craftOrdersEnabled: true, craftPingsEnabled: true, craftLadderEnabled: true } });
    const on = (value: boolean | undefined) => value === false ? tx(lang, "off") : tx(lang, "on");
    await interaction.reply({ content: `${tx(lang, "Craft orders and archive channels: {orders}. Crafter pings: {pings}.", { orders: on(settings?.craftOrdersEnabled), pings: on(settings?.craftPingsEnabled) })} ${tx(lang, "Top crafters card: {ladder}.", { ladder: on(settings?.craftLadderEnabled) })}`, flags: MessageFlags.Ephemeral });
    if (ladder) await updateCraftLadder(prisma, interaction.guild).catch(() => undefined);
    return;
  }
  if (subcommand === "top") {
    const lang = await boardLang(context.guildId);
    const { standings, total } = await loadCrafterStandings(prisma, context.guildId);
    const lines = standings.slice(0, 15).map((row, index) => `${["🥇", "🥈", "🥉"][index] ?? `**${index + 1}.**`} ${row.name} — ${row.points} pt · ${row.month} ${tx(lang, "in 30 days")}`);
    await interaction.reply({ content: lines.length ? `${lines.join("\n")}\n-# ${tx(lang, "{total} finished crafts · 1 point each", { total })}` : tx(lang, "No finished crafts yet."), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    return;
  }
  if (subcommand === "history") {
    const lang = await boardLang(context.guildId);
    const user = interaction.options.getUser("member") ?? interaction.user;
    const member = await prisma.member.findFirst({ where: { guildId: context.guildId, discordUserId: user.id }, select: { id: true } });
    const lines = member ? await craftHistoryLines(prisma, context.guildId, member.id, lang) : [];
    await interaction.reply({ content: lines.length ? lines.join("\n").slice(0, 1900) : tx(lang, "No finished crafts yet."), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    return;
  }
  if (subcommand === "posts-setting") {
    if (!isOfficer) throw new Error("Only Officers or Guild Masters can turn the profession posts on or off.");
    const enabled = interaction.options.getBoolean("enabled", true);
    await prisma.guildSettings.updateMany({ where: { guildId: context.guildId }, data: { professionPostsEnabled: enabled } });
    await interaction.reply({ content: enabled ? "The per-profession posts are on: each profession gets one post in the craft forum, edited in place as recipes are scanned." : "The per-profession posts are off. Existing posts stay but are no longer updated.", flags: MessageFlags.Ephemeral });
    if (enabled) await updateProfessionDirectory(interaction.guild).catch(() => undefined);
    return;
  }
  if (subcommand === "orders-setting") {
    if (!isOfficer) throw new Error("Only Officers or Guild Masters can turn in-game crafting orders on or off.");
    const enabled = interaction.options.getBoolean("enabled", true);
    await prisma.guildSettings.updateMany({ where: { guildId: context.guildId }, data: { craftOrdersInGame: enabled } });
    markGuildChanged(context.guildId);
    await interaction.reply({ content: enabled ? "In-game crafting orders are on: crafters with the addon see craft requests on the Orders page of the Guilded window, filtered to their recipes, and can claim and finish them there." : "In-game crafting orders are off. Requests stay on the craft board in Discord only.", flags: MessageFlags.Ephemeral });
    return;
  }
  if (subcommand === "offer") {
    const lang = await boardLang(context.guildId);
    const offer = await offerService.create({
      guildId: context.guildId, crafterId: context.memberId, item: interaction.options.getString("item", true),
      profession: interaction.options.getString("profession") ?? undefined, price: interaction.options.getString("price") ?? undefined,
      materialsProvided: interaction.options.getBoolean("materials") ?? false, note: interaction.options.getString("note") ?? undefined,
      days: interaction.options.getInteger("days") ?? undefined, allowUnverified: interaction.options.getBoolean("unverified") ?? false
    });
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const board = await postCraftOffer(interaction.guild, offer.id);
    await updateProfessionDirectory(interaction.guild).catch(() => undefined);
    await interaction.editReply({ content: (board.posted ? tx(lang, "Offer posted on the craft board: <#{id}>.", { id: board.threadId ?? "" }) : tx(lang, "Offer saved (ID `{id}`), but I couldn't post it to the board: is the craft channel a forum?", { id: offer.id }))
      + (offer.verified ? "" : " " + tx(lang, "It is labelled unverified.")) });
    return;
  }
  if (subcommand === "offers") {
    const lang = await boardLang(context.guildId);
    if (!(await offerService.isEnabled(context.guildId))) throw new Error(tx(lang, "Crafter offers are off on this server."));
    const offers = await offerService.active(context.guildId);
    const text = offers.map((o) => `• **${o.item}**${o.profession ? ` (${o.profession})` : ""} — ${o.crafter.displayName}${o.price ? `, ${o.price}` : ""}${o.verified ? "" : " ⚠️"}${o.threadId ? ` <#${o.threadId}>` : ""}`).join("\n");
    await interaction.reply({ content: text.slice(0, 1900) || tx(lang, "No active crafter offers."), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    return;
  }
  if (subcommand === "withdraw") {
    const offer = await offerService.withdraw(context.guildId, interaction.options.getString("id", true).replace(/`/g, "").trim(), context.memberId, isOfficer);
    await syncCraftOffer(interaction.guild, offer.id);
    await updateProfessionDirectory(interaction.guild).catch(() => undefined);
    await interaction.reply({ content: `Withdrew your offer of ${offer.item}.`, flags: MessageFlags.Ephemeral });
    return;
  }

  if (subcommand === "permissions") {
    if (!isOfficer) throw new Error("Only Officers or Guild Masters can change the craft board's permissions.");
    const settings = await prisma.guildSettings.findUnique({ where: { guildId: context.guildId } });
    if (!settings?.craftChannelId || !interaction.guild) throw new Error("No craft board is set. Run /setup start first.");
    const fixed = await repairCraftBoardPermissions(interaction.guild, settings.craftChannelId);
    await interaction.reply({
      content: fixed
        ? `Craft board permissions are set: everyone can read, talk inside a request's post and press its buttons. Only the bot (through /craft request and the pinned button) and leadership start posts.`
        : "The craft channel is not a forum, so nothing was changed. Create it with /setup.",
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  if (subcommand === "request") {
    const profession = interaction.options.getString("profession") ?? undefined;
    const request = await craftService.request({
      guildId: context.guildId,
      requesterId: context.memberId,
      item: interaction.options.getString("item", true),
      profession,
      quantity: interaction.options.getInteger("quantity") ?? 1,
      note: interaction.options.getString("note") ?? undefined,
      materialsProvided: interaction.options.getBoolean("materials") ?? false,
      itemKey: await resolveItemKey(prisma, context.guildId, interaction.options.getString("item", true)).catch(() => null)
    });
    const known = await findCrafters(prisma, context.guildId, request.item).catch(() => []);
    // Prefer crafters who know this exact recipe; else the profession's holders.
    const exact = known.find((m) => m.itemName.toLowerCase() === request.item.toLowerCase()) ?? (known.length === 1 ? known[0] : undefined);
    const crafters = exact
      ? exact.crafters.slice(0, 5).map((c) => ({ character: c.character, skillLevel: null as number | null }))
      : profession ? (await findProfessionHolders(prisma, context.guildId, profession)).slice(0, 5).map((c) => ({ character: c.character, skillLevel: c.skillLevel as number | null })) : [];
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const board = await postCraftRequest(interaction.guild, request.id);
    await interaction.editReply({
      content: (board.posted ? `Request posted on the craft board: <#${board.threadId}>.` : `Request posted: ${describe(request)}. ID \`${request.id}\`.`)
        + " You'll get a DM when someone claims it."
        + (crafters.length ? `\n${exact ? `Guildmates who can make ${exact.itemName}` : `Guild ${profession} crafters`}: ${crafters.map((c) => c.skillLevel === null ? cleanCharacterName(c.character) : `${cleanCharacterName(c.character)} (${c.skillLevel})`).join(", ")}`
          : known.length === 0 ? "\nNo recorded crafter knows it yet, so everyone with the profession can see your post." : "")
        + "\nTrack it with /craft mine."
    });
    if (interaction.guild && !board.posted) {
      await postToLogChannel(interaction.guild, `🔨 Craft request from ${interaction.user.username}: ${describe(request)} — see /craft list`, "craft");
    }
    return;
  }
  if (subcommand === "list") {
    const profession = interaction.options.getString("profession");
    const requests = await craftService.list(context.guildId, profession ?? undefined);
    await interaction.reply({ ...listView(requests, profession), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    return;
  }
  if (subcommand === "mine") {
    const requests = await craftService.mine(context.guildId, context.memberId);
    await interaction.reply({ ...mineView(requests, context.memberId), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    return;
  }

  const id = interaction.options.getString("id", true).replace(/`/g, "").trim();
  if (subcommand === "done") {
    const request = await craftService.complete(context.guildId, id, context.memberId, isOfficer);
    await syncCraftPost(interaction.guild, request.id);
    await interaction.reply({ content: `Marked done: ${describe(request)}.`, flags: MessageFlags.Ephemeral });
    await dm(request.requester.discordUserId, `✅ Your ${describe(request)} is crafted by ${request.crafter?.displayName ?? "a guild crafter"}. Check your mail or arrange a trade.`);
    return;
  }
  if (subcommand === "release") {
    const request = await craftService.release(context.guildId, id, context.memberId, isOfficer);
    await syncCraftPost(interaction.guild, request.id);
    await interaction.reply({ content: `Released ${describe(request)} back to the list.`, flags: MessageFlags.Ephemeral });
    return;
  }
  const request = await craftService.cancel(context.guildId, id, context.memberId, isOfficer);
  await syncCraftPost(interaction.guild, request.id);
  await interaction.reply({ content: `Cancelled ${describe(request)}.`, flags: MessageFlags.Ephemeral });
  if (request.crafter) await dm(request.crafter.discordUserId, `The craft request for ${describe(request)} was cancelled.`);
}
