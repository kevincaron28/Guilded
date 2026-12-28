import { loadCardTimeZone } from "./card-format.js";
import { cardAttachment } from "./card-alt.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, type Guild as DiscordGuild, type Message } from "discord.js";
import { BRAND } from "../brand.js";
import { prisma } from "../database.js";
import { asLang, type Lang } from "../i18n.js";
import { siteUrl } from "../site-url.js";
import { leaderboard } from "./dungeon-stats.js";
import { activeSeason } from "./dungeon-import.js";
import { createGuildService } from "./guild.js";
import { deliverDiscordJob, dispatchDiscordJob, enqueueDiscordJob } from "./discord-jobs.js";
import { wrongChannelKind } from "./board-channel.js";
import { bestRunsEmbed, newestRecordsEmbed, seasonBestRuns } from "./dungeon-best-runs.js";
import { guildBossRecords } from "./dungeon-records.js";
import { dungeonRating, hasDungeonRating, mainRole, ratingEmbed, type RatingRow } from "./dungeon-rating.js";
import { validBracketedRules, type DungeonBracket } from "./dungeon-november-rules.js";
import { classOf, loadClassBook, type ClassBook } from "./ladder-classes.js";
import { classColor, ladderMeta, scoreCardPng, type DungeonBoardGroup, type DungeonBoardRow, type ScoreCard } from "./score-card.js";
import { BOARD_LIST, BOARD_OTHER_ROWS, BOARD_OTHERS, BOARD_PODIUM } from "./card-dungeon-board.js";
import { moveColumn, moveFields, trackRanks, type Movement, type Movements } from "./ladder-snapshots.js";
import { seasonLabel } from "./season-label.js";
import { guildEdition } from "./game-edition.js";
import { keystoneCard, keystoneEmbed, loadKeystoneBoard } from "./keystone-board.js";
import { diagnoseDungeonBoard, emptyBoardNote } from "./dungeon-board-diagnosis.js";

export const DUNGEON_BOARD_CARD_FILE = "dungeon-season.png";
const CARD_TOP = 25;

/**
 * Pure: the plain ladder (shared ladder layout). Since 28 Dec 2026 it is drawn only while no run of the season has scored; a season with
 * scores draws dungeonBoardCard below. Top 25 by points, medals for the top 3, class colours where the guild
 * knows the character, and the number of dungeons counted when the season is rated.
 */
export function dungeonSeasonCard(rows: readonly { name: string; points: number; dungeons?: number | undefined; key?: string | undefined; bracket?: string | undefined }[], season: string, lang: "en" | "fr", rated: boolean,
  classes: ClassBook = new Map(), updatedAt = new Date(), moves: Movements | null = null, timeZone?: string): ScoreCard {
  const fr = lang === "fr";
  season = seasonLabel(season, lang);
  const ranked = [...rows].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name)).slice(0, CARD_TOP);
  // A character has one row per level bracket (30-44, 45-59, 60 are separate competitions). When a bracket tells rows apart, the card says which
  // one each row is, so the same player twice reads as two brackets, not a duplicate.
  const bracketLabel = (bracket: string | undefined) => bracket ? (fr ? `Niv. ${bracket}` : `Lv ${bracket}`) : undefined;
  const brackets = new Set(ranked.map((row) => row.bracket ?? ""));
  const showBracket = brackets.size > 1 || ranked.some((row, i) => ranked.findIndex((other) => other.name === row.name) !== i);
  return {
    eyebrow: fr ? "Guilded · Donjons" : "Guilded · Dungeons", title: rated ? (fr ? "Score de donjon" : "Dungeon score") : (fr ? "Points de donjon" : "Dungeon points"),
    subtitle: fr ? `${rows.length} joueurs classés cette saison` : `${rows.length} ranked players this season`,
    backdrop: { kind: "board", key: "dungeon-season" },
    stats: [], footer: fr ? "Toutes les saisons : /dungeon archive · Champions : /dungeon hall-of-fame" : "All seasons: /dungeon archive · Champions: /dungeon hall-of-fame",
    ladder: {
      meta: ladderMeta(lang, updatedAt, season, timeZone), empty: fr ? "Aucun parcours classé cette saison." : "No ranked run this season.",
      columns: [...(rated ? [{ label: fr ? "Donjons" : "Dungeons", width: 70 }, { label: "Score", width: 70, primary: true }] : [{ label: "Points", width: 70, primary: true }]),
        ...(moves ? [moveColumn(lang)] : [])],
      boards: [{ rows: ranked.map((row, index) => ({ rank: index + 1, name: row.name, color: classColor(classOf(classes, row.name)), ...(showBracket && bracketLabel(row.bracket) ? { sub: bracketLabel(row.bracket)! } : {}),
        values: [...(rated ? [String(row.dungeons ?? 0), String(Math.round(row.points))] : [String(row.points)]), ""], ...moveFields(moves, row.key ?? row.name, lang) })) }]
    }
  };
}

/** One scoring character of a season, as the rankings card needs it. */
export interface BoardEntry { key: string; name: string; points: number; bracket?: string | undefined; role?: DungeonBoardRow["role"]; /** Dungeons that count in the score now, and how many can. */ counted?: number | undefined; best?: number | undefined; /** A season without a rating: finished dungeons. */ dungeons?: number | undefined }

/** Pure: the scoring rows of a rated season as board entries (a row at zero points has no rank yet and is left out). */
export const boardEntries = (rows: readonly RatingRow[]): BoardEntry[] => rows.filter(row => row.points > 0).map(row => ({
  key: `${row.memberId}:${row.character ?? ""}:${row.bracket ?? ""}`, name: row.name, points: row.points, bracket: row.bracket, role: mainRole(row),
  counted: row.details?.filter(detail => detail.points > 0 && detail.counted !== false).length ?? row.dungeons, best: row.bestCount
}));

/** Pure: the entries of each level group in rank order, highest levels first. A season without level groups is one group. */
export function boardGroups(entries: readonly BoardEntry[], brackets: readonly DungeonBracket[] = []): { bracket: DungeonBracket | undefined; rows: BoardEntry[] }[] {
  const sorted = [...entries].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  const known = [...brackets].sort((a, b) => b.min - a.min).map(bracket => ({ bracket: bracket as DungeonBracket | undefined, rows: sorted.filter(row => row.bracket === bracket.key) }));
  const loose = sorted.filter(row => !brackets.some(bracket => bracket.key === row.bracket));
  return [...known, { bracket: undefined, rows: loose }].filter(group => group.rows.length);
}

/**
 * Pure: the dungeon rankings card (card-dungeon-board.ts), or null when nobody has scored yet. Level groups are separate competitions, so
 * each is ranked on its own, as in `/dungeon leaderboard`; equal scores share a rank. The podium shows the highest level group with at
 * least three ranked characters (else the fullest one). Names are drawn as the ranking gives them, never completed here.
 */
export function dungeonBoardCard(entries: readonly BoardEntry[], season: string, lang: Lang, brackets: readonly DungeonBracket[] = [], classes: ClassBook = new Map(),
  moves: Movements | null = null, updatedAt = new Date(), timeZone?: string): ScoreCard | null {
  const groups = boardGroups(entries, brackets);
  if (!groups.length) return null;
  const fr = lang === "fr", name = seasonLabel(season, lang), rated = entries.some(row => row.counted !== undefined);
  const main = groups.find(group => group.rows.length >= BOARD_PODIUM) ?? groups.reduce((a, b) => (b.rows.length > a.rows.length ? b : a));
  const row = (rows: readonly BoardEntry[], entry: BoardEntry): DungeonBoardRow => {
    const max = entry.best, count = entry.counted ?? entry.dungeons, move = moves?.get(entry.key), className = classFor(classes, entry.name);
    return { rank: 1 + rows.filter(other => other.points > entry.points).length, name: entry.name, score: String(Math.round(entry.points)), ...(className ? { className } : {}),
      ...(entry.role ? { role: entry.role } : {}), ...(count === undefined ? {} : { note: `${max ? `${count}/${max}` : count} ${fr ? (max ?? count) > 1 ? "donjons" : "donjon" : (max ?? count) === 1 ? "dungeon" : "dungeons"}` }),
      ...(move === undefined ? {} : { move }) };
  };
  const label = (bracket: DungeonBracket | undefined) => !bracket ? (rated ? "Score" : "Points") : bracket.min === bracket.max ? `${fr ? "Niveau" : "Level"} ${bracket.min}` : `${fr ? "Niveaux" : "Levels"} ${bracket.min}–${bracket.max}`;
  const group = (source: typeof main, from: number, to: number): DungeonBoardGroup => ({ title: label(source.bracket), rows: source.rows.slice(from, to).map(entry => row(source.rows, entry)), total: source.rows.length });
  const shown = BOARD_PODIUM + BOARD_LIST, best = main.bracket?.bestCount;
  // One level group only: the places after the first eight fill the lower panel instead.
  const others = groups.length > 1 ? groups.filter(other => other !== main).slice(0, BOARD_OTHERS).map(other => group(other, 0, BOARD_OTHER_ROWS))
    : main.rows.length > shown ? [{ ...group(main, shown, shown + 9), title: fr ? "La suite" : "Next in line", total: main.rows.length - shown }] : [];
  const mainGroup = group(main, 0, shown);
  return {
    eyebrow: `${fr ? "Guilded · Donjons" : "Guilded · Dungeons"} · ${name}`, title: fr ? "Classement des donjons" : "Dungeon rankings",
    subtitle: fr ? `${entries.length} personnages classés` : `${entries.length} ranked characters`, backdrop: { kind: "board", key: "dungeon-season" }, stats: [], footer: "",
    dungeonBoard: { main: { ...mainGroup, ...(best ? { note: fr ? `tes ${best} meilleurs donjons comptent` : `your best ${best} dungeons count` } : {}), ...(groups.length > 1 ? {} : { total: Math.min(main.rows.length, shown) }) },
      others, moreWord: fr ? "autres" : "more", updated: ladderMeta(lang, updatedAt, null, timeZone) }
  };
}

/** A class for a ranked name: the full name first; its first word only when no other known character shares it, so two characters are never mixed. */
function classFor(classes: ClassBook, name: string): string | undefined {
  const full = name.trim().toLowerCase(), exact = classes.get(full), first = `${full.split(/\s+/)[0]} `;
  return exact ?? ([...classes.keys()].some(known => known !== full && known.startsWith(first)) ? undefined : classOf(classes, name));
}

/** The text beside the picture: how to score, and where the full lists and the exact formula are. The ranks themselves are on the picture. */
export function boardGuideEmbed(season: string, lang: Lang): EmbedBuilder {
  const fr = lang === "fr";
  return new EmbedBuilder().setColor(BRAND.colors.gold).setTitle(`${fr ? "🏅 Comment marquer" : "🏅 How to score"} · ${seasonLabel(season, lang)}`.slice(0, 256))
    .setDescription(fr
      ? "Termine le donjon vite, tue le boss final et joue avec la guilde. Ton meilleur temps par donjon compte; refaire plus lentement ne fait rien perdre.\nLe calcul exact : `/dungeon rules` · La liste complète : `/dungeon leaderboard`"
      : "Finish the dungeon fast, kill the final boss and play with the guild. Your best time per dungeon counts; a slower repeat costs nothing.\nThe exact formula: `/dungeon rules` · The full list: `/dungeon leaderboard`");
}

const guildService = createGuildService(prisma);
// Titles the bot has used for dungeon panels in this channel over time (beta scoring guide, rating and
// participation boards, past-season blocks). A bot message with one of them that is not the live board is outdated.
const PANEL_TITLE = /^\W*(Comment marquer|How to score) · |comment les points fonctionnent|how points work|^\W*(Exploration|Points de communauté|Community points|Points de participation|Participation points)|Meilleures tentatives|Best runs|Saison passée|Past season/i;
const isPanelMessage = (message: Pick<Message, "author" | "embeds" | "content">, botId: string) =>
  message.author.id === botId && message.embeds.some(embed => PANEL_TITLE.test(embed.title ?? "") || PANEL_TITLE.test(embed.fields?.[0]?.name ?? ""));

/** The season line on top of the board: it names the season in progress, so a new season is visible at a glance. */
export function seasonHeader(season: { name: string; startsAt: Date }, lang: "fr" | "en"): string {
  const when = `<t:${Math.floor(season.startsAt.getTime() / 1000)}:D>`;
  return lang === "fr" ? `📅 Saison en cours : **${seasonLabel(season.name, "fr")}** · depuis le ${when}` : `📅 Current season: **${season.name}** · since ${when}`;
}

// One leaderboard message in the dungeon leaderboard channel, edited in
// place after every dungeon import so the channel always shows the standings.
// If the message was deleted, a new one is posted and remembered.
// A refresh asked for after an import never throws (the job keeps the failure); the worker's own call (`delivery`) does.
export async function updateDungeonLeaderboard(discordGuild: DiscordGuild | null, delivery = false): Promise<boolean> {
  if (!discordGuild) return false;
  if (!delivery) {
    const guild = await guildService.ensureGuild(discordGuild.id, discordGuild.name);
    const settings = await guildService.getSettings(guild.id);
    if (!settings?.dungeonLeaderboardChannelId) return false;
    const job = await enqueueDiscordJob(prisma, guild.id, "dungeon-board", "DUNGEON_BOARD");
    await deliverDiscordJob(prisma, job.id, current => dispatchDiscordJob(discordGuild, current));
    return (await prisma.discordJob.findUnique({ where: { id: job.id } }))?.status === "DONE";
  }
  try {
    const guild = await guildService.ensureGuild(discordGuild.id, discordGuild.name);
    const settings = await guildService.getSettings(guild.id);
    if (!settings?.dungeonLeaderboardChannelId) return false;
    const channel = await discordGuild.channels.fetch(settings.dungeonLeaderboardChannelId);
    if (!channel?.isTextBased()) throw wrongChannelKind();

    const lang = asLang(settings.language);
    const post = async (payload: { embeds: EmbedBuilder[]; components: ActionRowBuilder<ButtonBuilder>[]; files: ReturnType<typeof cardAttachment>[]; allowedMentions: { parse: never[] } }) => {
      const botId = discordGuild.client.user?.id ?? "";
      const saved = settings.dungeonLeaderboardMessageId
        ? await channel.messages.fetch(settings.dungeonLeaderboardMessageId).catch(() => null)
        : null;
      // Other dungeon panels the bot left in this channel (an older board, the beta scoring guide). Only the bot's
      // own messages with a known panel title are ever touched.
      const older = [...(await channel.messages.fetch({ limit: 50 }).catch(() => null))?.values() ?? []]
        .filter(message => message.id !== saved?.id && isPanelMessage(message, botId));
      // A saved message that is gone is replaced by the newest older panel (edited in place), not by a new post.
      const existing = saved?.author.id === botId ? saved : older.shift() ?? null;
      let keep: Message;
      if (existing?.editable) {
        keep = await existing.edit({ ...payload, attachments: [] });
      } else {
        keep = await channel.send(payload);
      }
      if (keep.id !== settings.dungeonLeaderboardMessageId) await guildService.updateSettings(guild.id, { dungeonLeaderboardMessageId: keep.id });
      for (const message of older) if (message.id !== keep.id && message.deletable) await message.delete().catch(() => undefined);
      return true;
    };
    // A Retail guild's board is its Mythic+ keys (keystone-board.ts): the dungeon seasons rate WoW Forever only.
    if (await guildEdition(prisma, guild.id) === "retail") {
      const board = await loadKeystoneBoard(prisma, guild.id), words = lang === "fr" ? "fr" : "en";
      const png = board.rows.length ? await scoreCardPng(keystoneCard(board, words, "season", new Date(), settings.timezone)).catch(() => null) : null;
      return await post({ embeds: [keystoneEmbed(board, words, "season", Boolean(png))], components: [], files: png ? [cardAttachment(png, DUNGEON_BOARD_CARD_FILE)] : [], allowedMentions: { parse: [] } });
    }
    // 9.0.8: the active season is a plain read; the guild lock (held by an upload's import for up to
    // a minute) is only needed to create the first season, and then with a budget that outlasts the wait
    // (the 5 s default timed out behind an import: P2028, 9 November).
    const season = await prisma.dungeonSeason.findFirst({ where: { guildId: guild.id, status: "ACTIVE" }, orderBy: { startsAt: "desc" } })
      ?? await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${guild.id}, 0))`;
        return activeSeason(tx, guild.id);
      }, { timeout: 75_000, maxWait: 15_000 });
    // 15 November 2026: the separate dungeon points embed ("Points de communauté", the season top 10, the past-season blocks) and its
    // "Voir une saison" picker are retired: those points count in the community leaderboard now. An older message that still has them
    // is rebuilt without them by this same edit (components cleared). The rating and best-runs embeds and the ladder picture are unchanged.
    const cardRows = await leaderboard(prisma, guild.id, "season", null, CARD_TOP);
    const bestRuns = await seasonBestRuns(prisma, guild.id, season.id), bossRecords = await guildBossRecords(prisma, guild.id).catch(() => []);
    let best = bestRunsEmbed(bestRuns, lang, bossRecords);
    const ratingRows = hasDungeonRating(season.ratingRules) ? await dungeonRating(prisma, guild.id, season, null, true) : null;
    let rating = ratingRows ?ratingEmbed(ratingRows, season.name, lang, season.ratingRules) : null;
    // An empty board says why (runs received but none counted, or none received): the reason sits on the best-runs embed.
    const unranked = !(ratingRows ?? cardRows).some(row => row.points > 0);
    const emptyNote = unranked ? emptyBoardNote(await diagnoseDungeonBoard(prisma, guild.id).catch(() => ({ season: null, received: 0, counted: 1, reasons: [] })), lang === "fr" ? "fr" : "en") : null;
    if (emptyNote && best.length + (rating?.length ?? 0) + emptyNote.length < 5800) best.setDescription(`${best.data.description ?? ""}

${emptyNote}`.trim().slice(0, 4096));
    const classes = await loadClassBook(prisma, guild.id).catch(() => new Map<string, string>()), timeZone = await loadCardTimeZone(prisma, guild.id);
    // The rankings picture is attached as a plain picture above the embeds, full width; without it (drawing busy or failed) the text carries every rank.
    const entries: BoardEntry[] = ratingRows ? boardEntries(ratingRows) : cardRows.filter(row => row.points > 0).map(row => ({ key: row.memberId, name: row.name, points: row.points }));
    const brackets = validBracketedRules(season.ratingRules) ? season.ratingRules.brackets : [];
    // Each level group keeps its own snapshots, so an arrow is a move inside that group. A new season starts new ones, so arrows never compare two seasons.
    const moves = new Map<string, Movement>();
    for (const group of boardGroups(entries, brackets)) {
      for (const [key, move] of await trackRanks(prisma, guild.id, `dungeon:${season.id}:${group.bracket?.key ?? "all"}`, group.rows.map(row => row.key)) ?? []) moves.set(key, move);
    }
    const board = dungeonBoardCard(entries, season.name, lang, brackets, classes, moves, new Date(), timeZone);
    // Runs without a single point yet: the plain ladder and the full rules, as before (the note says why nothing counted).
    const zero = board ? [] : (ratingRows ?? cardRows);
    const card = board ?? (zero.length ? dungeonSeasonCard(zero, season.name, lang, Boolean(ratingRows), classes, new Date(), null, timeZone) : null);
    const png = card ? await scoreCardPng(card).catch(() => null) : null;
    if (png && !board && ratingRows) rating = ratingEmbed(ratingRows, season.name, lang, season.ratingRules, undefined, true);
    if (png && board) {
      // The picture lists the ranks: the text keeps how to score and the newest records, never the same rows twice.
      rating = ratingRows ? boardGuideEmbed(season.name, lang) : null;
      best = newestRecordsEmbed(bestRuns, lang, bossRecords);
    }
    const link = settings.publicDungeonRuns ? siteUrl(`/leaderboards/guild/${encodeURIComponent(guild.id)}?lang=${lang}`) : null;
    const components = png && board && link ? [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(lang === "fr" ? "Classement complet" : "Full rankings").setURL(link))] : [];
    return await post({ embeds: rating ? [rating, best] : [best], components, files: png ? [cardAttachment(png, DUNGEON_BOARD_CARD_FILE)] : [], allowedMentions: { parse: [] } });
  } catch (error) {
    console.error("Failed to update dungeon leaderboard", error);
    throw error; // the delivery job keeps Discord's answer (board-channel.ts)
  }
}
