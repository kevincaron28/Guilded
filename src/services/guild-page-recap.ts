import type { HighlightKind } from "./dungeon-records.js";
import { localClassName } from "./character-display.js";
import { dungeonDisplayName } from "./dungeon-card.js";
import { registerLeaderboardCache } from "./leaderboard-cache-hooks.js";
import { isHiddenPlayer, type HiddenIdentity } from "./profile-privacy.js";
import type { WeeklyRecordItem } from "./weekly-recap-data.js";
import type { WeeklyReport } from "./weekly-report.js";

/**
 * The weekly recap on a guild's public page (/g/<slug>/, roadmap WP6, 23 Dec 2026): the last finished raid week (reset to reset, the same week
 * the Discord recap card shows, weekly-card.ts), as public HTML. Built from weeklyReport() (weekly-report.ts and weekly-recap-data.ts), never a
 * second count. Public rules: no Discord names (the report's "players of the week" and raid cores use Discord display names and are left out);
 * character names only when the guild already publishes its runs (the same switch as its dungeon board and the level board), and never a
 * hidden member's (profile-privacy.ts). Dungeon, boss and raid names stay English in both languages (owner rule).
 */

export interface GuildPageRecap {
  /** The week shown: [start, end), reset to reset. */
  weekStart: string;
  weekEnd: string;
  figures: {
    raids: number; previousRaids: number; bossKills: number; previousBossKills: number;
    dungeonClears: number; previousDungeonClears: number | null; newSixties: number; newMembers: number;
    duels: number; battlegrounds: number; battlegroundsWon: number;
  };
  raids: { name: string; size: number | null; total: number | null; killed: number; kills: { boss: string; first: boolean; durationSec: number | null }[]; tries: { boss: string; wipes: number; bestPct: number | null }[] }[];
  /** Fastest full clear per dungeon and wing (recap-dungeons.ts). `players` is empty when the guild does not publish its runs; hidden members are left out. */
  fastest: { dungeon: string; durationSec: number; players: string[] }[];
  records: { kind: HighlightKind; dungeon: string; boss: string | null; valueSec: number | null; previousSec: number | null }[];
  /** New level 60s by character name (only when the guild publishes its runs; hidden members left out). */
  sixties: { name: string; className: string }[];
  /** The level the race runs to in this guild's WoW version (60 when absent). */
  levelCap?: number;
}

const RAIDS_SHOWN = 3, ROWS_SHOWN = 8;

/** True when a report has nothing to put on the page (the Discord card's own rule, weekIsEmpty, plus records and level 60s). */
function emptyWeek(report: WeeklyReport): boolean {
  const x = report.extras;
  return report.guild.raids === 0 && report.dungeons.runs === 0 && !x?.raids.length && !x?.records?.length && !x?.newSixties.length;
}

/** The public part of a weekly report. `names`: the guild publishes its runs, so character names may show. */
export function publicRecap(report: WeeklyReport, hidden: HiddenIdentity, names: boolean, records?: WeeklyRecordItem[] | null): GuildPageRecap | null {
  const x = report.extras;
  const recordItems = x?.records ?? records ?? [];
  if (emptyWeek(report) && !recordItems.length) return null;
  const visible = (name: string) => names && !isHiddenPlayer(hidden, name, "");
  const raids = (x?.raids ?? []).filter((raid) => raid.killed || raid.tries.length).slice(0, RAIDS_SHOWN)
    .map((raid) => ({ name: raid.name, size: raid.size, total: raid.total, killed: raid.killed, kills: raid.kills.map((kill) => ({ ...kill })), tries: raid.tries.map((tri) => ({ ...tri })) }));
  const order: HighlightKind[] = ["clear", "quick", "boss", "first", "deathless", "guild5"];
  return {
    weekStart: report.weekStart.toISOString(), weekEnd: report.weekEnd.toISOString(),
    figures: {
      raids: report.guild.raids, previousRaids: report.previous.raids,
      bossKills: (x?.raids ?? []).reduce((sum, raid) => sum + raid.killed, 0) || report.guild.bossKills,
      previousBossKills: x?.raids.length ? x.previousRaidBosses : report.previous.bossKills,
      dungeonClears: report.dungeons.completed, previousDungeonClears: report.dungeons.previousCompleted ?? null,
      newSixties: x?.newSixties.length ?? 0, newMembers: x?.joined.length || report.guild.newMembers,
      duels: x?.pvp?.duels ?? 0, battlegrounds: x?.pvp?.bgPlayed ?? 0, battlegroundsWon: x?.pvp?.bgWon ?? 0
    },
    raids,
    fastest: [...report.dungeons.fastest].sort((a, b) => a.dungeon.localeCompare(b.dungeon)).slice(0, ROWS_SHOWN)
      .map((row) => ({ dungeon: row.dungeon, durationSec: row.durationSec, players: row.players.filter(visible) })),
    records: [...recordItems].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).slice(0, ROWS_SHOWN).map((item) => ({
      kind: item.kind, dungeon: dungeonDisplayName({ dungeonName: item.dungeonName, instanceId: item.instanceId, routeKey: item.routeKey }, "en"),
      boss: item.kind === "boss" ? item.label ?? null : null, valueSec: item.valueSec ?? null, previousSec: item.previousSec ?? null
    })),
    sixties: (x?.newSixties ?? []).filter((row) => visible(row.name)).slice(0, ROWS_SHOWN * 2),
    ...(x?.levelCap ? { levelCap: x.levelCap } : {})
  };
}

export interface RecapSources {
  /** The week's report (weeklyReport in weekly-report.ts). */
  report: (guildId: string, now: Date) => Promise<WeeklyReport>;
  /** The week's dungeon records, read when the report leaves them out (the server's own records post is on). */
  records?: (guildId: string, start: Date, end: Date) => Promise<WeeklyRecordItem[]>;
  hidden: () => Promise<HiddenIdentity>;
}

/**
 * One recap per guild and week, kept for `ttlMs` (default an hour): the week is over, so it only changes with late uploads. Guild pages
 * re-render every five minutes; this keeps them from re-reading the week each time. Dropped with every leaderboard cache, so a member who
 * hides their profile leaves the recap at once.
 */
export function createGuildRecapLookup(sources: RecapSources, options: { ttlMs?: number; maxEntries?: number; now?: () => number } = {}) {
  const ttlMs = options.ttlMs ?? 60 * 60_000, maxEntries = options.maxEntries ?? 200, now = options.now ?? Date.now;
  const memo = new Map<string, { at: number; value: Promise<GuildPageRecap | null> }>();
  const clear = () => memo.clear();
  registerLeaderboardCache(clear);
  return {
    get(guildId: string, names: boolean): Promise<GuildPageRecap | null> {
      const key = `${guildId}:${names ? 1 : 0}`, hit = memo.get(key);
      if (hit && now() - hit.at < ttlMs) return hit.value;
      const at = now();
      const value = (async () => {
        const [report, hidden] = await Promise.all([sources.report(guildId, new Date(at)), sources.hidden()]);
        const records = report.extras && report.extras.records === null && sources.records ? await sources.records(guildId, report.weekStart, report.weekEnd).catch(() => []) : null;
        return publicRecap(report, hidden, names, records);
      })();
      memo.delete(key);
      memo.set(key, { at, value });
      while (memo.size > maxEntries) memo.delete(memo.keys().next().value!);
      value.catch(() => { if (memo.get(key)?.value === value) memo.delete(key); });
      return value;
    },
    clear
  };
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

/** The recap as page HTML (guild-page.ts adds it under the guild's actions). `escape` is the page's own HTML escaper. */
export function recapSection(recap: GuildPageRecap, lang: "en" | "fr", escape: (text: string) => string): string {
  const fr = lang === "fr", t = (en: string, french: string) => (fr ? french : en);
  const num = (n: number) => n.toLocaleString(fr ? "fr-CA" : "en-US");
  const plural = (n: number, en: [string, string], french: [string, string]) => `${num(n)} ${(fr ? french : en)[fr ? (n >= 2 ? 1 : 0) : (n === 1 ? 0 : 1)]}`;
  const day = (iso: string) => new Date(iso).toLocaleDateString(fr ? "fr-CA" : "en-US", { day: "numeric", month: "long", timeZone: "UTC" });
  const last = new Date(new Date(recap.weekEnd).getTime() - 1).toISOString();
  const versus = (now: number, before: number | null) => before === null ? "" : now === before ? t("same as last week", "comme la semaine passée")
    : `${now > before ? "+" : "−"}${num(Math.abs(now - before))} ${t("vs last week", "vs semaine passée")}`;
  const f = recap.figures, cap = recap.levelCap ?? 60;
  const tiles: [string, string, string][] = [];
  const lead = recap.raids[0];
  if (lead) tiles.push([lead.total ? `${lead.killed}/${lead.total}` : num(lead.killed), lead.name, lead.killed ? versus(f.bossKills, f.previousBossKills) : t("first pulls", "premiers essais")]);
  else if (f.raids) tiles.push([num(f.raids), t(f.raids === 1 ? "raid" : "raids", "raids"), versus(f.raids, f.previousRaids)]);
  if (f.dungeonClears) tiles.push([num(f.dungeonClears), t("dungeon clears", "donjons terminés"), versus(f.dungeonClears, f.previousDungeonClears)]);
  if (f.newSixties) tiles.push([num(f.newSixties), t(`new level ${cap}s`, `nouveaux niveau ${cap}`), ""]);
  if (f.duels) tiles.push([num(f.duels), t("duels", "duels"), f.battlegrounds ? t(`${f.battlegroundsWon}/${f.battlegrounds} battlegrounds won`, `${f.battlegroundsWon}/${f.battlegrounds} champs de bataille gagnés`) : ""]);
  else if (f.battlegrounds) tiles.push([`${f.battlegroundsWon}/${f.battlegrounds}`, t("battlegrounds won", "champs de bataille gagnés"), ""]);
  if (f.newMembers) tiles.push([`+${num(f.newMembers)}`, t("new members", "nouveaux membres"), ""]);

  const parts: string[] = [`<h2 id="week">${t("The guild's week", "La semaine de la guilde")}</h2><p class="muted">${escape(t(`${day(recap.weekStart)} to ${day(last)}, reset to reset.`, `Du ${day(recap.weekStart)} au ${day(last)}, d'une réinitialisation à l'autre.`))}</p>`];
  if (tiles.length) parts.push(`<div class="recap-figures">${tiles.slice(0, 4).map(([value, label, note]) => `<div class="card recap-figure"><p class="recap-value">${escape(value)}</p><p>${escape(label)}</p>${note ? `<p class="tag">${escape(note)}</p>` : ""}</div>`).join("")}</div>`);

  if (recap.raids.length) {
    parts.push(`<h3>${t("Raid progress", "Progression en raid")}</h3><div class="cards">${recap.raids.map((raid) => {
      const bar = raid.total ? `<p class="recap-bar" role="img" aria-label="${escape(t(`${raid.killed} of ${raid.total} bosses`, `${raid.killed} boss sur ${raid.total}`))}"><span style="width:${Math.min(100, Math.round((raid.killed / raid.total) * 100))}%"></span></p>` : "";
      const kills = raid.kills.map((kill) => `<li>${escape(kill.boss)} <span class="tag">${escape([t("killed", "vaincu"), ...(kill.durationSec ? [clock(kill.durationSec)] : []), ...(kill.first ? [t("first time for the guild", "1re fois pour la guilde")] : [])].join(" · "))}</span></li>`);
      const tries = raid.tries.map((tri) => `<li>${escape(tri.boss)} <span class="tag">${escape([plural(tri.wipes, ["wipe", "wipes"], ["wipe", "wipes"]), ...(tri.bestPct !== null ? [t(`best ${Math.round(tri.bestPct * 100)}%`, `meilleur ${Math.round(tri.bestPct * 100)} %`)] : [])].join(" · "))}</span></li>`);
      const size = raid.size ? ` <span class="tag">${raid.size}</span>` : "";
      return `<div class="card"><h3>${escape(raid.name)}${size}</h3><p>${escape(raid.total ? t(`${raid.killed}/${raid.total} bosses this week`, `${raid.killed}/${raid.total} boss cette semaine`) : plural(raid.killed, ["boss killed", "bosses killed"], ["boss vaincu", "boss vaincus"]))}</p>${bar}`
        + (kills.length || tries.length ? `<ul class="recap-list">${kills.join("")}${tries.join("")}</ul>` : "") + "</div>";
    }).join("")}</div>`);
  }

  if (recap.fastest.length) {
    const withPlayers = recap.fastest.some((row) => row.players.length);
    parts.push(`<h3>${t("Fastest clears", "Clears les plus rapides")}</h3><div class="table-wrap"><table><thead><tr><th>${t("Dungeon", "Donjon")}</th><th class="num">${t("Time", "Temps")}</th>${withPlayers ? `<th>${t("Group", "Groupe")}</th>` : ""}</tr></thead><tbody>`
      + recap.fastest.map((row) => `<tr><td>${escape(row.dungeon)}</td><td class="num">${clock(row.durationSec)}</td>${withPlayers ? `<td>${escape(row.players.join(", ")) || "–"}</td>` : ""}</tr>`).join("") + "</tbody></table></div>");
  }

  if (recap.records.length) {
    const label = (row: GuildPageRecap["records"][number]) => row.kind === "clear" ? t("Guild record", "Record de guilde") : row.kind === "quick" ? t("Quick run record", "Record de run rapide") : row.kind === "boss" ? (row.boss ? t(`Fastest ${row.boss} kill`, `Kill le plus rapide de ${row.boss}`) : t("Boss record", "Record de boss"))
      : row.kind === "first" ? t("First guild clear", "Premier clear de la guilde") : row.kind === "deathless" ? t("Flawless clear", "Sans aucune mort") : t("All-guild party", "Groupe 100 % guilde");
    parts.push(`<h3>${t("Records and firsts", "Records et premières")}</h3><ul class="recap-list">${recap.records.map((row) => {
      const time = row.valueSec !== null && (row.kind === "clear" || row.kind === "quick" || row.kind === "boss") ? ` <strong>${clock(row.valueSec)}</strong>` : "";
      const before = row.previousSec !== null && time ? ` <span class="tag">(${t("was", "avant")} ${clock(row.previousSec)})</span>` : "";
      return `<li>${escape(label(row))} · ${escape(row.dungeon)}${time}${before}</li>`;
    }).join("")}</ul>`);
  }

  if (recap.sixties.length) parts.push(`<h3>${t(`New level ${cap}s`, `Nouveaux niveau ${cap}`)}</h3><p>${recap.sixties.map((row) => `${escape(row.name)} <span class="tag">${escape(localClassName(row.className, lang))}</span>`).join(" · ")}</p>`);
  return parts.join("");
}

/** The recap's own styles, added to the guild page's sheet. */
export const RECAP_STYLE = `.recap-figures{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:16px;margin-bottom:8px}.recap-figure{padding:18px}
.recap-value{font-size:34px;font-weight:700;color:var(--gold);line-height:1.1;font-variant-numeric:tabular-nums}.recap-list{margin:8px 0 0;padding-left:20px}
.recap-bar{height:8px;background:var(--line);border-radius:4px;overflow:hidden}.recap-bar span{display:block;height:100%;background:var(--gold)}`;
