import { EmbedBuilder, escapeMarkdown } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { BRAND } from "../brand.js";
import { readChallenge, type ChallengeEvidence } from "./challenge-evidence.js";
import { plural } from "./card-plural.js";
import { classColor, ladderMeta, type ScoreCard } from "./score-card.js";
import { currentOfficialSeason } from "./season-calendar.js";
import { isHiddenPlayer, type HiddenIdentity } from "./profile-privacy.js";
import { KEYSTONE_RUN_REASON, weekStart } from "./dungeon-rules.js";

// Retail Mythic+ on the guild's boards (AN5, 26 December 2026). The addon records a finished keystone with the game's own result: key
// level, affixes, official timer, in time or not. WoW Forever has no keystones, so these runs never enter its scoring: they are stored
// uncounted (`valid` false, KEYSTONE_RUN_REASON) and only this board reads them. Runs stored before it existed carry the older
// "WoW Forever only" reason and count too. An officer's /dungeon-admin removal changes the reason, which takes a run off the board.
//
// Key points are Guilded's own count and never the game's Mythic+ rating: each dungeon counts a character's best key once, 10 points a
// level in time; a key finished over its timer counts two levels lower. The total is the sum over the dungeons.

export const POINTS_PER_LEVEL = 10, OVERTIME_LEVELS = 2;
/** Without a Retail season in the bot's calendar, the board covers the last twelve weeks. */
const FALLBACK_DAYS = 84, DAY = 86_400_000, MAX_RUNS = 5_000, PRESENT_SHARE = 0.8;
const STORED_REASONS = [KEYSTONE_RUN_REASON, "WoW Forever only"];
type Lang = "en" | "fr";

export interface KeystoneRun { id: string; mapId: number; dungeon: string; level: number; onTime: boolean; durationMs: number; timeLimitSec: number; endedAt: Date; players: { name: string; className: string | null; memberId: string | null }[] }
export interface KeystoneRow { key: string; name: string; className: string | null; points: number; dungeons: number; best: { level: number; onTime: boolean; dungeon: string } }
export interface KeystoneBoard { rows: KeystoneRow[]; bests: KeystoneRun[]; runs: number; since: Date; season: string | null }

export const keyPoints = (run: Pick<KeystoneRun, "level" | "onTime">): number => Math.max(0, run.onTime ? run.level : run.level - OVERTIME_LEVELS) * POINTS_PER_LEVEL;
/** "+12", or "+12*" for a key finished over its timer. */
export const keyLabel = (run: Pick<KeystoneRun, "level" | "onTime">): string => `+${run.level}${run.onTime ? "" : "*"}`;
const clock = (ms: number) => { const sec = Math.floor(ms / 1000), hours = Math.floor(sec / 3600), rest = `${String(Math.floor(sec / 60) % 60).padStart(hours ? 2 : 1, "0")}:${String(sec % 60).padStart(2, "0")}`; return hours ? `${hours}:${rest}` : rest; };
const better = (a: KeystoneRun, b: KeystoneRun) => keyPoints(b) - keyPoints(a) || b.level - a.level || a.durationMs - b.durationMs || a.endedAt.getTime() - b.endedAt.getTime();

/** Several guildmates report one key: the same dungeon, level and official time ending within a few minutes is one run. */
export function oneRunEach(runs: readonly KeystoneRun[]): KeystoneRun[] {
  const kept: KeystoneRun[] = [];
  for (const run of [...runs].sort((a, b) => a.endedAt.getTime() - b.endedAt.getTime())) {
    const same = kept.find((other) => other.mapId === run.mapId && other.level === run.level && other.durationMs === run.durationMs && Math.abs(other.endedAt.getTime() - run.endedAt.getTime()) < 15 * 60_000);
    if (!same) { kept.push({ ...run, players: [...run.players] }); continue; }
    for (const player of run.players) {
      const known = same.players.find((other) => other.name.toLowerCase() === player.name.toLowerCase());
      if (!known) same.players.push(player);
      else { known.memberId ??= player.memberId; known.className ??= player.className; }
    }
  }
  return kept;
}

/** Pure: the ranking of the characters and the guild's best key of each dungeon. */
export function rankKeystones(input: readonly KeystoneRun[]): Pick<KeystoneBoard, "rows" | "bests" | "runs"> {
  const runs = oneRunEach(input), bests = new Map<number, KeystoneRun>();
  const people = new Map<string, { name: string; className: string | null; best: Map<number, KeystoneRun> }>();
  for (const run of runs) {
    const top = bests.get(run.mapId);
    if (!top || better(run, top) < 0) bests.set(run.mapId, run);
    for (const player of run.players) {
      const key = player.name.toLowerCase(), person = people.get(key) ?? { name: player.name, className: null, best: new Map<number, KeystoneRun>() };
      person.className = player.className ?? person.className;
      const own = person.best.get(run.mapId);
      if (!own || better(run, own) < 0) person.best.set(run.mapId, run);
      people.set(key, person);
    }
  }
  const rows = [...people].map(([key, person]): KeystoneRow => {
    const own = [...person.best.values()].sort(better), top = own[0]!;
    return { key, name: person.name, className: person.className, points: own.reduce((sum, run) => sum + keyPoints(run), 0), dungeons: own.length, best: { level: top.level, onTime: top.onTime, dungeon: top.dungeon } };
  }).sort((a, b) => b.points - a.points || b.best.level - a.best.level || a.name.localeCompare(b.name));
  return { rows, bests: [...bests.values()].sort((a, b) => better(a, b) || a.dungeon.localeCompare(b.dungeon)), runs: runs.length };
}

type Db = Pick<PrismaClient, "dungeonRun"> & Partial<Pick<PrismaClient, "officialSeason">>;

/** A guild's keystone board: this Retail season (or the last twelve weeks), or the current raid week. Only guild characters who were there for most of the run count. */
export async function loadKeystoneBoard(db: Db, guildId: string, period: "season" | "week" = "season", now = new Date()): Promise<KeystoneBoard> {
  const season = period === "season" ? await currentOfficialSeason(db, "retail", now) : null;
  const since = period === "week" ? weekStart(now) : season?.start ?? new Date(now.getTime() - FALLBACK_DAYS * DAY);
  const stored = await db.dungeonRun.findMany({
    where: { guildId, state: "COMPLETED", valid: false, invalidReason: { in: STORED_REASONS }, endedAt: { gte: since, lte: now } },
    select: { id: true, dungeonName: true, endedAt: true, durationSec: true, competitionData: true, players: { select: { character: true, class: true, memberId: true, presentSec: true, inGuild: true } } },
    orderBy: { endedAt: "desc" }, take: MAX_RUNS
  });
  const runs = stored.flatMap((row): KeystoneRun[] => {
    const challenge = readChallenge((row.competitionData as { challenge?: unknown } | null)?.challenge);
    if (!challenge || !row.endedAt || !countsForBoard(challenge)) return [];
    const players = row.players.filter((player) => (player.inGuild || player.memberId) && player.presentSec >= (row.durationSec ?? 0) * PRESENT_SHARE)
      .map((player) => ({ name: player.character, className: player.class, memberId: player.memberId }));
    return players.length ? [{ id: row.id, mapId: challenge.mapId, dungeon: row.dungeonName, level: challenge.level, onTime: challenge.onTime, durationMs: challenge.durationMs, timeLimitSec: challenge.timeLimitSec, endedAt: row.endedAt, players }] : [];
  });
  return { ...rankKeystones(runs), since, season: season?.name ?? null };
}
/** A practice run, or one the game itself says earns nothing, is not on the board. */
const countsForBoard = (challenge: ChallengeEvidence) => !challenge.practiceRun && challenge.eligibleForScore;

const periodText = (board: KeystoneBoard, period: "season" | "week", lang: Lang) => period === "week" ? (lang === "fr" ? "cette semaine" : "this week")
  : board.season ?? (lang === "fr" ? "12 dernières semaines" : "last 12 weeks");
export const keyPointsNote = (lang: Lang) => lang === "fr"
  ? "Points de clé Guilded : la meilleure clé de chaque donjon, 10 points par niveau réussi à temps. Une clé finie hors délai (*) compte deux niveaux de moins. Ce n'est pas la cote Mythique+ du jeu."
  : "Guilded key points: your best key of each dungeon, 10 points a level in time. A key finished over its timer (*) counts two levels lower. This is not the game's Mythic+ rating.";

/** Pure: the ranking as the shared ladder picture. */
export function keystoneCard(board: KeystoneBoard, lang: Lang, period: "season" | "week" = "season", updatedAt = new Date(), timeZone?: string, top = 25): ScoreCard {
  const fr = lang === "fr";
  return {
    eyebrow: "Guilded · Retail", title: fr ? "Mythique+" : "Mythic+",
    subtitle: board.rows.length ? `${plural(lang, board.rows.length, ["character", "characters"], ["personnage", "personnages"])} · ${plural(lang, board.runs, ["key finished", "keys finished"], ["clé terminée", "clés terminées"])}` : (fr ? "En attente de la première clé" : "Waiting for the first key"),
    backdrop: { kind: "board", key: "dungeon-season" }, stats: [], footer: "",
    ladder: {
      meta: ladderMeta(lang, updatedAt, periodText(board, period, lang), timeZone), empty: fr ? "Aucune clé terminée." : "No finished key yet.",
      columns: [{ label: fr ? "Meilleure" : "Best key", width: 90 }, { label: fr ? "Donjons" : "Dungeons", width: 80 }, { label: "Points", width: 70, primary: true }],
      boards: [{ rows: board.rows.slice(0, top).map((row, index) => ({ rank: index + 1, name: row.name, color: classColor(row.className), values: [keyLabel(row.best), String(row.dungeons), String(row.points)] })) }]
    }
  };
}

/** Pure: the board in words. With the picture (`image`), only the leaders and the best key of each dungeon. */
export function keystoneEmbed(board: KeystoneBoard, lang: Lang, period: "season" | "week" = "season", image = false): EmbedBuilder {
  const fr = lang === "fr", name = (text: string) => escapeMarkdown(text).slice(0, 48), words = (run: Pick<KeystoneRun, "level" | "onTime">) => escapeMarkdown(keyLabel(run));
  const embed = new EmbedBuilder().setColor(BRAND.colors.gold).setTitle(fr ? `Mythique+ · ${periodText(board, period, lang)}` : `Mythic+ · ${periodText(board, period, lang)}`).setFooter({ text: keyPointsNote(lang) });
  if (!board.rows.length) return embed.setDescription(fr
    ? "Aucune clé terminée pour l'instant. Termine une clé Mythique+ avec l'addon Guilded et le compagnon ouvert : elle arrive ici."
    : "No finished key yet. Finish a Mythic+ key with the Guilded addon and the companion open, and it lands here.");
  embed.setDescription(board.rows.slice(0, image ? 3 : 10).map((row, index) => `**${index + 1}.** ${name(row.name)} · **${row.points}** · ${words(row.best)} ${name(row.best.dungeon)}`).join("\n"));
  const bests = board.bests.slice(0, 10).map((run) => `**${words(run)}** ${name(run.dungeon)} · ${clock(run.durationMs)} / ${clock(run.timeLimitSec * 1000)}\n${run.players.map((player) => name(player.name)).join(", ")}`);
  let value = "";
  for (const line of bests) { if (value.length + line.length + 1 > 1024) break; value += (value ? "\n" : "") + line; }
  return value ? embed.addFields({ name: fr ? "Meilleure clé de chaque donjon" : "Best key of each dungeon", value }) : embed;
}

/** "+12 · 27:41 / 30:00" for a stored run's line; null when it is not a keystone run. */
export function keystoneLine(competitionData: unknown, lang: Lang): string | null {
  const challenge = readChallenge((competitionData as { challenge?: unknown } | null)?.challenge);
  if (!challenge) return null;
  return `+${challenge.level} · ${clock(challenge.durationMs)} / ${clock(challenge.timeLimitSec * 1000)} · ${challenge.onTime ? (lang === "fr" ? "à temps" : "in time") : (lang === "fr" ? "hors délai" : "over time")}`;
}

/** The board as the public page shows it: a member who hides their profile is on no row and in no group. */
export async function publicKeystones(db: Db, guildId: string, hidden: () => Promise<HiddenIdentity>, now = new Date()): Promise<KeystoneBoard> {
  const [board, away] = await Promise.all([loadKeystoneBoard(db, guildId, "season", now), hidden()]);
  const visible = (name: string) => { const [first, ...realm] = name.split("-"); return !isHiddenPlayer(away, name, "") && !isHiddenPlayer(away, first!, realm.join("-")); };
  return { ...board, rows: board.rows.filter((row) => visible(row.name)), bests: board.bests.map((run) => ({ ...run, players: run.players.filter((player) => visible(player.name)) })) };
}

/** The public page's section: characters' names only as the guild already publishes them (hidden members left out by the caller). */
export function keystoneSection(board: KeystoneBoard, lang: Lang, escape: (text: string) => string): string {
  if (!board.rows.length) return "";
  const t = (en: string, fr: string) => lang === "fr" ? fr : en;
  return `<h2>${t("Mythic+", "Mythique+")} · ${escape(periodText(board, "season", lang))}</h2><div class="table-wrap"><table><thead><tr><th>#</th><th>${t("Character", "Personnage")}</th><th>${t("Best key", "Meilleure clé")}</th><th class="num">${t("Dungeons", "Donjons")}</th><th class="num">Points</th></tr></thead><tbody>`
    + board.rows.slice(0, 10).map((row, index) => `<tr><td>${index + 1}</td><td>${escape(row.name)}</td><td>${keyLabel(row.best)} ${escape(row.best.dungeon)}</td><td class="num">${row.dungeons}</td><td class="num">${row.points}</td></tr>`).join("")
    + `</tbody></table></div><p class="muted">${escape(keyPointsNote(lang))}</p>`;
}
