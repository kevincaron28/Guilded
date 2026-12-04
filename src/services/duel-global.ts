import { createHash } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "../generated/prisma/client.js";
import { DUEL_ARCHIVE_BEFORE, DUEL_RULES } from "./duel-rules.js";
import { integrityConfig } from "./run-integrity-config.js";
import { checkRecord, hasDuelProof, loadIntegrityConfig, type AnomalyLimits, type DuelEvidence, type IntegrityConfig } from "./duel-integrity.js";
import { placement, RATING, rateSeason, ratingStandings, seasonOf, type RatedDuel } from "./duel-rating.js";

// The global duel ladder (rating-v1, from 13 November 2026 UTC): the same rating as the guild ladders, over every counted duel that
// a Guilded addon reported, whichever guild the players are in. One canonical row per duel (PublicDuel); every reporter adds a
// PublicDuelReport. Ratings are never stored: they are recomputed per official season (season-calendar.ts) from the counted rows, in date order.
//
// Trust (owner decision, 13 November 2026): one witness counts in full. Reports are verified by the server (duel-integrity.ts) and a
// record that does not pass is held out of the ladders for the owner to review; a duel both players reported is marked "confirmed by both".

/** Whether a character that never reported a duel itself is ranked from its opponents' reports (owner decision, 13 November 2026: yes, everyone). */
export const GLOBAL_RANK_OUTSIDERS = true;
/** Whether a character outside any listed guild shows with its name (owner decision: yes). One switch to hide them as "a player outside the listed guilds". */
export const SHOW_OUTSIDER_NAMES = true;
/** Plausibility bounds for a reported duel. */
export const GLOBAL_LIMITS = { minDurationSec: 3, maxDurationSec: 30 * 60, maxAgeDays: 30, futureSlackMs: 300_000, maxRows: 5000, textMax: 60 } as const;

/** Text from a client: control characters out, whitespace collapsed, cut to `max` (rendered escaped; never a link or markup). */
export const cleanText = (text: string | null | undefined, max: number = GLOBAL_LIMITS.textMax) => (text ?? "").replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** "Name-Realm" or a bare name plus a realm to the stored pair. */
export function splitName(full: string, realm = ""): { name: string; realm: string } {
  const text = cleanText(full, 80);
  const dash = text.indexOf("-");
  if (dash > 0 && !realm) return { name: text.slice(0, dash).trim(), realm: text.slice(dash + 1).trim() };
  return { name: dash > 0 ? text.slice(0, dash).trim() : text, realm: cleanText(realm, 60) };
}
/** One character on the global ladder: lower-case name and realm without spaces or punctuation. Never printed. */
export const characterKey = (name: string, realm: string) => `${name.trim().toLowerCase()}-${realm.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")}`;

/** The record an addon sends for a duel, including one outside every guild it knows (the spec is docs/DUEL_RATING_ADDON_SPEC.md). */
export const externalDuelSchema = z.object({
  winner: z.string().trim().min(1).max(80),
  loser: z.string().trim().min(1).max(80),
  winnerRealm: z.string().trim().max(60).default(""),
  loserRealm: z.string().trim().max(60).default(""),
  winnerClass: z.string().trim().max(30).optional(),
  loserClass: z.string().trim().max(30).optional(),
  winnerLevel: z.number().int().min(1).max(60).optional(),
  loserLevel: z.number().int().min(1).max(60).optional(),
  winnerGuild: z.string().max(80).optional(),
  loserGuild: z.string().max(80).optional(),
  zone: z.string().max(80).optional(),
  at: z.number().int().positive().max(4102444800),
  durationSec: z.number().int().min(0).max(86_400).optional(),
  reason: z.enum(["knockout", "retreat"]),
  /** Which side the reporting character was: only a participant can report a duel. */
  side: z.enum(["winner", "loser"]),
  /** The addon's running number for this install, and the keyed checksum over the fields (see duelSig). */
  seq: z.number().int().min(1).max(2_000_000_000).optional(),
  sig: z.string().regex(/^[0-9a-f]{16}$/).optional(),
  /** The server's latest challenge, the previous link and this record's link of the hash chain (see duel-integrity.ts). */
  nonce: z.string().regex(/^[0-9a-f]{8,64}$/).optional(),
  prev: z.string().regex(/^[0-9a-f]{16}$/).optional(),
  chain: z.string().regex(/^[0-9a-f]{16}$/).optional(),
  /** What the addon saw around the duel: the system messages' times and the zone of each player. */
  evidence: z.object({ countdownAt: z.number().int().positive().optional(), startAt: z.number().int().positive().optional(), endAt: z.number().int().positive().optional(),
    zoneWinner: z.string().max(80).optional(), zoneLoser: z.string().max(80).optional() }).strict().optional()
}).strict();
export type ExternalDuelInput = z.infer<typeof externalDuelSchema>;

/**
 * The keyed check the addon puts on a record: the first 16 hex of SHA-256 over the install key, the sequence number and the fields.
 */
export const duelSig = (secret: string, d: Pick<ExternalDuelInput, "winner" | "loser" | "winnerRealm" | "loserRealm" | "at" | "reason" | "seq">) =>
  createHash("sha256").update([secret, d.seq ?? 0, d.winner, d.winnerRealm ?? "", d.loser, d.loserRealm ?? "", d.at, d.reason].join("|")).digest("hex").slice(0, 16);

/** Why a record cannot be a real duel (null = plausible). */
export function implausible(d: ExternalDuelInput, now: Date): string | null {
  const w = splitName(d.winner, d.winnerRealm), l = splitName(d.loser, d.loserRealm);
  if (characterKey(w.name, w.realm) === characterKey(l.name, l.realm)) return "same-character";
  const age = now.getTime() - d.at * 1000;
  if (d.at * 1000 < DUEL_ARCHIVE_BEFORE.getTime()) return "before-start";
  if (age < -GLOBAL_LIMITS.futureSlackMs) return "future";
  if (age > GLOBAL_LIMITS.maxAgeDays * 86_400_000) return "old";
  if (d.durationSec !== undefined && d.durationSec > 0 && (d.durationSec < GLOBAL_LIMITS.minDurationSec || d.durationSec > GLOBAL_LIMITS.maxDurationSec)) return "duration";
  return null;
}

const nameWords = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
/**
 * WoW Forever names reach the ladder as "Kev" from an older addon and "Kev Caron" from a newer one. A bare first name is the full name when
 * exactly one full name starting with it is known on that realm (this upload's, or already stored): the same rule the dungeon side uses
 * (foreverNameMatches). A doubled name ("Xaldin Xaldin") is a full name like any other, so "Xaldin" resolves to it. Ambiguous stays as sent.
 */
export function resolveDuelNames(sides: { name: string; realm: string }[], stored: string[] = []): Map<string, string> {
  const book = new Map<string, Set<string>>();   // first name + realm key -> full names (as sent)
  const add = (name: string, realm: string) => {
    const clean = name.trim().replace(/\s+/g, " ");
    if (!clean.includes(" ")) return;
    const k = `${nameWords(clean).split(" ")[0]}|${realm.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")}`;
    const set = book.get(k) ?? new Set<string>();
    if (![...set].some(n => nameWords(n) === nameWords(clean))) set.add(clean);
    book.set(k, set);
  };
  for (const side of sides) add(side.name, side.realm);
  for (const full of stored) add(full, "");
  const out = new Map<string, string>();
  for (const side of sides) {
    const clean = side.name.trim().replace(/\s+/g, " ");
    if (clean.includes(" ")) { out.set(`${nameWords(clean)}|${side.realm}`, clean); continue; }
    const realmKey = side.realm.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    const found = new Map<string, string>();
    for (const k of [`${nameWords(clean)}|${realmKey}`, `${nameWords(clean)}|`]) for (const n of book.get(k) ?? []) found.set(nameWords(n), n);
    out.set(`${nameWords(clean)}|${side.realm}`, found.size === 1 ? [...found.values()][0]! : clean);
  }
  return out;
}

type Tx = Prisma.TransactionClient;
export interface DuelSource {
  /** "member:<id>" for a guild member, "install:<id>" for a standalone addon. */
  reporterKey: string;
  deviceId?: string | null;
  guildId?: string | null;
  /** The reporter's guild name and realm when the records come from a guild server (fills a side's guild text when the client sent none). */
  guildName?: string | null;
  guildRealm?: string | null;
  /**
   * A record a companion carried for the player who made it (9.3.2, services/carried-records.ts): it is stored held, uncounted and flagged "c",
   * and only counts once the other participant's own report of the same duel arrives (or two signed-in members carried both sides). Since
   * 2 December 2026 it counts at once when a signed-in member carried it, or when a PC with no signed-in member carried it and the record has the
   * challenge and chain proof (hasDuelProof), within the carrier's daily allowance.
   */
  carried?: boolean;
  /** Mirrored guild duels know the members behind each side. */
  winnerMemberId?: string | null; loserMemberId?: string | null;
}
/** The carrier behind a carried report's reporterKey ("install:carried|<carrier>|<author>"), or null for any other reporter. */
export const carrierOfReporter = (reporterKey: string): string | null => reporterKey.startsWith("install:carried|") ? (reporterKey.split("|")[1] ?? "") : null;
/**
 * Whether the owner excluded this reporter (PublicDuelExclusion): its key ("member:<id>") or, for a carried report, its carrier ("member:<id>" or
 * "device:<id>"). A device's own reports are matched by PublicDuelExclusion.deviceId as before.
 */
export function duelReporterExcluded(excluded: ReadonlySet<string>, reporterKey: string | null | undefined): boolean {
  if (!reporterKey || !excluded.size) return false;
  const carrier = carrierOfReporter(reporterKey);
  return excluded.has(reporterKey) || (!!carrier && (excluded.has(carrier) || (carrier.startsWith("device:") && excluded.has(carrier.slice(7)))));
}
export interface GlobalImportResult { recorded: number; counted: number; capped: number; confirmed: number; rejected: number; replays: number; excluded: boolean; held: number }

const dayOf = (at: Date) => at.toISOString().slice(0, 10);
const pairOf = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Stores the duels a client reported. Runs inside the import transaction; one statement failing aborts it, so every row is validated first. */
export async function recordGlobalDuels(tx: Pick<Tx, "publicDuel" | "publicDuelReport" | "publicDuelExclusion" | "duelChallenge">, source: DuelSource, rows: unknown[], now = new Date(), edition = "forever", cfg: IntegrityConfig = loadIntegrityConfig()): Promise<GlobalImportResult> {
  const result: GlobalImportResult = { recorded: 0, counted: 0, capped: 0, confirmed: 0, rejected: 0, replays: 0, excluded: false, held: 0 };
  if (!rows.length) return result;
  if (source.deviceId && await tx.publicDuelExclusion.findUnique({ where: { deviceId: source.deviceId }, select: { deviceId: true } })) return { ...result, rejected: rows.length, excluded: true };
  // An excluded member, or an excluded carrier of a carried record (the owner's /guilded-boards exclude).
  const carrierKey = carrierOfReporter(source.reporterKey);
  const exclusionKeys = [...new Set([source.reporterKey, ...(carrierKey ? [carrierKey, carrierKey.startsWith("device:") ? carrierKey.slice(7) : ""] : [])].filter(Boolean))];
  if (typeof tx.publicDuelExclusion.findFirst === "function" && await tx.publicDuelExclusion.findFirst({ where: { deviceId: { in: exclusionKeys } }, select: { deviceId: true } })) return { ...result, rejected: rows.length, excluded: true };
  const parsed = rows.slice(0, GLOBAL_LIMITS.maxRows).flatMap(row => { const p = externalDuelSchema.safeParse(row); return p.success ? [p.data] : []; });
  result.rejected += rows.length - parsed.length;
  parsed.sort((a, b) => a.at - b.at);
  // Full names already stored for the bare first names in this upload (one read).
  const sides = parsed.flatMap(d => [splitName(d.winner, d.winnerRealm), splitName(d.loser, d.loserRealm)]);
  const firsts = [...new Set(sides.filter(side => side.name && !side.name.includes(" ")).map(side => side.name.toLowerCase()))].slice(0, 200);
  const storedNames: string[] = [];
  if (firsts.length && typeof tx.publicDuel.findMany === "function") {
    const rowsStored = await tx.publicDuel.findMany({ where: { gameEdition: edition, OR: firsts.flatMap(first => [{ winnerKey: { startsWith: `${first} ` } }, { loserKey: { startsWith: `${first} ` } }]) },
      select: { winnerName: true, loserName: true, winnerKey: true, loserKey: true }, take: 2_000 });
    for (const row of rowsStored) for (const [name, key] of [[row.winnerName, row.winnerKey], [row.loserName, row.loserKey]] as const) if (firsts.some(first => key.startsWith(`${first} `))) storedNames.push(name);
  }
  const resolved = resolveDuelNames(sides, storedNames);
  const full = (side: { name: string; realm: string }) => ({ name: resolved.get(`${nameWords(side.name)}|${side.realm}`) ?? side.name, realm: side.realm });
  for (const d of parsed) {
    if (implausible(d, now)) { result.rejected++; continue; }
    const w = splitName(d.winner, d.winnerRealm), l = splitName(d.loser, d.loserRealm);
    const wf = full(w), lf = full(l);
    // The key (and the stored name) use the full name; the integrity check keeps the name exactly as the addon signed it.
    const winnerKey = characterKey(wf.name, wf.realm), loserKey = characterKey(lf.name, lf.realm);
    const endedAt = new Date(d.at * 1000);
    // A sequence number that was already used by a different record of the same device is a replay.
    if (source.deviceId && d.seq) {
      const used = await tx.publicDuelReport.findFirst({ where: { deviceId: source.deviceId, seq: d.seq }, select: { duel: { select: { winnerKey: true, loserKey: true, endedAt: true } } } });
      if (used && (used.duel.winnerKey !== winnerKey || used.duel.loserKey !== loserKey || used.duel.endedAt.getTime() !== endedAt.getTime())) { result.replays++; result.rejected++; continue; }
    }
    const reporterCharacterKey = d.side === "winner" ? winnerKey : loserKey;
    const day = dayOf(endedAt);
    // Server-side verification. What it finds is stored for the reviewer and decides whether the record is held; it is never reported back.
    const flags: string[] = source.deviceId ? checkRecord({ record: { winner: w.name, winnerRealm: w.realm, loser: l.name, loserRealm: l.realm, at: d.at, reason: d.reason, seq: d.seq, nonce: d.nonce, prev: d.prev, chain: d.chain, durationSec: d.durationSec, evidence: d.evidence as DuelEvidence | undefined },
      lastChain: (await tx.publicDuelReport.findFirst({ where: { deviceId: source.deviceId, chain: { not: null } }, orderBy: { reportedAt: "desc" }, select: { chain: true } }))?.chain ?? null,
      challengeIssuedAt: d.nonce ? (await tx.duelChallenge.findFirst({ where: { deviceId: source.deviceId, nonce: d.nonce }, select: { issuedAt: true } }))?.issuedAt ?? null : null, cfg, now }) : [];
    // (audit 2 December 2026, finding #3) A device's own report needs the challenge and the chain: without them it is held ("p") until the
    // other player's own report arrives or the owner reviews it. An older addon or companion sends neither, so its duels wait the same way.
    const proofMissing = !!source.deviceId && cfg.requireDeviceProof && !(d.nonce && d.chain);
    if (proofMissing) flags.push("p");
    // Duels held only for a missing proof do not put the whole device on hold: an addon that updates later is not punished for its old records.
    const deviceHeld = source.deviceId ? await tx.publicDuelReport.count({ where: { deviceId: source.deviceId, duel: { held: true, NOT: { holdFlags: { has: "p" } } } } }) >= cfg.deviceHoldAfter : false;
    if (deviceHeld) flags.push("d");
    const held = flags.length >= cfg.holdAt || deviceHeld || proofMissing;
    const near = await tx.publicDuel.findFirst({ where: { gameEdition: edition, winnerKey, loserKey,
      endedAt: { gte: new Date(endedAt.getTime() - DUEL_RULES.dedupeSeconds * 1000), lte: new Date(endedAt.getTime() + DUEL_RULES.dedupeSeconds * 1000) } },
      select: { id: true, winnerClass: true, loserClass: true, winnerLevel: true, loserLevel: true, winnerGuild: true, loserGuild: true, held: true, holdFlags: true, pairKey: true, dayKey: true, reports: { select: { reporterCharacterKey: true, reporterKey: true } } } });
    const guildText = (own: string | undefined, mine: boolean) => cleanText(own) || (mine ? cleanText(source.guildName) : "") || null;
    const winnerGuild = guildText(d.winnerGuild, d.side === "winner"), loserGuild = guildText(d.loserGuild, d.side === "loser");
    if (near) {
      // A carried report only attaches to a duel that is waiting on it (held with the carried flag): never to one already counted, or held
      // for another reason. It fills in nothing and adds no confirmation.
      // "c" is also the code of a broken chain link on a device's own report: waiting means a carried report is already on the duel.
      const waiting = near.held && near.holdFlags.includes("c") && near.reports.some(r => carrierOfReporter(r.reporterKey) !== null);
      // Whether this side had already reported the duel (read before this report is added).
      const sideReported = near.reports.some(r => r.reporterCharacterKey === reporterCharacterKey);
      if (source.carried && !waiting) continue;
      const made = await tx.publicDuelReport.createMany({ skipDuplicates: true, data: [{ duelId: near.id, reporterKey: source.reporterKey, reporterCharacterKey, deviceId: source.deviceId ?? null, guildId: source.guildId ?? null, dayKey: day, seq: d.seq ?? null, nonce: d.nonce ?? null, chain: d.chain ?? null, ...(d.evidence ? { evidence: d.evidence } : {}) }] });
      if (made.count) {
        // The other side's report: "confirmed by both". Fill only what the first report left empty.
        const keys = new Set([...near.reports.map(r => r.reporterCharacterKey), reporterCharacterKey]);
        if (!source.carried) await tx.publicDuel.update({ where: { id: near.id }, data: {
          confirmations: { increment: 1 },
          ...(!near.winnerClass && d.winnerClass ? { winnerClass: cleanText(d.winnerClass, 30) } : {}), ...(!near.loserClass && d.loserClass ? { loserClass: cleanText(d.loserClass, 30) } : {}),
          ...(near.winnerLevel == null && d.winnerLevel ? { winnerLevel: d.winnerLevel } : {}), ...(near.loserLevel == null && d.loserLevel ? { loserLevel: d.loserLevel } : {}),
          ...(!near.winnerGuild && winnerGuild ? { winnerGuild } : {}), ...(!near.loserGuild && loserGuild ? { loserGuild } : {}) } });
        const bothSides = keys.has(winnerKey) && keys.has(loserKey);
        if (bothSides) result.confirmed++;
        // A duel held only because a device sent it without the proof is released by the other player's own report that passes every check.
        const onlyProof = near.held && near.holdFlags.length > 0 && near.holdFlags.every(f => f === "p");
        // (It was stored counted against the daily caps like any held own report, so only the hold is lifted.)
        if (bothSides && onlyProof && !source.carried && !held && !sideReported) await tx.publicDuel.update({ where: { id: near.id }, data: { holdFlags: [], held: false } });
        // A carried duel is released only (a) by a non-carried report of the side opposite to every carried one, or (b) when each side was
        // carried by signed-in members (never bare devices: one person can register many) and the two sides share no carrier, each member
        // under a daily limit of confirmations.
        if (bothSides && waiting) {
          const all = [...near.reports, { reporterKey: source.reporterKey, reporterCharacterKey }];
          const carriedKeys = new Set(all.filter(r => carrierOfReporter(r.reporterKey) !== null).map(r => r.reporterCharacterKey));
          const byOwn = all.some(r => carrierOfReporter(r.reporterKey) === null && (r.reporterCharacterKey === winnerKey || r.reporterCharacterKey === loserKey) && !carriedKeys.has(r.reporterCharacterKey));
          const carriersOf = (key: string) => new Set(all.filter(r => r.reporterCharacterKey === key).map(r => carrierOfReporter(r.reporterKey)).filter((c): c is string => c !== null));
          const [wc, lc] = [carriersOf(winnerKey), carriersOf(loserKey)];
          const byMembers = !byOwn && wc.size > 0 && lc.size > 0 && [...wc, ...lc].every(c => c.startsWith("member:")) && ![...wc].some(c => lc.has(c));
          let allowed = byOwn;
          if (byMembers) {
            const limit = integrityConfig().carriedConfirmationsPerDay;
            const since = new Date(now.getTime() - 86_400_000);
            const used = await Promise.all([...new Set([...wc, ...lc])].map(c => tx.publicDuelReport.count({ where: { reporterKey: { startsWith: `install:carried|${c}|` }, reportedAt: { gte: since }, duel: { held: false } } })));
            allowed = used.every(n => n < limit);
          }
          if (allowed) {
            // The releasing report's own checks apply as usual (its flags and its device's hold).
            const rest = near.holdFlags.filter(f => f !== "c");
            const flagsNow = source.carried ? rest : [...rest, ...flags.filter(f => !rest.includes(f))];
            const stillHeld = flagsNow.length >= cfg.holdAt || flagsNow.includes("x") || flagsNow.includes("d") || (!source.carried && held);
            const pairCount = await tx.publicDuel.count({ where: { gameEdition: edition, pairKey: near.pairKey, dayKey: near.dayKey, counted: true } });
            await tx.publicDuel.update({ where: { id: near.id }, data: { holdFlags: flagsNow, held: stillHeld, counted: pairCount < DUEL_RULES.pairDailyCap } });
          }
        }
      }
      continue;
    }
    // Cross-check: the other player's report of the same moment names the opposite winner. One of the two devices is wrong: both are held for review.
    const opposite = await tx.publicDuel.findFirst({ where: { gameEdition: edition, winnerKey: loserKey, loserKey: winnerKey,
      endedAt: { gte: new Date(endedAt.getTime() - DUEL_RULES.dedupeSeconds * 1000), lte: new Date(endedAt.getTime() + DUEL_RULES.dedupeSeconds * 1000) } }, select: { id: true, reports: { select: { reporterKey: true } } } });
    const contradicted = !!opposite && !opposite.reports.some(r => r.reporterKey === source.reporterKey);
    // A carried report never puts a hold on a duel another player reported.
    if (contradicted && !source.carried) await tx.publicDuel.update({ where: { id: opposite!.id }, data: { held: true, holdFlags: { push: "x" } } });
    const pair = pairOf(winnerKey, loserKey);
    const [pairCount, reporterCount] = await Promise.all([
      tx.publicDuel.count({ where: { gameEdition: edition, pairKey: pair, dayKey: day, counted: true } }),
      tx.publicDuelReport.count({ where: { reporterKey: source.reporterKey, dayKey: day, duel: { counted: true, gameEdition: edition } } })
    ]);
    // Board proof relax (2 December 2026, docs/plans/BOARD_PROOF_RELAX_2026-12-02.md): a duel carried by a SIGNED-IN member's companion counts at
    // once, like the author's own report, within the carrier's daily allowance (carriedConfirmationsPerDay). A bare device's carry stays held
    // until the other side's own report (one person can register many devices: audit 2 December, finding #3).
    // (2 December 2026) A carry by a PC with no signed-in member counts the same way when the record has the challenge and chain proof: the
    // challenge any companion was given (the carrier's addon hands it to players near it), issued shortly before the duel, and a link that hashes right.
    const carrier = source.carried ? carrierOfReporter(source.reporterKey) : null;
    const provenDevice = !!carrier && carrier.startsWith("device:") && cfg.countProvenDeviceCarries && !!d.nonce && hasDuelProof({ winner: w.name, winnerRealm: w.realm, loser: l.name, loserRealm: l.realm, at: d.at, reason: d.reason, seq: d.seq, nonce: d.nonce, prev: d.prev, chain: d.chain },
      (await tx.duelChallenge.findFirst({ where: { nonce: d.nonce }, orderBy: { issuedAt: "desc" }, select: { issuedAt: true } }))?.issuedAt ?? null, cfg);
    const memberCarried = !!carrier && (carrier.startsWith("member:") || provenDevice) && await tx.publicDuelReport.count({ where: { reporterKey: { startsWith: `install:carried|${carrier}|` },
      reportedAt: { gte: new Date(now.getTime() - 86_400_000) }, duel: { held: false } } }) < integrityConfig().carriedConfirmationsPerDay;
    const carriedHold = !!source.carried && !memberCarried;
    // A held carried duel is stored uncounted (it takes no daily allowance) until it is released.
    const counted = !carriedHold && pairCount < DUEL_RULES.pairDailyCap && reporterCount < DUEL_RULES.reporterDailyCap;
    await tx.publicDuel.create({ data: {
      gameEdition: edition, winnerKey, loserKey, winnerName: wf.name, winnerRealm: w.realm, loserName: lf.name, loserRealm: l.realm,
      winnerClass: cleanText(d.winnerClass, 30) || null, loserClass: cleanText(d.loserClass, 30) || null, winnerLevel: d.winnerLevel ?? null, loserLevel: d.loserLevel ?? null,
      winnerGuild, loserGuild, winnerMemberId: source.winnerMemberId ?? null, loserMemberId: source.loserMemberId ?? null,
      zone: cleanText(d.zone) || null, endedAt, durationSec: d.durationSec || null, reason: d.reason, counted, pairKey: pair, dayKey: day,
      held: held || contradicted || carriedHold, holdFlags: [...flags, ...(contradicted ? ["x"] : []), ...(carriedHold ? ["c"] : [])],
      reports: { create: [{ reporterKey: source.reporterKey, reporterCharacterKey, deviceId: source.deviceId ?? null, guildId: source.guildId ?? null, dayKey: day, seq: d.seq ?? null, nonce: d.nonce ?? null, chain: d.chain ?? null, ...(d.evidence ? { evidence: d.evidence } : {}) }] }
    } });
    result.recorded++;
    if (held || contradicted || carriedHold) result.held++;
    if (counted) result.counted++; else result.capped++;
  }
  return result;
}

/** A guild duel just stored by the guild import (see FreshDuel in duels.ts), mirrored into the global tables. */
export interface MirroredDuel { winnerId: string; loserId: string; winnerCharacter: string; loserCharacter: string; winnerLevel: number | null; loserLevel: number | null; reason: string; endedAt: Date }
/**
 * The guild import mirrors each newly COUNTED guild duel here (reporter = the paired member who uploaded it). Hidden and test members are
 * skipped, so a duel of theirs never reaches the public ladder. `classes` maps a member id + lower-case name to the stored class.
 */
export async function mirrorGuildDuels(tx: Pick<Tx, "publicDuel" | "publicDuelReport" | "publicDuelExclusion" | "duelChallenge">, info: { guildId: string; guildName: string | null; realm: string; reporterMemberId: string; hidden: ReadonlySet<string>; classOf: (memberId: string, name: string) => string | null },
  duels: readonly MirroredDuel[], now = new Date()): Promise<GlobalImportResult> {
  const total: GlobalImportResult = { recorded: 0, counted: 0, capped: 0, confirmed: 0, rejected: 0, replays: 0, excluded: false, held: 0 };
  for (const duel of duels) {
    if (info.hidden.has(duel.winnerId) || info.hidden.has(duel.loserId)) { total.rejected++; continue; }
    const side = duel.winnerId === info.reporterMemberId ? "winner" : duel.loserId === info.reporterMemberId ? "loser" : null;
    if (!side) { total.rejected++; continue; }
    const r = await recordGlobalDuels(tx, { reporterKey: `member:${info.reporterMemberId}`, guildId: info.guildId, guildName: info.guildName, guildRealm: info.realm, winnerMemberId: duel.winnerId, loserMemberId: duel.loserId }, [{
      winner: duel.winnerCharacter, loser: duel.loserCharacter, winnerRealm: info.realm, loserRealm: info.realm,
      ...(info.classOf(duel.winnerId, duel.winnerCharacter) ? { winnerClass: info.classOf(duel.winnerId, duel.winnerCharacter)! } : {}), ...(info.classOf(duel.loserId, duel.loserCharacter) ? { loserClass: info.classOf(duel.loserId, duel.loserCharacter)! } : {}),
      ...(duel.winnerLevel ? { winnerLevel: duel.winnerLevel } : {}), ...(duel.loserLevel ? { loserLevel: duel.loserLevel } : {}),
      ...(info.guildName ? { winnerGuild: info.guildName, loserGuild: info.guildName } : {}),
      at: Math.floor(duel.endedAt.getTime() / 1000), reason: duel.reason === "retreat" ? "retreat" : "knockout", side }], now);
    for (const key of ["recorded", "counted", "capped", "confirmed", "rejected", "replays", "held"] as const) total[key] += r[key];
  }
  return total;
}

/** A counted duel as the global ladder uses it. `reporters` are the characters (keys) that reported it themselves. */
export interface GlobalDuel {
  winnerKey: string; loserKey: string;
  winner: string; loser: string; winnerRealm: string; loserRealm: string;
  winnerClass: string | null; loserClass: string | null;
  winnerLevel: number | null; loserLevel: number | null;
  winnerGuild: string | null; loserGuild: string | null;
  endedAt: Date; reason: string; zone: string | null; durationSec: number | null;
  reporters: string[];
  /** Both players' addons reported it. */
  confirmed: boolean;
  /** The side hid their profile (profile-privacy.ts): its name is a placeholder and its key is not the character's; it is never a ladder row. */
  winnerHidden?: boolean; loserHidden?: boolean;
}

export interface GlobalRow {
  key: string; name: string; realm: string; className: string | null; level: number | null; guild: string | null;
  /** True when no addon of this player reported a duel: the rating comes from opponents' reports. */
  viaOpponents: boolean;
  score: number; raw: number; rated: number; opponents: number; ranked: boolean; rank: number;
  wins: number; losses: number; games: number; winRate: number; streak: number; bestStreak: number; lastAt: Date;
  placement: ReturnType<typeof placement> | null;
}
export interface GlobalRecent extends GlobalDuel { change: { winner: number; loser: number; rated: boolean } }
export interface GlobalBoard { rows: GlobalRow[]; duels: number; recent: GlobalRecent[]; season: { id: string } }

export interface GlobalFilters { className: string | null; levels: [number, number] | null }
const inBand = (level: number | null, band: [number, number]) => level !== null && level >= band[0] && level <= band[1];

/** One month of the global ladder. Players that never reported a duel themselves are listed in duels but not ranked (GLOBAL_RANK_OUTSIDERS). */
export function buildGlobalBoard(all: readonly GlobalDuel[], seasonId: string, startsAt: Date, filters: GlobalFilters, recentLimit = 20): GlobalBoard {
  const wanted = filters.className?.toLowerCase() ?? null;
  const inSeason = all.filter(d => seasonOf(d.endedAt, startsAt).id === seasonId && (!filters.levels || (inBand(d.winnerLevel, filters.levels) && inBand(d.loserLevel, filters.levels))));
  const source = new Map<RatedDuel, GlobalDuel>();
  const reporters = new Set<string>(), info = new Map<string, { realm: string; className: string | null; guild: string | null }>();
  const rated: RatedDuel[] = inSeason.map(d => {
    const row: RatedDuel = { winnerKey: d.winnerKey, loserKey: d.loserKey, winnerName: d.winner, loserName: d.loser, winnerLevel: d.winnerLevel, loserLevel: d.loserLevel, endedAt: d.endedAt };
    source.set(row, d);
    for (const key of d.reporters) reporters.add(key);
    return row;
  });
  const result = rateSeason(rated);
  // The latest known class, realm and guild text of each player (duels are in date order).
  for (const row of result.ordered) {
    const d = source.get(row)!;
    for (const side of ["winner", "loser"] as const) {
      const key = d[`${side}Key`], before = info.get(key);
      info.set(key, { realm: d[`${side}Realm`], className: d[`${side}Class`] ?? before?.className ?? null, guild: d[`${side}Guild`] ?? before?.guild ?? null });
    }
  }
  const hiddenKeys = new Set(inSeason.flatMap(d => [...(d.winnerHidden ? [d.winnerKey] : []), ...(d.loserHidden ? [d.loserKey] : [])]));
  const eligible = (key: string) => !hiddenKeys.has(key) && (GLOBAL_RANK_OUTSIDERS || reporters.has(key));
  const standings = ratingStandings(result.players).filter(row => eligible(row.key) && (!wanted || info.get(row.key)?.className?.toLowerCase() === wanted));
  let next = 0;
  const rows = standings.map((row): GlobalRow => {
    const i = info.get(row.key);
    return { key: row.key, name: row.name, realm: i?.realm ?? "", className: i?.className ?? null, level: row.level, guild: i?.guild ?? null, viaOpponents: !reporters.has(row.key), score: row.score, raw: row.rating, rated: row.rated, opponents: row.opponents,
      ranked: row.ranked, rank: row.ranked ? ++next : 0, wins: row.wins, losses: row.losses, games: row.games, winRate: row.games ? row.wins / row.games : 0, streak: row.streak, bestStreak: row.bestStreak, lastAt: row.lastAt,
      placement: row.ranked ? null : placement(row.rated, row.opponents) };
  });
  const recent: GlobalRecent[] = [];
  for (let i = result.ordered.length - 1; i >= 0 && recent.length < recentLimit; i--) {
    const d = source.get(result.ordered[i]!)!, change = result.changes[i]!;
    if (wanted && d.winnerClass?.toLowerCase() !== wanted && d.loserClass?.toLowerCase() !== wanted) continue;
    recent.push({ ...d, change: { winner: change.winnerDelta, loser: change.loserDelta, rated: change.rated } });
  }
  return { rows, duels: inSeason.length, recent, season: { id: seasonId } };
}

/** Record between two characters (matched by name, case-insensitive) over the given duels. */
export function globalHeadToHead(all: readonly GlobalDuel[], a: string, b: string, last = 10) {
  const same = (x: string, y: string) => x.toLowerCase() === y.toLowerCase();
  if (same(a, b)) return null;
  const knows = (name: string) => all.some(d => same(d.winner, name) || same(d.loser, name));
  if (!knows(a) || !knows(b)) return null;
  const meetings = all.filter(d => (same(d.winner, a) && same(d.loser, b)) || (same(d.winner, b) && same(d.loser, a))).sort((x, y) => y.endedAt.getTime() - x.endedAt.getTime());
  return { a, b, aWins: meetings.filter(d => same(d.winner, a)).length, bWins: meetings.filter(d => same(d.winner, b)).length, last: meetings.slice(0, last) };
}

export interface Anomaly { kind: "one-sided-pair" | "rapid-repeat" | "few-opponents" | "long-streak"; keys: string[]; names: string[]; count: number; detail: string }
/** Patterns for the owner and officers to look at (the review queue; never shown to members). The limits come from the integrity configuration. */
export function duelAnomalies(all: readonly GlobalDuel[], limits: AnomalyLimits = loadIntegrityConfig().anomaly): Anomaly[] {
  const out: Anomaly[] = [];
  const ANOMALY_LIMITS = limits;
  const sorted = [...all].sort((a, b) => a.endedAt.getTime() - b.endedAt.getTime());
  const pairs = new Map<string, { a: string; b: string; an: string; bn: string; aw: number; bw: number; times: number[] }>();
  for (const d of sorted) {
    const key = pairOf(d.winnerKey, d.loserKey), first = d.winnerKey < d.loserKey;
    let p = pairs.get(key);
    if (!p) { p = first ? { a: d.winnerKey, b: d.loserKey, an: d.winner, bn: d.loser, aw: 0, bw: 0, times: [] } : { a: d.loserKey, b: d.winnerKey, an: d.loser, bn: d.winner, aw: 0, bw: 0, times: [] }; pairs.set(key, p); }
    if (d.winnerKey === p.a) p.aw++; else p.bw++;
    p.times.push(d.endedAt.getTime());
  }
  for (const p of pairs.values()) {
    const total = p.aw + p.bw;
    if (total >= ANOMALY_LIMITS.pairMin && Math.max(p.aw, p.bw) / total >= ANOMALY_LIMITS.pairShare)
      out.push({ kind: "one-sided-pair", keys: [p.a, p.b], names: [p.an, p.bn], count: total, detail: `${Math.max(p.aw, p.bw)} of ${total} duels won by ${p.aw > p.bw ? p.an : p.bn}` });
    let rapid = 0;
    for (let i = 1; i < p.times.length; i++) if (p.times[i]! - p.times[i - 1]! <= ANOMALY_LIMITS.rapidSeconds * 1000) rapid++;
    if (rapid >= ANOMALY_LIMITS.rapidMin) out.push({ kind: "rapid-repeat", keys: [p.a, p.b], names: [p.an, p.bn], count: rapid, detail: `${rapid} duels within ${ANOMALY_LIMITS.rapidSeconds} s of the previous one` });
  }
  const byReporter = new Map<string, { name: string; opponents: Set<string>; n: number }>();
  const run = new Map<string, { name: string; cur: number; best: number }>();
  for (const d of sorted) {
    for (const key of d.reporters) {
      const mine = key === d.winnerKey ? d.loserKey : d.winnerKey, name = key === d.winnerKey ? d.winner : d.loser;
      const r = byReporter.get(key) ?? { name, opponents: new Set<string>(), n: 0 };
      r.opponents.add(mine); r.n++; byReporter.set(key, r);
    }
    const w = run.get(d.winnerKey) ?? { name: d.winner, cur: 0, best: 0 }, l = run.get(d.loserKey) ?? { name: d.loser, cur: 0, best: 0 };
    w.cur++; w.best = Math.max(w.best, w.cur); l.cur = 0; run.set(d.winnerKey, w); run.set(d.loserKey, l);
  }
  for (const [key, r] of byReporter) if (r.n >= ANOMALY_LIMITS.fewOpponentsMin && r.opponents.size <= ANOMALY_LIMITS.fewOpponentsMax)
    out.push({ kind: "few-opponents", keys: [key], names: [r.name], count: r.n, detail: `${r.n} reported duels against only ${r.opponents.size} different opponent${r.opponents.size === 1 ? "" : "s"}` });
  for (const [key, r] of run) if (r.best >= ANOMALY_LIMITS.streak) out.push({ kind: "long-streak", keys: [key], names: [r.name], count: r.best, detail: `${r.best} wins in a row` });
  return out;
}

/** Gaps and repeats in one device's sequence numbers (a missing number may be a duel the addon never uploaded: information, not proof). */
export function sequenceProblems(seqs: readonly number[]): { gaps: number; repeats: number } {
  const sorted = [...seqs].sort((a, b) => a - b);
  let gaps = 0, repeats = 0;
  for (let i = 1; i < sorted.length; i++) { const step = sorted[i]! - sorted[i - 1]!; if (step === 0) repeats++; else if (step > 1) gaps += step - 1; }
  return { gaps, repeats };
}

export const GLOBAL_RULE_ID = RATING.id;

export interface DuelTrendPoint { at: Date; opponent: string; opponentKey: string; won: boolean; change: number; rated: boolean; score: number }

/** One player's duels of a season in date order with the rating change and shown score after each (for a trend and a recent list). */
export function playerDuelTrend(all: readonly GlobalDuel[], seasonId: string, startsAt: Date, key: string): DuelTrendPoint[] {
  const source = new Map<RatedDuel, GlobalDuel>();
  const rated: RatedDuel[] = all.filter(d => seasonOf(d.endedAt, startsAt).id === seasonId).map(d => {
    const row: RatedDuel = { winnerKey: d.winnerKey, loserKey: d.loserKey, winnerName: d.winner, loserName: d.loser, winnerLevel: d.winnerLevel, loserLevel: d.loserLevel, endedAt: d.endedAt };
    source.set(row, d);
    return row;
  });
  const result = rateSeason(rated);
  const out: DuelTrendPoint[] = [];
  result.ordered.forEach((row, i) => {
    const d = source.get(row)!, change = result.changes[i]!;
    if (d.winnerKey !== key && d.loserKey !== key) return;
    const won = d.winnerKey === key;
    out.push({ at: d.endedAt, opponent: won ? d.loser : d.winner, opponentKey: won ? d.loserKey : d.winnerKey, won, change: won ? change.winnerDelta : change.loserDelta, rated: change.rated, score: won ? change.winnerScore : change.loserScore });
  });
  return out;
}
