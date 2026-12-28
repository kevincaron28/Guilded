import { AttachmentBuilder, MessageFlags, PermissionFlagsBits, SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import type { OwnerConsole } from "../services/owner-console.js";
import { isActiveSupporter, type SupporterStore } from "../services/supporters.js";
import { keepPrivateReply } from "../services/private-reply-cleanup.js";
import { CODE_LENGTHS, giftDm, hashCode, makeCodes, MAX_CODES, normalizeCode, revokeCode, type CodeLength, type SupporterCodeStore } from "../services/supporter-codes.js";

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
    .addStringOption((o) => o.setName("note").setDescription("Private note, e.g. Ko-fi tip 3 Dec").setMaxLength(120)))
  // Gift codes for guildmates, friends and raffles (services/supporter-codes.ts). Codes are shown once, as a .txt file.
  .addSubcommand((sub) => sub.setName("supporter-codes").setDescription("Make, list or revoke supporter gift codes")
    .addStringOption((o) => o.setName("action").setDescription("What to do").setRequired(true)
      .addChoices({ name: "make", value: "make" }, { name: "list", value: "list" }, { name: "revoke", value: "revoke" }))
    .addIntegerOption((o) => o.setName("count").setDescription("How many codes (make)").setMinValue(1).setMaxValue(MAX_CODES))
    .addStringOption((o) => o.setName("length").setDescription("No ads for (make, default 30 days)")
      .addChoices({ name: "30 days", value: "30d" }, { name: "90 days", value: "90d" }, { name: "1 year", value: "1y" }, { name: "lifetime", value: "lifetime" }))
    .addStringOption((o) => o.setName("note").setDescription("Private note, e.g. raffle Dec").setMaxLength(120))
    .addStringOption((o) => o.setName("code").setDescription("The code, or its last 4 characters (revoke)").setMinLength(4).setMaxLength(20))
    .addUserOption((o) => o.setName("dm-to").setDescription("DM one fresh code to this member (make)"))
    .addStringOption((o) => o.setName("language").setDescription("The DM's language")
      .addChoices({ name: "English", value: "en" }, { name: "Français", value: "fr" })));

export interface CodeTools { codes: SupporterCodeStore; supporters: SupporterStore; secret: string }
const LENGTH_LABEL: Record<CodeLength, string> = { "30d": "30 days", "90d": "90 days", "1y": "1 year", lifetime: "lifetime" };
function lengthLabel(days: number | null): string {
  const key = (Object.keys(CODE_LENGTHS) as CodeLength[]).find(name => CODE_LENGTHS[name] === days);
  return key ? LENGTH_LABEL[key] : `${days} days`;
}
const stamp = (at: Date) => `<t:${Math.floor(at.getTime() / 1000)}:d>`;

/** /guilded-console supporter-codes list and revoke (make needs the attachment, in executeOwnerConsole). */
export async function codesAction(tools: CodeTools, input: { action: string; code: string | null; now: Date }): Promise<string> {
  if (input.action === "list") {
    const rows = await tools.codes.list(40);
    if (!rows.length) return "No supporter codes yet.";
    return rows.map(row => `\`…${row.last4}\` · ${lengthLabel(row.days)} · made ${stamp(row.createdAt)}${row.note ? ` · ${row.note}` : ""} · ${row.revokedAt ? `revoked ${stamp(row.revokedAt)}` : row.redeemedBy ? `redeemed by <@${row.redeemedBy}> ${stamp(row.redeemedAt!)}` : "unused"}`).join("\n").slice(0, 1900);
  }
  // The whole code, or its last 4 characters when no other active code shares them.
  const full = normalizeCode(input.code ?? "");
  const last4 = full ? full.slice(-4) : (input.code ?? "").trim().toUpperCase();
  if (!full && !/^[2-9A-HJ-NP-Z]{4}$/.test(last4)) return "Give the code, or its last 4 characters (code).";
  const found = full ? [await tools.codes.byHash(hashCode(tools.secret, full))].filter(row => row !== null) : await tools.codes.byLastFour(last4);
  const rows = found.filter(row => !row.revokedAt);
  if (!rows.length) return `No active code ${full ? "matches" : `ends in ${last4}`}.`;
  if (rows.length > 1) return `${rows.length} active codes end in ${last4}; none revoked. Give the whole code instead.`;
  const outcome = await revokeCode(tools, rows[0]!, input.now);
  return outcome === "ended" ? `Code …${last4} revoked, and the supporter time it gave <@${rows[0]!.redeemedBy}> was taken back.` : `Code …${last4} revoked: it can no longer be redeemed.`;
}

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

export async function executeOwnerConsole(interaction: ChatInputCommandInteraction, console_: OwnerConsole, ownerId: () => Promise<string | null>, supporters?: SupporterStore, codeTools?: CodeTools | null): Promise<void> {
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
  if (interaction.options.getSubcommand() === "supporter-codes") { await executeCodes(interaction, codeTools ?? null); return; }
  if (interaction.options.getSubcommand() === "test") {
    const id = (interaction.options.getString("server") ?? interaction.guildId ?? "").trim();
    await interaction.reply({ content: /^\d{15,25}$/.test(id) ? await console_.setTestServer(id, interaction.options.getBoolean("on", true), interaction.user.id) : "Give a server id (digits).", flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await console_.refresh(true);
  await interaction.editReply("Board refreshed (if the console channel is set up).");
}

async function executeCodes(interaction: ChatInputCommandInteraction, tools: CodeTools | null): Promise<void> {
  if (!tools) { await interaction.reply({ content: "Supporter codes need SUPPORTER_CODE_SECRET or WEB_SESSION_SECRET on the bot.", flags: MessageFlags.Ephemeral }); return; }
  const action = interaction.options.getString("action", true);
  if (action !== "make") {
    await interaction.reply({ content: await codesAction(tools, { action, code: interaction.options.getString("code"), now: new Date() }), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    return;
  }
  const length = (interaction.options.getString("length") ?? "30d") as CodeLength;
  const note = interaction.options.getString("note");
  const dmTo = interaction.options.getUser("dm-to");
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  keepPrivateReply(interaction); // the codes are shown once
  if (dmTo) {
    const [code] = await makeCodes(tools, { count: 1, length, note: note ?? `DM to ${dmTo.id}`, createdBy: interaction.user.id });
    const lang = interaction.options.getString("language") === "fr" ? "fr" : "en";
    const sent = await dmTo.send({ content: giftDm(lang, code!, length) }).then(() => true, () => false);
    await interaction.editReply({ content: sent ? `Sent one ${LENGTH_LABEL[length]} code (…${code!.slice(-4)}) to <@${dmTo.id}>.` : `Their DMs are closed. The code is in the file: give it to them another way.`, allowedMentions: { parse: [] }, files: sent ? [] : [new AttachmentBuilder(Buffer.from(`${code}\n`), { name: "supporter-code.txt" })] });
    return;
  }
  const codes = await makeCodes(tools, { count: interaction.options.getInteger("count") ?? 1, length, note, createdBy: interaction.user.id });
  const file = new AttachmentBuilder(Buffer.from(`Guilded supporter codes: no ads for ${LENGTH_LABEL[length]}${note ? ` (${note})` : ""}.\nRedeem with /character supporter code: or on guildedwow.com/me/. Each code works once.\n\n${codes.join("\n")}\n`), { name: "supporter-codes.txt" });
  await interaction.editReply({ content: `${codes.length} ${LENGTH_LABEL[length]} code${codes.length === 1 ? "" : "s"} made. They are shown only in this file: save it now.`, files: [file] });
}
