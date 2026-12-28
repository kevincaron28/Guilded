import { readFile } from "node:fs/promises";
import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, MessageFlags, PermissionFlagsBits, type Guild as DiscordGuild } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { guildEdition } from "./game-edition.js";
import { bossCard, findStrategyBoss, guidePath, RAID_LIST_KEY, raidList, strategyList, strategyRaidFor, strategyRaidsFor, type StrategyBoss, type StrategyCard, type StrategyRaid } from "./core-strategy-cards.js";

// A raid core's strategies channel (Kevin, 28 December 2026: "a channel dedicated for each core's strategies", then "Yes, do both"):
// #<core>-strategies, read by the core only and written by its officers. It is made with a NEW core and by "Create channels & role" in
// /core edit, never at a bot start or by "Update bot messages": an existing server gets no channel it did not ask for, and one an
// officer deleted stays deleted (see createCoreChannels). Raids and signups are never posted in it.
//
// The bot keeps one pinned list and one card per boss of the raid the core's size names, then every other raid that has a guide (Kevin wants
// all of them in his core's channel, 28 December 2026). A plan is saved in the database, so a card or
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
  const edition = await guildEdition(database, core.guildId), raid = strategyRaidFor(core.raidSize, edition), raids = strategyRaidsFor(core.raidSize, edition);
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
  // The other raids are there for their pictures.
  const others = mayAttach ? raids.filter((entry) => entry !== raid && entry.guide) : [];
  const linkTo = (raidKey: string, key: string) => { const id = rows.get(`${raidKey}:${key}`)?.messageId; return id ? `https://discord.com/channels/${guild.id}/${channel.id}/${id}` : null; };
  const planned = (of: StrategyRaid) => new Set(of.bosses.filter((boss) => rows.get(`${of.key}:${boss.key}`)?.plan).map((boss) => boss.key));
  const list = () => message(strategyList({ raid, guide: mayAttach && !!raid?.guide, raidSize: core.raidSize, chatChannelId: core.chatChannelId,
    planned: raid ? planned(raid) : new Set(), link: (key) => raid && linkTo(raid.key, key),
    // A raid of one boss has no list of its own: its card is the link.
    others: others.map((entry) => ({ name: entry.name, link: linkTo(entry.key, entry.overview ? RAID_LIST_KEY : entry.bosses[0]!.key) })) }, lang), overview);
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
  const putRow = async (raidKey: string, bossKey: string, payload: ReturnType<typeof message>) => {
    const key = `${raidKey}:${bossKey}`, known = rows.get(key)?.messageId ?? null, posted = await put(known, payload);
    if (posted !== known) rows.set(key, await database.raidCoreStrategy.upsert({ where: { coreId_raidKey_bossKey: { coreId, raidKey, bossKey } },
      create: { coreId, raidKey, bossKey, messageId: posted }, update: { messageId: posted } }));
  };
  const putCard = async (of: StrategyRaid, boss: StrategyBoss) => {
    const row = rows.get(`${of.key}:${boss.key}`), picture = mayAttach ? await guidePicture(of, boss.key) : null;
    await putRow(of.key, boss.key, message(bossCard(boss, row?.plan ?? "", row?.planAt ?? null, lang, !!picture), picture, strategyEditId(coreId, of.key, boss.key)));
  };
  const putRaidList = async (of: StrategyRaid) => putRow(of.key, RAID_LIST_KEY, message(raidList(of, planned(of), (key) => linkTo(of.key, key), lang), await guidePicture(of, "overview")));
  if (only) {
    const found = findStrategyBoss(only.raidKey, only.bossKey);
    if (found) await putCard(found.raid, found.boss);
    if (found?.raid.overview && others.includes(found.raid)) await putRaidList(found.raid);
  } else {
    for (const boss of raid?.bosses ?? []) await putCard(raid!, boss);
    // Then each other raid: its list, its cards, and its list again with the links it did not have yet.
    for (const of of others) {
      const fresh = of.overview && of.bosses.some((boss) => !rows.get(`${of.key}:${boss.key}`)?.messageId);
      if (of.overview) await putRaidList(of);
      for (const boss of of.bosses) await putCard(of, boss);
      if (fresh) await putRaidList(of);
    }
    // A raid this core's WoW version does not have loses its empty cards, a written plan stays. The core's own raid is on the pinned list.
    for (const row of core.strategies.filter((entry) => !entry.plan && (!raids.some((of) => of.key === entry.raidKey) || (entry.raidKey === raid?.key && entry.bossKey === RAID_LIST_KEY)))) {
      if (row.messageId) await channel.messages.delete(row.messageId).catch(() => undefined);
      await database.raidCoreStrategy.deleteMany({ where: { id: row.id, plan: "" } });
    }
  }
  await putList(listId);
  return true;
}
