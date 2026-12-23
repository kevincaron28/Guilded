import type { PrismaClient } from "../generated/prisma/client.js";
import { cleanOptions, createPollService, tallyVotes } from "./poll.js";

// Phone app 1.0: guild polls. The same Poll and PollVote rows as the Discord buttons (services/poll.ts does the voting), so a phone vote
// counts exactly like a Discord one. Members of that guild only (credential -> Discord user -> active member of the server).
// Polls are counts only: no voter name or id is ever sent. `mine` is the caller's own picks.

type Db = Pick<PrismaClient, "member" | "poll" | "pollVote" | "guildSettings" | "guild">;

export interface PhonePoll {
  id: string;
  question: string;
  options: string[];
  maxChoices: number;
  /** Closed by an officer or past its closing time. */
  closed: boolean;
  closesAt: string | null;
  createdAt: string;
  /** Votes per option, in option order. */
  counts: number[];
  /** Members who voted. */
  total: number;
  /** The caller's own picks (option indexes). */
  mine: number[];
}

export const POLLS_OPEN_MAX = 20;
export const POLLS_CLOSED_DAYS = 14;
export const POLL_OPTIONS_MAX = 10;
export const POLL_HOURS_MAX = 24 * 30;
const GUILD_ID = /^\d{5,30}$/;
const POLL_ID = /^[A-Za-z0-9_-]{8,40}$/;

async function activeMember(database: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean) {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !allows(guildDiscordId)) return null;
  return database.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: guildDiscordId } }, select: { id: true, guildId: true } });
}

type PollRow = { id: string; question: string; options: string[]; maxChoices: number; closed: boolean; closesAt: Date | null; createdAt: Date };

function view(poll: PollRow, votes: { pollId: string; memberId: string; option: number }[], memberId: string, now: Date): PhonePoll {
  const own = votes.filter((vote) => vote.pollId === poll.id);
  return {
    id: poll.id, question: poll.question, options: poll.options, maxChoices: poll.maxChoices,
    closed: poll.closed || (!!poll.closesAt && poll.closesAt.getTime() <= now.getTime()),
    closesAt: poll.closesAt ? poll.closesAt.toISOString() : null, createdAt: poll.createdAt.toISOString(),
    counts: tallyVotes(poll.options.length, own), total: new Set(own.map((vote) => vote.memberId)).size,
    mine: own.filter((vote) => vote.memberId === memberId).map((vote) => vote.option).sort((a, b) => a - b)
  };
}

const SELECT = { id: true, question: true, options: true, maxChoices: true, closed: true, closesAt: true, createdAt: true } as const;

async function polls(database: Db, guildId: string, memberId: string, where: object, now: Date): Promise<PhonePoll[]> {
  const rows = await database.poll.findMany({ where: { guildId, ...where }, orderBy: { createdAt: "desc" }, take: POLLS_OPEN_MAX, select: SELECT });
  if (!rows.length) return [];
  const votes = await database.pollVote.findMany({ where: { pollId: { in: rows.map((row) => row.id) } }, select: { pollId: true, memberId: true, option: true } });
  return rows.map((row) => view(row, votes, memberId, now));
}

/** Open polls and the ones closed in the last two weeks; null for anyone who is not an active member. */
export async function pollsFor(database: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean = () => true, now = new Date()): Promise<{ polls: PhonePoll[] } | null> {
  const member = await activeMember(database, discordUserId, guildDiscordId, allows);
  if (!member) return null;
  const since = new Date(now.getTime() - POLLS_CLOSED_DAYS * 86_400_000);
  const rows = await polls(database, member.guildId, member.id, { OR: [{ closed: false, OR: [{ closesAt: null }, { closesAt: { gt: now } }] }, { createdAt: { gte: since } }] }, now);
  // Open ones first, then the closed ones, newest first within each.
  return { polls: [...rows.filter((poll) => !poll.closed), ...rows.filter((poll) => poll.closed)] };
}

export type VoteResult = { status: "ok"; poll: PhonePoll; guildId: string } | { status: "invalid" } | { status: "forbidden" } | { status: "gone" } | { status: "refused"; message: string };

/**
 * Sets the caller's picks. A single-choice poll takes exactly one option (choosing again replaces it); a multiple-choice poll takes up
 * to maxChoices, and an empty list clears them. It goes through the same vote() as the Discord buttons, one toggle per changed option.
 */
export async function votePoll(database: Db, discordUserId: string, input: Record<string, unknown>, allows: (id: string) => boolean = () => true, now = new Date()): Promise<VoteResult> {
  const pollId = input["pollId"];
  const choices = input["choices"];
  if (typeof pollId !== "string" || !POLL_ID.test(pollId) || !Array.isArray(choices) || choices.length > POLL_OPTIONS_MAX || !choices.every((c) => Number.isInteger(c) && c >= 0)) return { status: "invalid" };
  const member = await activeMember(database, discordUserId, input["guildDiscordId"], allows);
  if (!member) return { status: "forbidden" };
  const poll = await database.poll.findFirst({ where: { id: pollId, guildId: member.guildId }, select: SELECT });
  if (!poll) return { status: "gone" };
  const wanted = [...new Set(choices as number[])].sort((a, b) => a - b);
  if (wanted.length !== choices.length || wanted.some((option) => option >= poll.options.length)) return { status: "invalid" };
  const max = poll.maxChoices ?? 1;
  if (wanted.length > max || (max === 1 && wanted.length !== 1)) return { status: "invalid" };
  const service = createPollService(database as unknown as PrismaClient);
  try {
    const current = (await database.pollVote.findMany({ where: { pollId, memberId: member.id }, select: { option: true } })).map((vote) => vote.option);
    if (max === 1) await service.vote(pollId, member.guildId, member.id, wanted[0] as number);
    else {
      // Removals first, so a swap never goes over the limit.
      for (const option of current.filter((o) => !wanted.includes(o))) await service.vote(pollId, member.guildId, member.id, option);
      for (const option of wanted.filter((o) => !current.includes(o))) await service.vote(pollId, member.guildId, member.id, option);
    }
  } catch (error) {
    return { status: "refused", message: error instanceof Error ? error.message : "Could not record your vote." };
  }
  const [fresh] = await polls(database, member.guildId, member.id, { id: pollId }, now);
  return fresh ? { status: "ok", poll: fresh, guildId: member.guildId } : { status: "gone" };
}

export type CreateResult = { status: "ok"; poll: PhonePoll; guildId: string; channelId: string | null } | { status: "invalid"; message: string } | { status: "forbidden" };

/** An officer's new poll. Saved with the same rules as /organize poll create; the caller posts the Discord message with the returned channelId. */
export async function createPhonePoll(database: Db, discordUserId: string, input: Record<string, unknown>, isOfficer: (guildId: string) => Promise<boolean>, allows: (id: string) => boolean = () => true, now = new Date()): Promise<CreateResult> {
  const member = await activeMember(database, discordUserId, input["guildDiscordId"], allows);
  if (!member) return { status: "forbidden" };
  const question = typeof input["question"] === "string" ? input["question"].trim() : "";
  if (question.length < 3 || question.length > 250) return { status: "invalid", message: "Write the question first (3 to 250 characters)." };
  const raw = input["options"];
  if (!Array.isArray(raw) || raw.length > POLL_OPTIONS_MAX || !raw.every((o) => typeof o === "string")) return { status: "invalid", message: "A poll needs 2 to 10 options." };
  let options: string[];
  try { options = cleanOptions(raw as string[]); } catch (error) { return { status: "invalid", message: error instanceof Error ? error.message : "Check the options." }; }
  const hours = input["closesInHours"] ?? 0;
  if (typeof hours !== "number" || !Number.isFinite(hours) || hours < 0 || hours > POLL_HOURS_MAX) return { status: "invalid", message: "Close it within 30 days, or leave it open." };
  if (input["multi"] !== undefined && typeof input["multi"] !== "boolean") return { status: "invalid", message: "Check the options." };
  if (!await isOfficer(member.guildId)) return { status: "forbidden" };
  const service = createPollService(database as unknown as PrismaClient);
  const created = await service.create({ guildId: member.guildId, question, options, createdBy: discordUserId, closesAt: hours > 0 ? new Date(now.getTime() + Math.round(hours * 3_600_000)) : null, maxChoices: input["multi"] === true ? options.length : 1 });
  const settings = await database.guildSettings.findUnique({ where: { guildId: member.guildId }, select: { notifyChannelId: true } });
  const [poll] = await polls(database, member.guildId, member.id, { id: created.id }, now);
  return { status: "ok", poll: poll as PhonePoll, guildId: member.guildId, channelId: settings?.notifyChannelId ?? null };
}

export type CloseResult = { status: "ok"; poll: PhonePoll; guildId: string } | { status: "invalid" } | { status: "forbidden" } | { status: "gone" } | { status: "refused"; message: string };

/** Phone page review 13 (22 Dec 2026, Kevin: "All 6"): an officer closes a poll early, as /organize poll close does. */
export async function closePhonePoll(database: Db, discordUserId: string, input: Record<string, unknown>, isOfficer: (guildId: string) => Promise<boolean>, allows: (id: string) => boolean = () => true, now = new Date()): Promise<CloseResult> {
  const pollId = input["pollId"];
  if (typeof pollId !== "string" || !POLL_ID.test(pollId)) return { status: "invalid" };
  const member = await activeMember(database, discordUserId, input["guildDiscordId"], allows);
  if (!member) return { status: "forbidden" };
  if (!await isOfficer(member.guildId)) return { status: "forbidden" };
  try { await createPollService(database as unknown as PrismaClient).close(pollId, member.guildId); }
  catch (error) {
    const message = error instanceof Error ? error.message : "That poll was not closed.";
    return /not found/i.test(message) ? { status: "gone" } : { status: "refused", message: message.slice(0, 200) };
  }
  const [poll] = await polls(database, member.guildId, member.id, { id: pollId }, now);
  return poll ? { status: "ok", poll, guildId: member.guildId } : { status: "gone" };
}
