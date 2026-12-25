// The Daily Dungeon Run's art (docs/plans/DAILY_DUNGEON_RUN.md, section 7): original sprites drawn as SVG layers in code and
// rendered by sharp into one texture atlas, plus the floor tiles, the card icons and the portraits. Painted sprites can
// replace any of them later under the same names.
//
// Run from the repo root after a change: node mobile/scripts/gen-play-art.mjs
// Writes mobile/assets/play/atlas.png, mobile/assets/play/floor-<arena>.png, mobile/assets/play/icons/*.png,
// mobile/assets/play/portraits/*.png and mobile/src/play/atlas.ts (the rectangles).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { campaignArt } from "./play-art-campaign.mjs";
const require = createRequire(import.meta.url);
const sharp = require("sharp");
const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, "..", "assets", "play");
const SRC = join(here, "..", "src", "play", "atlas.ts");

/** Atlas pixels per engine unit. */
const PX = 2.5;
const INK = "#160f0c";

// ---------- helpers ----------

let gid = 0;
const uid = (p) => `${p}${++gid}`;
/** A vertical linear gradient: returns [defs, url]. */
function lin(stops, x1 = 0, y1 = 0, x2 = 0, y2 = 1) {
  const id = uid("g");
  const s = stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("");
  return [`<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${s}</linearGradient>`, `url(#${id})`];
}
function rad(stops, cx = 0.5, cy = 0.5, r = 0.5, fx = cx, fy = cy) {
  const id = uid("r");
  const s = stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("");
  return [`<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}" fx="${fx}" fy="${fy}">${s}</radialGradient>`, `url(#${id})`];
}
const svg = (w, h, defs, body, vb = "0 0 100 100") =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${vb}"><defs>${defs}</defs>${body}</svg>`;
const ol = (w = 2.6) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
// Painted sprites (assets/play/painted/<kind>-<id>.png, transparent, facing right): when one exists it replaces the drawn
// sprite under the same names. One picture makes every frame: a step is a small squash and tilt around the feet.
const PAINTED_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "play", "painted");
const paintedCache = new Map();
function paintedFrame(kind, id, f, frames) {
  const file = join(PAINTED_DIR, `${kind}-${id}.png`);
  if (!paintedCache.has(file)) paintedCache.set(file, existsSync(file) ? readFileSync(file).toString("base64") : null);
  const b64 = paintedCache.get(file);
  if (!b64) return null;
  const step = frames === 4 ? [[1, 1, 0], [1.03, 0.96, -2], [1, 1.01, 0], [1.03, 0.96, 2]][f] : [[1, 1, 0], [1.04, 0.95, -3]][f];
  const [sx, sy, rot] = step;
  return ["", `<g transform="translate(50 97) rotate(${rot}) scale(${sx} ${sy}) translate(-50 -97)"><image href="data:image/png;base64,${b64}" x="4" y="5" width="92" height="92" preserveAspectRatio="xMidYMax meet"/></g>`];
}
/** A monster's walk frame: frame 1 is its own painted step (m-<id>-walk.png) when there is one, else the still squashed. */
function monsterFrame(id, f) {
  return (f === 1 && existsSync(join(PAINTED_DIR, `m-${id}-walk.png`)) ? paintedFrame("m", `${id}-walk`, 0, 2) : null) ?? paintedFrame("m", id, f, 2);
}
/** A painted still (assets/play/painted/<name>.png) filling a 100 x (100*aspect) box, feet on the bottom edge; null when missing. */
function paintedStill(name, aspect = 1, shadow = false) {
  const file = join(PAINTED_DIR, `${name}.png`);
  if (!paintedCache.has(file)) paintedCache.set(file, existsSync(file) ? readFileSync(file).toString("base64") : null);
  const b64 = paintedCache.get(file);
  if (!b64) return null;
  const h = 100 * aspect;
  const sh = shadow ? `<ellipse cx="50" cy="${h - 22}" rx="42" ry="14" fill="#000" opacity="0.4"/>` : "";
  return ["", `${sh}<image href="data:image/png;base64,${b64}" x="2" y="2" width="96" height="${h - 4}" preserveAspectRatio="xMidYMax meet"/>`];
}
/** A painted tile (floor or wall) when one exists: resized to size x size, already seamless, saved as JPEG. */
async function paintedTile(name, size, out) {
  const file = join(PAINTED_DIR, `${name}.png`);
  if (!existsSync(file)) return false;
  await sharp(file).resize(size, size).jpeg({ quality: 84, mozjpeg: true }).toFile(out);
  return true;
}
/** The raids fought on their own painted ground; their pillars and graves sit on the raid sheet. */
const RAID_GROUNDS = ["sunken_court", "roost", "hollow_crown"];
const flipX = (body, on) => (on ? `<g transform="translate(100 0) scale(-1 1)">${body}</g>` : body);
/** Little eye: white with a pupil, or a glowing slit. */
const eye = (x, y, r, glow) =>
  glow ? `<circle cx="${x}" cy="${y}" r="${r * 1.9}" fill="${glow}" opacity="0.35"/><circle cx="${x}" cy="${y}" r="${r}" fill="${glow}"/><circle cx="${x - r * 0.3}" cy="${y - r * 0.3}" r="${r * 0.4}" fill="#fff" opacity="0.9"/>`
    : `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 1.15}" fill="#fff8e8" ${ol(1.4)}/><circle cx="${x + r * 0.25}" cy="${y + r * 0.1}" r="${r * 0.55}" fill="${INK}"/><circle cx="${x + r * 0.05}" cy="${y - r * 0.2}" r="${r * 0.22}" fill="#fff"/>`;

// ---------- heroes (walk: 4 frames, facing right; the left frames are mirrored) ----------

const step = (f) => [0, 1, 0, -1][f];
const bob = (f) => [0, -1.6, 0, -1.6][f];

function legs(f, color, boot, x = 50, y = 74, gap = 8) {
  const s = step(f) * 5;
  return `<path d="M${x - gap / 2 - 1} ${y - 8} l${-1 + s * 0.3} 9" stroke="${INK}" stroke-width="7.5" stroke-linecap="round"/>
<path d="M${x - gap / 2 - 1} ${y - 8} l${-1 + s * 0.3} 9" stroke="${color}" stroke-width="4.6" stroke-linecap="round"/>
<ellipse cx="${x - gap / 2 - 2 + s * 0.35}" cy="${y + 2.5}" rx="4.6" ry="3" fill="${boot}" ${ol(2)}/>
<path d="M${x + gap / 2 + 1} ${y - 8} l${1 - s * 0.3} 9" stroke="${INK}" stroke-width="7.5" stroke-linecap="round"/>
<path d="M${x + gap / 2 + 1} ${y - 8} l${1 - s * 0.3} 9" stroke="${color}" stroke-width="4.6" stroke-linecap="round"/>
<ellipse cx="${x + gap / 2 + 2 - s * 0.35}" cy="${y + 2.5}" rx="4.6" ry="3" fill="${boot}" ${ol(2)}/>`;
}

function warrior(f) {
  const [d1, steel] = lin([[0, "#eef2f6"], [0.45, "#a7b3c0"], [1, "#56606d"]]);
  const [d2, tabard] = lin([[0, "#d64a3b"], [1, "#7d1d1b"]]);
  const [d3, shield] = rad([[0, "#e7c070"], [0.7, "#a8752d"], [1, "#6b4517"]], 0.4, 0.35, 0.7);
  const b = bob(f);
  const arm = step(f) * 3;
  const body = `${legs(f, "#4a4f5c", "#3a2a1f")}
<g transform="translate(0 ${b})">
<ellipse cx="30" cy="52" rx="13" ry="15" fill="${shield}" ${ol()}/>
<path d="M30 40 v24 M19 52 h22" stroke="#7a2a1e" stroke-width="3"/>
<circle cx="30" cy="52" r="3.4" fill="#f1d58a" ${ol(1.5)}/>
<path d="M36 44 Q50 36 64 44 L66 70 Q50 76 34 70 Z" fill="${steel}" ${ol()}/>
<path d="M41 50 L59 50 L57 72 Q50 75 43 72 Z" fill="${tabard}" ${ol(2)}/>
<path d="M50 52 l3 5 -3 5 -3 -5 z" fill="#f1d58a" opacity="0.95"/>
<path d="M36 62 h30" stroke="#5a3a20" stroke-width="3.6"/><rect x="48" y="59.5" width="5" height="5" rx="1" fill="#e9c46a" ${ol(1.2)}/>
<g transform="rotate(${-18 + arm * 4} 66 52)">
<path d="M64 52 l12 -2" stroke="${INK}" stroke-width="8" stroke-linecap="round"/><path d="M64 52 l12 -2" stroke="#a7b3c0" stroke-width="5" stroke-linecap="round"/>
<path d="M76 50 L95 31" stroke="${INK}" stroke-width="6.5" stroke-linecap="round"/><path d="M76 50 L95 31" stroke="#eef4fa" stroke-width="3.6" stroke-linecap="round"/>
<path d="M72 46 l8 8" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M72 46 l8 8" stroke="#d6a84e" stroke-width="2.6" stroke-linecap="round"/>
</g>
<path d="M33 30 Q50 6 67 30 L67 42 Q50 48 33 42 Z" fill="${steel}" ${ol()}/>
<path d="M50 10 Q60 2 68 8 Q60 10 56 17" fill="#d64a3b" ${ol(2)}/>
<path d="M37 34 h26 v5 h-26 z" fill="${INK}"/><path d="M50 30 v12" stroke="${INK}" stroke-width="2.6"/>
<rect x="53" y="34.8" width="7" height="2.6" rx="1.2" fill="#ffd37a"/>
<path d="M38 22 Q44 15 52 14" stroke="#fff" stroke-width="2.4" opacity="0.7" fill="none" stroke-linecap="round"/>
</g>`;
  return [d1 + d2 + d3, body];
}

function mage(f) {
  const [d1, robe] = lin([[0, "#5b6bd6"], [1, "#242a6e"]]);
  const [d2, hat] = lin([[0, "#6c7be6"], [1, "#2b3283"]]);
  const [d3, orb] = rad([[0, "#fff6c9"], [0.35, "#ffb648"], [0.8, "#e0521e"], [1, "#e0521e", 0]]);
  const b = bob(f);
  const sway = step(f) * 2.5;
  const body = `${legs(f, "#2a2550", "#3b2a1c", 50, 76, 7)}
<g transform="translate(0 ${b})">
<path d="M71 26 L66 82" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M71 26 L66 82" stroke="#8a5a32" stroke-width="3.4" stroke-linecap="round"/>
<circle cx="72" cy="22" r="12" fill="${orb}"/><circle cx="72" cy="22" r="5.2" fill="#fff3c4" ${ol(1.6)}/>
<path d="M34 44 Q50 36 66 44 L${70 + sway} 76 Q50 82 ${30 + sway} 76 Z" fill="${robe}" ${ol()}/>
<path d="M50 42 L50 78" stroke="#c9a24c" stroke-width="2.4"/><path d="M${32 + sway} 74 Q50 79 ${68 + sway} 74" stroke="#c9a24c" stroke-width="2.4" fill="none"/>
<path d="M62 50 Q70 55 69 62" stroke="${INK}" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M62 50 Q70 55 69 62" stroke="#3f4bb0" stroke-width="4.4" fill="none" stroke-linecap="round"/>
<circle cx="69" cy="62" r="3.6" fill="#f1c9a3" ${ol(1.6)}/>
<circle cx="50" cy="35" r="11.5" fill="#f1c9a3" ${ol()}/>
<path d="M39 38 Q50 52 61 38 Q58 48 50 50 Q42 48 39 38 Z" fill="#e8e4dc" ${ol(1.8)}/>
${eye(46, 33, 2.1)}${eye(55, 33, 2.1)}
<path d="M28 30 Q50 22 72 30 Q66 34 50 33 Q34 34 28 30 Z" fill="${hat}" ${ol()}/>
<path d="M36 30 Q46 -2 70 0 Q58 8 62 30 Z" fill="${hat}" ${ol()}/>
<path d="M38 28 Q50 24 62 28" stroke="#c9a24c" stroke-width="2.6" fill="none"/>
<circle cx="56" cy="14" r="2" fill="#ffd37a"/><circle cx="48" cy="20" r="1.4" fill="#ffd37a"/>
</g>`;
  return [d1 + d2 + d3, body];
}

function rogue(f) {
  const [d1, cloak] = lin([[0, "#3f6b4b"], [1, "#1b3424"]]);
  const [d2, leather] = lin([[0, "#7b5638"], [1, "#3e2717"]]);
  const b = bob(f);
  const k = step(f) * 3;
  const body = `${legs(f, "#2e2a24", "#1f1a15", 50, 75, 8)}
<g transform="translate(0 ${b})">
<path d="M32 40 Q50 32 68 40 L${74 - k} 70 Q50 64 ${26 - k} 70 Z" fill="${cloak}" ${ol()}/>
<path d="M38 46 Q50 40 62 46 L61 70 Q50 74 39 70 Z" fill="${leather}" ${ol()}/>
<path d="M39 56 L61 52" stroke="#2a1a10" stroke-width="3.4"/><circle cx="56" cy="53" r="2.2" fill="#c9a24c"/>
<g transform="rotate(${20 + k * 3} 64 56)"><path d="M62 56 l10 2" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M62 56 l10 2" stroke="#7b5638" stroke-width="4.2" stroke-linecap="round"/>
<path d="M73 58 L88 52" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M73 58 L88 52" stroke="#dfe7ef" stroke-width="2.6" stroke-linecap="round"/></g>
<g transform="rotate(${-20 - k * 3} 36 56)"><path d="M38 56 l-10 2" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M38 56 l-10 2" stroke="#7b5638" stroke-width="4.2" stroke-linecap="round"/>
<path d="M27 58 L13 52" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M27 58 L13 52" stroke="#dfe7ef" stroke-width="2.6" stroke-linecap="round"/></g>
<path d="M33 36 Q34 12 50 10 Q66 12 67 36 Q60 44 50 44 Q40 44 33 36 Z" fill="${cloak}" ${ol()}/>
<path d="M39 32 Q50 22 61 32 Q58 40 50 40 Q42 40 39 32 Z" fill="#100c0a"/>
${eye(45.5, 32, 1.6, "#ffe08a")}${eye(54.5, 32, 1.6, "#ffe08a")}
<path d="M37 40 Q50 48 63 40 L62 45 Q50 52 38 45 Z" fill="#7d2a24" ${ol(1.8)}/>
<path d="M40 18 Q46 13 53 12.5" stroke="#9fd0a8" stroke-width="2" opacity="0.6" fill="none" stroke-linecap="round"/>
</g>`;
  return [d1 + d2, body];
}

function paladin(f) {
  const [d1, plate] = lin([[0, "#fbf3dc"], [0.45, "#d9c58f"], [1, "#8a7340"]]);
  const [d2, tabard] = lin([[0, "#f2f4ff"], [1, "#9aa6d8"]]);
  const [d3, sun] = rad([[0, "#fff8cf"], [0.6, "#ffcf4a"], [1, "#d08a1a"]], 0.45, 0.4, 0.7);
  const b = bob(f);
  const arm = step(f) * 3;
  const body = `${legs(f, "#8a7340", "#4a3820")}
<g transform="translate(0 ${b})">
<circle cx="29" cy="53" r="14" fill="#2c3a7a" ${ol()}/><circle cx="29" cy="53" r="8" fill="${sun}" ${ol(1.4)}/>
<path d="M29 41 v4 M29 61 v4 M17 53 h4 M37 53 h4" stroke="#ffd96a" stroke-width="2.4" stroke-linecap="round"/>
<path d="M35 44 Q50 35 65 44 L67 70 Q50 77 33 70 Z" fill="${plate}" ${ol()}/>
<path d="M42 48 L58 48 L56 73 Q50 76 44 73 Z" fill="${tabard}" ${ol(2)}/>
<circle cx="50" cy="58" r="4.2" fill="${sun}" ${ol(1.2)}/>
<path d="M33 46 Q27 42 30 36 Q38 36 40 43 Z M67 46 Q73 42 70 36 Q62 36 60 43 Z" fill="${plate}" ${ol(2)}/>
<g transform="rotate(${-22 + arm * 4} 66 54)">
<path d="M64 54 l10 -2" stroke="${INK}" stroke-width="8" stroke-linecap="round"/><path d="M64 54 l10 -2" stroke="#d9c58f" stroke-width="5" stroke-linecap="round"/>
<path d="M74 52 L88 34" stroke="${INK}" stroke-width="5.5" stroke-linecap="round"/><path d="M74 52 L88 34" stroke="#8a5a32" stroke-width="3" stroke-linecap="round"/>
<rect x="80" y="22" width="16" height="12" rx="2.5" transform="rotate(38 88 28)" fill="${plate}" ${ol(2.2)}/>
</g>
<path d="M36 32 Q50 12 64 32 L64 42 Q50 47 36 42 Z" fill="${plate}" ${ol()}/>
<path d="M39 34 h22 v4 h-22 z" fill="${INK}"/>
<path d="M50 14 L52 6 L50 2 L48 6 Z" fill="#ffd96a" ${ol(1.4)}/>
<path d="M40 24 Q45 18 52 17" stroke="#fff" stroke-width="2.4" opacity="0.75" fill="none" stroke-linecap="round"/>
</g>`;
  return [d1 + d2 + d3, body];
}

function hunter(f) {
  const [d1, leather] = lin([[0, "#9a7a4a"], [1, "#4c3418"]]);
  const [d2, cloak] = lin([[0, "#6f8a3c"], [1, "#2e3e18"]]);
  const b = bob(f);
  const k = step(f) * 2;
  const body = `${legs(f, "#3e3020", "#2a1e12", 50, 75, 8)}
<g transform="translate(0 ${b})">
<path d="M33 42 Q50 34 67 42 L${72 - k} 72 Q50 66 ${28 - k} 72 Z" fill="${cloak}" ${ol()}/>
<path d="M30 30 L24 62" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M30 30 L24 62" stroke="#7a4a22" stroke-width="4.4" stroke-linecap="round"/>
<path d="M27 30 l-3 -8 M31 30 l1 -9 M29 30 l-1 -9" stroke="#d6d0c0" stroke-width="2" stroke-linecap="round"/>
<path d="M39 46 Q50 40 61 46 L60 70 Q50 74 40 70 Z" fill="${leather}" ${ol()}/>
<path d="M40 58 L60 54" stroke="#2a1a10" stroke-width="3.2"/><circle cx="51" cy="56" r="2.2" fill="#c9a24c"/>
<path d="M58 30 Q86 50 58 74" stroke="${INK}" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M58 30 Q86 50 58 74" stroke="#8a5a2a" stroke-width="3.4" fill="none" stroke-linecap="round"/>
<path d="M58 30 L58 74" stroke="#e8e0cc" stroke-width="1.2"/>
<path d="M60 52 l12 -1" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M60 52 l12 -1" stroke="#9a7a4a" stroke-width="4" stroke-linecap="round"/>
<circle cx="50" cy="34" r="11" fill="#e8b88f" ${ol()}/>
${eye(46, 33, 2)}${eye(54.5, 33, 2)}
<path d="M42 40 Q50 45 58 40" stroke="#6a3a1a" stroke-width="2" fill="none" stroke-linecap="round"/>
<path d="M36 30 Q38 16 52 16 Q66 18 66 28 Q58 24 50 25 Q42 24 36 30 Z" fill="${cloak}" ${ol()}/>
<path d="M62 20 Q74 8 80 14 Q72 16 66 24" fill="#c94a2a" ${ol(1.6)}/>
</g>`;
  return [d1 + d2, body];
}

function priest(f) {
  const [d1, robe] = lin([[0, "#ffffff"], [0.6, "#dfe0ea"], [1, "#9a9cb4"]]);
  const [d2, halo] = rad([[0, "#fffbe0", 0], [0.65, "#fff2a8", 0.9], [1, "#ffd54a", 0]]);
  const [d3, gem] = rad([[0, "#ffffff"], [0.5, "#bfe6ff"], [1, "#5aa8e8"]]);
  const b = bob(f);
  const sway = step(f) * 2.5;
  const body = `${legs(f, "#9a9cb4", "#5a4a3a", 50, 76, 7)}
<g transform="translate(0 ${b})">
<path d="M70 22 L66 82" stroke="${INK}" stroke-width="5.5" stroke-linecap="round"/><path d="M70 22 L66 82" stroke="#e8d8a8" stroke-width="3" stroke-linecap="round"/>
<path d="M70 12 L77 22 L70 30 L63 22 Z" fill="${gem}" ${ol(1.6)}/><circle cx="70" cy="21" r="12" fill="#bfe6ff" opacity="0.25"/>
<path d="M34 44 Q50 36 66 44 L${70 + sway} 78 Q50 84 ${30 + sway} 78 Z" fill="${robe}" ${ol()}/>
<path d="M50 42 L50 80" stroke="#d6a84e" stroke-width="3"/><path d="M45 50 h10" stroke="#d6a84e" stroke-width="3"/>
<path d="M${32 + sway} 76 Q50 81 ${68 + sway} 76" stroke="#d6a84e" stroke-width="2.4" fill="none"/>
<path d="M62 50 Q69 55 67 62" stroke="${INK}" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M62 50 Q69 55 67 62" stroke="#e8e8f2" stroke-width="4.4" fill="none" stroke-linecap="round"/>
<circle cx="67" cy="62" r="3.4" fill="#f1c9a3" ${ol(1.6)}/>
<ellipse cx="50" cy="16" rx="17" ry="5" fill="none" stroke="${halo}" stroke-width="5"/>
<path d="M36 40 Q35 18 50 17 Q65 18 64 40 Q57 46 50 46 Q43 46 36 40 Z" fill="${robe}" ${ol()}/>
<circle cx="50" cy="35" r="9.5" fill="#f1c9a3" ${ol(1.8)}/>
${eye(46.5, 34, 1.9)}${eye(54, 34, 1.9)}
<path d="M47 40 Q50 42 53 40" stroke="#a05a3a" stroke-width="1.6" fill="none" stroke-linecap="round"/>
</g>`;
  return [d1 + d2 + d3, body];
}

function shaman(f) {
  const [d1, tunic] = lin([[0, "#2f7fc0"], [1, "#163e6a"]]);
  const [d2, fur] = lin([[0, "#e8dcc0"], [1, "#9a8a68"]]);
  const b = bob(f);
  const k = step(f) * 2.5;
  const body = `${legs(f, "#4a3a2a", "#2a2016", 50, 75, 8)}
<g transform="translate(0 ${b})">
<path d="M73 18 L68 82" stroke="${INK}" stroke-width="6.5" stroke-linecap="round"/><path d="M73 18 L68 82" stroke="#6a4a2a" stroke-width="3.8" stroke-linecap="round"/>
<rect x="64" y="10" width="17" height="14" rx="3" fill="#8a5a32" ${ol(2)}/><circle cx="69" cy="16" r="1.8" fill="#ffe08a"/><circle cx="76" cy="16" r="1.8" fill="#ffe08a"/>
<path d="M66 21 h13" stroke="${INK}" stroke-width="1.6"/>
<path d="M82 8 L76 16 L82 16 L77 24" stroke="#9ad0ff" stroke-width="2.6" fill="none" stroke-linejoin="round"/>
<path d="M35 44 Q50 36 65 44 L${68 - k} 74 Q50 80 ${32 - k} 74 Z" fill="${tunic}" ${ol()}/>
<path d="M40 60 L60 60" stroke="#e8c06a" stroke-width="3"/><path d="M45 60 l5 6 5 -6" fill="none" stroke="#e8c06a" stroke-width="2"/>
<path d="M30 46 Q32 36 42 40 Q40 48 34 50 Z M70 46 Q68 36 58 40 Q60 48 66 50 Z" fill="${fur}" ${ol(2)}/>
<path d="M62 52 Q69 56 68 62" stroke="${INK}" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M62 52 Q69 56 68 62" stroke="#2f7fc0" stroke-width="4.4" fill="none" stroke-linecap="round"/>
<circle cx="50" cy="32" r="11.5" fill="#c99a78" ${ol()}/>
${eye(46, 31, 2)}${eye(54.5, 31, 2)}
<path d="M39 36 Q50 54 61 36 Q58 46 50 48 Q42 46 39 36 Z" fill="#6a4a30" ${ol(1.6)}/>
<path d="M44 46 v8 M56 46 v8" stroke="#6a4a30" stroke-width="3" stroke-linecap="round"/><circle cx="44" cy="55" r="1.8" fill="#e8c06a"/><circle cx="56" cy="55" r="1.8" fill="#e8c06a"/>
<path d="M38 26 Q50 14 62 26 Q56 22 50 22 Q44 22 38 26 Z" fill="#6a4a30" ${ol(1.6)}/>
<path d="M40 24 l-4 -10 M60 24 l4 -10" stroke="#e8dcc0" stroke-width="3" stroke-linecap="round"/>
</g>`;
  return [d1 + d2, body];
}

function warlock(f) {
  const [d1, robe] = lin([[0, "#5a3a8a"], [1, "#1e1030"]]);
  const [d2, fire] = rad([[0, "#f0ffe0"], [0.35, "#b0ff5a"], [0.8, "#6a2ab0"], [1, "#6a2ab0", 0]]);
  const b = bob(f);
  const sway = step(f) * 2.5;
  const body = `${legs(f, "#2a1840", "#1a1010", 50, 76, 7)}
<g transform="translate(0 ${b})">
<path d="M34 44 Q50 36 66 44 L${70 + sway} 78 Q50 84 ${30 + sway} 78 Z" fill="${robe}" ${ol()}/>
<path d="M40 50 L60 50 L58 78 Q50 80 42 78 Z" fill="#2a1840" opacity="0.8"/>
<path d="M38 60 h24" stroke="#7a5a9a" stroke-width="3"/><circle cx="50" cy="60" r="3.2" fill="#e8e0d0" ${ol(1.2)}/><path d="M48 59.5 h1 M51 59.5 h1" stroke="${INK}" stroke-width="1"/>
<path d="M62 50 Q70 52 71 60" stroke="${INK}" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M62 50 Q70 52 71 60" stroke="#5a3a8a" stroke-width="4.4" fill="none" stroke-linecap="round"/>
<circle cx="73" cy="58" r="11" fill="${fire}"/><circle cx="73" cy="58" r="4" fill="#efffd8"/>
<path d="M30 46 Q26 38 32 34 L38 42 Z M70 46 Q74 38 68 34 L62 42 Z" fill="#3a2458" ${ol(1.8)}/>
<path d="M34 38 Q33 14 50 12 Q67 14 66 38 Q59 46 50 46 Q41 46 34 38 Z" fill="${robe}" ${ol()}/>
<path d="M38 18 Q30 8 34 2 Q38 10 44 14 Z M62 18 Q70 8 66 2 Q62 10 56 14 Z" fill="#d8ccb8" ${ol(1.6)}/>
<path d="M40 34 Q50 24 60 34 Q57 42 50 42 Q43 42 40 34 Z" fill="#0c0810"/>
${eye(45.5, 34, 1.6, "#b0ff5a")}${eye(54.5, 34, 1.6, "#b0ff5a")}
</g>`;
  return [d1 + d2, body];
}

function druid(f) {
  const [d1, robe] = lin([[0, "#7a5a32"], [1, "#3a2a14"]]);
  const [d2, leaf] = lin([[0, "#8ad05a"], [1, "#3a7a2a"]]);
  const b = bob(f);
  const sway = step(f) * 2.5;
  const body = `${legs(f, "#4a3a20", "#2a2014", 50, 76, 7)}
<g transform="translate(0 ${b})">
<path d="M71 20 Q66 50 67 82" stroke="${INK}" stroke-width="6.5" fill="none" stroke-linecap="round"/><path d="M71 20 Q66 50 67 82" stroke="#7a5230" stroke-width="3.8" fill="none" stroke-linecap="round"/>
<path d="M71 20 Q64 12 70 6 Q76 12 71 20 Z M71 20 Q80 14 84 20 Q76 24 71 20 Z" fill="${leaf}" ${ol(1.4)}/>
<path d="M34 44 Q50 36 66 44 L${70 + sway} 78 Q50 84 ${30 + sway} 78 Z" fill="${robe}" ${ol()}/>
<path d="M36 46 Q50 54 64 46 L62 54 Q50 62 38 54 Z" fill="${leaf}" ${ol(1.8)}/>
<path d="M50 56 L50 80" stroke="#c9a24c" stroke-width="2.4"/>
<path d="M62 52 Q69 56 68 62" stroke="${INK}" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M62 52 Q69 56 68 62" stroke="#7a5a32" stroke-width="4.4" fill="none" stroke-linecap="round"/>
<circle cx="50" cy="33" r="11" fill="#e0b48a" ${ol()}/>
${eye(46, 32, 2)}${eye(54.5, 32, 2)}
<path d="M40 30 Q50 20 60 30 Q56 26 50 26 Q44 26 40 30 Z" fill="#8a5a2a" ${ol(1.6)}/>
<path d="M40 26 L32 14 M34 18 L28 16 M36 20 L32 22 M60 26 L68 14 M66 18 L72 16 M64 20 L68 22" stroke="${INK}" stroke-width="4.6" stroke-linecap="round"/>
<path d="M40 26 L32 14 M34 18 L28 16 M36 20 L32 22 M60 26 L68 14 M66 18 L72 16 M64 20 L68 22" stroke="#d8c8a0" stroke-width="2.4" stroke-linecap="round"/>
</g>`;
  return [d1 + d2, body];
}

// ---------- monsters (2 frames, facing right) ----------

function crypt_rat(f) {
  const [d, fur] = lin([[0, "#9a8f86"], [1, "#4f4640"]]);
  const t = f ? 6 : -6;
  return [d, `<path d="M26 64 Q8 ${62 + t} 6 ${52 + t}" stroke="${INK}" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M26 64 Q8 ${62 + t} 6 ${52 + t}" stroke="#d98f8f" stroke-width="2.6" fill="none" stroke-linecap="round"/>
<ellipse cx="34" cy="${72 - (f ? 1 : 0)}" rx="5" ry="3" fill="#d98f8f" ${ol(1.6)}/><ellipse cx="${58 + (f ? 3 : -2)}" cy="73" rx="5" ry="3" fill="#d98f8f" ${ol(1.6)}/>
<path d="M22 62 Q30 40 56 44 Q76 46 84 60 Q80 70 60 72 Q34 74 22 62 Z" fill="${fur}" ${ol()}/>
<path d="M30 56 Q40 50 52 52" stroke="#c4bab1" stroke-width="2" opacity="0.6" fill="none" stroke-linecap="round"/>
<circle cx="62" cy="44" r="7" fill="#b5a8a0" ${ol(2)}/><circle cx="62" cy="44" r="3.4" fill="#e7a3a3"/>
<path d="M84 60 l6 1" stroke="${INK}" stroke-width="2"/><circle cx="88" cy="60" r="2.6" fill="#e48c8c" ${ol(1.2)}/>
${eye(74, 53, 2.4, "#ff4a3a")}
<path d="M84 62 l10 -3 M84 63 l10 2" stroke="#d8d0c8" stroke-width="1" opacity="0.8"/>`];
}

function cinder_imp(f) {
  const [d, skin] = lin([[0, "#ff8a3d"], [1, "#9c2b16"]]);
  const [d2, glow] = rad([[0, "#ffd27a", 0.7], [1, "#ff6a1a", 0]]);
  const w = f ? -10 : 0;
  return [d + d2, `<circle cx="50" cy="50" r="40" fill="${glow}"/>
<path d="M36 46 Q14 ${30 + w} 10 ${50 + w} Q24 52 36 56 Z" fill="#5a1a12" ${ol()}/><path d="M64 46 Q86 ${30 + w} 90 ${50 + w} Q76 52 64 56 Z" fill="#5a1a12" ${ol()}/>
<path d="M38 52 Q50 40 62 52 L60 70 Q50 76 40 70 Z" fill="${skin}" ${ol()}/>
<path d="M62 64 Q76 70 80 60 l4 -2 -2 5" stroke="${INK}" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M62 64 Q76 70 80 60" stroke="#c94a24" stroke-width="2" fill="none"/>
<circle cx="50" cy="40" r="13" fill="${skin}" ${ol()}/>
<path d="M40 31 Q36 18 30 16 Q38 26 42 32 Z M60 31 Q64 18 70 16 Q62 26 58 32 Z" fill="#2a1410" ${ol(1.6)}/>
${eye(45, 40, 2.6, "#fff3a0")}${eye(56, 40, 2.6, "#fff3a0")}
<path d="M44 48 Q50 52 56 48" stroke="${INK}" stroke-width="2" fill="none"/>
<circle cx="${40 + f * 20}" cy="20" r="1.8" fill="#ffcf70"/><circle cx="${62 - f * 10}" cy="14" r="1.2" fill="#ffcf70"/>`];
}

function bog_lurker(f) {
  const [d, slime] = lin([[0, "#7fae5a"], [1, "#2f4f2a"]]);
  const s = f ? 3 : 0;
  return [d, `<path d="M16 ${72 - s} Q14 ${40 - s} 50 ${32 - s} Q86 ${40 - s} 84 ${72 - s} Q66 82 50 80 Q34 82 16 ${72 - s} Z" fill="${slime}" ${ol()}/>
<path d="M24 ${60 - s} Q30 ${46 - s} 44 ${42 - s}" stroke="#c4e39a" stroke-width="3" opacity="0.6" fill="none" stroke-linecap="round"/>
<path d="M22 70 Q30 64 34 72 M66 72 Q70 64 78 70" stroke="#5e8a3e" stroke-width="3" fill="none"/>
<circle cx="38" cy="${48 - s}" r="8" fill="#d8e8b0" ${ol(2)}/><circle cx="62" cy="${48 - s}" r="8" fill="#d8e8b0" ${ol(2)}/>
<circle cx="${40}" cy="${49 - s}" r="3.6" fill="${INK}"/><circle cx="${64}" cy="${49 - s}" r="3.6" fill="${INK}"/>
<path d="M36 ${64 - s} Q50 ${72 - s} 64 ${64 - s}" stroke="${INK}" stroke-width="2.6" fill="none"/>
<path d="M30 30 q4 -6 8 0 M58 26 q4 -6 8 0" stroke="#3d6a32" stroke-width="3" fill="none"/>
<circle cx="72" cy="${36 - s}" r="3" fill="#a7d07a" ${ol(1.2)}/>`];
}

function skeletonBase(f, extra) {
  const k = f ? 2 : -2;
  return `<path d="M44 66 l${-3 + k} 14 M56 66 l${3 - k} 14" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M44 66 l${-3 + k} 14 M56 66 l${3 - k} 14" stroke="#e8e0cc" stroke-width="3.2" stroke-linecap="round"/>
<path d="M40 44 Q50 40 60 44 L58 64 Q50 68 42 64 Z" fill="#2a2420" ${ol()}/>
<path d="M43 48 h14 M43 53 h14 M44 58 h12" stroke="#e8e0cc" stroke-width="2.6" stroke-linecap="round"/><path d="M50 44 v22" stroke="#e8e0cc" stroke-width="2.4"/>
${extra}
<path d="M38 30 Q38 16 50 16 Q62 16 62 30 Q62 38 56 40 L44 40 Q38 38 38 30 Z" fill="#efe6d0" ${ol()}/>
<path d="M44 40 v4 M48 40 v4 M52 40 v4 M56 40 v4" stroke="${INK}" stroke-width="1.6"/>
${eye(45, 30, 2.6, "#7dfcff")}${eye(55, 30, 2.6, "#7dfcff")}`;
}

function bone_archer(f) {
  const draw = f ? 4 : 0;
  return ["", skeletonBase(f, `<path d="M70 26 Q84 50 70 74" stroke="${INK}" stroke-width="5.6" fill="none" stroke-linecap="round"/><path d="M70 26 Q84 50 70 74" stroke="#8a5a32" stroke-width="3" fill="none" stroke-linecap="round"/>
<path d="M70 26 L${64 - draw} 50 L70 74" stroke="#e8e0cc" stroke-width="1" fill="none"/>
<path d="M58 50 L${64 - draw} 50" stroke="#e8e0cc" stroke-width="3" stroke-linecap="round"/><path d="M${60 - draw} 50 L88 50" stroke="#c9a24c" stroke-width="1.8"/><path d="M88 50 l-4 -3 v6 z" fill="#dfe7ef" ${ol(1)}/>`)];
}

function grave_hound(f) {
  const [d, fur] = lin([[0, "#4d4a5a"], [1, "#1e1b26"]]);
  const k = f ? 5 : -5;
  return [d, `<path d="M30 62 l${-4 + k} 16 M40 64 l${2 - k} 14 M62 64 l${-2 + k} 14 M72 62 l${4 - k} 14" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
<path d="M30 62 l${-4 + k} 16 M40 64 l${2 - k} 14 M62 64 l${-2 + k} 14 M72 62 l${4 - k} 14" stroke="#3a3646" stroke-width="3.2" stroke-linecap="round"/>
<path d="M20 52 Q10 ${44 + k} 8 ${36 + k}" stroke="${INK}" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M20 52 Q10 ${44 + k} 8 ${36 + k}" stroke="#3a3646" stroke-width="2.6" fill="none" stroke-linecap="round"/>
<path d="M18 52 Q24 40 46 42 Q66 40 76 48 L74 64 Q50 70 24 66 Z" fill="${fur}" ${ol()}/>
<path d="M28 46 l4 -6 4 6 4 -7 4 7 4 -6 4 6" stroke="#5f5a70" stroke-width="2" fill="none"/>
<path d="M68 48 Q76 34 88 38 Q96 44 92 52 Q86 58 74 58 Z" fill="${fur}" ${ol()}/>
<path d="M74 40 l-2 -10 6 6 M82 37 l2 -9 3 8" fill="#2a2633" ${ol(1.6)}/>
${eye(84, 44, 2.4, "#7dff9a")}
<path d="M86 54 l2 3 2 -3 2 3" stroke="#e8e0cc" stroke-width="1.6" fill="none"/>`];
}

function ash_cultist(f) {
  const [d, robe] = lin([[0, "#6d6a66"], [1, "#2c2a28"]]);
  const [d2, ember] = rad([[0, "#fff0b0"], [0.5, "#ff8a2a"], [1, "#ff5a1a", 0]]);
  const s = f ? 3 : -3;
  return [d + d2, `<path d="M32 42 Q50 32 68 42 L${74 + s} 80 Q50 86 ${26 + s} 80 Z" fill="${robe}" ${ol()}/>
<path d="M${30 + s} 76 l4 -5 4 5 4 -5 4 5 4 -5 4 5 4 -5 4 5 4 -5 4 5" stroke="#1b1a18" stroke-width="1.8" fill="none"/>
<path d="M50 44 v34" stroke="#8a2a1e" stroke-width="3"/>
<circle cx="${70}" cy="${54 - s}" r="${9 + f * 2}" fill="${ember}"/><circle cx="70" cy="${54 - s}" r="3" fill="#fff3c4"/>
<circle cx="${30}" cy="${56 + s}" r="${8 + (1 - f) * 2}" fill="${ember}"/>
<path d="M34 34 Q36 12 50 12 Q64 12 66 34 Q60 44 50 44 Q40 44 34 34 Z" fill="${robe}" ${ol()}/>
<path d="M40 30 Q50 20 60 30 Q57 40 50 40 Q43 40 40 30 Z" fill="#0e0c0b"/>
${eye(46, 31, 1.6, "#ff9a3a")}${eye(54, 31, 1.6, "#ff9a3a")}`];
}

function rust_golem(f) {
  const [d, rust] = lin([[0, "#c87a3c"], [0.6, "#8a4a22"], [1, "#4a2412"]]);
  const s = f ? 2 : -2;
  return [d, `<path d="M36 70 v14 M64 70 v14" stroke="${INK}" stroke-width="13" stroke-linecap="round"/><path d="M36 70 v14 M64 70 v14" stroke="#7a4220" stroke-width="9" stroke-linecap="round"/>
<path d="M26 34 Q50 22 74 34 L78 66 Q50 78 22 66 Z" fill="${rust}" ${ol()}/>
<rect x="${8 + s}" y="38" width="16" height="30" rx="6" fill="${rust}" ${ol()}/><rect x="${76 - s}" y="38" width="16" height="30" rx="6" fill="${rust}" ${ol()}/>
<circle cx="${16 + s}" cy="72" r="8" fill="#6a3a1c" ${ol()}/><circle cx="${84 - s}" cy="72" r="8" fill="#6a3a1c" ${ol()}/>
<path d="M30 46 h40 M34 58 h32" stroke="#4a2412" stroke-width="2"/>
<circle cx="32" cy="40" r="1.8" fill="#e0a060"/><circle cx="68" cy="40" r="1.8" fill="#e0a060"/><circle cx="30" cy="62" r="1.8" fill="#e0a060"/><circle cx="70" cy="62" r="1.8" fill="#e0a060"/>
<rect x="38" y="16" width="24" height="18" rx="5" fill="${rust}" ${ol()}/>
<rect x="41" y="22" width="18" height="5" rx="2" fill="#160c08"/>${eye(46, 24.5, 1.8, "#ffd24a")}${eye(54, 24.5, 1.8, "#ffd24a")}
<circle cx="50" cy="52" r="6" fill="#ffb648" opacity="0.85" ${ol(2)}/><circle cx="50" cy="52" r="2.6" fill="#fff3c4"/>
<path d="M60 30 Q66 34 66 42" stroke="#5a8a6a" stroke-width="3" opacity="0.6" fill="none"/>`];
}

function storm_harpy(f) {
  const [d, wing] = lin([[0, "#8a8ef0"], [1, "#3a2f8a"]]);
  const w = f ? 14 : -4;
  return [d, `<path d="M42 48 Q20 ${28 - w} 4 ${36 - w} Q14 48 10 58 Q26 56 42 58 Z" fill="${wing}" ${ol()}/>
<path d="M58 48 Q80 ${28 - w} 96 ${36 - w} Q86 48 90 58 Q74 56 58 58 Z" fill="${wing}" ${ol()}/>
<path d="M14 44 l8 4 M20 38 l8 6 M86 44 l-8 4 M80 38 l-8 6" stroke="#c9ccff" stroke-width="1.6" opacity="0.8"/>
<path d="M40 46 Q50 38 60 46 L58 66 Q50 72 42 66 Z" fill="#b8a6d8" ${ol()}/>
<path d="M44 66 l-2 10 4 -3 M56 66 l2 10 -4 -3" stroke="#f0c850" stroke-width="2.6" fill="none" stroke-linejoin="round"/>
<circle cx="50" cy="36" r="10" fill="#d9c7ec" ${ol()}/>
<path d="M40 34 Q40 20 54 22 Q64 24 62 36 Q58 28 50 28 Q44 28 40 34 Z" fill="#4b3fa8" ${ol(1.8)}/>
${eye(46, 37, 1.8, "#bff4ff")}${eye(54, 37, 1.8, "#bff4ff")}
<path d="M58 14 l-6 8 h5 l-5 8" stroke="#fff6a0" stroke-width="2.2" fill="none" stroke-linejoin="round" opacity="${f ? 1 : 0.3}"/>`];
}

function barrow_knight(f) {
  const [d, plate] = lin([[0, "#5b6470"], [1, "#1f242c"]]);
  const s = f ? 3 : -3;
  return [d, `<path d="M42 66 l${-2 + s} 14 M58 66 l${2 - s} 14" stroke="${INK}" stroke-width="9" stroke-linecap="round"/><path d="M42 66 l${-2 + s} 14 M58 66 l${2 - s} 14" stroke="#3a414c" stroke-width="5.6" stroke-linecap="round"/>
<path d="M30 40 Q50 32 70 40 L68 68 Q50 74 32 68 Z" fill="${plate}" ${ol()}/>
<path d="M36 40 Q50 50 64 40" stroke="#7fd9c8" stroke-width="1.6" opacity="0.5" fill="none"/>
<path d="M22 36 h16 v20 Q30 66 22 56 Z" fill="#2b2f36" ${ol()}/><path d="M30 40 v18" stroke="#6a4a8a" stroke-width="2.4"/>
<path d="M72 64 L86 18" stroke="${INK}" stroke-width="6.5" stroke-linecap="round"/><path d="M72 64 L86 18" stroke="#9fb0c0" stroke-width="3.4" stroke-linecap="round"/>
<path d="M66 54 l14 4" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><path d="M66 54 l14 4" stroke="#6a5a3a" stroke-width="2" stroke-linecap="round"/>
<path d="M36 34 Q36 12 50 12 Q64 12 64 34 Q58 40 50 40 Q42 40 36 34 Z" fill="${plate}" ${ol()}/>
<path d="M40 25 h20 v4 h-20 z" fill="#05070a"/>${eye(45, 27, 1.6, "#6dffe1")}${eye(55, 27, 1.6, "#6dffe1")}
<path d="M50 12 v-6" stroke="${INK}" stroke-width="4"/><path d="M44 6 q6 -4 12 0" stroke="#6a2a2a" stroke-width="3" fill="none"/>`];
}

function ogre_brute(f) {
  const [d, skin] = lin([[0, "#9ab06a"], [1, "#4a5a2e"]]);
  const s = f ? 4 : -4;
  return [d, `<path d="M36 72 v12 M64 72 v12" stroke="${INK}" stroke-width="14" stroke-linecap="round"/><path d="M36 72 v12 M64 72 v12" stroke="#5a4a32" stroke-width="10" stroke-linecap="round"/>
<path d="M20 44 Q50 26 80 44 L82 70 Q50 84 18 70 Z" fill="${skin}" ${ol()}/>
<path d="M26 62 Q50 72 74 62 L74 72 Q50 80 26 72 Z" fill="#6a4a2e" ${ol(2)}/>
<path d="M14 46 Q8 60 16 70" stroke="${INK}" stroke-width="13" stroke-linecap="round" fill="none"/><path d="M14 46 Q8 60 16 70" stroke="#8aa060" stroke-width="9" stroke-linecap="round" fill="none"/>
<g transform="rotate(${-30 + s * 4} 84 56)"><path d="M84 60 L92 20" stroke="${INK}" stroke-width="13" stroke-linecap="round"/><path d="M84 60 L92 20" stroke="#7a5432" stroke-width="9" stroke-linecap="round"/>
<circle cx="92" cy="20" r="2" fill="#cfcfcf"/><circle cx="89" cy="28" r="2" fill="#cfcfcf"/></g>
<circle cx="50" cy="34" r="15" fill="${skin}" ${ol()}/>
<path d="M40 40 l2 -6 2 6 M56 40 l2 -6 2 6" fill="#f0e8d0" ${ol(1.4)}/>
${eye(44, 31, 2.4)}${eye(56, 31, 2.4)}
<path d="M38 26 Q44 22 48 26 M52 26 Q56 22 62 26" stroke="${INK}" stroke-width="2.6" fill="none"/>
<path d="M30 40 Q36 34 40 38" stroke="#c7d89a" stroke-width="2" fill="none" opacity="0.6"/>`];
}

function mire_hag(f) {
  const [d, rag] = lin([[0, "#5c7050"], [1, "#25301f"]]);
  const [d2, brew] = rad([[0, "#e2ff9a"], [0.6, "#7ad04a"], [1, "#3a8a2a", 0]]);
  const s = f ? 3 : 0;
  return [d + d2, `<path d="M28 44 Q50 30 70 44 L76 82 Q50 88 24 82 Z" fill="${rag}" ${ol()}/>
<path d="M26 80 l5 -7 4 7 5 -7 4 7 5 -7 4 7 5 -7 4 7 5 -7 4 7" stroke="#1a2216" stroke-width="2" fill="none"/>
<path d="M76 20 L72 84" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M76 20 L72 84" stroke="#5a3a1e" stroke-width="3.2" stroke-linecap="round"/>
<circle cx="77" cy="${18 - s}" r="${10 + s}" fill="${brew}"/><circle cx="77" cy="${18 - s}" r="4" fill="#c8f08a" ${ol(1.6)}/>
<path d="M34 34 Q36 14 50 14 Q60 14 64 26 Q66 38 58 44 Q48 48 40 44 Q34 40 34 34 Z" fill="#8a9a70" ${ol()}/>
<path d="M30 30 Q40 6 60 10 Q70 14 70 30 Q62 22 50 22 Q38 22 30 30 Z" fill="#3a4030" ${ol(2)}/>
${eye(44, 32, 2, "#d6ff5a")}${eye(55, 32, 2, "#d6ff5a")}
<path d="M50 34 l4 6 -5 0" stroke="${INK}" stroke-width="2" fill="#7a8a60"/>
<path d="M44 42 Q50 45 56 42" stroke="${INK}" stroke-width="1.8" fill="none"/>`];
}

function spiderling(f) {
  const k = f ? 4 : -4;
  const leg = (x, y, dx, dy) => `<path d="M${x} ${y} q${dx / 2} ${dy - 8} ${dx} ${dy}" stroke="${INK}" stroke-width="4.6" fill="none" stroke-linecap="round"/><path d="M${x} ${y} q${dx / 2} ${dy - 8} ${dx} ${dy}" stroke="#4a2a5a" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
  return ["", `${leg(42, 56, -22, 10 + k)}${leg(42, 52, -24, -2 - k)}${leg(44, 50, -18, -14 + k)}${leg(58, 56, 22, 10 - k)}${leg(58, 52, 24, -2 + k)}${leg(56, 50, 18, -14 - k)}
<ellipse cx="50" cy="62" rx="16" ry="13" fill="#2a1a34" ${ol()}/><path d="M44 58 l6 6 6 -6" stroke="#c03a5a" stroke-width="2.4" fill="none"/>
<circle cx="50" cy="46" r="9" fill="#3a2448" ${ol()}/>
${eye(46, 45, 1.6, "#ff5a7a")}${eye(54, 45, 1.6, "#ff5a7a")}<circle cx="50" cy="41" r="1.2" fill="#ff5a7a"/>`];
}

function bat(f) {
  const w = f ? 18 : -6;
  return ["", `<path d="M44 50 Q28 ${34 - w} 8 ${40 - w} Q14 50 12 60 Q22 54 30 60 Q36 54 44 58 Z" fill="#2c2238" ${ol()}/>
<path d="M56 50 Q72 ${34 - w} 92 ${40 - w} Q86 50 88 60 Q78 54 70 60 Q64 54 56 58 Z" fill="#2c2238" ${ol()}/>
<path d="M18 46 Q26 ${44 - w / 2} 36 50 M82 46 Q74 ${44 - w / 2} 64 50" stroke="#5a4a70" stroke-width="1.4" fill="none"/>
<ellipse cx="50" cy="54" rx="9" ry="11" fill="#3e3150" ${ol()}/>
<path d="M43 46 l-2 -9 6 5 M57 46 l2 -9 -6 5" fill="#3e3150" ${ol(1.4)}/>
${eye(46, 52, 1.6, "#ff4a4a")}${eye(54, 52, 1.6, "#ff4a4a")}
<path d="M47 58 l1 3 1 -3 M51 58 l1 3 1 -3" stroke="#fff" stroke-width="1" fill="none"/>`];
}

// ---------- bosses (2 frames, facing right) ----------

function ember_abbot(f) {
  const [d, robe] = lin([[0, "#8a2a1a"], [1, "#2a0c08"]]);
  const [d2, halo] = rad([[0, "#fff0a0", 0.9], [0.4, "#ff9a2a", 0.6], [1, "#ff4a1a", 0]]);
  const [d3, fire] = rad([[0, "#fffbe0"], [0.4, "#ffcf4a"], [0.8, "#ff6a1a"], [1, "#ff3a1a", 0]], 0.5, 0.6, 0.5);
  const s = f ? 2 : -2;
  return [d + d2 + d3, `<circle cx="50" cy="28" r="${24 + s}" fill="${halo}"/>
<path d="M22 40 Q50 24 78 40 L88 88 Q50 98 12 88 Z" fill="${robe}" ${ol(2.2)}/>
<path d="M50 36 v58" stroke="#d6a84e" stroke-width="3"/><path d="M14 86 Q50 96 86 86" stroke="#d6a84e" stroke-width="3" fill="none"/>
<path d="M30 52 h40 M28 66 h44" stroke="#5a1a10" stroke-width="2"/>
<path d="M78 48 Q90 50 88 62" stroke="${INK}" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M78 48 Q90 50 88 62" stroke="#6a1e14" stroke-width="6" fill="none" stroke-linecap="round"/>
<path d="M88 60 l0 ${10 + s}" stroke="#c9a24c" stroke-width="1.6"/>
<circle cx="88" cy="${76 + s}" r="${10 + f * 2}" fill="${fire}"/><path d="M82 ${72 + s} h12 l-2 9 h-8 z" fill="#c9a24c" ${ol(1.6)}/>
<path d="M32 32 Q34 8 50 8 Q66 8 68 32 Q62 44 50 44 Q38 44 32 32 Z" fill="${robe}" ${ol(2.2)}/>
<path d="M38 28 Q50 16 62 28 Q60 38 50 39 Q40 38 38 28 Z" fill="#120604"/>
${eye(45, 29, 2, "#ffcf4a")}${eye(55, 29, 2, "#ffcf4a")}
<path d="M44 36 Q50 40 56 36" stroke="#ff8a3a" stroke-width="1.4" fill="none"/>`];
}

function mother_ysolde(f) {
  const [d, body] = lin([[0, "#4a2a5e"], [1, "#160a20"]]);
  const k = f ? 5 : -5;
  const leg = (x, y, dx, dy, j) => `<path d="M${x} ${y} q${dx * 0.4} ${-14 + j} ${dx} ${dy}" stroke="${INK}" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M${x} ${y} q${dx * 0.4} ${-14 + j} ${dx} ${dy}" stroke="#5a3a70" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  return [d, `${leg(40, 66, -34, 20, k)}${leg(40, 62, -38, 0, -k)}${leg(42, 58, -32, -18, k)}${leg(44, 56, -20, -30, -k)}${leg(60, 66, 34, 20, -k)}${leg(60, 62, 38, 0, k)}${leg(58, 58, 32, -18, -k)}${leg(56, 56, 20, -30, k)}
<ellipse cx="50" cy="74" rx="24" ry="18" fill="${body}" ${ol()}/>
<path d="M38 70 Q50 60 62 70 Q50 84 38 70 Z" fill="#8a1a3a" opacity="0.9"/><path d="M50 62 v20 M42 72 h16" stroke="#e05a7a" stroke-width="1.4" opacity="0.8"/>
<path d="M40 56 Q50 46 60 56 L58 66 Q50 70 42 66 Z" fill="#3a2048" ${ol()}/>
<circle cx="50" cy="40" r="11" fill="#d6c8e0" ${ol()}/>
<path d="M36 44 Q34 18 50 16 Q66 18 64 44 Q60 30 50 30 Q40 30 36 44 Z" fill="#1a0e22" ${ol(2)}/>
<path d="M38 22 Q50 10 62 22" stroke="#e0d0f0" stroke-width="1.6" fill="none" opacity="0.7"/>
${eye(45, 40, 1.6, "#ff4a8a")}${eye(55, 40, 1.6, "#ff4a8a")}${eye(47, 35, 1.1, "#ff4a8a")}${eye(53, 35, 1.1, "#ff4a8a")}
<path d="M46 47 q4 3 8 0" stroke="${INK}" stroke-width="1.6" fill="none"/>`];
}

function drowned_warden(f) {
  const [d, plate] = lin([[0, "#3a7a7e"], [1, "#0e2a30"]]);
  const [d2, lamp] = rad([[0, "#e6fff6"], [0.4, "#7dffe0"], [1, "#2affc0", 0]]);
  const s = f ? 2 : -2;
  return [d + d2, `<path d="M36 74 v16 M64 74 v16" stroke="${INK}" stroke-width="14" stroke-linecap="round"/><path d="M36 74 v16 M64 74 v16" stroke="#204a50" stroke-width="10" stroke-linecap="round"/>
<path d="M22 38 Q50 24 78 38 L80 76 Q50 88 20 76 Z" fill="${plate}" ${ol(2.2)}/>
<circle cx="30" cy="48" r="3" fill="#a8b89a" ${ol(1)}/><circle cx="68" cy="62" r="2.4" fill="#a8b89a" ${ol(1)}/><circle cx="40" cy="70" r="2" fill="#a8b89a" ${ol(1)}/>
<path d="M28 44 Q40 38 52 40" stroke="#9ae0e0" stroke-width="2" opacity="0.5" fill="none"/>
<path d="M16 40 Q8 56 14 70" stroke="${INK}" stroke-width="12" fill="none" stroke-linecap="round"/><path d="M16 40 Q8 56 14 70" stroke="#2a6064" stroke-width="8" fill="none" stroke-linecap="round"/>
<path d="M84 42 Q92 52 90 62" stroke="${INK}" stroke-width="12" fill="none" stroke-linecap="round"/><path d="M84 42 Q92 52 90 62" stroke="#2a6064" stroke-width="8" fill="none" stroke-linecap="round"/>
<path d="M90 62 v${6 + s}" stroke="#7a6a4a" stroke-width="2"/><circle cx="90" cy="${76 + s}" r="12" fill="${lamp}"/><rect x="85" y="${70 + s}" width="10" height="12" rx="2" fill="none" ${ol(2)}/>
<path d="M34 30 Q34 10 50 10 Q66 10 66 30 L64 40 Q50 46 36 40 Z" fill="${plate}" ${ol(2.2)}/>
<path d="M40 24 h20 v6 h-20 z" fill="#03100f"/>${eye(46, 27, 1.8, "#7dffe0")}${eye(54, 27, 1.8, "#7dffe0")}
<path d="M30 36 q2 10 0 16 M70 36 q-2 10 0 16" stroke="#6ac8d8" stroke-width="1.6" opacity="${f ? 0.9 : 0.5}" fill="none"/>
<path d="M46 46 l-1 ${8 + f * 4} M54 46 l1 ${6 + (1 - f) * 4}" stroke="#6ac8d8" stroke-width="1.4" opacity="0.8"/>`];
}

function old_grimjaw(f) {
  const [d, skin] = lin([[0, "#7a8a3a"], [1, "#2e3a14"]]);
  const [d2, belly] = lin([[0, "#e0d49a"], [1, "#a89a5a"]]);
  const s = f ? 4 : 0;
  return [d + d2, `<path d="M12 84 Q6 60 22 50 M88 84 Q94 60 78 50" stroke="${INK}" stroke-width="14" fill="none" stroke-linecap="round"/><path d="M12 84 Q6 60 22 50 M88 84 Q94 60 78 50" stroke="#5a6a2a" stroke-width="10" fill="none" stroke-linecap="round"/>
<path d="M10 ${88 - s} Q8 ${40 - s} 50 ${34 - s} Q92 ${40 - s} 90 ${88 - s} Q50 96 10 ${88 - s} Z" fill="${skin}" ${ol(2.4)}/>
<path d="M26 ${86 - s} Q24 ${60 - s} 50 ${58 - s} Q76 ${60 - s} 74 ${86 - s} Q50 92 26 ${86 - s} Z" fill="${belly}" ${ol(2)}/>
<circle cx="22" cy="${56 - s}" r="3" fill="#4a5a1e"/><circle cx="78" cy="${52 - s}" r="3.4" fill="#4a5a1e"/><circle cx="66" cy="${44 - s}" r="2.4" fill="#4a5a1e"/>
<circle cx="34" cy="${36 - s}" r="11" fill="${skin}" ${ol(2.2)}/><circle cx="66" cy="${36 - s}" r="11" fill="${skin}" ${ol(2.2)}/>
${eye(35, 36 - s, 5)}${eye(65, 36 - s, 5)}
<path d="M24 ${54 - s} Q50 ${66 - s} 76 ${54 - s}" stroke="${INK}" stroke-width="3" fill="none"/>
<path d="M36 ${22 - s} l4 -12 6 8 4 -12 4 12 6 -8 4 12 Z" fill="#e6c45a" ${ol(2)}/><circle cx="50" cy="${15 - s}" r="2.4" fill="#d6304a"/>`];
}

function countess_vael(f) {
  const [d, gown] = lin([[0, "#a81e34"], [1, "#2a0610"]]);
  const [d2, cape] = lin([[0, "#3a1020"], [1, "#0c0206"]]);
  const w = f ? 6 : -2;
  return [d + d2, `<path d="M40 30 Q12 ${18 - w} 4 ${40 - w} Q12 40 10 52 Q20 46 24 56 Q30 46 36 56 L40 44 Z" fill="${cape}" ${ol()}/>
<path d="M60 30 Q88 ${18 - w} 96 ${40 - w} Q88 40 90 52 Q80 46 76 56 Q70 46 64 56 L60 44 Z" fill="${cape}" ${ol()}/>
<path d="M36 40 Q50 32 64 40 L78 92 Q50 98 22 92 Z" fill="${gown}" ${ol(2.2)}/>
<path d="M44 42 L50 64 L56 42" stroke="#e0b060" stroke-width="2" fill="none"/><path d="M26 88 Q50 94 74 88" stroke="#e0b060" stroke-width="2.4" fill="none"/>
<path d="M30 70 Q40 66 46 74 M70 70 Q60 66 54 74" stroke="#5a0a18" stroke-width="2" fill="none"/>
<circle cx="50" cy="26" r="10.5" fill="#efe0e6" ${ol(2.2)}/>
<path d="M38 26 Q38 10 50 10 Q62 10 62 26 Q58 18 50 18 Q42 18 38 26 Z" fill="#1a0a10" ${ol(1.8)}/>
<path d="M40 12 l2 -8 4 5 4 -7 4 7 4 -5 2 8 Z" fill="#8a8a96" ${ol(1.6)}/>
${eye(46, 27, 1.6, "#ff2a4a")}${eye(54, 27, 1.6, "#ff2a4a")}
<path d="M47 32 l1 2.4 1 -2.4 M51 32 l1 2.4 1 -2.4" stroke="#fff" stroke-width="1" fill="none"/>
<path d="M30 36 Q24 24 30 16 M70 36 Q76 24 70 16" stroke="#3a1020" stroke-width="5" fill="none" stroke-linecap="round"/>`];
}

// ---------- small things ----------

function shard(kind) {
  const c = { small: ["#a8e8ff", "#3a8adf", "#1a3a8a"], medium: ["#c8ffb0", "#3abf5a", "#145a2a"], large: ["#ffe9a8", "#e0a020", "#7a4a0a"] }[kind];
  const [d, g] = lin([[0, c[0]], [0.5, c[1]], [1, c[2]]], 0, 0, 1, 1);
  const [d2, gl] = rad([[0, c[0], 0.7], [1, c[1], 0]]);
  return [d + d2, `<circle cx="50" cy="50" r="48" fill="${gl}"/><path d="M50 14 L76 46 L50 86 L24 46 Z" fill="${g}" ${ol(3.4)}/>
<path d="M50 14 L50 86 M24 46 L76 46" stroke="#fff" stroke-width="1.6" opacity="0.45"/><path d="M50 18 L36 44" stroke="#fff" stroke-width="3.4" opacity="0.8" stroke-linecap="round"/>`];
}

const SHOTS = {
  cleave: () => { const [d, g] = lin([[0, "#fff"], [1, "#a8c8ff", 0]], 0, 0, 1, 0); return [d, `<path d="M10 70 Q50 10 90 70 Q50 34 10 70 Z" fill="${g}"/>`]; },
  ember_bolt: () => {
    const [d, g] = rad([[0, "#fffbe0"], [0.3, "#ffcf4a"], [0.7, "#ff6a1a", 0.8], [1, "#ff3a1a", 0]], 0.62, 0.5, 0.5);
    const [d2, t] = lin([[0, "#ff5a1a", 0], [1, "#ffb648", 0.9]], 0, 0, 1, 0);
    return [d + d2, `<path d="M4 50 Q40 36 66 44 L66 56 Q40 64 4 50 Z" fill="${t}"/><circle cx="64" cy="50" r="22" fill="${g}"/><circle cx="66" cy="50" r="7" fill="#fff8d0"/>`];
  },
  knives: () => [``, `<path d="M18 50 L34 44 L34 56 Z" fill="#6a4a2e" ${ol(2)}/><path d="M30 50 L82 50" stroke="${INK}" stroke-width="10" stroke-linecap="round"/><path d="M34 50 L86 50" stroke="#e8eef6" stroke-width="6" stroke-linecap="round"/><path d="M40 48 L84 48" stroke="#fff" stroke-width="1.6"/><path d="M32 42 v16" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M32 42 v16" stroke="#c9a24c" stroke-width="2.6" stroke-linecap="round"/>`],
  frost_orbit: () => {
    const [d, g] = lin([[0, "#ffffff"], [0.5, "#9ae6ff"], [1, "#3a8acf"]], 0, 0, 1, 1);
    const [d2, gl] = rad([[0, "#c8f4ff", 0.8], [1, "#5ac8ff", 0]]);
    return [d + d2, `<circle cx="50" cy="50" r="46" fill="${gl}"/><path d="M50 12 L64 40 L88 50 L64 60 L50 88 L36 60 L12 50 L36 40 Z" fill="${g}" ${ol(3)}/><path d="M50 22 L50 78 M22 50 L78 50" stroke="#fff" stroke-width="2" opacity="0.7"/>`];
  },
  lantern: () => { const [d, g] = rad([[0, "#fff6c0", 0], [0.82, "#ffd36a", 0.0], [0.92, "#ffe08a", 0.9], [1, "#ffb648", 0]]); return [d, `<circle cx="50" cy="50" r="50" fill="${g}"/>`]; },
  chain_spark: () => [``, `<path d="M8 50 L30 40 L44 58 L62 38 L78 56 L94 46" stroke="#7ab8ff" stroke-width="10" fill="none" stroke-linejoin="round" opacity="0.5"/><path d="M8 50 L30 40 L44 58 L62 38 L78 56 L94 46" stroke="#fff" stroke-width="3.6" fill="none" stroke-linejoin="round"/>`],
  bone_spear: () => [``, `<path d="M8 50 L78 50" stroke="${INK}" stroke-width="11" stroke-linecap="round"/><path d="M8 50 L78 50" stroke="#efe6d0" stroke-width="7" stroke-linecap="round"/><path d="M14 47 L70 47" stroke="#fff" stroke-width="1.6" opacity="0.8"/>
<path d="M74 38 L96 50 L74 62 Q80 50 74 38 Z" fill="#efe6d0" ${ol(2.6)}/><circle cx="12" cy="50" r="7" fill="#efe6d0" ${ol(2.4)}/><path d="M30 44 v12 M44 44 v12" stroke="#b8ac90" stroke-width="2"/>`],
  caltrops: () => {
    const spike = (x, y, a) => `<path d="M${x} ${y} l${Math.cos(a) * 14} ${Math.sin(a) * 14}" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M${x} ${y} l${Math.cos(a) * 14} ${Math.sin(a) * 14}" stroke="#b8c0c8" stroke-width="3.4" stroke-linecap="round"/>`;
    let out = "";
    const spots = [[30, 34], [66, 30], [44, 62], [72, 66], [22, 70], [52, 42]];
    spots.forEach(([x, y], i) => { for (let k = 0; k < 4; k++) out += spike(x, y, (k * Math.PI) / 2 + i); out += `<circle cx="${x}" cy="${y}" r="3.4" fill="#8a929a" ${ol(1.6)}/>`; });
    return ["", out];
  }
};

const HAZARDS = {
  arrow: () => [``, `<path d="M14 50 L80 50" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M14 50 L80 50" stroke="#c8b08a" stroke-width="3.4" stroke-linecap="round"/><path d="M78 42 L96 50 L78 58 Z" fill="#cfd6de" ${ol(2.2)}/><path d="M14 50 l-6 -8 M14 50 l-6 8 M22 50 l-6 -8 M22 50 l-6 8" stroke="#e05a4a" stroke-width="3"/>`],
  hex: () => { const [d, g] = rad([[0, "#f4ffd0"], [0.35, "#a6f05a"], [0.75, "#3a9a2a", 0.7], [1, "#1a5a1a", 0]]); return [d, `<circle cx="50" cy="50" r="44" fill="${g}"/><circle cx="50" cy="50" r="12" fill="#eaffc0" ${ol(2)}/><path d="M50 26 v-8 M50 74 v8 M26 50 h-8 M74 50 h8" stroke="#c8ff8a" stroke-width="3" stroke-linecap="round"/>`]; },
  fire: () => { const [d, g] = rad([[0, "#fffbe0"], [0.3, "#ffd24a"], [0.7, "#ff6a1a", 0.8], [1, "#c01a0a", 0]]); return [d, `<circle cx="50" cy="50" r="46" fill="${g}"/><path d="M50 22 Q62 40 56 52 Q66 46 64 36 Q76 54 62 70 Q50 80 38 70 Q26 58 36 42 Q38 52 44 54 Q38 36 50 22 Z" fill="#fff0a0" opacity="0.9"/>`]; },
  web: () => {
    let out = `<circle cx="50" cy="50" r="46" fill="#e8e4f0" opacity="0.08"/>`;
    for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; out += `<path d="M50 50 L${50 + Math.cos(a) * 46} ${50 + Math.sin(a) * 46}" stroke="#ece8f4" stroke-width="1.6" opacity="0.8"/>`; }
    for (const r of [12, 22, 32, 42]) { let p = ""; for (let k = 0; k <= 8; k++) { const a = (k * Math.PI) / 4, b = ((k - 0.5) * Math.PI) / 4; p += k ? ` Q${50 + Math.cos(b) * r * 0.82} ${50 + Math.sin(b) * r * 0.82} ${50 + Math.cos(a) * r} ${50 + Math.sin(a) * r}` : `M${50 + r} 50`; } out += `<path d="${p}" stroke="#ece8f4" stroke-width="1.4" fill="none" opacity="0.75"/>`; }
    return ["", out];
  },
  tide: () => { const [d, g] = lin([[0, "#d8ffff", 0.95], [0.5, "#4ac8d8", 0.85], [1, "#0a4a6a", 0]], 1, 0, 0, 0); return [d, `<path d="M90 50 Q70 14 40 18 Q58 34 50 50 Q58 66 40 82 Q70 86 90 50 Z" fill="${g}" ${ol(2)}/><path d="M80 40 Q70 28 58 26 M80 60 Q70 72 58 74" stroke="#fff" stroke-width="2.2" fill="none" opacity="0.8"/>`]; },
  water: () => { const [d, g] = rad([[0, "#e8ffff"], [0.4, "#6ad8e8"], [1, "#1a6a8a", 0]], 0.6, 0.5, 0.5); return [d, `<circle cx="56" cy="50" r="38" fill="${g}"/><circle cx="60" cy="46" r="8" fill="#fff" opacity="0.8"/>`]; },
  slam: () => { const [d, g] = rad([[0, "#ffe0b0", 0], [0.7, "#e0a060", 0.2], [0.9, "#fff0d0", 0.9], [1, "#a06a3a", 0]]); return [d, `<circle cx="50" cy="50" r="50" fill="${g}"/>`]; },
  puddle: () => { const [d, g] = rad([[0, "#6a8a3a", 0.95], [0.75, "#3a5a22", 0.85], [1, "#1a2a10", 0]]); return [d, `<path d="M12 52 Q10 24 40 20 Q58 10 78 24 Q94 36 88 56 Q90 80 62 84 Q34 92 18 74 Q8 66 12 52 Z" fill="${g}"/><circle cx="38" cy="40" r="4" fill="#a8d07a" opacity="0.7"/><circle cx="64" cy="62" r="3" fill="#a8d07a" opacity="0.6"/><circle cx="58" cy="34" r="2" fill="#c8f09a" opacity="0.8"/>`]; }
};

function shadow() { const [d, g] = rad([[0, "#000", 0.55], [0.6, "#000", 0.35], [1, "#000", 0]]); return [d, `<ellipse cx="50" cy="50" rx="50" ry="50" fill="${g}"/>`]; }
function softDot() { const [d, g] = rad([[0, "#fff", 1], [0.35, "#fff", 0.6], [1, "#fff", 0]]); return [d, `<circle cx="50" cy="50" r="50" fill="${g}"/>`]; }
function spark() { const [d, g] = rad([[0, "#fff", 1], [0.5, "#fff", 0.5], [1, "#fff", 0]]); return [d, `<ellipse cx="50" cy="50" rx="50" ry="14" fill="${g}"/>`]; }
function star() { return ["", `<path d="M50 4 L58 42 L96 50 L58 58 L50 96 L42 58 L4 50 L42 42 Z" fill="#fff"/>`]; }
function puff() { const [d, g] = rad([[0, "#fff", 0.9], [0.7, "#fff", 0.45], [1, "#fff", 0]]); return [d, `<circle cx="40" cy="54" r="32" fill="${g}"/><circle cx="62" cy="44" r="30" fill="${g}"/><circle cx="58" cy="64" r="26" fill="${g}"/>`]; }
function ringFx() { return ["", `<circle cx="50" cy="50" r="44" fill="none" stroke="#fff" stroke-width="6"/>`]; }
function arc() { const [d, g] = lin([[0, "#fff", 0], [0.5, "#fff", 1], [1, "#fff", 0]], 0, 0, 1, 0); return [d, `<path d="M6 80 Q50 -6 94 80 Q50 30 6 80 Z" fill="${g}"/>`]; }
function bolt() { return ["", `<path d="M6 50 L28 36 L44 60 L62 34 L80 58 L94 50" stroke="#fff" stroke-width="7" fill="none" stroke-linejoin="round"/>`]; }

function pillar(arena) {
  const tone = { crypt: ["#8a8f9c", "#4a4e5a", "#2a2c34"], ossuary: ["#b8a888", "#7a6a50", "#3e3426"], flooded: ["#6a8a8a", "#3a5658", "#1c2c2e"] }[arena];
  const [d, g] = lin([[0, tone[0]], [0.5, tone[1]], [1, tone[2]]], 0, 0, 1, 0);
  const [d2, top] = rad([[0, tone[0]], [1, tone[1]]], 0.4, 0.4, 0.7);
  const moss = arena === "flooded" ? `<path d="M22 86 Q34 78 46 88 Q58 80 70 88 Q78 84 80 90" stroke="#4a7a3a" stroke-width="5" fill="none" opacity="0.8"/>` : arena === "ossuary" ? `<circle cx="40" cy="58" r="6" fill="#efe6d0" ${ol(1.6)}/><circle cx="38" cy="57" r="1.4" fill="${INK}"/><circle cx="42" cy="57" r="1.4" fill="${INK}"/><circle cx="62" cy="70" r="5" fill="#efe6d0" ${ol(1.6)}/>` : `<path d="M36 40 l6 12 -4 8 6 10" stroke="${tone[2]}" stroke-width="1.6" fill="none"/>`;
  // 100 x 140 box: the footprint is the bottom 100 x 100, the column rises above it (3/4 view)
  return [d + d2, `<ellipse cx="50" cy="118" rx="44" ry="16" fill="#000" opacity="0.4"/>
<path d="M14 106 L14 34 Q50 26 86 34 L86 106 Q50 118 14 106 Z" fill="${g}" ${ol(2.6)}/>
<path d="M30 36 V110 M50 32 V114 M70 36 V110" stroke="#000" stroke-width="1.4" opacity="0.25"/>
<path d="M8 104 Q50 122 92 104 L92 112 Q50 132 8 112 Z" fill="${tone[1]}" ${ol(2.6)}/>
${moss}
<ellipse cx="50" cy="30" rx="44" ry="16" fill="${top}" ${ol(2.6)}/><ellipse cx="50" cy="28" rx="34" ry="10" fill="${tone[0]}" opacity="0.5"/>
<path d="M22 44 Q24 70 22 98" stroke="#fff" stroke-width="3" opacity="0.18" fill="none"/>`];
}

function grave(arena) {
  const tone = { crypt: ["#9aa0aa", "#555a66"], ossuary: ["#c8b898", "#7a6a50"], flooded: ["#7a9a98", "#3a5658"] }[arena];
  const [d, g] = lin([[0, tone[0]], [1, tone[1]]]);
  return [d, `<ellipse cx="50" cy="118" rx="40" ry="12" fill="#000" opacity="0.4"/><path d="M26 116 V52 Q26 24 50 24 Q74 24 74 52 V116 Z" fill="${g}" ${ol(2.6)}/>
<path d="M50 44 V82 M38 56 H62" stroke="${INK}" stroke-width="4.4" opacity="0.65" stroke-linecap="round"/><path d="M50 44 V82 M38 56 H62" stroke="#d8d4cc" stroke-width="1.6" opacity="0.5" stroke-linecap="round"/>
<path d="M20 112 Q50 126 80 112 L80 120 Q50 132 20 120 Z" fill="#3a3430" ${ol(2)}/>
<path d="M32 34 Q40 28 50 28" stroke="#fff" stroke-width="2.4" opacity="0.35" fill="none"/>${arena === "flooded" ? `<path d="M28 100 Q36 94 44 102" stroke="#4a7a3a" stroke-width="4" fill="none"/>` : ""}`];
}

function sconce() {
  return ["", `<path d="M40 56 h20 l-4 14 h-12 z" fill="#4a3a2a" ${ol(2.4)}/><path d="M38 52 h24 l-2 6 h-20 z" fill="#8a6a3a" ${ol(2)}/><path d="M50 70 v14" stroke="${INK}" stroke-width="6"/><path d="M50 70 v14" stroke="#5a4a32" stroke-width="3"/>`];
}
function flame(f) {
  const [d, g] = rad([[0, "#fffbe0"], [0.35, "#ffd24a"], [0.75, "#ff7a1a", 0.9], [1, "#e03a0a", 0]], 0.5, 0.65, 0.55);
  const h = [0, 4, -2, 2][f], lean = [0, 2, -2, 1][f];
  return [d, `<path d="M50 ${18 - h} Q${62 + lean} 34 60 44 Q58 54 50 54 Q42 54 40 44 Q${38 + lean} 32 50 ${18 - h} Z" fill="${g}"/><path d="M50 ${32 - h / 2} Q55 40 54 46 Q52 50 50 50 Q47 50 46 46 Q46 40 50 ${32 - h / 2} Z" fill="#fff8d0"/>`];
}

function decal(kind) {
  switch (kind) {
    case "bones": return ["", `<path d="M20 60 L70 40" stroke="${INK}" stroke-width="8" stroke-linecap="round"/><path d="M20 60 L70 40" stroke="#d8ceb4" stroke-width="5" stroke-linecap="round"/><circle cx="18" cy="58" r="5" fill="#d8ceb4" ${ol(1.6)}/><circle cx="22" cy="64" r="5" fill="#d8ceb4" ${ol(1.6)}/><circle cx="70" cy="36" r="5" fill="#d8ceb4" ${ol(1.6)}/><circle cx="74" cy="44" r="5" fill="#d8ceb4" ${ol(1.6)}/>
<path d="M30 30 L60 70" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M30 30 L60 70" stroke="#c8bea4" stroke-width="4" stroke-linecap="round"/>`];
    case "skull": return ["", `<path d="M30 50 Q30 24 50 24 Q70 24 70 50 Q70 60 62 62 L62 72 L38 72 L38 62 Q30 60 30 50 Z" fill="#dcd2b8" ${ol(2.4)}/><circle cx="42" cy="48" r="6" fill="${INK}"/><circle cx="58" cy="48" r="6" fill="${INK}"/><path d="M48 58 l2 -4 2 4 z" fill="${INK}"/><path d="M44 66 v6 M50 66 v6 M56 66 v6" stroke="${INK}" stroke-width="1.6"/>`];
    case "crack": return ["", `<path d="M10 40 L30 46 L40 30 L58 48 L72 40 L92 58 M40 30 L44 14 M58 48 L56 70 L66 86" stroke="#000" stroke-width="3" fill="none" opacity="0.55" stroke-linejoin="round"/>`];
    case "moss": { const [d, g] = rad([[0, "#4a6a2a", 0.8], [1, "#2a3a1a", 0]]); return [d, `<ellipse cx="50" cy="50" rx="48" ry="34" fill="${g}"/><circle cx="36" cy="44" r="4" fill="#6a8a3a" opacity="0.7"/><circle cx="60" cy="56" r="5" fill="#6a8a3a" opacity="0.6"/>`]; }
    case "candles": return ["", `<rect x="26" y="50" width="10" height="24" rx="2" fill="#e8dcc0" ${ol(2)}/><rect x="44" y="40" width="12" height="34" rx="2" fill="#efe4c8" ${ol(2)}/><rect x="62" y="56" width="9" height="18" rx="2" fill="#e0d4b8" ${ol(2)}/>
<path d="M31 50 q-3 -6 0 -10 q3 4 0 10 M50 40 q-4 -8 0 -12 q4 4 0 12 M66.5 56 q-3 -6 0 -9 q3 3 0 9" fill="#ffd24a" stroke="#ff8a2a" stroke-width="1"/><path d="M20 76 Q50 70 80 76" stroke="#d8ccb0" stroke-width="4" opacity="0.7" fill="none"/>`];
    case "puddle": { const [d, g] = rad([[0, "#3a6a7a", 0.75], [0.8, "#1a3a4a", 0.6], [1, "#0a1a24", 0]]); return [d, `<ellipse cx="50" cy="50" rx="48" ry="30" fill="${g}"/><path d="M30 44 Q44 38 58 42" stroke="#9ad8e8" stroke-width="2" opacity="0.5" fill="none"/>`]; }
    case "rubble": return ["", `<path d="M20 70 l10 -12 14 4 4 12 -16 6 z" fill="#5a5a62" ${ol(2)}/><path d="M56 62 l12 -8 10 8 -4 12 -14 0 z" fill="#4a4a52" ${ol(2)}/><path d="M44 46 l8 -6 8 6 -6 8 z" fill="#6a6a72" ${ol(1.6)}/>`];
    default: throw new Error(kind);
  }
}

function digit(ch) {
  return ["", `<text x="50" y="80" text-anchor="middle" font-family="DejaVu Sans" font-weight="bold" font-size="92" fill="#fff" stroke="${INK}" stroke-width="12" paint-order="stroke" stroke-linejoin="round">${ch}</text>`];
}

// ---------- the floor tiles (256 x 256, seamless) ----------

function rngOf(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function floorTile(arena) {
  const tone = { crypt: ["#2c3040", "#262a38", "#1e2130", "#353a4c"], ossuary: ["#3a3226", "#332b20", "#2a231a", "#453b2c"], flooded: ["#1f3236", "#1a2b2f", "#142226", "#263c40"] }[arena];
  const rnd = rngOf(arena.length * 7919 + arena.charCodeAt(0));
  let body = `<rect width="256" height="256" fill="${tone[2]}"/>`;
  // flagstones in a staggered grid that wraps at 256
  const rows = 4, cols = 4, h = 64, w = 64;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const off = (r % 2) * 32;
    const fill = tone[Math.floor(rnd() * 2)];
    for (const dx of [-256, 0, 256]) {
      const x = c * w + off + dx + 2, y = r * h + 2;
      const jit = () => (rnd() - 0.5) * 3;
      body += `<path d="M${x + jit()} ${y + jit()} L${x + w - 4 + jit()} ${y + jit()} L${x + w - 4 + jit()} ${y + h - 4 + jit()} L${x + jit()} ${y + h - 4 + jit()} Z" fill="${fill}" stroke="#0c0d12" stroke-width="2.4" stroke-linejoin="round"/>`;
      body += `<path d="M${x + 4} ${y + 6} L${x + w - 10} ${y + 5}" stroke="${tone[3]}" stroke-width="2" opacity="0.7"/>`;
    }
  }
  for (let i = 0; i < 70; i++) { const x = rnd() * 256, y = rnd() * 256; body += `<circle cx="${x}" cy="${y}" r="${0.6 + rnd() * 1.6}" fill="${rnd() < 0.5 ? "#000" : tone[3]}" opacity="${0.25 + rnd() * 0.3}"/>`; }
  if (arena === "flooded") for (let i = 0; i < 4; i++) { const x = rnd() * 200 + 28, y = rnd() * 200 + 28; body += `<ellipse cx="${x}" cy="${y}" rx="${14 + rnd() * 16}" ry="${8 + rnd() * 8}" fill="#2a5a66" opacity="0.35"/>`; }
  if (arena === "ossuary") for (let i = 0; i < 6; i++) { const x = rnd() * 220 + 18, y = rnd() * 220 + 18; body += `<path d="M${x} ${y} l${6 + rnd() * 6} ${(rnd() - 0.5) * 6}" stroke="#8a7a60" stroke-width="2.4" stroke-linecap="round" opacity="0.5"/>`; }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">${body}</svg>`;
}

function wallTile(arena) {
  const tone = { crypt: ["#4a4e60", "#2a2c38"], ossuary: ["#6a5a44", "#3a3024"], flooded: ["#3a5458", "#1c2a2e"] }[arena];
  let body = `<rect width="128" height="128" fill="${tone[1]}"/>`;
  for (let r = 0; r < 4; r++) for (let c = -1; c < 3; c++) {
    const x = c * 64 + (r % 2) * 32, y = r * 32;
    body += `<rect x="${x + 2}" y="${y + 2}" width="60" height="28" rx="3" fill="${tone[0]}" stroke="#0a0a0e" stroke-width="2.4"/><path d="M${x + 6} ${y + 7} h50" stroke="#fff" stroke-width="1.6" opacity="0.12"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">${body}</svg>`;
}

// ---------- icons for the level-up cards (128 x 128) ----------

function frame(inner, rim = "#d5ad57") {
  const [d, bg] = rad([[0, "#2a2418"], [1, "#0e0c08"]], 0.5, 0.35, 0.8);
  return [d, `<rect x="4" y="4" width="92" height="92" rx="18" fill="${bg}" stroke="${rim}" stroke-width="3"/>${inner}`];
}
const ICONS = {
  cleave: () => frame(`<g transform="rotate(-35 50 50)"><path d="M50 82 V24" stroke="${INK}" stroke-width="10" stroke-linecap="round"/><path d="M50 80 V24" stroke="#eef4fa" stroke-width="6" stroke-linecap="round"/><path d="M36 70 h28" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M36 70 h28" stroke="#d6a84e" stroke-width="4" stroke-linecap="round"/><path d="M50 72 v14" stroke="#7a4a2a" stroke-width="5"/></g><path d="M16 70 Q50 6 86 64" stroke="#a8d8ff" stroke-width="4" fill="none" opacity="0.7"/>`),
  ember_bolt: () => { const [d, s] = SHOTS.ember_bolt(); const [d2, f] = frame(`<g transform="rotate(-30 50 50)">${s}</g>`); return [d + d2, f]; },
  knives: () => { const [, s] = SHOTS.knives(); return frame(`<g transform="rotate(-45 50 50) translate(0 -10)">${s}</g><g transform="rotate(-45 50 50) translate(-4 10)">${s}</g>`); },
  frost_orbit: () => { const [d, s] = SHOTS.frost_orbit(); const [d2, f] = frame(`<circle cx="50" cy="50" r="28" fill="none" stroke="#8ad8ff" stroke-width="2" stroke-dasharray="6 6" opacity="0.7"/><g transform="translate(26 6) scale(0.48)">${s}</g><g transform="translate(2 40) scale(0.4)">${s}</g><g transform="translate(52 52) scale(0.4)">${s}</g>`); return [d + d2, f]; },
  lantern: () => { const [d, g] = rad([[0, "#fffbe0"], [0.4, "#ffd24a"], [1, "#ff8a1a", 0]]); const [d2, f] = frame(`<circle cx="50" cy="54" r="34" fill="${g}"/><path d="M38 34 h24 l4 10 v26 l-6 8 h-20 l-6 -8 v-26 z" fill="none" ${ol(3)}/><path d="M38 34 h24 l4 10 v26 l-6 8 h-20 l-6 -8 v-26 z" fill="none" stroke="#c9a24c" stroke-width="2"/><path d="M42 24 Q50 16 58 24" stroke="#c9a24c" stroke-width="3" fill="none"/>`); return [d + d2, f]; },
  chain_spark: () => frame(`<path d="M14 58 L32 44 L44 64 L60 36 L72 56 L88 42" stroke="#5a9aff" stroke-width="12" fill="none" stroke-linejoin="round" opacity="0.45"/><path d="M14 58 L32 44 L44 64 L60 36 L72 56 L88 42" stroke="#fff" stroke-width="4.6" fill="none" stroke-linejoin="round"/><circle cx="32" cy="44" r="4" fill="#cfe4ff"/><circle cx="60" cy="36" r="4" fill="#cfe4ff"/>`),
  bone_spear: () => { const [, s] = SHOTS.bone_spear(); return frame(`<g transform="rotate(-40 50 50)">${s}</g>`); },
  caltrops: () => { const [, s] = SHOTS.caltrops(); return frame(`<g transform="translate(8 8) scale(0.84)">${s}</g>`); },
  whetstone: () => frame(`<path d="M20 64 L64 26 L84 40 L40 78 Z" fill="#7a8a9a" ${ol(3)}/><path d="M26 64 L64 32" stroke="#c8d4e0" stroke-width="3" opacity="0.7"/><path d="M58 70 l12 -6 M64 76 l12 -6" stroke="#ffd24a" stroke-width="3" stroke-linecap="round"/>`),
  hourglass: () => frame(`<path d="M30 18 h40 M30 82 h40" stroke="#c9a24c" stroke-width="6" stroke-linecap="round"/><path d="M34 20 Q34 44 50 50 Q66 44 66 20 Z M34 80 Q34 56 50 50 Q66 56 66 80 Z" fill="#cfe8ff" fill-opacity="0.25" ${ol(3)}/><path d="M40 30 Q50 44 60 30 Z M38 78 Q50 62 62 78 Z" fill="#e8c06a"/><path d="M50 50 v14" stroke="#e8c06a" stroke-width="2"/>`),
  swift_boots: () => frame(`<path d="M34 20 h22 v36 l22 10 v14 h-48 z" fill="#7b5638" ${ol(3)}/><path d="M34 70 h44" stroke="#3e2717" stroke-width="3"/><path d="M58 30 l16 -8 M60 40 l18 -6" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity="0.8"/><path d="M14 40 h12 M10 52 h14 M14 64 h10" stroke="#a8d8ff" stroke-width="3" stroke-linecap="round"/>`),
  heart_charm: () => frame(`<path d="M50 82 Q14 58 18 36 Q24 18 42 24 Q50 28 50 34 Q50 28 58 24 Q76 18 82 36 Q86 58 50 82 Z" fill="#d6304a" ${ol(3)}/><path d="M30 36 Q34 28 42 30" stroke="#fff" stroke-width="3" opacity="0.6" fill="none" stroke-linecap="round"/><path d="M50 12 v10" stroke="#c9a24c" stroke-width="3"/>`),
  iron_skin: () => frame(`<path d="M50 14 L80 26 V50 Q80 74 50 86 Q20 74 20 50 V26 Z" fill="#8a96a4" ${ol(3)}/><path d="M50 22 L72 31 V50 Q72 68 50 78 Z" fill="#5a6470"/><circle cx="34" cy="34" r="2.4" fill="#d8e0e8"/><circle cx="66" cy="34" r="2.4" fill="#d8e0e8"/><circle cx="50" cy="70" r="2.4" fill="#d8e0e8"/>`),
  lodestone: () => frame(`<path d="M28 24 V54 Q28 78 50 78 Q72 78 72 54 V24 H58 V54 Q58 64 50 64 Q42 64 42 54 V24 Z" fill="#c43a3a" ${ol(3)}/><path d="M28 24 h14 v10 h-14 z M58 24 h14 v10 h-14 z" fill="#d8e0e8" ${ol(2)}/><path d="M18 14 l6 6 M82 14 l-6 6 M50 90 v-6" stroke="#a8d8ff" stroke-width="3" stroke-linecap="round"/>`),
  grave_dust: () => { const [d, g] = rad([[0, "#e8e0f0", 0.9], [1, "#8a7aa8", 0]]); const [d2, f] = frame(`<circle cx="50" cy="56" r="32" fill="${g}"/><path d="M36 64 Q36 40 50 40 Q64 40 64 64 Z" fill="#9aa0aa" ${ol(3)}/><path d="M50 46 v12 M44 52 h12" stroke="${INK}" stroke-width="2.4"/><circle cx="24" cy="30" r="2" fill="#fff"/><circle cx="76" cy="26" r="2.4" fill="#fff"/><circle cx="70" cy="44" r="1.6" fill="#fff"/>`); return [d + d2, f]; },
  lucky_coin: () => { const [d, g] = rad([[0, "#fff2b0"], [0.6, "#e8b030"], [1, "#9a6a10"]], 0.4, 0.35, 0.7); const [d2, f] = frame(`<circle cx="50" cy="50" r="30" fill="${g}" ${ol(3)}/><circle cx="50" cy="50" r="22" fill="none" stroke="#9a6a10" stroke-width="2"/><path d="M50 34 L54 46 L66 46 L56 54 L60 66 L50 58 L40 66 L44 54 L34 46 L46 46 Z" fill="#fff4c0" ${ol(1.6)}/>`); return [d + d2, f]; }
};

// ---------- build ----------

const HEROES = { warrior, paladin, hunter, rogue, priest, shaman, mage, warlock, druid };
const MONSTERS = { crypt_rat, cinder_imp, bog_lurker, bone_archer, grave_hound, ash_cultist, rust_golem, storm_harpy, barrow_knight, ogre_brute, mire_hag, spiderling, bat };
const RADIUS = { crypt_rat: 10, cinder_imp: 10, bog_lurker: 14, bone_archer: 11, grave_hound: 12, ash_cultist: 12, rust_golem: 20, storm_harpy: 12, barrow_knight: 15, ogre_brute: 28, mire_hag: 24, spiderling: 8, bat: 8 };
const BOSSES = { ember_abbot: [ember_abbot, 40], mother_ysolde: [mother_ysolde, 40], drowned_warden: [drowned_warden, 42], old_grimjaw: [old_grimjaw, 44], countess_vael: [countess_vael, 38] };
const ARENA_IDS = ["crypt", "ossuary", "flooded"];

/** name -> { svg, w, h (px), units (box width in engine units) } */
const sprites = [];
const add = (name, [defs, body], units, aspect = 1) => {
  const w = Math.round(units * PX), h = Math.round(units * PX * aspect);
  sprites.push({ name, svg: svg(w, h, defs, body, `0 0 100 ${100 * aspect}`), w, h, units });
};

for (const [id, fn] of Object.entries(HEROES)) for (let f = 0; f < 4; f++) for (const side of ["r", "l"]) {
  const [d, b] = paintedFrame("hero", id, f, 4) ?? fn(f); add(`hero:${id}:${side}${f}`, [d, flipX(b, side === "l")], 52);
}
// painted extras when the files exist (roadmap 15, 10 Dec 2026): an attack pose (hero-<id>-atk.png, key a) and three gear looks
// (hero-<id>-t<1-3>.png, green / blue set / purple raid, with their own -atk), drawn as hero:<id>_t<n>
for (const id of Object.keys(HEROES)) for (const side of ["r", "l"]) {
  const atk = paintedFrame("hero", `${id}-atk`, 0, 2);
  if (atk) add(`hero:${id}:${side}a`, [atk[0], flipX(atk[1], side === "l")], 56);
  for (let n = 1; n <= 3; n++) {
    if (!paintedFrame("hero", `${id}-t${n}`, 0, 4)) continue;
    for (let f = 0; f < 4; f++) { const [d, b] = paintedFrame("hero", `${id}-t${n}`, f, 4); add(`hero:${id}_t${n}:${side}${f}`, [d, flipX(b, side === "l")], 52); }
    const ta = paintedFrame("hero", `${id}-t${n}-atk`, 0, 2);
    if (ta) add(`hero:${id}_t${n}:${side}a`, [ta[0], flipX(ta[1], side === "l")], 56);
  }
}
for (const [id, fn] of Object.entries(MONSTERS)) for (let f = 0; f < 2; f++) for (const side of ["r", "l"]) {
  const [d, b] = monsterFrame(id, f) ?? fn(f); add(`m:${id}:${side}${f}`, [d, flipX(b, side === "l")], Math.round(RADIUS[id] * (RADIUS[id] >= 24 ? 3.6 : 4.2)));
}
// a monster's painted attack and hurt poses (m-<id>-atk.png, -hurt.png, 12 Dec 2026), keys a and h, a touch bigger like the heroes'
for (const [id] of Object.entries(MONSTERS)) for (const side of ["r", "l"]) for (const [pose, k] of [["atk", "a"], ["hurt", "h"]]) {
  const fr = paintedFrame("m", `${id}-${pose}`, 0, 2);
  if (fr) add(`m:${id}:${side}${k}`, [fr[0], flipX(fr[1], side === "l")], Math.round(RADIUS[id] * (RADIUS[id] >= 24 ? 3.6 : 4.2) * 1.08));
}
for (const [id, [fn, r]] of Object.entries(BOSSES)) for (let f = 0; f < 2; f++) for (const side of ["r", "l"]) {
  const [d, b] = paintedFrame("boss", id, f, 2) ?? fn(f); add(`boss:${id}:${side}${f}`, [d, flipX(b, side === "l")], Math.round(r * 3.4));
}
for (const k of ["small", "medium", "large"]) add(`shard:${k}`, paintedStill(`shard-${k}`) ?? shard(k), k === "large" ? 30 : k === "medium" ? 24 : 18);
// chests and shrines (24 Dec 2026), painted only: render.ts keeps its light and circle when a picture is missing
for (const k of ["fury", "storm", "greed", "blood", "chance", "spent"]) { const p = paintedStill(`obj-shrine-${k}`, 1.2, true); if (p) add(`obj:shrine_${k}`, p, 84, 1.2); }
for (const [k, file] of [["chest", "obj-chest"], ["chest_opening", "obj-chest-opening"], ["chest_open", "obj-chest-open"]]) { const p = paintedStill(file); if (p) add(`obj:${k}`, p, 60); }
for (const [id, fn] of Object.entries(SHOTS)) add(`shot:${id}`, paintedStill(`fx-shot-${id}`) ?? fn(), id === "lantern" ? 128 : id === "caltrops" ? 64 : 48);
// the 1.3 arsenal, painted only (render.ts still has its code-drawn stand-ins): the glaive from above, the totem standing, and the
// spirit wolf in two steps, mirrored for the way left
for (const [id, units] of [["rime_glaive", 48], ["storm_totem", 56]]) { const p = paintedStill(`fx-shot-${id}`); if (p) add(`shot:${id}`, p, units); }
for (const [f, file] of ["fx-shot-hunting_spirits", "fx-shot-hunting_spirits2"].entries()) {
  const p = paintedStill(file);
  if (p) for (const side of ["r", "l"]) add(`shot:hunting_spirits:${side}${f}`, [p[0], flipX(p[1], side === "l")], 48);
}
for (const [id, fn] of Object.entries(HAZARDS)) add(`hz:${id}`, paintedStill(`fx-hz-${id}`) ?? fn(), ["web", "puddle", "slam"].includes(id) ? 128 : 40);
// the breath and the shared blow as they land, and the circles, the nova, the shield, the hit, the level-up and the arrow, painted only
for (const [key, file, units] of [["hz:breath", "fx-hz-breath", 128], ["hz:soak", "fx-hz-soak", 128], ["fx:warn", "fx-warn", 128], ["fx:safe", "fx-safe", 128], ["fx:soak", "fx-soak", 128],
  ["fx:frost", "fx-frost", 128], ["fx:bubble", "fx-bubble", 128], ["fx:levelup", "fx-levelup", 112], ["fx:hit", "fx-hit", 48], ["fx:arrow", "fx-arrow", 32]]) { const p = paintedStill(file); if (p) add(key, p, units); }
add("fx:shadow", shadow(), 32);
add("fx:dot", softDot(), 32);
add("fx:spark", spark(), 24);
add("fx:star", star(), 24);
add("fx:puff", paintedStill("fx-puff") ?? puff(), 40);
add("fx:ring", paintedStill("fx-ring") ?? ringFx(), 64);
add("fx:arc", paintedStill("fx-arc") ?? arc(), 96);
add("fx:bolt", bolt(), 64);
for (const a of ARENA_IDS) { add(`env:pillar:${a}`, paintedStill(`env-pillar-${a}`, 1.4, true) ?? pillar(a), 128, 1.4); add(`env:grave:${a}`, paintedStill(`env-grave-${a}`, 1.4, true) ?? grave(a), 64, 1.4); }
// the Frost Crypt's pieces (campaign/frostCrypt.ts), painted only: they sit on this sheet because the campaign's is at the 4096 pixels
// many phones stop at
for (const [k, units] of [["pillar", 128], ["grave", 64]]) { const p = paintedStill(`env-${k}-frost_crypt`, 1.4, true); if (p) add(`env:${k}:frost_crypt`, p, units, 1.4); }
add("env:sconce", paintedStill("env-sconce") ?? sconce(), 32);
for (let f = 0; f < 4; f++) add(`env:flame${f}`, paintedStill(`env-flame${f}`) ?? flame(f), 32);
for (const k of ["bones", "skull", "crack", "moss", "candles", "puddle", "rubble"]) add(`decal:${k}`, paintedStill(`decal-${k}`) ?? decal(k), k === "crack" || k === "moss" || k === "puddle" ? 72 : 36);
for (const ch of "0123456789") add(`digit:${ch}`, digit(ch), 16);

// shelf packing, tallest first
sprites.sort((a, b) => b.h - a.h || b.w - a.w);
const WIDTH = 4096, PAD = 2;
let x = 0, y = 0, shelf = 0;
for (const s of sprites) {
  if (x + s.w + PAD > WIDTH) { x = 0; y += shelf + PAD; shelf = 0; }
  s.x = x; s.y = y; x += s.w + PAD; shelf = Math.max(shelf, s.h);
}
const HEIGHT = Math.ceil((y + shelf) / 16) * 16;
mkdirSync(join(OUT, "icons"), { recursive: true });
mkdirSync(join(OUT, "portraits"), { recursive: true });
const layers = await Promise.all(sprites.map(async (s) => ({ input: await sharp(Buffer.from(s.svg)).png().toBuffer(), left: s.x, top: s.y })));
await sharp({ create: { width: WIDTH, height: HEIGHT, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(layers).png({ compressionLevel: 9, palette: false }).toFile(join(OUT, "atlas.png"));

for (const a of ARENA_IDS) {
  if (!(await paintedTile(`floor-${a}`, 512, join(OUT, `floor-${a}.jpg`)))) await sharp(Buffer.from(floorTile(a))).jpeg({ quality: 88 }).toFile(join(OUT, `floor-${a}.jpg`));
  if (!(await paintedTile(`wall-${a}`, 256, join(OUT, `wall-${a}.jpg`)))) await sharp(Buffer.from(wallTile(a))).jpeg({ quality: 88 }).toFile(join(OUT, `wall-${a}.jpg`));
}
// the Frost Crypt and the three raids with their own ground (campaign/content.ts)
for (const a of ["frost_crypt", ...RAID_GROUNDS]) {
  await paintedTile(`floor-${a}`, 512, join(OUT, `floor-${a}.jpg`));
  await paintedTile(`wall-${a}`, 256, join(OUT, `wall-${a}.jpg`));
}
for (const [id, fn] of Object.entries(ICONS)) {
  const pic = join(PAINTED_DIR, `icon-${id}.png`);
  if (existsSync(pic)) {
    const b64 = readFileSync(pic).toString("base64");
    const body = `<defs><clipPath id="c"><rect x="5" y="5" width="90" height="90" rx="16"/></clipPath></defs><g clip-path="url(#c)"><image href="data:image/png;base64,${b64}" x="5" y="5" width="90" height="90" preserveAspectRatio="xMidYMid slice"/></g><rect x="5" y="5" width="90" height="90" rx="16" fill="none" stroke="#000" stroke-width="4" opacity="0.6"/><rect x="4" y="4" width="92" height="92" rx="18" fill="none" stroke="#d5ad57" stroke-width="3"/>`;
    await sharp(Buffer.from(svg(160, 160, "", body))).png().toFile(join(OUT, "icons", `${id}.png`));
    continue;
  }
  const [d, b] = fn(); await sharp(Buffer.from(svg(160, 160, d, b))).png().toFile(join(OUT, "icons", `${id}.png`)); }
// portraits: the idle frame on a dark round plate (hero picker, boss card)
for (const [id, fn, kind] of [...Object.entries(HEROES).map(([id, fn]) => [id, fn, "hero"]), ...Object.entries(BOSSES).map(([id, [fn]]) => [id, fn, "boss"]), ...Object.entries(MONSTERS).map(([id, fn]) => [id, fn, "m"])]) {
  const [d, b] = paintedFrame(kind, id, 0, 2) ?? fn(0);
  const [d2, plate] = rad([[0, "#3a3020"], [0.7, "#17130c"], [1, "#0b0a08"]], 0.5, 0.45, 0.6);
  await sharp(Buffer.from(svg(256, 256, d + d2, `<circle cx="50" cy="50" r="48" fill="${plate}" stroke="#d5ad57" stroke-width="2.4"/><g transform="translate(8 6) scale(0.84)">${b}</g>`))).png().toFile(join(OUT, "portraits", `${id}.png`));
}

const map = Object.fromEntries([...sprites].sort((a, b) => a.name.localeCompare(b.name)).map((s) => [s.name, [s.x, s.y, s.w, s.h]]));
const lines = Object.entries(map).map(([k, v]) => `  ${JSON.stringify(k)}: [${v.join(", ")}]`).join(",\n");
writeFileSync(SRC, [
  "// Generated by mobile/scripts/gen-play-art.mjs. Do not edit by hand.",
  "// Each sprite: [x, y, width, height] in assets/play/atlas.png, drawn at PX atlas pixels per engine unit.",
  `export const PX = ${PX};`,
  `export const ATLAS_SIZE = [${WIDTH}, ${HEIGHT}] as const;`,
  "export const ATLAS: Readonly<Record<string, readonly [number, number, number, number]>> = {",
  lines,
  "};",
  ""
].join("\n"));
console.log(`atlas ${WIDTH}x${HEIGHT}, ${sprites.length} sprites`);

// ---------- the campaign's sheet (scripts/play-art-campaign.mjs): loaded only in a campaign stage ----------
{
  const C = campaignArt({ lin, rad, ol, eye, INK });
  const CPX = 2;
  const SRC2 = join(here, "..", "src", "play", "atlas-campaign.ts");
  const list = [];
  // a pose shown for a moment (a monster's blow or flinch, a named foe's fall) is packed at fewer pixels per unit so the sheet
  // stays within 4096 px, the largest texture every phone takes; it is drawn at the same size (LOW_PX in atlas-campaign.ts)
  const LOW = 1.1, low = {};
  const put = (name, [defs, body], units, aspect = 1, px = CPX) => {
    const w = Math.round(units * px), h = Math.round(units * px * aspect);
    if (px !== CPX) low[name] = w / units;
    list.push({ name, svg: svg(w, h, defs, body, `0 0 100 ${100 * aspect}`), w, h });
  };
  for (const [id, fn] of Object.entries(C.MONSTERS)) for (let f = 0; f < 2; f++) for (const side of ["r", "l"]) {
    const [d, b] = monsterFrame(id, f) ?? fn(f); put(`m:${id}:${side}${f}`, [d, flipX(b, side === "l")], Math.round(C.RADIUS[id] * (C.RADIUS[id] >= 24 ? 3.6 : 4.2)));
  }
  for (const [id] of Object.entries(C.MONSTERS)) for (const side of ["r", "l"]) for (const [pose, k] of [["atk", "a"], ["hurt", "h"]]) {
    const fr = paintedFrame("m", `${id}-${pose}`, 0, 2);
    if (fr) put(`m:${id}:${side}${k}`, [fr[0], flipX(fr[1], side === "l")], Math.round(C.RADIUS[id] * (C.RADIUS[id] >= 24 ? 3.6 : 4.2) * 1.08), 1, LOW);
  }
  for (const [id, [fn, r]] of Object.entries(C.BOSSES)) for (let f = 0; f < 2; f++) for (const side of ["r", "l"]) {
    const [d, b] = paintedFrame("boss", id, f, 2) ?? fn(f); put(`boss:${id}:${side}${f}`, [d, flipX(b, side === "l")], Math.round(r * 3.4));
  }
  // a named foe's wind-up, blow and fall (boss-<id>-wind.png, -atk.png, -dead.png): warning circles growing, landing, the kill
  for (const [id, [, r]] of Object.entries(C.BOSSES)) for (const side of ["r", "l"]) for (const [pose, k] of [["wind", "w"], ["atk", "a"], ["dead", "d"]]) {
    const fr = paintedFrame("boss", `${id}-${pose}`, 0, 2);
    if (fr) put(`boss:${id}:${side}${k}`, [fr[0], flipX(fr[1], side === "l")], Math.round(r * 3.4 * (k === "d" ? 1.15 : 1.1)), 1, k === "d" ? LOW : CPX);
  }
  for (const a of C.ARENA_IDS) { put(`env:pillar:${a}`, paintedStill(`env-pillar-${a}`, 1.4, true) ?? C.pillar(a), 128, 1.4); put(`env:grave:${a}`, paintedStill(`env-grave-${a}`, 1.4, true) ?? C.grave(a), 64, 1.4); }
  // objective stages: the gate across the map and the rune stones (painted, all original)
  for (const [k, units, aspect] of [["gate", 150, 1], ["relic", 70, 1]]) { const p = paintedStill(`obj-${k === "relic" ? "relic" : "gate"}`, aspect, true); if (p) put(`obj:${k}`, p, units, aspect); }
  for (const [k, fn] of Object.entries(C.DECALS)) put(`decal:${k}`, paintedStill(`decal-${k}`) ?? fn(), C.BIG_DECALS.includes(k) ? 72 : 36);
  list.sort((a, b) => b.h - a.h || b.w - a.w);
  const W2 = 4096;
  let px = 0, py = 0, sh = 0;
  for (const s of list) {
    if (px + s.w + PAD > W2) { px = 0; py += sh + PAD; sh = 0; }
    s.x = px; s.y = py; px += s.w + PAD; sh = Math.max(sh, s.h);
  }
  const H2 = Math.ceil((py + sh) / 16) * 16;
  const layers2 = await Promise.all(list.map(async (s) => ({ input: await sharp(Buffer.from(s.svg)).png().toBuffer(), left: s.x, top: s.y })));
  await sharp({ create: { width: W2, height: H2, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(layers2).png({ compressionLevel: 9, palette: false }).toFile(join(OUT, "atlas-campaign.png"));
  for (const a of C.ARENA_IDS) {
    if (!(await paintedTile(`floor-${a}`, 512, join(OUT, `floor-${a}.jpg`)))) await sharp(Buffer.from(C.floorTile(a))).jpeg({ quality: 88 }).toFile(join(OUT, `floor-${a}.jpg`));
    if (!(await paintedTile(`wall-${a}`, 256, join(OUT, `wall-${a}.jpg`)))) await sharp(Buffer.from(C.wallTile(a))).jpeg({ quality: 88 }).toFile(join(OUT, `wall-${a}.jpg`));
  }
  // portraits for the named foes with their own picture and the zones' big monsters (stage cards and the road)
  const plates = [...Object.entries(C.BOSSES).map(([id, [fn]]) => [id, fn, "boss"]), ...Object.entries(C.MONSTERS).map(([id, fn]) => [id, fn, "m"])];
  for (const [id, fn, kind] of plates) {
    const [d, b] = paintedFrame(kind, id, 0, 2) ?? fn(0);
    const [d2, plate] = rad([[0, "#3a3020"], [0.7, "#17130c"], [1, "#0b0a08"]], 0.5, 0.45, 0.6);
    await sharp(Buffer.from(svg(256, 256, d + d2, `<circle cx="50" cy="50" r="48" fill="${plate}" stroke="#d5ad57" stroke-width="2.4"/><g transform="translate(8 6) scale(0.84)">${b}</g>`))).png().toFile(join(OUT, "portraits", `${id}.png`));
  }
  const map2 = Object.fromEntries([...list].sort((a, b) => a.name.localeCompare(b.name)).map((s) => [s.name, [s.x, s.y, s.w, s.h]]));
  writeFileSync(SRC2, [
    "// Generated by mobile/scripts/gen-play-art.mjs. Do not edit by hand.",
    "// The campaign's sheet (assets/play/atlas-campaign.png): [x, y, width, height], drawn at CAMPAIGN_PX pixels per engine unit.",
    `export const CAMPAIGN_PX = ${CPX};`,
    `export const CAMPAIGN_ATLAS_SIZE = [${W2}, ${H2}] as const;`,
    "/** Sprites packed at fewer pixels per unit than CAMPAIGN_PX (short poses), drawn at the same size. */",
    `export const CAMPAIGN_LOW_PX: Readonly<Record<string, number>> = ${JSON.stringify(Object.fromEntries(Object.entries(low).sort().map(([k, v]) => [k, Math.round(v * 1e4) / 1e4])))};`,
    "export const CAMPAIGN_ATLAS: Readonly<Record<string, readonly [number, number, number, number]>> = {",
    Object.entries(map2).map(([k, v]) => `  ${JSON.stringify(k)}: [${v.join(", ")}]`).join(",\n"),
    "};",
    ""
  ].join("\n"));
  console.log(`campaign atlas ${W2}x${H2}, ${list.length} sprites`);
}

// ---- the raid bosses' own sheet (assets/play/atlas-raid.png), loaded only for a raid: idle in two steps, a wind-up, the blow
// and the fall, from painted/raid-<id>.png and raid-<id>-<pose>.png (one character sheet per boss, all original) ----
{
  const RAID_R = { cindermaw: 40, baron_smolder: 36, steward_ashveil: 34, pyrrhos: 50, whelpmaster_grubb: 32, overseer_vrakk: 38, chromara: 44, obsidra: 52, gatewarden_vorn: 48, matron_vexis: 44, sireth: 40, king_malcor: 46,
    sir_coralmere: 46, the_twice_drowned: 44, gorrlo_tidecaller: 50, queen_velassa: 48 };
  const RPX = 1.5;
  const SRC3 = join(here, "..", "src", "play", "atlas-raid.ts");
  const list = [];
  const put = (name, [defs, body], units, aspect = 1) => { const w = Math.round(units * RPX), h = Math.round(w * aspect); list.push({ name, svg: svg(w, h, defs, body, `0 0 100 ${100 * aspect}`), w, h }); };
  for (const [id, r] of Object.entries(RAID_R)) {
    if (!existsSync(join(PAINTED_DIR, `raid-${id}.png`))) continue;
    const units = Math.round(r * 3.4);
    for (const side of ["r", "l"]) {
      for (let f = 0; f < 2; f++) { const [d, b] = paintedFrame("raid", id, f, 2); put(`boss:${id}:${side}${f}`, [d, flipX(b, side === "l")], units); }
      for (const [pose, k] of [["wind", "w"], ["atk", "a"], ["dead", "d"]]) {
        const fr = paintedFrame("raid", `${id}-${pose}`, 0, 2);
        if (fr) put(`boss:${id}:${side}${k}`, [fr[0], flipX(fr[1], side === "l")], Math.round(units * (k === "d" ? 1.15 : 1.1)));
      }
    }
    // the stage cards' and frames' portrait, from the painted idle
    const [d, b] = paintedFrame("raid", id, 0, 2);
    const [d2, plate] = rad([[0, "#3a3020"], [0.7, "#17130c"], [1, "#0b0a08"]], 0.5, 0.45, 0.6);
    await sharp(Buffer.from(svg(256, 256, d + d2, `<circle cx="50" cy="50" r="48" fill="${plate}" stroke="#d5ad57" stroke-width="2.4"/><g transform="translate(8 6) scale(0.84)">${b}</g>`))).png().toFile(join(OUT, "portraits", `${id}.png`));
  }
  for (const a of RAID_GROUNDS) for (const [k, units] of [["pillar", 128], ["grave", 64]]) { const p = paintedStill(`env-${k}-${a}`, 1.4, true); if (p) put(`env:${k}:${a}`, p, units, 1.4); }
  // Queen Velassa's pearls stand in for the ward crystals in her fight (render.ts)
  { const p = paintedStill("m-ward_pearl"); if (p) put("env:ward_pearl", p, Math.round(18 * 4.2)); }
  list.sort((a, b) => b.h - a.h || b.w - a.w);
  const W3 = 4096;
  let px = 0, py = 0, sh = 0;
  for (const s of list) {
    if (px + s.w + PAD > W3) { px = 0; py += sh + PAD; sh = 0; }
    s.x = px; s.y = py; px += s.w + PAD; sh = Math.max(sh, s.h);
  }
  const H3 = Math.max(16, Math.ceil((py + sh) / 16) * 16);
  const layers3 = await Promise.all(list.map(async (s) => ({ input: await sharp(Buffer.from(s.svg)).png().toBuffer(), left: s.x, top: s.y })));
  await sharp({ create: { width: W3, height: H3, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(layers3).png({ compressionLevel: 9, palette: false }).toFile(join(OUT, "atlas-raid.png"));
  const map3 = Object.fromEntries([...list].sort((a, b) => a.name.localeCompare(b.name)).map((s) => [s.name, [s.x, s.y, s.w, s.h]]));
  writeFileSync(SRC3, [
    "// Generated by mobile/scripts/gen-play-art.mjs. Do not edit by hand.",
    "// The raid bosses' sheet (assets/play/atlas-raid.png), loaded only for a raid: [x, y, width, height] at RAID_PX pixels per unit.",
    "// Keys: boss:<id>:<side><0|1 idle, w wind-up, a the blow, d fallen>.",
    `export const RAID_PX = ${RPX};`,
    `export const RAID_ATLAS_SIZE = [${W3}, ${H3}] as const;`,
    "export const RAID_ATLAS: Readonly<Record<string, readonly [number, number, number, number]>> = {",
    Object.entries(map3).map(([k, v]) => `  ${JSON.stringify(k)}: [${v.join(", ")}]`).join(",\n"),
    "};",
    "/** Bosses drawn from the raid sheet. */",
    `export const RAID_ART = new Set<string>(${JSON.stringify([...new Set(list.filter((s) => s.name.startsWith("boss:")).map((s) => s.name.split(":")[1]))])});`,
    ""
  ].join("\n"));
  console.log(`raid atlas ${W3}x${H3}, ${list.length} sprites`);
}

// ---- the named campaign foes' own art (Gemini, 12 Dec 2026, all original): one small sheet per zone
// (assets/play/atlas-foes-<zone>.webp), loaded only for a run against one of its foes. Each foe is drawn at the size its
// stand-in had (content.ts LOOKS: a zone monster times a scale), so its reach and size on screen do not change. ----
{
  const FOE_ZONES = {
    vale: ["gnashfang", "waxwick", "tusker", "burrowmaw", "candlelord"],
    fields: ["redcrest", "strawmaw", "mother_corvia", "big_hob", "dusty_dalla"],
    gloam: ["rotgut", "silkmother", "greymane", "sexton_mord", "the_hollow_one"],
    fen: ["gulpjaw", "hexmother_ula", "the_droning", "mossback", "old_snapper"],
    dunes: ["dunehide", "whirling_kesh", "prophet_azim", "rattletail", "sandmaw"],
    frost: ["whitefang", "shiver", "trapper_hrolf", "avalanche", "icehowl", "hoarfrost_warden"],
    cinder: ["cinderpaw", "brother_soot", "slagheart", "the_kindled", "ashmaw"],
    blight: ["gristle", "plaguewing", "deacon_vile", "the_ossified", "rotmother"]
  };
  const C = campaignArt({ lin, rad, ol, eye, INK });
  const looks = Object.fromEntries([...readFileSync(join(here, "..", "src", "campaign", "content.ts"), "utf8").matchAll(/(\w+): \{ sprite: "(\w+)", scale: ([\d.]+) \}/g)].map(([, id, s, k]) => [id, [s, Number(k)]]));
  const monsterUnits = (s) => (map[`m:${s}:r0`] ? map[`m:${s}:r0`][2] / PX : C.RADIUS[s] ? Math.round(C.RADIUS[s] * (C.RADIUS[s] >= 24 ? 3.6 : 4.2)) : null);
  const FPX = 2;
  const SRC4 = join(here, "..", "src", "play", "atlas-foes.ts");
  const rects = {}, sheetOf = {}, sizes = {};
  for (const [zone, ids] of Object.entries(FOE_ZONES)) {
    const list = [];
    const put = (name, [defs, body], units) => { const w = Math.round(units * FPX), h = w; list.push({ name, svg: svg(w, h, defs, body), w, h }); };
    for (const id of ids) {
      if (!existsSync(join(PAINTED_DIR, `boss-${id}.png`)) || !looks[id]) continue;
      const [s, k] = looks[id];
      const base = monsterUnits(s);
      if (!base) throw new Error(`no size for ${id} (${s})`);
      const units = Math.round(base * k);
      for (const side of ["r", "l"]) {
        for (let f = 0; f < 2; f++) { const [d, b] = paintedFrame("boss", id, f, 2); put(`boss:${id}:${side}${f}`, [d, flipX(b, side === "l")], units); }
        for (const [pose, key] of [["wind", "w"], ["atk", "a"], ["dead", "d"]]) {
          const fr = paintedFrame("boss", `${id}-${pose}`, 0, 2);
          if (fr) put(`boss:${id}:${side}${key}`, [fr[0], flipX(fr[1], side === "l")], Math.round(units * (key === "d" ? 1.15 : 1.1)));
        }
      }
      sheetOf[id] = zone;
      const [d, b] = paintedFrame("boss", id, 0, 2);
      const [d2, plate] = rad([[0, "#3a3020"], [0.7, "#17130c"], [1, "#0b0a08"]], 0.5, 0.45, 0.6);
      await sharp(Buffer.from(svg(256, 256, d + d2, `<circle cx="50" cy="50" r="48" fill="${plate}" stroke="#d5ad57" stroke-width="2.4"/><g transform="translate(8 6) scale(0.84)">${b}</g>`))).png().toFile(join(OUT, "portraits", `${id}.png`));
    }
    if (!list.length) continue;
    list.sort((a, b) => b.h - a.h || b.w - a.w);
    const W4 = 4096;
    let px = 0, py = 0, sh = 0;
    for (const s of list) {
      if (px + s.w + PAD > W4) { px = 0; py += sh + PAD; sh = 0; }
      s.x = px; s.y = py; px += s.w + PAD; sh = Math.max(sh, s.h);
    }
    const H4 = Math.max(16, Math.ceil((py + sh) / 16) * 16);
    const layers4 = await Promise.all(list.map(async (s) => ({ input: await sharp(Buffer.from(s.svg)).png().toBuffer(), left: s.x, top: s.y })));
    await sharp({ create: { width: W4, height: H4, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(layers4).webp({ quality: 90, alphaQuality: 100, effort: 6 }).toFile(join(OUT, `atlas-foes-${zone}.webp`));
    for (const s of list) rects[s.name] = [s.x, s.y, s.w, s.h];
    sizes[zone] = [W4, H4];
    console.log(`foes atlas ${zone} ${W4}x${H4}, ${list.length} sprites`);
  }
  writeFileSync(SRC4, [
    "// Generated by mobile/scripts/gen-play-art.mjs. Do not edit by hand.",
    "// The named campaign foes' sheets (assets/play/atlas-foes-<zone>.webp), one per zone, loaded only for a run against one",
    "// of its foes: [x, y, width, height] at FOES_PX pixels per unit. Keys: boss:<id>:<side><0|1 idle, w wind-up, a the blow, d fallen>.",
    `export const FOES_PX = ${FPX};`,
    "export const FOES_ATLAS: Readonly<Record<string, readonly [number, number, number, number]>> = {",
    Object.entries(rects).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `  ${JSON.stringify(k)}: [${v.join(", ")}]`).join(",\n"),
    "};",
    "/** Which zone's sheet holds each foe. */",
    `export const FOE_SHEET: Readonly<Record<string, string>> = ${JSON.stringify(sheetOf)};`,
    ""
  ].join("\n"));
  // the sheets' files, one literal require each (Metro needs literal paths); imported by the game screen only
  writeFileSync(join(here, "..", "src", "play", "foe-sheets.ts"), [
    "// Generated by mobile/scripts/gen-play-art.mjs. Do not edit by hand.",
    "/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */",
    "/** Each zone's named-foe sheet (see atlas-foes.ts). */",
    "export const FOE_SHEET_FILES: Readonly<Record<string, number>> = {",
    Object.keys(sizes).map((z) => `  ${z}: require("../../assets/play/atlas-foes-${z}.webp") as number`).join(",\n"),
    "};",
    "/** The named foes' own portraits. */",
    "export const FOE_PORTRAITS: Readonly<Record<string, number>> = {",
    Object.keys(sheetOf).map((id) => `  ${id}: require("../../assets/play/portraits/${id}.png") as number`).join(",\n"),
    "};",
    ""
  ].join("\n"));
}
