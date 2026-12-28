import { plural } from "./card-plural.js";
import { textlessEmbed } from "./card-only.js";
import { EmbedBuilder } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { Lang } from "../i18n.js";
import { dateAfter, dayStart, participationDay } from "./participation-rules.js";
import { dayGain } from "./race-board.js";
import { editionLevelCap } from "./edition-facts.js";
import { guildEdition } from "./game-edition.js";
import { dungeonDisplayName } from "./dungeon-card.js";
import { highlightText, type HighlightKind } from "./dungeon-records.js";
import { classColor, type ScoreCard } from "./score-card.js";
import { localClassName } from "./character-display.js";
import { displayCharacterName, loadFullNameBook } from "./character-display.js";
import { enqueueDiscordJob } from "./discord-jobs.js";
import type { DungeonScene } from "./dungeon-art.js";
import { worldPvpWeekLine, type WorldPvpWeekLine } from "./world-pvp.js";
import { pvpSub } from "./world-pvp-sub.js";

// 9.1 daily recap (docs/plans/RECORDS_AND_RECAPS.md): one card per server day, posted after midnight in the server's
// timezone for the day that ended, only when something happened. On by default (rule 5), officers switch it off; it posts to
// the weekly-report channel, else the notify channel, and never before one exists.

export interface RecapLeveler { name: string; className: string; gain: number; level: number }
export interface RecapHighlight { kind: HighlightKind; label?: string; valueSec?: number; previousSec?: number; dungeonName: string; instanceId?: number }
export interface DailyRecap {
  day: string;
  /** The guild's WoW version (WoW Forever when absent): the level its race runs to. */
  edition?: string;
  race: { gained: number; top: RecapLeveler[]; new60: { name: string; className: string }[] } | null;
  dungeons: { clears: number; dungeons: number; mostRuns: { name: string; runs: number } | null; highlights: RecapHighlight[] } | null;
  pvp: { duels: number; topDueler: { name: string; wins: number } | null; bgPlayed: number; bgWon: number } | null;
  // 9.4: the guild's open-world PvP this raid week so far. A line on a recap that has other content; it never makes a quiet day worth a post.
  worldPvp?: WorldPvpWeekLine | null;
}

type RecapDb = Pick<PrismaClient, "levelRaceEntry" | "raceHallEntry" | "dungeonRun" | "dungeonHighlight" | "duelResult" | "battlegroundReport">
  & Partial<Pick<PrismaClient, "character" | "unclaimedCharacter" | "guildRosterEntry" | "worldPvpWeek" | "guildSettings" | "officialSeason">>;

/** The server day that ended most recently before `now` (yesterday, in the server's timezone). */
export function recapDay(now: Date, timezone: string): string { return dateAfter(participationDay(now, timezone), -1); }

export function recapIsEmpty(recap: DailyRecap): boolean { return !recap.race && !recap.dungeons && !recap.pvp; }

const GUILD_PLAYER = { OR: [{ memberId: { not: null } }, { inGuild: true }] };

/** What the guild did during the server day `day` (YYYY-MM-DD). Sections with nothing in them are null. */
export async function dailyRecap(db: RecapDb, guildId: string, day: string, timezone: string, options: { race?: boolean } = {}): Promise<DailyRecap> {
  const edition = await guildEdition(db, guildId);
  const from = dayStart(day, timezone), to = dayStart(dateAfter(day, 1), timezone), window = { gte: from, lt: to };
  const [entries, sixties, runs, highlights, duels, bgs] = await Promise.all([
    options.race === false ? Promise.resolve([]) : db.levelRaceEntry.findMany({ where: { guildId, OR: [{ dayStartedAt: from }, { lastDayStartedAt: from }] },
      select: { name: true, className: true, level: true, dayStartLevel: true, dayStartedAt: true, lastDayGain: true, lastDayStartedAt: true } }),
    options.race === false ? Promise.resolve([]) : db.raceHallEntry.findMany({ where: { guildId, reachedAt: window, removed: false, backfilled: false }, select: { name: true, className: true }, orderBy: { order: "asc" } }),
    db.dungeonRun.findMany({ where: { guildId, valid: true, state: "COMPLETED", durationSec: { not: null }, endedAt: window, NOT: { runRef: { startsWith: "SIM-" } }, players: { some: GUILD_PLAYER } },
      select: { instanceId: true, players: { where: GUILD_PLAYER, select: { memberId: true, character: true, member: { select: { displayName: true } } } } }, take: 2000 }),
    db.dungeonHighlight.findMany({ where: { guildId, createdAt: window }, select: { kind: true, label: true, valueSec: true, previousSec: true, dungeonName: true, instanceId: true }, orderBy: { createdAt: "asc" }, take: 30 }),
    db.duelResult.findMany({ where: { guildId, counted: true, archived: false, endedAt: window }, select: { winnerId: true, winnerCharacter: true }, take: 2000 }),
    db.battlegroundReport.findMany({ where: { guildId, endedAt: window, status: { notIn: ["WITHDRAWN", "CONFLICT"] }, member: { status: "ACTIVE", battlegroundConsent: { guildStats: true } } },
      select: { outcome: true }, take: 2000 })
  ]);

  const levelers = entries.map(entry => ({ name: entry.name, className: entry.className, level: entry.level, gain: dayGain(entry, from) })).filter(row => row.gain > 0)
    .sort((a, b) => b.gain - a.gain || b.level - a.level || a.name.localeCompare(b.name));
  const race = levelers.length || sixties.length ? { gained: levelers.reduce((sum, row) => sum + row.gain, 0), top: levelers.slice(0, 5), new60: sixties } : null;

  let dungeons: DailyRecap["dungeons"] = null;
  if (runs.length || highlights.length) {
    const perMember = new Map<string, { name: string; runs: number }>();
    for (const run of runs) for (const id of new Set(run.players.flatMap(player => player.memberId ? [player.memberId] : []))) {
      const player = run.players.find(row => row.memberId === id)!;
      // The character who ran (its full name below), not the member's Discord name.
      const row = perMember.get(id) ?? { name: player.character || player.member?.displayName || "?", runs: 0 };
      row.runs++; perMember.set(id, row);
    }
    const best = [...perMember.values()].sort((a, b) => b.runs - a.runs || a.name.localeCompare(b.name))[0];
    dungeons = { clears: runs.length, dungeons: new Set(runs.map(run => run.instanceId)).size, mostRuns: best && best.runs >= 2 ? best : null,
      highlights: highlights.map(row => ({ kind: row.kind as HighlightKind, dungeonName: row.dungeonName, ...(row.instanceId ? { instanceId: row.instanceId } : {}),
        ...(row.label ? { label: row.label } : {}), ...(row.valueSec !== null ? { valueSec: row.valueSec } : {}), ...(row.previousSec !== null ? { previousSec: row.previousSec } : {}) })) };
  }

  let pvp: DailyRecap["pvp"] = null;
  if (duels.length || bgs.length) {
    const wins = new Map<string, { name: string; wins: number }>();
    for (const duel of duels) { const row = wins.get(duel.winnerId) ?? { name: duel.winnerCharacter, wins: 0 }; row.wins++; wins.set(duel.winnerId, row); }
    const top = [...wins.values()].sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name))[0] ?? null;
    pvp = { duels: duels.length, topDueler: top, bgPlayed: bgs.length, bgWon: bgs.filter(row => row.outcome === "win").length };
  }

  // Full "First Last" names where only a first name is stored.
  if ((race || dungeons?.mostRuns) && db.character) {
    const book = await loadFullNameBook(db, guildId, dungeons?.mostRuns ? [dungeons.mostRuns.name] : []).catch(() => null);
    if (book) for (const row of [...(race?.top ?? []), ...(race?.new60 ?? []), ...(dungeons?.mostRuns ? [dungeons.mostRuns] : [])]) row.name = displayCharacterName(row.name, book);
  }
  const worldPvp = db.worldPvpWeek && (race || dungeons || pvp) ? await worldPvpWeekLine(db as never, guildId, edition, new Date(to.getTime() - 1)) : null;
  return { day, ...(edition === "forever" ? {} : { edition }), race, dungeons, pvp, ...(worldPvp ? { worldPvp } : {}) };
}

function dayLabel(day: string, lang: Lang): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Intl.DateTimeFormat(lang === "fr" ? "fr-CA" : "en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y!, m! - 1, d!)));
}
// The painted scene changes with the day (dungeon-art.ts scenes, never game art).
const RECAP_SCENES: DungeonScene[] = ["stratholme", "scarlet", "blackrock", "forest", "dalaran", "wailing", "sunken", "shadowfang", "uldaman", "zulfarrak"];
const RECAP_TIMES = ["dawn", "day", "night"];
const seedOf = (text: string) => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.codePointAt(0)!, 16777619); return h >>> 0; };

/** The recap card: painted fortress scene, a stats strip and one frosted panel per section (recap layout in score-card.ts). */
export function dailyRecapCard(recap: DailyRecap, lang: Lang, guildName: string): ScoreCard {
  const fr = lang === "fr", cap = editionLevelCap(recap.edition), t = (en: string, french: string) => fr ? french : en;
  const dungeonOf = (item: RecapHighlight) => dungeonDisplayName({ dungeonName: item.dungeonName, instanceId: item.instanceId }, lang);
  const stats: ScoreCard["stats"] = [];
  if (recap.race) stats.push({ label: t("Levels gained", "Niveaux gagnés"), value: String(recap.race.gained), accent: "gold" });
  if (recap.race?.new60.length) stats.push({ label: t(`New level ${cap}s`, `Nouveaux ${cap}`), value: String(recap.race.new60.length), accent: "gold" });
  if (recap.dungeons) stats.push({ label: t("Dungeon clears", "Donjons terminés"), value: String(recap.dungeons.clears), accent: "green" });
  if (recap.pvp?.duels) stats.push({ label: t("Duels", "Duels"), value: String(recap.pvp.duels), accent: "red" });
  // A figure on the strip is not repeated in a panel: the duel count and the battleground score each appear once.
  const bgInStrip = Boolean(recap.pvp?.bgPlayed) && stats.length < 4;
  if (recap.pvp?.bgPlayed && bgInStrip) stats.push({ label: t("Battlegrounds won", "Champs de bataille gagnés"), value: `${recap.pvp.bgWon}/${recap.pvp.bgPlayed}`, accent: "red" });

  const sections: NonNullable<ScoreCard["recap"]>["sections"] = [];
  if (recap.race) sections.push({ title: t(`Race to ${cap} · levels`, `Course au ${cap} · niveaux`), rows: [
    ...recap.race.new60.slice(0, 3).map(row => ({ name: row.name, color: classColor(row.className), sub: localClassName(row.className, lang), right: `${cap} ★`, rightTone: "gold" as const })),
    ...recap.race.top.slice(0, 5 - Math.min(3, recap.race.new60.length)).map(row => ({ name: row.name, color: classColor(row.className), sub: `${localClassName(row.className, lang)} · ${t("level", "niveau")} ${row.level}`, right: `+${row.gain}`, rightTone: "green" as const }))
  ] });
  if (recap.dungeons) {
    const order: HighlightKind[] = ["clear", "quick", "boss", "first", "deathless", "guild5"];
    const items = [...recap.dungeons.highlights].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
    sections.push({ title: t("Dungeons · records", "Donjons · records"), rows: [
      ...items.slice(0, recap.dungeons.mostRuns ? 4 : 5).map(item => ({ name: plainHighlight(item, lang), sub: dungeonOf(item), right: item.valueSec !== undefined && (item.kind === "clear" || item.kind === "quick" || item.kind === "boss") ? clock(item.valueSec) : undefined, rightTone: "gold" as const })),
      ...(recap.dungeons.mostRuns ? [{ name: recap.dungeons.mostRuns.name, sub: t("Most runs today", "Le plus de donjons aujourd'hui"), right: `×${recap.dungeons.mostRuns.runs}`, rightTone: "green" as const }] : []),
      ...(!items.length && !recap.dungeons.mostRuns ? [{ name: plural(lang, recap.dungeons.dungeons, ["different dungeon", "different dungeons"], ["donjon différent", "donjons différents"]) }] : [])
    ] });
  }
  const pvpRows = [
    ...(recap.pvp?.topDueler ? [{ name: recap.pvp.topDueler.name, sub: t("Most duel wins", "Le plus de duels gagnés"), right: `×${recap.pvp.topDueler.wins}`, rightTone: "red" as const }] : []),
    ...(recap.pvp?.bgPlayed && !bgInStrip ? [{ name: t(`${recap.pvp.bgWon}/${recap.pvp.bgPlayed} won`, `${recap.pvp.bgWon}/${recap.pvp.bgPlayed} gagnés`), sub: t("Battlegrounds", "Champs de bataille") }] : [])
  ];
  if (recap.worldPvp) pvpRows.push({ name: t("World PvP · 7 days", "PvP monde ouvert · 7 j"), sub: pvpSub(recap.worldPvp, t), right: String(recap.worldPvp.kills), rightTone: "red" as const } as never);
  if (pvpRows.length) sections.push({ title: t("PvP", "PvP"), rows: pvpRows });

  return {
    eyebrow: t("Guilded · Daily recap", "Guilded · Bilan du jour"),
    title: guildName,
    subtitle: dayLabel(recap.day, lang),
    stats: stats.slice(0, 4),
    footer: "", moreLabel: t("more", "autres"),
    // 9.3: one of three approved paintings (recap/dawn, day, night), chosen by the day's seed like the scenes below; without a file the painted scene is drawn.
    backdrop: { kind: "recap", key: RECAP_TIMES[seedOf(recap.day) % RECAP_TIMES.length]! },
    recap: { theme: { a: "#1e1236", b: "#6a4aa8", motif: "keep", seed: seedOf(recap.day), scene: RECAP_SCENES[seedOf(recap.day) % RECAP_SCENES.length]! }, sections: sections.slice(0, 3) }
  };
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
/** A highlight's text for the card (no markdown, no emoji: the card font draws neither). */
function plainHighlight(item: RecapHighlight, lang: Lang): string {
  const fr = lang === "fr";
  switch (item.kind) {
    case "clear": return fr ? "Record de guilde" : "Guild record";
    case "quick": return fr ? "Record de run rapide" : "Quick run record";
    case "boss": return item.label ?? (fr ? "Record de boss" : "Boss record");
    case "first": return fr ? "Premier parcours" : "First guild clear";
    case "deathless": return fr ? "Sans mort" : "Flawless clear";
    case "guild5": return fr ? "Groupe 100 % guilde" : "All-guild party";
  }
}

/** The text that goes with the card: the same facts, readable without the image. */
export function dailyRecapEmbed(recap: DailyRecap, lang: Lang): EmbedBuilder {
  const fr = lang === "fr", cap = editionLevelCap(recap.edition);
  const lines: string[] = [];
  if (recap.race) {
    lines.push(`📈 **${fr ? `Course au ${cap}` : `Race to ${cap}`}** · ${plural(lang, recap.race.gained, ["level gained", "levels gained"], ["niveau gagné", "niveaux gagnés"])}`);
    if (recap.race.new60.length) lines.push(`⭐ ${fr ? `Nouveaux ${cap}` : `New level ${cap}s`}: ${recap.race.new60.slice(0, 10).map(row => row.name).join(", ")}${recap.race.new60.length > 10 ? ` +${recap.race.new60.length - 10}` : ""}`);
    if (recap.race.top[0]) lines.push(`🥇 ${fr ? "Le plus de niveaux" : "Most levels"}: ${recap.race.top.slice(0, 3).map(row => `${row.name} (+${row.gain})`).join(", ")}`);
  }
  if (recap.dungeons) {
    lines.push(`🏰 **${fr ? "Donjons" : "Dungeons"}** · ${plural(lang, recap.dungeons.clears, ["clear", "clears"], ["parcours", "parcours"])}, ${plural(lang, recap.dungeons.dungeons, ["dungeon", "dungeons"], ["donjon", "donjons"])}`);
    for (const item of recap.dungeons.highlights.slice(0, 8)) lines.push(highlightText(item, lang, true));
    if (recap.dungeons.mostRuns) lines.push(`🔁 ${fr ? "Le plus de donjons" : "Most runs"}: ${recap.dungeons.mostRuns.name} (×${recap.dungeons.mostRuns.runs})`);
  }
  if (recap.pvp) {
    const parts = [recap.pvp.duels ? plural(lang, recap.pvp.duels, ["duel", "duels"], ["duel", "duels"]) : "", recap.pvp.bgPlayed ? `${recap.pvp.bgWon}/${recap.pvp.bgPlayed} ${fr ? "champs de bataille gagnés" : "battlegrounds won"}` : ""].filter(Boolean);
    lines.push(`⚔️ **${fr ? "PvP" : "PvP"}** · ${parts.join(" · ")}`);
    if (recap.pvp.topDueler) lines.push(`🤺 ${fr ? "Le plus de duels gagnés" : "Most duel wins"}: ${recap.pvp.topDueler.name} (×${recap.pvp.topDueler.wins})`);
  }
  if (recap.worldPvp) lines.push(`🗡️ **${fr ? "PvP en monde ouvert cette semaine" : "World PvP this week"}** · ${recap.worldPvp.kills} ${fr ? "victoires" : "kills"}${recap.worldPvp.deaths ? ` · ${recap.worldPvp.deaths} ${fr ? "morts" : "deaths"}` : ""} · ${recap.worldPvp.defends} ${fr ? "défenses" : "defends"} · ${recap.worldPvp.helped} ${fr ? "appels répondus" : "calls answered"}`);
  return new EmbedBuilder().setColor(0xd4af37).setTitle(`${fr ? "🗓️ Bilan du" : "🗓️ Recap for"} ${dayLabel(recap.day, lang)}`.slice(0, 256))
    .setDescription(lines.join("\n").slice(0, 3800));
}

type DeliveryDb = RecapDb & Pick<PrismaClient, "guildSettings" | "$transaction">;

/**
 * Hourly: for every server with the recap on and a channel, once the server's day has rolled over, queue the card for the day
 * that ended (or nothing on a quiet day) and remember the day. The day is claimed in the same transaction as the job, so two
 * ticks cannot post it twice. Returns how many recaps were queued.
 */
export async function queueDailyRecaps(db: DeliveryDb, now = new Date(), options: { scope?: Record<string, unknown>; onError?: (error: unknown) => void } = {}): Promise<number> {
  const onError = options.onError ?? (() => undefined);
  const guilds = await db.guildSettings.findMany({ where: { ...options.scope, dailyRecapEnabled: true, OR: [{ weeklyReportChannelId: { not: null } }, { notifyChannelId: { not: null } }] },
    select: { guildId: true, timezone: true, language: true, dailyRecapLastDay: true, raceBoardEnabled: true, guild: { select: { name: true } } }, take: 500 });
  let queued = 0;
  for (const settings of guilds) {
    try {
      const day = recapDay(now, settings.timezone);
      if (settings.dailyRecapLastDay && settings.dailyRecapLastDay >= day) continue;
      const recap = await dailyRecap(db, settings.guildId, day, settings.timezone, { race: settings.raceBoardEnabled });
      const lang: Lang = settings.language === "fr" ? "fr" : "en";
      const done = await db.$transaction(async tx => {
        const claim = await tx.guildSettings.updateMany({ where: { guildId: settings.guildId, dailyRecapEnabled: true, OR: [{ dailyRecapLastDay: null }, { dailyRecapLastDay: { lt: day } }] }, data: { dailyRecapLastDay: day } });
        if (!claim.count || recapIsEmpty(recap)) return false;
        const card = dailyRecapCard(recap, lang, settings.guild.name);
        await enqueueDiscordJob(tx, settings.guildId, `daily-recap:${day}`, "MESSAGE", { route: "wowWeekly",
          message: JSON.parse(JSON.stringify({ embeds: [dailyRecapEmbed(recap, lang).toJSON()] })), card: JSON.parse(JSON.stringify(card)), cardOnly: { embeds: [textlessEmbed(0xd4af37)] } });
        return true;
      });
      if (done) queued++;
    } catch (error) { onError(error); }
  }
  return queued;
}
