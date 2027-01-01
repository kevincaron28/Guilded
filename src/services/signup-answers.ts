import { withEdition } from "./edition-context.js";
import { guildEdition } from "./game-edition.js";
import type { PrismaClient, RaidRole } from "../generated/prisma/client.js";
import type { AddonSignupAnswer } from "../integrations/addon.js";
import { findCharacter } from "./character-match.js";
import { isPrivateRaid } from "./core-privacy.js";
import { createRaidService } from "./raid.js";
import { volunteerToLead } from "./open-raid.js";
import { dpsKind, specsForRole } from "./dps-kind.js";

// In-game raid sign-up (9.0). A member answers Sign up / Tentative / Can't on the addon's Signups
// page; the companion uploads the answer and the bot applies it to the Discord raid signup.
//
// One source of truth: the Discord RaidSignup row, one per member and raid. Conflict rule: the
// LATEST change wins, per member. An answer is applied only when it was given after the signup's
// last change (signed up, changed, or cancelled on Discord); an older answer is skipped, so a
// later Discord change is never undone by an old upload, and sending the same answer again
// changes nothing. The addon applies the same rule the other way round when it shows the list.

export interface SignupAnswerJob {
  raidId: string;
  memberId: string;
  status: AddonSignupAnswer["status"];
  role?: RaidRole;
  /** ISO time the member clicked in game. */
  at: string;
  /** Open raids: the member pressed Lead in game (services/open-raid.ts). */
  lead?: true;
  /** (11 Dec 2026) The character that answered, melee or ranged for DPS, and a role the addon guessed. */
  characterId?: string;
  kind?: "M" | "R";
  roleGuessed?: true;
  /** (31 Dec 2026) "I'll be late" pressed on or off in game; absent: not touched. */
  late?: boolean;
  /** (31 Dec 2026) From a member's own companion or passed on by an officer's: a private core raid counts only for its core and who is down for it. */
  insidersOnly?: true;
}

export interface SignupAnswerSummary {
  applied: number;
  /** Older than the signup's last change, or already exactly that answer. */
  unchanged: number;
  /** Raid closed, full of its kind, past its deadline... */
  failed: number;
  changedRaidIds: string[];
}

interface LinkedCharacter { id: string; name: string; realm: string; memberId: string }

/** Answers from the upload -> jobs for the members they belong to. Unlinked characters are left out. */
export function planSignupAnswers(answers: readonly AddonSignupAnswer[], characters: readonly LinkedCharacter[], insidersOnly = false): SignupAnswerJob[] {
  const jobs = new Map<string, SignupAnswerJob>();
  for (const answer of answers) {
    const character = findCharacter(characters, answer.character, answer.realm);
    if (!character) continue;
    const key = `${answer.raidId}:${character.memberId}`;
    const earlier = jobs.get(key);
    // Two characters of one member answering the same raid: the later click is the member's answer.
    if (earlier && Date.parse(earlier.at) >= answer.at.getTime()) continue;
    jobs.set(key, { raidId: answer.raidId, memberId: character.memberId, status: answer.status, ...(answer.role ? { role: answer.role } : {}), at: answer.at.toISOString(),
      ...(answer.lead === true && answer.status === "ACCEPTED" ? { lead: true as const } : {}),
      characterId: character.id, ...(answer.kind && answer.role === "DPS" ? { kind: answer.kind } : {}), ...(answer.roleGuessed ? { roleGuessed: true as const } : {}),
      ...(typeof answer.late === "boolean" && answer.status !== "DECLINED" ? { late: answer.late } : {}), ...(insidersOnly ? { insidersOnly: true as const } : {}) });
  }
  return [...jobs.values()];
}

/** One job per member and raid from the uploader's own answers and the guildmates' answers an officer's addon heard: the later click wins. */
export function mergeSignupJobs(...lists: readonly (readonly SignupAnswerJob[])[]): SignupAnswerJob[] {
  const jobs = new Map<string, SignupAnswerJob>();
  for (const job of lists.flat()) {
    const key = `${job.raidId}:${job.memberId}`;
    const earlier = jobs.get(key);
    if (!earlier || Date.parse(job.at) > Date.parse(earlier.at)) jobs.set(key, job);
  }
  return [...jobs.values()];
}

/** When the member's Discord signup last changed (signing up, switching, cancelling). */
export function lastSignupChange(signup: { status: string; signedUpAt: Date; cancelledAt: Date | null }): number {
  return signup.status === "CANCELLED" ? (signup.cancelledAt ?? signup.signedUpAt).getTime() : signup.signedUpAt.getTime();
}

const ACTIVE = new Set(["SIGNED_UP", "WAITLISTED"]);

// (1 January 2027) A second character clicked Sign up before it was linked to this member: the click was a stranger's to the
// game and to the bot, so it must not replace the sign-up the member already has with another character. A click made once
// the character is linked still wins (the addon asks before it replaces).
async function clickedBeforeLink(database: PrismaClient, existing: { characterId?: string | null; status: string }, job: SignupAnswerJob): Promise<boolean> {
  if (existing.status === "CANCELLED" || !job.characterId || existing.characterId === job.characterId) return false;
  const character = await database.character?.findUnique({ where: { id: job.characterId }, select: { createdAt: true, isMain: true } });
  if (!character || character.createdAt.getTime() <= Date.parse(job.at)) return false;
  return Boolean(existing.characterId) || !character.isMain;
}
export const LEAD_REQUEST_MS = 24 * 3_600_000;

// Melee or ranged picked in game: a hybrid's damage spec of that kind is kept for this raid when the recorded spec says otherwise.
async function pickDpsKind(database: PrismaClient, raids: ReturnType<typeof createRaidService>, raidId: string, guildId: string, memberId: string,
  characterId: string | undefined, kind: "MELEE" | "RANGED") {
  const character = characterId ? await database.character.findUnique({ where: { id: characterId }, select: { className: true, spec: true } }) : null;
  if (!character || dpsKind(character.className, character.spec) === kind) return;
  const spec = specsForRole(character.className, "DPS").find(row => dpsKind(character.className, row.name) === kind);
  if (spec) await raids.setSignupSpec(raidId, guildId, memberId, spec.name).catch(() => undefined);
}

/** Runs under the guild's own WoW version: the companion's calls have no Discord command around them that would set it. */
export async function applySignupAnswers(database: PrismaClient, guildId: string, jobs: readonly SignupAnswerJob[]): Promise<SignupAnswerSummary> {
  return withEdition(await guildEdition(database, guildId), () => applyAnswers(database, guildId, jobs));
}
async function applyAnswers(database: PrismaClient, guildId: string, jobs: readonly SignupAnswerJob[]): Promise<SignupAnswerSummary> {
  const summary: SignupAnswerSummary = { applied: 0, unchanged: 0, failed: 0, changedRaidIds: [] };
  const raids = createRaidService(database);
  for (const job of jobs) {
    const at = Date.parse(job.at);
    const raid = Number.isFinite(at)
      ? await database.raid.findFirst({ where: { id: job.raidId, guildId, status: "PLANNED", isTest: false }, select: { id: true, coreId: true, recruitingAt: true } })
      : null;
    if (!raid) { summary.failed++; continue; }
    const existing = await database.raidSignup.findUnique({ where: { raidId_memberId: { raidId: job.raidId, memberId: job.memberId } } });
    if (existing && at <= lastSignupChange(existing)) { summary.unchanged++; continue; }
    if (existing && await clickedBeforeLink(database, existing, job)) { summary.unchanged++; continue; }
    const inCore = raid.coreId ? await database.raidCoreMember.count({ where: { coreId: raid.coreId, memberId: job.memberId } }) > 0 : false;
    // A core's raid is private (core-privacy.ts): a click of somebody who left the core, or was never in it, does not let them in.
    if (job.insidersOnly && isPrivateRaid(raid) && !inCore && (!existing || existing.status === "CANCELLED")) { summary.failed++; continue; }
    try {
      if (job.status === "DECLINED") {
        // "Can't" frees the member's place. With no signup there is nothing to cancel, but a core waits for each of its players' answers:
        // theirs is kept as "can't come", as an absence is (mobile-absences.ts), so nobody asks them again.
        if (!existing && inCore) {
          const stamp = new Date(at);
          const { count } = await database.raidSignup.createMany({ data: [{ raidId: job.raidId, memberId: job.memberId, status: "CANCELLED", role: job.role ?? "DPS", signedUpAt: stamp, cancelledAt: stamp }], skipDuplicates: true });
          if (count) { summary.applied++; summary.changedRaidIds.push(job.raidId); } else summary.unchanged++;
          continue;
        }
        if (!existing || existing.status === "CANCELLED") { summary.unchanged++; continue; }
        await raids.cancelSignup(job.raidId, guildId, job.memberId);
      } else {
        const role = (job.role ?? existing?.role ?? "DPS") as RaidRole;
        const wantMaybe = job.status === "TENTATIVE";
        const guessed = job.roleGuessed === true;
        const same = existing && existing.role === role && ((existing.roleGuessed ?? false) === guessed || job.late !== undefined) && !job.kind && (wantMaybe ? existing.status === "MAYBE" : ACTIVE.has(existing.status));
        // "I'll be late" on an answer that otherwise stands: only the mark changes, the player keeps their place in the order.
        const setLate = async () => {
          if (job.late === undefined || Date.now() - at > LEAD_REQUEST_MS) return false;
          const { count } = await database.raidSignup.updateMany({ where: { raidId: job.raidId, memberId: job.memberId, late: !job.late, status: { not: "CANCELLED" } }, data: { late: job.late } });
          return count > 0;
        };
        if (same) {
          if (await setLate()) { summary.applied++; summary.changedRaidIds.push(job.raidId); } else summary.unchanged++;
          continue;
        }
        const byCharacter = (await database.guildSettings?.findUnique({ where: { guildId }, select: { characterSignups: true } }))?.characterSignups ?? false;
        await raids.signup(job.raidId, guildId, job.memberId, role, wantMaybe ? "MAYBE" : "AVAILABLE", byCharacter ? job.characterId : undefined, true, false, { roleGuessed: guessed });
        if (role === "DPS" && job.kind) await pickDpsKind(database, raids, job.raidId, guildId, job.memberId, job.characterId, job.kind === "M" ? "MELEE" : "RANGED");
        await setLate();
      }
      summary.applied++;
      summary.changedRaidIds.push(job.raidId);
    } catch {
      summary.failed++;
    }
  }
  // Lead pressed in game: volunteer once the answer above made them a signed-up player. The addon keeps the request only until
  // the standings show a leader, and a request older than a day is ignored, so a later step-down on Discord is not undone.
  for (const job of jobs) {
    if (!job.lead || Date.now() - Date.parse(job.at) > LEAD_REQUEST_MS) continue;
    const result = await volunteerToLead(database, job.raidId, guildId, job.memberId).catch(() => null);
    if (result?.status === "leading") summary.changedRaidIds.push(job.raidId);
  }
  summary.changedRaidIds = [...new Set(summary.changedRaidIds)];
  return summary;
}

/** A Discord display name as the addon can use it: letters (accents too), spaces, ' and - only, at most 40. */
export function discordName(value: string | null | undefined): string {
  return (value ?? "").normalize("NFC").replace(/[^\p{L}\p{M} '-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 40);
}

/** One raid's answers as the addon shows them: compact rows, nearest raids only. */
/** `kind`: M (melee) or R (ranged) for a DPS row whose class or spec tells (services/dps-kind.ts); left out otherwise.
 *  `late`: the player said they will be late. */
export interface AddonRaidSignup { name: string; role: "T" | "H" | "D"; class: string; status: "S" | "M" | "W"; at: number; kind?: "M" | "R"; late?: true }

const ROLE_LETTER = { TANK: "T", HEALER: "H", DPS: "D" } as const;
const STATUS_LETTER = { SIGNED_UP: "S", MAYBE: "M", WAITLISTED: "W" } as const;

export function addonSignupRows(signups: readonly {
  role: string; status: string; signedUpAt: Date; characterName?: string | null; spec?: string | null; late?: boolean;
  character?: { name: string; className: string } | null;
  member?: { displayName?: string | null; characters?: readonly { name: string; className: string }[] } | null;
}[], limit = 40): AddonRaidSignup[] {
  const rows: AddonRaidSignup[] = [];
  for (const signup of signups) {
    const letter = STATUS_LETTER[signup.status as keyof typeof STATUS_LETTER];
    const role = ROLE_LETTER[signup.role as keyof typeof ROLE_LETTER];
    const character = signup.character ?? signup.member?.characters?.[0] ?? null;
    // (13 Dec 2026) A Discord sign-up with no character linked kept no row at all, so the addon never knew of it (owner: Vaquero
    // signed up on Discord, missing in game). Its Discord name stands in; the addon matches it to a guild character by name.
    const name = (signup.character?.name ?? signup.characterName ?? character?.name ?? discordName(signup.member?.displayName)).trim();
    if (!letter || !role || !name) continue;
    const kind = role === "D" ? dpsKind(character?.className, signup.spec) : null;
    rows.push({ name: name.slice(0, 40), role, class: (character?.className ?? "").toUpperCase().replace(/[^A-Z]/g, ""), status: letter, at: Math.floor(signup.signedUpAt.getTime() / 1000),
      ...(kind ? { kind: kind === "MELEE" ? "M" as const : "R" as const } : {}), ...(signup.late ? { late: true as const } : {}) });
    if (rows.length >= limit) break;
  }
  return rows;
}
