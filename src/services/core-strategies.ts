import { readFile } from "node:fs/promises";
import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, MessageFlags, PermissionFlagsBits, type Guild as DiscordGuild } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { guildEdition } from "./game-edition.js";
import { bossCard, findStrategyBoss, guidePath, strategyList, strategyRaidFor, type StrategyCard, type StrategyRaid } from "./core-strategy-cards.js";

// A raid core's strategies channel (Kevin, 28 December 2026: "a channel dedicated for each core's strategies", then "Yes, do both"):
// #<core>-strategies, read by the core only and written by its officers. It is made with a NEW core and by "Create channels & role" in
// /core edit, never at a bot start or by "Update bot messages": an existing server gets no channel it did not ask for, and one an
// officer deleted stays deleted (see createCoreChannels). Raids and signups are never posted in it.
//
// The bot keeps one pinned list and one card per boss of the raid the core's size names. A plan is saved in the database, so a card or
// channel deleted by mistake comes back with it ("Create channels & role"). Deleting the core deletes its plans.

export const STRATEGY_PREFIX = "corestrat:";
type Db = Pick<PrismaClient, "raidCore" | "raidCoreStrategy" | "guildSettings">;

const stampOf = (at: Date | null) => (at ? at.getTime().toString(36) : "0");
export const strategyEditId = (coreId: string, raidKey: string, boss: string) => `${STRATEGY_PREFIX}edit:${coreId}:${raidKey}:${boss}`;
/** The form remembers which version of the plan it opened, so it can never replace one written meanwhile. */
export const strategySaveId = (coreId: string, raidKey: string, boss: string, planAt: Date | null) => `${STRATEGY_PREFIX}save:${coreId}:${raidKey}:${boss}:${stampOf(planAt)}`;

export function parseStrategyId(customId: string) {
  if (!customId.startsWith(STRATEGY_PREFIX)) return null;
  const [action, coreId, raidKey, key, stamp] = customId.slice(STRATEGY_PREFIX.length).split(":");
  if ((action !== "edit" && action !== "save") || !coreId || !raidKey || !key || (action === "save" && !stamp)) return null;
  const found = findStrategyBoss(raidKey, key);
  return found ? { action, coreId, ...found, stamp: stamp ?? "0" } as const : null;
}

/** A picture of the raid's guide, or null: a missing file leaves a text card, never an error. */
async function guidePicture(raid: StrategyRaid | null, picture: string): Promise<AttachmentBuilder | null> {
  if (!raid?.guide) return null;
  const bytes = await readFile(new URL(`../../data/raid-guides/${guidePath(raid.key, picture)}`, import.meta.url)).catch(() => null);
  return bytes ? new AttachmentBuilder(bytes, { name: `${picture}.jpg` }) : null;
}

function message(card: StrategyCard, picture: AttachmentBuilder | null, buttonId?: string) {
  const embed = new EmbedBuilder().setTitle(card.title).setColor(card.color);
  if (card.description) embed.setDescription(card.description);
  if (picture) embed.setImage(`attachment://${picture.name}`);
  return {
    embeds: [embed],
    files: picture ? [picture] : [],
    components: card.button && buttonId ? [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(buttonId).setLabel(card.button).setEmoji("📝").setStyle(ButtonStyle.Secondary))] : [],
    allowedMentions: { parse: [] as never[] }
  };
}

/** Saves a plan (blank removes it), unless somebody saved another version since the form was opened. */
export async function saveCoreStrategy(database: Pick<Db, "raidCoreStrategy">, input: { coreId: string; raidKey: string; bossKey: string; plan: string; stamp: string }, now = new Date()): Promise<"saved" | "changed"> {
  const { coreId, raidKey, bossKey } = input;
  await database.raidCoreStrategy.upsert({ where: { coreId_raidKey_bossKey: { coreId, raidKey, bossKey } }, create: { coreId, raidKey, bossKey }, update: {} });
  const saved = await database.raidCoreStrategy.updateMany({
    where: { coreId, raidKey, bossKey, planAt: input.stamp === "0" ? null : new Date(parseInt(input.stamp, 36)) },
    data: { plan: input.plan.trim(), planAt: now }
  });
  return saved.count ? "saved" : "changed";
}

const running = new Map<string, Promise<unknown>>();

/**
 * Posts what is missing in the core's strategies channel and brings the rest up to date; `only` touches one boss's card and the list.
 * One at a time per core, so two clicks never post a card twice. Never throws and never makes the channel: false = nothing to do or it failed.
 */
export function syncCoreStrategies(guild: DiscordGuild | null, database: Db, coreId: string, only?: { raidKey: string; bossKey: string }): Promise<boolean> {
  if (!guild) return Promise.resolve(false);
  const run = (running.get(coreId) ?? Promise.resolve()).then(() => sync(guild, database, coreId, only)).catch((error: unknown) => {
    console.error("Failed to update a core's strategies channel", error);
    return false;
  });
  running.set(coreId, run);
  void run.finally(() => { if (running.get(coreId) === run) running.delete(coreId); });
  return run;
}

async function sync(guild: DiscordGuild, database: Db, coreId: string, only?: { raidKey: string; bossKey: string }): Promise<boolean> {
  const core = await database.raidCore.findUnique({ where: { id: coreId }, select: { guildId: true, raidSize: true, archivedAt: true, chatChannelId: true, strategyChannelId: true, strategyMessageId: true, strategies: true } });
  if (!core?.strategyChannelId || (core.archivedAt && !only)) return false;
  const channel = await guild.channels.fetch(core.strategyChannelId).catch(() => null);
  if (channel?.type !== ChannelType.GuildText) return false;
  const lang = (await database.guildSettings.findUnique({ where: { guildId: core.guildId }, select: { language: true } }))?.language === "fr" ? "fr" as const : "en" as const;
  // The core's own guild says its WoW version, not the caller: the owner console and a menu left open have no guild of their own, and a wrong
  // version would take the cards away.
  const raid = strategyRaidFor(core.raidSize, await guildEdition(database, core.guildId));
  const rows = new Map(core.strategies.map((row) => [`${row.raidKey}:${row.bossKey}`, row]));

  // A message somebody deleted is posted again; any other refusal (a missing permission) stops here.
  const put = async (id: string | null, payload: ReturnType<typeof message>): Promise<string> => {
    if (id) {
      // `attachments: []` drops the picture already there: the payload brings it again, so an older text card gets one and never two.
      try { await channel.messages.edit(id, { ...payload, attachments: [] }); return id; }
      catch (error) { if ((error as { code?: unknown }).code !== 10008) throw error; }
    }
    // A card per boss at once: no sound on the members' phones.
    return (await channel.send({ ...payload, flags: MessageFlags.SuppressNotifications })).id;
  };
  // Without "Attach Files" there the cards are text cards, as for a raid without a guide.
  const me = guild.members.me;
  const mayAttach = !!me && channel.permissionsFor(me).has(PermissionFlagsBits.AttachFiles);
  const overview = mayAttach && raid?.overview ? await guidePicture(raid, "overview") : null;
  const list = () => message(strategyList({ raid, guide: mayAttach && !!raid?.guide, raidSize: core.raidSize, chatChannelId: core.chatChannelId,
    planned: new Set((raid?.bosses ?? []).filter((boss) => rows.get(`${raid!.key}:${boss.key}`)?.plan).map((boss) => boss.key)),
    link: (key) => { const id = raid && rows.get(`${raid.key}:${key}`)?.messageId; return id ? `https://discord.com/channels/${guild.id}/${channel.id}/${id}` : null; } }, lang), overview);
  const putList = async (id: string | null) => {
    const posted = await put(id, list());
    if (posted !== id) {
      await database.raidCore.update({ where: { id: coreId }, data: { strategyMessageId: posted } });
      // Without "Pin Messages" the list is still the first message of the channel.
      await channel.messages.pin(posted).catch(() => undefined);
    }
    return posted;
  };

  // The list goes first so it stays on top, then the cards, then the list again with a link to each card.
  const listId = core.strategyMessageId ?? await putList(null);
  const targets = only ? [findStrategyBoss(only.raidKey, only.bossKey)].filter((found) => found !== null) : (raid?.bosses ?? []).map((boss) => ({ raid: raid!, boss }));
  for (const { raid: of, boss } of targets) {
    const key = `${of.key}:${boss.key}`, row = rows.get(key);
    const picture = mayAttach ? await guidePicture(of, boss.key) : null;
    const posted = await put(row?.messageId ?? null, message(bossCard(boss, row?.plan ?? "", row?.planAt ?? null, lang, !!picture), picture, strategyEditId(coreId, of.key, boss.key)));
    if (posted === row?.messageId) continue;
    rows.set(key, await database.raidCoreStrategy.upsert({ where: { coreId_raidKey_bossKey: { coreId, raidKey: of.key, bossKey: boss.key } },
      create: { coreId, raidKey: of.key, bossKey: boss.key, messageId: posted }, update: { messageId: posted } }));
  }
  // The core changed size: the other raid's empty cards go, a written plan stays.
  if (!only) for (const row of core.strategies.filter((entry) => entry.raidKey !== raid?.key && !entry.plan)) {
    if (row.messageId) await channel.messages.delete(row.messageId).catch(() => undefined);
    await database.raidCoreStrategy.deleteMany({ where: { id: row.id, plan: "" } });
  }
  await putList(listId);
  return true;
}
