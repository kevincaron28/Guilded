import type { Lang } from "../i18n.js";
import { DEFAULT_CARD_TIME_ZONE, reportedFooter } from "./card-format.js";
import type { ScoreCard } from "./score-card.js";
import type { WeekRecap } from "./world-pvp-extras.js";
import { killDeathRatio } from "./world-pvp.js";

// The weekly world PvP recap as a card (9.3). The recap already exists (on by default, /bg world-pvp turns it off, pvpRecapEnabled); the card carries
// every line of its text (top killer, defender, most calls answered, quickest all clear), so when it is drawn the message is the picture alone and
// when it cannot be drawn the text goes out as before (recapText). No points or awards.
//
// 10 Dec 2026 redesign (owner): the player's name is the row's name and the category its small line, so a long name is no longer cut after
// "Top killer: Oom…"; the header leads with the guild's week (kills), and deaths, K/D and calls are three labelled figures of their own.
// French uses the English game terms (kills, K/D, PvP) like the rest of the French cards.

const plain = (value: string) => value.replace(/\s+/g, " ").trim().slice(0, 40);
const duration = (seconds: number) => seconds < 90 ? `${seconds} s` : `${Math.round(seconds / 60)} min`;

/** "1–7 Dec" / "1–7 déc." for the week that started at `from` (the last day is the day before `to`), in the card time zone. */
export function weekSpan(range: { from: Date; to: Date }, lang: Lang, timeZone = DEFAULT_CARD_TIME_ZONE): string {
  const locale = lang === "fr" ? "fr-CA" : "en-US";
  const last = new Date(range.to.getTime() - 1);
  const day = (d: Date) => new Intl.DateTimeFormat(locale, { day: "numeric", timeZone }).format(d);
  const month = (d: Date) => new Intl.DateTimeFormat(locale, { month: "short", timeZone }).format(d);
  const [a, b] = [month(range.from), month(last)];
  return lang === "fr"
    ? (a === b ? `${day(range.from)}–${day(last)} ${b}` : `${day(range.from)} ${a} – ${day(last)} ${b}`)
    : (a === b ? `${a} ${day(range.from)}–${day(last)}` : `${a} ${day(range.from)} – ${b} ${day(last)}`);
}

export function worldPvpRecapCard(recap: WeekRecap, lang: Lang, week?: { from: Date; to: Date }): ScoreCard {
  const fr = lang === "fr", t = (en: string, french: string) => fr ? french : en;
  const kills = (n: number) => `${n} ${n === 1 ? "kill" : "kills"}`;
  const rows: NonNullable<ScoreCard["rows"]> = [];
  if (recap.killer) rows.push({ name: plain(recap.killer.name), sub: t("Top killer", "Meilleur tueur"), right: kills(recap.killer.kills), rightTone: "red" });
  if (recap.defender) rows.push({ name: plain(recap.defender.name), sub: t("Defender of the week", "Défenseur de la semaine"), right: `${recap.defender.defends} ${t(recap.defender.defends === 1 ? "defend" : "defends", recap.defender.defends === 1 ? "défense" : "défenses")}`, rightTone: "green" });
  if (recap.helper) rows.push({ name: plain(recap.helper.name), sub: t("Most calls answered", "Plus d'appels répondus"), right: `${recap.helper.helped} ${t(recap.helper.helped === 1 ? "call" : "calls", recap.helper.helped === 1 ? "appel" : "appels")}`, rightTone: "gold" });
  if (recap.quickest) rows.push({ name: plain(recap.quickest.character), sub: `${t("Quickest all clear", "Alerte levée la plus vite")} · ${plain(recap.quickest.zone)}`, right: duration(recap.quickest.seconds), rightTone: "gold" });
  const { kills: guildKills, deaths } = recap.totals;
  const calls = { label: t("Calls for help", "Appels à l'aide"), value: String(recap.calls), accent: "gold" as const };
  return {
    eyebrow: t("World PvP", "PvP en monde ouvert"),
    title: week ? t(`Week of ${weekSpan(week, lang)}`, `Semaine du ${weekSpan(week, lang)}`) : t("Last week", "La semaine dernière"),
    subtitle: t("Counted by members' Guilded addon", "Compté par l'addon Guilded des membres"),
    backdrop: { kind: "board", key: "world-pvp-recap", fallbackKey: "world-pvp" },
    stats: [
      // The headline is the guild's week; the top killer's own total is on their row.
      ...(guildKills > 0 ? [{ label: t("Guild kills", "Kills de la guilde"), value: String(guildKills), accent: "red" as const }] : [calls]),
      // The text recap's guild-total deaths line: kept here (and so in the alt text) because the card goes out without text.
      ...(deaths > 0 ? [{ label: t("Guild deaths", "Morts de la guilde"), value: String(deaths), accent: "red" as const },
        { label: "K/D", value: killDeathRatio(guildKills, deaths), accent: "gold" as const }] : []),
      ...(guildKills > 0 ? [calls] : [])
    ],
    rowsLabel: t("Players of the week", "Joueurs de la semaine"), rows,
    footer: reportedFooter(lang)
  };
}
