import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import type { OwnerConsole } from "../services/owner-console.js";
import { isActiveSupporter, type SupporterStore } from "../services/supporters.js";

// /guilded-console: the bot owner's private fleet console (services/owner-console.ts). Registered
// only in the owner's server (OWNER_CONSOLE_GUILD_ID, services/owner-commands.ts); refused for anyone but the
// Discord application's owner.
export const OWNER_CONSOLE_COMMAND = "guilded-console";

export const ownerConsoleCommand = new SlashCommandBuilder()
  .setName(OWNER_CONSOLE_COMMAND)
  .setDescription("Bot owner: the private fleet console")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand((sub) => sub.setName("setup").setDescription("Create (or repair) the owner-only console channel here"))
  .addSubcommand((sub) => sub.setName("refresh").setDescription("Redraw the fleet board now"))
  .addSubcommand((sub) => sub.setName("test").setDescription("Mark a server as a test server (kept out of public pages)")
    .addBooleanOption((o) => o.setName("on").setDescription("True = test server, false = live").setRequired(true))
    .addStringOption((o) => o.setName("server").setDescription("Server id (default: this server)")))
  // Supporters see no ads on guildedwow.com (docs/plans/SUPPORTER_REMOVES_ADS.md).
  .addSubcommand((sub) => sub.setName("supporter").setDescription("Add, remove or list supporters (no ads on the website)")
    .addStringOption((o) => o.setName("action").setDescription("What to do").setRequired(true)
      .addChoices({ name: "add", value: "add" }, { name: "remove", value: "remove" }, { name: "list", value: "list" }))
    .addUserOption((o) => o.setName("user").setDescription("The supporter's Discord account (add, remove)"))
    .addStringOption((o) => o.setName("id").setDescription("Or their Discord user id"))
    .addIntegerOption((o) => o.setName("days").setDescription("Days of no ads (empty = no end date)").setMinValue(1).setMaxValue(3660))
    .addStringOption((o) => o.setName("note").setDescription("Private note, e.g. Ko-fi tip 3 Dec").setMaxLength(120)));

/** The /guilded-console supporter answer (owner only, ephemeral). */
export async function supporterAction(store: SupporterStore, input: { action: string; userId: string | null; days: number | null; note: string | null; ownerId: string; now: Date }): Promise<string> {
  if (input.action === "list") {
    const rows = await store.list(50);
    if (!rows.length) return "No supporters yet.";
    return rows.map(row => `<@${row.discordUserId}> \`${row.discordUserId}\` · ${row.source} · ${isActiveSupporter(row, input.now) ? (row.until ? `until <t:${Math.floor(row.until.getTime() / 1000)}:d>` : "no end date") : "ended"}${row.note ? ` · ${row.note}` : ""}`).join("\n").slice(0, 1900);
  }
  if (!input.userId || !/^\d{17,20}$/.test(input.userId)) return "Give the supporter: user, or id (digits).";
  if (input.action === "remove") return await store.remove(input.userId) ? `<@${input.userId}> is no longer a supporter. Ads come back on their next signed-in page view (or within 30 days).` : `<@${input.userId}> was not a supporter.`;
  const until = input.days ? new Date(input.now.getTime() + input.days * 86_400_000) : null;
  await store.upsert({ discordUserId: input.userId, source: "owner", note: input.note, until, addedBy: input.ownerId });
  return `<@${input.userId}> is a supporter${until ? ` until <t:${Math.floor(until.getTime() / 1000)}:d>` : " (no end date)"}. Ads stop on guildedwow.com once they sign in with Discord there (any page under /me/ or the leaderboards).`;
}

export async function executeOwnerConsole(interaction: ChatInputCommandInteraction, console_: OwnerConsole, ownerId: () => Promise<string | null>, supporters?: SupporterStore): Promise<void> {
  if (interaction.user.id !== await ownerId()) {
    await interaction.reply({ content: "Only the Guilded bot's owner can use the owner console.", flags: MessageFlags.Ephemeral });
    return;
  }
  if (interaction.options.getSubcommand() === "setup") { await console_.setupChannel(interaction); return; }
  if (interaction.options.getSubcommand() === "supporter") {
    const content = supporters
      ? await supporterAction(supporters, { action: interaction.options.getString("action", true), userId: interaction.options.getUser("user")?.id ?? interaction.options.getString("id")?.trim() ?? null, days: interaction.options.getInteger("days"), note: interaction.options.getString("note"), ownerId: interaction.user.id, now: new Date() })
      : "Supporters are not set up on this bot.";
    await interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    return;
  }
  if (interaction.options.getSubcommand() === "test") {
    const id = (interaction.options.getString("server") ?? interaction.guildId ?? "").trim();
    await interaction.reply({ content: /^\d{15,25}$/.test(id) ? await console_.setTestServer(id, interaction.options.getBoolean("on", true), interaction.user.id) : "Give a server id (digits).", flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await console_.refresh(true);
  await interaction.editReply("Board refreshed (if the console channel is set up).");
}
