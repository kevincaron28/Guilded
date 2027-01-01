import { ChannelType } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { textlessEmbed } from "./card-only.js";
import { loadCardTimeZone } from "./card-format.js";
import { cheerLine } from "./cheer-lines.js";
import { enqueueDiscordJob } from "./discord-jobs.js";
import { bossArtKey, raidKillCard, achievementUnlockedCard } from "./end-cards.js";
import { ACHIEVEMENT_CATALOGUE_VERSION, RETIRED_ACHIEVEMENT_IDS, SECRET_TAG, TIER_LABEL, achievementById, type AchievementDef } from "./achievements-catalogue.js";
import { loadGeneratedAchievements } from "./game-achievements.js";
import { RAID_CATALOG, RAID_NAME_HINTS, difficultyName, raidNameKey } from "./raid-progress.js";
import { isBonusBoss } from "./raid-boards.js";
import { plainChannelName, type ChannelLike, type Postable } from "./wow-chat.js";

// Raid chat congratulation cards (owner request, 15 December 2026: "in the raid chat we should have a card to congratulate boss kills
// and achievements"). Two kinds of post, both in the same family as the cards the bot already sends:
//  - a guild boss kill (a RaidKill the members' addons reported and the checks kept): raidKillCard (end-cards.ts), once per stored kill;
//  - a member's raid achievement, open raids included (the guild raid badges and the game's raid achievements): the same achievementUnlockedCard
//    and wording the achievement announcements use, claimed through MemberAchievement.announcedAt so it is never posted twice.
// On by default with an officer off switch (ROADMAP rule 5: GuildSettings.raidCheersEnabled, /core cards). Where it goes, checked again at
// delivery (route "raidChat" in discord-jobs.ts): the channel an officer chose, else the server's raid chat (a text channel named
// like chat-raid, so every member sees it), else the community hall of fame, else the matching core's own chat channel. With none of
// them nothing is posted.

/** A kill reported later than this (a companion that was off for days) is stored but not celebrated: the moment has passed. */
export const KILL_CHEER_MAX_AGE_MS = 24 * 3_600_000;
/** Raid achievements older than this are left to the regular achievement announcements (or to nothing, where those are off). */
export const ACHIEVEMENT_CHEER_MAX_AGE_MS = 3 * 86_400_000;
const WEEK_MS = 7 * 86_400_000;
const MAX_LISTED = 6;

/** Channel names that read as a raid chat (emoji, separators and accents ignored, as plainChannelName does), best first. */
export const RAID_CHAT_NAMES = ["chat-raid", "raid-chat", "chat-raids", "raids-chat", "raid-chat-text", "raid"] as const;

/** Text channels named like a raid chat, best first. */
export function findRaidChatChannelIds(channels: Iterable<ChannelLike>): string[] {
  const found: { id: string; score: number }[] = [];
  for (const channel of channels) {
    if (channel.type !== ChannelType.GuildText) continue;
    const index = (RAID_CHAT_NAMES as readonly string[]).indexOf(plainChannelName(channel.name));
    if (index >= 0) found.push({ id: channel.id, score: index });
  }
  return found.sort((a, b) => a.score - b.score).map((channel) => channel.id);
}

type ChannelDb = Pick<PrismaClient, "guildSettings" | "raidCore"> & Partial<Pick<PrismaClient, "communityHonors">>;

/**
 * Where a raid chat card goes now, or null (switched off, or no raid chat). `channels` is the server's channel list: a chosen channel no
 * longer in a non-empty list (deleted) is passed over; with an empty list (no cache) the stored choice is trusted.
 */
export async function raidChatChannel(db: ChannelDb, guildId: string, coreId: string | null, channels: Iterable<ChannelLike> = [], postable: Postable = async () => true): Promise<string | null> {
  const settings = await db.guildSettings.findUnique({ where: { guildId }, select: { raidCheersEnabled: true, raidCheerChannelId: true } });
  if (settings?.raidCheersEnabled === false) return null;
  const all = [...channels];
  const exists = (id: string | null | undefined): id is string => !!id && (!all.length || all.some((channel) => channel.id === id));
  const candidates: string[] = [];
  if (exists(settings?.raidCheerChannelId)) candidates.push(settings!.raidCheerChannelId!);
  // The server's own raid chat (chat-raid) comes before a core's chat, so every member sees the cards (Kevin, 15 Dec 2026);
  // a core's chat is only the fallback for a server without one.
  candidates.push(...findRaidChatChannelIds(all));
  // Québec Gold archived its raid chat and sends the cards to the hall of fame (20 December 2026), which setup now makes instead of a
  // raid chat: it comes next, before a core's own chat.
  const honors = await db.communityHonors?.findUnique({ where: { guildId }, select: { channelId: true } });
  if (exists(honors?.channelId)) candidates.push(honors!.channelId!);
  if (coreId) {
    const core = await db.raidCore.findFirst({ where: { id: coreId, guildId }, select: { chatChannelId: true } });
    if (exists(core?.chatChannelId)) candidates.push(core!.chatChannelId!);
  }
  for (const id of new Set(candidates)) if (await postable(id)) return id;
  return null;
}

type CoreDb = Pick<PrismaClient, "character" | "raidCoreMember">;

/** The live raid core whose players were in the kill (most of them), or null. `names` are raid kill name keys. */
export async function matchRaidCore(db: CoreDb, guildId: string, names: readonly string[]): Promise<{ id: string; name: string; memberIds: Set<string> } | null> {
  const wanted = new Set(names.map(raidNameKey).filter(Boolean));
  if (!wanted.size) return null;
  const characters = await db.character.findMany({ where: { member: { guildId } }, select: { name: true, memberId: true }, take: 5000 });
  const memberIds = new Set(characters.filter((character) => wanted.has(raidNameKey(character.name))).map((character) => character.memberId));
  if (!memberIds.size) return null;
  const rows = await db.raidCoreMember.findMany({ where: { memberId: { in: [...memberIds] }, core: { guildId, archivedAt: null } }, select: { memberId: true, core: { select: { id: true, name: true } } } });
  const counts = new Map<string, { id: string; name: string; memberIds: Set<string> }>();
  for (const row of rows) {
    const entry = counts.get(row.core.id) ?? { id: row.core.id, name: row.core.name, memberIds: new Set<string>() };
    entry.memberIds.add(row.memberId);
    counts.set(row.core.id, entry);
  }
  return [...counts.values()].sort((a, b) => b.memberIds.size - a.memberIds.size || a.name.localeCompare(b.name))[0] ?? null;
}

/** "hulke hogan" → "Hulke Hogan": a stored name key shown as a name when no roster or character row spells it. */
export const titleCase = (value: string) => value.replace(/(^|[\s'-])(\p{L})/gu, (_match, lead: string, letter: string) => lead + letter.toUpperCase());

type KillDb = ChannelDb & CoreDb & Pick<PrismaClient, "raidKill" | "guildRosterEntry" | "discordJob">;

/**
 * Queues the raid chat card for one newly stored kill. Returns true when a card was queued. Never throws for a missing setting; one card per
 * kill (job key `raid-kill:<id>`), and a kill only reaches this once (applyRaidKills calls it right after creating the row).
 */
export async function queueRaidKillCheer(db: KillDb, guildId: string, killId: string, now = new Date()): Promise<boolean> {
  const settings = await db.guildSettings.findUnique({ where: { guildId }, select: { raidCheersEnabled: true, language: true } });
  if (settings?.raidCheersEnabled === false) return false;
  const kill = await db.raidKill.findFirst({ where: { id: killId, guildId, valid: true } });
  if (!kill || now.getTime() - kill.killedAt.getTime() > KILL_CHEER_MAX_AGE_MS) return false;
  const lang = settings?.language === "fr" ? "fr" : "en";
  const catalog = RAID_CATALOG[kill.instanceId];
  // A raid whose ids are only partly known still gets its known names on the card, and its "x/13 this week" count.
  const hint = catalog ? undefined : RAID_NAME_HINTS[kill.instanceId];
  const hintBoss = hint?.bosses[kill.encounterId];
  const englishBoss = catalog?.bosses[kill.encounterId]?.en ?? hintBoss ?? kill.bossName;
  const boss = catalog?.bosses[kill.encounterId]?.[lang] ?? hintBoss ?? kill.bossName;
  const raid = catalog?.name[lang] ?? hint?.name ?? kill.instanceName;
  const same = { guildId, instanceId: kill.instanceId, difficultyId: kill.difficultyId, valid: true };
  const earlier = await db.raidKill.count({ where: { ...same, encounterId: kill.encounterId, killedAt: { lt: kill.killedAt }, id: { not: kill.id } } });
  let progress: { done: number; total: number } | null = null;
  if (catalog) {
    const week = await db.raidKill.findMany({ where: { ...same, killedAt: { gte: new Date(kill.killedAt.getTime() - WEEK_MS), lte: kill.killedAt } }, select: { encounterId: true }, take: 200 });
    const bosses = new Set(Object.keys(catalog.bosses).map(Number).filter((id) => !isBonusBoss(kill.instanceId, id)));
    progress = { done: new Set([...week.map((row) => row.encounterId), kill.encounterId].filter((id) => bosses.has(id))).size, total: bosses.size };
  } else if (hint) {
    // Every encounter of a raid instance is a boss, so the distinct encounters killed this week count even where an id is still unknown.
    const week = await db.raidKill.findMany({ where: { ...same, killedAt: { gte: new Date(kill.killedAt.getTime() - WEEK_MS), lte: kill.killedAt } }, select: { encounterId: true }, take: 200 });
    progress = { done: Math.min(hint.bossCount, new Set([...week.map((row) => row.encounterId), kill.encounterId]).size), total: hint.bossCount };
  }
  // Names as the roster or the linked character spells them; a name only the kill knows is title-cased.
  const roster = await db.guildRosterEntry.findMany({ where: { guildId, nameKey: { in: kill.members } }, select: { nameKey: true, name: true, className: true }, take: 60 });
  const spelled = new Map(roster.map((row) => [row.nameKey, row.name]));
  const classes = new Map(roster.map((row) => [row.nameKey, row.className]));
  const raiders = kill.members.map((name) => spelled.get(name) ?? titleCase(name));
  const core = await matchRaidCore(db, guildId, kill.members);
  const card = raidKillCard({ boss, raid, difficulty: difficultyName(kill.difficultyId, kill.instanceId, lang),
    killedAt: kill.killedAt, durationSec: kill.durationSec, raiders, groupSize: kill.groupSize, firstKill: earlier === 0, progress, coreName: core?.name,
    raiderClasses: kill.members.map((name) => classes.get(name) ?? null), bossArt: bossArtKey(englishBoss) }, lang, await loadCardTimeZone(db, guildId));
  const content = cheerLine(lang, "bossKill", kill.id, { boss, raid });
  await enqueueDiscordJob(db, guildId, `raid-kill:${kill.id}`, "MESSAGE", {
    route: "raidChat", coreId: core?.id ?? null, channelId: "",
    message: { content, embeds: [{ title: `⚔️ ${boss}`.slice(0, 250), description: [card.subtitle, raiders.length ? raiders.slice(0, 25).join(", ") : ""].filter(Boolean).join("\n").slice(0, 3800), footer: { text: card.footer } }] },
    card: JSON.parse(JSON.stringify(card)),
    cardOnly: { content, embeds: [textlessEmbed(0x6fdc4f)] }
  });
  return true;
}

/** The guild raid badges (attendance and full clears) and the game's raid achievements (a raid in the category or the name). */
export function isRaidAchievement(def: AchievementDef | undefined): boolean {
  if (!def) return false;
  if (def.metric === "raidsAttended" || def.metric === "raidClears") return true;
  if (def.metric !== "gameAchievement") return false;
  return /\braids?\b|hyjal|barrow deeps|onyxia|molten core|blackwing/i.test(`${def.category ?? ""} ${def.en.name}`);
}

type AchievementDb = ChannelDb & CoreDb & Pick<PrismaClient, "member" | "memberAchievement" | "discordJob" | "$transaction">;

/**
 * Posts a raid core member's new raid achievements in the raid chat (one card per pass, the achievement card). Returns how many were
 * announced. Rows older than ACHIEVEMENT_CHEER_MAX_AGE_MS are left alone: the regular announcements, where on, still take them.
 */
export async function announceRaidAchievements(db: AchievementDb, guildId: string, memberId: string, now = new Date()): Promise<number> {
  if (typeof db.raidCoreMember?.findFirst !== "function") return 0; // a partial database (tests of other modules) has no cores
  const settings = await db.guildSettings.findUnique({ where: { guildId }, select: { raidCheersEnabled: true, achievementsEnabled: true, achievementBaselineVersion: true, achievementAnnounceEnabled: true, language: true } });
  if (!settings || settings.raidCheersEnabled === false || !settings.achievementsEnabled) return 0;
  // While the achievement announcements wait for their quiet baseline (catalogue grew), nothing is posted from either side.
  if (settings.achievementAnnounceEnabled && settings.achievementBaselineVersion < ACHIEVEMENT_CATALOGUE_VERSION) return 0;
  // Open raids count too: a member in no core still gets the card, in the server's raid chat.
  const core = await db.raidCoreMember.findFirst({ where: { memberId, core: { guildId, archivedAt: null } }, select: { coreId: true }, orderBy: { bench: "asc" } });
  const member = await db.member.findFirst({ where: { id: memberId, guildId, status: "ACTIVE", isTest: false }, select: { discordUserId: true, displayName: true } });
  if (!member) return 0;
  await loadGeneratedAchievements(db);
  const pending = await db.memberAchievement.findMany({ where: { guildId, memberId, announcedAt: null, earnedAt: { gte: new Date(now.getTime() - ACHIEVEMENT_CHEER_MAX_AGE_MS) }, key: { notIn: [...RETIRED_ACHIEVEMENT_IDS] } }, select: { id: true, key: true }, orderBy: { earnedAt: "asc" }, take: 200 });
  const waiting = pending.filter((row) => isRaidAchievement(achievementById(row.key)));
  if (!waiting.length) return 0;
  const ids = waiting.map((row) => row.id);
  const lang = settings.language === "fr" ? "fr" : "en";
  const defs = waiting.flatMap((row) => { const def = achievementById(row.key); return def ? [def] : []; });
  const total = await db.memberAchievement.count({ where: { guildId, memberId, key: { notIn: [...RETIRED_ACHIEVEMENT_IDS] } } });
  // The same wording as the achievement announcements (achievement-announce.ts), so both posts read as one family.
  const listed = defs.slice(-MAX_LISTED).reverse();
  const lines = listed.map((def) => `**${def[lang].name}** (${def.secret ? `${SECRET_TAG[lang]} · ` : ""}${TIER_LABEL[def.tier][lang]}): ${def[lang].description}`);
  if (defs.length > listed.length) lines.push(lang === "fr" ? `…et ${defs.length - listed.length} autre(s)` : `…and ${defs.length - listed.length} more`);
  const title = defs.length === 1
    ? (lang === "fr" ? `🏅 Succès débloqué : ${defs[0]![lang].name}` : `🏅 Achievement unlocked: ${defs[0]![lang].name}`)
    : (lang === "fr" ? `🏅 ${defs.length} succès débloqués` : `🏅 ${defs.length} achievements unlocked`);
  const content = cheerLine(lang, "achievement", `${member.discordUserId}:${ids.join(",")}`, { id: member.discordUserId });
  const card = achievementUnlockedCard(member.displayName, defs.map((def) => def.id), total, lang);
  return db.$transaction(async (tx) => {
    const claim = await tx.memberAchievement.updateMany({ where: { id: { in: ids }, announcedAt: null }, data: { announcedAt: now } });
    if (claim.count !== ids.length) throw new Error("achievements already announced");
    await enqueueDiscordJob(tx, guildId, `raid-achievement:${memberId}:${now.getTime()}`, "MESSAGE", {
      route: "raidChat", coreId: core?.coreId ?? null, channelId: "", mentionUsers: [member.discordUserId],
      message: { content, embeds: [{ title: title.slice(0, 250), description: lines.join("\n").slice(0, 3800), footer: { text: lang === "fr" ? "Calculé à partir des données enregistrées · aucun point" : "Computed from recorded data · no points" } }] },
      card: JSON.parse(JSON.stringify(card)), cardMember: member.discordUserId,
      cardOnly: { content, embeds: [textlessEmbed(0xd4af37)] }
    });
    return ids.length;
  }).catch((error) => { if (error instanceof Error && error.message === "achievements already announced") return 0; throw error; });
}

type SweepDb = AchievementDb & Parameters<typeof import("./achievements.js").syncMemberAchievements>[0];

/**
 * Hourly pass for servers where the achievement announcements are off: evaluates the active members (open raids included) and posts their new raid
 * achievements in the raid chat. Where announcements are on, achievement-announce.ts calls announceRaidAchievements first itself.
 */
export async function sweepRaidAchievementCheers(db: SweepDb, now = new Date(), onError: (error: unknown) => void = () => undefined): Promise<number> {
  const { syncMemberAchievements } = await import("./achievements.js");
  let posted = 0;
  const guilds = await db.guildSettings.findMany({ where: { raidCheersEnabled: true, achievementsEnabled: true, achievementAnnounceEnabled: false }, select: { guildId: true }, take: 200 });
  for (const { guildId } of guilds) {
    try {
      const members = await db.member.findMany({ where: { guildId, status: "ACTIVE", isTest: false }, select: { id: true }, take: 2000 });
      for (const memberId of members.map((row) => row.id)) {
        try { await syncMemberAchievements(db, guildId, memberId, now); posted += await announceRaidAchievements(db, guildId, memberId, now); } catch (error) { onError(error); }
      }
    } catch (error) { onError(error); }
  }
  return posted;
}
