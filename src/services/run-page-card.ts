import type { Lang } from "../i18n.js";
import { cardDate } from "./card-format.js";
import { bossTally } from "./dungeon-boss-scoring.js";
import { formatDuration } from "./dungeon-rules.js";
import { className, dungeonTheme, guildDisplayName, normalRole, roleName } from "./dungeon-card.js";
import { showHiddenMarks } from "./profile-privacy.js";
import type { LeaderPlayer, LeaderRun } from "./public-leaderboard.js";
import { classColor, type ScoreCard } from "./score-card.js";
import { paceNote, type RunPace } from "./score-explain.js";

export interface RunPageCardInput {
  run: LeaderRun;
  /** The party as the page shows it (shownParty). */
  people: readonly LeaderPlayer[];
  /** The dungeon's shown name, wing included: it also picks the painting. */
  title: string;
  /** "Season 2", or "Past run". */
  season: string;
  /** The time as the page shows it (a keystone's clock has more digits). */
  time: string;
  /** The run's score, or why it has none. */
  score?: number | undefined; unrated?: string | undefined;
  /** The target and time the score rests on (scoreBasis), as the page shows them; none for a run without a score. */
  pace?: RunPace | null | undefined;
}

/**
 * The run page's share picture: the look, painting included, of the card Discord posts for a run (dungeonRunCard), fed from the public run.
 * It keeps everything the page's plain card said (owner, 1 Jan 2027): pace, score scale, level bracket, party size and levels, bosses, each
 * player's role and class, and every name of a party up to twelve. A hidden player stays hidden; nothing comes from a member's season score.
 */
export function runPageCard({ run, people, title, season, time, score, unrated, pace: basis }: RunPageCardInput, lang: Lang): ScoreCard {
  const t = (en: string, fr: string) => lang === "fr" ? fr : en;
  const key = run.challenge;
  const pace = key ? (key.onTime ? t("Finished in time", "Terminé à temps") : t("Finished over the timer", "Terminé hors délai"))
    : basis ? paceNote(t, basis, run.durationSec) : t("No target for this route yet", "Pas encore de cible pour ce parcours");
  const bosses = key ? null : bossTally(run.instanceId, run.evidence?.encounters);
  // What the skipped bosses add to the real time, where the season adds time for them: the time beside the big one is then explained on the card itself.
  const skipped = bosses ? bosses.total - bosses.killed : 0, added = basis && skipped > 0 ? basis.countedSec - run.durationSec : 0;
  const skipWords = added > 0 ? t(` (${skipped} skipped, +${formatDuration(added)})`, ` (${skipped} ${skipped === 1 ? "sauté" : "sautés"}, +${formatDuration(added)})`) : "";
  const scoreWords = score === undefined ? `${t("Run score", "Score de l'essai")} — ${unrated ?? t("Unrated", "Non classé")}` : t(`Run score ${score} (200 = target pace)`, `Score de l'essai ${score} (200 = rythme cible)`);
  const levels = people.flatMap((p) => p.level ?? []), low = Math.min(...levels), high = Math.max(...levels);
  const join = (parts: (string | null)[]) => parts.filter(Boolean).join("  ·  ");
  const facts = join([
    run.deaths === null ? t("Deaths not reported", "Morts non rapportées") : t(`Deaths ${run.deaths}`, `Morts ${run.deaths}`),
    key ? t(`Keystone level +${key.level}`, `Niveau de clé +${key.level}`) : scoreWords, key ? (key.onTime ? t("Timed", "À temps") : t("Overtime", "Hors délai")) : null]);
  const detail = join([
    people.length === 1 ? t("1 player", "1 joueur") : t(`${people.length} players`, `${people.length} joueurs`),
    key ? null : `${t("Level bracket", "Tranche de niveaux")} ${(run.bracket ?? "?").replace("-", "–")}`,
    levels.length ? `${t("Party levels", "Niveaux du groupe")} ${low === high ? low : `${low}–${high}`}` : null,
    bosses ? `${t("Bosses", "Boss")} ${bosses.killed}/${bosses.total}${skipWords}` : null]);
  const day = cardDate(run.endedAt, lang, "UTC");
  const footer = t("Community report · Provisional targets · Not Blizzard verified · guildedwow.com", "Rapport communautaire · Cibles provisoires · Non vérifié par Blizzard · guildedwow.com");
  return {
    eyebrow: t("Guilded · Dungeon completed", "Guilded · Donjon terminé"), title, subtitle: `${season} · ${day}`,
    stats: [{ label: t("Time", "Temps"), value: time, note: pace, accent: "gold" }], footer,
    dungeon: {
      theme: dungeonTheme(title),
      party: people.map((p) => {
        const guildName = p.hidden ? undefined : guildDisplayName(p.guild, 28), role = normalRole(p.role ?? undefined);
        return {
          name: showHiddenMarks(p.displayName || p.character, lang), color: classColor(p.className), role, roleLabel: roleName(role, lang),
          ...(p.className ? { className: className(p.className, lang) } : {}),
          // No row is "ours" on a public page: the gold guild highlight belongs to the Discord post.
          guild: false, ...(guildName ? { guildName } : {}), ...(typeof p.level === "number" ? { level: p.level } : {})
        };
      }),
      guildLabel: t("Guild", "Guilde"), outsiderLabel: t("Outside guild", "Hors guilde"), moreLabel: t("more", "autres"),
      page: { facts, detail, strip: `${day} UTC · ${footer}`, levelLabel: t("Lv", "Niv"), classLabel: t("Class", "Classe") }
    }
  };
}
