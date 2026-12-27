import { bossTally } from "./dungeon-boss-scoring.js";
import { cardDate } from "./card-format.js";
import type { Lang } from "../i18n.js";
import { SCARLET_WINGS } from "./dungeon-rating.js";
import { plural } from "./card-plural.js";
import { englishDungeon, frenchDungeon, instanceEnglishName, routeEnglishName } from "./dungeon-name-table.js";
import { canonicalClass } from "./character-display.js";
import { CLASS_NAMES_FR } from "../permissions.js";
import { canonicalSpecialization } from "../wow-specializations.js";
import type { DungeonImportResult } from "./dungeon-import.js";
import { formatDuration } from "./dungeon-rules.js";
import { difficultyName } from "./dungeon-stats.js";
import { highlightBadge } from "./dungeon-records.js";
import type { DungeonScene } from "./dungeon-art.js";
import { classColor, drawable, type DungeonMotif, type DungeonVisual, type ScoreCard } from "./score-card.js";

type Run = DungeonImportResult;
type Detail = NonNullable<Run["playerDetails"]>[number];

/** A guild name from a recorder's game client made ready to print: glyphs the font lacks dropped, angle brackets and control characters removed, clipped to 24 characters. Undefined when nothing is left. Display only. */
export function guildDisplayName(guild: string | null | undefined, max = 24): string | undefined {
  const clean = drawable(String(guild ?? "")).replace(/[<>\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim();
  if (!clean) return undefined;
  const chars = [...clean];
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : clean;
}

/** The party's guild members: flagged by the addon, or matched to a linked character. A member may legitimately earn zero points. */
export function guildPlayers(run: Run): Set<string> {
  const flagged = new Set(run.inGuildPlayers ?? []);
  return new Set(run.players.filter((name) => !run.unlinked.includes(name) || flagged.has(name)));
}

export function unrankedLabel(reason: string, lang: Lang): string {
  if (lang !== "fr") return reason;
  const labels: Record<string, string> = {
    "Outside season window": "Hors de la période de saison", "Simulation run": "Simulation",
    "Automatic final-boss completion required": "Victoire automatique sur le boss final requise",
    "Dungeon route unknown": "Parcours inconnu", "Level range not configured": "Plage de niveaux non configurée",
    "Required encounter evidence missing": "Preuves de boss requis manquantes", "Participation-only route": "Parcours de participation seulement",
    "Different difficulty": "Difficulté différente", "Party levels unknown": "Niveaux du groupe inconnus",
    "Overlevel carry": "Aide au-dessus du niveau maximal", "Below level range": "Sous le niveau minimal",
    "Target not calibrated": "Cible non calibrée"
  };
  const presence = /^Presence (\d+)% \/ 80% required$/.exec(reason);
  return presence ? `Présence ${presence[1]} % / 80 % requis` : labels[reason] ?? reason;
}

/** "TANK" / "HEALER" / "DPS" (DAMAGER folded into DPS), or undefined when the addon recorded no role. */
export function normalRole(role: string | undefined): "TANK" | "HEALER" | "DPS" | undefined {
  const r = (role ?? "").toUpperCase();
  return r === "TANK" ? "TANK" : r === "HEALER" ? "HEALER" : r === "DPS" || r === "DAMAGER" ? "DPS" : undefined;
}
// Classes that cannot hold a role at all: a Mage "healer" is a stale or wrong tag, not a second healer.
const CANNOT_HEAL = new Set(["WARRIOR", "ROGUE", "MAGE", "WARLOCK", "HUNTER"]);
const CANNOT_TANK = new Set(["MAGE", "ROGUE", "HUNTER", "WARLOCK", "PRIEST"]);

/**
 * The role icon of each party member, in party order. The addon's recorded role is used; a role is never guessed from the class.
 * A five-player party has one tank and one healer: a class that cannot fill a claimed role loses that claim, and when two
 * members still claim the same tank or healer slot nobody gets the icon (the card shows no mark, not a second tank or healer).
 */
export function partyRoles(details: Pick<Detail, "role" | "class">[]): (ReturnType<typeof normalRole>)[] {
  const roles = details.map((detail) => {
    const role = normalRole(detail.role);
    const cls = (canonicalClass(detail.class) ?? detail.class ?? "").toUpperCase();
    return (role === "HEALER" && CANNOT_HEAL.has(cls)) || (role === "TANK" && CANNOT_TANK.has(cls)) ? undefined : role;
  });
  if (details.length > 5) return roles;
  for (const slot of ["TANK", "HEALER"] as const) {
    const claimants = roles.flatMap((role, index) => role === slot ? [index] : []);
    if (claimants.length > 1) for (const index of claimants) roles[index] = undefined;
  }
  return roles;
}

/** Localized role name: never the raw "HEALER"/"TANK" the addon sends. */
export function roleName(role: string | undefined, lang: Lang): string | undefined {
  const r = normalRole(role);
  return r === "TANK" ? "Tank" : r === "HEALER" ? (lang === "fr" ? "Heal" : "Healer") : r === "DPS" ? "DPS" : undefined;
}
export function className(raw: string | undefined, lang: Lang): string | undefined {
  const canonical = canonicalClass(raw);
  return canonical ? (lang === "fr" ? CLASS_NAMES_FR[canonical] ?? canonical : canonical) : raw || undefined;
}

/** A meter amount in a few characters: 840, 1.2k, 45k, 1.3M. */
export function shortAmount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${Math.round(value / 1000)}k`;
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return String(Math.round(value));
}
/**
 * (9.6.11) The one number of the game's damage meter that says most about the role a player held: damage per second for DPS,
 * healing per second for a healer, damage taken for a tank; undefined when the meter was not read. Display only, no score.
 */
export function meterLine(detail: Pick<Detail, "meter">, meterSec: number | undefined, role: string | undefined, lang: Lang): string | undefined {
  const meter = detail.meter;
  if (!meter || !meterSec || meterSec <= 0) return undefined;
  const fr = lang === "fr";
  if (role === "HEALER" && meter.healing > 0) return `${shortAmount(meter.healing / meterSec)} ${fr ? "soins/s" : "HPS"}`;
  if (role === "TANK" && meter.taken > 0) return `${shortAmount(meter.taken)} ${fr ? "dégâts subis" : "taken"}`;
  if (meter.damage > 0) return `${shortAmount(meter.damage / meterSec)} DPS`;
  return undefined;
}

/** (10.0) The player's role grade on the card: "grade 87 (beta)" (note 87 (bêta)), or "early grade 62 (beta)" while fewer than 20 runs compare. */
export function gradeLine(detail: { roleGrade?: number | undefined; roleGradeEarly?: boolean | undefined }, lang: Lang): string | undefined {
  if (typeof detail.roleGrade !== "number") return undefined;
  // (27 December 2026) Beta while the timings and weights are tuned (role-grades.ts ROLE_GRADES_BETA).
  return `${detail.roleGradeEarly ? lang === "fr" ? "note provisoire" : "early grade" : lang === "fr" ? "note" : "grade"} ${detail.roleGrade} ${lang === "fr" ? "(bêta)" : "(beta)"}`;
}

/** The party with duplicates removed, guild first. Without per-player details only names are known. */
export function partyOf(run: Run): { detail: Detail; guild: boolean }[] {
  const members = guildPlayers(run);
  const details: Detail[] = run.playerDetails?.length ? run.playerDetails : run.players.map((character) => ({ character }) as Detail);
  const seen = new Set<string>();
  const unique = details.filter((player) => { const key = player.character.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; });
  const rows = unique.map((detail) => ({ detail, guild: members.has(detail.character) }));
  return [...rows.filter((row) => row.guild), ...rows.filter((row) => !row.guild)];
}

/** The last boss killed, by time. Null when the run recorded no named kill. */
export function finalBoss(run: Run): string | null {
  const kills = (run.encounters ?? []).filter((event) => event.success && event.name).sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  return kills.length ? kills[kills.length - 1]!.name ?? null : null;
}

const WING_NAME: Record<string, [string, string]> = { graveyard: ["Graveyard", "Cimetière"], library: ["Library", "Bibliothèque"], armory: ["Armory", "Armurerie"], cathedral: ["Cathedral", "Cathédrale"] };
const HAS_WING = /graveyard|library|armory|cathedral|cimeti[èe]re|biblioth|armurerie|cath[ée]drale/i;
export { frenchDungeon };
type NamedRun = { dungeonName: string; instanceId?: number | null | undefined; routeKey?: string | null | undefined; encounters?: readonly { name?: string | undefined; success?: boolean | undefined }[] | undefined };
/** The English wing label told by the name (English or French) of a Scarlet Monastery run, or undefined. */
function wingInName(name: string): string | undefined {
  const m = /graveyard|cimeti[èe]re/i.test(name) ? "graveyard" : /library|biblioth/i.test(name) ? "library" : /armory|armurerie/i.test(name) ? "armory" : /cathedral|cath[ée]drale/i.test(name) ? "cathedral" : undefined;
  return m ? WING_NAME[m]![0] : undefined;
}
/**
 * The dungeon's name, always English whatever the page language (owner decision, 20 Nov 2026); `_lang` stays so callers need no change. The canonical English name comes from the map or route id, never from the language of the
 * uploader's client (a French client reports "Mortemines", an English one "The Deadmines"); a French upload is translated back to English. A run with no
 * known id keeps the uploaded name. Scarlet Monastery is one map (189) for four wings and the game reports only "Scarlet Monastery": the
 * wing is told apart by the last boss killed, the same rule the rating uses (SCARLET_WINGS), or by a wing the name already carries.
 */
export function dungeonDisplayName(run: NamedRun, _lang: Lang = "en"): string {
  void _lang; // kept so callers need no change: the name is English on every page
  const routeName = routeEnglishName(run.routeKey);
  const mapName = routeName ? undefined : instanceEnglishName(run.instanceId);
  if (!routeName && !mapName) return legacyName(run);
  let english = routeName ?? mapName!;
  if (mapName) {
    if (/scarlet/i.test(mapName)) {
      const killed = new Set((run.encounters ?? []).filter((e) => e.success === true).map((e) => e.name?.toLowerCase()));
      const wings = SCARLET_WINGS.filter(([, bosses]) => bosses.some((boss) => killed.has(boss)));
      const wing = wingInName(run.dungeonName) ?? (wings.length === 1 ? WING_NAME[wings[0]![0]]![0] : undefined);
      if (wing) english = `${mapName}: ${wing}`;
    } else {
      // A stored "Dire Maul: East" style name keeps its wing when it starts with the map's own name.
      const own = run.dungeonName.trim();
      if (own.toLowerCase().startsWith(`${mapName.toLowerCase()}: `)) english = `${mapName}${own.slice(mapName.length)}`;
    }
  }
  return english;
}
function legacyName(run: NamedRun): string {
  const name = englishDungeon(run.dungeonName);
  if (!/scarlet|[ée]carlate/i.test(run.dungeonName) || HAS_WING.test(run.dungeonName)) return name;
  const killed = new Set((run.encounters ?? []).filter((e) => e.success === true).map((e) => e.name?.toLowerCase()));
  const wings = SCARLET_WINGS.filter(([, bosses]) => bosses.some((boss) => killed.has(boss)));
  if (wings.length !== 1) return name;
  return `${name}: ${WING_NAME[wings[0]![0]]![0]}`;
}
export function runLabel(run: { runRef: string; dungeonName: string; instanceId?: number | null | undefined; routeKey?: string | null | undefined; difficultyId: number; encounters?: readonly { name?: string | undefined; success?: boolean | undefined }[] | undefined }, lang: Lang = "en"): string {
  const difficulty = difficultyName(run.difficultyId);
  const test = run.runRef.startsWith("SIM-") ? "[TEST] " : "";
  const name = dungeonDisplayName(run, lang);
  return difficulty ? `${test}${name} (${difficulty})` : `${test}${name}`;
}

// Painted backgrounds are original procedural scenes (dungeon-art.ts), chosen here from the dungeon's English or French
// name. The motif and two colours stay on the theme so older code paths and queued cards keep working.
const THEMES: { match: RegExp; scene: DungeonScene; a: string; b: string; motif: DungeonMotif }[] = [
  { match: /wailing|lamentations/i, scene: "wailing", a: "#0e3a2c", b: "#2f7a4d", motif: "cave" },
  { match: /ragefire|ragefeu|fournaise/i, scene: "ragefire", a: "#4a0f06", b: "#d2561a", motif: "fire" },
  { match: /deadmines|mortemine/i, scene: "deadmines", a: "#2c1a0c", b: "#a8682b", motif: "mine" },
  { match: /shadowfang|ombrecroc|croc/i, scene: "shadowfang", a: "#1e1236", b: "#6a4aa8", motif: "keep" },
  { match: /stockade|prison|geôle/i, scene: "stockade", a: "#1a2330", b: "#4f6a85", motif: "keep" },
  { match: /blackfathom|brassenoire|noirprofondeurs/i, scene: "blackfathom", a: "#06293a", b: "#1f7f8f", motif: "sea" },
  { match: /drowned|noyée|sunken|engloutis|atal.?hakkar/i, scene: "sunken", a: "#0a2418", b: "#4ac07a", motif: "sea" },
  { match: /gnomeregan|gnomeregon/i, scene: "gnomeregan", a: "#182a2e", b: "#4aa5a0", motif: "mine" },
  { match: /razorfen|kraul|tranchebauge/i, scene: "razorfen", a: "#2a2a0c", b: "#8a7a2a", motif: "thorn" },
  { match: /blackmaw|forest|forêt/i, scene: "forest", a: "#122414", b: "#7ab84a", motif: "thorn" },
  { match: /scarlet|[ée]carlate/i, scene: "scarlet", a: "#3a0a12", b: "#b0243a", motif: "keep" },
  { match: /stratholme/i, scene: "stratholme", a: "#2a1210", b: "#ff7a2a", motif: "keep" },
  { match: /scholomance/i, scene: "scholomance", a: "#132a2a", b: "#5adaa0", motif: "keep" },
  { match: /thanes/i, scene: "thanes", a: "#1e1a1a", b: "#ff9a3a", motif: "cave" },
  { match: /uldaman|shaper|façonneur/i, scene: "uldaman", a: "#2a2418", b: "#d8a84a", motif: "cave" },
  { match: /lordaeron/i, scene: "lordaeron", a: "#2a3226", b: "#a0c870", motif: "keep" },
  { match: /dire ?maul|hache-tripes/i, scene: "diremaul", a: "#123230", b: "#5adab0", motif: "thorn" },
  { match: /excavation|wetlands|paluns/i, scene: "excavation", a: "#2a3024", b: "#a8b8a0", motif: "mine" },
  { match: /dalaran/i, scene: "dalaran", a: "#2a1450", b: "#b070ff", motif: "keep" },
  { match: /zul.?farrak/i, scene: "zulfarrak", a: "#9a5a20", b: "#ffd890", motif: "thorn" },
  { match: /maraudon/i, scene: "maraudon", a: "#2a1640", b: "#9a5ad8", motif: "cave" },
  { match: /blackrock|rochenoire|molten|kroldok|krol.dok/i, scene: "blackrock", a: "#24100c", b: "#e8501c", motif: "fire" },
  { match: /alcaz/i, scene: "stockade", a: "#1a2330", b: "#4f6a85", motif: "keep" }
];
/**
 * Painted artwork (site/dungeon-art/<key>.jpg), by dungeon and wing, English and French names. Wings without a painting
 * (Scarlet Monastery: Armory) and unknown dungeons keep the procedural scene. A bare multi-wing name uses its first wing.
 */
const PAINTED: [RegExp, string | null][] = [
  [/alcaz/i, "alcaz-prison"],
  [/scarlet.*(armory|armurerie)|[ée]carlate.*armurerie/i, "scarlet-armory"],
  [/scarlet.*(library|biblioth)|[ée]carlate.*biblioth/i, "scarlet-library"],
  [/scarlet.*(cathedral|cath[ée]drale)|[ée]carlate.*cath[ée]drale/i, "scarlet-cathedral"],
  [/scarlet|[ée]carlate/i, "scarlet-graveyard"],
  [/dire ?maul.*(north|nord)|hache-tripes.*nord/i, "dire-maul-north"],
  [/dire ?maul.*(west|ouest)|hache-tripes.*ouest/i, "dire-maul-west"],
  [/dire ?maul|hache-tripes/i, "dire-maul-east"],
  [/stratholme.*(service)/i, "stratholme-service"],
  [/stratholme/i, "stratholme-main"],
  [/blackrock.*(depths)|rochenoire.*profondeurs|profondeurs de rochenoire/i, "blackrock-depths"],
  [/sommet.*rochenoire|(upper|sup[ée]rieur).*(blackrock|rochenoire)|(blackrock|rochenoire).*(upper|sup[ée]rieur)/i, "upper-blackrock-spire"],
  [/bas du pic rochenoire|pic rochenoire|(lower|inf[ée]rieur).*(blackrock|rochenoire)|(blackrock|rochenoire).*(lower|inf[ée]rieur|spire)/i, "lower-blackrock-spire"],
  [/krol.?dok/i, "kroldok-stronghold"],
  [/razorfen.*downs|souilles/i, "razorfen-downs"],
  [/razorfen|kraul|kraal/i, "razorfen-kraul"],
  [/drowned|noy[ée]e/i, "drowned-city"],
  [/sunken|engloutis|atal.?hakkar/i, "sunken-temple"],
  [/shaper|fa[çc]onneur/i, "shapers-terrace"],
  [/uldaman/i, "uldaman"],
  [/wailing|lamentations/i, "wailing-caverns"],
  [/ragefire|ragefeu|fournaise/i, "ragefire-chasm"],
  [/deadmines|mortemine/i, "deadmines"],
  [/shadowfang|ombrecroc/i, "shadowfang-keep"],
  [/stockade|ge[ôo]le|prison/i, "stockade"],
  [/blackfathom|brassenoire|noirprofondeurs/i, "blackfathom-deeps"],
  [/gnomeregan|gnomeregon/i, "gnomeregan"],
  [/blackmaw/i, "blackmaw-hold"],
  [/scholomance/i, "scholomance"],
  [/thanes/i, "hall-of-thanes"],
  [/lordaeron/i, "ruins-of-lordaeron"],
  [/excavation/i, "excavation-wetlands"],
  [/dalaran/i, "city-of-dalaran"],
  [/zul.?farrak/i, "zulfarrak"],
  [/maraudon/i, "maraudon"]
];
export function paintedKey(name: string): string | undefined {
  for (const [match, key] of PAINTED) if (match.test(name)) return key ?? undefined;
  return undefined;
}
function hashOf(text: string): number { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.codePointAt(0)!, 16777619); return h >>> 0; }
export function dungeonTheme(name: string): DungeonVisual["theme"] {
  const seed = hashOf(name.toLowerCase());
  const found = THEMES.find((theme) => theme.match.test(name));
  if (found) { const painted = paintedKey(name); return { a: found.a, b: found.b, motif: found.motif, seed, scene: found.scene, ...(painted ? { painted } : {}) }; }
  // Unknown dungeon: the generic painted fallback, in a stable hue from its name, so it always looks the same.
  const hue = seed % 360, motifs: DungeonMotif[] = ["cave", "keep", "mine", "thorn"];
  return { a: `hsl(${hue} 55% 12%)`, b: `hsl(${(hue + 25) % 360} 50% 36%)`, motif: motifs[seed % motifs.length]!, seed, scene: "fortress" };
}

/**
 * The death positions worth drawing: a dungeon has several floors (uiMapIDs) and points on different maps cannot share one
 * grid, so only the map with the most deaths is drawn. Empty when the run recorded none.
 */
export function deathPointsOf(run: Run): { x: number; y: number }[] {
  const points = run.deathPoints ?? [];
  const counts = new Map<number, number>();
  for (const point of points) counts.set(point.map, (counts.get(point.map) ?? 0) + 1);
  const best = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
  return points.filter((point) => point.map === best).map(({ x, y }) => ({ x, y }));
}

/**
 * The run's dungeon score stat (next to the time): what this run added for the season ("+18") with the party's best season
 * score under it, or a short reason when nothing was rated. Never a zero or NaN: a rated run that improved nobody says so.
 */
export function scoreStat(run: Run, party: { detail: Detail; guild: boolean }[], t: (en: string, fr: string) => string, lang: Lang): { label: string; value: string; note?: string; accent: "gold" | "green" } {
  const label = t("Dungeon score", "Score de donjon");
  const rated = party.map((row) => row.detail).filter((d) => Number.isFinite(d.ratingTotal));
  if (rated.length) {
    const gain = Math.max(0, ...rated.map((d) => Math.round(Number.isFinite(d.ratingGain) ? d.ratingGain! : 0)));
    const best = Math.max(...rated.map((d) => Math.round(d.ratingTotal!)));
    return gain > 0
      ? { label, value: `+${gain}`, note: t(`Best season score ${best}`, `Meilleur score saison ${best}`), accent: "green" }
      : { label, value: "—", note: t(`Already counted · best ${best}`, `Déjà comptée · meilleur ${best}`), accent: "gold" };
  }
  const reason = party.map((row) => row.detail.unrankedReason).find(Boolean);
  const earned = Math.max(0, ...party.map((row) => Number.isFinite(row.detail.points) ? row.detail.points : 0));
  if (!reason && earned > 0) return { label: t("Points earned", "Points gagnés"), value: `+${earned}`, accent: "green" };
  return { label, value: "—", note: reason ? unrankedLabel(reason, lang) : t("Not rated", "Non classée"), accent: "gold" };
}

export interface DungeonCardOptions {
  /** Death positions as 0..1 map coordinates, when the addon recorded them (see docs/DUNGEON_CARDS.md). */
  deathPoints?: { x: number; y: number }[];
  /** The posting guild's in-game name: shown for guildmates whose game client gave no guild text. */
  ownGuild?: string | null;
  /** The guild time zone the date in the subtitle is read in. */
  timeZone?: string;
}

/**
 * The completion card for one run: dungeon art, time, final boss, deaths and the whole party with full names,
 * class colour, role icon and an "outside the guild" mark. Plain data, so it can be queued and drawn on delivery.
 */
export function dungeonRunCard(run: Run, lang: Lang, options: DungeonCardOptions = {}): ScoreCard {
  const fr = lang === "fr";
  const t = (en: string, french: string) => fr ? french : en;
  const party = partyOf(run);
  const tracked = party.filter((row) => row.detail.deaths !== null && row.detail.deaths !== undefined).length;
  const totalDeaths = party.reduce((sum, row) => sum + (row.detail.deaths ?? 0), 0);
  const boss = finalBoss(run);
  const tally = run.challenge || run.instanceId === undefined ? null : bossTally(run.instanceId, run.encounters);
  const date = run.endedAt ? cardDate(new Date(run.endedAt * 1000), lang, options.timeZone) : undefined;
  const members = party.filter((row) => row.guild).length;
  const mark = run.challenge ? `Mythic+ +${run.challenge.level}` : undefined;
  const score = scoreColumn(party.map((row) => row.detail), t);
  const roles = partyRoles(party.map((row) => row.detail));
  const guildOf = (value: string | null | undefined) => guildDisplayName(value, 28); // the card table is 1000 px wide: room for 28 characters
  return {
    eyebrow: t("Guilded · Dungeon completed", "Guilded · Donjon terminé"),
    title: runLabel(run, lang).replace(/ \(.*\)$/, ""),
    subtitle: [difficultyName(run.difficultyId), mark, date].filter(Boolean).join(" · "),
    stats: [
      { label: t("Time", "Temps"), value: formatDuration(run.durationSec ?? 0), accent: "gold",
        note: run.completedBy === "final boss" ? t("Final boss defeated", "Boss final vaincu") : run.completedBy === "manual" ? t("Completed manually", "Fin manuelle") : undefined },
      { label: t("Final boss", "Boss final"), value: boss ?? "—", accent: "green", ...(tally ? { note: t(`Bosses ${tally.killed}/${tally.total}`, `Boss ${tally.killed}/${tally.total}`) } : {}) },
      { label: t("Deaths", "Morts"), value: tracked ? String(totalDeaths) : "—", accent: totalDeaths ? "red" : "green",
        note: tracked && tracked < party.length ? t(`${tracked}/${party.length} tracked`, `${tracked}/${party.length} suivis`) : tracked ? undefined : t("Not tracked", "Non suivies") },
      scoreStat(run, party, t, lang)
    ],
    rowsLabel: t(`Party · ${members} from the guild`, `Groupe · ${members} de la guilde`),
    badges: rankBadges(run, t, lang),
    footer: t("Guilded · Dungeon run as recorded by the party's addons · guildedwow.com", "Guilded · Donjon noté par les addons du groupe · guildedwow.com"),
    dungeon: {
      theme: dungeonTheme(dungeonDisplayName(run, "en")),
      ...(score ? { scoreLabel: score.label } : {}),
      ...(party.some((row) => typeof row.detail.ratingTotal === "number") ? { columns: { level: t("Lv", "Niv"), gain: t("This run", "Cette run"), total: t("Season (role)", "Saison (rôle)") } } : {}),
      party: party.slice(0, 40).map(({ detail, guild }, index) => {
        const cls = canonicalClass(detail.class);
        const spec = canonicalSpecialization(cls, detail.spec);
        const deaths = detail.deaths === null || detail.deaths === undefined ? undefined : plural(lang, detail.deaths, ["death", "deaths"], ["mort", "morts"]);
        return {
          name: run.fullNames?.[detail.character] ?? detail.character,
          ...(guild ? { character: detail.character } : {}),
          color: classColor(cls ?? detail.class),
          role: roles[index],
          roleLabel: roleName(roles[index], lang),
          sub: [className(detail.class, lang), spec ? (fr ? spec.french : spec.name) : undefined, deaths, meterLine(detail, run.meterSec, roles[index], lang), gradeLine(detail, lang)].filter(Boolean).join(" · "),
          guild,
          ...(guildOf(detail.guild) ?? (guild ? guildOf(options.ownGuild) : undefined) ? { guildName: (guildOf(detail.guild) ?? guildOf(options.ownGuild))! } : {}),
          ...(typeof detail.level === "number" ? { level: detail.level } : {}),
          ...ratingColumns(detail),
          ...(score ? score.of(detail) : {})
        };
      }),
      mapKey: run.dungeonName.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""),
      guildLabel: t("Guild", "Guilde"), outsiderLabel: t("Outside guild", "Hors guilde"), moreLabel: t("more", "autres")
    }
  };
}

/** What a party row shows for the season rating: the season total and what this run added (never negative). Empty when the run was not rated for that player. */
function ratingColumns(detail: Detail): { total: number; gain: number } | Record<string, never> {
  return typeof detail.ratingTotal === "number" ? { total: Math.round(detail.ratingTotal), gain: Math.max(0, Math.round(Number.isFinite(detail.ratingGain) ? detail.ratingGain! : 0)) } : {};
}

/** One player of the in-game result card (9.3.5): short keys keep the Lua file small. */
/** `r` (10.0): the player's role grade 0-100 (role-grades.ts), added when the answer is built, never stored in the receipt.
 * `e` instead: an early grade (fewer than 20 runs compare). `w`: why there is no grade yet (roleWaitsOf): 0 the game's meter gave no numbers, else how many more runs of the role this dungeon needs. */
export type ReceiptCardRow = { n: string; l?: number; g?: string; a?: number; t?: number; r?: number; e?: number; w?: number };
export const RECEIPT_CARD_PLAYERS = 5;

/**
 * The rows the addon's result card shows for a stored run: the same party order, level, guild, gain and season total as the
 * Discord card (dungeonRunCard), at most five players. Null when no row carries anything beyond a name.
 */
export function receiptCardOf(run: Run): ReceiptCardRow[] | null {
  const rows = partyOf(run).slice(0, RECEIPT_CARD_PLAYERS).map(({ detail }): ReceiptCardRow => {
    const rating = ratingColumns(detail);
    const guild = guildDisplayName(detail.guild);
    return { n: detail.character, ...(typeof detail.level === "number" ? { l: detail.level } : {}), ...(guild ? { g: guild } : {}),
      ...("gain" in rating ? { a: rating.gain, t: rating.total } : {}) };
  });
  return rows.some((row) => row.l !== undefined || row.g !== undefined || row.t !== undefined) ? rows : null;
}

export const RECEIPT_CARD_RUNS = 30;
/**
 * The answer field `runCards` ({ runRef: rows }) from stored receipt cards: newest first as given, at most RECEIPT_CARD_RUNS runs,
 * at most five valid players each. A malformed stored value is skipped, never thrown.
 */
export function runCardsOf(rows: { runRef: string; card?: unknown }[], maxRuns = RECEIPT_CARD_RUNS): Record<string, ReceiptCardRow[]> {
  const out: Record<string, ReceiptCardRow[]> = {};
  for (const { runRef, card } of rows) {
    if (Object.keys(out).length >= maxRuns) break;
    if (!Array.isArray(card) || out[runRef]) continue;
    const players = card.flatMap((raw): ReceiptCardRow[] => {
      const row = raw as Partial<ReceiptCardRow> | null;
      if (!row || typeof row.n !== "string" || !row.n) return [];
      const whole = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? Math.round(value) : undefined;
      const [l, a, t, r, e, w] = [whole(row.l), whole(row.a), whole(row.t), whole(row.r), whole(row.e), whole(row.w)];
      return [{ n: row.n.slice(0, 40), ...(l !== undefined ? { l } : {}), ...(typeof row.g === "string" && row.g ? { g: row.g.slice(0, 24) } : {}), ...(a !== undefined && t !== undefined ? { a, t } : {}), ...(r !== undefined && r >= 0 && r <= 100 ? { r } : e !== undefined && e >= 0 && e <= 100 ? { e } : w !== undefined && w >= 0 && w <= 99 ? { w } : {}) }];
    }).slice(0, RECEIPT_CARD_PLAYERS);
    if (players.length) out[runRef] = players;
  }
  return out;
}

/**
 * The party panel's score column. A rated season stores each member's season dungeon score after the run (`ratingTotal`)
 * and what this run added (`ratingGain`): the column shows the score with the gain under it. Without a rating, members who
 * earned points this run show them instead. Null (no column) when the run carries neither.
 */
function scoreColumn(details: Detail[], t: (en: string, fr: string) => string): { label: string; of: (detail: Detail) => { score?: string; scoreNote?: string } } | null {
  if (details.some((detail) => typeof detail.ratingTotal === "number")) return {
    label: t("Season score", "Score saison"),
    of: (detail) => typeof detail.ratingTotal === "number"
      ? { score: String(Math.round(detail.ratingTotal)), ...((detail.ratingGain ?? 0) > 0 ? { scoreNote: `+${Math.round(detail.ratingGain!)}` } : {}) } : {}
  };
  if (details.some((detail) => detail.points > 0)) return {
    label: t("Points earned", "Points gagnés"),
    of: (detail) => detail.points > 0 ? { score: `+${detail.points}` } : {}
  };
  return null;
}

/** The record line under the stats: a new guild record, the guild's first clear, or where this time ranks among the guild's clears. */
function rankBadges(run: Run, t: (en: string, fr: string) => string, lang: Lang): NonNullable<ScoreCard["badges"]> {
  // 9.1: the records and challenges this run set (dungeon-records.ts), up to three, records first.
  if (run.highlights?.length) {
    const order = ["clear", "quick", "boss", "first", "deathless", "guild5"];
    return [...new Set([...run.highlights].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).map(item => highlightBadge(item, lang)))]
      .slice(0, 3).map(text => ({ text, tone: "ok" as const }));
  }
  if (run.guildRecord) return [{ text: run.quickRun ? t("New quick run record", "Nouveau record de run rapide") : t("New guild record", "Nouveau record de guilde"), tone: "ok" }];
  const rank = run.guildRank;
  if (!rank) return [];
  // A quick run (Season 3 on) is ranked among quick runs, and the first one is not the first clear of the dungeon.
  if (run.quickRun) return [{ text: rank.of === 1 ? t("First quick run", "Première run rapide") : t(`Quick run ${rank.rank} of ${rank.of}`, `Run rapide ${rank.rank} sur ${rank.of}`), tone: rank.rank === 1 ? "ok" : rank.rank <= 3 ? "warn" : "muted" }];
  if (rank.of === 1) return [{ text: t("First guild clear", "Premier parcours de la guilde"), tone: "ok" }];
  return [{ text: t(`Guild rank ${rank.rank} of ${rank.of}`, `Rang ${rank.rank} sur ${rank.of} dans la guilde`), tone: rank.rank <= 3 ? "warn" : "muted" }];
}
