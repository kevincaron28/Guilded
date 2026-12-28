import { updateProfessionDirectory } from "./profession-directory.js";
import { EmbedBuilder, type Guild as DiscordGuild } from "discord.js";
import { prisma } from "../database.js";
import { gradeBeforePost } from "./role-grades.js";
import { fillKnownGuilds } from "./card-known-guilds.js";
import { armoryClientFromEnv, type ArmoryClient } from "./blizzard-armory.js";

/** One Battle.net client for the run cards' guild lookups (null without credentials). */
let cardArmory: ArmoryClient | null | undefined;
async function armoryForCards(): Promise<ArmoryClient | null> {
  if (cardArmory === undefined) {
    const { config } = await import("../config.js");
    cardArmory = armoryClientFromEnv({ BATTLENET_CLIENT_ID: config.BATTLENET_CLIENT_ID, BATTLENET_CLIENT_SECRET: config.BATTLENET_CLIENT_SECRET });
  }
  return cardArmory;
}
import { loadCardTimeZone } from "./card-format.js";
import { autoLinkUnclaimed, type NameMatch } from "./character-autolink.js";
import { refreshDefaultMains } from "./character-main.js";
import { currentEdition } from "./edition-context.js";
import { dungeonPosts, hasCompletedRun, postingGuildName, withoutQuietRuns } from "./dungeon-announce.js";
import { applyPublicScores } from "./card-public-scores.js";
import { recordRunHighlights } from "./dungeon-records.js";
import { recordCard, recordEmbed, recordItems } from "./record-card.js";
import { updateDungeonLeaderboard } from "./dungeon-leaderboard.js";
import { notifications, notify, notifyDungeon } from "./notify.js";
import { postReadinessBoard } from "./readiness-board.js";
import type { createAddonImportService } from "./addon-import.js";
import { describeCalendar, runCalendarPlan, type CalendarSummary } from "./calendar-sync.js";
import type { HeldRow } from "./addon-import.js";
import type { Lang } from "../i18n.js";
import { currentGuildScope, withGuildScope } from "./guild-scope.js";
import { BRAND } from "../brand.js";

type ImportResult = Awaited<ReturnType<ReturnType<typeof createAddonImportService>["apply"]>>;

// Unmatched in-game events already reported to a guild's officers, by event, with when (owner, 10 Dec 2026: the same
// "Linked raid unavailable" line was posted on every calendar sync). In memory: a bot restart says each one once more.
const UNMATCHED_REPEAT_MS = 24 * 3_600_000;
const reportedUnmatched = new Map<string, Map<string, number>>();
export function freshUnmatched<T extends { title: string; startsAt: Date; reason?: string }>(guildId: string, events: T[], now = Date.now()): T[] {
  let seen = reportedUnmatched.get(guildId);
  if (!seen) { seen = new Map(); reportedUnmatched.set(guildId, seen); }
  for (const [key, at] of seen) if (now - at >= UNMATCHED_REPEAT_MS) seen.delete(key);
  return events.filter(event => {
    const key = `${event.title}|${new Date(event.startsAt).getTime()}|${event.reason ?? ""}`;
    if (seen.has(key)) return false;
    seen.set(key, now);
    return true;
  });
}

// Officer-log line for rows that could not be imported yet: counted per reason, with what to do.
export function heldNotice(rows: HeldRow[], lang: Lang): string {
  const fr = lang === "fr";
  const count = (reason: HeldRow["reason"]) => rows.filter((row) => row.reason === reason).length;
  const names = (reason: HeldRow["reason"]) => [...new Set(rows.filter((row) => row.reason === reason).map((row) => row.character))].slice(0, 8).join(", ");
  const lines: string[] = [];
  if (count("UNLINKED")) lines.push(fr
    ? `• ${count("UNLINKED")} pour un personnage non lié (${names("UNLINKED")}) : \`/officer character link\`, puis la prochaine synchronisation les importe.`
    : `• ${count("UNLINKED")} for a character nobody linked (${names("UNLINKED")}): \`/officer character link\`, then the next sync imports them.`);
  if (count("SHARED_FIRST_NAME")) lines.push(fr
    ? `• ${count("SHARED_FIRST_NAME")} sous un prénom WoW Forever partagé par plusieurs membres (${names("SHARED_FIRST_NAME")}) : lie ce nom au bon membre avec \`/officer character link\`, puis la prochaine synchronisation les importe.`
    : `• ${count("SHARED_FIRST_NAME")} under a WoW Forever first name several members' characters share (${names("SHARED_FIRST_NAME")}): link that name to the right member with \`/officer character link\`, then the next sync imports them.`);
  if (count("NO_CORE")) lines.push(fr
    ? `• ${count("NO_CORE")} sans core choisi (${names("NO_CORE")}) : annule-les en jeu (\`/guilded void\`) et redonne-les avec \`/guilded core <nom>\`.`
    : `• ${count("NO_CORE")} given with no raid core chosen (${names("NO_CORE")}): void them in game (\`/guilded void\`) and award again after \`/guilded core <name>\`.`);
  if (count("UNKNOWN_POOL")) lines.push(fr
    ? `• ${count("UNKNOWN_POOL")} pour un core supprimé ou sans pool de points (${names("UNKNOWN_POOL")}).`
    : `• ${count("UNKNOWN_POOL")} for a core that was deleted or has no point pool (${names("UNKNOWN_POOL")}).`);
  if (count("NO_CORE_RAID")) lines.push(fr
    ? `• ${count("NO_CORE_RAID")} butin(s) sans raid de core : ils s'importent après \`/guilded end\` si le raid correspond à un raid Discord.`
    : `• ${count("NO_CORE_RAID")} loot row(s) with no core raid yet: they import after \`/guilded end\` when the raid matches a Discord raid.`);
  return `${fr ? "⚠️ **Entrées de l'addon en attente**" : "⚠️ **Addon entries on hold**"} (${rows.length})\n${lines.join("\n")}\n${fr ? "Le reste a été importé. Liste et retrait : `/setup import held`." : "Everything else was imported. List or dismiss them: `/setup import held`."}`;
}

/**
 * The in-game guild names this Discord server speaks for. Registered guilds (WowGuild rows, made by /wow) come first; most servers never
 * register one (Quebec Gold has none), so the guild names the server's own companions reported fill in. Display text only, no migration.
 */
export async function ownGuildNames(database: Pick<typeof prisma, "wowGuild" | "companionDevice">, guildId: string): Promise<{ name: string }[]> {
  const registered = await database.wowGuild.findMany({ where: { guildId, gameEdition: currentEdition() }, select: { name: true }, orderBy: { createdAt: "asc" } }).catch(() => []);
  if (registered.length) return registered;
  const devices = await database.companionDevice.groupBy({ by: ["wowGuildName"], where: { guildId, revokedAt: null, wowGuildName: { not: null } }, _count: { _all: true }, orderBy: { _count: { id: "desc" } }, take: 1 }).catch(() => []);
  const seen = new Set<string>();
  return devices.flatMap((row) => { const name = row.wowGuildName?.trim(); const key = name?.normalize("NFC").toLowerCase(); if (!name || !key || seen.has(key)) return []; seen.add(key); return [{ name }]; });
}

// One post (card + short embed) per completed run, oldest first. True when there was at least one completed guild run.
// 9.1: records and challenges are stored first (always), and called out on the run's post unless an officer switched that off.
// A run no guildmate is ranked for and that set nothing gets no post unless an officer asks for them (/officer dungeon announce).
// `onLost` hears of each run whose post could not even be saved as a job (pending-run-posts.ts keeps those for the next start).
export async function announceDungeonRuns(discordGuild: DiscordGuild | null, dungeons: ImportResult["dungeons"], guildId?: string, onLost?: (runRef: string) => void): Promise<boolean> {
  // No server settings to read (a /testraid simulation): every run is posted.
  let postUnranked = !guildId;
  if (guildId) {
    await recordRunHighlights(prisma, guildId, dungeons.results);
    const settings = await prisma.guildSettings.findUnique({ where: { guildId }, select: { dungeonHighlightsEnabled: true, dungeonUnrankedPosts: true } }).catch(() => null);
    if (settings && !settings.dungeonHighlightsEnabled) for (const run of dungeons.results) delete run.highlights;
    postUnranked = settings?.dungeonUnrankedPosts === true;
  }
  const postable = postUnranked ? dungeons : withoutQuietRuns(dungeons);
  // The posting guild's in-game name fills the Guild column of guildmates whose game client gave no guild text.
  const ownGuild = guildId ? postingGuildName(await ownGuildNames(prisma, guildId), dungeons.results) : null;
  // Players outside the guild whose run is also public get their public season total (best effort, after the guild-run numbers).
  await applyPublicScores(prisma, dungeons.results);
  // Players with no guild text (a run carried for a party with no companion) get the guild other uploads saw for them (card-known-guilds.ts).
  await armoryForCards().then((armory) => fillKnownGuilds(prisma, dungeons.results, new Date(), armory)).catch((error: unknown) => console.warn("Known guilds for the run card failed", error));
  // (10.0) Role grades of these runs, computed now so the card shows them (role-grades.ts).
  if (guildId) await gradeBeforePost(prisma, guildId, dungeons.results).catch(() => undefined);
  const timeZone = guildId ? await loadCardTimeZone(prisma, guildId) : undefined;
  const runs = dungeonPosts(postable, "en", { ownGuild, ...(timeZone ? { timeZone } : {}) });
  for (const index of runs.keys()) {
    await notifyDungeon(discordGuild, (lang) => {
      const post = dungeonPosts(postable, lang, { ownGuild, ...(timeZone ? { timeZone } : {}) })[index] ?? runs[index]!;
      return { embed: post.embed, card: post.card, cardOnly: post.cardOnly, components: post.components, ...(post.content ? { content: post.content } : {}) };
    }, () => onLost?.(runs[index]!.runRef));
    // A guild record gets its own card right after the run's post, so it is not lost among the run cards. Highlights were
    // removed above when an officer switched records off, so this follows the same switch. No mentions.
    const run = dungeons.results.find(result => result.runRef === runs[index]!.runRef);
    for (const item of run ? recordItems(run.highlights) : []) {
      await notifyDungeon(discordGuild, (lang) => ({ embed: recordEmbed(run!, item, lang), card: recordCard(run!, item, lang, timeZone), cardOnly: { embed: new EmbedBuilder().setColor(BRAND.colors.gold) } }));
    }
  }
  return hasCompletedRun(dungeons);
}

// Everything that follows an applied import, whoever applied it (an officer
// with /setup import apply, or the bot itself when auto-apply is on): link the newly discovered characters whose
// full name is one member's Discord name, ask the players whose name fits otherwise "Is this your character?", move each default main to the highest level, announce the import, dungeon runs
// and the leaderboard, and refresh the readiness board.
export async function followUpImport(discordGuild: DiscordGuild | null, guildId: string, result: ImportResult, options: { since?: Date; refresh?: boolean; /** Called once the run posts were tried, with the run refs still owed (settlePendingRunPosts). */ onRunPosts?: (owed: string[]) => Promise<void> } = {}): Promise<{ autoLinked: Pick<NameMatch, "character" | "member" | "linked">[]; calendar: CalendarSummary | null }> {
  if (currentGuildScope()?.guild.id !== guildId) return withGuildScope(prisma, guildId, () => followUpImport(discordGuild, guildId, result, options));
  const autoLinked = discordGuild && result.discovery.discovered > 0
    ? await autoLinkUnclaimed(discordGuild, prisma, guildId, options).catch(() => [])
    : [];
  // New levels arrived: a player who never picked a main gets their highest-level character as main (21 Dec 2026).
  await refreshDefaultMains(prisma, guildId).catch((error: unknown) => console.warn("Default mains refresh failed", error));
  // `refresh: false` (a backlog of follow-ups for one guild): the idempotent board/directory refreshes are skipped, the
  // per-import parts (notices, cards, highlights, calendar, linking) still run for every import. The next refresh catches up.
  const refresh = options.refresh !== false;
  // Everything before the run cards is tried on its own: one failing step (a database hiccup) must not cost the cards.
  const step = async (label: string, work: () => Promise<unknown>) => { try { await work(); } catch (error) { console.warn(`Import follow-up: ${label} failed`, error); } };
  if (refresh) await step("profession directory", () => updateProfessionDirectory(discordGuild));
  // Levels arrive with every roster upload; the race board is a no-op unless the server opted in.
  if (discordGuild && refresh) await import("./race-board.js").then(module => module.updateRaceBoard(discordGuild)).catch(() => false);
  const matchedRaids = result.raids.filter((raid) => raid.matchedRaidTitle).length;
  if (result.epgpTransactions.length > 0 || matchedRaids > 0) {
    // Housekeeping for officers, not news for members: the private officer log.
    await notify(discordGuild, notifications.importApplied(result.epgpTransactions.length, matchedRaids), "officer");
  }
  // Only when something new is waiting: the same rows come back with every upload.
  if (result.held.fresh > 0) await notify(discordGuild, (lang) => heldNotice(result.held.rows, lang), "officer");
  const recordedLoot = result.loot.recordedIds;
  if (discordGuild && recordedLoot?.length) await step("loot notices", async () => {
    const awards = await prisma.lootAward.findMany({ where: { guildId, id: { in: recordedLoot } }, include: { member: true } });
    const raids = await prisma.raid.findMany({ where: { guildId, id: { in: awards.flatMap(award => award.raidId ? [award.raidId] : []) } }, select: { id: true, coreId: true } });
    const coreByRaid = new Map(raids.map(raid => [raid.id, raid.coreId]));
    for (const award of awards) await notify(discordGuild, notifications.lootAwarded(award.itemName, award.member.displayName, award.amount), "loot", award.raidId ? coreByRaid.get(award.raidId) ?? null : null);
  });
  const owed: string[] = [];
  const announced = await announceDungeonRuns(discordGuild, result.dungeons, guildId, (runRef) => owed.push(runRef));
  await options.onRunPosts?.(owed);
  if (announced && refresh) await step("dungeon board", () => updateDungeonLeaderboard(discordGuild));
  // (9.3.2) A run with players of other guilds is also stored (and its card posted) in those guilds.
  if (result.dungeons.shareable?.length) void import("./cross-guild-post.js").then((module) => module.shareAndAnnounce(discordGuild?.client, { guildId, characterKeys: [], receivedAt: result.dungeons.receivedAt ?? new Date() }, result.dungeons.shareable)).catch(() => undefined);
  if (refresh && (result.readinessSnapshots.length > 0 || result.consumables > 0)) await postReadinessBoard(discordGuild, guildId);
  // In-game calendar answers fill in the signups of the matching Discord raids.
  let calendar: CalendarSummary | null = null;
  if (result.calendarPlan.matches.length > 0 || result.calendarPlan.unmatched.length > 0 || result.calendarPlan.game) {
    calendar = await runCalendarPlan(prisma, guildId, result.calendarPlan).catch((error: unknown) => {
      console.error("Calendar sync failed", error);
      return null;
    });
    if (calendar && discordGuild && calendar.changedRaidIds.length > 0) {
      const { syncSignupEmbed } = await import("../commands/raid.js");
      for (const raidId of calendar.changedRaidIds) await syncSignupEmbed(discordGuild, guildId, raidId);
    }
    // The same unmatched event comes back with every upload: each one is said once a day, not on every sync.
    if (calendar) calendar = { ...calendar, unmatched: freshUnmatched(guildId, calendar.unmatched) };
    const text = describeCalendar(calendar);
    const gameWork = calendar ? (calendar.created?.length ?? 0) + (calendar.edited?.length ?? 0) + (calendar.leads?.length ?? 0) + (calendar.cancelled?.length ?? 0) + (calendar.createFailed?.length ?? 0) : 0;
    if (text && calendar && (calendar.signedUp + calendar.maybe + calendar.waitlisted > 0 || calendar.unmatched.length > 0 || gameWork > 0)) {
      await notify(discordGuild, `📅 **Calendar sync**\n${text}`, "officer");
    }
  }
  return { autoLinked, calendar };
}
