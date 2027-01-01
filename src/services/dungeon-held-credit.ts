import { cleanCharacterName } from "./character-display.js";
import type { Lang } from "../i18n.js";
import type { Prisma } from "../generated/prisma/client.js";
import { lockDungeonCalendar } from "./dungeon-calendar-lock.js";
import { reconcileEvidenceAwards, type EvidenceHistory } from "./dungeon-evidence-awards.js";
import { findCharacter } from "./character-match.js";

// A guildmate who was in a run but not linked to a Discord member when it was imported is stored
// with memberId null and earns nothing. Points belong to a member, so that credit is HELD: on the
// next import after they link (Forever full names matched like everywhere else), the stored player
// rows get their member and the evidence-based awards and rating are recomputed. A run already
// stored is otherwise skipped as a duplicate, so without this the credit would never arrive.

type Tx = Pick<Prisma.TransactionClient, "dungeonRun" | "dungeonSeason" | "dungeonPointTransaction" | "dungeonAchievement" | "auditLog">
  & Partial<Pick<Prisma.TransactionClient, "dungeonRunPlayer">>
  & Partial<Pick<Prisma.TransactionClient, "$executeRaw">>;

/** Held rows older than this are left alone (matches the relay's 30-day window with slack). */
export const HELD_CREDIT_MAX_AGE_MS = 45 * 24 * 3600 * 1000;
const HELD_CREDIT_ROWS = 500;
/** Runs credited per upload: this happens inside the upload's own transaction (60 s), and one that runs out of time credits nothing at all. */
export const HELD_CREDIT_RUNS = 25;

export async function creditHeldRunPlayers(tx: Tx, guildId: string,
  characters: readonly { name: string; realm: string; memberId: string }[], actorId: string, now = new Date()): Promise<{ players: number; runs: number }> {
  if (!tx.dungeonRunPlayer) return { players: 0, runs: 0 }; // in-memory test adapters without run players
  if (!characters.length) return { players: 0, runs: 0 };
  // Names first, then only the rows under a linked name: a busy guild has thousands of rows of players nobody links, and the first
  // 500 of them used to hide a newly linked member's for good. The rows of the first HELD_CREDIT_RUNS runs are credited, so the rest follows on the next imports.
  const waiting = { memberId: null, run: { guildId, valid: true, state: "COMPLETED", endedAt: { gte: new Date(now.getTime() - HELD_CREDIT_MAX_AGE_MS) } } };
  const names = (await tx.dungeonRunPlayer.groupBy({ by: ["character"], where: waiting })).map((row) => row.character).filter((name) => findCharacter(characters, name, ""));
  if (!names.length) return { players: 0, runs: 0 };
  const held = await tx.dungeonRunPlayer.findMany({
    where: { ...waiting, character: { in: names } },
    select: { id: true, runId: true, character: true },
    orderBy: { id: "asc" },
    take: HELD_CREDIT_ROWS
  });
  if (!held.length) return { players: 0, runs: 0 };
  const byRun = new Map<string, Set<string>>();
  let players = 0;
  for (const row of held) {
    const found = findCharacter(characters, row.character, "");
    if (!found || (!byRun.has(row.runId) && byRun.size >= HELD_CREDIT_RUNS)) continue;
    await tx.dungeonRunPlayer.update({ where: { id: row.id }, data: { memberId: found.memberId } });
    players++;
    (byRun.get(row.runId) ?? byRun.set(row.runId, new Set()).get(row.runId)!).add(found.memberId);
  }
  if (!byRun.size) return { players: 0, runs: 0 };
  await lockDungeonCalendar(tx);
  // Every member is set above, so the runs read for the first one hold for all of them.
  const history: EvidenceHistory = { weeks: new Map() };
  for (const [runId, memberIds] of byRun) await reconcileEvidenceAwards(tx, guildId, runId, [...memberIds], actorId, now, history);
  return { players, runs: byRun.size };
}

export interface CreditRun {
  dungeonName: string; state: string; valid: boolean; invalidReason: string | null;
  players: { character: string; memberId: string | null; inGuild: boolean; presentSec: number; member?: { displayName: string } | null }[];
}

/** Officer view: who got credit for a run and, for everyone else, why not. */
export function describeRunCredit(run: CreditRun, points: readonly { memberId: string; amount: number }[], lang: Lang = "en"): string {
  const say = (en: string, fr: string) => lang === "fr" ? fr : en, colon = say(":", " :");
  const lines = [`**${run.dungeonName}**${colon} ${run.valid ? run.state === "COMPLETED" ? say(run.state, "terminé") : run.state : `${say("not counted", "pas compté")} (${run.invalidReason ?? say("invalid", "non valide")})`}`];
  if (!run.valid || run.state !== "COMPLETED") lines.push(say("No one earns points from a run that is not a valid completion.", "Un donjon qui n'est pas terminé dans les règles ne donne de points à personne."));
  for (const player of run.players) {
    if (!player.memberId) {
      lines.push(player.inGuild
        ? `• ${cleanCharacterName(player.character)}${colon} ${say("guildmate, not linked to a Discord member yet. Counted in the rating by character now; Guild Points and achievements move to their member on the next sync after they link (DM the bot your character's full name, First Last).", "membre de la guilde, pas encore lié à un membre Discord. Compte déjà au classement par personnage; les points de guilde et les hauts faits iront à son membre à la synchro qui suit la liaison (écris au bot en privé le nom complet de ton personnage, prénom et nom).")}`
        : `• ${cleanCharacterName(player.character)}${colon} ${say("not linked and not flagged as a guildmate by the addon (outside the guild, or no addon data).", "pas lié, et l'addon ne l'a pas vu comme membre de la guilde (hors de la guilde, ou aucune donnée de l'addon).")}`);
      continue;
    }
    const total = points.filter((row) => row.memberId === player.memberId).reduce((sum, row) => sum + row.amount, 0);
    const who = player.member?.displayName ?? say("linked", "lié");
    lines.push(total
      ? `• ${cleanCharacterName(player.character)} (${who})${colon} ${total > 0 ? "+" : ""}${total} point(s)`
      : `• ${cleanCharacterName(player.character)} (${who})${colon} ${say("linked, no points from this run (rules: presence under half the run, route not scoring, or the weekly budget for this dungeon was used).", "lié, aucun point pour ce donjon (règles : présent moins de la moitié du temps, parcours sans points, ou part de la semaine déjà utilisée pour ce donjon).")}`);
  }
  return lines.join("\n");
}

export async function runCredit(database: { dungeonRun: Pick<Prisma.TransactionClient["dungeonRun"], "findFirst">; dungeonPointTransaction: Pick<Prisma.TransactionClient["dungeonPointTransaction"], "findMany"> },
  guildId: string, runRef: string, lang: Lang = "en"): Promise<string | null> {
  const run = await database.dungeonRun.findFirst({ where: { guildId, runRef }, include: { players: { include: { member: { select: { displayName: true } } } } } });
  if (!run) return null;
  const points = await database.dungeonPointTransaction.findMany({ where: { guildId, runId: run.id }, select: { memberId: true, amount: true } });
  return describeRunCredit(run, points, lang);
}
