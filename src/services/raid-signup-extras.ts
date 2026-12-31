import type { Client } from "discord.js";
import type { PrismaClient, RaidRole } from "../generated/prisma/client.js";
import { pilotGuildScope } from "../hosted-pilot.js";
import { asLang, t, type Lang } from "../i18n.js";
import { specsForRole } from "./dps-kind.js";
import { displayCharacterName } from "./character-display.js";
import { discordStartsIn } from "./raid-time.js";

// Raid sign-up extras (4 December 2026, before the 9 December raid launch):
// - the raid role a member picks is remembered on the character they raid with (Character.raidRole), or on the
//   member when they have no saved character (Member.signupRole), and is the default of their next sign-up;
// - "Remind me" on the sign-up post: one private message before the start, a second click cancels it;
// - "Not signed yet": the core members who have not answered a core raid, for officers only.

type Db = Pick<PrismaClient, "character" | "member" | "raidCoreMember" | "raidSignup" | "raid" | "raidDmReminder">;

export const RAID_ROLES: RaidRole[] = ["TANK", "HEALER", "DPS"];

// The roles a class can fill in a raid. Bear druids tank in Feral on Classic talents, which the spec table counts as
// melee, so the tank classes are listed here; the last three exist on Mists Classic or Retail only. Unknown class: every role.
const TANK_CLASSES = new Set(["Warrior", "Paladin", "Druid", "Death Knight", "Monk", "Demon Hunter"]);
export function rolesForClass(className: string | null | undefined): RaidRole[] {
  if (!className) return RAID_ROLES;
  const known = specsForRole(className, "DPS").length > 0 || specsForRole(className, "HEALER").length > 0;
  if (!known) return RAID_ROLES;
  const tank = TANK_CLASSES.has(className.trim().replace(/(^|\s)\w/g, letter => letter.toUpperCase()));
  return RAID_ROLES.filter(role => role === "TANK" ? tank : specsForRole(className, role).length > 0);
}

// The character a member raids with for a role choice: the given one, else their main, else their first.
async function raidCharacter(db: Db, guildId: string, memberId: string, characterId?: string | null) {
  if (characterId) {
    const own = await db.character.findFirst({ where: { id: characterId, memberId, member: { guildId } }, select: { id: true, raidRole: true } });
    if (own) return own;
  }
  return db.character.findFirst({ where: { memberId, member: { guildId } }, orderBy: [{ isMain: "desc" }, { createdAt: "asc" }], select: { id: true, raidRole: true } });
}

// The role a member's next sign-up defaults to: the one remembered for their character (or for them, with no
// character), else the role of their spot in a raid core, else the role of their last sign-up. Null: never seen.
export async function rememberedRaidRole(db: Db, guildId: string, memberId: string, characterId?: string | null): Promise<RaidRole | null> {
  const character = await raidCharacter(db, guildId, memberId, characterId);
  if (character?.raidRole) return character.raidRole;
  const member = await db.member.findFirst({ where: { id: memberId, guildId }, select: { signupRole: true } });
  if (member?.signupRole) return member.signupRole;
  const spot = await db.raidCoreMember.findFirst({ where: { memberId, core: { guildId } }, orderBy: { addedAt: "asc" }, select: { role: true } });
  if (spot) return spot.role;
  const last = await db.raidSignup.findFirst({ where: { memberId, status: { not: "CANCELLED" }, raid: { guildId } }, orderBy: { signedUpAt: "desc" }, select: { role: true } });
  return last?.role ?? null;
}

// Saves the role on the character the member raids with, or on the member when they have none.
export async function rememberRaidRole(db: Db, guildId: string, memberId: string, role: RaidRole, characterId?: string | null): Promise<void> {
  const character = await raidCharacter(db, guildId, memberId, characterId);
  if (character) await db.character.update({ where: { id: character.id }, data: { raidRole: role } });
  else await db.member.updateMany({ where: { id: memberId, guildId }, data: { signupRole: role } });
}

// --- Remind me ---------------------------------------------------------------------------------------------------

// Minutes before the start: the guild's raid reminder time, or 60 when those reminders are off.
export const remindLeadMinutes = (raidReminderMinutes: number | null | undefined) => (raidReminderMinutes && raidReminderMinutes > 0 ? raidReminderMinutes : 60);

export type RemindToggle = { state: "on" | "off" | "sent" | "closed"; title: string; minutes: number };

// The Remind me button: on, then off on the next click. A reminder already sent stays sent.
export async function toggleRaidDmReminder(db: Db & Pick<PrismaClient, "guildSettings">, raidId: string, guildId: string, memberId: string, now = new Date()): Promise<RemindToggle> {
  const raid = await db.raid.findFirst({ where: { id: raidId, guildId }, select: { title: true, status: true, scheduledAt: true } });
  if (!raid) throw new Error("Raid not found in this guild.");
  const minutes = remindLeadMinutes((await db.guildSettings.findUnique({ where: { guildId }, select: { raidReminderMinutes: true } }))?.raidReminderMinutes);
  const base = { title: raid.title, minutes };
  const existing = await db.raidDmReminder.findUnique({ where: { raidId_memberId: { raidId, memberId } } });
  if (existing?.sentAt) return { ...base, state: "sent" };
  if (existing) {
    await db.raidDmReminder.deleteMany({ where: { raidId, memberId, sentAt: null } });
    return { ...base, state: "off" };
  }
  if (raid.status !== "PLANNED" || raid.scheduledAt.getTime() <= now.getTime()) return { ...base, state: "closed" };
  await db.raidDmReminder.upsert({ where: { raidId_memberId: { raidId, memberId } }, create: { raidId, memberId }, update: {} });
  return { ...base, state: "on" };
}

export function remindReplyText(lang: Lang, result: RemindToggle): string {
  const key = ({ on: "reply.remindOn", off: "reply.remindOff", sent: "reply.remindSent", closed: "reply.remindClosed" } as const)[result.state];
  return t(lang, key, { raid: result.title, minutes: result.minutes });
}

export function isDmReminderDue(input: { now: Date; scheduledAt: Date; minutes: number }): boolean {
  const untilStart = input.scheduledAt.getTime() - input.now.getTime();
  return untilStart > 0 && untilStart <= input.minutes * 60_000;
}

export function raidReminderDm(lang: Lang, input: { title: string; scheduledAt: Date; plannedEndAt?: Date | null; guildName: string; postUrl: string | null; signedUp: boolean }): string {
  return [
    t(lang, "dm.raidReminder", { raid: input.title, when: discordStartsIn(input, lang), guild: input.guildName }),
    ...(input.signedUp ? [] : [t(lang, "dm.raidReminderNotSigned")]),
    ...(input.postUrl ? [t(lang, "dm.raidReminderLink", { link: input.postUrl })] : [])
  ].join("\n");
}

// Every 5 minutes from main.ts (with the raid reminders). Each reminder is claimed (sentAt) before the message,
// so it goes out at most once; closed DMs are skipped quietly. A raid cancelled, started or moved past is left
// alone, and a server whose officers turned Remind me off sends nothing.
export async function runRaidDmReminders(client: Pick<Client, "users">, db: PrismaClient, now = new Date()): Promise<number> {
  const due = await db.raidDmReminder.findMany({
    where: { sentAt: null, raid: { ...pilotGuildScope, status: "PLANNED", scheduledAt: { gt: now, lte: new Date(now.getTime() + 24 * 3_600_000) } } },
    take: 500,
    select: {
      raidId: true, memberId: true,
      member: { select: { discordUserId: true, status: true } },
      raid: { select: { title: true, scheduledAt: true, plannedEndAt: true, signupChannelId: true, signupMessageId: true,
        guild: { select: { discordId: true, name: true, settings: { select: { language: true, raidReminderMinutes: true, raidRemindMe: true } } } },
        signups: { select: { memberId: true, status: true } } } }
    }
  });
  let sent = 0;
  for (const reminder of due) {
    const { raid, member } = reminder;
    const settings = raid.guild.settings;
    if (settings?.raidRemindMe === false) continue;
    if (!isDmReminderDue({ now, scheduledAt: raid.scheduledAt, minutes: remindLeadMinutes(settings?.raidReminderMinutes) })) continue;
    const claimed = await db.raidDmReminder.updateMany({ where: { raidId: reminder.raidId, memberId: reminder.memberId, sentAt: null }, data: { sentAt: now } });
    if (claimed.count !== 1) continue;
    if (member.status === "LEFT" || !/^\d{15,22}$/.test(member.discordUserId)) continue;
    const signup = raid.signups.find(row => row.memberId === reminder.memberId);
    const postUrl = raid.signupChannelId && raid.signupMessageId ? `https://discord.com/channels/${raid.guild.discordId}/${raid.signupChannelId}/${raid.signupMessageId}` : null;
    const content = raidReminderDm(asLang(settings?.language), { title: raid.title, scheduledAt: raid.scheduledAt, plannedEndAt: raid.plannedEndAt, guildName: raid.guild.name, postUrl,
      signedUp: Boolean(signup && signup.status !== "CANCELLED") });
    const delivered = await client.users.send(member.discordUserId, { content, allowedMentions: { parse: [] } }).then(() => true, () => false);
    if (delivered) sent += 1;
  }
  return sent;
}

// --- Not signed yet (officers) ----------------------------------------------------------------------------------

export interface NotSignedEntry { discordUserId: string; label: string; role: RaidRole }
export interface NotSignedList { title: string; scheduledAt: Date; core: string | null; roster: NotSignedEntry[]; bench: NotSignedEntry[]; maybe: NotSignedEntry[] }

// The members of the raid's core who have not answered at all (roster, then bench), and those who answered Maybe.
// Members who left the guild are not listed. A raid with no core has nobody to list (core: null).
export async function notSignedYet(db: Pick<PrismaClient, "raid">, raidId: string, guildId: string): Promise<NotSignedList> {
  const raid = await db.raid.findFirst({ where: { id: raidId, guildId }, select: { title: true, scheduledAt: true,
    signups: { select: { memberId: true, status: true } },
    core: { select: { name: true, members: { orderBy: [{ role: "asc" }, { addedAt: "asc" }], select: { memberId: true, role: true, bench: true,
      member: { select: { discordUserId: true, displayName: true, status: true } },
      character: { select: { memberId: true, name: true, displayName: true } } } } } } } });
  if (!raid) throw new Error("Raid not found in this guild.");
  const base = { title: raid.title, scheduledAt: raid.scheduledAt, core: raid.core?.name ?? null, roster: [], bench: [], maybe: [] };
  if (!raid.core) return base;
  const answers = new Map(raid.signups.map(signup => [signup.memberId, signup.status]));
  const list: NotSignedList = { ...base, roster: [], bench: [], maybe: [] };
  const seen = new Set<string>();
  for (const seat of raid.core.members) {
    if (seat.member.status === "LEFT" || seen.has(seat.memberId)) continue;
    seen.add(seat.memberId);
    const character = seat.character?.memberId === seat.memberId ? seat.character : null;
    const entry = { discordUserId: seat.member.discordUserId, role: seat.role,
      label: character ? `${seat.member.displayName} · ${displayCharacterName(character)}` : seat.member.displayName };
    const answer = answers.get(seat.memberId);
    if (!answer) (seat.bench ? list.bench : list.roster).push(entry);
    else if (answer === "MAYBE") list.maybe.push(entry);
  }
  return list;
}

// The officer's private answer. Mentions are shown, never pinged (the reply is ephemeral and sent without pings).
export function notSignedText(lang: Lang, list: NotSignedList, limit = 1900): string {
  const fr = lang === "fr";
  const head = `**${list.title}** · <t:${Math.floor(list.scheduledAt.getTime() / 1000)}:f>`;
  if (!list.core) return `${head}\n${fr ? "Ce raid n'a pas de core : la liste des non-inscrits vient des membres d'un core." : "This raid has no core: the not-signed list comes from a core's members."}`;
  const roleWord = (role: RaidRole) => t(lang, `role.${role}` as const);
  const line = (entry: NotSignedEntry) => /^\d{15,22}$/.test(entry.discordUserId) ? `• <@${entry.discordUserId}> ${entry.label} — ${roleWord(entry.role)}` : `• ${entry.label} — ${roleWord(entry.role)}`;
  const sections: Array<[string, NotSignedEntry[]]> = [
    [fr ? `**Pas encore répondu** (${list.roster.length})` : `**Not signed yet** (${list.roster.length})`, list.roster],
    [fr ? `**Remplaçants sans réponse** (${list.bench.length})` : `**Bench, no answer** (${list.bench.length})`, list.bench],
    [fr ? `**Peut-être** (${list.maybe.length})` : `**Maybe** (${list.maybe.length})`, list.maybe]
  ];
  if (!list.roster.length && !list.bench.length && !list.maybe.length) {
    return `${head} · ${list.core}\n✅ ${fr ? "Tout le core a répondu." : "Every core member has answered."}`;
  }
  let text = `${head} · ${list.core}`;
  let cut = 0;
  for (const [title, entries] of sections) {
    if (!entries.length) continue;
    text += `\n${title}`;
    for (const entry of entries) {
      const next = `\n${line(entry)}`;
      if (text.length + next.length > limit - 40) { cut += 1; continue; }
      text += next;
    }
  }
  if (cut) text += `\n${fr ? `… et ${cut} de plus` : `… and ${cut} more`}`;
  return text;
}
