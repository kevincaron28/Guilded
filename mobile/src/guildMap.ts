// The guildmate map (Track M): last-seen positions of guildmates who share, a heat map of where the
// guild plays, and recent calls for help. From GET /api/v1/companion/guild-map, which answers only
// signed-in members of the same guild; nothing here is public or cached on the phone.
//
// Positions are "last seen": they reach the bot when a member's companion uploads (reload or logout).

export interface MapMate {
  character: string; name: string; className: string | null; level: number | null; mine: boolean;
  zone: string; mapId: number; x: number; y: number; continentId: number | null; cx: number | null; cy: number | null; seenAt: string;
}
export interface MapZoneLabel { zone: string; cx: number; cy: number; count: number }
export interface MapContinent { id: number; name: string; cells: [number, number, number][]; max: number; zones: MapZoneLabel[] }
export interface HelpPin {
  character: string; name: string; mine: boolean; zone: string; subzone: string | null; mapId: number | null; x: number | null; y: number | null;
  continentId: number | null; cx: number | null; cy: number | null;
  attackers: { name: string; class: string | null; level: number | null }[]; calledAt: string; active: boolean; cleared: boolean;
  /** Page review 10: the call's id from a newer bot, so "I'm coming" can answer it. */
  id?: string;
}
/** Gank log line (ROADMAP E1): a call for help of the last 7 days, names only. `listed`: attackers on the guild's enemy list. */
/** kind (bot 10.1, E5): "death" is a guildmate's death and attackers holds the killer. */
export interface GankLine { kind: "call" | "death"; character: string; zone: string; attackers: string[]; calledAt: string; cleared: boolean; listed: string[] }
export interface Enemy { name: string; note: string | null }
export interface GuildMap { enabled: boolean; sharing: boolean; days: number; mates: MapMate[]; continents: MapContinent[]; calls: HelpPin[]; gankLog: GankLine[]; enemies: Enemy[] }

import { MAP_CONTINENTS, MAP_ZONES } from "./mapGeo";

export const HEAT_COLS = 24;
export const HEAT_ROWS = 16;

const obj = (v: unknown): Record<string, unknown> | null => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const text = (v: unknown): string | null => typeof v === "string" && v ? v : null;
const num = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? v : null;
const unit = (v: unknown): number | null => { const n = num(v); return n !== null && n >= 0 && n <= 1 ? n : null; };
const int = (v: unknown, min: number, max: number): number | null => { const n = num(v); return n !== null && Number.isInteger(n) && n >= min && n <= max ? n : null; };

/**
 * Where a point sits on its continent map. A zone the app knows (every outdoor zone and capital of both continents) is placed
 * from its own zone position through the zone's rectangle, read from the game client, so the dot lands on the same spot as on
 * the in-game world map. Any other map keeps the continent position the addon worked out, when it sent one.
 */
export function place(mapId: number | null, x: number | null, y: number | null, sent?: Record<string, unknown>): { continentId: number | null; cx: number | null; cy: number | null } {
  const zone = mapId !== null ? MAP_ZONES[mapId] : undefined;
  if (zone && x !== null && y !== null) {
    const [minX, maxX, minY, maxY] = zone.rect;
    return { continentId: zone.continent, cx: round4(minX + x * (maxX - minX)), cy: round4(minY + y * (maxY - minY)) };
  }
  const cx = unit(sent?.cx), cy = unit(sent?.cy), continentId = num(sent?.continentId);
  return cx !== null && cy !== null && continentId !== null ? { continentId, cx, cy } : { continentId: null, cx: null, cy: null };
}
const round4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * A continent position as a position on that continent's map picture (0..1 of its width and height), or null when the
 * continent has no picture or the point falls outside it.
 */
export function onPicture(continentId: number, cx: number, cy: number): { px: number; py: number } | null {
  const geo = MAP_CONTINENTS[continentId];
  if (!geo) return null;
  const [vx, vy, vw, vh] = geo.view;
  const px = (cx - vx) / vw, py = (cy - vy) / vh;
  return px >= 0 && px <= 1 && py >= 0 && py <= 1 ? { px, py } : null;
}

/** Where a zone's name goes, as a point of its zone map, when the middle of its map is not inside the zone (The Barrens' map centre is on Mulgore). */
const LABEL_AT: Readonly<Record<number, readonly [number, number]>> = { 1413: [0.62, 0.45] };

/** The zone names to draw on a continent picture, at the centre of each zone (our own text over the picture). */
export function zoneLabels(continentId: number, lang: "en" | "fr"): { id: number; name: string; px: number; py: number; pw: number; ph: number; city: boolean }[] {
  const geo = MAP_CONTINENTS[continentId];
  if (!geo) return [];
  const [vx, vy, vw, vh] = geo.view;
  return Object.entries(MAP_ZONES).filter(([, zone]) => zone.continent === continentId).map(([id, zone]) => {
    const [minX, maxX, minY, maxY] = zone.rect;
    const [ax, ay] = LABEL_AT[Number(id)] ?? [0.5, 0.5];
    return { id: Number(id), name: zone[lang], px: (minX + ax * (maxX - minX) - vx) / vw, py: (minY + ay * (maxY - minY) - vy) / vh, pw: (maxX - minX) / vw, ph: (maxY - minY) / vh, city: zone.city === true };
  });
}

/** Defensive: an unreadable row is dropped; a point outside 0..1 counts as "no map position". */
export function parseGuildMap(body: unknown): GuildMap {
  const data = obj(body);
  if (!data || !Array.isArray(data.mates)) throw new Error("The guild map answer was not understood.");
  const mates = data.mates.flatMap((raw): MapMate[] => {
    const m = obj(raw);
    const character = text(m?.character), zone = text(m?.zone), seenAt = text(m?.seenAt), x = unit(m?.x), y = unit(m?.y), mapId = num(m?.mapId);
    if (!m || !character || !zone || !seenAt || x === null || y === null || mapId === null) return [];
    return [{ character, name: text(m.name) ?? character, className: text(m.className), level: num(m.level), mine: m.mine === true, zone, mapId, x, y,
      ...place(mapId, x, y, m), seenAt }];
  });
  const continents = (Array.isArray(data.continents) ? data.continents : []).flatMap((raw): MapContinent[] => {
    const c = obj(raw);
    const id = num(c?.id), name = text(c?.name);
    if (!c || id === null || !name) return [];
    const cells = (Array.isArray(c.cells) ? c.cells : []).flatMap((cell): [number, number, number][] => {
      if (!Array.isArray(cell)) return [];
      const col = int(cell[0], 0, HEAT_COLS - 1), row = int(cell[1], 0, HEAT_ROWS - 1), count = int(cell[2], 1, 1_000_000);
      return col !== null && row !== null && count !== null ? [[col, row, count]] : [];
    });
    const zones = (Array.isArray(c.zones) ? c.zones : []).flatMap((z): MapZoneLabel[] => {
      const row = obj(z);
      const zone = text(row?.zone), cx = unit(row?.cx), cy = unit(row?.cy);
      return row && zone && cx !== null && cy !== null ? [{ zone, cx, cy, count: num(row.count) ?? 0 }] : [];
    });
    return [{ id, name, cells, max: Math.max(1, ...cells.map((cell) => cell[2])), zones }];
  });
  const calls = (Array.isArray(data.calls) ? data.calls : []).flatMap((raw): HelpPin[] => {
    const c = obj(raw);
    const character = text(c?.character), calledAt = text(c?.calledAt);
    if (!c || !character || !calledAt) return [];
    const mapId = num(c.mapId), x = unit(c.x), y = unit(c.y);
    const attackers = (Array.isArray(c.attackers) ? c.attackers : []).flatMap((a) => {
      const row = obj(a);
      const name = text(row?.name);
      return row && name ? [{ name, class: text(row.class), level: num(row.level) }] : [];
    }).slice(0, 3);
    return [{ character, name: text(c.name) ?? character, mine: c.mine === true, zone: text(c.zone) ?? "?", subzone: text(c.subzone),
      mapId: x !== null && y !== null ? mapId : null, x: mapId !== null && y !== null ? x : null, y: mapId !== null && x !== null ? y : null,
      ...place(mapId, x, y, c), attackers, calledAt,
      active: c.active === true, cleared: c.cleared === true, ...(text(c.id) ? { id: text(c.id)! } : {}) }];
  });
  const names = (value: unknown) => (Array.isArray(value) ? value : []).flatMap((n) => { const name = text(n); return name ? [name] : []; }).slice(0, 3);
  // Additive (bot 10.1): an older bot sends neither, and the gank log and enemy list cards stay hidden.
  const gankLog = (Array.isArray(data.gankLog) ? data.gankLog : []).flatMap((raw): GankLine[] => {
    const g = obj(raw);
    const character = text(g?.character), calledAt = text(g?.calledAt);
    if (!g || !character || !calledAt) return [];
    return [{ kind: g.kind === "death" ? "death" : "call", character, zone: text(g.zone) ?? "?", attackers: names(g.attackers), calledAt, cleared: g.cleared === true, listed: names(g.listed) }];
  }).slice(0, 10);
  const enemies = (Array.isArray(data.enemies) ? data.enemies : []).flatMap((raw): Enemy[] => {
    const e = obj(raw);
    const name = text(e?.name);
    return e && name ? [{ name, note: text(e.note) }] : [];
  }).slice(0, 200);
  return { enabled: data.enabled !== false, sharing: data.sharing !== false, days: num(data.days) ?? 28, mates, continents, calls, gankLog, enemies };
}

/** The attackers of a gank log line, a 🎯 before each name on the guild's enemy list. */
export function gankAttackers(line: GankLine, none: string): string {
  if (!line.attackers.length) return none;
  const listed = new Set(line.listed.map((name) => name.toLowerCase()));
  return line.attackers.map((name) => `${listed.has(name.toLowerCase()) ? "🎯 " : ""}${name}`).join(", ");
}

/** Continents to offer as tabs: the heat map's, plus any that only a guildmate dot or a help pin is on. */
const CONTINENT_NAMES: Record<string, Record<"en" | "fr", string>> = { kalimdor: { en: "Kalimdor", fr: "Kalimdor" }, eastern: { en: "Eastern Kingdoms", fr: "Royaumes de l'Est" } };
export function continentTabs(map: GuildMap, lang: "en" | "fr" = "en"): { id: number; name: string }[] {
  const named = (id: number, fallback: string) => { const geo = MAP_CONTINENTS[id]; return geo ? CONTINENT_NAMES[geo.key]![lang] : fallback; };
  const tabs = map.continents.map((c) => ({ id: c.id, name: named(c.id, c.name) }));
  const known = new Set(tabs.map((tab) => tab.id));
  for (const row of [...map.mates, ...map.calls]) {
    if (row.continentId !== null && !known.has(row.continentId)) { known.add(row.continentId); tabs.push({ id: row.continentId, name: named(row.continentId, `Map ${row.continentId}`) }); }
  }
  return tabs;
}

/** 0..1 heat strength for a cell; square root so one busy zone does not wash out the rest. */
export function heatLevel(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0;
  return Math.min(1, Math.sqrt(count / max));
}

/** "5 min ago", "3 h ago", "2 d ago". */
export function timeAgo(iso: string, now: number, lang: "en" | "fr"): string {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return "";
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  const ago = (value: string) => lang === "fr" ? `il y a ${value}` : `${value} ago`;
  if (minutes < 1) return lang === "fr" ? "à l'instant" : "just now";
  if (minutes < 60) return ago(`${minutes} min`);
  const hours = Math.round(minutes / 60);
  if (hours < 48) return ago(`${hours} h`);
  return ago(`${Math.round(hours / 24)} ${lang === "fr" ? "j" : "d"}`);
}

const CLASS_COLORS: Record<string, string> = {
  WARRIOR: "#c69b6d", PALADIN: "#f48cba", HUNTER: "#aad372", ROGUE: "#fff468", PRIEST: "#ffffff", SHAMAN: "#0070dd",
  MAGE: "#3fc7eb", WARLOCK: "#8788ee", DRUID: "#ff7c0a", DEATHKNIGHT: "#c41e3a", MONK: "#00ff98", DEMONHUNTER: "#a330c9", EVOKER: "#33937f"
};
/** Class colour by English class name or token ("Death Knight", "DEATHKNIGHT"); a neutral gold otherwise. */
export function classColor(className: string | null): string {
  if (!className) return "#d5ad57";
  return CLASS_COLORS[className.replace(/[\s_-]/g, "").toUpperCase()] ?? "#d5ad57";
}

/** The attackers line of a help pin: "Thug (60 Rogue), Bo (58)". */
export function attackersLine(pin: HelpPin): string {
  return pin.attackers.map((a) => {
    const detail = [a.level !== null && a.level > 0 ? String(a.level) : null, a.class ? a.class.charAt(0) + a.class.slice(1).toLowerCase() : null].filter(Boolean).join(" ");
    return detail ? `${a.name} (${detail})` : a.name;
  }).join(", ");
}

/** Sample map for the preview guild: made-up guildmates on the real Kalimdor map. */
export function sampleGuildMap(now = Date.now()): GuildMap {
  const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  const cells: [number, number, number][] = [[14, 8, 9], [13, 8, 4], [12, 9, 6], [12, 8, 3], [12, 6, 2], [11, 6, 1]];
  const mate = (character: string, className: string, level: number, mine: boolean, zone: string, mapId: number, x: number, y: number, minutes: number): MapMate =>
    ({ character, name: character, className, level, mine, zone, mapId, x, y, ...place(mapId, x, y), seenAt: ago(minutes) });
  const zoneMid = (zone: string, mapId: number, count: number) => { const p = place(mapId, 0.5, 0.5); return { zone, cx: p.cx!, cy: p.cy!, count }; };
  return {
    enabled: true, sharing: true, days: 28,
    mates: [
      mate("Aldric Vane", "Warrior", 42, true, "Durotar", 1411, 0.52, 0.44, 12),
      mate("Mira Holt", "Priest", 38, false, "The Barrens", 1413, 0.45, 0.52, 95),
      mate("Tobin Reed", "Mage", 51, false, "Ashenvale", 1440, 0.62, 0.48, 60 * 26)
    ],
    continents: [{ id: 1414, name: "Kalimdor", cells, max: 9, zones: [zoneMid("Durotar", 1411, 19), zoneMid("The Barrens", 1413, 10), zoneMid("Ashenvale", 1440, 2)] }],
    calls: [{ character: "Mira Holt", name: "Mira Holt", mine: false, zone: "The Barrens", subzone: "The Crossroads", mapId: 1413, x: 0.52, y: 0.31, ...place(1413, 0.52, 0.31),
      attackers: [{ name: "Raider One", class: "ROGUE", level: 44 }], calledAt: ago(3), active: true, cleared: false }],
    gankLog: [{ kind: "death", character: "Mira Holt", zone: "The Barrens", attackers: ["Raider One"], calledAt: ago(2), cleared: false, listed: ["Raider One"] },
      { kind: "call", character: "Mira Holt", zone: "The Barrens", attackers: ["Raider One"], calledAt: ago(3), cleared: false, listed: ["Raider One"] }],
    enemies: [{ name: "Raider One", note: "Camps the Crossroads" }]
  };
}
