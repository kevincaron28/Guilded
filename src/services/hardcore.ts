import { ChannelType, EmbedBuilder } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { cardDate, loadCardTimeZone } from "./card-format.js";
import { textlessEmbed } from "./card-only.js";
import { className as classLabel } from "./dungeon-card.js";
import { enqueueDiscordJob } from "./discord-jobs.js";
import { classColor, type ScoreCard } from "./score-card.js";
import { displayCharacterName } from "./character-display.js";
import { plainChannelName, type ChannelLike, type Postable } from "./wow-chat.js";
import { BRAND } from "../brand.js";

// 10.1 Hardcore death cards (ROADMAP S13, Kevin's go 16 Dec 2026). WoW Forever opens Hardcore realms this winter: every death is final,
// so the guild marks it. The member's addon (Modules/Hardcore.lua) records their own Hardcore characters, the time played the game
// reports after /played, and the death (level, zone, the killer from the game's death recap); the companion uploads it (exportHardcore).
//  - a death card in Discord, once per death (claimed through HardcoreCharacter.announcedAt), on by default with an officer off switch
//    and channel (GuildSettings.hardcoreCardsEnabled / hardcoreChannelId, /bg hardcore), re-checked at delivery (route "hardcore");
//  - /leaderboard board:graveyard (the fallen, newest first) and board:survivors (living Hardcore characters, longest alive first).
// Privacy: members turn it off in game (/guilded hardcore off: nothing is uploaded); test members and members who hid their profile
// ("Hide my profile", Member.raceHidden) get no card and stay off both boards. Nothing here reaches a public page.

type Lang = "en" | "fr";

/** A death reported later than this (a companion that was off for days) is kept for the graveyard but gets no card. */
export const DEATH_CARD_MAX_AGE_MS = 3 * 86_400_000;
const MAX_ROWS = 40;
const MIN_EPOCH = 1_000_000_000, MAX_EPOCH = 4_102_444_800;

export interface HardcoreUploadRow {
  character: string; realm: string; firstSeen: Date; lastSeen: Date; className: string | null; level: number | null; played: number | null;
  died: Date | null; diedLevel: number | null; zone: string | null; killer: string | null; late: boolean;
}

const text = (value: unknown, max: number): string | null => typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
const stamp = (value: unknown): Date | null => typeof value === "number" && Number.isSafeInteger(value) && value > MIN_EPOCH && value < MAX_EPOCH ? new Date(value * 1000) : null;
const level = (value: unknown): number | null => typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= 80 ? value : null;

/** The upload's rows, each checked on its own (a malformed row is left out, never the upload). */
export function parseHardcoreUpload(rows: readonly unknown[]): HardcoreUploadRow[] {
  const out: HardcoreUploadRow[] = [];
  for (const raw of rows.slice(0, MAX_ROWS)) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const character = text(row["character"], 40), firstSeen = stamp(row["firstSeen"]);
    if (!character || !firstSeen || /[\s\d]/.test(character)) continue;
    const played = typeof row["played"] === "number" && Number.isSafeInteger(row["played"]) && row["played"] >= 0 && row["played"] < 1_000_000_000 ? row["played"] : null;
    const cls = typeof row["className"] === "string" && /^[A-Z]{3,20}$/.test(row["className"]) ? row["className"] : null;
    const died = stamp(row["died"]);
    out.push({
      character, realm: text(row["realm"], 60) ?? "", firstSeen, lastSeen: stamp(row["lastSeen"]) ?? firstSeen, className: cls, level: level(row["level"]), played,
      died, diedLevel: died ? level(row["diedLevel"]) : null, zone: died ? text(row["zone"], 60) : null, killer: died ? text(row["killer"], 60) : null,
      late: !!died && row["late"] === true
    });
  }
  return out;
}

type ApplyDb = Pick<PrismaClient, "hardcoreCharacter" | "guildSettings" | "member" | "discordJob">;

/**
 * Stores a signed-in member's Hardcore characters (their own upload) and queues a death card for each death new to the bot.
 * A death is never undone, and a dead character's level and time played no longer change. Returns how many cards were queued.
 */
export async function applyHardcoreUpload(db: ApplyDb, guildId: string, memberId: string, rows: readonly HardcoreUploadRow[], now = new Date()): Promise<number> {
  let queued = 0;
  for (const row of rows) {
    const where = { guildId_memberId_name_realm: { guildId, memberId, name: row.character, realm: row.realm } };
    const known = await db.hardcoreCharacter.findUnique({ where, select: { id: true, diedAt: true, firstSeenAt: true } });
    const alive = { className: row.className, level: row.level, playedSec: row.played };
    const death = row.died ? { diedAt: row.died, diedLevel: row.diedLevel ?? row.level, zone: row.zone, killer: row.killer, lateDeath: row.late } : {};
    if (!known) {
      const created = await db.hardcoreCharacter.create({ data: { guildId, memberId, name: row.character, realm: row.realm, firstSeenAt: row.firstSeen, lastSeenAt: row.lastSeen, ...alive, ...death }, select: { id: true } });
      if (row.died && await queueHardcoreDeathCard(db, guildId, created.id, now)) queued++;
      continue;
    }
    if (known.diedAt) {
      // Already dead: only a killer the first upload did not have yet (the recap is read a moment after the death) is added.
      if (row.died && row.killer) await db.hardcoreCharacter.updateMany({ where: { id: known.id, killer: null }, data: { killer: row.killer } });
      continue;
    }
    await db.hardcoreCharacter.update({ where: { id: known.id }, data: {
      lastSeenAt: row.lastSeen, ...(row.firstSeen < known.firstSeenAt ? { firstSeenAt: row.firstSeen } : {}),
      ...(row.className ? { className: row.className } : {}), ...(row.level !== null ? { level: row.level } : {}), ...(row.played !== null ? { playedSec: row.played } : {}),
      ...death
    } });
    if (row.died && await queueHardcoreDeathCard(db, guildId, known.id, now)) queued++;
  }
  return queued;
}

/** "3d 4h", "5h 12m", "48m": a Hardcore character's time alive. */
export function formatAlive(seconds: number, lang: Lang = "en"): string {
  const s = Math.max(0, Math.floor(seconds));
  const days = Math.floor(s / 86_400), hours = Math.floor((s % 86_400) / 3600), minutes = Math.floor((s % 3600) / 60);
  const d = lang === "fr" ? "j" : "d";
  if (days) return `${days}${d} ${hours}h`;
  if (hours) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

/** The time a character was (or has been) alive: its time played when the game reported it, else null. */
const aliveSeconds = (row: { playedSec: number | null }) => row.playedSec ?? null;

export interface DeathCardInput { member: string; character: string; className: string | null; level: number | null; zone: string | null; killer: string | null; diedAt: Date; playedSec: number | null; firstSeenAt: Date; late: boolean; fallenBefore: number }

/** The death card: who fell, at which level, where, to what, and how long they lasted. */
export function hardcoreDeathCard(input: DeathCardInput, lang: Lang = "en", timeZone?: string): ScoreCard {
  const t = (en: string, fr: string) => lang === "fr" ? fr : en;
  const cls = classLabel(input.className ?? undefined, lang);
  const alive = aliveSeconds(input);
  return {
    eyebrow: t("Guilded · Hardcore · Fallen", "Guilded · Hardcore · Tombé"),
    title: displayCharacterName(input.character),
    subtitle: [cls ? `${t("Level", "Niveau")} ${input.level ?? "?"} ${cls}` : `${t("Level", "Niveau")} ${input.level ?? "?"}`, input.member !== input.character ? input.member : ""].filter(Boolean).join(" · "),
    stats: [
      { label: t("Level", "Niveau"), value: input.level ? String(input.level) : "?", accent: "gold" },
      { label: t("Time alive", "Temps en vie"), value: alive !== null ? formatAlive(alive, lang) : "?" },
      { label: t("Fell in", "Tombé à"), value: input.zone ?? "?" }
    ],
    rowsLabel: t("The end", "La fin"),
    rows: [
      ...(input.killer ? [{ name: t("Killed by", "Tué par"), sub: input.killer, color: "#ff5a4f" }] : []),
      { name: t("Died", "Mort"), sub: input.late ? t(`Noticed ${cardDate(input.diedAt, lang, timeZone)}`, `Constaté le ${cardDate(input.diedAt, lang, timeZone)}`) : cardDate(input.diedAt, lang, timeZone), color: classColor(input.className) },
      { name: t("Graveyard", "Cimetière"), sub: t(`Fallen #${input.fallenBefore + 1} of the guild`, `${input.fallenBefore + 1}e tombé de la guilde`), color: "#9aa5b1" }
    ],
    backdrop: { kind: "board", key: "hardcore-death", fallbackKey: "world-pvp" },
    footer: t("Hardcore: one life · Recorded by the member's own addon · /leaderboard board:graveyard · guildedwow.com", "Hardcore : une seule vie · Enregistré par l'addon du membre · /leaderboard board:graveyard · guildedwow.com")
  };
}

/** The chat line above the card. */
export function deathLine(input: { character: string; level: number | null; killer: string | null; zone: string | null }, lang: Lang): string {
  const name = displayCharacterName(input.character);
  const lvl = input.level ? (lang === "fr" ? ` (niveau ${input.level})` : ` (level ${input.level})`) : "";
  if (lang === "fr") return `🪦 **${name}**${lvl} est tombé${input.killer ? `, tué par ${input.killer}` : ""}${input.zone ? ` à ${input.zone}` : ""}. Une seule vie. Repose en paix.`;
  return `🪦 **${name}**${lvl} has fallen${input.killer ? `, killed by ${input.killer}` : ""}${input.zone ? ` in ${input.zone}` : ""}. One life. Rest in peace.`;
}

/**
 * Queues the death card for one stored death, once (claimed through announcedAt). No card when the officers turned it off, for a test
 * member or one who hid their profile, for a member no longer active, or for a death older than DEATH_CARD_MAX_AGE_MS.
 */
export async function queueHardcoreDeathCard(db: ApplyDb, guildId: string, characterId: string, now = new Date()): Promise<boolean> {
  const settings = await db.guildSettings.findUnique({ where: { guildId }, select: { hardcoreCardsEnabled: true, language: true } });
  if (settings?.hardcoreCardsEnabled === false) return false;
  const row = await db.hardcoreCharacter.findFirst({ where: { id: characterId, guildId, announcedAt: null, diedAt: { not: null } } });
  if (!row?.diedAt || now.getTime() - row.diedAt.getTime() > DEATH_CARD_MAX_AGE_MS) return false;
  const member = await db.member.findFirst({ where: { id: row.memberId, guildId, status: "ACTIVE", isTest: false, raceHidden: false }, select: { displayName: true } });
  if (!member) return false;
  const claim = await db.hardcoreCharacter.updateMany({ where: { id: row.id, announcedAt: null }, data: { announcedAt: now } });
  if (claim.count !== 1) return false;
  const lang: Lang = settings?.language === "fr" ? "fr" : "en";
  // Counted like the graveyard board: test members and members who hid their profile are not in it (17 Dec 2026 review).
  const fallenBefore = await db.hardcoreCharacter.count({ where: { guildId, diedAt: { lt: row.diedAt }, id: { not: row.id }, member: visible } });
  const input: DeathCardInput = { member: member.displayName, character: row.name, className: row.className, level: row.diedLevel ?? row.level, zone: row.zone, killer: row.killer,
    diedAt: row.diedAt, playedSec: row.playedSec, firstSeenAt: row.firstSeenAt, late: row.lateDeath, fallenBefore };
  const card = hardcoreDeathCard(input, lang, await loadCardTimeZone(db, guildId));
  const content = deathLine(input, lang);
  try {
    await enqueueDiscordJob(db, guildId, `hardcore-death:${row.id}`, "MESSAGE", {
      route: "hardcore", channelId: "",
      message: { content, embeds: [{ title: `🪦 ${displayCharacterName(row.name)}`.slice(0, 250), description: [card.subtitle, ...card.stats.map((stat) => `${stat.label}: ${stat.value}`)].filter(Boolean).join("\n").slice(0, 3800), footer: { text: card.footer } }] },
      card: JSON.parse(JSON.stringify(card)),
      cardOnly: { content, embeds: [textlessEmbed(0x4a4a4a)] }
    });
  } catch (error) {
    // Not queued: the claim is given back so the next upload tries again.
    await db.hardcoreCharacter.updateMany({ where: { id: row.id, announcedAt: now }, data: { announcedAt: null } }).catch(() => undefined);
    throw error;
  }
  return true;
}

/** Channel names that read as the Hardcore channel (emoji, separators and accents ignored), best first. */
export const HARDCORE_CHANNEL_NAMES = ["hardcore", "hardcore-deaths", "hardcore-chat", "graveyard", "cimetiere", "deaths", "morts"] as const;

/** Text channels named like a Hardcore channel, best first. */
export function findHardcoreChannelIds(channels: Iterable<ChannelLike>): string[] {
  const found: { id: string; score: number }[] = [];
  for (const channel of channels) {
    if (channel.type !== ChannelType.GuildText) continue;
    const index = (HARDCORE_CHANNEL_NAMES as readonly string[]).indexOf(plainChannelName(channel.name));
    if (index >= 0) found.push({ id: channel.id, score: index });
  }
  return found.sort((a, b) => a.score - b.score).map((channel) => channel.id);
}

/**
 * Where a death card goes now, or null (switched off, or nowhere to post): the channel an officer chose, else a channel named like a
 * Hardcore channel, else the achievement channel, else the notification channel. With an empty channel list (no cache) choices are trusted.
 */
export async function hardcoreChannel(db: Pick<PrismaClient, "guildSettings">, guildId: string, channels: Iterable<ChannelLike> = [], postable: Postable = async () => true): Promise<string | null> {
  const settings = await db.guildSettings.findUnique({ where: { guildId }, select: { hardcoreCardsEnabled: true, hardcoreChannelId: true, achievementChannelId: true, notifyChannelId: true } });
  if (!settings || settings.hardcoreCardsEnabled === false) return null;
  const all = [...channels];
  const exists = (id: string | null | undefined): id is string => !!id && (!all.length || all.some((channel) => channel.id === id));
  const candidates: string[] = [];
  if (exists(settings.hardcoreChannelId)) candidates.push(settings.hardcoreChannelId);
  candidates.push(...findHardcoreChannelIds(all));
  if (exists(settings.achievementChannelId)) candidates.push(settings.achievementChannelId);
  if (exists(settings.notifyChannelId)) candidates.push(settings.notifyChannelId);
  for (const id of new Set(candidates)) if (await postable(id)) return id;
  return null;
}

export interface HardcoreBoardRow { name: string; member: string; className: string | null; level: number | null; playedSec: number | null; firstSeenAt: Date; diedAt: Date | null; zone: string | null; killer: string | null }

type BoardDb = Pick<PrismaClient, "hardcoreCharacter">;
const visible = { status: "ACTIVE" as const, isTest: false, raceHidden: false };
const boardSelect = { name: true, className: true, level: true, diedLevel: true, playedSec: true, firstSeenAt: true, diedAt: true, zone: true, killer: true, member: { select: { displayName: true } } } as const;

/** The guild graveyard: the fallen, newest first. */
export async function loadGraveyard(db: BoardDb, guildId: string, take = 15): Promise<{ rows: HardcoreBoardRow[]; total: number }> {
  const where = { guildId, diedAt: { not: null }, member: visible };
  const [rows, total] = await Promise.all([
    db.hardcoreCharacter.findMany({ where, select: boardSelect, orderBy: { diedAt: "desc" }, take }),
    db.hardcoreCharacter.count({ where })
  ]);
  return { total, rows: rows.map((row) => ({ name: row.name, member: row.member.displayName, className: row.className, level: row.diedLevel ?? row.level, playedSec: row.playedSec, firstSeenAt: row.firstSeenAt, diedAt: row.diedAt, zone: row.zone, killer: row.killer })) };
}

/**
 * The longest-alive board: living Hardcore characters, by time played (as the game last reported it), then level, then the earliest seen.
 * A character seen by no upload for 30 days is left out: it may have been deleted or left the realm.
 */
export async function loadSurvivors(db: BoardDb, guildId: string, now = new Date(), take = 15): Promise<{ rows: HardcoreBoardRow[]; total: number }> {
  const where = { guildId, diedAt: null, lastSeenAt: { gte: new Date(now.getTime() - 30 * 86_400_000) }, member: visible };
  const rows = await db.hardcoreCharacter.findMany({ where, select: boardSelect, take: 500 });
  const sorted = rows.sort((a, b) => (b.playedSec ?? -1) - (a.playedSec ?? -1) || (b.level ?? 0) - (a.level ?? 0) || a.firstSeenAt.getTime() - b.firstSeenAt.getTime());
  return { total: rows.length, rows: sorted.slice(0, take).map((row) => ({ name: row.name, member: row.member.displayName, className: row.className, level: row.level, playedSec: row.playedSec, firstSeenAt: row.firstSeenAt, diedAt: null, zone: null, killer: null })) };
}

const NEEDS = { en: "Needs Guilded 10.1 in game on a WoW Forever Hardcore realm.", fr: "Il faut Guilded 10.1 en jeu sur un royaume Hardcore de WoW Forever." };

export function graveyardEmbed(board: { rows: HardcoreBoardRow[]; total: number }, lang: Lang, timeZone?: string): EmbedBuilder {
  const fr = lang === "fr";
  const embed = new EmbedBuilder().setColor(BRAND.colors.muted).setTitle(fr ? "🪦 Cimetière Hardcore" : "🪦 Hardcore graveyard");
  if (!board.rows.length) return embed.setDescription(fr ? `Personne n'est encore tombé. ${NEEDS.fr}` : `No one has fallen yet. ${NEEDS.en}`);
  const lines = board.rows.map((row) => {
    const cls = classLabel(row.className ?? undefined, lang);
    const alive = row.playedSec !== null ? ` · ${formatAlive(row.playedSec, lang)}` : "";
    const how = [row.killer ? (fr ? `tué par ${row.killer}` : `killed by ${row.killer}`) : "", row.zone ?? ""].filter(Boolean).join(fr ? " à " : " in ");
    return `**${displayCharacterName(row.name)}**${cls ? ` (${cls} ${row.level ?? "?"})` : ` (${row.level ?? "?"})`}${how ? `: ${how}` : ""}${alive} · ${cardDate(row.diedAt!, lang, timeZone)}`;
  });
  return embed.setDescription(lines.join("\n").slice(0, 4000))
    .setFooter({ text: fr ? `${board.total} tombé(s) · le plus récent en premier` : `${board.total} fallen · newest first` });
}

export function survivorsEmbed(board: { rows: HardcoreBoardRow[]; total: number }, lang: Lang): EmbedBuilder {
  const fr = lang === "fr";
  const embed = new EmbedBuilder().setColor(0xd4af37).setTitle(fr ? "🛡️ Hardcore : les plus longtemps en vie" : "🛡️ Hardcore: longest alive");
  if (!board.rows.length) return embed.setDescription(fr ? `Aucun personnage Hardcore en vie pour l'instant. ${NEEDS.fr}` : `No living Hardcore character yet. ${NEEDS.en}`);
  const medals = ["🥇", "🥈", "🥉"];
  const lines = board.rows.map((row, index) => {
    const cls = classLabel(row.className ?? undefined, lang);
    const alive = row.playedSec !== null ? formatAlive(row.playedSec, lang) : (fr ? "temps inconnu" : "time unknown");
    return `${medals[index] ?? `**${index + 1}.**`} **${displayCharacterName(row.name)}**${cls ? ` (${cls} ${row.level ?? "?"})` : ` (${row.level ?? "?"})`}: ${alive}`;
  });
  return embed.setDescription(lines.join("\n").slice(0, 4000))
    .setFooter({ text: fr ? "Temps de jeu tel que le jeu l'a donné (tape /played en jeu pour le mettre à jour)" : "Time played as the game last reported it (type /played in game to update it)" });
}
