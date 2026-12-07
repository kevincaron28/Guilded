import { MessageFlags, SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../database.js";
import { asLang } from "../i18n.js";
import {
  GOLDCANDLE_APP, GOLDCANDLE_PLAY, MAX_ALERTS, REALMS, REGIONS, STALE_AFTER_S, formatGold, goldCandleData, houseLabel, houseOf, parseGold, realmsOf, resolveItem, searchItems,
  type Faction, type Region
} from "../services/goldcandle-prices.js";
import { ledgerLink } from "../services/market-ledger.js";
import { guildService } from "./context.js";

// /craft market (7 December 2026, owner: "do all those"): GoldCandle auction house prices in Discord. Look up an item on
// a WoW Forever house and get a DM when its lowest buyout crosses a line. Mounted under /craft because the top-level
// list is full. Alerts belong to the member, not the server: they follow them, and /delete-my-data removes them.

const region = (o: import("discord.js").SlashCommandStringOption) => o.setName("region").setDescription("Region (default US)")
  .addChoices(...REGIONS.map((r) => ({ name: r.toUpperCase(), value: r })));
const realm = (o: import("discord.js").SlashCommandStringOption) => o.setName("realm").setDescription("Realm type (default PvP)")
  .addChoices(...Object.entries(REALMS).map(([value, r]) => ({ name: r.en, value })));
const faction = (o: import("discord.js").SlashCommandStringOption) => o.setName("faction").setDescription("Auction house")
  .addChoices({ name: "Alliance", value: "alliance" }, { name: "Horde", value: "horde" }, { name: "Blackwater", value: "blackwater" });
const item = (o: import("discord.js").SlashCommandStringOption) => o.setName("item").setDescription("Item").setAutocomplete(true).setRequired(true);

export const goldCandleCommand = new SlashCommandBuilder()
  .setName("goldcandle")
  .setDescription("GoldCandle auction prices and price alerts.")
  .addSubcommand((sub) => sub.setName("price").setDescription("An item's price on each auction house.")
    .addStringOption(item).addStringOption(realm).addStringOption(region))
  .addSubcommand((sub) => sub.setName("alert").setDescription("DM me when the lowest buyout crosses a price.")
    .addStringOption(item)
    .addStringOption((o) => o.setName("when").setDescription("Below or above").setRequired(true)
      .addChoices({ name: "below", value: "below" }, { name: "above", value: "above" }))
    .addStringOption((o) => o.setName("price").setDescription("e.g. 12g 50s").setRequired(true).setMaxLength(30))
    .addStringOption((o) => faction(o).setRequired(true)).addStringOption(realm).addStringOption(region))
  .addSubcommand((sub) => sub.setName("alerts").setDescription("My price alerts."))
  .addSubcommand((sub) => sub.setName("ledger").setDescription("My private GoldCandle trading page.")
    .addBooleanOption((o) => o.setName("new_link").setDescription("Replace the link (the old one stops working)")))
  .addSubcommand((sub) => sub.setName("remove").setDescription("Remove a price alert.")
    .addStringOption((o) => o.setName("alert").setDescription("Alert").setAutocomplete(true).setRequired(true)));

const FACTIONS: Faction[] = ["alliance", "horde", "blackwater"];

export async function executeGoldCandle(interaction: ChatInputCommandInteraction): Promise<void> {
  const settings = interaction.guildId ? await guildService.getSettings(interaction.guildId).catch(() => null) : null;
  const lang = asLang(settings?.language);
  const say = (en: string, fr: string) => lang === "fr" ? fr : en;
  const sub = interaction.options.getSubcommand();
  const userId = interaction.user.id;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  if (sub === "alerts") {
    const rows = await prisma.goldCandleAlert.findMany({ where: { discordUserId: userId }, orderBy: [{ active: "desc" }, { createdAt: "desc" }], take: 25 });
    if (!rows.length) {
      await interaction.editReply(say("You have no price alerts. Add one with /craft market alert.", "Tu n'as aucune alerte de prix. Ajoutes-en une avec /craft market alert."));
      return;
    }
    const lines = rows.map((row) => {
      const what = `${row.itemName} ${row.op === "above" ? "≥" : "≤"} ${formatGold(Number(row.price))} · ${houseLabel(row.region as Region, row.house, lang)}`;
      if (row.active) return `• ${what}`;
      const at = row.firedAt ? ` <t:${Math.floor(row.firedAt.getTime() / 1000)}:R>` : "";
      const value = row.firedValue != null ? ` (${formatGold(Number(row.firedValue))})` : "";
      const dm = row.delivered === false ? say(", DM closed", ", MP fermés") : "";
      return `• ~~${what}~~ ${say("fired", "déclenchée")}${at}${value}${dm}`;
    });
    await interaction.editReply(`**${say("Your GoldCandle alerts", "Tes alertes GoldCandle")}**\n${lines.join("\n")}`.slice(0, 2000));
    return;
  }

  if (sub === "ledger") {
    const fresh = interaction.options.getBoolean("new_link") === true;
    const { url, uploadedAt } = await ledgerLink(prisma, userId, fresh);
    const sent = uploadedAt
      ? say(`Last sent by your companion <t:${Math.floor(uploadedAt.getTime() / 1000)}:R>.`, `Envoyé par ton compagnon <t:${Math.floor(uploadedAt.getTime() / 1000)}:R>.`)
      : say("Nothing sent yet: it fills in once your companion, signed in with Discord, sees Guilded Market's saved file (log out or /reload in game).",
        "Rien d'envoyé pour l'instant : la page se remplit quand ton compagnon, connecté avec Discord, voit le fichier de Guilded Market (déconnecte-toi ou /reload en jeu).");
    await interaction.editReply(say(
      `Your GoldCandle trading page (buys, sales, profit per item and gold over time from Guilded Market). Keep this link to yourself: anyone with it can see your ledger.\n${url}\n${sent}`,
      `Ta page de commerce GoldCandle (achats, ventes, profit par objet et or au fil du temps, de Guilded Market). Garde ce lien pour toi : qui l'a peut voir ton registre.\n${url}\n${sent}`
    ));
    return;
  }

  if (sub === "remove") {
    const id = interaction.options.getString("alert", true);
    const removed = await prisma.goldCandleAlert.deleteMany({ where: { id, discordUserId: userId } });
    await interaction.editReply(removed.count ? say("Alert removed.", "Alerte retirée.") : say("That alert was not found.", "Alerte introuvable."));
    return;
  }

  const names = await goldCandleData.names().catch(() => null);
  if (!names) {
    await interaction.editReply(say("GoldCandle prices can't be reached right now. Try again in a few minutes.", "Les prix GoldCandle sont injoignables pour l'instant. Réessaie dans quelques minutes."));
    return;
  }
  const picked = resolveItem(names, interaction.options.getString("item", true));
  if (!picked) {
    await interaction.editReply(say("Pick an item from the list as you type.", "Choisis un objet dans la liste pendant que tu tapes."));
    return;
  }
  const itemName = names.get(picked.id)?.[lang === "fr" ? 1 : 0] ?? picked.name;
  const reg = (interaction.options.getString("region") ?? "us") as Region;
  const realmKey = interaction.options.getString("realm") ?? "pvp";
  if (!realmsOf(reg).includes(realmKey)) {
    await interaction.editReply(say(`${reg.toUpperCase()} has only PvP and Normal auction houses.`, `${reg.toUpperCase()} n'a que des hôtels des ventes PvP et Normal.`));
    return;
  }

  if (sub === "price") {
    const now = Date.now();
    const lines: string[] = [];
    for (const f of FACTIONS) {
      const house = houseOf(reg, realmKey, f)!;
      const latest = await goldCandleData.latest(reg, house).catch(() => null);
      const quote = latest?.items.get(picked.id);
      const label = houseLabel(reg, house, lang);
      if (!latest) lines.push(`**${label}**: ${say("no data", "aucune donnée")}`);
      else if (!quote || quote.listed <= 0) lines.push(`**${label}**: ${say("none listed", "aucune annonce")}${quote?.market ? ` · ${say("market", "marché")} ${formatGold(quote.market)}` : ""}`);
      else {
        const change = quote.prev24h ? Math.round(((quote.min - quote.prev24h) / quote.prev24h) * 100) : null;
        const old = latest.t < now / 1000 - STALE_AFTER_S ? say(" (old data)", " (données anciennes)") : "";
        lines.push(`**${label}**: ${formatGold(quote.min)} · ${say("market", "marché")} ${formatGold(quote.market)} · ${quote.listed} ${say("listed", "en vente")}${change != null ? ` · ${change >= 0 ? "+" : ""}${change}% 24h` : ""}${old}`);
      }
    }
    const link = `${GOLDCANDLE_APP}?house=${REGIONS.indexOf(reg) * 1000 + houseOf(reg, realmKey, "alliance")!}&item=${picked.id}`;
    await interaction.editReply(`**${itemName}**\n${lines.join("\n")}\n${link}\n${say("Android app", "Appli Android")}: <${GOLDCANDLE_PLAY}>`);
    return;
  }

  // sub === "alert"
  const price = parseGold(interaction.options.getString("price", true));
  if (price == null || price <= 0 || price > 1_000_000 * 10_000) {
    await interaction.editReply(say("Write the price like 12g 50s, 75s or 12.5.", "Écris le prix comme 12g 50s, 75s ou 12.5."));
    return;
  }
  const active = await prisma.goldCandleAlert.count({ where: { discordUserId: userId, active: true } });
  if (active >= MAX_ALERTS) {
    await interaction.editReply(say(`You already have ${MAX_ALERTS} alerts on. Remove one with /craft market remove.`, `Tu as déjà ${MAX_ALERTS} alertes actives. Retires-en une avec /craft market remove.`));
    return;
  }
  const f = interaction.options.getString("faction", true) as Faction;
  const house = houseOf(reg, realmKey, f)!;
  const op = interaction.options.getString("when", true) === "above" ? "above" : "below";
  await prisma.goldCandleAlert.create({
    data: { discordUserId: userId, guildId: interaction.guildId ?? null, region: reg, house, itemId: picked.id, itemName, field: "min", op, price: BigInt(price), lang }
  });
  await interaction.editReply(say(
    `Done: I'll DM you once when ${itemName}'s lowest buyout is ${op} ${formatGold(price)} on ${houseLabel(reg, house, "en")}. Prices update every hour.`,
    `C'est noté : je t'écris une fois quand le plus bas prix de ${itemName} est ${op === "above" ? "au-dessus de" : "sous"} ${formatGold(price)} sur ${houseLabel(reg, house, "fr")}. Les prix changent chaque heure.`
  ));
}

/** Autocomplete: items by name, or the member's own alerts for remove. */
export async function goldCandleChoices(userId: string, focused: string, query: string, lang: "en" | "fr"): Promise<{ name: string; value: string }[]> {
  if (focused === "alert") {
    const rows = await prisma.goldCandleAlert.findMany({ where: { discordUserId: userId }, orderBy: { createdAt: "desc" }, take: 25 });
    const q = query.toLowerCase();
    return rows.filter((row) => row.itemName.toLowerCase().includes(q))
      .map((row) => ({ name: `${row.itemName} ${row.op === "above" ? "≥" : "≤"} ${formatGold(Number(row.price))} · ${houseLabel(row.region as Region, row.house, lang)}${row.active ? "" : " (fired)"}`.slice(0, 100), value: row.id }));
  }
  if (focused !== "item") return [];
  const names = await goldCandleData.names().catch(() => null);
  return names ? searchItems(names, query, lang).map((row) => ({ name: row.name.slice(0, 100), value: String(row.id) })) : [];
}
