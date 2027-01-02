import type { PrismaClient, RaidRole } from "../generated/prisma/client.js";
import { SignupsClosedError, type RaidService } from "./raid.js";
import { asLang } from "../i18n.js";
import { levelProblemText, UnderLevelError } from "./raid-level.js";
import { visibleRaidWhere } from "./core-privacy.js";
import { leadResultText, lootLabel, stepDown, volunteerToLead } from "./open-raid.js";
import { unlinkedLeadOf } from "./calendar-sync.js";

// The phone app's raid sign-up (mobile 0.5.1): the same three answers as the Discord post's buttons (I'm in, Maybe, Can't come), for the
// member who holds the companion credential. The caller (companion-api.ts) has already turned the credential into a Discord user id.
// The raid and the server are re-read: a raid id from another server, an unknown one or a test raid answers the same "gone".
// The effects are the post's own: raidService.signup / cancelSignup (roles, caps, waitlist, core priority, the deadline), then the
// caller refreshes the signup post and tells a promoted or bumped player (as the buttons do).

const RAID_ID = /^[a-z0-9]{20,40}$/;
const GUILD_ID = /^\d{5,30}$/;
const ROLES: RaidRole[] = ["TANK", "HEALER", "DPS"];
// CLEAR (December 2026, Kevin: "remove ourselves from the raid replies after clicking by mistake"): no answer at all.
export type SignupChoice = "YES" | "MAYBE" | "NO" | "CLEAR";
export type SignupState = "SIGNED_UP" | "MAYBE" | "WAITLISTED" | "CANCELLED";

export interface MySignup {
  raidId: string; status: SignupState | null; role: RaidRole | null; late: boolean; closesAt: string | null;
  // Open raids (December 2026, services/open-raid.ts): additive, older apps ignore them. `leader` is the leader's name (null: wanted),
  // `leading` whether the signed-in member leads it, `loot` the loot method's label in the server's language.
  open?: boolean; leader?: string | null; leading?: boolean; loot?: string | null;
}
export type SignupResult =
  | { status: "ok"; signup: MySignup }
  | { status: "invalid" }
  | { status: "gone" }
  | { status: "closed"; closesAt: string | null }
  | { status: "refused"; message: string };

type Db = Pick<PrismaClient, "member" | "raid" | "guildSettings" | "character" | "raidSignup">;
type Raids = Pick<RaidService, "signup" | "cancelSignup"> & Partial<Pick<RaidService, "toggleLate" | "withdrawSignup">>;
type Promoted = Awaited<ReturnType<RaidService["cancelSignup"]>>["promoted"];
export interface SignupEffects { guildId: string; guildDiscordId: string; raidId: string; promoted: Promoted; bumped: Awaited<ReturnType<RaidService["signup"]>>["bumped"] }

async function memberIn(database: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean) {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !allows(guildDiscordId)) return null;
  return database.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: guildDiscordId } }, select: { id: true, guildId: true } });
}

const view = (raidId: string, closesAt: Date | null, row: { status: SignupState; role: RaidRole; late: boolean } | null | undefined, open?: OpenView): MySignup =>
  ({ raidId, status: row?.status ?? null, role: row?.role ?? null, late: row?.late ?? false, closesAt: closesAt ? closesAt.toISOString() : null, ...(open ?? {}) });

type OpenView = Pick<MySignup, "open" | "leader" | "leading" | "loot">;
const OPEN_SELECT = { open: true, lootMethod: true, leaderMemberId: true, calendarUnlinked: true, leader: { select: { displayName: true } } } as const;
function openView(raid: { open?: boolean; lootMethod?: string | null; leaderMemberId?: string | null; leader?: { displayName: string } | null; calendarUnlinked?: string[] | null }, memberId: string, lang: "en" | "fr"): OpenView | undefined {
  if (!raid.open) return undefined;
  // (12 Dec 2026) The in-game event's maker leads even when that character is linked to nobody: the phone said "Leader wanted" before.
  const gameLead = raid.leaderMemberId ? undefined : unlinkedLeadOf(raid.calendarUnlinked);
  return { open: true, leader: raid.leader?.displayName ?? (gameLead ? `${gameLead} \u{1F3AE}` : null), leading: !!raid.leaderMemberId && raid.leaderMemberId === memberId, loot: lootLabel(lang, raid.lootMethod) };
}
async function langOf(database: Db, guildId: string): Promise<"en" | "fr"> {
  return asLang((await database.guildSettings.findUnique({ where: { guildId }, select: { language: true } }))?.language);
}

/**
 * The character a phone answer is for, on a server with character sign-ups on (the phone has no picker): the one already on this
 * raid's sign-up, else the main. Undefined elsewhere, and when there is neither: raidService then takes the only character or says so.
 */
async function signupCharacterFor(database: Db, member: { id: string; guildId: string }, signedUpAs: string | null | undefined): Promise<string | undefined> {
  const settings = await database.guildSettings.findUnique({ where: { guildId: member.guildId }, select: { characterSignups: true } });
  if (!settings?.characterSignups) return undefined;
  if (signedUpAs) return signedUpAs;
  return (await database.character.findFirst({ where: { memberId: member.id, isMain: true }, select: { id: true } }))?.id;
}

/** The member's own answer on each upcoming raid of one server (empty when they are not in it). */
export async function mySignupsFor(database: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean = () => true, now = new Date()): Promise<{ raids: MySignup[] }> {
  const member = await memberIn(database, discordUserId, guildDiscordId, allows);
  if (!member) return { raids: [] };
  const raids = await database.raid.findMany({
    where: { guildId: member.guildId, AND: [visibleRaidWhere(member.id)], status: "PLANNED", isTest: false, scheduledAt: { gt: now } },
    orderBy: { scheduledAt: "asc" }, take: 30,
    select: { id: true, signupsCloseAt: true, ...OPEN_SELECT, signups: { where: { memberId: member.id }, select: { status: true, role: true, late: true }, take: 1 } }
  });
  const lang = raids.some(raid => raid.open) ? await langOf(database, member.guildId) : "en";
  return { raids: raids.map((raid) => view(raid.id, raid.signupsCloseAt, raid.signups[0], openView(raid, member.id, lang))) };
}

export async function signUpFor(
  database: Db, raids: Raids, discordUserId: string, input: { raidId?: unknown; guildDiscordId?: unknown; choice?: unknown; role?: unknown; late?: unknown; lead?: unknown },
  allows: (id: string) => boolean = () => true, after: (effects: SignupEffects) => Promise<void> = async () => undefined
): Promise<SignupResult> {
  const { raidId, choice } = input;
  // "Running late" (phone, December 2026): `late` with no `choice` only sets the member's own late mark, like the post's Late button,
  // also after the sign-up deadline. Additive: older apps never send it.
  const lateOnly = choice === undefined && typeof input.late === "boolean";
  // Open raids (December 2026): `lead` true volunteers as the leader, false steps down. Additive like `late`.
  const leadOnly = choice === undefined && !lateOnly && typeof input.lead === "boolean";
  if (typeof raidId !== "string" || !RAID_ID.test(raidId) || (!lateOnly && !leadOnly && choice !== "YES" && choice !== "MAYBE" && choice !== "NO" && choice !== "CLEAR")) return { status: "invalid" };
  if (input.role !== undefined && !ROLES.includes(input.role as RaidRole)) return { status: "invalid" };
  const member = await memberIn(database, discordUserId, input.guildDiscordId, allows);
  if (!member) return { status: "gone" };
  const raid = await database.raid.findFirst({
    where: { id: raidId, guildId: member.guildId, AND: [visibleRaidWhere(member.id)], isTest: false }, select: { id: true, status: true, signupsCloseAt: true,
      signups: { where: { memberId: member.id }, select: { status: true, role: true, late: true, characterId: true }, take: 1 } }
  });
  if (!raid || raid.status !== "PLANNED") return { status: "gone" };
  const existing = raid.signups[0];
  const guildDiscordId = input.guildDiscordId as string;
  if (leadOnly) {
    const lang = await langOf(database, member.guildId);
    if (input.lead === false) {
      if (await stepDown(database, raid.id, member.guildId, member.id)) await after({ guildId: member.guildId, guildDiscordId, raidId: raid.id, promoted: [], bumped: null });
    } else {
      const result = await volunteerToLead(database, raid.id, member.guildId, member.id);
      if (result.status !== "leading" && result.status !== "already") return { status: "refused", message: leadResultText(lang, result) };
      if (result.status === "leading") await after({ guildId: member.guildId, guildDiscordId, raidId: raid.id, promoted: [], bumped: null });
    }
    const fresh = await database.raid.findFirst({ where: { id: raid.id }, select: OPEN_SELECT });
    return { status: "ok", signup: view(raid.id, raid.signupsCloseAt, existing, fresh ? openView(fresh, member.id, lang) : undefined) };
  }
  if (lateOnly) {
    if (!existing || existing.status === "CANCELLED") return { status: "refused", message: "Sign up for this raid first." };
    if (existing.late === input.late || !raids.toggleLate) return { status: "ok", signup: view(raid.id, raid.signupsCloseAt, existing) };
    try {
      const flipped = await raids.toggleLate(raid.id, member.guildId, member.id);
      if (!flipped) return { status: "refused", message: "Sign up for this raid first." };
      await after({ guildId: member.guildId, guildDiscordId, raidId: raid.id, promoted: [], bumped: null });
      return { status: "ok", signup: view(raid.id, raid.signupsCloseAt, flipped as { status: SignupState; role: RaidRole; late: boolean }) };
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 200) : "";
      return { status: "refused", message: message || "Marking you late did not work." };
    }
  }
  try {
    if (choice === "CLEAR") {
      // No answer at all: nothing stored is already that. An older raid service without withdrawSignup refuses plainly.
      if (!existing) return { status: "ok", signup: view(raid.id, raid.signupsCloseAt, null) };
      if (!raids.withdrawSignup) return { status: "refused", message: "Removing your answer is not available yet." };
      const removed = await raids.withdrawSignup(raid.id, member.guildId, member.id);
      await after({ guildId: member.guildId, guildDiscordId, raidId: raid.id, promoted: removed?.promoted ?? [], bumped: null });
      const fresh = await database.raid.findFirst({ where: { id: raid.id }, select: OPEN_SELECT });
      return { status: "ok", signup: view(raid.id, raid.signupsCloseAt, null, fresh ? openView(fresh, member.id, await langOf(database, member.guildId)) : undefined) };
    }
    if (choice === "NO") {
      // Can't come: nothing to cancel is already the answer the member wants.
      if (!existing || existing.status === "CANCELLED") return { status: "ok", signup: view(raid.id, raid.signupsCloseAt, existing) };
      const { cancelled, promoted } = await raids.cancelSignup(raid.id, member.guildId, member.id);
      await after({ guildId: member.guildId, guildDiscordId, raidId: raid.id, promoted, bumped: null });
      return { status: "ok", signup: view(raid.id, raid.signupsCloseAt, cancelled as { status: SignupState; role: RaidRole; late: boolean }) };
    }
    // Maybe keeps the current role (DPS when there is none), as the post's Maybe button does.
    const active = existing && existing.status !== "CANCELLED" ? existing : null;
    const role = (input.role as RaidRole | undefined) ?? active?.role ?? "DPS";
    const character = await signupCharacterFor(database, member, existing?.characterId);
    const saved = await raids.signup(raid.id, member.guildId, member.id, role, choice === "MAYBE" ? "MAYBE" : "AVAILABLE", character, true);
    await after({ guildId: member.guildId, guildDiscordId, raidId: raid.id, promoted: saved.promoted, bumped: saved.bumped });
    return { status: "ok", signup: view(raid.id, raid.signupsCloseAt, saved as { status: SignupState; role: RaidRole; late: boolean }) };
  } catch (error) {
    if (error instanceof SignupsClosedError) return { status: "closed", closesAt: error.closedAt.toISOString() };
    if (error instanceof UnderLevelError) return { status: "refused", message: levelProblemText(await langOf(database, member.guildId), error.problem) };
    const message = error instanceof Error ? error.message.slice(0, 200) : "";
    console.warn("Phone app: raid sign-up refused:", message);
    return message ? { status: "refused", message } : { status: "refused", message: "Signing up did not work." };
  }
}
