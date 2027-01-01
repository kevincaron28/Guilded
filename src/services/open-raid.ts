import type { Client } from "discord.js";
import type { PrismaClient, RaidRole } from "../generated/prisma/client.js";
import { asLang, t, type Lang } from "../i18n.js";
import { cleanCharacterName } from "./character-display.js";
import { openSpots } from "./signup-embed.js";
import { weekStart } from "./dungeon-rules.js";
import { recordCommunityPoint } from "./community-badges.js";
import { retryTransientTransaction, SHORT_TRANSACTION } from "./transaction-retry.js";
import { discordStartsIn } from "./raid-time.js";

// Open raids (December 2026, Kevin: "raids that have no core but we want members to still be able to raid and sign up").
//
// An open raid is an ordinary guild raid (the same post, buttons, phone and in-game sign-up) with three additions:
//   * it never belongs to a raid core, so nobody gets core priority and the core is never guessed from the title;
//   * it names how loot is shared, "need roll, main spec > off spec" unless the creator picks another method;
//   * one signed-up member volunteers as its leader (the post's Lead button, the phone or the addon). The leader sends the
//     invites and fills the missing seats with pugs: they get a private Leader panel (start, voice attendance, invite lines,
//     a call for the open seats, end), and two hours before the start a message with the missing roles and the invite lines.
// Any member can post one with /raid open. When the raid ends, everyone who showed up gets community points, the leader a bonus
// (raidCommunityPoints below). "Showed up" means an attendance record (voice, the leader panel, /lead attendance) or the
// addon's boss-kill roster naming their signed-up character.

/** Loot methods, in the order the /raid open choice lists them. The first is the default.
 * MS_OS_PLUS1 (Kevin, 11 Dec 2026, the new default): need roll, main spec > off spec, and "+1": a player who already won a main-spec
 * item tonight rolls after everyone who has not. Raids made before keep MS_OS (no +1). SOFT_RES: each player reserves items first. */
export const OPEN_RAID_LOOT = ["MS_OS_PLUS1", "MS_OS", "SOFT_RES", "GROUP_LOOT", "MASTER_LOOT", "LOOT_COUNCIL"] as const;
export type OpenRaidLoot = (typeof OPEN_RAID_LOOT)[number];
export const DEFAULT_OPEN_RAID_LOOT: OpenRaidLoot = "MS_OS_PLUS1";
export const isOpenRaidLoot = (value: unknown): value is OpenRaidLoot => typeof value === "string" && (OPEN_RAID_LOOT as readonly string[]).includes(value);

export function lootLabel(lang: Lang, method: string | null | undefined): string | null {
  return isOpenRaidLoot(method) ? t(lang, `openRaid.loot.${method}` as const) : null;
}

/** The loot line of a raid post: the method, and when nobody picked one, that it is the default to check with the raid leader
 *  (owner, 11 Dec 2026). An open raid with no method at all shows the default too. */
export function lootText(lang: Lang, method: string | null | undefined, isDefault = false, open = false): string | null {
  const label = lootLabel(lang, method) ?? (open ? lootLabel(lang, DEFAULT_OPEN_RAID_LOOT) : null);
  if (!label) return null;
  return isDefault || !lootLabel(lang, method) ? `${label} ${t(lang, "openRaid.lootDefaultNote")}` : label;
}

/** Community points for showing up to a guild raid, and the leader's bonus on top (only when the leader showed up too). */
export const OPEN_RAID_POINTS = { present: 15, leaderBonus: 15 } as const;
// Anti-farming guards (coordinator review, 7 Dec 2026: "open a raid, mark friends present, end it at once"):
/** A raid gives no points unless it ran at least this long (started to ended). */
export const RAID_POINTS_MIN_MINUTES = 60;
/** Raid points (attendance and leader bonus together) one member can earn per raid week (Tuesday 15:00 UTC reset). */
export const RAID_POINTS_WEEK_CAP = 45;
/** A raid gives no points (and no leader bonus) unless at least this many members showed up. */
export const RAID_POINTS_MIN_PRESENT = 5;
/** How many planned open raids one member may have posted at a time (Raid Leaders and officers have no limit). */
export const OPEN_RAIDS_PER_MEMBER = 2;
/** The leader's pre-raid message goes out this long before the start. */
export const LEADER_PROMPT_BEFORE_MS = 2 * 3_600_000;

const ACTIVE = new Set(["SIGNED_UP", "WAITLISTED"]);

export type LeadResult =
  | { status: "leading" }
  | { status: "already" }
  | { status: "taken"; leader: string }
  | { status: "not-signed-up" }
  | { status: "not-open" }
  | { status: "closed" };

type LeadDb = Pick<PrismaClient, "raid" | "raidSignup">;

/**
 * The Lead button (and the phone and addon "I'll lead"): the member becomes the raid's leader if it has none. They must be signed
 * up (or waiting): a leader who is not coming cannot invite anyone. The write only succeeds while the seat is free, so two members
 * pressing at once never both lead.
 */
export async function volunteerToLead(database: LeadDb, raidId: string, guildId: string, memberId: string): Promise<LeadResult> {
  const raid = await database.raid.findFirst({ where: { id: raidId, guildId }, select: { open: true, status: true, leaderMemberId: true, leader: { select: { displayName: true } } } });
  if (!raid) return { status: "closed" };
  if (!raid.open) return { status: "not-open" };
  if (raid.status !== "PLANNED" && raid.status !== "ACTIVE") return { status: "closed" };
  if (raid.leaderMemberId === memberId) return { status: "already" };
  if (raid.leaderMemberId) return { status: "taken", leader: raid.leader?.displayName ?? "?" };
  const signup = await database.raidSignup.findUnique({ where: { raidId_memberId: { raidId, memberId } }, select: { status: true } });
  if (!signup || !ACTIVE.has(signup.status)) return { status: "not-signed-up" };
  const taken = await database.raid.updateMany({ where: { id: raidId, guildId, leaderMemberId: null }, data: { leaderMemberId: memberId, leaderPromptAt: null } });
  if (taken.count === 1) return { status: "leading" };
  const now = await database.raid.findFirst({ where: { id: raidId }, select: { leaderMemberId: true, leader: { select: { displayName: true } } } });
  return now?.leaderMemberId === memberId ? { status: "already" } : { status: "taken", leader: now?.leader?.displayName ?? "?" };
}

/** Steps down as leader. False when the member was not the leader. */
export async function stepDown(database: Pick<PrismaClient, "raid">, raidId: string, guildId: string, memberId: string): Promise<boolean> {
  const done = await database.raid.updateMany({ where: { id: raidId, guildId, leaderMemberId: memberId }, data: { leaderMemberId: null, leaderPromptAt: null } });
  return done.count === 1;
}

/** The member's answer text for a LeadResult (Discord, phone and the addon's receipt share it). */
export function leadResultText(lang: Lang, result: LeadResult): string {
  switch (result.status) {
    case "leading": return t(lang, "openRaid.lead.leading");
    case "already": return t(lang, "openRaid.lead.already");
    case "taken": return t(lang, "openRaid.lead.taken", { leader: result.leader });
    case "not-signed-up": return t(lang, "openRaid.lead.signUpFirst");
    case "not-open": return t(lang, "openRaid.lead.notOpen");
    case "closed": return t(lang, "openRaid.lead.closed");
  }
}

/** Who may run an open raid without a Raid Leader role: its leader, and the member who posted it. */
export function runsOpenRaid(raid: { open: boolean; createdBy: string; leaderMemberId: string | null }, member: { id: string; discordUserId: string }): boolean {
  return raid.open && (raid.leaderMemberId === member.id || raid.createdBy === member.discordUserId);
}

export interface LeaderBrief {
  title: string;
  scheduledAt: Date;
  plannedEndAt?: Date | null;
  caps: Record<RaidRole, number | null>;
  signups: { role: RaidRole; status: string; name: string; late?: boolean }[];
  lootMethod: string | null;
}

/** "/invite Name" lines for the signed-up players with a known character (the leader pastes them in game), at most 40. */
export function inviteLines(signups: LeaderBrief["signups"], exclude?: string): string[] {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const row of signups) {
    if (row.status !== "SIGNED_UP") continue;
    const name = row.name.trim();
    if (!name || /\s/.test(name) || name === exclude || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    lines.push(`/invite ${name}`);
    if (lines.length >= 40) break;
  }
  return lines;
}

/** The roles still missing, "2 Healer · 3 DPS", or null when every capped role is full (or nothing is capped). */
export function missingRolesText(lang: Lang, brief: { caps: LeaderBrief["caps"]; signups: { role: RaidRole; status: string }[] }): string | null {
  const free = openSpots(brief.caps, brief.signups);
  return free.length ? free.map(spot => `${spot.open} ${t(lang, `role.${spot.role}` as const)}`).join(" · ") : null;
}

/** The leader's pre-raid message and the panel's "Invite lines": missing roles, the late players, then copyable /invite lines. */
export function leaderBriefText(lang: Lang, brief: LeaderBrief, leaderName?: string): string {
  const when = discordStartsIn(brief, lang);
  const missing = missingRolesText(lang, brief);
  const late = brief.signups.filter(row => row.status === "SIGNED_UP" && row.late).map(row => row.name);
  const invites = inviteLines(brief.signups, leaderName);
  const loot = lootLabel(lang, brief.lootMethod);
  const parts = [
    t(lang, "openRaid.brief.title", { raid: brief.title, when }),
    missing ? t(lang, "openRaid.brief.missing", { roles: missing }) : t(lang, "openRaid.brief.full"),
    ...(late.length ? [t(lang, "openRaid.brief.late", { names: late.slice(0, 20).join(", ") })] : []),
    ...(loot ? [t(lang, "openRaid.brief.loot", { loot })] : []),
    invites.length ? `${t(lang, "openRaid.brief.invites")}\n\`\`\`\n${invites.join("\n")}\n\`\`\`` : t(lang, "openRaid.brief.noInvites"),
    t(lang, "openRaid.brief.tips")
  ];
  let text = parts.join("\n\n");
  // Discord's 2,000 characters: the code block is the long part, so it loses lines first.
  while (text.length > 1950 && invites.length > 1) {
    invites.pop();
    parts[parts.length - 2] = `${t(lang, "openRaid.brief.invites")}\n\`\`\`\n${invites.join("\n")}\n\`\`\``;
    text = parts.join("\n\n");
  }
  return text.slice(0, 1990);
}

// ---- Community points ------------------------------------------------------------------------------------------------------

const SHOWED_UP = new Set(["PRESENT", "LATE", "BENCHED"]);
const baseName = (name: string) => name.trim().toLowerCase().split("-")[0] ?? "";

export interface RaidPointsInput {
  raidId: string;
  title: string;
  leaderMemberId: string | null;
  /** Open (member-run) raids count only verified attendance: voice records and the addon's kill roster, never hand-typed ones. */
  verifiedOnly?: boolean;
  attendance: { memberId: string; status: string; notes?: string | null }[];
  signups: { memberId: string; status: string; characterName: string | null }[];
  /** Guild member names (lowercase) in the raid group at each boss kill made while the raid ran. */
  killRosters: string[][];
  members: Map<string, string>;
}

/** Who gets raid points: { userId (Discord), amount, reference, reason }. Pure, so it can be tested without a database. */
export function raidPointAwards(input: RaidPointsInput): { userId: string; amount: number; reference: string; reason: string }[] {
  const counted = (row: { notes?: string | null }) => !input.verifiedOnly || (row.notes ?? "").startsWith("voice:");
  const present = new Set(input.attendance.filter(row => SHOWED_UP.has(row.status) && counted(row)).map(row => row.memberId));
  // An explicit Absent wins over a kill roster (an officer's correction).
  const absent = new Set(input.attendance.filter(row => row.status === "ABSENT").map(row => row.memberId));
  const inKills = new Set(input.killRosters.flat().map(baseName));
  for (const signup of input.signups) {
    if (signup.status === "CANCELLED" || !signup.characterName || absent.has(signup.memberId)) continue;
    if (inKills.has(baseName(signup.characterName))) present.add(signup.memberId);
  }
  const awards: { userId: string; amount: number; reference: string; reason: string }[] = [];
  if ([...present].filter(memberId => input.members.has(memberId)).length < RAID_POINTS_MIN_PRESENT) return awards;
  for (const memberId of present) {
    const userId = input.members.get(memberId);
    if (!userId) continue;
    awards.push({ userId, amount: OPEN_RAID_POINTS.present, reference: `raid:${input.raidId}:${userId}`, reason: `Raid: ${input.title}`.slice(0, 200) });
    if (memberId === input.leaderMemberId) {
      awards.push({ userId, amount: OPEN_RAID_POINTS.leaderBonus, reference: `raidlead:${input.raidId}:${userId}`, reason: `Raid leader: ${input.title}`.slice(0, 200) });
    }
  }
  return awards;
}

type PointsDb = Pick<PrismaClient, "raid" | "communitySeason" | "raidKill" | "member" | "$transaction">;

/** The award a ledger row belongs to: "raid:<raid>:<user>" or "raidlead:<raid>:<user>", without a "#n" correction suffix. */
const awardKey = (reference: string) => reference.split("#")[0] ?? reference;

/**
 * Gives (or corrects) the community points of an ended raid. Safe to call again. The ledger is append-only: a member who no
 * longer counts gets a REVERSAL row ("<key>#<n>"), never a deleted row, because the points may already be spent; a member who
 * counts again gets a new AWARD row. It writes through recordCommunityPoint under the community lock, so milestone badges
 * follow and a wallet spend cannot race it. A raid that is not completed, a test raid or a server with no active community
 * season does nothing. Guards against farming: a raid shorter than RAID_POINTS_MIN_MINUTES or with fewer than
 * RAID_POINTS_MIN_PRESENT members gives nothing, open raids count only verified attendance, and a member earns at most
 * RAID_POINTS_WEEK_CAP raid points per raid week. Returns how many members hold raid points from it (null when nothing was done).
 */
export async function raidCommunityPoints(database: PointsDb, raidId: string, actorId: string): Promise<{ members: number; leader: boolean; tooShort: boolean } | null> {
  const raid = await database.raid.findUnique({ where: { id: raidId }, select: {
    id: true, guildId: true, title: true, status: true, isTest: true, startedAt: true, endedAt: true, scheduledAt: true, leaderMemberId: true,
    open: true,
    attendance: { select: { memberId: true, status: true, notes: true } },
    signups: { select: { memberId: true, status: true, characterName: true } }
  } });
  if (!raid || raid.isTest || raid.status !== "COMPLETED") return null;
  // Too short a raid (or one never started) gives nothing: ending a raid right after starting it is not raiding.
  const ranMs = raid.startedAt && raid.endedAt ? raid.endedAt.getTime() - raid.startedAt.getTime() : 0;
  const tooShort = ranMs < RAID_POINTS_MIN_MINUTES * 60_000;
  const season = await database.communitySeason.findFirst({ where: { guildId: raid.guildId, game: "DISCORD", status: "ACTIVE" }, orderBy: { createdAt: "desc" }, select: { id: true } });
  if (!season) return null;
  const from = new Date((raid.startedAt ?? raid.scheduledAt).getTime() - 30 * 60_000);
  const to = new Date((raid.endedAt ?? new Date()).getTime() + 30 * 60_000);
  const kills = await database.raidKill.findMany({ where: { guildId: raid.guildId, valid: true, killedAt: { gte: from, lte: to } }, select: { members: true }, take: 50 });
  const memberIds = [...new Set([...raid.attendance.map(row => row.memberId), ...raid.signups.map(row => row.memberId)])];
  const members = new Map((await database.member.findMany({ where: { id: { in: memberIds }, isTest: false }, select: { id: true, discordUserId: true } }))
    .map(member => [member.id, member.discordUserId]));
  const wanted = tooShort ? [] : raidPointAwards({ raidId: raid.id, title: raid.title, leaderMemberId: raid.leaderMemberId, verifiedOnly: raid.open,
    attendance: raid.attendance, signups: raid.signups, killRosters: kills.map(kill => kill.members), members });
  const held = new Map<string, number>();
  await retryTransientTransaction(() => database.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`community:${raid.guildId}`}, 0))`;
    held.clear();
    const mine = await tx.communityPoint.findMany({ where: { seasonId: season.id, OR: [{ reference: { startsWith: `raid:${raid.id}:` } }, { reference: { startsWith: `raidlead:${raid.id}:` } }] },
      orderBy: { createdAt: "asc" }, select: { id: true, reference: true, userId: true, amount: true, createdAt: true } });
    const rows = new Map<string, { userId: string; net: number; count: number; reason: string }>();
    for (const row of mine) {
      const key = awardKey(row.reference);
      const entry = rows.get(key) ?? { userId: row.userId, net: 0, count: 0, reason: "" };
      entry.net += row.amount; entry.count += 1; rows.set(key, entry);
    }
    // The weekly cap counts the member's raid points of other raids this raid week (by when this raid ended) that were given
    // before this raid's first points, so re-running an older raid never takes back what a later raid already counted.
    const week = weekStart(raid.endedAt ?? new Date());
    const users = [...new Set(wanted.map(award => award.userId))];
    const before = mine[0]?.createdAt;
    const others = users.length ? await tx.communityPoint.findMany({ where: { seasonId: season.id, userId: { in: users }, createdAt: { gte: week, ...(before ? { lt: before } : {}) },
      OR: [{ reference: { startsWith: "raid:" } }, { reference: { startsWith: "raidlead:" } }], NOT: { id: { in: mine.map(row => row.id) } } }, select: { userId: true, amount: true } }) : [];
    const used = new Map<string, number>();
    for (const row of others) used.set(row.userId, (used.get(row.userId) ?? 0) + row.amount);
    const target = new Map<string, { userId: string; amount: number; reason: string }>();
    for (const award of wanted) {
      const room = Math.max(0, RAID_POINTS_WEEK_CAP - (used.get(award.userId) ?? 0));
      const amount = Math.min(award.amount, room);
      used.set(award.userId, (used.get(award.userId) ?? 0) + amount);
      target.set(award.reference, { userId: award.userId, amount, reason: award.reason });
    }
    const now = new Date();
    for (const key of new Set([...rows.keys(), ...target.keys()])) {
      const have = rows.get(key);
      const want = target.get(key);
      const net = have?.net ?? 0;
      const amount = want?.amount ?? 0;
      if (amount > 0) held.set(key, amount);
      if (net === amount) continue;
      const reference = have ? `${key}#${have.count}` : key;
      const userId = want?.userId ?? have!.userId;
      if (amount > net) {
        await recordCommunityPoint(tx, { seasonId: season.id, userId, amount: amount - net, kind: "AWARD", reference, reason: want?.reason ?? `Raid: ${raid.title}`.slice(0, 200), actorId, createdAt: now });
      } else {
        await recordCommunityPoint(tx, { seasonId: season.id, userId, amount: amount - net, kind: "REVERSAL", reference, reason: `Raid points corrected: ${raid.title}`.slice(0, 200), actorId, createdAt: now });
      }
    }
  }, { ...SHORT_TRANSACTION, timeout: 20_000 }));
  const keys = [...held.keys()];
  return { members: keys.filter(key => key.startsWith("raid:")).length, leader: keys.some(key => key.startsWith("raidlead:")), tooShort };
}

// ---- The leader's pre-raid message -----------------------------------------------------------------------------------------

/** Signed-up players as the brief lists them: the character name (cleaned of a realm suffix), else the member's name. */
export function briefSignups(rows: { role: RaidRole; status: string; late: boolean; characterName: string | null; member: { displayName: string } }[]): LeaderBrief["signups"] {
  return rows.map(row => ({ role: row.role, status: row.status, late: row.late, name: row.characterName ? cleanCharacterName(row.characterName) : row.member.displayName }));
}

type PromptDb = Pick<PrismaClient, "raid">;

/**
 * Two hours before an open raid: its leader gets one private message with the missing roles and the invite lines. With no leader
 * yet, the member who posted it is told instead (they can lead it or cancel it). Once per raid; a new leader gets theirs again.
 * Closed DMs are skipped quietly. Returns how many messages went out.
 */
export async function runLeaderPrompts(client: Pick<Client, "users">, database: PromptDb, scope: object = {}, now = new Date()): Promise<number> {
  const raids = await database.raid.findMany({
    where: { ...scope, open: true, status: "PLANNED", isTest: false, leaderPromptAt: null, scheduledAt: { gt: now, lte: new Date(now.getTime() + LEADER_PROMPT_BEFORE_MS) } },
    take: 50,
    select: { id: true, title: true, scheduledAt: true, plannedEndAt: true, createdBy: true, lootMethod: true, tankLimit: true, healerLimit: true, dpsLimit: true,
      leader: { select: { discordUserId: true } },
      guild: { select: { settings: { select: { language: true } } } },
      signups: { where: { status: { not: "CANCELLED" } }, select: { role: true, status: true, late: true, characterName: true, member: { select: { displayName: true, discordUserId: true } } } } }
  });
  let sent = 0;
  for (const raid of raids) {
    const lang = asLang(raid.guild.settings?.language);
    // Claim first: a second bot loop or a restart never sends it twice.
    const claimed = await database.raid.updateMany({ where: { id: raid.id, leaderPromptAt: null }, data: { leaderPromptAt: now } });
    if (claimed.count !== 1) continue;
    const to = raid.leader?.discordUserId ?? raid.createdBy;
    if (!/^\d{15,22}$/.test(to)) continue;
    const leaderName = raid.leader ? raid.signups.find(row => row.member.discordUserId === raid.leader?.discordUserId)?.characterName ?? undefined : undefined;
    const content = raid.leader
      ? leaderBriefText(lang, { title: raid.title, scheduledAt: raid.scheduledAt, plannedEndAt: raid.plannedEndAt, lootMethod: raid.lootMethod,
        caps: { TANK: raid.tankLimit, HEALER: raid.healerLimit, DPS: raid.dpsLimit }, signups: briefSignups(raid.signups) }, leaderName ? cleanCharacterName(leaderName) : undefined)
      : t(lang, "openRaid.noLeaderYet", { raid: raid.title, when: discordStartsIn(raid, lang) });
    if (await client.users.send(to, { content, allowedMentions: { parse: [] } }).then(() => true, () => false)) sent += 1;
  }
  return sent;
}
