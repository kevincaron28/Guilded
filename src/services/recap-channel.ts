import { EmbedBuilder, MessageType, type Client, type Guild as DiscordGuild, type Message } from "discord.js";
import { BRAND } from "../brand.js";
import { hostedPilot } from "../hosted-pilot.js";
import type { Lang } from "../i18n.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { cardAttachment } from "./card-alt.js";
import { cardDate, cardDateTime } from "./card-format.js";
import { localClassName, localRaceName } from "./character-display.js";
import { editionLevelCap } from "./edition-facts.js";
import { deliveryIdOf, MOMENT_KEEP_DAYS, sweepHonorsChannel, type HonorsKind, type HonorsSweep } from "./honors-cleanup.js";
import { HALL_CARD_FILE, HALL_MARKER, ordinal, RACE_CARD_FILE, raceBoardTitle, type HallChannel, type HallMessage, type HallPayload, type RaceBoardData } from "./race-board.js";
import { classColor, scoreCardPng, type CardRow, type ScoreCard, type WeeklyRecapVisual } from "./score-card.js";

// One recap channel (owner, 28 Dec 2026: "analyse best way to combine the channels course au 60 and bilan hebdo wow", then "Yes, build it"):
// the race to 60 moves into the weekly report channel. Officer switch per server, OFF by default (/character race action:recap-on;
// recap-preview changes nothing, recap-off undoes it). While it is on:
// - the race board is one pinned post with the newest level 60s and who is closest, instead of the top 50 (which stops moving once 50
//   characters are at the cap: it ranks them by arrival);
// - a new level 60's post is its picture and one line, without the text box that repeats the picture;
// - daily recaps and level 60 cards leave the channel after a week. The weekly recap, pins and everything else stay.
// The old race channel is left exactly as it is, with every card in it: nothing here posts, edits or removes anything there.

export const NEWEST_ROWS = 6, NEAREST_ROWS = 6;
/** How far under the cap a character counts as nearly there. */
const NEARLY = 5;
/** A character nobody has seen for this long is not shown as closest: most of them stopped playing. */
const NEAREST_SEEN_MS = 14 * 86_400_000;
const WEEK_MS = 7 * 86_400_000;

export interface RecapSettings { recapChannelEnabled?: boolean | null; raceBoardChannelId?: string | null; weeklyReportChannelId?: string | null }
/** On, and the race really is in the weekly report channel. An officer who moved one of the two since gets the usual board and no cleanup. */
export const inRecapChannel = (settings: RecapSettings | null | undefined): boolean =>
  settings?.recapChannelEnabled === true && Boolean(settings.raceBoardChannelId) && settings.raceBoardChannelId === settings.weeklyReportChannelId;

export interface RecapHallEntry { order: number; name: string; className: string; race: string | null; reachedAt: Date }

/** Pure: the pinned race post's picture, in the weekly recap's own layout. `hall` is every live Hall of Fame entry. */
export function recapRaceCard(data: RaceBoardData, hall: readonly RecapHallEntry[], lang: Lang, now = new Date(), timeZone?: string): ScoreCard {
  const fr = lang === "fr", cap = editionLevelCap(data.edition), t = (en: string, french: string) => fr ? french : en;
  const num = (n: number) => n.toLocaleString(fr ? "fr-CA" : "en-US");
  const newest = [...hall].sort((a, b) => b.order - a.order);
  const fresh = hall.filter(entry => now.getTime() - entry.reachedAt.getTime() < WEEK_MS).length;
  const racing = data.rows.filter(row => row.level < cap && (!row.lastSeenAt || now.getTime() - row.lastSeenAt.getTime() < NEAREST_SEEN_MS))
    .sort((a, b) => b.level - a.level || b.weekGain - a.weekGain || a.name.localeCompare(b.name));
  const nearly = racing.filter(row => row.level >= cap - NEARLY).length;
  const gained = data.rows.reduce((sum, row) => sum + row.weekGain, 0);
  const kind = (className: string, race: string | null) => [localClassName(className, lang), localRaceName(race, lang)].filter(Boolean).join(" ");

  const tiles: WeeklyRecapVisual["tiles"] = [];
  // The highest number given out: the same count the level 60 cards use, so members who left since are in it.
  if (newest[0]) tiles.push({ value: num(newest[0].order), label: t(`reached level ${cap}`, `arrivés au ${cap}`), tone: "gold", note: t(`${num(data.finished)} in the guild now`, `${num(data.finished)} dans la guilde`) });
  if (fresh) tiles.push({ value: num(fresh), label: t(`new ${cap}s`, `nouveaux ${cap}`), tone: "blue", note: t("last 7 days", "7 derniers jours") });
  if (nearly) tiles.push({ value: num(nearly), label: t("nearly there", "presque rendus"), tone: "green", note: t(`level ${cap - NEARLY} to ${cap - 1}`, `niveau ${cap - NEARLY} à ${cap - 1}`) });
  if (gained) tiles.push({ value: num(gained), label: t("levels gained", "niveaux gagnés"), tone: "green", note: t("since Monday", "depuis lundi") });

  const arrived: CardRow[] = newest.slice(0, NEWEST_ROWS).map(entry => ({ name: entry.name, color: classColor(entry.className), sub: `${kind(entry.className, entry.race)} · ${cardDate(entry.reachedAt, lang, timeZone)}`, right: ordinal(entry.order, lang), rightTone: "gold" }));
  const closest: CardRow[] = racing.slice(0, NEAREST_ROWS).map(row => ({ name: row.name, color: classColor(row.className), sub: [kind(row.className, row.race), row.weekGain > 0 ? t(`+${row.weekGain} this week`, `+${row.weekGain} cette semaine`) : ""].filter(Boolean).join(" · "), right: String(row.level), rightTone: "green" }));
  const panels: WeeklyRecapVisual["panels"] = [];
  if (arrived.length) panels.push({ key: "records", title: t("Newest arrivals", "Derniers arrivés"), tone: "gold", rows: arrived });
  if (closest.length) panels.push({ key: "levels", title: t("Closest", "Les plus proches"), tone: "green", rows: closest });

  return {
    eyebrow: t("Guilded · The guild", "Guilded · La guilde"), title: t(`Race to ${cap}`, `Course au ${cap}`),
    subtitle: data.total ? t(`Updated ${cardDateTime(now, lang, timeZone)}`, `Mis à jour le ${cardDateTime(now, lang, timeZone)}`) : t("Waiting for the first character", "En attente du premier personnage"),
    backdrop: { kind: "board", key: "race-to-60" },
    footer: t("Updates itself after every sync", "Se met à jour après chaque synchronisation"),
    // The figures and rows the alt text reads (cardAltText); the picture is drawn from `weeklyRecap`.
    stats: tiles.map(tile => ({ label: tile.label, value: tile.value, ...(tile.note ? { note: tile.note } : {}) })), rows: [...arrived.slice(0, 3), ...closest.slice(0, 2)],
    weeklyRecap: { tiles, panels }
  };
}

/** Where the whole list is, with every date: the website's race page, for a guild that shares its pages. */
export function raceListUrl(siteUrl: string | null | undefined, shared: boolean | null | undefined, guildId: string, lang: Lang): string | null {
  return siteUrl && shared ? `${new URL(siteUrl).origin}/leaderboards/levels/?guild=${encodeURIComponent(guildId)}&lang=${lang}` : null;
}

/** Pure: the text under the picture. It keeps the board's own title, which is how the bot finds its post again (board-identity.ts). */
export function recapRaceEmbed(data: RaceBoardData, hall: readonly RecapHallEntry[], lang: Lang, options: { url?: string | null; picture?: boolean } = {}): EmbedBuilder {
  const fr = lang === "fr", cap = editionLevelCap(data.edition), lines: string[] = [];
  if (!options.picture && hall.length) {
    lines.push(`**${fr ? "Derniers arrivés" : "Newest arrivals"}**`,
      ...[...hall].sort((a, b) => b.order - a.order).slice(0, NEWEST_ROWS).map(entry => `**${ordinal(entry.order, lang)}** ${entry.name.replace(/[*_`~|\\]/g, "")} · ${localClassName(entry.className, lang)}`), "");
  }
  if (options.url) lines.push(`[${fr ? `Tous les niveaux ${cap}, avec leur date` : `Every level ${cap}, with the date`}](${options.url})`);
  const embed = new EmbedBuilder().setColor(BRAND.colors.gold).setTitle(raceBoardTitle(cap, "race", lang))
    .setFooter({ text: fr ? "/character race near trouve des partenaires de ton niveau" : "/character race near finds partners at your level" });
  if (lines.length) embed.setDescription(lines.join("\n").trim());
  return embed;
}

/** The pinned race post, picture and text. The text names the newest arrivals itself when the picture cannot be drawn. */
export async function recapRacePost(db: Pick<PrismaClient, "raceHallEntry">, guildId: string, data: RaceBoardData, lang: Lang, options: { url?: string | null; timeZone?: string; now?: Date } = {}) {
  const now = options.now ?? new Date();
  const hall = await db.raceHallEntry.findMany({ where: { guildId, removed: false }, orderBy: { order: "desc" }, select: { order: true, name: true, className: true, race: true, reachedAt: true } });
  const png = await scoreCardPng(recapRaceCard(data, hall, lang, now, options.timeZone)).catch(() => null);
  return { embeds: [recapRaceEmbed(data, hall, lang, { url: options.url ?? null, picture: Boolean(png) }).setTimestamp(now)], files: png ? [cardAttachment(png, RACE_CARD_FILE)] : [], allowedMentions: { parse: [] as never[] } };
}

/** Pins the race post once, and takes away Discord's own "pinned a message" line. A missing permission only costs the pin. */
export async function pinRacePost(message: Pick<Message, "pinned" | "pin" | "channel" | "client">): Promise<void> {
  if (message.pinned) return;
  try {
    await message.pin();
    const recent = await message.channel.messages.fetch({ limit: 5 });
    await recent.find(row => row.type === MessageType.ChannelPinnedMessage && row.author.id === message.client.user.id)?.delete();
  } catch (error) { console.warn("The race post could not be pinned", (error as { code?: unknown }).code ?? error); }
}

const MENTION = /<@(\d+)>/;
/** Pure: a level 60's post as its picture and one line. A post without a picture (or the backfill list) keeps its text. */
export function compactHallPayload(payload: HallPayload): HallPayload {
  const embed = payload.embeds[0]?.data;
  if (!payload.files.length || !embed?.title) return payload;
  const member = MENTION.exec(embed.description ?? "")?.[0];
  return { ...payload, content: [`**${embed.title}**`, member].filter(Boolean).join(" "), embeds: [] };
}

/**
 * The channel as the Hall of Fame code sees it in this mode: posts go out compact, and correcting an entry whose card has already left
 * (or is in the old race channel) only corrects the entry. Without this the correction would post that old card again.
 */
export function recapHallChannel(channel: HallChannel): HallChannel {
  const messages = channel.messages;
  const compact = (message: HallMessage): HallMessage => ({ id: message.id, embeds: message.embeds ?? [], ...(message.editable === undefined ? {} : { editable: message.editable }),
    edit: payload => message.edit(compactHallPayload(payload)), delete: async () => message.delete?.() });
  return {
    send: payload => channel.send(compactHallPayload(payload)),
    ...(messages ? { messages: { fetch: async (arg: string | { limit: number }) => {
      if (typeof arg !== "string") return messages.fetch(arg);
      try {
        const found = await messages.fetch(arg) as HallMessage | null;
        return found ? compact(found) : null;
      } catch { return { id: arg, edit: async () => undefined } satisfies HallMessage; }
    } } } : {})
  };
}

// ---- The cleanup: hall-of-fame cleanup's own sweep, with this channel's two kinds of short-lived post ----

const DAILY = { keep: "moment", en: "daily recaps", fr: "bilans du jour" } as const satisfies HonorsKind;
const SIXTY = { keep: "moment", en: "level 60 cards", fr: "cartes de niveau 60" } as const satisfies HonorsKind;
type SweepDb = Parameters<typeof sweepHonorsChannel>[1];
type SweepChannel = Parameters<typeof sweepHonorsChannel>[0];

/** What a post is: a level 60 card by its picture's file name (or its old text box), a daily recap by the delivery it came from. */
export async function recapKinds(database: Pick<SweepDb, "discordJob">, guildId: string, posts: readonly Message[]): Promise<Map<string, HonorsKind>> {
  const kinds = new Map<string, HonorsKind>(), deliveries = new Map<string, string>();
  for (const post of posts) {
    const footer = post.embeds.map(embed => embed.footer?.text ?? "").find(text => text.startsWith(`${HALL_MARKER} •`));
    if (footer?.endsWith("• summary")) continue;
    if (footer || [...post.attachments.values()].some(file => file.name === HALL_CARD_FILE)) { kinds.set(post.id, SIXTY); continue; }
    const id = deliveryIdOf(post);
    if (id) deliveries.set(post.id, id);
  }
  const jobs = deliveries.size ? await database.discordJob.findMany({ where: { guildId, id: { in: [...new Set(deliveries.values())] }, status: "DONE" }, select: { id: true, key: true } }) : [];
  const daily = new Set(jobs.filter(job => job.key.startsWith("daily-recap:")).map(job => job.id));
  for (const [postId, jobId] of deliveries) if (daily.has(jobId)) kinds.set(postId, DAILY);
  return kinds;
}

const sweep = (channel: SweepChannel, database: SweepDb, guildId: string, botId: string, now: Date, options: { apply: boolean; limit?: number }): Promise<HonorsSweep> =>
  sweepHonorsChannel(channel, database, guildId, botId, MOMENT_KEEP_DAYS, now, { ...options, kinds: recapKinds });

/** What the cleanup would remove from this channel today. Removes nothing. */
export const previewRecapCleanup = (channel: SweepChannel, database: SweepDb, guildId: string, botId: string, now = new Date()): Promise<HonorsSweep> =>
  sweep(channel, database, guildId, botId, now, { apply: false, limit: 500 });

let running = false;
/** The scheduled pass (every 6 hours, beside the other channel cleanups). Only servers whose race is in the recap channel. */
export async function cleanupRecapChannels(client: Client, database: SweepDb & Pick<PrismaClient, "guildSettings">, now = new Date()): Promise<number> {
  if (running || !client.user) return 0;
  running = true;
  let total = 0;
  try {
    const rows = await database.guildSettings.findMany({ where: { recapChannelEnabled: true }, select: { guildId: true, recapChannelEnabled: true, raceBoardChannelId: true, weeklyReportChannelId: true, guild: { select: { discordId: true } } } });
    for (const row of rows) {
      const guild = client.guilds.cache.get(row.guild.discordId);
      if (!inRecapChannel(row) || !guild || !hostedPilot.allows(row.guild.discordId)) continue;
      try {
        const channel = await guild.channels.fetch(row.raceBoardChannelId!);
        if (!channel?.isTextBased()) continue;
        const { removed } = await sweep(channel as unknown as SweepChannel, database, row.guildId, client.user.id, now, { apply: true });
        total += removed.length;
        if (removed.length) console.info(`Recap channel cleanup: removed ${removed.length} post(s) from channel ${row.raceBoardChannelId}`);
      } catch (error) {
        if ((error as { code?: unknown }).code !== 10003) console.warn(`Could not clean the recap channel ${row.raceBoardChannelId}`, error);
      }
    }
    return total;
  } finally { running = false; }
}

// ---- The officer's switch ----

type SwitchDb = Pick<PrismaClient, "guildSettings">;
export interface RecapSwitchSettings extends RecapSettings { raceBoardMessageId?: string | null; recapOldRaceChannelId?: string | null; recapOldRaceMessageId?: string | null }

/** Moves the race into the weekly report channel and remembers where it was, so recap-off can put it back. */
export async function switchRecapOn(db: SwitchDb, guildId: string, settings: RecapSwitchSettings): Promise<void> {
  const moved = settings.raceBoardChannelId !== settings.weeklyReportChannelId;
  await db.guildSettings.update({ where: { guildId }, data: { recapChannelEnabled: true, raceBoardEnabled: true, ...(moved ? {
    raceBoardChannelId: settings.weeklyReportChannelId ?? null, raceBoardMessageId: null,
    recapOldRaceChannelId: settings.raceBoardChannelId ?? null, recapOldRaceMessageId: settings.raceBoardMessageId ?? null } : {}) } });
}

/** The usual board again, in its old channel and message when there was one. The recap channel's race post is taken down in that case. */
export async function switchRecapOff(db: SwitchDb, guildId: string, settings: RecapSwitchSettings, discordGuild: Pick<DiscordGuild, "channels"> | null): Promise<void> {
  const back = settings.recapOldRaceChannelId;
  if (back && settings.raceBoardChannelId && settings.raceBoardMessageId) {
    const channel = await discordGuild?.channels.fetch(settings.raceBoardChannelId).catch(() => null);
    if (channel?.isTextBased()) await channel.messages.delete(settings.raceBoardMessageId).catch(() => undefined);
  }
  await db.guildSettings.update({ where: { guildId }, data: { recapChannelEnabled: false, recapOldRaceChannelId: null, recapOldRaceMessageId: null,
    ...(back ? { raceBoardChannelId: back, raceBoardMessageId: settings.recapOldRaceMessageId ?? null } : {}) } });
}

type Viewers = { members?: { keys(): IterableIterator<string>; get(id: string): { user?: { bot?: boolean } } | undefined } };
/** Members who can read the race channel today but not the recap channel: they would lose the race. Counts the members the bot has loaded. */
export function losingRaceView(race: Viewers | null, recap: Viewers | null): number {
  if (!race?.members || !recap?.members) return 0;
  let lost = 0;
  for (const id of race.members.keys()) if (!recap.members.get(id) && !race.members.get(id)?.user?.bot) lost++;
  return lost;
}

/** The officer's preview text. */
export function recapPreviewText(input: { recapId: string; raceId: string | null; sweep: HonorsSweep; lost: number }, lang: Lang): string {
  const fr = lang === "fr", counts = new Map<string, number>();
  for (const { kind } of input.sweep.removed) counts.set(kind[lang], (counts.get(kind[lang]) ?? 0) + 1);
  const gone = [...counts].map(([name, count]) => `${count} ${name}`).join(", ");
  return [
    fr ? `🔎 Aperçu : la course irait dans <#${input.recapId}>, en une publication épinglée.` : `🔎 Preview: the race would move to <#${input.recapId}>, as one pinned post.`,
    input.raceId && input.raceId !== input.recapId ? fr ? `• <#${input.raceId}> resterait tel quel, avec toutes ses cartes.` : `• <#${input.raceId}> would stay as it is, with all its cards.` : "",
    gone ? fr ? `• Quitteraient <#${input.recapId}> parce qu'ils ont plus de ${MOMENT_KEEP_DAYS} jours : ${gone}.` : `• Would leave <#${input.recapId}> because they are more than ${MOMENT_KEEP_DAYS} days old: ${gone}.`
      : fr ? "• Rien à retirer aujourd'hui." : "• Nothing to clear today.",
    input.lost ? fr ? `• ⚠️ ${input.lost} membre(s) voient la course aujourd'hui mais pas <#${input.recapId}>.` : `• ⚠️ ${input.lost} member(s) can see the race today but not <#${input.recapId}>.` : "",
    fr ? "Rien n'a changé. Pour l'activer : /character race action:recap-on." : "Nothing has changed. To switch it on: /character race action:recap-on."
  ].filter(Boolean).join("\n");
}
