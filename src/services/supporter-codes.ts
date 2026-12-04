import { createHmac, randomInt } from "node:crypto";
import type { PrismaClient } from "../generated/prisma/client.js";
import { isActiveSupporter, type SupporterRow, type SupporterSource, type SupporterStore } from "./supporters.js";

// Supporter gift codes (owner, 4 December 2026): the owner makes codes to hand to guildmates and friends or to raffle on
// Discord; anyone redeems one with /character supporter code: or on /me/ and becomes a supporter (no ads) for its length.
// Nothing is automatic: the owner pastes codes himself (or DMs one with /guilded-console supporter-codes dm-to:).
//
// - Codes look like GLD-XXXX-XXXX, from an alphabet without 0/O/1/I. Only an HMAC of the code and its last 4 characters are
//   stored, never the code: the reply that made them is the only place they are shown.
// - Single use: redeeming ties the code to one Discord account. Lengths stack onto the time left; lifetime wins.
// - 5 failed tries per account per hour, and the same "invalid or already used" answer either way, so codes cannot be guessed.

export const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // 32 letters: no 0, O, 1 or I
const CODE = /^GLD-([2-9A-HJ-NP-Z]{4})-([2-9A-HJ-NP-Z]{4})$/;
/** Code lengths the owner picks from; null = lifetime. */
export const CODE_LENGTHS = { "30d": 30, "90d": 90, "1y": 365, lifetime: null } as const;
export type CodeLength = keyof typeof CODE_LENGTHS;
export const MAX_CODES = 50;
export const MAX_FAILURES = 5;
const HOUR = 3_600_000;
const DAY = 86_400_000;

export function makeCode(pick: (max: number) => number = randomInt): string {
  const part = () => Array.from({ length: 4 }, () => CODE_ALPHABET[pick(CODE_ALPHABET.length)]).join("");
  return `GLD-${part()}-${part()}`;
}

/** The typed code in its one written form (case, spaces and dashes forgiven), or null when it cannot be a code. */
export function normalizeCode(input: string): string | null {
  const bare = input.toUpperCase().replace(/[\s-]/g, "").replace(/^GLD/, "");
  if (bare.length !== 8) return null;
  const code = `GLD-${bare.slice(0, 4)}-${bare.slice(4)}`;
  return CODE.test(code) ? code : null;
}

/** HMAC-SHA256 of the code with the server's secret: the database alone cannot be turned back into codes. */
export const hashCode = (secret: string, code: string) => createHmac("sha256", secret).update(`supporter-code:${code}`).digest("hex");
export const lastFour = (code: string) => code.slice(-4);

/** The supporter's new end date: the length is added to the time left (or to now); lifetime, given or already held, wins. */
export function stackUntil(current: Pick<SupporterRow, "until"> | null, days: number | null, now: Date): Date | null {
  if (days === null) return null;
  if (current && isActiveSupporter(current, now) && current.until === null) return null;
  const base = current?.until && current.until > now ? current.until : now;
  return new Date(base.getTime() + days * DAY);
}

/** Failed redeem tries per account in the last hour (in memory: the bot is one process; a restart forgives). */
export function createFailureLimiter(max = MAX_FAILURES, windowMs = HOUR) {
  const tries = new Map<string, number[]>();
  const recent = (id: string, now: Date) => (tries.get(id) ?? []).filter(at => now.getTime() - at < windowMs);
  return {
    blocked: (id: string, now: Date) => recent(id, now).length >= max,
    fail(id: string, now: Date) { tries.set(id, [...recent(id, now), now.getTime()]); }
  };
}
export type FailureLimiter = ReturnType<typeof createFailureLimiter>;
/** One limiter for Discord and the website, so the two together still allow 5 tries an hour. */
export const redeemLimiter = createFailureLimiter();

export interface CodeRow {
  id: string; last4: string; days: number | null; note: string | null; createdBy: string; createdAt: Date;
  redeemedBy: string | null; redeemedAt: Date | null; revokedAt: Date | null;
}
export interface SupporterCodeStore {
  create(rows: { codeHash: string; last4: string; days: number | null; note: string | null; createdBy: string }[]): Promise<void>;
  byHash(codeHash: string): Promise<CodeRow | null>;
  /** Marks the code used by this account, only if it is still unused and not revoked. False when another redeem won. */
  claim(id: string, discordUserId: string, now: Date): Promise<boolean>;
  list(limit: number): Promise<CodeRow[]>;
  byLastFour(last4: string): Promise<CodeRow[]>;
  revoke(id: string, now: Date): Promise<void>;
}

export interface CodeDeps { codes: SupporterCodeStore; supporters: SupporterStore; secret: string; limiter?: FailureLimiter }

/** Makes `count` codes of one length; returns them once (only their hashes are kept). */
export async function makeCodes(deps: Pick<CodeDeps, "codes" | "secret">, input: { count: number; length: CodeLength; note: string | null; createdBy: string }, pick?: (max: number) => number): Promise<string[]> {
  const count = Math.max(1, Math.min(MAX_CODES, Math.floor(input.count)));
  const codes = new Set<string>();
  while (codes.size < count) codes.add(makeCode(pick));
  const list = [...codes];
  await deps.codes.create(list.map(code => ({ codeHash: hashCode(deps.secret, code), last4: lastFour(code), days: CODE_LENGTHS[input.length], note: input.note?.slice(0, 120) || null, createdBy: input.createdBy })));
  return list;
}

export type RedeemResult = { ok: true; until: Date | null } | { ok: false; reason: "invalid" | "limited" };

export async function redeemCode(deps: CodeDeps, discordUserId: string, typed: string, now: Date): Promise<RedeemResult> {
  const limiter = deps.limiter ?? redeemLimiter;
  if (limiter.blocked(discordUserId, now)) return { ok: false, reason: "limited" };
  const code = normalizeCode(typed);
  const row = code ? await deps.codes.byHash(hashCode(deps.secret, code)) : null;
  if (!row || row.redeemedAt || row.revokedAt || !await deps.codes.claim(row.id, discordUserId, now)) {
    limiter.fail(discordUserId, now);
    return { ok: false, reason: "invalid" };
  }
  const current = await deps.supporters.get(discordUserId);
  const until = stackUntil(current, row.days, now);
  const keep = current && isActiveSupporter(current, now) ? current : null;
  await deps.supporters.upsert({ discordUserId, source: keep ? keep.source as SupporterSource : "code", reference: keep?.reference ?? `code …${row.last4}`, note: keep?.note ?? null, until, addedBy: keep?.addedBy ?? `code:${row.id}` });
  return { ok: true, until };
}

/**
 * Revokes a code. An unused one can no longer be redeemed. A redeemed one also ends its grant: its days come off the
 * supporter's time (never before now), and a revoked lifetime code ends the support now.
 */
export async function revokeCode(deps: Pick<CodeDeps, "codes" | "supporters">, row: CodeRow, now: Date): Promise<"revoked" | "ended" | "already"> {
  if (row.revokedAt) return "already";
  await deps.codes.revoke(row.id, now);
  if (!row.redeemedBy) return "revoked";
  const current = await deps.supporters.get(row.redeemedBy);
  if (!current || !isActiveSupporter(current, now)) return "ended";
  // A lifetime code ends the support now; a dated one takes its days back; dated codes leave a lifetime grant from elsewhere alone.
  if (row.days !== null && current.until === null) return "ended";
  const until = row.days === null ? now : new Date(Math.max(now.getTime(), current.until!.getTime() - row.days * DAY));
  await deps.supporters.upsert({ discordUserId: current.discordUserId, source: current.source as SupporterSource, reference: current.reference, note: current.note, until, addedBy: current.addedBy });
  return "ended";
}

const date = (lang: "en" | "fr", at: Date) => at.toLocaleDateString(lang === "fr" ? "fr-CA" : "en-CA", { timeZone: "UTC", dateStyle: "long" });
/** The member's answer, English or French. */
export function redeemReply(lang: "en" | "fr", result: RedeemResult): string {
  if (result.ok) {
    return lang === "fr"
      ? `Merci ! Vous soutenez Guilded ${result.until ? `jusqu'au ${date(lang, result.until)}` : "à vie"}. Connectez-vous avec Discord sur guildedwow.com pour ne plus voir de publicité.`
      : `Thank you! You are a Guilded supporter ${result.until ? `until ${date(lang, result.until)}` : "for life"}. Sign in with Discord on guildedwow.com to stop seeing ads.`;
  }
  if (result.reason === "limited") return lang === "fr" ? "Trop d'essais. Réessayez dans une heure." : "Too many tries. Try again in an hour.";
  return lang === "fr" ? "Ce code est invalide ou déjà utilisé." : "This code is invalid or already used.";
}

/** The DM a member gets with a fresh code (/guilded-console supporter-codes dm-to:). */
export function giftDm(lang: "en" | "fr", code: string, length: CodeLength): string {
  const span = { "30d": ["30 days", "30 jours"], "90d": ["90 days", "90 jours"], "1y": ["one year", "un an"], lifetime: ["life", "toujours"] }[length];
  return lang === "fr"
    ? `Merci de faire partie de la communauté Guilded ! Voici un code de soutien (aucune publicité, ${length === "lifetime" ? "pour " : "pendant "}${span[1]}) : **${code}**\nUtilisez-le avec \`/character supporter code:\` ou sur votre page Mon Guilded.`
    : `Thank you for being part of the Guilded community! Here is a supporter code (no ads for ${span[0]}): **${code}**\nRedeem it with \`/character supporter code:\` or on your My Guilded page.`;
}

export function prismaSupporterCodeStore(database: Pick<PrismaClient, "supporterCode">): SupporterCodeStore {
  const select = { id: true, last4: true, days: true, note: true, createdBy: true, createdAt: true, redeemedBy: true, redeemedAt: true, revokedAt: true } as const;
  return {
    async create(rows) { await database.supporterCode.createMany({ data: rows }); },
    byHash: (codeHash) => database.supporterCode.findUnique({ where: { codeHash }, select }),
    async claim(id, discordUserId, now) {
      return (await database.supporterCode.updateMany({ where: { id, redeemedAt: null, revokedAt: null }, data: { redeemedBy: discordUserId, redeemedAt: now } })).count === 1;
    },
    list: (limit) => database.supporterCode.findMany({ select, orderBy: { createdAt: "desc" }, take: limit }),
    byLastFour: (last4) => database.supporterCode.findMany({ where: { last4 }, select, orderBy: { createdAt: "desc" }, take: 10 }),
    async revoke(id, now) { await database.supporterCode.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: now } }); }
  };
}

/** The secret codes are hashed with: SUPPORTER_CODE_SECRET, else the website's session secret. Changing it voids unused codes. */
export const codeSecret = (env: { SUPPORTER_CODE_SECRET?: string | undefined; WEB_SESSION_SECRET?: string | undefined }) => env.SUPPORTER_CODE_SECRET || env.WEB_SESSION_SECRET || null;
