import { cleanCharacterName } from "./character-display.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { bracketedVerdict, presentEnough } from "./dungeon-rating.js";
import { leniencyOf, validBracketedRules } from "./dungeon-november-rules.js";
import { participationMode, unmappedMap } from "./dungeon-participation.js";
import { withIntegrityWindow } from "./dungeon-integrity.js";
import { storedDungeonName } from "./dungeon-names.js";
import { formatDuration } from "./dungeon-rules.js";
import { unrankedLabel } from "./dungeon-card.js";
import type { Lang } from "../i18n.js";

// Officer view (`/officer dungeon audit why:true`): for a run or a player, every reason a run does or does not count on this
// guild's boards, using the very functions the importer and the boards use. Read only; changes nothing.

type Db = Pick<PrismaClient, "dungeonRun" | "dungeonSeason" | "character">;
const PARTICIPATION: Record<Lang, Record<string, string>> = {
  en: { full: "full community points", completion: "completion points only (no records or bonuses)",
    helper: "helper points (completion only)", none: "no community points" },
  fr: { full: "tous les points de communauté", completion: "points de réussite seulement (ni records ni bonus)",
    helper: "points d'aide (réussite seulement)", none: "aucun point de communauté" }
};

export async function explainDungeonRuns(database: Db, guildId: string, filter: { run?: string | null; character?: string | null; limit?: number; lang?: Lang }): Promise<string[]> {
  const lang = filter.lang ?? "en", say = (en: string, fr: string) => lang === "fr" ? fr : en;
  const needle = filter.character?.trim();
  const runs = await database.dungeonRun.findMany({
    where: { guildId, ...(filter.run ? { runRef: { contains: filter.run.trim(), mode: "insensitive" as const } } : {}),
      ...(needle ? { players: { some: { character: { contains: needle, mode: "insensitive" as const } } } } : {}) },
    orderBy: { endedAt: "desc" }, take: Math.min(Math.max(filter.limit ?? 5, 1), 10),
    include: { players: true }
  });
  if (!runs.length) return [say("No stored run matches. Runs only appear here after a companion upload imported them.", "Aucun donjon enregistré ne correspond. Ils arrivent ici une fois envoyés par un compagnon.")];
  const out: string[] = [];
  for (const run of runs) {
    const season = run.seasonId ? await database.dungeonSeason.findUnique({ where: { id: run.seasonId } }) : null;
    const rules = season && validBracketedRules(season.ratingRules) ? withIntegrityWindow(season.ratingRules, season.startsAt, season.endsAt) : null;
    const lines = [`**${storedDungeonName(run)}** · ${run.durationSec ? formatDuration(run.durationSec) : say("no time", "sans durée")} · \`${run.runRef}\` · ${season?.name ?? say("no season", "sans saison")}`];
    const why: string[] = [];
    if (!run.valid) why.push(`${say("rejected:", "refusé :")} ${run.invalidReason ?? say("invalid", "non valide")}`);
    if (run.state !== "COMPLETED") why.push(say(`state ${run.state}, not completed`, `état ${run.state}, pas terminé`));
    if (run.completedBy !== "final boss") why.push(say(`ended by "${run.completedBy ?? "unknown"}", not a detected final boss`, `fini par « ${run.completedBy ?? "inconnu"} », pas par un boss final détecté`));
    if (run.runRef.startsWith("SIM-")) why.push(say("simulation run", "simulation"));
    if (season && run.startedAt && run.startedAt < season.startsAt) why.push(say(`started before ${season.name} began (${season.startsAt.toISOString().slice(0, 10)})`, `commencé avant le début de ${season.name} (${season.startsAt.toISOString().slice(0, 10)})`));
    if (season?.endsAt && run.endedAt && run.endedAt >= season.endsAt) why.push(say(`ended after ${season.name} ended`, `fini après la fin de ${season.name}`));
    const evidence = { instanceId: run.instanceId, difficultyId: run.difficultyId, durationSec: run.durationSec, completedBy: run.completedBy,
      competitionData: run.competitionData, startedAt: run.startedAt, endedAt: run.endedAt, createdAt: run.createdAt,
      players: run.players.map(p => ({ character: p.character, memberId: p.memberId, presentSec: p.presentSec })) };
    if (rules) {
      if (unmappedMap(run, rules)) why.push(say(`map ${run.instanceId} has no route in ${season!.name}: no time rating (completion points still count)`, `la carte ${run.instanceId} n'a pas de parcours dans ${season!.name} : pas de note de temps (les points de réussite comptent quand même)`));
      else {
        const verdict = bracketedVerdict({ ...evidence, players: evidence.players.map(p => ({ ...p, member: null })) }, rules);
        if (verdict.reason) why.push(`${say("time rating:", "note de temps :")} ${unrankedLabel(verdict.reason, lang)}`);
        else {
          const estimate = rules.catalog.find(d => d.dungeonKey === verdict.key)?.provisional;
          why.push(say(`rated on route ${verdict.key}, target ${verdict.targetSec ? formatDuration(verdict.targetSec) : "none"}${estimate ? " (an estimate: it scales points, it never hides a run)" : ""}${verdict.penaltyPercent ? `, over-level penalty ${verdict.penaltyPercent}%` : ""}`,
            `noté sur le parcours ${verdict.key}, cible ${verdict.targetSec ? formatDuration(verdict.targetSec) : "aucune"}${estimate ? " (une estimation : elle ajuste les points, elle ne cache jamais un donjon)" : ""}${verdict.penaltyPercent ? `, pénalité de niveau ${verdict.penaltyPercent} %` : ""}`));
        }
      }
    }
    lines.push(`${say("Run:", "Donjon :")} ${why.length ? why.join("; ") : say("counts", "compte")}`);
    for (const p of run.players.filter(p => !needle || p.character.toLowerCase().includes(needle.toLowerCase()))) {
      const bits: string[] = [];
      const needed = Math.round((rules ? leniencyOf(rules).presence : 0.8) * 100);
      const percent = run.durationSec ? Math.round(100 * p.presentSec / run.durationSec) : 0;
      bits.push(p.inGuild ? say("in guild", "dans la guilde") : say("outside the guild", "hors de la guilde"));
      bits.push(p.memberId ? say("linked", "lié") : say("NOT linked to a member: not on the time board, no points", "PAS lié à un membre : absent du classement des temps, aucun point"));
      bits.push(`${say(`present ${percent}%`, `présent ${percent} %`)}${run.durationSec && !presentEnough(p.presentSec, run.durationSec, rules ? leniencyOf(rules).presence : undefined) ? say(` (time board needs ${needed}%)`, ` (il faut ${needed} % pour le classement des temps)`) : ""}`);
      if (rules && p.memberId) bits.push(PARTICIPATION[lang][participationMode(evidence, p.character, rules.levelBands[bracketedVerdict({ ...evidence, players: evidence.players.map(q => ({ ...q, member: null })) }, rules).key], rules)] ?? "?");
      lines.push(`• **${cleanCharacterName(p.character)}** — ${bits.join(" · ")}`);
    }
    out.push(lines.join("\n"));
  }
  return out;
}
