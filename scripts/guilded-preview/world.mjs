// The made-up guild behind the preview pictures: invented names, one season, a raid night. Everything the companion would
// bring goes through its own writer (standings-format.mjs), so the pages read the same shapes as in the game.
import { standingsToLua } from "../../companion/standings-format.mjs";

export const NOW = Math.floor(Date.UTC(2026, 11, 24, 0, 30) / 1000);
const iso = (days, hours = 0) => new Date((NOW + days * 86400 + hours * 3600) * 1000).toISOString();
export const ROSTER = [
  ["Nora Lightwell", "PALADIN", 60, 1], ["Alder Ashwood", "WARRIOR", 60, 1], ["Mirabelle Songwind", "PRIEST", 60, 1], ["Thorga Wolfheart", "SHAMAN", 60, 1],
  ["Bastien Mistral", "MAGE", 60, 1], ["Oona Brackenfoot", "DRUID", 60, 1], ["Petit Voleur", "ROGUE", 60, 1], ["Xalda Emberveil", "WARLOCK", 60, 1],
  ["Grokdar Ironhide", "WARRIOR", 60, 0], ["Sylvaine Desruisseaux", "HUNTER", 60, 1], ["Tibo Coeurdepierre", "WARRIOR", 58, 0], ["Lumi Frostpetal", "MAGE", 57, 1],
  ["Cedric Boisclair", "HUNTER", 54, 0], ["Vexa Nightwhisper", "ROGUE", 52, 0], ["Hulde Stormhammer", "SHAMAN", 49, 1], ["Marguerite Lafleur", "PRIEST", 47, 0],
  ["Jory Quickfinger", "ROGUE", 44, 0], ["Brann Oakbarrel", "DRUID", 41, 0], ["Elo Vaillant", "PALADIN", 38, 1], ["Nim Sparklebolt", "MAGE", 33, 0],
  ["Rosalie Grandpre", "WARLOCK", 28, 0], ["Doum Tonnerre", "HUNTER", 22, 0], ["Ash Emberlain", "MAGE", 17, 0], ["Poutine Express", "WARRIOR", 9, 1],
];
const points = [2840, 2715, 2660, 2480, 2395, 2210, 2105, 1980, 1760, 1645, 1420, 1310, 1125, 980, 860, 640, 455, 300];
const bracket = "45-60";
const brackets = [{ key: "15-29", min: 15, max: 29, bestCount: 5 }, { key: "30-44", min: 30, max: 44, bestCount: 6 }, { key: bracket, min: 45, max: 60, bestCount: 8 }];
const DUNGEONS = [[230, "Blackrock Depths", 52, 60, 4500], [229, "Lower Blackrock Spire", 55, 60, 3900], [2290, "Upper Blackrock Spire", 58, 60, 3600], [329, "Stratholme: Main Gate", 58, 60, 3000],
  [3291, "Stratholme: Service Entrance", 58, 60, 2700], [289, "Scholomance", 58, 60, 3300], [429, "Dire Maul: East", 55, 60, 2400], [4291, "Dire Maul: West", 58, 60, 2700], [109, "Temple of Atal'Hakkar (Sunken Temple)", 50, 60, 3600],
  [349, "Maraudon", 46, 55, 3900], [209, "Zul'Farrak", 44, 54, 2700]];
const catalog = DUNGEONS.map(([id, name, minLevel, maxLevel, targetSec]) => ({ dungeonKey: String(id), instanceId: id, name, targetSec, minLevel, maxLevel, bracket, provisional: false }));
const best = { 230: 371, 229: 352, 329: 366, 3291: 334, 289: 318, 429: 281, 109: 240, 349: 133 };
const details = DUNGEONS.filter(([id]) => best[id]).map(([id, name, , , targetSec]) => ({ dungeonKey: String(id), instanceId: id, name, points: best[id], speedBonus: 0, counted: true,
  durationSec: Math.round(targetSec * (1.55 - best[id] / 700)), targetSec, runRef: `run-${id}`, bosses: [{ id: 1, name: "First boss", durationSec: 640, runRef: `run-${id}` }] }));
const guidance = { level: 60, bestCount: 8, routes: DUNGEONS.map(([id, name, , , targetSec]) => ({ key: String(id), name, targetSec, fit: "ok", penaltyPercent: 0,
  next: { durationSec: Math.round(targetSec * 0.97), gain: Math.max(12, 400 - (best[id] ?? 60)) % 180, total: 2790, pushedOut: [] } })) };
const seasonRows = (scale) => ROSTER.slice(0, points.length).map(([name], i) => ({ name, points: Math.round(points[(i * 7 + 3) % points.length] * scale), bracket })).sort((a, b) => b.points - a.points);
const season = (id, name, status, scale, start, end) => ({ id, season: name, status, ratingVersion: 6, detailsAvailable: status === "ACTIVE", brackets, startsAt: iso(start), endsAt: iso(end), rows: seasonRows(scale) });
const board = { ...season("s2", "Season 2", "ACTIVE", 1, -15, 45), catalog, provisionalTargets: false,
  profiles: [{ name: "Nora Lightwell", characters: [], points: 2395, bracket, details, guidance,
    roles: [{ role: "TANK", points: 640, details: [] }, { role: "HEALER", points: 2395, details, guidance }] }],
  history: [season("s1", "Season 1", "ENDED", 0.82, -60, -16)],
  week: { startsAt: iso(-1), endsAt: iso(6), rows: seasonRows(0.14).slice(0, 11) } };
const core = { id: "core1", name: "Pull Before Ready", mode: "EPGP", separatePool: false, reserves: 1, baseGp: 100, minEp: 0, offspecPercent: 50,
  standings: ROSTER.slice(0, 12).map(([name], i) => ({ character: name, ep: 1840 - i * 97, gp: 210 + i * 31 })), accounts: {},
  roster: ROSTER.slice(0, 12).map(([name], i) => ({ name, member: name.split(" ")[0], role: i === 1 || i === 8 ? "TANK" : [0, 2, 5].includes(i) ? "HEALER" : "DPS", spot: i < 10 ? "main" : "bench", backup: false })) };
// More invented names for a full 40-player list: they are in no roster above, as pugs and alts are not.
const GUESTS = [["Selwyn Duskmere", "WARLOCK"], ["Ondine Rivecour", "PRIEST"], ["Kargath Stonejaw", "WARRIOR"], ["Liora Dawnstrider", "PALADIN"], ["Tamsin Reedfoot", "DRUID"], ["Bram Coalbeard", "HUNTER"],
  ["Yvette Clairbois", "MAGE"], ["Zek Rustknife", "ROGUE"], ["Aurele Montclair", "MAGE"], ["Hilda Frostbraid", "SHAMAN"], ["Corvin Ashgrove", "WARLOCK"], ["Maelle Fontaine", "PRIEST"], ["Drogan Redmaw", "WARRIOR"], ["Fenn Quickarrow", "HUNTER"]];
const RAIDERS = [...ROSTER, ...GUESTS];
// role: T, H, M (melee) or R (ranged); status S, M or W; late: said they will be late.
const signup = (i, role, status, ago, late) => ({ name: RAIDERS[i][0], role: role === "M" || role === "R" ? "D" : role, class: RAIDERS[i][1], status, at: NOW - ago * 3600,
  ...(role === "M" || role === "R" ? { kind: role } : {}), ...(late ? { late: true } : {}) });
const all = (role, list, late = []) => list.map((i, k) => signup(i, role, "S", 40 - k, late.includes(i)));
// A core's own raid: only the core gets it (GuildedCoreRaids).
const coreRaids = [
  { id: "r1", title: "Chillhowl 10", startsAt: iso(1, -4.5), at: iso(1, -4.5), endAt: iso(1, -0.5), core: "Pull Before Ready", note: "Flasks please", seats: { t: 2, h: 3, d: 5, m: 2, r: 3 },
    signups: [signup(1, "T", "S", 40), signup(8, "T", "S", 39), signup(0, "H", "S", 38), signup(2, "H", "S", 30), signup(5, "H", "M", 22), signup(6, "M", "S", 21), signup(4, "R", "S", 20), signup(7, "R", "S", 12, true), signup(9, "R", "S", 9), signup(12, "R", "W", 3)],
    out: [ROSTER[10][0]], silent: [ROSTER[3][0], ROSTER[11][0]] },
];
const raids = [
  { id: "r2", title: "Onyxia's Lair", startsAt: iso(3, -4.5), at: iso(3, -4.5), endAt: iso(3, -1), core: "", note: "", seats: { t: 4, h: 10, d: 26, m: 12, r: 14 }, open: true, loot: "MS_OS", lead: ROSTER[1][0],
    signups: [...all("T", [1, 8, 26, 36]), ...all("H", [0, 2, 5, 15, 25, 27, 28, 35, 33]), ...all("M", [6, 10, 13, 16, 17, 18, 31, 14, 3], [13]), ...all("R", [4, 7, 9, 11, 12, 19, 20, 21, 24, 29, 30, 32, 34, 37], [29]), signup(22, "R", "W", 2), signup(23, "M", "M", 1)] },
  { id: "r3", title: "Molten Core", startsAt: iso(6, -4.5), at: iso(6, -4.5), core: "", note: "", seats: { t: 4, h: 10, d: 26 }, open: true, loot: "SOFT_RES", signups: [] },
  { id: "r4", title: "Hyjal Summit", startsAt: iso(8, -4.5), at: iso(8, -4.5), core: "", note: "", signups: [signup(1, "T", "S", 2), signup(3, "D", "S", 1), signup(9, "R", "S", 1)] },
];
// The next raid's flasks and food: made-up prices and promises.
const supply = (id, kind, name, need, price, bank, mine, others, crafters) => ({ id, kind, name, need, price, last: price, bank, mine, others: others.map(([i, quantity]) => ({ name: ROSTER[i][0], quantity })),
  offered: mine + others.reduce((sum, [, quantity]) => sum + quantity, 0), crafters: crafters.map((i) => ROSTER[i][0]) });
const raidSupplies = { id: "r1", title: "Chillhowl 10", at: iso(1, -4.5), raiders: 9, pricesAt: NOW - 2400, house: "US · PvP · Horde", items: [
  supply(13510, "flask", "Flask of the Titans", 4, 1_850_000, 2, 1, [[1, 3]], [13, 5]),
  supply(13512, "flask", "Flask of Supreme Power", 3, 1_625_000, 1, 0, [[4, 1]], [13]),
  supply(13511, "flask", "Flask of Distilled Wisdom", 2, 1_240_000, 0, 0, [], []),
  supply(20452, "food", "Smoked Desert Dumplings", 20, 2350, 12, 0, [[3, 10], [6, 5]], [17]),
  supply(18254, "food", "Runn Tum Tuber Surprise", 15, 1800, 0, 0, [], [17, 9]) ] };
const groupMember = (i, role, waiting = false) => ({ name: ROSTER[i][0], role, class: ROSTER[i][1], level: ROSTER[i][2], waiting });
const groups = [
  { id: "g1", kind: "DUNGEON", activity: "", title: "Blackrock Depths - 20:00", dungeon: "Blackrock Depths", minLevel: 52, maxLevel: 60, size: 5, status: "OPEN", leader: ROSTER[2][0], at: iso(0, -0.5), needs: ["TANK", "DPS"],
    members: [groupMember(2, "H"), groupMember(6, "D"), groupMember(11, "D")] },
  { id: "g2", kind: "DUNGEON", activity: "", title: "Stratholme: Main Gate", dungeon: "Stratholme: Main Gate", minLevel: 58, maxLevel: 60, size: 5, status: "OPEN", leader: ROSTER[0][0], at: iso(0, -1), needs: ["DPS"],
    members: [groupMember(1, "T"), groupMember(0, "H"), groupMember(4, "D"), groupMember(7, "D"), groupMember(9, "D", true)] },
  { id: "g3", kind: "PVP", activity: "battleground", title: "Warsong Gulch", dungeon: "", minLevel: 60, maxLevel: 60, size: 10, status: "STARTED", leader: ROSTER[8][0], at: iso(0, -2), needs: ["TANK", "HEALER", "DPS"], members: [groupMember(8, "T")] },
  { id: "g4", kind: "DUNGEON", activity: "", title: "Scholomance", dungeon: "Scholomance", minLevel: 58, maxLevel: 60, size: 5, status: "OPEN", leader: ROSTER[5][0], at: iso(0, -3), needs: ["TANK", "HEALER", "DPS"], members: [groupMember(5, "D")] },
];
const grade = (i, g, b, d) => ({ n: ROSTER[i][0], c: ROSTER[i][1], g, b, d });
const roleBoards = { tank: [grade(1, 91.4, 98, 9), grade(8, 84.2, 93, 7), grade(10, 71.9, 80, 4)], healer: [grade(2, 93.1, 99, 10), grade(0, 88.6, 95, 8), grade(5, 79.3, 90, 6), grade(15, 62.4, 71, 3)],
  dps: [grade(4, 94.8, 99, 11), grade(7, 90.2, 97, 9), grade(6, 87.7, 96, 10), grade(9, 83.1, 91, 8), grade(3, 78.5, 88, 6), grade(11, 70.6, 82, 5), grade(12, 61.2, 74, 3)] };

export function worldLua() {
  const standings = ROSTER.slice(0, 18).map(([character], i) => ({ character, ep: 1840 - i * 83, gp: 210 + i * 27 }));
  return standingsToLua({ updatedAt: iso(0, -1.4), baseGp: 100, standings, dungeonBoard: board, raids, coreRaids, groups, roleBoards, raidSupplies,
    loot: { default: "EPGP", coreOnly: false, minimumBid: 10, values: [], cores: [core] } });
}
export const rosterLua = `NOW = ${NOW}\nROSTER = { ${ROSTER.map(([n, c, l, o], i) => `{ ${JSON.stringify(n)}, "${c}", ${l}, ${o === 1}, ${i < 3 ? 1 : i < 6 ? 2 : i < 14 ? 3 : 4} }`).join(", ")} }`;
