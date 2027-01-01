import type { Lang } from "../i18n.js";
import { cardDate } from "./card-format.js";
import { bossTally } from "./dungeon-boss-scoring.js";
import { dungeonTheme, guildDisplayName, partyRoles, roleName } from "./dungeon-card.js";
import { formatDuration } from "./dungeon-rules.js";
import { showHiddenMarks } from "./profile-privacy.js";
import type { LeaderPlayer, LeaderRun } from "./public-leaderboard.js";
import { classColor, type CardStat, type ScoreCard } from "./score-card.js";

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
  /** The route's target time in seconds, when it has one. */
  target?: number | undefined;
}

/**
 * The run page's share picture: the same layout, painting included, as the card Discord posts for a run (dungeonRunCard), fed from the
 * public run. It says what the page says and no more: a hidden player stays hidden, and nothing here comes from a member's season score.
 */
export function runPageCard({ run, people, title, season, time, score, unrated, target }: RunPageCardInput, lang: Lang): ScoreCard {
  const t = (en: string, fr: string) => lang === "fr" ? fr : en;
  const key = run.challenge;
  const delta = target ? formatDuration(Math.abs(run.durationSec - target)) : "", goal = target ? formatDuration(target) : "";
  const pace = key ? (key.onTime ? t("Finished in time", "Terminé à temps") : t("Finished over the timer", "Terminé hors délai"))
    : !target ? t("No target for this route yet", "Pas encore de cible pour ce parcours")
      : run.durationSec <= target ? t(`Target ${goal} · ${delta} faster`, `Cible ${goal} · ${delta} plus vite`) : t(`Target ${goal} · ${delta} slower`, `Cible ${goal} · ${delta} plus lent`);
  const bosses = key ? null : bossTally(run.instanceId, run.evidence?.encounters);
  const stats: CardStat[] = [
    { label: t("Time", "Temps"), value: time, note: pace, accent: "gold" },
    key ? { label: t("Keystone", "Clé"), value: `+${key.level}` } : { label: t("Bosses", "Boss"), value: bosses ? `${bosses.killed}/${bosses.total}` : "—" },
    { label: t("Deaths", "Morts"), value: run.deaths === null ? "—" : String(run.deaths) },
    ...(key ? [] : [{ label: t("Run score", "Score de l'essai"), value: score === undefined ? "—" : String(score), ...(score === undefined ? { note: unrated ?? t("Unrated", "Non classé") } : {}) }])
  ];
  const roles = partyRoles(people.map((p) => ({ ...(p.role ? { role: p.role } : {}), ...(p.className ? { class: p.className } : {}) })));
  return {
    eyebrow: t("Guilded · Dungeon completed", "Guilded · Donjon terminé"), title,
    subtitle: `${season} · ${cardDate(run.endedAt, lang, "UTC")}`,
    stats,
    // The line at the bottom of the picture, after the date.
    rowsLabel: t("Community report · Not Blizzard verified · guildedwow.com", "Rapport communautaire · Non vérifié par Blizzard · guildedwow.com"),
    footer: t("Community report · Provisional targets · Not Blizzard verified · guildedwow.com", "Rapport communautaire · Cibles provisoires · Non vérifié par Blizzard · guildedwow.com"),
    dungeon: {
      theme: dungeonTheme(title),
      party: people.map((p, index) => {
        const guildName = p.hidden ? undefined : guildDisplayName(p.guild, 28);
        return {
          name: showHiddenMarks(p.displayName || p.character, lang), color: classColor(p.className), role: roles[index], roleLabel: roleName(roles[index], lang),
          // No row is "ours" on a public page: the gold guild highlight belongs to the Discord post.
          guild: false, ...(guildName ? { guildName } : {}), ...(typeof p.level === "number" ? { level: p.level } : {})
        };
      }),
      guildLabel: t("Guild", "Guilde"), outsiderLabel: t("Outside guild", "Hors guilde"), moreLabel: t("more", "autres")
    }
  };
}
