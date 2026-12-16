import { textlessEmbed } from "./card-only.js";
import { cheerLine } from "./cheer-lines.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { ACHIEVEMENT_CATALOGUE_VERSION, RETIRED_ACHIEVEMENT_IDS, achievementById, TIER_LABEL, SECRET_TAG } from "./achievements-catalogue.js";
import { syncMemberAchievements } from "./achievements.js";
import { achievementUnlockedCard } from "./end-cards.js";
import { enqueueDiscordJob } from "./discord-jobs.js";

// Opt-in celebration posts. An officer turns them on per guild (/config achievements); until then nothing is
// ever posted. Newly stored achievements wait with announcedAt = null; one pass claims a member's waiting rows
// in a transaction (so a restart or a second pass cannot post them twice), queues ONE message through the
// Discord job queue (retried and rate-limited there), and marks them announced. A member who hid their web
// profile is never announced: their rows are marked announced silently. Evaluation never depends on posting.

type Db = Pick<PrismaClient, "guildSettings" | "member" | "memberAchievement" | "discordJob" | "$transaction">;
const MAX_LISTED = 6;

/** Marks everything not yet announced as announced, without posting. Used when announcing is switched on. */
export async function markAnnouncedSilently(db: Pick<PrismaClient, "memberAchievement">, guildId: string, now = new Date()): Promise<number> {
  return (await db.memberAchievement.updateMany({ where: { guildId, announcedAt: null }, data: { announcedAt: now } })).count;
}

/** Queues one celebration message for a member's waiting achievements. Returns how many were announced. */
export async function announceNewAchievements(db: Db, guildId: string, memberId: string, now = new Date()): Promise<number> {
  // 15 Dec 2026: a raid core member's new raid achievements are posted in the raid chat first (raid-cheers.ts); the rest follow here.
  const raid = await import("./raid-cheers.js").then((module) => module.announceRaidAchievements(db as never, guildId, memberId, now))
    .catch((error: unknown) => { console.warn("Raid achievement card not queued", error); return 0; });
  return raid + await announceRegularAchievements(db, guildId, memberId, now);
}

async function announceRegularAchievements(db: Db, guildId: string, memberId: string, now: Date): Promise<number> {
  const settings = await db.guildSettings.findUnique({ where: { guildId }, select: { achievementAnnounceEnabled: true, achievementChannelId: true, achievementsEnabled: true, achievementBaselineVersion: true, language: true } });
  if (!settings?.achievementAnnounceEnabled || !settings.achievementChannelId || !settings.achievementsEnabled) return 0;
  // New catalogue rows that history already satisfies are baselined quietly by the next sweep first (no flood).
  if (settings.achievementBaselineVersion < ACHIEVEMENT_CATALOGUE_VERSION) return 0;
  const member = await db.member.findFirst({ where: { id: memberId, guildId, status: "ACTIVE", isTest: false }, select: { discordUserId: true, displayName: true } });
  if (!member) return 0;
  const pending = await db.memberAchievement.findMany({ where: { guildId, memberId, announcedAt: null, key: { notIn: [...RETIRED_ACHIEVEMENT_IDS] } }, select: { id: true, key: true, earnedAt: true }, orderBy: { earnedAt: "asc" }, take: 200 });
  // Anniversary achievements arrive for every member on the same day, which the server's anniversary card
  // already celebrates; posting one message per member would flood the channel, so they are recorded quietly.
  const quiet = pending.filter(row => achievementById(row.key)?.metric === "serverAnniversaries");
  if (quiet.length) await db.memberAchievement.updateMany({ where: { id: { in: quiet.map(row => row.id) }, announcedAt: null }, data: { announcedAt: now } });
  const waiting = pending.filter(row => !quiet.includes(row));
  if (!waiting.length) return 0;
  const ids = waiting.map(row => row.id);

  const lang = settings.language === "fr" ? "fr" : "en";
  const defs = waiting.flatMap(row => { const def = achievementById(row.key); return def ? [def] : []; });
  const total = await db.memberAchievement.count({ where: { guildId, memberId, key: { notIn: [...RETIRED_ACHIEVEMENT_IDS] } } });
  const listed = defs.slice(-MAX_LISTED).reverse();
  const lines = listed.map(def => `**${def[lang].name}** (${def.secret ? `${SECRET_TAG[lang]} · ` : ""}${TIER_LABEL[def.tier][lang]}): ${def[lang].description}`);
  if (defs.length > listed.length) lines.push(lang === "fr" ? `…et ${defs.length - listed.length} autre(s)` : `…and ${defs.length - listed.length} more`);
  const secretOnly = defs.length === 1 && defs[0]!.secret === true;
  const title = secretOnly
    ? (lang === "fr" ? `🤫 Succès secret débloqué ! ${defs[0]!.fr.name}` : `🤫 Secret achievement unlocked! ${defs[0]!.en.name}`)
    : defs.length === 1
    ? (lang === "fr" ? `🏅 Succès débloqué : ${defs[0]![lang].name}` : `🏅 Achievement unlocked: ${defs[0]![lang].name}`)
    : (lang === "fr" ? `🏅 ${defs.length} succès débloqués` : `🏅 ${defs.length} achievements unlocked`);
  const content = cheerLine(lang, "achievement", `${member.discordUserId}:${ids.join(",")}`, { id: member.discordUserId });
  const card = achievementUnlockedCard(member.displayName, defs.map(def => def.id), total, lang);

  return db.$transaction(async tx => {
    const claim = await tx.memberAchievement.updateMany({ where: { id: { in: ids }, announcedAt: null }, data: { announcedAt: now } });
    if (claim.count !== ids.length) throw new Error("achievements already announced"); // another pass got there first: roll back
    await enqueueDiscordJob(tx, guildId, `achievement-unlock:${memberId}:${now.getTime()}`, "MESSAGE", {
      route: "achievements", channelId: settings.achievementChannelId!, mentionUsers: [member.discordUserId],
      message: { content, embeds: [{ title: title.slice(0, 250), description: lines.join("\n").slice(0, 3800), footer: { text: lang === "fr" ? "Calculé à partir des données enregistrées · aucun point" : "Computed from recorded data · no points" } }] },
      card: JSON.parse(JSON.stringify(card)), cardMember: member.discordUserId,
      // 9.3: with the card drawn, only the congratulation line (it names the member, who is pinged) is sent; the card lists the achievements.
      cardOnly: { content, embeds: [textlessEmbed(0xd4af37)] }
    });
    return ids.length;
  }).catch(error => { if (error instanceof Error && error.message === "achievements already announced") return 0; throw error; });
}

/**
 * Hourly pass: evaluates every active member of guilds that announce (evaluation is otherwise on view only),
 * then queues the celebrations. One member or guild failing never stops the rest.
 */
export async function sweepAchievementAnnouncements(db: Db & Pick<PrismaClient, "character" | "professionSkill" | "dungeonRunPlayer" | "raidAttendance" | "communityParticipationDay" | "poeLevelReached" | "poeMapVisit" | "communityPoint" | "communityHonorAward" | "epgpTransaction" | "memberActivityTotal" | "memberMilestone" | "duelResult" | "craftRequest" | "recipeKnown">, now = new Date(), onError: (error: unknown) => void = () => undefined): Promise<number> {
  let posted = 0;
  const guilds = await db.guildSettings.findMany({ where: { achievementAnnounceEnabled: true, achievementsEnabled: true, achievementChannelId: { not: null } }, select: { guildId: true, achievementBaselineVersion: true }, take: 100 });
  for (const { guildId, achievementBaselineVersion } of guilds) {
    try {
      if (achievementBaselineVersion < ACHIEVEMENT_CATALOGUE_VERSION) {
        // The catalogue grew since this guild last baselined: record what history already earns without posting it.
        await baselineAchievements(db, guildId, now);
        await db.guildSettings.update({ where: { guildId }, data: { achievementBaselineVersion: ACHIEVEMENT_CATALOGUE_VERSION } });
        continue;
      }
      for (const member of await db.member.findMany({ where: { guildId, status: "ACTIVE", isTest: false }, select: { id: true }, take: 2000 })) {
        try { await syncMemberAchievements(db, guildId, member.id, now); posted += await announceNewAchievements(db, guildId, member.id, now); } catch (error) { onError(error); }
      }
    } catch (error) { onError(error); }
  }
  return posted;
}

/** Evaluates every active member without posting: the baseline taken when announcing is switched on. */
export async function baselineAchievements(db: Parameters<typeof sweepAchievementAnnouncements>[0], guildId: string, now = new Date()): Promise<number> {
  for (const member of await db.member.findMany({ where: { guildId, status: "ACTIVE", isTest: false }, select: { id: true }, take: 2000 })) {
    try { await syncMemberAchievements(db, guildId, member.id, now); } catch { /* the next view or pass records it */ }
  }
  return markAnnouncedSilently(db, guildId, now);
}
