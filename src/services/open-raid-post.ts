import type { PrismaClient } from "../generated/prisma/client.js";
import { asLang, t, type Lang } from "../i18n.js";
import { MemberAnswerError } from "./member-answer.js";
import { DEFAULT_OPEN_RAID_LOOT, OPEN_RAID_LOOT, OPEN_RAIDS_PER_MEMBER, isOpenRaidLoot, lootLabel } from "./open-raid.js";
import { raidPresetsForEdition } from "./raid-presets.js";
import { WhenError, nextDays, readWhen, whenLabel, type When } from "./raid-time.js";
import type { RaidService } from "./raid.js";

// Posting an open raid from anywhere (Kevin, 31 December 2026: "make open raids available for members also to create", roadmap FR1).
// Discord's group finder form (commands/finder-raid.ts), the phone (mobile-v1/open-raid.ts) and the addon (finder-addon.ts, a group post
// that names a raid) all make the raid here, with the rules of /raid open: an open raid never has a core, goes to the raid signup channel,
// and a member has at most two planned at a time. Core raids are never made here: they stay with the people who run a core, in Discord.

export const OPEN_RAID_DAYS = 14;
const pick = (lang: Lang, en: string, fr: string) => (lang === "fr" ? fr : en);
export interface OpenRaidPreset { id: string; name: string; raidSize: number }

type RefusalDb = Pick<PrismaClient, "raid">;
export interface OpenRaidSettings { openRaidsLeadersOnly?: boolean | null; raidSignupChannelId?: string | null; timezone?: string | null; language?: string | null }

/** Why this person can't post an open raid right now, or null. Raid Leaders and above always can. */
export async function openRaidRefusalFor(db: RefusalDb, guildId: string, userId: string, leads: boolean, settings: OpenRaidSettings | null, lang: Lang): Promise<string | null> {
  if (leads) return null;
  if (settings?.openRaidsLeadersOnly) return t(lang, "openRaid.leadersOnly");
  const planned = await db.raid.count({ where: { guildId, open: true, createdBy: userId, status: { in: ["PLANNED", "ACTIVE"] }, isTest: false } });
  return planned >= OPEN_RAIDS_PER_MEMBER ? t(lang, "openRaid.tooMany", { count: planned }) : null;
}

export const noSignupChannel = (lang: Lang) => pick(lang, "This server has no raid signup channel yet, so nobody would see the raid. Ask an officer to set one.",
  "Ce serveur n'a pas encore de salon d'inscription aux raids, donc personne ne verrait le raid. Demande à un officier d'en choisir un.");

/** "Barrow Deeps", or "10-player raid" for a size without a raid of its own. Raid names stay English in every language. */
export const openRaidName = (preset: OpenRaidPreset, lang: Lang) =>
  preset.id.startsWith("group") ? pick(lang, `${preset.raidSize}-player raid`, `Raid à ${preset.raidSize} joueurs`) : preset.name;

export interface NewOpenRaid { guildId: string; memberId: string; userId: string; preset: OpenRaidPreset; when: When; loot?: unknown; note?: string | undefined; lang: Lang }

/** Makes the raid, led by whoever posts it. The same raid sent twice (two quick presses, a phone that retries) is refused. */
export async function createOpenRaid(db: RefusalDb, raids: Pick<RaidService, "create">, input: NewOpenRaid) {
  const { guildId, userId, lang } = input, title = openRaidName(input.preset, lang);
  if (await db.raid.findFirst({ where: { guildId, open: true, createdBy: userId, scheduledAt: input.when.start, title, status: "PLANNED", isTest: false }, select: { id: true } })) {
    throw new MemberAnswerError(pick(lang, "You already posted this raid for that time.", "Tu as déjà publié ce raid à cette heure."));
  }
  const loot = isOpenRaidLoot(input.loot) ? input.loot : null;
  return raids.create({
    guildId, title, scheduledAt: input.when.start, plannedEndAt: input.when.end, createdBy: userId, open: true, preset: input.preset.id, leaderMemberId: input.memberId,
    lootMethod: loot ?? DEFAULT_OPEN_RAID_LOOT, ...(loot ? {} : { lootDefault: true }), ...(input.note ? { description: input.note } : {})
  });
}

type PostDb = Pick<PrismaClient, "member" | "guildSettings" | "raid">;
const GUILD_ID = /^\d{5,25}$/;
const clean = (value: unknown, max: number) => typeof value === "string" ? value.replace(/\p{Cc}+/gu, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";

/** The active member and the server's settings, or null for anyone else. */
async function memberIn(db: PostDb, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean) {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !allows(guildDiscordId)) return null;
  const member = await db.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: guildDiscordId } }, select: { id: true, guildId: true } });
  if (!member) return null;
  const settings = await db.guildSettings.findUnique({ where: { guildId: member.guildId }, select: { openRaidsLeadersOnly: true, raidSignupChannelId: true, timezone: true, language: true } });
  return { member, settings, zone: settings?.timezone ?? "America/Toronto" };
}

export interface OpenRaidForm {
  /** Why I can't post one here right now (in my phone's language), or null. */
  refusal: string | null;
  raids: { id: string; name: string; size: number; tanks: number; healers: number; dps: number }[];
  loot: { id: string; name: string }[];
  defaultLoot: string;
  days: { value: string; label: string }[];
  timeZone: string;
}

/** What the phone's form offers: the raids, the loot methods, the next two weeks in the server's time zone, and whether I may post. */
export async function openRaidFormFor(db: PostDb, discordUserId: string, guildDiscordId: unknown, leads: boolean, lang: Lang, allows: (id: string) => boolean = () => true, now = new Date()): Promise<OpenRaidForm | null> {
  const found = await memberIn(db, discordUserId, guildDiscordId, allows);
  if (!found) return null;
  const { member, settings, zone } = found;
  return {
    refusal: await openRaidRefusalFor(db, member.guildId, discordUserId, leads, settings, lang) ?? (settings?.raidSignupChannelId ? null : noSignupChannel(lang)),
    raids: raidPresetsForEdition().map(row => ({ id: row.id, name: row.id.startsWith("group") ? pick(lang, `${row.raidSize} players`, `${row.raidSize} joueurs`) : row.name,
      size: row.raidSize, tanks: row.tankLimit, healers: row.healerLimit, dps: row.dpsLimit })),
    loot: OPEN_RAID_LOOT.map(id => ({ id, name: lootLabel(lang, id)! })), defaultLoot: DEFAULT_OPEN_RAID_LOOT,
    days: nextDays(zone, OPEN_RAID_DAYS, lang, now), timeZone: zone
  };
}

export interface OpenRaidBody { guildDiscordId?: unknown; raid?: unknown; day?: unknown; time?: unknown; half?: unknown; loot?: unknown; note?: unknown }
export type OpenRaidRefusalCode = "raid" | "time" | "half" | "refused";
export type OpenRaidOutcome =
  | { status: "ok"; guildId: string; raid: { id: string; title: string; at: string; end: string | null } }
  /** A bare "7:00" can be the morning or the evening: ask, then send the same form again with `half`. */
  | { status: "ask"; choices: { half: "pm" | "am"; label: string }[] }
  | { status: "refused"; code: OpenRaidRefusalCode; message: string } | { status: "gone" };

/** Posts an open raid for a member. The caller draws the Discord post from the raid's id. */
export async function postOpenRaidFor(db: PostDb, raids: Pick<RaidService, "create">, discordUserId: string, body: OpenRaidBody, leads: boolean, language?: Lang,
  allows: (id: string) => boolean = () => true, now = new Date()): Promise<OpenRaidOutcome> {
  const found = await memberIn(db, discordUserId, body.guildDiscordId, allows);
  if (!found) return { status: "gone" };
  const { member, settings, zone } = found, lang = language ?? asLang(settings?.language);
  const refused = (code: OpenRaidRefusalCode, message: string): OpenRaidOutcome => ({ status: "refused", code, message: message.slice(0, 200) });
  const preset = raidPresetsForEdition().find(row => row.id === body.raid);
  if (!preset) return refused("raid", pick(lang, "Pick a raid from the list.", "Choisis un raid dans la liste."));
  const problem = await openRaidRefusalFor(db, member.guildId, discordUserId, leads, settings, lang) ?? (settings?.raidSignupChannelId ? null : noSignupChannel(lang));
  if (problem) return refused("refused", problem);
  const day = clean(body.day, 10), time = clean(body.time, 40);
  let whens: When[];
  try {
    // The day comes from its own list, so a day typed in the time box is not read twice.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !time) throw new WhenError("Pick a day and type a time, like 8pm or 20:00.", "Choisis un jour et écris une heure, comme 20h.");
    whens = readWhen(time, zone, now, { date: day });
  } catch (error) {
    if (!(error instanceof WhenError)) throw error;
    return refused("time", lang === "fr" ? error.fr : error.message);
  }
  if (whens.length > 1 && body.half !== "am" && body.half !== "pm") return { status: "ask", choices: whens.slice(0, 2).map((when, at) => ({ half: at === 0 ? "pm" as const : "am" as const, label: whenLabel(when, zone, lang, now) })) };
  const when = whens.length > 1 && body.half === "am" ? whens[1]! : whens[0]!;
  try {
    // The raid's own title and the Discord post are in the server's language, whatever the phone speaks.
    const raid = await createOpenRaid(db, raids, { guildId: member.guildId, memberId: member.id, userId: discordUserId, preset, when, loot: body.loot, note: clean(body.note, 200), lang: asLang(settings?.language) });
    return { status: "ok", guildId: member.guildId, raid: { id: raid.id, title: raid.title, at: raid.scheduledAt.toISOString(), end: when.end?.toISOString() ?? null } };
  } catch (error) {
    return refused("refused", error instanceof Error ? error.message : pick(lang, "The raid was not posted.", "Le raid n'a pas été publié."));
  }
}
