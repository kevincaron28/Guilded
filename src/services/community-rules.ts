import { randomInt } from "node:crypto";
import { POE_ENABLED } from "../../companion/active-games.mjs";
import { z } from "zod";

// A game is a plain string in the database: adding one here (and a label below) needs no migration.
export const COMMUNITY_GAMES = ["DISCORD", "WOW", "POE2", "DIABLO2", "DIABLO4", "OTHER"] as const;
// Forever-only focus (companion/active-games.mjs): the games a new season may pick. Saved seasons of a held game still work.
export const offeredCommunityGames = (poe = POE_ENABLED): (typeof COMMUNITY_GAMES)[number][] => COMMUNITY_GAMES.filter(game => poe || game !== "POE2");
export type CommunityGame = (typeof COMMUNITY_GAMES)[number];
export const COMMUNITY_GAME_LABELS: Record<CommunityGame, { en: string; fr: string }> = {
  DISCORD: { en: "Discord", fr: "Discord" },
  WOW: { en: "World of Warcraft", fr: "World of Warcraft" },
  POE2: { en: "Path of Exile 2", fr: "Path of Exile 2" },
  DIABLO2: { en: "Diablo II: Resurrected", fr: "Diablo II: Resurrected" },
  DIABLO4: { en: "Diablo IV", fr: "Diablo IV" },
  OTHER: { en: "Other game", fr: "Autre jeu" }
};
// Unknown codes (an old row, a removed game) still display as their raw code.
export const communityGameLabel = (game: string, lang: "en" | "fr"): string =>
  COMMUNITY_GAME_LABELS[game as CommunityGame]?.[lang] ?? game;
export const COMMUNITY_REWARDS = { attendance: 25, challenge: 30, dice: { participation: 2, bonus: 3, threshold: 90 } } as const;
// Balance review, 7 December 2026 (docs/plans/COMMUNITY_POINTS_BALANCE_2026-12-07.md): one activity can never be worth more than a
// strong day of any other kind of play. Officers still choose the value up to these ceilings; an older activity saved with a bigger
// number pays the ceiling from now on (points already given stay).
export const COMMUNITY_REWARD_MAX = { EVENT: 50, CHALLENGE: 60, QUIZ: 20 } as const;
/** The points one activity of this kind pays: the officer's value, bounded by COMMUNITY_REWARD_MAX. */
export function activityPoints(kind: string, points: number): number {
  const max = (COMMUNITY_REWARD_MAX as Record<string, number>)[kind];
  return max === undefined ? points : Math.min(max, points);
}
const diceRules = z.object({ participation: z.number().int().nonnegative(), bonus: z.number().int().nonnegative(), threshold: z.number().int().min(1).max(100) });
export function dicePoints(roll: number, savedRules: unknown): number {
  const rules = diceRules.parse(savedRules);
  return rules.participation + (roll >= rules.threshold ? rules.bonus : 0);
}
export const lotteryRules = z.object({
  mode: z.enum(["FREE", "POINTS", "WOW_GOLD", "POE_CURRENCY"]),
  prize: z.string().trim().min(1).max(250),
  cost: z.number().int().min(0).max(1_000_000),
  currency: z.string().trim().max(80),
  realm: z.string().trim().max(100),
  winners: z.number().int().min(1).max(20),
  maxTickets: z.number().int().min(1).max(1000)
}).superRefine((rules, ctx) => {
  const invalid = (message: string) => ctx.addIssue({ code: "custom", message });
  if (rules.mode === "FREE" && (rules.cost !== 0 || rules.maxTickets !== 1)) invalid("Gratuit : un billet par membre / Free: one ticket per member.");
  if (rules.mode !== "FREE" && rules.cost < 1) invalid("Prix requis / Ticket price required.");
  if (["WOW_GOLD", "POE_CURRENCY"].includes(rules.mode) && (!rules.currency || !rules.realm)) invalid("Précise monnaie et royaume/ligue / Currency and realm/league required.");
});
export const eventRules = z.object({ capacity: z.number().int().min(1).max(200), points: z.number().int().min(0).max(1000).default(COMMUNITY_REWARDS.attendance), voiceChannelId: z.string().min(1).optional() });
export const challengeRules = z.object({ instructions: z.string().trim().min(1).max(1500), points: z.number().int().min(1).max(1000).default(COMMUNITY_REWARDS.challenge) });
export const quizRules = z.object({ choices: z.array(z.string().trim().min(1).max(80)).length(4), correct: z.number().int().min(0).max(3), points: z.number().int().min(1).max(1000) });
export type LotteryRules = z.infer<typeof lotteryRules>;
export type Standing = { userId: string; points: number; balance: number };

export function standings(entries: { userId: string; kind: string; amount: number }[]): Standing[] {
  const rows = new Map<string, Standing>();
  for (const entry of entries) {
    const row = rows.get(entry.userId) ?? { userId: entry.userId, points: 0, balance: 0 };
    row.balance += entry.amount;
    if (["AWARD", "REVERSAL"].includes(entry.kind)) row.points += entry.amount;
    rows.set(entry.userId, row);
  }
  return [...rows.values()].sort((a, b) => b.points - a.points || a.userId.localeCompare(b.userId));
}

// Each confirmed ticket has equal odds. A person can win at most one prize.
// Bounds stay below randomInt's range; never use Math.random for a paid draw.
export function drawWinners(entries: { userId: string; quantity: number; status: string }[], count: number, rng = randomInt): string[] {
  if (!Number.isInteger(count) || count < 1 || count > 20) throw new Error("Nombre de gagnants invalide / Invalid winner count.");
  const pool = entries.filter(entry => entry.status === "CONFIRMED").map(entry => ({ ...entry }));
  if (new Set(pool.map(entry => entry.userId)).size !== pool.length) throw new Error("Duplicate participants");
  if (pool.some(entry => !Number.isInteger(entry.quantity) || entry.quantity < 1 || entry.quantity > 1000) || pool.length > 10_000) throw new Error("Invalid ticket pool");
  const winners: string[] = [];
  while (pool.length && winners.length < count) {
    const total = pool.reduce((sum, entry) => sum + entry.quantity, 0);
    let selected = rng(total);
    let index = 0;
    while (selected >= pool[index]!.quantity) selected -= pool[index++]!.quantity;
    winners.push(pool.splice(index, 1)[0]!.userId);
  }
  return winners;
}

export function evidenceReference(value: string): string {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || value.length > 800) throw new Error("Preuve : lien HTTPS requis / Evidence: HTTPS link required.");
  return value;
}

export function assertLotteryGame(game: string, mode: string): void {
  if ((mode === "WOW_GOLD" && game !== "WOW") || (mode === "POE_CURRENCY" && game !== "POE2")) throw new Error("Monnaie incompatible avec ce jeu / Currency does not match this game.");
}
