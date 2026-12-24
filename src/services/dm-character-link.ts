import { escapeMarkdown, type Message } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { asLang, t, type Lang } from "../i18n.js";
import { hostedPilot } from "../hosted-pilot.js";
import { claimCharacter } from "./character-autolink.js";
import { displayCharacterName, loadFullNameBook } from "./character-display.js";
import { companionDownloadLine } from "./companion-download.js";
import { linkUndoRows } from "./companion-link-dm.js";
import { queueNamedClaim, tellLinkConflicts } from "./link-conflict-dm.js";
import { foldKey, parseInviteName, type ParsedInviteName } from "./invite-queue.js";
import { outsideGuild } from "./invite-request.js";

// Owner request (17 November 2026): "why when I message the bot my character name it doesn't link it". A DM that is a full
// character name ("First Last") links that character to the member, the same as /character link with a typed name: the weakest
// proof ("named"), so a character another member holds is never moved (the companion sign-in proves ownership). Replies are
// in each server's language, name no other member, and carry the "This isn't my character" undo of every automatic link.

type Database = Pick<PrismaClient, "member" | "character" | "unclaimedCharacter" | "guildSettings" | "memberLinkNotice" | "characterVerifyClaim" | "guildRosterEntry" | "publicRunPlayer" | "$transaction">;

export const DM_LINK_REPLY_GAP_MS = 10_000;
const lastReply = new Map<string, number>();

type Found = { id: string; name: string; displayName: string | null };
export type Outcome = { kind: "linked"; character: Found } | { kind: "mine"; character: Found } | { kind: "other"; queued?: boolean } | { kind: "none" };

interface Place { memberId: string; guildId: string; discordGuildId: string; server: string; lang: Lang }

/**
 * Owner request (15 December 2026, "make sure a bot DM also works and that it appears in invitation guilde if the person
 * hasn't joined the in-game guild"): a DM name the server does not know yet (not in its stored roster, so not in the guild)
 * becomes a guild invite request in that server's invite channel, the same as typing it there. Returns the line to answer
 * with, or null when that server takes no requests (no invite channel or the queue is off). The character links to the
 * member by itself once it joins (invite-prelink.ts).
 */
/** False when this member may not link a character on that server (not a World of Warcraft player there). */
export type CanLink = (place: { discordGuildId: string }) => Promise<boolean>;

export type RequestInvite = (place: { discordGuildId: string; lang: Lang }, parsed: ParsedInviteName) => Promise<string | null>;

/** One server's answer for a typed name. `apply` false only looks (nothing is linked). */
export async function linkNamedCharacter(database: Database, place: Pick<Place, "memberId" | "guildId">, parsed: ParsedInviteName, apply = true): Promise<Outcome> {
  const wanted = foldKey(parsed.displayName);
  const first = parsed.displayName.split(" ")[0]!;
  const same = (row: { name: string; displayName?: string | null }) => foldKey(row.name) === wanted || (row.displayName ? foldKey(row.displayName) === wanted : false);
  const held = (await database.character.findMany({ where: { guildId: place.guildId, name: { startsWith: first, mode: "insensitive" } }, select: { id: true, name: true, displayName: true, memberId: true }, take: 200 }))
    .filter(same);
  if (held.length) {
    const mine = held.find((row) => row.memberId === place.memberId);
    if (mine) return { kind: "mine", character: mine };
    // Linked to someone else: never switched; the officers confirm whose it is (owner, 21 Dec 2026).
    const theirs = held.length === 1 ? held[0]! : null;
    const queued = apply && theirs ? await queueNamedClaim(database as never, place.guildId, place.memberId, theirs.id).catch(() => false) : false;
    return { kind: "other", queued };
  }
  const matching = (await database.unclaimedCharacter.findMany({ where: { guildId: place.guildId }, select: { id: true, name: true, displayName: true }, take: 5_000 })).filter(same);
  // An old first-name-only row ("Chad", shown as "Chad Ho") beside the full-name row ("Chad Ho") is the same character, not
  // two: the row whose own name matches wins (19 Nov 2026, a member got "I don't know Chad Ho" because of it).
  const exact = matching.filter((row) => foldKey(row.name) === wanted);
  const unclaimed = exact.length ? exact : matching;
  if (unclaimed.length > 1) return { kind: "none" }; // two reported characters spell the same: not guessing
  if (!apply) return unclaimed.length ? { kind: "linked", character: unclaimed[0]! } : { kind: "none" };
  try {
    // /character link: an unclaimed row, else one this member unlinked themselves (it comes back). Throws when there is nothing.
    const result = await claimCharacter(database as never, place.guildId, place.memberId, unclaimed[0]?.id ?? parsed.displayName);
    const row = result.row as { name: string; displayName?: string | null };
    const created = await database.character.findFirst({ where: { memberId: place.memberId, name: row.name }, select: { id: true, name: true, displayName: true } });
    return { kind: "linked", character: created ?? { id: "", name: row.name, displayName: row.displayName ?? null } };
  } catch {
    return { kind: "none" };
  }
}

/** The named character is not in the stored guild roster, and neither is any character of this member (an alt of a guildmate is only linked). */
async function stillOutside(database: Database, place: Pick<Place, "memberId" | "guildId">, parsed: ParsedInviteName): Promise<boolean> {
  try {
    if (!await outsideGuild(database, place.guildId, parsed.displayName)) return false;
    const own = await database.character.findMany({ where: { memberId: place.memberId }, select: { name: true, displayName: true } });
    for (const row of own) if (!await outsideGuild(database, place.guildId, row.displayName ?? row.name)) return false;
    return true;
  } catch { return false; }
}

async function placesOf(database: Database, discordUserId: string): Promise<Place[]> {
  const rows = await database.member.findMany({
    where: { discordUserId, status: { not: "LEFT" }, isTest: false },
    select: { id: true, guildId: true, guild: { select: { discordId: true, name: true, settings: { select: { language: true } } } } }
  });
  return rows.filter((row) => hostedPilot.allows(row.guild.discordId)).map((row) => ({
    memberId: row.id, guildId: row.guildId, discordGuildId: row.guild.discordId, server: row.guild.name ?? "Discord", lang: asLang(row.guild.settings?.language)
  }));
}

/** The reply and the characters it offers an undo for, or null when the user belongs to no server using Guilded. */
export async function answerCharacterDm(database: Database, discordUserId: string, parsed: ParsedInviteName, options: { offerOnly?: boolean; requestInvite?: RequestInvite; canLink?: CanLink } = {}) {
  const places = await placesOf(database, discordUserId);
  if (!places.length) return null;
  const lang = places[0]!.lang;
  const name = escapeMarkdown(parsed.displayName);
  const lines: string[] = [];
  const undo: Found[] = [];
  let bookGuildId = "";
  let linked = 0;
  let known = 0;
  let someoneElse = false;
  let requested = 0;
  let notWow = 0;
  const claimed: Place[] = [];
  for (const place of places) {
    const server = escapeMarkdown(place.server);
    if (options.canLink && !(await options.canLink({ discordGuildId: place.discordGuildId }).catch(() => true))) { notWow++; continue; }
    const outcome = await linkNamedCharacter(database, place, parsed, !options.offerOnly);
    if (outcome.kind === "linked" && options.offerOnly) { linked++; lines.push(t(place.lang, "dmlink.offer", { name, server })); }
    else if (outcome.kind === "linked") {
      linked++; undo.push(outcome.character); bookGuildId ||= place.guildId;
      lines.push(t(place.lang, "dmlink.linked", { name: escapeMarkdown(displayCharacterName(outcome.character)), server }));
    } else if (outcome.kind === "mine") { known++; lines.push(t(place.lang, "dmlink.mine", { name, server })); }
    else if (outcome.kind === "other") {
      someoneElse = true; lines.push(t(place.lang, outcome.queued ? "dmlink.otherQueued" : "dmlink.other", { name, server }));
      if (outcome.queued) claimed.push(place);
    }
    else if (!options.offerOnly && options.requestInvite) {
      const line = await options.requestInvite({ discordGuildId: place.discordGuildId, lang: place.lang }, parsed).catch(() => null);
      if (line) { requested++; lines.push(places.length > 1 ? `**${server}**: ${line}` : line); }
    }
    // Linked, but nobody in the guild yet: the link alone never told an officer, so the invite request goes in too (23 Dec 2026).
    if ((outcome.kind === "linked" || outcome.kind === "mine") && !options.offerOnly && options.requestInvite && await stillOutside(database, place, parsed)) {
      const line = await options.requestInvite({ discordGuildId: place.discordGuildId, lang: place.lang }, parsed).catch(() => null);
      if (line) lines.push(places.length > 1 ? `**${server}**: ${line}` : line);
    }
  }
  if (notWow && !linked && !known && !someoneElse && !requested) return { content: t(lang, "link.wowOnly"), undo, lang, bookGuildId, claimed };
  if (options.offerOnly) return linked ? { content: lines.filter((line) => line.length).join("\n"), undo, lang, bookGuildId, claimed } : null;
  if (!linked && !known && !someoneElse && !requested) lines.push(t(lang, "dmlink.none", { name }));
  else if (someoneElse) lines.push(t(lang, "dmlink.otherHow"), companionDownloadLine(lang));
  if (requested) lines.push(t(lang, "dmlink.requested"));
  if (linked) lines.push(t(lang, "dmlink.hint"));
  return { content: lines.join("\n").slice(0, 1900), undo, lang, bookGuildId, claimed };
}

/**
 * A DM that is a full character name links it. Returns true when the DM was a name (answered or rate limited).
 * `afterInvite`: the DM already became a guild invite request, so nothing is linked; a matching known character is only offered.
 */
export async function handleCharacterDm(message: Message, database: Database, options: { afterInvite?: boolean; now?: number; requestInvite?: RequestInvite; canLink?: CanLink } = {}): Promise<boolean> {
  if (message.guildId || message.author.bot) return false;
  const parsed = parseInviteName(message.content);
  if (!parsed) return false;
  if (!options.afterInvite) {
    const now = options.now ?? Date.now();
    if (now - (lastReply.get(message.author.id) ?? 0) < DM_LINK_REPLY_GAP_MS) return true; // no reply loops, no spam
    lastReply.set(message.author.id, now);
    if (lastReply.size > 5_000) for (const [id, at] of lastReply) if (now - at > DM_LINK_REPLY_GAP_MS) lastReply.delete(id);
  }
  const answer = await answerCharacterDm(database, message.author.id, parsed, { offerOnly: options.afterInvite === true, ...(options.requestInvite ? { requestInvite: options.requestInvite } : {}), ...(options.canLink ? { canLink: options.canLink } : {}) });
  if (!answer) return !options.afterInvite;
  const components = answer.undo.length ? linkUndoRows(answer.lang, answer.undo, await loadFullNameBook(database as never, answer.bookGuildId)) : [];
  await message.reply({ content: answer.content, components, allowedMentions: { parse: [] } }).catch(() => undefined);
  // The officer log hears about each named claim on a character someone else holds (the reply above already told the member).
  for (const place of answer.claimed) {
    await tellLinkConflicts(message.client, database as never, { id: place.guildId, discordId: place.discordGuildId }, place.lang, { toldClaimants: [place.memberId] }).catch(() => 0);
  }
  return true;
}

/** Test hook. */
export const resetDmLinkRateLimit = () => lastReply.clear();
