import type { Lang } from "../i18n.js";
import { cardDate, cardDateTime, reportedFooter } from "./card-format.js";
import { plural } from "./card-plural.js";
import { classColor, type CardRow, type ScoreCard, type WeeklyRecapVisual } from "./score-card.js";
import { dungeonDisplayName } from "./dungeon-card.js";
import { localClassName } from "./character-display.js";
import { bossArtKey } from "./end-cards.js";
import { EMPTY_EXTRAS, type WeekDonor } from "./weekly-recap-data.js";
import type { WeeklyReport } from "./weekly-report.js";
import { dungeonShare } from "./community-ingame.js";
import { pvpSub } from "./world-pvp-sub.js";

// The weekly report card: since 23 Dec 2026 the whole week in one picture (weeklyReportCard below); the text report stays the
// fallback when the picture cannot be drawn. Follows the existing weekly report switch.

/** "3 raids · 18 boss kills · 92 % present · 7 items (210 GP)": one raid core's week, in the card and in the text report. */
export function coreLine(core: WeeklyReport["cores"][number], lang: Lang): string {
  const fr = lang === "fr";
  return [plural(lang, core.raids, ["raid", "raids"], ["raid", "raids"]), plural(lang, core.bossKills, ["boss kill", "boss kills"], ["boss vaincu", "boss vaincus"]),
    ...(core.attendancePct === null ? [] : [`${core.attendancePct} % ${fr ? "présents" : "present"}`]),
    `${plural(lang, core.loot, ["item", "items"], ["objet", "objets"])} (${core.gp} GP)`].join(" · ");
}

const sign = (n: number) => n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "=";
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;
/** "Simon (Crashing Paladin)" -> name and character; a name without brackets stays as it is. */
function nameParts(full: string): { name: string; character: string } {
  const m = /^(.+?)\s*\((.*?)\)?$/u.exec(full.trim());
  return m && m[1]!.trim() && m[2]!.trim() ? { name: m[1]!.trim(), character: m[2]!.trim() } : { name: full.trim(), character: "" };
}
/** "Daisuke, Farf, Elgrone +2": the first players of a run and how many more. */
const party = (players: string[], fr: boolean) => players.length > 3 ? `${players.slice(0, 3).join(", ")} +${players.length - 3}` : players.join(fr ? ", " : ", ");

/** What a donor gave, short: "20 × Linen Cloth, 12 × Peacebloom +3". */
function donorItems(items: WeekDonor["items"]): string {
  return items.slice(0, 2).map((item) => `${item.count} × ${item.name}`).join(", ") + (items.length > 2 ? ` +${items.length - 2}` : "");
}

const DONOR_ROWS = 5;
/** The week's guild bank donors: five rows, then the others by name as far as the line goes (`wide`: the panel has the card's whole width). */
export function donorPanel(donors: readonly WeekDonor[], lang: Lang, wide: boolean): WeeklyRecapVisual["panels"][number] {
  const fr = lang === "fr", rest = donors.slice(DONOR_ROWS).map((row) => row.name), room = wide ? 84 : 36;
  let more: string | undefined;
  for (let named = rest.length; rest.length && !more; named--) {
    const left = rest.length - named, names = rest.slice(0, named).join(", ");
    const line = named === 0 ? `+${plural(lang, left, ["more donor", "more donors"], ["autre donateur", "autres donateurs"])}`
      : `${fr ? "Merci aussi à" : "Thanks also to"} ${names}${left ? ` +${left}` : ""}`;
    if (named === 0 || line.length <= room) more = line;
  }
  return { key: "bank", title: fr ? "Banque de guilde : merci !" : "Guild bank: thank you!", tone: "gold",
    rows: donors.slice(0, DONOR_ROWS).map((row) => ({ name: row.name, sub: row.items.length ? donorItems(row.items) : fr ? "Don en or" : "Gold donation", ...(row.gold ? { right: row.gold, rightTone: "gold" as const } : {}) })),
    ...(more ? { more } : {}) };
}

/** True when the week has nothing to show: no raid, no dungeon run, no loot, no addon kill or pull, no bank donor. Such a week posts no card. */
export function weekIsEmpty(report: WeeklyReport): boolean {
  const x = report.extras;
  return report.guild.raids === 0 && report.dungeons.runs === 0 && report.guild.lootCount === 0 && !x?.raids.length && !x?.donors?.length;
}

/**
 * 23 Dec 2026 (owner pick "One card"): the whole week in one picture. Up to four big figures (each with the change against the week
 * before where the bot knows it), the raid progress from the members' addons, then up to six panels: players of the week, fastest
 * clears, the raid cores, records, PvP, new level 60s and the guild log. Zeros and empty panels are left out. Dungeon, boss and raid
 * names are English in every language (owner rule, 22 Dec 2026); the rest follows the server's language.
 * 24 Dec 2026: the week's guild bank donors come last, beside the six panels and never in place of one, so a busy week drops neither.
 */
export function weeklyReportCard(report: WeeklyReport, lang: Lang, timeZone?: string): ScoreCard {
  const day = (date: Date) => cardDate(date, lang, timeZone);
  const fr = lang === "fr", cap = report.extras?.levelCap ?? 60, t = (en: string, french: string) => fr ? french : en;
  const num = (n: number) => n.toLocaleString(fr ? "fr-CA" : "en-US");
  const d = report.dungeons, x = report.extras ?? EMPTY_EXTRAS;
  type Tile = WeeklyRecapVisual["tiles"][number];
  const tiles: Tile[] = [];
  const trendOf = (now: number, before: number | undefined): Pick<Tile, "trend"> => before === undefined || now === before ? {} : { trend: now > before ? "up" : "down" };
  const versus = (now: number, before: number | undefined) => before === undefined ? undefined : now === before ? t("same as last week", "comme la semaine passée") : `${sign(now - before)} ${t("vs last week", "vs semaine passée")}`;

  // --- the raid: the addons' kills first (WoW Forever raids are rarely run as bot raid events), else the bot's raid events ---
  const lead = x.raids[0];
  const weekBosses = x.raids.reduce((sum, raid) => sum + raid.killed, 0);
  if (lead && (lead.killed || lead.tries.length)) {
    tiles.push({ value: lead.total ? `${lead.killed}/${lead.total}` : String(lead.killed), label: lead.name, tone: "gold",
      note: lead.killed ? versus(weekBosses, x.previousRaidBosses)?.replace(/^\+(\d+)/, (_, n) => `+${n} boss`) : t("first pulls", "premiers essais"), ...trendOf(weekBosses, x.previousRaidBosses) });
  } else if (report.guild.raids) {
    tiles.push({ value: String(report.guild.raids), label: plural(lang, report.guild.raids, ["raid", "raids"], ["raid", "raids"]).replace(/^\d+\s*/, ""), tone: "gold",
      note: versus(report.guild.raids, report.previous.raids), ...trendOf(report.guild.raids, report.previous.raids) });
  }
  if (d.completed) tiles.push({ value: num(d.completed), label: t("dungeon clears", "donjons terminés"), tone: "green", note: versus(d.completed, d.previousCompleted), ...trendOf(d.completed, d.previousCompleted) });
  if (x.newSixties.length) tiles.push({ value: String(x.newSixties.length), label: t(`new level ${cap}s`, `nouveaux niveau ${cap}`), tone: "blue", note: x.newSixties.slice(0, 2).map((row) => row.name).join(", ") + (x.newSixties.length > 2 ? "…" : "") });
  if (report.worldPvp?.kills) tiles.push({ value: num(report.worldPvp.kills), label: t("PvP kills", "victoires JcJ"), tone: "red", note: report.worldPvp.deaths ? t(`world PvP · ${report.worldPvp.deaths} deaths`, `monde ouvert · ${report.worldPvp.deaths} morts`) : t("world PvP", "monde ouvert") });
  else if (x.pvp?.duels) tiles.push({ value: num(x.pvp.duels), label: t("duels", "duels"), tone: "red" });
  const newcomers = x.joined.length || report.guild.newMembers;
  if (newcomers) tiles.push({ value: `+${newcomers}`, label: t("new members", "nouveaux membres"), tone: "blue" });

  // --- the raid panel ---
  let raid: WeeklyRecapVisual["raid"];
  if (lead && (lead.killed || lead.tries.length)) {
    const lines: NonNullable<WeeklyRecapVisual["raid"]>["lines"] = [];
    for (const kill of lead.kills.slice(0, 3)) lines.push({ tone: "green", name: kill.boss, text: [t("killed", "vaincu"), ...(kill.durationSec ? [clock(kill.durationSec)] : []), ...(kill.first ? [t("first time for the guild!", "1re fois pour la guilde !")] : [])].join(" · ") });
    if (lead.kills.length > 3) lines.push({ tone: "green", name: `+${lead.kills.length - 3}`, text: t("more bosses killed", "autres boss vaincus") });
    for (const tried of lead.tries.slice(0, 2)) lines.push({ tone: "gold", name: tried.boss, text: [plural(lang, tried.wipes, ["wipe", "wipes"], ["essai", "essais"]), ...(tried.bestPct != null ? [t(`best pull at ${Math.round(tried.bestPct * 100)} %`, `meilleur essai à ${Math.round(tried.bestPct * 100)} % de vie`)] : [])].join(" · ") });
    for (const other of x.raids.slice(1, 3)) lines.push({ tone: "gold", name: other.name, text: other.total ? `${other.killed}/${other.total} ${t("bosses", "boss")}` : plural(lang, other.killed, ["boss killed", "bosses killed"], ["boss vaincu", "boss vaincus"]) });
    if (x.nextRaid) lines.push({ tone: "blue", name: t("Next raid", "Prochain raid"), text: [cardDateTime(x.nextRaid.at, lang, timeZone), x.nextRaid.seats ? t(`${x.nextRaid.signed}/${x.nextRaid.seats} signed up`, `${x.nextRaid.signed}/${x.nextRaid.seats} inscrits`) : plural(lang, x.nextRaid.signed, ["sign-up", "sign-ups"], ["inscrit", "inscrits"])].join(" · ") });
    raid = { label: t("Raid progress", "Progression de raid"), name: lead.name, ...(lead.size ? { size: t(`${lead.size} players`, `${lead.size} joueurs`) } : {}),
      killed: lead.killed, total: lead.total, ...(lead.artBoss ? { bossArt: bossArtKey(lead.artBoss) } : {}), lines: lines.slice(0, 5) };
  }

  // --- the panels ---
  const panels: WeeklyRecapVisual["panels"] = [];
  const players: CardRow[] = [];
  for (const row of d.topPoints) {
    const who = nameParts(row.name), hero = d.marathon && d.marathon.name === row.name;
    players.push({ name: who.name, sub: [who.character, row.runs ? plural(lang, row.runs, ["dungeon", "dungeons"], ["donjon", "donjons"]) : "", hero && players.length === 0 ? t("hero and marathon", "héros et marathon") : ""].filter(Boolean).join(" · "),
      right: `${dungeonShare(row.points)} pts`, rightTone: "green" });
  }
  if (d.marathon && !d.topPoints.some((row) => row.name === d.marathon!.name)) players.push({ name: nameParts(d.marathon.name).name, sub: t("Dungeon marathon", "Marathon de donjons"), right: `×${d.marathon.runs}`, rightTone: "green" });
  if (report.raiderOfWeek) players.unshift({ name: nameParts(report.raiderOfWeek.name).name, sub: t("Raider of the week", "Raider de la semaine"), right: `${report.raiderOfWeek.ep} ${t("raid pts", "pts de raid")}`, rightTone: "gold" });
  if (report.dailyRun) players.push({ name: nameParts(report.dailyRun.name).name, sub: `${t("Daily Dungeon Run", "Donjon du jour")} · ${plural(lang, report.dailyRun.runs, ["day", "days"], ["jour", "jours"])}`, right: `${num(report.dailyRun.total)} pts`, rightTone: "gold" });
  if (players.length) panels.push({ key: "players", title: t("Players of the week", "Joueurs de la semaine"), tone: "green", rows: players.slice(0, 5) });

  if (d.fastest.length) {
    const rows = [...d.fastest].sort((a, b) => a.dungeon.localeCompare(b.dungeon)).map((row) => ({ name: row.dungeon, sub: party(row.players, fr), right: clock(row.durationSec), rightTone: "gold" as const }));
    panels.push({ key: "dungeons", title: t("Fastest clears", "Clears les plus rapides"), tone: "gold", rows: rows.slice(0, 5),
      ...(rows.length > 5 ? { more: plural(lang, rows.length - 5, ["more dungeon", "more dungeons"], ["autre donjon", "autres donjons"]).replace(/^/, "+") } : {}) });
  }

  if (report.cores.length) panels.push({ key: "cores", title: t("Raid cores", "Cores de raid"), tone: "gold", rows: report.cores.slice(0, 4).map((core) => ({ name: core.name, sub: coreLine(core, lang), ...(core.attendancePct === null ? {} : { right: `${core.attendancePct} %`, rightTone: "gold" as const }) })) });

  if (x.records?.length) {
    const label = (kind: string, boss?: string) => kind === "clear" ? t("Guild record", "Record de guilde") : kind === "quick" ? t("Quick run record", "Record de run rapide") : kind === "boss" ? (boss ?? t("Boss record", "Record de boss")) : kind === "first" ? t("First guild clear", "Premier clear de la guilde") : t("Flawless clear", "Sans aucune mort");
    const order = ["clear", "quick", "boss", "first", "deathless"];
    const rows = [...x.records].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).map((item) => ({ name: label(item.kind, item.label), sub: dungeonDisplayName({ dungeonName: item.dungeonName, instanceId: item.instanceId, routeKey: item.routeKey }, "en") + (item.previousSec !== undefined ? ` · ${t("was", "avant")} ${clock(item.previousSec)}` : ""),
      ...(item.valueSec !== undefined && (item.kind === "clear" || item.kind === "quick" || item.kind === "boss") ? { right: clock(item.valueSec), rightTone: "gold" as const } : {}) }));
    panels.push({ key: "records", title: t("Records and firsts", "Records et premières"), tone: "gold", rows: rows.slice(0, 5), ...(rows.length > 5 ? { more: `+${plural(lang, rows.length - 5, ["more", "more"], ["autre", "autres"])}` } : {}) });
  }

  const pvp: CardRow[] = [];
  if (report.worldPvp && (report.worldPvp.kills || report.worldPvp.deaths)) pvp.push({ name: t("World PvP", "Monde ouvert"), sub: pvpSub(report.worldPvp, t), right: report.worldPvp.deaths ? `${report.worldPvp.kills} / ${report.worldPvp.deaths}` : String(report.worldPvp.kills), rightTone: "red" });
  if (x.pvp?.duels) pvp.push({ name: t("Duels", "Duels"), sub: x.pvp.topDueler ? t(`${x.pvp.topDueler.name} wins ${x.pvp.topDueler.wins}`, `${x.pvp.topDueler.name} en gagne ${x.pvp.topDueler.wins}`) : plural(lang, x.pvp.duels, ["duel counted", "duels counted"], ["duel compté", "duels comptés"]), right: num(x.pvp.duels), rightTone: "red" });
  if (x.pvp?.bgPlayed) pvp.push({ name: t("Battlegrounds", "Champs de bataille"), sub: t("won", "gagnés"), right: `${x.pvp.bgWon}/${x.pvp.bgPlayed}`, rightTone: "red" });
  if (pvp.length) panels.push({ key: "pvp", title: t("PvP", "JcJ"), tone: "red", rows: pvp });

  if (x.newSixties.length) panels.push({ key: "levels", title: t(`New level ${cap}s`, `Nouveaux niveau ${cap}`), tone: "blue",
    rows: x.newSixties.slice(0, 5).map((row) => ({ name: row.name, color: classColor(row.className), sub: localClassName(row.className, lang), right: String(cap), rightTone: "gold" as const })),
    ...(x.newSixties.length > 5 ? { more: `+${plural(lang, x.newSixties.length - 5, ["more", "more"], ["autre", "autres"])}` } : {}) });

  const guildRows: CardRow[] = [];
  if (newcomers) guildRows.push({ name: t(`+${newcomers} new members`, `+${newcomers} nouveaux membres`), ...(x.joined.length ? { sub: t("Welcome ", "Bienvenue ") + party(x.joined, fr) } : {}) });
  if (x.promoted.length) guildRows.push({ name: plural(lang, x.promoted.length, ["promotion", "promotions"], ["promotion", "promotions"]), sub: x.promoted.slice(0, 2).map((row) => row.rank ? `${row.name} → ${row.rank}` : row.name).join(" · ") + (x.promoted.length > 2 ? ` +${x.promoted.length - 2}` : "") });
  if (report.guild.applications) guildRows.push({ name: plural(lang, report.guild.applications, ["application", "applications"], ["candidature", "candidatures"]) });
  if (guildRows.length) panels.push({ key: "guild", title: t("The guild", "La guilde"), tone: "blue", rows: guildRows });

  const kept = panels.slice(0, 6);
  if (x.donors?.length) kept.push(donorPanel(x.donors, lang, kept.length % 2 === 0));
  return {
    eyebrow: t("Guilded · Weekly report", "Guilded · Bilan hebdo"), title: t("The guild's week", "La semaine de la guilde"),
    subtitle: `${t("Week", "Semaine")} ${day(report.weekStart)} → ${day(report.weekEnd)}`,
    backdrop: { kind: "board", key: "weekly", fallbackKey: "activity" },
    // The figures and rows the alt text reads (cardAltText); the picture is drawn from `weeklyRecap`.
    stats: tiles.slice(0, 4).map((tile) => ({ label: tile.label, value: tile.value, ...(tile.note ? { note: tile.note } : {}), accent: tile.tone === "blue" ? "gold" as const : tile.tone })),
    rowsLabel: kept[0]?.title ?? t("The guild's week", "La semaine de la guilde"), rows: kept.flatMap((panel) => panel.rows).slice(0, 6),
    footer: reportedFooter(lang),
    weeklyRecap: { tiles: tiles.slice(0, 4), ...(raid ? { raid } : {}), panels: kept }
  };
}
