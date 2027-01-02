import { EmbedBuilder, type Guild as DiscordGuild } from "discord.js";
import { cheerLine } from "./cheer-lines.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { characterName, displayCharacterName, fullNameBook, cleanCharacterName } from "./character-display.js";
import { cacheAllMembers } from "./member-cache.js";
import { forEachGuildScope, guildWhere } from "./guild-scope.js";
import { RANK_MAX_AGE_MS } from "./rank-roles.js";
import { addonName } from "./addon-name.js";
import { postToLogChannel } from "./housekeeping.js";
import { enqueueDiscordJob } from "./discord-jobs.js";
import { promotionCard } from "./card-promotion.js";
import { textlessEmbed } from "./card-only.js";
import { guildChannelLikes, guildPostable, wowChatChannel, type ChannelLike, type Postable, type WowChatDb } from "./wow-chat.js";
import { isAltRank, isNeverPromotedRank, keepsDate } from "./alt-rank.js";
import { BRAND } from "../brand.js";

// The alt-rank rule lives in alt-rank.ts (no Discord or config imports, so guild-data.ts can use it); re-exported for existing callers.
export { ALT_RANK_NAMES, MUTE_RANK_NAMES, isAltRank, isMuteRank, isNeverPromotedRank, keepsDate } from "./alt-rank.js";

// 8.5 track C5: the promotion panel. Officers set a rule (default: in Discord, a linked character at rank "Initiate"
// for 7+ days, optional minimum level). The bot computes "Ready to promote" and "Not in Discord yet". Read-only:
// the promotion itself is an officer's click in game; after it, rank-roles.ts updates the Discord role by itself.
// On by default (owner decision, 6 November 2026); officers switch it off with /officer promotion.

// Owner decision (19 Nov 2026): "link your character, stay linked 7 days, be present on Discord and in voice". Ready also needs
// a linked character (reported counts like confirmed; detached characters are not linked) and, by default, 3 hours of voice.
// Owner decision (11 Dec 2026): the voice hours add up over time (all the voice time kept, VOICE_TIME_KEEP_DAYS), no longer
// "within the last 7 days". Both switch off per server: requireLink false, minVoiceMinutes 0.
export interface PromotionRule { enabled: boolean; fromRank: string; minDays: number; minLevel: number | null; requireLink: boolean; /** 0 = no voice condition. */ minVoiceMinutes: number }
export const DEFAULT_PROMOTION_RULE: PromotionRule = { enabled: true, fromRank: "Initiate", minDays: 7, minLevel: null, requireLink: true, minVoiceMinutes: 180 };
/**
 * The rest of the ladder (owner, 8 Dec 2026): after the first rule (Initiate -> Member), each step moves a member from one rank to
 * a named higher rank. A member at `fromRank` is ready when their main has held it `minDays`, is at least `minLevel` and attended
 * `minRaids` guild raids in the last PROMOTION_RAID_DAYS days. Officer ranks are never a step (refused by the command), and the
 * Alt and Mute ranks never are. In game the addon offers a step only when the guild has a rank named `toRank` above the member.
 */
export interface PromotionStep { fromRank: string; toRank: string; minDays: number; minLevel: number | null; minRaids: number; /** Owner (8 Dec 2026, Raider): the member must be on a raid core's roster (not on trial, core not archived). */ requireCore?: boolean; /** Owner (11 Dec 2026, Veteran): the member must still meet the first rule's voice time (the link is always required), for anyone put in the rank by hand. */ requireFirstRule?: boolean }
export const DEFAULT_PROMOTION_STEPS: readonly PromotionStep[] = [
  // Owner (11 Dec 2026): "remove the level 60 character requirement just make it 30 days as a member" and "make sure they already
  // completed the member requirements" (a linked character, which every planned member has, and the first rule's voice time).
  // Owner (11 Dec 2026 15:03): "make it so veterans is 90 days as member" (days in the Member rank, the rank-seen date).
  { fromRank: "Member", toRank: "Veteran", minDays: 90, minLevel: null, minRaids: 0, requireFirstRule: true },
  { fromRank: "Veteran", toRank: "Raider", minDays: 0, minLevel: 60, minRaids: 0, requireCore: true }
];
/** Raid window for a step's minRaids, in days. */
export const PROMOTION_RAID_DAYS = 30;
export const MAX_PROMOTION_STEPS = 6;
/** A stored ladder (a future GuildSettings.promotionSteps; none yet): missing or unreadable = the default ladder, [] = first step only. Bad entries are dropped. */
export function stepsFrom(value: unknown): PromotionStep[] {
  if (value === null || value === undefined || !Array.isArray(value)) return DEFAULT_PROMOTION_STEPS.map((s) => ({ ...s }));
  const out: PromotionStep[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const s = raw as Record<string, unknown>;
    const fromRank = typeof s["fromRank"] === "string" ? s["fromRank"].trim() : "", toRank = typeof s["toRank"] === "string" ? s["toRank"].trim() : "";
    if (!fromRank || !toRank || fromRank.toLowerCase() === toRank.toLowerCase() || isNeverPromotedRank(fromRank) || isNeverPromotedRank(toRank) || OFFICER_NAME.test(toRank) || OFFICER_NAME.test(fromRank)) continue;
    const int = (v: unknown, max: number) => typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0;
    const minLevel = int(s["minLevel"], 100);
    out.push({ fromRank, toRank, minDays: int(s["minDays"], 365), minLevel: minLevel || null, minRaids: int(s["minRaids"], 50), ...(s["requireCore"] === true ? { requireCore: true } : {}), ...(s["requireFirstRule"] === true ? { requireFirstRule: true } : {}) });
  }
  return out.slice(0, MAX_PROMOTION_STEPS);
}
/** One step's lists: who is ready for `step.toRank`, and who is at `step.fromRank` but not yet. */
export interface PromotionStepPlan { step: PromotionStep; ready: ReadyToPromote[]; waiting: PromotionPlan["waiting"] }

/** Voice window for the rule, in days: 0 = all the voice time kept (cumulative, owner 11 Dec 2026). The phone reads it (voiceDays). */
export const PROMOTION_VOICE_DAYS = 0;
/** The voice rows the rule counts: everything kept, or the last PROMOTION_VOICE_DAYS days. */
export const promotionVoiceSince = (now: Date): { hour?: { gte: Date } } => PROMOTION_VOICE_DAYS > 0 ? { hour: { gte: new Date(now.getTime() - PROMOTION_VOICE_DAYS * DAY) } } : {};
/** Compact reason codes the feed carries to the addon: "link" and "voice:<have minutes>:<need minutes>", comma separated. */
export function formatVoiceDuration(minutes: number): string {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h ? (m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`) : `${m} min`;
}
/** A waiting row's reason in the server language ("voice 1 h 10 / 2 h"), "" when there is none. */
export function describeReason(reason: string | undefined, lang: "en" | "fr"): string {
  return (reason ?? "").split(",").map((part) => {
    const m = /^voice:(\d+):(\d+)$/.exec(part);
    if (m) return `${lang === "fr" ? "vocal" : "voice"} ${formatVoiceDuration(Number(m[1]))} / ${formatVoiceDuration(Number(m[2]))}`;
    const r = /^raids:(\d+):(\d+)$/.exec(part);
    if (r) return `${lang === "fr" ? "raids" : "raids"} ${r[1]} / ${r[2]}`;
    const l = /^level:(\d+):(\d+)$/.exec(part);
    if (l) return `${lang === "fr" ? "niveau" : "level"} ${l[1]} / ${l[2]}`;
    if (part === "core") return lang === "fr" ? "pas dans un core" : "not in a core";
    return part === "link" ? (lang === "fr" ? "lien requis" : "needs link") : "";
  }).filter(Boolean).join(", ");
}

export interface PromotionCharacter { /** The name the addon sees in the guild roster. */ addon?: string; name: string; level: number | null; rankName: string | null; /** The guild roster's rank index (0 = Guild Master), when known. */ rankIndex?: number | null; rankAt: Date | null; since: Date | null; isMain: boolean; /** True only when a member or officer CHOSE this main (Character.mainChosenAt). isMain alone is often just the first linked character. */ mainChosen?: boolean }
export interface PromotionPerson { discordUserId: string; displayName: string; inDiscord: boolean; /** Voice minutes in total (all kept), shared by all the member's characters. Missing counts as 0. */ voiceMinutes?: number; /** Guild raids attended in the last PROMOTION_RAID_DAYS days (present, late or benched). Missing counts as 0. */ raids?: number; /** On a raid core's roster (not on trial). */ inCore?: boolean; characters: readonly PromotionCharacter[] }
export interface ReadyToPromote { discordUserId: string; displayName: string; character: string; /** The in-game roster name (addonName). */ addon?: string | undefined; days: number; level: number | null }
export interface PromotionPlan {
  ready: ReadyToPromote[];
  /** Linked members at the rank who left the Discord server. */
  left: { displayName: string; character: string }[];
  /** Guild characters at the rank that nobody in Discord has claimed (rank from the officer's last roster upload). */
  unclaimed: { name: string; /** The in-game roster name (addonName). */ addon?: string | undefined; level: number | null }[];
  /** Linked members at the rank that are not ready yet, with the days left. */
  waiting: { displayName: string; character: string; /** The in-game roster name (addonName). */ addon?: string | undefined; daysLeft: number; /** Why not ready besides days: "link", "voice:<have>:<need>" (minutes), comma separated. */ reason?: string | undefined }[];
  /** Alts (owner request, 20 Nov 2026): in-guild characters of a member who has a main in the guild, not yet at the Alt rank. They are never promoted; the officer moves them to the Alt rank. */
  alts: PromotionAlt[];
  /** A member whose main changed: the new main (a junior rank) gets the old main's rank and the old main goes to the Alt rank. */
  swaps: PromotionSwap[];
  /** Members whose main is not in the guild (left, or no rank seen): nothing is suggested for their other characters. */
  mainAway: { displayName: string; main: string }[];
  /** New members who landed in the Alt rank (owner, 2 Dec 2026): WoW puts every invite in the lowest rank, which is Alt in
   *  Québec Gold. The officer moves them to the starting rank; their days count from when they joined (newMemberInAltRank). */
  newMembers: PromotionNewMember[];
  /** Optional (8 Dec 2026): the rest of the ladder, one entry per step, in ladder order. */
  steps?: PromotionStepPlan[];
}
export interface PromotionNewMember { /** null for an unclaimed roster character. */ displayName: string | null; character: string; /** The in-game roster name (addonName). */ addon?: string | undefined; level: number | null;
  /** Days in the guild (since the Alt rank was first seen, or the join in the game's log); null when unknown (unclaimed). */ days: number | null;
  /** Every condition of the rule except the rank holds: once moved, the member is ready for the next rank at once. */ readyAfterMove: boolean }
export interface PromotionAlt { displayName: string; character: string; /** The in-game roster name (addonName). */ addon?: string | undefined; main: string; rankName: string }
export interface PromotionSwap { discordUserId: string; displayName: string; newMain: string; newAddon?: string | undefined; newRankName: string; oldMain: string; oldAddon?: string | undefined; /** The rank the old main holds now, which the new main should get. */ oldRankName: string }

const same = (a: string | null, b: string) => a !== null && a.trim().toLowerCase() === b.trim().toLowerCase();
const DAY = 86_400_000;

/**
 * Alt evidence, best first (owner request, 20 Nov 2026). The bot knows a member's linked characters (the companion's
 * account-level lists link every character of the WoW account to the member) and which one is the main: every other
 * in-guild character of that member is an alt. Names alone are never used. If an alt holds a more senior rank than the
 * main (the member switched mains), that is a swap, not just an alt. A main outside the guild suggests nothing.
 * Safety (review, 20 Nov 2026): only a main the member or an officer CHOSE counts (isMain alone is often the first linked
 * character); an officer-level character (guild master, co-GM, officer ranks) is never touched; an "alt" that out-levels
 * its "main", or a main without a known rank index, yields nothing. The bot has no officer-rank setting (the addon keeps
 * one, Core.lua settings.officerRanks, default ranks 0 and 1, and enforces it again in the panel), so here the cutoff is
 * the default officer ranks plus any rank named like an officer.
 */
export const OFFICER_MAX_RANK_INDEX = 1;
const OFFICER_NAME = /guild\s*master|\bgm\b|co-?gm|officer|officier|\bchief\b|\bchef\b|leader|\bma[iî]tre\b/i;
export function isOfficerLevel(rankName: string | null | undefined, rankIndex: number | null | undefined): boolean {
  return rankIndex == null || rankIndex <= OFFICER_MAX_RANK_INDEX || OFFICER_NAME.test(rankName ?? "");
}
/** Officer level by what is known (a missing rank index does not count): for rows the bot may suggest moving UP out of an alt rank. */
export function knownOfficerLevel(rankName: string | null | undefined, rankIndex: number | null | undefined): boolean {
  return (rankIndex != null && rankIndex <= OFFICER_MAX_RANK_INDEX) || OFFICER_NAME.test(rankName ?? "");
}

/**
 * New member in the Alt rank (owner, 2 Dec 2026). WoW puts every invite in the lowest rank; in a guild whose lowest rank is
 * an Alt rank, new members land there and the rule (which starts at "Initiate") never saw them. A member's character at an
 * alt rank is a new member when every in-guild character of that member is at an alt rank and the character is the member's
 * main, or their only character in the guild. A member with any character at a real rank is an established member: their
 * alt-rank characters are real alts (or a main change, planAlts) and stay as they are. Officer-level characters never count.
 * The addon follows the bot's `newMembers` list (Promotion.lua).
 */
export function newMemberInAltRank<C extends { rankName: string | null; rankIndex?: number | null; rankAt: Date | null; isMain: boolean }>(characters: readonly C[], now: number): C | undefined {
  const here = characters.filter((c) => c.rankName !== null && c.rankAt !== null && now - c.rankAt.getTime() <= RANK_MAX_AGE_MS);
  if (!here.length || here.some((c) => !isAltRank(c.rankName))) return undefined;
  const pick = here.find((c) => c.isMain) ?? (here.length === 1 ? here[0] : undefined);
  return pick && !knownOfficerLevel(pick.rankName, pick.rankIndex) ? pick : undefined;
}

/**
 * Is the Alt rank where WoW puts new members (11 Dec 2026, owner)? Only when it is the guild's lowest rank. Once a real rank
 * sits below it (Initiate at the bottom, the owner's ladder since 9 Dec), joiners land there and every Alt-rank character was
 * put there on purpose, so nobody is a "new member in the Alt rank". Decided from the rank indexes the roster reported; with
 * no Alt-rank index known, the old behaviour stays (the addon checks the real rank list again before showing anything).
 */
export function altIsJoinRank(people: readonly PromotionPerson[], now: number): boolean {
  let alt = -1, other = -1;
  for (const p of people) for (const c of p.characters) {
    if (c.rankIndex == null || c.rankName === null || c.rankAt === null || now - c.rankAt.getTime() > RANK_MAX_AGE_MS) continue;
    if (isAltRank(c.rankName)) alt = Math.max(alt, c.rankIndex); else other = Math.max(other, c.rankIndex);
  }
  return alt < 0 || other <= alt;
}

export function planAlts(people: readonly PromotionPerson[], now: number): Pick<PromotionPlan, "alts" | "swaps" | "mainAway"> {
  const out: Pick<PromotionPlan, "alts" | "swaps" | "mainAway"> = { alts: [], swaps: [], mainAway: [] };
  const inGuild = (c: PromotionCharacter) => c.rankName !== null && c.rankAt !== null && now - c.rankAt.getTime() <= RANK_MAX_AGE_MS;
  for (const person of people) {
    const main = person.characters.find((c) => c.isMain && c.mainChosen === true);
    if (!main) continue;
    const others = person.characters.filter((c) => c !== main && c.isMain === false && inGuild(c) && !isAltRank(c.rankName) && !isOfficerLevel(c.rankName, c.rankIndex)
      && !(c.level != null && main.level != null && c.level > main.level));
    if (!others.length) continue;
    if (!inGuild(main)) { out.mainAway.push({ displayName: person.displayName, main: characterName(main) }); continue; }
    if (main.rankIndex == null) continue;
    let old: PromotionCharacter | undefined;
    for (const c of others) if (c.rankIndex != null && c.rankIndex < main.rankIndex && (!old || c.rankIndex < old.rankIndex!)) old = c;
    if (old) out.swaps.push({ discordUserId: person.discordUserId, displayName: person.displayName, newMain: characterName(main), newAddon: main.addon, newRankName: main.rankName!, oldMain: characterName(old), oldAddon: old.addon, oldRankName: old.rankName! });
    for (const c of others) if (c !== old) out.alts.push({ displayName: person.displayName, character: characterName(c), addon: c.addon, main: characterName(main), rankName: c.rankName! });
  }
  out.alts.sort((a, b) => a.displayName.localeCompare(b.displayName) || a.character.localeCompare(b.character));
  out.swaps.sort((a, b) => a.displayName.localeCompare(b.displayName));
  out.mainAway.sort((a, b) => a.displayName.localeCompare(b.displayName));
  return out;
}

/**
 * The rest of the ladder (8 Dec 2026). Like the first rule: only a member in Discord, only their main when they chose one, the
 * character that has held the step's rank longest decides; a member in a pending main swap is skipped. Alt and Mute ranks never.
 */
export function planSteps(people: readonly PromotionPerson[], steps: readonly PromotionStep[], now: number, skip: ReadonlySet<string> = new Set(), rule: Pick<PromotionRule, "minVoiceMinutes"> = DEFAULT_PROMOTION_RULE): PromotionStepPlan[] {
  const fresh = (at: Date | null) => at !== null && now - at.getTime() <= RANK_MAX_AGE_MS;
  return steps.filter((step) => !isNeverPromotedRank(step.fromRank) && !isNeverPromotedRank(step.toRank)).map((step) => {
    const out: PromotionStepPlan = { step, ready: [], waiting: [] };
    for (const person of people) {
      if (skip.has(person.discordUserId) || !person.inDiscord) continue;
      const hasMain = person.characters.some((c) => c.isMain);
      const atRank = person.characters.filter((c) => same(c.rankName, step.fromRank) && fresh(c.rankAt) && (!hasMain || c.isMain));
      if (!atRank.length) continue;
      const best = [...atRank].sort((a, b) => (a.since?.getTime() ?? now) - (b.since?.getTime() ?? now) || Number(b.isMain) - Number(a.isMain))[0]!;
      const days = Math.floor((now - (best.since?.getTime() ?? now)) / DAY);
      const raids = Math.max(0, Math.floor(person.raids ?? 0));
      const levelOk = step.minLevel === null || (best.level !== null && best.level >= step.minLevel);
      const raidsOk = raids >= step.minRaids;
      const coreOk = step.requireCore !== true || person.inCore === true;
      const voice = Math.max(0, Math.floor(person.voiceMinutes ?? 0));
      const voiceOk = step.requireFirstRule !== true || rule.minVoiceMinutes <= 0 || voice >= rule.minVoiceMinutes;
      if (days >= step.minDays && levelOk && raidsOk && coreOk && voiceOk) out.ready.push({ discordUserId: person.discordUserId, displayName: person.displayName, character: characterName(best), addon: best.addon, days, level: best.level });
      else {
        const reason = [levelOk ? "" : `level:${best.level ?? 0}:${step.minLevel}`, raidsOk ? "" : `raids:${raids}:${step.minRaids}`, coreOk ? "" : "core", voiceOk ? "" : `voice:${voice}:${rule.minVoiceMinutes}`].filter(Boolean).join(",");
        out.waiting.push({ displayName: person.displayName, character: characterName(best), addon: best.addon, daysLeft: Math.max(0, step.minDays - days), ...(reason ? { reason } : {}) });
      }
    }
    out.ready.sort((a, b) => b.days - a.days || a.displayName.localeCompare(b.displayName));
    out.waiting.sort((a, b) => a.daysLeft - b.daysLeft || a.displayName.localeCompare(b.displayName));
    return out;
  });
}

export function planPromotions(input: { people: readonly PromotionPerson[]; unclaimed: readonly { name: string; addon?: string | undefined; displayName?: string | null; level: number | null; rankName: string | null; rankAt: Date | null }[]; rule: PromotionRule; steps?: readonly PromotionStep[]; now?: Date }): PromotionPlan {
  const now = (input.now ?? new Date()).getTime();
  const fresh = (at: Date | null) => at !== null && now - at.getTime() <= RANK_MAX_AGE_MS;
  const plan: PromotionPlan = { ready: [], left: [], unclaimed: [], waiting: [], newMembers: [], ...planAlts(input.people, now) };
  const swapped = new Set(plan.swaps.map((w) => w.discordUserId));
  if (input.steps?.length) plan.steps = planSteps(input.people, input.steps, now, swapped, input.rule);
  // Never promote out of an alt or mute rank, whatever the rule says.
  if (isNeverPromotedRank(input.rule.fromRank)) return plan;
  const key = (n: string | undefined) => cleanCharacterName(n ?? "").trim().toLowerCase();
  const altJoins = altIsJoinRank(input.people, now);
  const linkedNames = new Set(input.people.flatMap((p) => p.characters.flatMap((c) => [key(c.name), key(c.addon)])).filter(Boolean));
  for (const person of input.people) {
    if (swapped.has(person.discordUserId)) continue; // the swap suggestion replaces any promotion for this member
    const joined = altJoins ? newMemberInAltRank(person.characters, now) : undefined;
    if (joined) {
      // Their days count from joining: observeRanks and dateRanksFromLog keep the Alt rank's date when they move up (keepsDate).
      const days = Math.max(0, Math.floor((now - (joined.since?.getTime() ?? now)) / DAY));
      const have = Math.max(0, Math.floor(person.voiceMinutes ?? 0));
      const readyAfterMove = person.inDiscord && days >= input.rule.minDays && (input.rule.minLevel === null || (joined.level !== null && joined.level >= input.rule.minLevel))
        && (input.rule.minVoiceMinutes <= 0 || have >= input.rule.minVoiceMinutes);
      plan.newMembers.push({ displayName: person.displayName, character: characterName(joined), addon: joined.addon, level: joined.level, days, readyAfterMove });
      continue;
    }
    // A member with a main: only the main is promoted; their other characters are alts even at the starting rank.
    const hasMain = person.characters.some((c) => c.isMain);
    const atRank = person.characters.filter((c) => same(c.rankName, input.rule.fromRank) && fresh(c.rankAt) && !isAltRank(c.rankName) && (!hasMain || c.isMain));
    if (!atRank.length) continue;
    // The character that has been at the rank longest (ties: the main) decides.
    const best = [...atRank].sort((a, b) => (a.since?.getTime() ?? now) - (b.since?.getTime() ?? now) || Number(b.isMain) - Number(a.isMain))[0]!;
    if (!person.inDiscord) { plan.left.push({ displayName: person.displayName, character: characterName(best) }); continue; }
    const days = Math.floor((now - (best.since?.getTime() ?? now)) / DAY);
    const levelOk = input.rule.minLevel === null || (best.level !== null && best.level >= input.rule.minLevel);
    const have = Math.max(0, Math.floor(person.voiceMinutes ?? 0));
    const voiceOk = input.rule.minVoiceMinutes <= 0 || have >= input.rule.minVoiceMinutes;
    if (days >= input.rule.minDays && levelOk && voiceOk) plan.ready.push({ discordUserId: person.discordUserId, displayName: person.displayName, character: characterName(best), addon: best.addon, days, level: best.level });
    else plan.waiting.push({ displayName: person.displayName, character: characterName(best), addon: best.addon, daysLeft: Math.max(0, input.rule.minDays - days), ...(voiceOk ? {} : { reason: `voice:${have}:${input.rule.minVoiceMinutes}` }) });
  }
  for (const row of input.unclaimed) {
    if (!fresh(row.rankAt)) continue;
    const name = characterName(row as { name: string; displayName?: string | null });
    if (same(row.rankName, input.rule.fromRank) && !isAltRank(row.rankName)) plan.unclaimed.push({ name, addon: row.addon, level: row.level });
    // An unclaimed roster character in an alt rank that is no linked member's character: a new member nobody has linked yet.
    else if (altJoins && isAltRank(row.rankName) && !knownOfficerLevel(row.rankName, null) && !linkedNames.has(key(name)) && !linkedNames.has(key(row.addon)))
      plan.newMembers.push({ displayName: null, character: name, addon: row.addon, level: row.level, days: null, readyAfterMove: false });
  }
  plan.ready.sort((a, b) => b.days - a.days || a.displayName.localeCompare(b.displayName));
  plan.left.sort((a, b) => a.displayName.localeCompare(b.displayName));
  plan.unclaimed.sort((a, b) => a.name.localeCompare(b.name));
  plan.waiting.sort((a, b) => a.daysLeft - b.daysLeft || a.displayName.localeCompare(b.displayName));
  plan.newMembers.sort((a, b) => (b.days ?? -1) - (a.days ?? -1) || a.character.localeCompare(b.character));
  return plan;
}

type Db = Pick<PrismaClient, "guild" | "guildSettings" | "character" | "characterRankSeen" | "member" | "unclaimedCharacter" | "memberVoiceHour"> & Partial<Pick<PrismaClient, "raidAttendance" | "raidCoreMember">>;

export function ruleFrom(settings: { promotionEnabled?: boolean | null; promotionFromRank?: string | null; promotionMinDays?: number | null; promotionMinLevel?: number | null; promotionRequireLink?: boolean | null; promotionMinVoiceMinutes?: number | null } | null | undefined): PromotionRule {
  return { enabled: settings?.promotionEnabled !== false, fromRank: settings?.promotionFromRank?.trim() || DEFAULT_PROMOTION_RULE.fromRank, minDays: settings?.promotionMinDays ?? DEFAULT_PROMOTION_RULE.minDays, minLevel: settings?.promotionMinLevel ?? null, requireLink: settings?.promotionRequireLink !== false, minVoiceMinutes: Math.max(0, settings?.promotionMinVoiceMinutes ?? DEFAULT_PROMOTION_RULE.minVoiceMinutes) };
}

/**
 * Records when each linked character's current rank was first seen. A changed rank starts over; a new row starts at the link date.
 * Exception (owner, 2 Dec 2026): a character leaving an alt rank for a real rank keeps its date, so a new member who landed in the
 * Alt rank counts their days from joining, not from the officer's move (keepsDate).
 */
export async function observeRanks(db: Pick<PrismaClient, "character" | "characterRankSeen">, guildId: string, now = new Date()): Promise<void> {
  const characters = await db.character.findMany({
    where: { member: { guildId, status: "ACTIVE", isTest: false }, guildRankName: { not: null } },
    select: { id: true, guildRankName: true, createdAt: true, rankSeen: { select: { rankName: true, since: true } } }
  });
  for (const c of characters) {
    const rankName = c.guildRankName!;
    if (c.rankSeen?.rankName === rankName) continue;
    const since = c.rankSeen ? (keepsDate(c.rankSeen.rankName, rankName) && c.rankSeen.since ? c.rankSeen.since : now) : c.createdAt;
    await db.characterRankSeen.upsert({ where: { characterId: c.id }, create: { characterId: c.id, rankName, since }, update: { rankName, since } });
  }
}

export async function loadPromotionPlan(db: Db, discordGuild: Pick<DiscordGuild, "members" | "memberCount">, guildId: string, edition: string, now = new Date()): Promise<{ plan: PromotionPlan; rule: PromotionRule; steps: PromotionStep[] }> {
  const settings = await db.guildSettings.findUnique({ where: { guildId } });
  // The ladder after the first rule: the default steps for now (8 Dec 2026). promotionSteps is read when a server stores its own.
  const steps = stepsFrom((settings as { promotionSteps?: unknown } | null)?.promotionSteps);
  // A client without the voice table (a test fake, an old schema) cannot measure voice: the voice condition is skipped.
  const rule = { ...ruleFrom(settings), ...(db.memberVoiceHour ? {} : { minVoiceMinutes: 0 }) };
  await observeRanks(db, guildId, now);
  await cacheAllMembers(discordGuild).catch(() => undefined);
  const [people, unclaimed] = await Promise.all([
    db.member.findMany({
      where: { guildId, status: "ACTIVE", isTest: false, characters: { some: { gameEdition: edition, guildRankName: { not: null } } } },
      select: { id: true, discordUserId: true, displayName: true, characters: { where: { gameEdition: edition }, select: { name: true, realm: true, displayName: true, level: true, guildRankName: true, guildRankIndex: true, guildRankAt: true, isMain: true, mainChosenAt: true, rankSeen: { select: { since: true } } } } }
    }),
    db.unclaimedCharacter.findMany({ where: { guildId, gameEdition: edition, guildRankName: { not: null } }, select: { name: true, realm: true, displayName: true, level: true, guildRankName: true, guildRankAt: true } })
  ]);
  // Raw voice time, all of it kept (services/voice-time.ts: solo time counts, the AFK channel does not); a Discord account's alts share it.
  const voice = new Map<string, number>();
  if (rule.minVoiceMinutes > 0 && people.length && db.memberVoiceHour) {
    const rows = await db.memberVoiceHour.groupBy({ by: ["userId"], where: { guildId, userId: { in: people.map((p) => p.discordUserId) }, ...promotionVoiceSince(now) }, _sum: { seconds: true } });
    for (const row of rows) voice.set(row.userId, Math.floor((row._sum.seconds ?? 0) / 60));
  }
  // Guild raids attended over the last 30 days (present, late or benched; test raids never count), for the ladder's raid steps.
  const raids = new Map<string, number>();
  if (steps.some((s) => s["minRaids"] > 0) && people.length && db.raidAttendance) {
    const rows = await db.raidAttendance.groupBy({ by: ["memberId"], where: { memberId: { in: people.map((p) => p.id) }, status: { in: ["PRESENT", "LATE", "BENCHED"] },
      raid: { guildId, isTest: false, scheduledAt: { gte: new Date(now.getTime() - PROMOTION_RAID_DAYS * DAY), lte: now } } }, _count: { _all: true } });
    for (const row of rows) raids.set(row.memberId, row._count._all);
  }
  // Raid core rosters (not on trial, core not archived), for steps that need a core.
  const inCore = new Set<string>();
  if (steps.some((s) => s.requireCore) && people.length && db.raidCoreMember) {
    const rows = await db.raidCoreMember.findMany({ where: { memberId: { in: people.map((p) => p.id) }, trial: false, core: { guildId, archivedAt: null } }, select: { memberId: true } });
    for (const row of rows) inCore.add(row.memberId);
  }
  const book = fullNameBook([...people.flatMap((p) => p.characters), ...unclaimed]);
  const plan = planPromotions({
    people: people.map((p) => ({ discordUserId: p.discordUserId, displayName: p.displayName, inDiscord: discordGuild.members.cache.has(p.discordUserId), voiceMinutes: voice.get(p.discordUserId) ?? 0, raids: raids.get(p.id) ?? 0, inCore: inCore.has(p.id),
      characters: p.characters.map((c) => ({ addon: addonName(c.name, c.realm), name: displayCharacterName(c, book), level: c.level, rankName: c.guildRankName, rankIndex: c.guildRankIndex, rankAt: c.guildRankAt, since: c.rankSeen?.since ?? null, isMain: c.isMain, mainChosen: c.isMain && c.mainChosenAt != null })) })),
    unclaimed: unclaimed.map((u) => ({ name: displayCharacterName(u, book), addon: addonName(u.name, u.realm), displayName: null, level: u.level, rankName: u.guildRankName, rankAt: u.guildRankAt })),
    rule, steps, now
  });
  return { plan, rule, steps };
}

export function formatPromotionPlan(plan: PromotionPlan, rule: PromotionRule, lang: "en" | "fr"): string {
  const t = (en: string, fr: string) => lang === "fr" ? fr : en;
  const list = (items: string[], empty = "—") => items.length ? items.slice(0, 20).join("\n") + (items.length > 20 ? `\n+${items.length - 20}` : "") : empty;
  const rule1 = t(`Rule: rank **${rule.fromRank}** for ${rule.minDays}+ days${rule.minLevel ? `, level ${rule.minLevel}+` : ""}, in Discord with a linked character${rule.minVoiceMinutes > 0 ? `, ${formatVoiceDuration(rule.minVoiceMinutes)} in voice in total` : ""}.`, `Règle : rang **${rule.fromRank}** depuis ${rule.minDays}+ jours${rule.minLevel ? `, niveau ${rule.minLevel}+` : ""}, dans Discord avec un personnage lié${rule.minVoiceMinutes > 0 ? `, ${formatVoiceDuration(rule.minVoiceMinutes)} en vocal au total` : ""}.`);
  return [rule1, "",
    `**${t("Ready to promote", "Prêts à être promus")}** (${plan.ready.length})`, list(plan.ready.map((r) => `• ${r.displayName} — ${cleanCharacterName(r.character)}${r.level ? ` ${r.level}` : ""} · ${r.days} ${t("days", "jours")}`)), "",
    ...(plan.newMembers.length ? [`**${t(`New members in the Alt rank → move to ${rule.fromRank}`, `Nouveaux membres au rang Alt → passer à ${rule.fromRank}`)}** (${plan.newMembers.length})`,
      list(plan.newMembers.map((n) => `• ${n.displayName ? `${n.displayName} — ` : ""}${cleanCharacterName(n.character)}${n.level ? ` ${n.level}` : ""}`
        + (n.days !== null ? ` · ${t(`${n.days} days in the guild`, `${n.days} jours dans la guilde`)}` : ` · ${t("no Discord link", "aucun lien Discord")}`)
        + (n.readyAfterMove ? ` · ${t("ready for the next rank after the move", "prêt pour le rang suivant après le passage")}` : "")
        + ` · \`/gpromote ${n.addon ?? cleanCharacterName(n.character)}\``)), ""] : []),
    `**${t("Not in Discord yet", "Pas encore dans Discord")}** (${plan.left.length + plan.unclaimed.length})`,
    list([...plan.left.map((r) => `• ${cleanCharacterName(r.character)} (${t("left the server", "a quitté le serveur")}: ${r.displayName})`), ...plan.unclaimed.map((r) => `• ${r.name}${r.level ? ` ${r.level}` : ""} (${t("no Discord link", "aucun lien Discord")})`)]), "",
    ...(plan.swaps.length ? [`**${t("Main changed: swap ranks", "Principal changé : échanger les rangs")}** (${plan.swaps.length})`, list(plan.swaps.map((w) => t(`• ${cleanCharacterName(w.newMain)} is now ${w.displayName}'s main: give ${cleanCharacterName(w.newMain)} rank ${w.oldRankName} and move ${cleanCharacterName(w.oldMain)} to the Alt rank`, `• ${cleanCharacterName(w.newMain)} est maintenant le principal de ${w.displayName} : donne à ${cleanCharacterName(w.newMain)} le rang ${w.oldRankName} et passe ${cleanCharacterName(w.oldMain)} au rang Alt`))), ""] : []),
    ...(plan.alts.length ? [`**${t("Alts to move to the Alt rank", "Alts à passer au rang Alt")}** (${plan.alts.length})`, list(plan.alts.map((a) => `• ${cleanCharacterName(a.character)} — ${t("alt of", "alt de")} ${cleanCharacterName(a.main)} (${a.rankName})`)), ""] : []),
    ...(plan.mainAway.length ? [`**${t("Main not in the guild (nothing suggested)", "Principal hors de la guilde (rien de suggéré)")}** (${plan.mainAway.length})`, list(plan.mainAway.map((a) => `• ${a.displayName} — ${cleanCharacterName(a.main)}`)), ""] : []),
    `**${t("Not yet", "Pas encore")}** (${plan.waiting.length})`, list(plan.waiting.slice(0, 10).map((r) => `• ${r.displayName} — ${cleanCharacterName(r.character)} · ${[r.daysLeft > 0 ? t(`${r.daysLeft} day(s) left`, `${r.daysLeft} jour(s) restant(s)`) : "", describeReason(r.reason, lang)].filter(Boolean).join(" · ") || "—"}`))
  ].join("\n").slice(0, 3900);
}

/** One ladder step's conditions in one line: "30+ days, level 60+, 3 raids in 30 days". The ladder is in game only (owner, 8 Dec 2026):
 *  the Discord list and weekly post stay on the first rule; this line is for diagnostics and tests. */
export function stepRuleText(step: PromotionStep, lang: "en" | "fr"): string {
  const t = (en: string, fr: string) => lang === "fr" ? fr : en;
  const parts = [step.minDays > 0 ? t(`${step.minDays}+ days`, `${step.minDays}+ jours`) : "", step.minLevel ? t(`level ${step.minLevel}+`, `niveau ${step.minLevel}+`) : "",
    step.minRaids > 0 ? t(`${step.minRaids} raids in ${PROMOTION_RAID_DAYS} days`, `${step.minRaids} raids en ${PROMOTION_RAID_DAYS} jours`) : "",
    step.requireCore ? t("on a raid core", "dans un core de raid") : "",
    step.requireFirstRule ? t("still meets the first rule (link, voice)", "remplit encore la première règle (lien, vocal)") : ""].filter(Boolean);
  return parts.length ? parts.join(", ") : t("officer's choice", "au choix des officiers");
}

// The weekly post: one message in the officer channel (or the log channel) when someone is ready or a new member waits in the Alt rank. On by default,
// at most once every 7 days, never when the list is empty.
export async function postWeeklyPromotions(db: Db & Pick<PrismaClient, "guildSettings">, discordGuild: DiscordGuild, now = new Date()): Promise<boolean> {
  const guild = await db.guild.findUnique({ where: guildWhere(discordGuild.id), select: { id: true, gameEdition: true, settings: true } });
  const settings = guild?.settings;
  if (!guild || !settings || settings.promotionEnabled === false || settings.promotionWeeklyEnabled === false) return false;
  if (settings.promotionLastPostAt && now.getTime() - settings.promotionLastPostAt.getTime() < 7 * DAY - 3_600_000) return false;
  const channelId = settings.promotionChannelId ?? settings.logChannelId;
  if (!channelId) return false;
  const { plan, rule } = await loadPromotionPlan(db, discordGuild, guild.id, guild.gameEdition ?? "forever", now);
  if (!plan.ready.length && !plan.newMembers.length) return false;
  const channel = await discordGuild.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased() || !("send" in channel)) return false;
  const lang = settings.language === "fr" ? "fr" : "en";
  const embed = new EmbedBuilder().setColor(BRAND.colors.good).setTitle(lang === "fr" ? "⬆️ Promotions possibles" : "⬆️ Ready to promote").setDescription(formatPromotionPlan(plan, rule, lang));
  await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
  await db.guildSettings.update({ where: { guildId: guild.id }, data: { promotionLastPostAt: now } });
  return true;
}

export async function postAllWeeklyPromotions(db: Db, guilds: Iterable<DiscordGuild>, report: (error: unknown) => void): Promise<void> {
  for (const guild of guilds) await forEachGuildScope(db as PrismaClient, guild.id, () => postWeeklyPromotions(db, guild)).catch(report);
}

/** The officer-log line for one promotion (server language). */
export function promotionLogLine(name: string, rankName: string, lang: "en" | "fr"): string {
  return lang === "fr" ? `⬆️ ${name} a été promu(e) au rang ${rankName}.` : `⬆️ ${name} was promoted to ${rankName}.`;
}

/** The public congratulations (19 Nov 2026), server language. `who` is a mention or a plain name. */
export function promotionCongratsText(who: string, rankName: string, lang: "en" | "fr"): string {
  // The character is not repeated here: the mention already shows the member's "Discord (Main)" name and the card carries the character.
  return cheerLine(lang, "promotion", `${who}:${rankName}`, { who, rank: rankName });
}

type CongratsDb = Pick<PrismaClient, "guildSettings" | "member" | "discordJob" | "communitySeason" | "communityHonors">;
export interface PromotionEvent { name: string; rankName: string; memberId?: string | null }

// The channel lookups moved to wow-chat.ts (21 Nov 2026), shared with the guild bank donor cards; re-exported for existing callers.
export { findCommunityChatChannelId, guildChannelLikes, type ChannelLike } from "./wow-chat.js";

/**
 * Where the congratulations go: the channel an officer chose for them (28 Dec 2026, /officer promotion rule congrats_channel), else the WoW
 * chat channel (owner request, 21 Nov 2026; wow-chat.ts: the officer's choice, else chat-wow and similar names, else the community chat,
 * else the season announcements or hall-of-fame channel). `channels` is the server's channel list; a chosen channel no longer in a
 * non-empty list (deleted), or one the bot cannot post in, is passed over.
 */
export async function promotionCongratsChannel(db: WowChatDb, guildId: string, channels: Iterable<ChannelLike> = [], postable?: Postable): Promise<string | null> {
  const all = [...channels];
  const chosen = (await db.guildSettings?.findUnique({ where: { guildId }, select: { promotionCongratsChannelId: true } }).catch(() => null))?.promotionCongratsChannelId;
  if (chosen && (!all.length || all.some((c) => c.id === chosen)) && (!postable || await postable(chosen))) return chosen;
  return wowChatChannel(db, guildId, all, postable);
}

/**
 * One public post per promoted member (owner request, 19 Nov 2026): on by default, officers switch it off with
 * `/officer promotion rule congrats:false`. Never for the Alt rank (alts are not promotions). Goes to the channel
 * officers chose for them, else the WoW chat channel (promotionCongratsChannel). Queued as a Discord job whose
 * key is the member, the rank and the day, so the same promotion seen in two uploads is posted once. Pings only the linked member.
 */
export async function postPromotionCongrats(db: CongratsDb, discordGuild: Pick<DiscordGuild, "members"> & Parameters<typeof guildChannelLikes>[0], guildId: string, promotions: readonly PromotionEvent[], now = new Date()): Promise<number> {
  const settings = await db.guildSettings.findUnique({ where: { guildId }, select: { language: true, promotionCongratsEnabled: true } });
  if (settings?.promotionCongratsEnabled === false) return 0;
  const todo = promotions.filter((p) => p.memberId && !isAltRank(p.rankName)).slice(0, 10);
  if (!todo.length) return 0;
  const channelId = await promotionCongratsChannel(db, guildId, guildChannelLikes(discordGuild), guildPostable(discordGuild as never));
  if (!channelId) return 0;
  const members = await db.member.findMany({ where: { id: { in: todo.map((p) => p.memberId!) } }, select: { id: true, discordUserId: true, displayName: true } });
  const lang = settings?.language === "fr" ? "fr" : "en";
  let posted = 0;
  for (const p of todo) {
    const member = members.find((m) => m.id === p.memberId);
    if (!member) continue;
    if (await queuePromotionCongrats(db, guildId, channelId, lang, { userId: member.discordUserId, memberName: member.displayName, name: p.name, rankName: p.rankName, at: now })) posted++;
  }
  return posted;
}

/** True when a job whose key is `<prefix><YYYY-MM-DD>` exists within 7 days of `at` (the day granularity adds one day of slack). */
async function hasNearJob(db: Pick<PrismaClient, "discordJob">, guildId: string, prefix: string, at: Date): Promise<boolean> {
  const near = await db.discordJob.findMany({ where: { guildId, key: { startsWith: prefix } }, select: { key: true } });
  return near.some((j) => Math.abs(Date.parse(`${j.key.slice(prefix.length)}T00:00:00Z`) - at.getTime()) <= 7 * 86_400_000 + 86_400_000);
}

/**
 * Queues the officer-log promotion line unless the same character and rank already have one within 7 days (20 Nov 2026: the same line
 * appeared twice, hours apart, when a stale relayed copy lowered the stored rank in between). One mechanism for dedupe and delivery:
 * a MESSAGE job keyed `promotion-log:<character>:<rank>:<day>`. Returns false when skipped.
 */
export async function queuePromotionLog(db: Pick<PrismaClient, "discordJob">, guildId: string, channelId: string, lang: "en" | "fr",
  p: { name: string; rankName: string; at: Date }): Promise<boolean> {
  const prefix = `promotion-log:${cleanCharacterName(p.name).trim().toLowerCase()}:${p.rankName.trim().toLowerCase()}:`;
  if (await hasNearJob(db, guildId, prefix, p.at)) return false;
  await enqueueDiscordJob(db, guildId, `${prefix}${p.at.toISOString().slice(0, 10)}`, "MESSAGE", { channelId, message: { content: promotionLogLine(cleanCharacterName(p.name), p.rankName, lang) } });
  return true;
}

/**
 * Queues one congratulations post (text with the ping, plus the rank-tier card) unless the same member and rank already have one that day.
 * Shared by the live upload path and scripts/announce-recent-promotions.ts, so both dedupe on the same job key. Returns false when skipped.
 */
export async function queuePromotionCongrats(db: Pick<PrismaClient, "discordJob">, guildId: string, channelId: string, lang: "en" | "fr",
  p: { userId: string; memberName: string; name: string; rankName: string; at: Date }, notBefore?: Date): Promise<boolean> {
  if (!/^\d{17,20}$/.test(p.userId) || isAltRank(p.rankName)) return false;
  const prefix = `promotion-congrats:${p.userId}:${p.rankName.trim().toLowerCase()}:`, key = `${prefix}${p.at.toISOString().slice(0, 10)}`;
  // The live path keys on the upload day and the backfill on the event day (hours apart at best): any job for the same member and rank within 7 days counts as the same promotion.
  if (await hasNearJob(db, guildId, prefix, p.at)) return false;
  const character = cleanCharacterName(p.name);
  const text = promotionCongratsText(`<@${p.userId}>`, p.rankName, lang);
  const card = promotionCard(lang, { name: p.memberName, character, rank: p.rankName });
  await enqueueDiscordJob(db, guildId, key, "MESSAGE", { channelId, message: { content: text }, mentionUsers: [p.userId], card: JSON.parse(JSON.stringify(card)),
    cardOnly: { content: text, embeds: [textlessEmbed(0xd4af37)] } }, notBefore);
  return true;
}

/** Officer log line for each promotion (at most 10 per upload, once per character and rank within 7 days), plus the public congratulations when the caller gives the database. */
export async function announcePromotions(discordGuild: DiscordGuild, promotions: readonly PromotionEvent[], congrats?: { db: CongratsDb; guildId: string }, now = new Date()): Promise<void> {
  if (congrats) {
    const settings = await congrats.db.guildSettings.findUnique({ where: { guildId: congrats.guildId }, select: { language: true, logChannelId: true } }).catch(() => null);
    const logChannelId = (settings as { logChannelId?: string | null } | null)?.logChannelId;
    if (logChannelId) {
      const lang = settings?.language === "fr" ? "fr" : "en";
      for (const p of promotions.slice(0, 10)) await queuePromotionLog(congrats.db, congrats.guildId, logChannelId, lang, { name: p.name, rankName: p.rankName, at: now })
        .catch((error) => console.error("Promotion log failed", error));
    }
  } else for (const p of promotions.slice(0, 10)) await postToLogChannel(discordGuild, (lang) => promotionLogLine(cleanCharacterName(p.name), p.rankName, lang));
  if (congrats) await postPromotionCongrats(congrats.db, discordGuild, congrats.guildId, promotions, now).catch((error) => console.error("Promotion congratulations failed", error));
}

/** Release times for a backfill: card i of n at start + i * hours / n (the first right away); undefined entries mean "now". */
export function spreadSchedule(count: number, hours: number, start = new Date()): (Date | undefined)[] {
  if (!(hours > 0) || count <= 0) return Array.from({ length: Math.max(count, 0) }, () => undefined);
  const step = (hours * 3_600_000) / count;
  return Array.from({ length: count }, (_, i) => new Date(start.getTime() + Math.round(i * step)));
}
