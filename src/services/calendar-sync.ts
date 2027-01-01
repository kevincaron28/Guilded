import { isPrivateRaid } from "./core-privacy.js";
import { DEFAULT_ZONE, wallText } from "./calendar-time.js";
import type { Prisma, PrismaClient, RaidRole } from "../generated/prisma/client.js";
import type { AddonCalendarEvent } from "../integrations/addon.js";
import { findCharacter } from "./character-match.js";
import { createRaidService } from "./raid.js";
import { addonSignupRows, discordName, type AddonRaidSignup } from "./signup-answers.js";
import { samePeopleOf, sameNamesFor, samePersonKey } from "./raid-same-person.js";
import { isOpenRaidLoot, lootLabel, DEFAULT_OPEN_RAID_LOOT, type OpenRaidLoot } from "./open-raid.js";
import { dpsKind, guessRaidRole } from "./dps-kind.js";
import { localClassName } from "./character-display.js";
import { t, type Lang } from "../i18n.js";

// The in-game guild calendar -> Discord. The addon reads the guild's calendar events and who
// answered each one; here they fill in signups of the Discord raid at the same time.
// Discord stays the official signup list: someone who already signed up (or cancelled) on Discord is
// never changed, and a declined answer changes nothing. Events with no Discord raid are only reported.

// A Discord raid within this long of the calendar event counts as the same raid.
const MATCH_WINDOW_MS = 90 * 60 * 1000;

interface LinkedCharacter { id: string; name: string; realm: string; memberId: string }

export interface CalendarMatch {
  ref: string;
  title: string;
  raidId: string;
  raidTitle: string;
  entries: { memberId: string; name: string; characterId?: string; availability: "AVAILABLE" | "MAYBE" }[];
  declined: number;
  unlinked: string[];
  // Coming ("Name") and tentative ("Name?") answers of characters not linked to a member, for the sign-up post.
  // Optional: plans queued before 9 Dec 2026 have none and leave the post's list as it was.
  unlinkedAnswers?: string[];
}

/** A Discord raid to make from an in-game event. */
export interface GameRaidCreate {
  ref: string;
  title: string;
  startsAt: Date;
  description?: string;
  coreId?: string;
  coreName?: string;
  lootMethod?: OpenRaidLoot;
  /** No loot picked on the panel or typed in the description: the default, marked as such. */
  lootDefault?: true;
  leaderMemberId?: string;
  leaderName?: string;
  preset?: string;
  entries: CalendarMatch["entries"];
  unlinkedAnswers: string[];
}

/** What the calendar scan changes in the raids the bot made from in-game events. Optional: plans queued before have none. */
export interface GamePlan {
  // When the addon read the calendar (the upload time for companions that do not send it).
  scanAt: Date;
  // The companion sent the read time: only then can a missing event be told from a calendar that was not read.
  confirmed: boolean;
  creates: GameRaidCreate[];
  edits: { raidId: string; title?: string; startsAt?: Date }[];
  // (11 Dec 2026) An open raid made from an event before its maker was known: its maker leads it now. Optional for older plans.
  leads?: { raidId: string; memberId: string; name: string }[];
  seen: string[];
  // now: the event was renamed "CANCELLED - ..." in game (no second read needed).
  missing: { raidId: string; title: string; now?: boolean }[];
}

export interface CalendarPlan {
  matches: CalendarMatch[];
  unmatched: { title: string; startsAt: Date; reason?: string }[];
  game?: GamePlan;
}

/** The scan's details for planCalendarSync's game part; leave out to only match and report (the pre-11 Dec behaviour). */
export interface GameScan {
  scanAt: Date;
  confirmed: boolean;
  cores: { id: string; name: string }[];
}

// A scan older than this makes no raid (a member's companion uploading an old file could bring back a deleted event).
const FRESH_SCAN_MS = 12 * 3_600_000;
// Events this close to now are not made into raids (Discord refuses a raid in the past).
const CREATE_LEAD_MS = 5 * 60_000;
// The addon reads 30 days ahead; a raid further than this from the read is never treated as missing.
const MISSING_HORIZON_MS = 28 * 86_400_000;
// A Discord raid within this long of an in-game event with another title is taken as the same raid: no second one is made.
const NEARBY_MS = 30 * 60_000;
/** Two reads missing the event this far apart cancel its raid. */
export const MISSING_CONFIRM_MS = 10 * 60_000;

// The raid presets the event's raid (or a raid named in its title) picks; services/raid-presets.ts.
const PRESET_WORDS: [RegExp, string][] = [[/barrow/i, "barrow"], [/hyjal/i, "hyjal"], [/onyxia/i, "onyxia"]];

const LOOT_WORDS: [RegExp, OpenRaidLoot][] = [
  [/\+\s*1|plus\s*one|plus\s*1/i, "MS_OS_PLUS1"], [/soft|\bsr\b|r[ée]serv/i, "SOFT_RES"], [/council|\blc\b|conseil/i, "LOOT_COUNCIL"],
  [/master|\bml\b|ma[iî]tre/i, "MASTER_LOOT"], [/group|need before greed|groupe/i, "GROUP_LOOT"], [/ms\s*[>/]\s*os|main\s*spec|need|besoin/i, "MS_OS"]
];

const keyword = (text: string, names: string) => new RegExp(`(?:^|[\\n,;|\\[])\\s*(?:${names})\\s*[:=]\\s*([^\\n,;|\\]]+)`, "i").exec(text)?.[1]?.trim() ?? "";
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Core, loot method and leader an in-game event asks for: Guilded's panel first, then words in its title or description. */
export function readEventChoices(event: Pick<AddonCalendarEvent, "title" | "description" | "core" | "loot" | "lead" | "creator">, cores: readonly { id: string; name: string }[]):
  { core?: { id: string; name: string }; loot?: OpenRaidLoot; lead?: string } {
  const text = `${event.title}\n${event.description ?? ""}`;
  const named = (value: string) => {
    const wanted = value.trim().toLowerCase();
    if (!wanted) return undefined;
    const exact = cores.filter(core => core.name.trim().toLowerCase() === wanted);
    if (exact.length === 1) return exact[0];
    const starts = cores.filter(core => core.name.trim().toLowerCase().startsWith(wanted));
    return starts.length === 1 ? starts[0] : undefined;
  };
  let core = event.core ? named(event.core) : undefined;
  if (!core) { const typed = keyword(text, "core"); if (typed) core = named(typed); }
  if (!core && !event.core) {
    // A core's whole name written anywhere in the title or description (one core only, names of 3 letters or more).
    const mentioned = cores.filter(row => row.name.trim().length >= 3 && new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegex(row.name.trim())}($|[^\\p{L}\\p{N}])`, "iu").test(text));
    if (mentioned.length === 1) core = mentioned[0];
  }
  const lootText = event.loot ?? keyword(text, "loot|butin");
  const loot = isOpenRaidLoot(event.loot) ? event.loot : lootText ? LOOT_WORDS.find(([pattern]) => pattern.test(lootText))?.[1] : undefined;
  const lead = (event.lead ?? keyword(text, "lead|leader|meneur")) || event.creator || undefined;
  return { ...(core ? { core } : {}), ...(loot ? { loot } : {}), ...(lead ? { lead: lead.trim().slice(0, 40) } : {}) };
}

/** Does the event say it is a raid (whatever type was picked in the game's window)? */
export function looksLikeRaid(event: Pick<AddonCalendarEvent, "title" | "description" | "instance">): boolean {
  return /\braids?\b/i.test(`${event.title}\n${event.description ?? ""}`) || !!eventPreset(event);
}

// The linked character who leads a raid made from this event: the Lead: word, else the event's maker.
function eventLeader(event: AddonCalendarEvent, cores: readonly { id: string; name: string }[], characters: LinkedCharacter[]) {
  const lead = readEventChoices(event, cores).lead;
  return lead ? findCharacter(characters, lead, "") : undefined;
}

// "Lead: volunteer" (the panel's "not me") or the same word in another language: nobody leads until someone presses Lead.
const NO_LEAD = /^(volunteer|volontaire|b[eé]n[eé]vole|freiwillig|voluntario|none|aucun|personne|nobody)$/i;

/** The maker (or Lead: name) of an event when that character is linked to nobody: shown as the lead by character name
 *  until they link it (owner, 11 Dec 2026: "he doesnt seem linked so it should be done automatically"). */
export function unlinkedLeadName(event: AddonCalendarEvent, cores: readonly { id: string; name: string }[], characters: LinkedCharacter[]): string | undefined {
  const lead = readEventChoices(event, cores).lead?.split("-")[0]?.trim();
  if (!lead || NO_LEAD.test(lead) || findCharacter(characters, lead, "")) return undefined;
  return lead.slice(0, 36);
}

export const UNLINKED_LEAD_MARK = " \u{1F451}";

// (11 Dec 2026) An in-game answer of a character linked to nobody keeps its class as " [WARRIOR]" (shown as a class and likely role).
const CLASS_TAG = / \[([A-Z]{2,20})\]$/;
const withClassTag = (name: string, className?: string) => className && /^[A-Z]{2,20}$/.test(className) ? `${name} [${className}]` : name;

/** One stored in-game answer: the character's name, class file name, tentative mark and lead crown. */
export function parseUnlinkedAnswer(entry: string): { name: string; className?: string; tentative: boolean; lead: boolean } {
  let text = entry;
  const lead = text.endsWith(UNLINKED_LEAD_MARK);
  if (lead) text = text.slice(0, -UNLINKED_LEAD_MARK.length);
  const tentative = text.endsWith("?");
  if (tentative) text = text.slice(0, -1);
  const tag = CLASS_TAG.exec(text);
  if (tag) text = text.slice(0, tag.index);
  return { name: text, ...(tag ? { className: tag[1] } : {}), tentative, lead };
}

// The unlinked lead heads the "answered in game" list, marked with a crown, whatever they answered in game.
function withUnlinkedLead(list: string[], name: string, className?: string): string[] {
  const own = list.map(parseUnlinkedAnswer).find(entry => entry.name === name);
  const rest = list.filter(entry => { const parsed = parseUnlinkedAnswer(entry); return parsed.name !== name && !parsed.lead; });
  return [`${withClassTag(name, className ?? own?.className)}${UNLINKED_LEAD_MARK}`, ...rest].slice(0, 40);
}

/** An in-game answer as the sign-up post shows it: "Name (Warrior, role ❔)", "Name (Mage, DPS)?", with the lead crown. */
export function unlinkedAnswerText(entry: string, lang: Lang): string {
  const parsed = parseUnlinkedAnswer(entry);
  let text = parsed.name;
  if (parsed.className) {
    const guess = guessRaidRole(parsed.className, null);
    text += ` (${localClassName(parsed.className, lang)}, ${guess.guessed ? t(lang, "signup.roleUnknown") : t(lang, "role.DPS")})`;
  }
  return `${text}${parsed.tentative ? "?" : ""}${parsed.lead ? UNLINKED_LEAD_MARK : ""}`;
}

/** (11 Dec 2026, owner: "some people dont want discord or to link") In-game answers of characters linked to nobody as sign-up rows:
 *  in the role columns (DPS for damage-only classes, else a guessed DPS marked ❔), counted, with their class icon and a 🎮. */
export function gameSignupRows(entries: readonly string[] | null | undefined) {
  return (entries ?? []).map(entry => {
    const parsed = parseUnlinkedAnswer(entry);
    const guess = parsed.className ? guessRaidRole(parsed.className, null) : { role: "DPS" as RaidRole, guessed: true };
    const character = parsed.className ? { className: parsed.className } : null;
    return {
      memberId: `game:${parsed.name}`, characterId: null, character, displayName: `${parsed.name} 🎮${parsed.lead ? UNLINKED_LEAD_MARK : ""}`,
      role: guess.role, status: parsed.tentative ? "MAYBE" : "SIGNED_UP", roleGuessed: guess.guessed, fromGame: true,
      kind: guess.role === "DPS" && parsed.className ? dpsKind(parsed.className, null) : null
    };
  });
}

/** The character name of an unlinked lead stored in a raid's in-game answers, if any. */
export const unlinkedLeadOf = (calendarUnlinked: readonly string[] | null | undefined) => {
  const entry = calendarUnlinked?.find(text => text.endsWith(UNLINKED_LEAD_MARK));
  return entry ? parseUnlinkedAnswer(entry).name : undefined;
};

// The leader comes to the raid: signed up as coming unless they already answered "coming".
function signUpLeader(entries: CalendarMatch["entries"], leader: LinkedCharacter) {
  const existing = entries.find(entry => entry.memberId === leader.memberId);
  if (existing) { existing.availability = "AVAILABLE"; return; }
  entries.push({ memberId: leader.memberId, name: leader.name, characterId: leader.id, availability: "AVAILABLE" });
}

/** The raid preset for the raid the officer picked in the event window, else a raid named in the title. */
export function eventPreset(event: Pick<AddonCalendarEvent, "title" | "instance" | "description">): string | undefined {
  for (const text of [event.instance ?? "", event.title, event.description ?? ""]) {
    const hit = PRESET_WORDS.find(([pattern]) => pattern.test(text));
    if (hit) return hit[1];
  }
  return undefined;
}

// One entry per player (the best answer of any of their characters), and the answers of characters nobody linked.
function readAnswers(event: AddonCalendarEvent, characters: LinkedCharacter[]) {
  const best = new Map<string, CalendarMatch["entries"][number]>();
  const unlinked = new Set<string>();
  const unlinkedAnswers = new Map<string, string>();
  let declined = 0;
  for (const invite of event.invites) {
    const character = findCharacter(characters, invite.character, invite.realm);
    if (!character) {
      unlinked.add(invite.character);
      const name = invite.character.trim().slice(0, 40);
      const shown = withClassTag(name, invite.class);
      if (name && invite.status !== "DECLINED" && unlinkedAnswers.get(name) !== shown) unlinkedAnswers.set(name, invite.status === "ACCEPTED" ? shown : `${shown}?`);
      continue;
    }
    if (invite.status === "DECLINED") { declined++; continue; }
    const availability = invite.status === "ACCEPTED" ? "AVAILABLE" : "MAYBE";
    const existing = best.get(character.memberId);
    if (!existing || (existing.availability === "MAYBE" && availability === "AVAILABLE")) {
      best.set(character.memberId, { memberId: character.memberId, name: invite.character, characterId: character.id, availability });
    }
  }
  return { entries: [...best.values()], declined, unlinked: [...unlinked], unlinkedAnswers: [...unlinkedAnswers.values()].slice(0, 40) };
}

export const emptyCalendarPlan = (): CalendarPlan => ({ matches: [], unmatched: [] });

type Tx = Pick<Prisma.TransactionClient, "raid">;

// An in-game event the addon renamed after its raid was cancelled on Discord ("CANCELLED - title" in the client's
// language; WoW Forever refuses to delete events, 10 Dec 2026). Nothing to sync and nothing to warn about.
const CANCELLED_TITLE = /^\s*(cancelled|canceled|annul[eé]e?|abgesagt|cancelad[ao])\s*[-–:]/i;
export const isCancelledCalendarTitle = (title: string) => CANCELLED_TITLE.test(title);

// Reads only: which Discord raid each upcoming calendar event is, and who answered what.
export async function planCalendarSync(tx: Tx, guildId: string, events: AddonCalendarEvent[], characters: LinkedCharacter[], now = new Date(), scan?: GameScan): Promise<CalendarPlan> {
  const plan = emptyCalendarPlan();
  const game: GamePlan | undefined = scan ? { scanAt: scan.scanAt, confirmed: scan.confirmed, creates: [], edits: [], seen: [], missing: [] } : undefined;
  // The raids the bot made from in-game events, by event id (recent and future ones; cancelled ones too, so they never come back).
  const gameRaids = scan ? (await tx.raid.findMany({
    where: { guildId, gameEventRef: { not: null }, scheduledAt: { gte: new Date(now.getTime() - 2 * 86_400_000) } },
    select: { id: true, title: true, scheduledAt: true, status: true, isTest: true, gameEventRef: true, open: true, leaderMemberId: true }
  })).filter(row => typeof row.gameEventRef === "string") : [];
  const byRef = new Map(gameRaids.map(row => [row.gameEventRef as string, row]));
  const presentRefs = new Set<string>();
  const fresh = !!scan && now.getTime() - scan.scanAt.getTime() <= FRESH_SCAN_MS;
  for (const event of events) {
    // Only events that have not ended long ago: old answers change nothing worth changing.
    if (event.startsAt.getTime() < now.getTime() - 2 * 3_600_000) continue;
    const linked = byRef.get(event.ref);
    if (isCancelledCalendarTitle(event.title)) {
      // Renamed "CANCELLED - ..." in game: the raid the bot made from it is cancelled too.
      if (game && linked && linked.status === "PLANNED") game.missing.push({ raidId: linked.id, title: linked.title, now: true });
      if (linked) presentRefs.add(event.ref);
      continue;
    }
    if (linked) {
      presentRefs.add(event.ref);
      if (linked.status !== "PLANNED" || linked.isTest) continue; // cancelled, started or ended: nothing to follow
      game?.seen.push(linked.id);
      const title = event.title.trim();
      const moved = Math.abs(linked.scheduledAt.getTime() - event.startsAt.getTime()) > 60_000;
      if (game && fresh && (title !== linked.title || moved) && event.startsAt.getTime() > now.getTime() + CREATE_LEAD_MS) {
        game.edits.push({ raidId: linked.id, ...(title !== linked.title && title.length >= 3 ? { title } : {}), ...(moved ? { startsAt: event.startsAt } : {}) });
      }
      const answers = readAnswers(event, characters);
      // The event's maker leads an open raid that has no leader yet, and is signed up (owner, 11 Dec 2026: "he created the raid so
      // will probably be the lead"; WoW's automatic Confirmed of the maker is not sent as an answer, PR 1535).
      const leader = scan ? eventLeader(event, scan.cores, characters) : undefined;
      if (game && leader && linked.open && !linked.leaderMemberId) {
        (game.leads ??= []).push({ raidId: linked.id, memberId: leader.memberId, name: leader.name });
        signUpLeader(answers.entries, leader);
      }
      const gameLead = scan && linked.open && !linked.leaderMemberId && !leader ? unlinkedLeadName(event, scan.cores, characters) : undefined;
      if (gameLead) answers.unlinkedAnswers = withUnlinkedLead(answers.unlinkedAnswers, gameLead, gameLead === event.creator?.split("-")[0]?.trim() ? event.creatorClass : undefined);
      plan.matches.push({ ref: event.ref, title: event.title, raidId: linked.id, raidTitle: title, entries: answers.entries, declined: answers.declined, unlinked: answers.unlinked, unlinkedAnswers: answers.unlinkedAnswers });
      continue;
    }
    // A meeting, a dungeon run or a PvP night is not a raid: no Discord raid, nothing to report (older addons send no type).
    // Officers do pick the wrong type (11 Dec 2026: "Raid", "Barrow deep, soyez preparer." made as PvP), so an event whose title or
    // description says raid, or names a raid, still counts.
    if (scan && event.kind && event.kind.toUpperCase() !== "RAID" && !looksLikeRaid(event)) continue;
    const start = event.startsAt.getTime();
    const candidates = await tx.raid.findMany({
      where: { guildId, isTest: false, status: "PLANNED", ...(event.botRaidId ? { id: event.botRaidId } : { scheduledAt: { gte: new Date(start - MATCH_WINDOW_MS), lte: new Date(start + MATCH_WINDOW_MS) } }) },
      select: { id: true, title: true, scheduledAt: true }
    });
    const same = (title: string) => title.trim().toLowerCase() === event.title.trim().toLowerCase();
    // Explicit IDs are guild-scoped and never fall back to a different raid.
    // Legacy events require a unique title, not just proximity to another core's raid.
    const eligible = event.botRaidId ? candidates.filter(row => row.id === event.botRaidId) : candidates.filter(row => same(row.title) || same(row.title.slice(0, 30)));
    const raid = eligible.length === 1 ? eligible[0] : undefined;
    if (!raid && event.botRaidId && eligible.length === 0) {
      // The linked raid still exists but is no longer open (cancelled, finished, a test): the event is left over in
      // the game's calendar, which the addon cannot delete. Skipped quietly instead of warning the officers each sync.
      const leftover = await tx.raid.findMany({ where: { guildId, id: event.botRaidId }, select: { id: true } });
      if (leftover.length > 0) continue;
    }
    if (!raid && game && scan && !event.botRaidId && eligible.length === 0) {
      if (fresh && start > now.getTime() + CREATE_LEAD_MS && start < scan.scanAt.getTime() + 31 * 86_400_000) {
        // A Discord raid at the same time under another title is most likely this raid: never make a second one.
        const nearby = candidates.filter(row => Math.abs(row.scheduledAt.getTime() - start) <= NEARBY_MS);
        if (nearby.length > 0) {
          plan.unmatched.push({ title: event.title, startsAt: event.startsAt,
            reason: `Discord raid "${nearby[0]!.title}" starts at the same time, so no second raid was made. Give both the same title to link them.` });
          continue;
        }
        const choices = readEventChoices(event, scan.cores);
        const leader = choices.core ? undefined : eventLeader(event, scan.cores, characters);
        const preset = eventPreset(event);
        const answers = readAnswers(event, characters);
        if (leader) signUpLeader(answers.entries, leader);
        const gameLead = !choices.core && !leader ? unlinkedLeadName(event, scan.cores, characters) : undefined;
        if (gameLead) answers.unlinkedAnswers = withUnlinkedLead(answers.unlinkedAnswers, gameLead, gameLead === event.creator?.split("-")[0]?.trim() ? event.creatorClass : undefined);
        const description = (event.description ?? "").trim().slice(0, 500);
        game.creates.push({
          ref: event.ref, title: event.title.trim(), startsAt: event.startsAt,
          ...(description ? { description } : {}),
          ...(choices.core ? { coreId: choices.core.id, coreName: choices.core.name } : { lootMethod: choices.loot ?? DEFAULT_OPEN_RAID_LOOT, ...(choices.loot ? {} : { lootDefault: true as const }) }),
          ...(leader ? { leaderMemberId: leader.memberId, leaderName: leader.name } : {}),
          ...(preset ? { preset } : {}),
          entries: answers.entries, unlinkedAnswers: answers.unlinkedAnswers
        });
        presentRefs.add(event.ref);
        continue;
      }
    }
    if (!raid) { plan.unmatched.push({ title: event.title, startsAt: event.startsAt,
      ...(eligible.length > 1 ? { reason: "Multiple matching raids; recreate the calendar event from Discord to link its identity." } : event.botRaidId ? { reason: "Linked raid unavailable in this guild; no other raid was selected." } : {}) }); continue; }

    const answers = readAnswers(event, characters);
    plan.matches.push({ ref: event.ref, title: event.title, raidId: raid.id, raidTitle: raid.title, entries: answers.entries, declined: answers.declined, unlinked: answers.unlinked,
      unlinkedAnswers: answers.unlinkedAnswers });
  }
  if (game && scan?.confirmed) {
    // Raids whose event this read did not find: deleted in game (a second read confirms it before the raid is cancelled).
    const lost = gameRaids.filter(row => row.status === "PLANNED" && !row.isTest && !presentRefs.has(row.gameEventRef as string)
      && row.scheduledAt.getTime() > scan.scanAt.getTime() + MISSING_CONFIRM_MS && row.scheduledAt.getTime() < scan.scanAt.getTime() + MISSING_HORIZON_MS
      && !game.missing.some(item => item.raidId === row.id));
    // A read that found no event at all while several are expected is most likely a calendar that had not loaded: ignored.
    const readSomething = events.some(event => event.startsAt.getTime() >= now.getTime() - 2 * 3_600_000);
    if (readSomething || lost.length < 2) game.missing.push(...lost.map(row => ({ raidId: row.id, title: row.title })));
  }
  if (game && (game.creates.length || game.edits.length || game.seen.length || game.missing.length || game.leads?.length)) plan.game = game;
  return plan;
}

/** Does this plan change anything (signups, or the raids made from in-game events)? */
export const calendarPlanHasWork = (plan: CalendarPlan) => plan.matches.length > 0 || !!plan.game && (plan.game.creates.length + plan.game.edits.length + plan.game.missing.length + (plan.game.leads?.length ?? 0) > 0);

export interface CalendarSummary {
  matched: number;
  signedUp: number;
  maybe: number;
  waitlisted: number;
  alreadyOnDiscord: number;
  failed: number;
  declined: number;
  unlinked: string[];
  unmatched: { title: string; startsAt: Date; reason?: string }[];
  changedRaidIds: string[];
  // Raids made, moved or cancelled from in-game events (11 Dec 2026). Optional for callers built before.
  created?: { raidId: string; title: string; startsAt: Date; core?: string; loot?: string; leader?: string }[];
  edited?: string[];
  leads?: string[];
  cancelled?: string[];
  createFailed?: string[];
}

/** A raid sign-up as far as {@link withoutNamedDoubles} needs it (any of the bot's sign-up selects fits). */
export interface NamedSignup {
  status?: string | null;
  characterId?: string | null;
  characterName?: string | null;
  character?: unknown;
  member?: { displayName?: string | null; characters?: readonly unknown[] | null } | null;
}

/** (13 Dec 2026) A player signed up on Discord with no character linked (shown by their Discord name, "Vaquero") who also
 *  answers in game ("Vaquero Gordo", linked to nobody) is one player: the in-game answer is left out instead of showing twice.
 *  Same rule as the addon's: the Discord name is the character's whole name or its first name.
 *  (14 Dec 2026, owner: "somebody signed up twice for the raid") Applied when the post, phone and addon lists are drawn too,
 *  not only when the calendar is read: Frank signed up on Discord after the last read and showed twice ("Frank", "Frank Shifter 🎮"). */
export function withoutNamedDoubles(answers: readonly string[] | null | undefined, signups: readonly NamedSignup[] | null | undefined,
  marked: ReadonlySet<string> = new Set()): string[] {
  // An officer's "same person" (services/raid-same-person.ts): the in-game name is a signed-up member's, whatever the names say.
  const list = (answers ?? []).filter(entry => !marked.has(samePersonKey(parseUnlinkedAnswer(entry).name)));
  const names = new Set((signups ?? [])
    .filter(row => row.status !== "CANCELLED" && !row.characterId && !row.character && !row.characterName && !row.member?.characters?.length)
    .map(row => discordName(row.member?.displayName).toLowerCase()).filter(Boolean));
  if (!names.size) return list;
  return list.filter(entry => {
    const parsed = parseUnlinkedAnswer(entry);
    if (parsed.lead) return true; // the event's maker stays the lead
    const name = parsed.name.trim().toLowerCase();
    return !names.has(name) && !names.has(name.split(" ")[0] ?? "");
  });
}

/** {@link withoutNamedDoubles} against the raid's sign-ups as stored now (used when a calendar read is saved). */
export async function withoutDiscordDoubles(database: Pick<PrismaClient, "raidSignup">, raidId: string, answers: string[]): Promise<string[]> {
  const rows = await database.raidSignup?.findMany?.({
    where: { raidId, status: { not: "CANCELLED" }, characterId: null, characterName: null },
    select: { member: { select: { displayName: true, characters: { take: 1, select: { id: true } } } } }
  }).catch(() => []) ?? [];
  return withoutNamedDoubles(answers, rows);
}

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((value, index) => value === b[index]);

/** The role of a calendar answer: the role the player last picked themselves for a raid (with this character when known), else
 *  the class (certain for damage-only classes) and recorded spec, marked as a guess. */
export async function rememberedRole(database: Pick<PrismaClient, "raidSignup" | "character">, memberId: string, characterId?: string | null): Promise<{ role: RaidRole; guessed: boolean }> {
  const past = await Promise.resolve().then(() => database.raidSignup.findFirst({ where: { memberId, roleGuessed: false, ...(characterId ? { OR: [{ characterId }, { characterId: null }] } : {}) },
    orderBy: { signedUpAt: "desc" }, select: { role: true } })).catch(() => null);
  if (past) return { role: past.role, guessed: false };
  const character = characterId ? await Promise.resolve().then(() => database.character.findUnique({ where: { id: characterId }, select: { className: true, spec: true } })).catch(() => null) : null;
  return character ? guessRaidRole(character.className, character.spec) : { role: "DPS", guessed: true };
}

// Applies the plan through the normal signup rules (role caps, waitlist, core priority).
export async function runCalendarPlan(database: PrismaClient, guildId: string, plan: CalendarPlan): Promise<CalendarSummary> {
  const summary: CalendarSummary = {
    matched: plan.matches.length, signedUp: 0, maybe: 0, waitlisted: 0, alreadyOnDiscord: 0, failed: 0, declined: 0,
    unlinked: [], unmatched: plan.unmatched, changedRaidIds: []
  };
  const raids = createRaidService(database);
  const matches = [...plan.matches];
  if (plan.game) {
    const game = await applyGamePlan(database, guildId, plan.game, raids);
    summary.created = game.created; summary.edited = game.edited; summary.cancelled = game.cancelled; summary.createFailed = game.createFailed; summary.leads = game.leads;
    summary.changedRaidIds.push(...game.changedRaidIds);
    matches.push(...game.matches);
    summary.matched += game.matches.length;
  }
  for (const match of matches) {
    summary.declined += match.declined;
    summary.unlinked.push(...match.unlinked);
    const raid = await database.raid.findUnique({ where: { id: match.raidId }, select: { coreId: true, calendarUnlinked: true } });
    let changed = false;
    if (match.unlinkedAnswers) match.unlinkedAnswers = await withoutDiscordDoubles(database, match.raidId, match.unlinkedAnswers);
    // Answers from characters with no Discord member go on the post as names (owner, 9 Dec 2026: in-game sign-ups
    // missing from Discord). Each scan replaces the list, so a character linked since then moves into the sign-ups.
    if (match.unlinkedAnswers && raid && !sameList(raid.calendarUnlinked ?? [], match.unlinkedAnswers)) {
      await database.raid.update({ where: { id: match.raidId }, data: { calendarUnlinked: match.unlinkedAnswers } });
      changed = true;
    }
    for (const entry of match.entries) {
      const existing = await database.raidSignup.findUnique({ where: { raidId_memberId: { raidId: match.raidId, memberId: entry.memberId } } });
      // Discord wins: an existing signup, or a cancelled one, stays as it is.
      if (existing) { summary.alreadyOnDiscord++; continue; }
      const coreRole = raid?.coreId
        ? (await database.raidCoreMember.findFirst({ where: { coreId: raid.coreId, memberId: entry.memberId }, select: { role: true } }))?.role
        : undefined;
      try {
        const settings = await database.guildSettings?.findUnique({ where: { guildId }, select: { characterSignups: true } });
        // No role is picked in the game's calendar: the core role, else the role this player last picked themselves, else a
        // guess from the class and recorded spec (owner, 11 Dec 2026: "somebody that doesnt use the addon ... the right role").
        const picked = coreRole ? { role: coreRole as RaidRole, guessed: false } : await rememberedRole(database, entry.memberId, entry.characterId);
        const saved = await raids.signup(match.raidId, guildId, entry.memberId, picked.role, entry.availability, settings?.characterSignups ? entry.characterId ?? entry.name : undefined, false, false,
          { roleGuessed: picked.guessed });
        if (saved.status === "WAITLISTED") summary.waitlisted++;
        else if (saved.status === "MAYBE") summary.maybe++;
        else summary.signedUp++;
        changed = true;
      } catch {
        summary.failed++;
      }
    }
    if (changed && !summary.changedRaidIds.includes(match.raidId)) summary.changedRaidIds.push(match.raidId);
  }
  summary.unlinked = [...new Set(summary.unlinked)];
  return summary;
}

const dateOf = (value: Date | string) => value instanceof Date ? value : new Date(value);

// Makes, moves and cancels the raids of in-game events. Safe to run twice with the same plan (the upload's follow-up and its
// queued job both do): the event id is unique per server, a read older than the raid's last one changes nothing, and the
// second read of a missing event must be a later one.
export async function applyGamePlan(database: PrismaClient, guildId: string, game: GamePlan, raids: Pick<ReturnType<typeof createRaidService>, "create" | "edit" | "cancel">) {
  const scanAt = dateOf(game.scanAt);
  const out = { created: [] as NonNullable<CalendarSummary["created"]>, edited: [] as string[], cancelled: [] as string[], createFailed: [] as string[], changedRaidIds: [] as string[], matches: [] as CalendarMatch[], leads: [] as string[] };
  for (const edit of game.edits) {
    const raid = await database.raid.findFirst({ where: { id: edit.raidId, guildId, status: "PLANNED" }, select: { title: true, gameEventSeenAt: true } });
    if (!raid || (raid.gameEventSeenAt && raid.gameEventSeenAt.getTime() > scanAt.getTime())) continue;
    try {
      const saved = await raids.edit(edit.raidId, guildId, { ...(edit.title ? { title: edit.title } : {}), ...(edit.startsAt ? { scheduledAt: dateOf(edit.startsAt) } : {}) });
      out.edited.push(saved.title);
      out.changedRaidIds.push(edit.raidId);
    } catch (error) {
      console.warn(`Calendar: raid ${edit.raidId} not moved with its in-game event: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  for (const lead of game.leads ?? []) {
    // Only before the maker answered on the raid: once they stepped down or said they can't come, the game never undoes it
    // (owner, 11 Dec 2026: "I want to be able to create events for the guild but not necessarily partake").
    if (await database.raidSignup.findFirst({ where: { raidId: lead.raidId, memberId: lead.memberId }, select: { id: true } })) continue;
    const set = await database.raid.updateMany({ where: { id: lead.raidId, guildId, status: "PLANNED", open: true, leaderMemberId: null }, data: { leaderMemberId: lead.memberId } });
    if (set.count > 0) { out.leads.push(lead.name); out.changedRaidIds.push(lead.raidId); }
  }
  if (game.seen.length) {
    await database.raid.updateMany({ where: { id: { in: game.seen }, guildId, OR: [{ gameEventSeenAt: null }, { gameEventSeenAt: { lte: scanAt } }] },
      data: { gameEventSeenAt: scanAt, gameEventMissingAt: null } });
  }
  for (const create of game.creates) {
    if (await database.raid.findFirst({ where: { guildId, gameEventRef: create.ref }, select: { id: true } })) continue;
    const leader = create.leaderMemberId ? await database.member.findFirst({ where: { id: create.leaderMemberId, guildId }, select: { discordUserId: true } }) : null;
    let raid: { id: string; title: string; scheduledAt: Date };
    try {
      raid = await raids.create({
        guildId, title: create.title, scheduledAt: dateOf(create.startsAt), createdBy: leader?.discordUserId ?? "calendar",
        ...(create.description ? { description: create.description } : {}),
        ...(create.coreId ? { coreId: create.coreId } : { open: true, lootMethod: create.lootMethod ?? DEFAULT_OPEN_RAID_LOOT, ...(create.lootDefault ? { lootDefault: true } : {}), ...(leader && create.leaderMemberId ? { leaderMemberId: create.leaderMemberId } : {}) }),
        ...(create.preset ? { preset: create.preset } : {}),
        gameEventRef: create.ref, gameEventSeenAt: scanAt
      });
    } catch (error) {
      // Another run made it a moment ago (the event id is unique per server).
      if ((error as { code?: string } | null)?.code === "P2002") continue;
      out.createFailed.push(create.title);
      console.warn(`Calendar: no Discord raid made for in-game event "${create.title}": ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    out.created.push({ raidId: raid.id, title: raid.title, startsAt: raid.scheduledAt, ...(create.coreName ? { core: create.coreName } : {}),
      ...(create.coreId ? {} : { loot: create.lootMethod ?? DEFAULT_OPEN_RAID_LOOT }), ...(leader && create.leaderName ? { leader: create.leaderName } : {}) });
    out.changedRaidIds.push(raid.id);
    out.matches.push({ ref: create.ref, title: create.title, raidId: raid.id, raidTitle: raid.title, entries: create.entries, declined: 0, unlinked: [], unlinkedAnswers: create.unlinkedAnswers });
  }
  for (const missing of game.missing) {
    const raid = await database.raid.findFirst({ where: { id: missing.raidId, guildId, status: "PLANNED", gameEventRef: { not: null } },
      select: { title: true, gameEventSeenAt: true, gameEventMissingAt: true } });
    if (!raid || (raid.gameEventSeenAt && raid.gameEventSeenAt.getTime() >= scanAt.getTime())) continue;
    if (!missing.now) {
      if (!raid.gameEventMissingAt || raid.gameEventMissingAt.getTime() > scanAt.getTime()) {
        await database.raid.update({ where: { id: missing.raidId }, data: { gameEventMissingAt: scanAt } });
        continue;
      }
      if (scanAt.getTime() - raid.gameEventMissingAt.getTime() < MISSING_CONFIRM_MS) continue;
    }
    try {
      await raids.cancel(missing.raidId, guildId);
      out.cancelled.push(raid.title);
      out.changedRaidIds.push(missing.raidId);
    } catch (error) {
      console.warn(`Calendar: raid ${missing.raidId} not cancelled: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return out;
}

export function describeCalendar(summary: CalendarSummary | null): string {
  const gameWork = (summary?.created?.length ?? 0) + (summary?.edited?.length ?? 0) + (summary?.leads?.length ?? 0) + (summary?.cancelled?.length ?? 0) + (summary?.createFailed?.length ?? 0);
  if (!summary || (summary.matched === 0 && summary.unmatched.length === 0 && gameWork === 0)) return "";
  const parts: string[] = [];
  for (const raid of summary.created ?? []) {
    const how = raid.core ? `for the **${raid.core}** core` : `as an open raid, loot: ${lootLabel("en", raid.loot) ?? raid.loot ?? "-"}, leader: ${raid.leader ?? "wanted (👑 Lead button)"}`;
    parts.push(`Made Discord raid **${raid.title}** (<t:${Math.floor(dateOf(raid.startsAt).getTime() / 1000)}:f>) from the in-game calendar, ${how}. Change it with /lead edit.`);
  }
  for (const name of summary.leads ?? []) parts.push(`**${name}** made the in-game event, so they now lead its open raid and are signed up.`);
  for (const title of summary.edited ?? []) parts.push(`Moved Discord raid **${title}** with its in-game event (new title or time).`);
  for (const title of summary.cancelled ?? []) parts.push(`Cancelled Discord raid **${title}**: its in-game event was deleted or marked cancelled.`);
  for (const title of summary.createFailed ?? []) parts.push(`In-game event "${title}": the Discord raid could not be made; create it with /raid open or /lead create.`);
  if (summary.matched > 0 && (summary.signedUp + summary.maybe + summary.waitlisted + summary.alreadyOnDiscord + summary.declined > 0 || gameWork === 0)) {
    parts.push(`${summary.matched} in-game event(s) matched a Discord raid: ${summary.signedUp} signed up, ${summary.maybe} maybe, ${summary.waitlisted} on the waitlist`
      + `${summary.alreadyOnDiscord ? `, ${summary.alreadyOnDiscord} already answered on Discord (unchanged)` : ""}${summary.declined ? `, ${summary.declined} declined` : ""}.`);
  }
  if (summary.unlinked.length > 0) parts.push(`Not linked to a Discord member (skipped): ${summary.unlinked.slice(0, 10).join(", ")}${summary.unlinked.length > 10 ? ", ..." : ""}.`);
  for (const event of summary.unmatched.slice(0, 5)) {
    parts.push(`In-game event "${event.title}" (<t:${Math.floor(event.startsAt.getTime() / 1000)}:f>): ${event.reason ?? "no matching Discord raid; create one with /lead create."}`);
  }
  return parts.join("\n");
}

// The leader's in-game name: the character they signed up with, else their main, else their Discord name.
function leaderName(raid: { leaderMemberId: string | null; leader?: { displayName: string; characters: { name: string }[] } | null; signups?: { memberId: string; characterName: string | null; character?: { name: string } | null }[] }): string {
  const own = raid.signups?.find(signup => signup.memberId === raid.leaderMemberId);
  return (own?.character?.name ?? own?.characterName ?? raid.leader?.characters[0]?.name ?? raid.leader?.displayName ?? "").trim().slice(0, 40);
}

// How many of the nearest raids carry their signup list into the addon (keeps the standings file small).
const SIGNUP_RAIDS = 8;

// The upcoming Discord raids for the addon. The caller splits off the private core raids (core-privacy.ts raidViewers): only the
// public ones may become in-game events, which the whole guild sees.
export async function upcomingRaidsForAddon(database: Pick<PrismaClient, "raid"> & Partial<Pick<PrismaClient, "raidSamePerson">>, guildId: string, now = new Date(), timezone?: string | null) {
  const raids = await database.raid.findMany({
    where: { guildId, isTest: false, status: "PLANNED", scheduledAt: { gte: now, lte: new Date(now.getTime() + 21 * 86_400_000) } },
    orderBy: { scheduledAt: "asc" }, take: 50,
    select: {
      id: true, title: true, scheduledAt: true, plannedEndAt: true, description: true, gameEventRef: true, coreId: true, recruitingAt: true,
      core: { select: { name: true, members: { select: { memberId: true, bench: true, character: { select: { name: true } },
        member: { select: { characters: { where: { isMain: true }, take: 1, select: { name: true } } } } } } } },
      // (31 Dec 2026) The seats of each role, for the open spots on the addon's Signups page.
      tankLimit: true, healerLimit: true, dpsLimit: true, meleeLimit: true, rangedLimit: true,
      // Open raids (services/open-raid.ts): the loot method and the leader's character, for the addon's Signups page.
      open: true, lootMethod: true, leaderMemberId: true, calendarUnlinked: true,
      leader: { select: { displayName: true, characters: { where: { isMain: true }, take: 1, select: { name: true } } } },
      // Who is down for it, for the addon's Signups page (the nearest raids only; see SIGNUP_RAIDS).
      signups: {
        orderBy: { signedUpAt: "asc" }, take: 80,
        select: {
          role: true, status: true, signedUpAt: true, characterName: true, memberId: true, spec: true, late: true,
          character: { select: { name: true, className: true } },
          member: { select: { displayName: true, characters: { where: { isMain: true }, take: 1, select: { name: true, className: true } } } }
        }
      }
    }
  });
  const marks = await samePeopleOf(database, guildId);
  return raids.map((raid, index) => {
    const near = index < SIGNUP_RAIDS;
    const signups = near ? withGameRows(addonSignupRows((raid.signups ?? []).filter(signup => signup.status !== "CANCELLED")), withoutNamedDoubles(raid.calendarUnlinked, raid.signups, sameNamesFor(marks, raid.signups))) : [];
    // (owner, 12 Dec 2026) The event maker leads unless they said otherwise: an unlinked maker is named too, not "Leader wanted".
    const lead = raid.leaderMemberId ? leaderName(raid) : unlinkedLeadOf(raid.calendarUnlinked)?.slice(0, 40);
    // Who said "can't come" (names only), so the addon can set that player's own in-game calendar answer to Declined
    // (owner, 8 Dec 2026: the in-game event showed him Confirmed while Discord said Absent).
    const out = near ? cancelledNames(raid.signups ?? []) : [];
    const seats = near ? raidSeats(raid) : null;
    // Only on a private core raid, whose list goes to that core alone: a raid the whole guild sees never names a core's silent members.
    const privateCore = near && isPrivateRaid({ coreId: raid.coreId ?? null, recruitingAt: raid.recruitingAt ?? null });
    const crew = privateCore ? crewNames(raid.core?.members ?? []) : [];
    const silent = near && privateCore ? unansweredNames(raid.core?.members ?? [], raid.signups ?? []) : [];
    return {
      // A raid made from an in-game event keeps the event's whole title (up to the game's 31 letters), so an officer's addon finds
      // that event by title and never makes a second one; gref names the event for addons from 11 Dec 2026 on.
      id: raid.id, title: raid.title.slice(0, raid.gameEventRef ? 40 : 30), at: raid.scheduledAt.toISOString(),
      // (31 Dec 2026) The planned end, when somebody set one: the phone app shows it. Named endAt because `end` is a keyword in Lua.
      ...(raid.plannedEndAt ? { endAt: raid.plannedEndAt.toISOString() } : {}),
      // (14 Dec 2026) The raid's hour in the server's time zone: the hour an officer's addon writes into the in-game calendar.
      wall: wallText(raid.scheduledAt, timezone ?? DEFAULT_ZONE),
      ...(raid.gameEventRef ? { gref: raid.gameEventRef.slice(0, 80) } : {}),
      core: raid.core?.name ?? null, note: (raid.description ?? "").replace(/\s+/g, " ").trim().slice(0, 200),
      ...(signups.length ? { signups } : {}),
      ...(out.length ? { out } : {}),
      ...(seats ? { seats } : {}),
      ...(silent.length ? { silent } : {}),
      ...(crew.length ? { crew } : {}),
      ...(raid.open ? { open: true, ...(raid.lootMethod ? { loot: raid.lootMethod } : {}), ...(lead ? { lead } : {}) } : {})
    };
  });
}

/** The seats an officer set for a raid ({ t, h, d, m, r }: tanks, healers, all DPS, melee, ranged), only those that are set; null for none. */
export function raidSeats(raid: { tankLimit?: number | null; healerLimit?: number | null; dpsLimit?: number | null; meleeLimit?: number | null; rangedLimit?: number | null }): AddonRaidSeats | null {
  const seats: AddonRaidSeats = {};
  for (const [key, limit] of [["t", raid.tankLimit], ["h", raid.healerLimit], ["d", raid.dpsLimit], ["m", raid.meleeLimit], ["r", raid.rangedLimit]] as const) {
    if (typeof limit === "number" && limit >= 0) seats[key] = limit;
  }
  return Object.keys(seats).length ? seats : null;
}
export type AddonRaidSeats = Partial<Record<"t" | "h" | "d" | "m" | "r", number>>;

type CoreSpot = { memberId: string; bench?: boolean; character?: { name: string } | null; member?: { characters?: readonly { name: string }[] } | null };
const spotName = (spot: CoreSpot) => (spot.character?.name ?? spot.member?.characters?.[0]?.name ?? "").trim().slice(0, 40);

/** A core's players by character, bench included: with the sign-ups, the only ones an addon may tell its private raid to, at most 60. */
export const crewNames = (members: readonly CoreSpot[]): string[] => [...new Set(members.map(spotName).filter(Boolean))].slice(0, 60);

/** A core's members (the bench apart: nobody waits for them) with no answer at all to its raid, by their character in that core, at most 40. */
export function unansweredNames(members: readonly CoreSpot[],
  signups: readonly { memberId?: string }[]): string[] {
  const answered = new Set(signups.map(signup => signup.memberId));
  const names = members.filter(spot => !spot.bench && !answered.has(spot.memberId)).map(spotName);
  return [...new Set(names.filter(Boolean))].slice(0, 40);
}

/** (12 Dec 2026) The addon's Raid sign-up tab counts in-game answers of characters linked to nobody too (DPS unless the class
 *  says otherwise), after the Discord rows and without doubling a name already there. at 0: the player's own answer always wins. */
export function withGameRows(rows: AddonRaidSignup[], calendarUnlinked: readonly string[] | null | undefined, limit = 40): AddonRaidSignup[] {
  const out = [...rows];
  const seen = new Set(rows.map(row => row.name.toLowerCase()));
  for (const entry of calendarUnlinked ?? []) {
    if (out.length >= limit) break;
    const parsed = parseUnlinkedAnswer(entry);
    const name = parsed.name.trim().slice(0, 40);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    const className = parsed.className ?? "";
    const kind = className ? dpsKind(className, null) : null;
    out.push({ name, role: "D", class: className, status: parsed.tentative ? "M" : "S", at: 0,
      ...(kind ? { kind: kind === "MELEE" ? "M" as const : "R" as const } : {}) });
  }
  return out;
}

// Raids cancelled on Discord that start between a day ago and three weeks ahead: the addon removes their in-game calendar
// events (owner, 10 Dec 2026: "make auto delete in next update if cancelled"). Ids only, at most 20.
export async function cancelledRaidsForAddon(database: Pick<PrismaClient, "raid">, guildId: string, now = new Date()): Promise<string[]> {
  const rows = await database.raid.findMany({
    where: { guildId, isTest: false, status: "CANCELLED", scheduledAt: { gte: new Date(now.getTime() - 86_400_000), lte: new Date(now.getTime() + 21 * 86_400_000) } },
    orderBy: { scheduledAt: "asc" }, take: 20, select: { id: true }
  });
  return rows.map(row => row.id);
}

// The character names of the "can't come" answers, at most 40 (the same name rule as addonSignupRows).
export function cancelledNames(signups: readonly { status: string; characterName?: string | null; character?: { name: string } | null;
  member?: { characters?: readonly { name: string }[] } | null }[]): string[] {
  const names: string[] = [];
  for (const signup of signups) {
    if (signup.status !== "CANCELLED") continue;
    const name = (signup.character?.name ?? signup.characterName ?? signup.member?.characters?.[0]?.name ?? "").trim().slice(0, 40);
    if (name && !names.includes(name)) names.push(name);
    if (names.length >= 40) break;
  }
  return names;
}
