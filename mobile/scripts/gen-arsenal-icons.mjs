// Trash Pull 1.3's arsenal: the level-up card icons of its four weapons and two relics, drawn as SVG in code and rendered by
// sharp in the same frame as gen-play-art.mjs's icons (that script redraws the whole atlas, so these six live here).
//
// Run from the repo root after a change: node mobile/scripts/gen-arsenal-icons.mjs
// Writes mobile/assets/play/icons/<id>.png for rime_glaive, frost_nova, storm_totem, hunting_spirits, frost_sigil, spirit_bell.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const sharp = require("sharp");
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "play", "icons");
const INK = "#160f0c";

let gid = 0;
const uid = (p) => `${p}${++gid}`;
function rad(stops, cx = 0.5, cy = 0.5, r = 0.5) {
  const id = uid("r");
  const s = stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("");
  return [`<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${s}</radialGradient>`, `url(#${id})`];
}
function lin(stops, x1 = 0, y1 = 0, x2 = 0, y2 = 1) {
  const id = uid("g");
  const s = stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("");
  return [`<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${s}</linearGradient>`, `url(#${id})`];
}
const svg = (w, h, defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 100 100"><defs>${defs}</defs>${body}</svg>`;
const ol = (w = 2.6) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
/** The card frame of gen-play-art.mjs: a dark rounded plate with a gold rim. */
function frame(defs, inner, rim = "#d5ad57") {
  const [d, bg] = rad([[0, "#2a2418"], [1, "#0e0c08"]], 0.5, 0.35, 0.8);
  return [defs + d, `<rect x="4" y="4" width="92" height="92" rx="18" fill="${bg}" stroke="${rim}" stroke-width="3"/>${inner}`];
}
/** A six-armed snowflake of radius r at (cx, cy). */
const flake = (cx, cy, r, color, w) => {
  let p = "";
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    const bx = cx + Math.cos(a) * r * 0.55, by = cy + Math.sin(a) * r * 0.55;
    p += `M${cx} ${cy} L${x.toFixed(1)} ${y.toFixed(1)} `;
    for (const s of [-1, 1]) {
      const b = a + s * 0.7;
      p += `M${bx.toFixed(1)} ${by.toFixed(1)} L${(bx + Math.cos(b) * r * 0.3).toFixed(1)} ${(by + Math.sin(b) * r * 0.3).toFixed(1)} `;
    }
  }
  return `<path d="${p}" stroke="${INK}" stroke-width="${w + 2.4}" stroke-linecap="round" fill="none"/><path d="${p}" stroke="${color}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
};

const ICONS = {
  rime_glaive: () => {
    const [d, ice] = lin([[0, "#f4fbff"], [0.5, "#9ddcff"], [1, "#3f8fd6"]], 0, 0, 1, 1);
    const blade = `<path d="M46 48 Q56 14 88 16 Q72 32 64 56 Z" fill="${ice}" ${ol(2.4)}/>`;
    return frame(d, `<path d="M18 74 Q14 40 40 22" stroke="#a8d8ff" stroke-width="3" fill="none" opacity="0.55" stroke-linecap="round"/><path d="M82 26 Q86 60 60 78" stroke="#a8d8ff" stroke-width="3" fill="none" opacity="0.55" stroke-linecap="round"/>`
      + `<g transform="translate(50 50) scale(0.8) translate(-50 -50)">${[0, 120, 240].map((r) => `<g transform="rotate(${r} 50 50)">${blade}</g>`).join("")}</g>`
      + `<circle cx="50" cy="50" r="9" fill="#2a4a6a" ${ol(2.4)}/><circle cx="50" cy="50" r="4" fill="#cfefff"/>`);
  },
  frost_nova: () => {
    const [d, glow] = rad([[0, "#e8f8ff", 0.95], [0.45, "#7fd0ff", 0.55], [1, "#2a70c0", 0]]);
    return frame(d, `<circle cx="50" cy="50" r="40" fill="${glow}"/><circle cx="50" cy="50" r="34" fill="none" stroke="#bfe8ff" stroke-width="3" stroke-dasharray="7 5" opacity="0.85"/>`
      + flake(50, 50, 24, "#f2fbff", 4)
      + [0, 60, 120, 180, 240, 300].map((a) => { const r = (a * Math.PI) / 180; return `<path d="M${(50 + Math.cos(r) * 36).toFixed(1)} ${(50 + Math.sin(r) * 36).toFixed(1)} l${(Math.cos(r) * 8).toFixed(1)} ${(Math.sin(r) * 8).toFixed(1)}" stroke="#e8f8ff" stroke-width="3" stroke-linecap="round"/>`; }).join(""));
  },
  storm_totem: () => {
    const [d, wood] = lin([[0, "#9a6a3e"], [1, "#5a3a20"]], 0, 0, 1, 0);
    const [d2, sky] = rad([[0, "#dff0ff", 0.9], [1, "#4a8aff", 0]]);
    return frame(d + d2, `<circle cx="50" cy="26" r="20" fill="${sky}"/>`
      + `<path d="M38 84 V36 Q38 30 44 30 H56 Q62 30 62 36 V84 Z" fill="${wood}" ${ol(3)}/>`
      + `<path d="M38 50 H62 M38 66 H62" stroke="${INK}" stroke-width="2.4"/>`
      + `<circle cx="45" cy="42" r="3" fill="#7fd0ff"/><circle cx="55" cy="42" r="3" fill="#7fd0ff"/><path d="M44 58 Q50 62 56 58" stroke="#e8c06a" stroke-width="2.6" fill="none"/>`
      + `<path d="M30 80 H70" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`
      + `<path d="M52 8 L44 24 L52 24 L46 36" stroke="#5a9aff" stroke-width="9" fill="none" stroke-linejoin="round" opacity="0.5"/><path d="M52 8 L44 24 L52 24 L46 36" stroke="#fff" stroke-width="3.6" fill="none" stroke-linejoin="round"/>`
      + `<path d="M70 30 L80 24 M72 40 L84 40 M20 24 L30 30 M16 40 L28 40" stroke="#a8d8ff" stroke-width="2.6" stroke-linecap="round"/>`);
  },
  hunting_spirits: () => {
    const [d, wisp] = rad([[0, "#f2fff8"], [0.5, "#8ff0c8"], [1, "#2aa080", 0]]);
    const one = (x, y, s, rot) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><path d="M0 0 Q-26 4 -40 -6 Q-24 -2 -18 -10 Q-30 -14 -36 -24 Q-16 -14 0 -12 Z" fill="#6fe0b0" opacity="0.55"/><circle cx="0" cy="-6" r="11" fill="${wisp}"/><circle cx="-3" cy="-8" r="2" fill="${INK}"/><circle cx="4" cy="-8" r="2" fill="${INK}"/></g>`;
    return frame(d, one(66, 40, 1.05, -15) + one(40, 66, 0.8, 10) + one(74, 74, 0.6, -30)
      + `<circle cx="22" cy="28" r="2" fill="#bfffe0"/><circle cx="30" cy="44" r="1.6" fill="#bfffe0"/><circle cx="84" cy="56" r="1.8" fill="#bfffe0"/>`);
  },
  frost_sigil: () => {
    const [d, stone] = rad([[0, "#3a5a7a"], [1, "#16263a"]], 0.5, 0.4, 0.7);
    let hex = "";
    for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 - Math.PI / 2; hex += `${i ? "L" : "M"}${(50 + Math.cos(a) * 34).toFixed(1)} ${(50 + Math.sin(a) * 34).toFixed(1)} `; }
    return frame(d, `<path d="${hex}Z" fill="${stone}" ${ol(3)}/><path d="${hex}Z" fill="none" stroke="#8fd0ee" stroke-width="1.6" transform="translate(50 50) scale(0.82) translate(-50 -50)"/>`
      + flake(50, 50, 18, "#cfefff", 3)
      + `<circle cx="50" cy="50" r="5" fill="#e8f8ff"/>`);
  },
  spirit_bell: () => {
    const [d, brass] = lin([[0, "#fff2b0"], [0.5, "#d8a838"], [1, "#8a5a10"]], 0, 0, 1, 1);
    return frame(d, `<path d="M18 46 Q12 56 18 66 M10 40 Q0 56 10 72 M82 46 Q88 56 82 66 M90 40 Q100 56 90 72" stroke="#8ff0c8" stroke-width="3" fill="none" stroke-linecap="round" opacity="0.8"/>`
      + `<path d="M50 14 v8" stroke="#c9a24c" stroke-width="4" stroke-linecap="round"/>`
      + `<path d="M50 22 Q30 22 30 46 Q30 62 22 72 H78 Q70 62 70 46 Q70 22 50 22 Z" fill="${brass}" ${ol(3)}/>`
      + `<path d="M36 46 Q36 30 48 28" stroke="#fff8d8" stroke-width="3" fill="none" opacity="0.7" stroke-linecap="round"/>`
      + `<path d="M22 72 H78" stroke="${INK}" stroke-width="3"/><circle cx="50" cy="78" r="6" fill="#b8862a" ${ol(2.4)}/>`);
  }
};

mkdirSync(OUT, { recursive: true });
for (const [id, fn] of Object.entries(ICONS)) {
  // painted (assets/play/painted/icon-<id>.png), in gen-play-art.mjs's frame; the drawing is the fallback
  const pic = join(OUT, "..", "painted", `icon-${id}.png`);
  if (existsSync(pic)) {
    const b64 = readFileSync(pic).toString("base64");
    const body = `<defs><clipPath id="c"><rect x="5" y="5" width="90" height="90" rx="16"/></clipPath></defs><g clip-path="url(#c)"><image href="data:image/png;base64,${b64}" x="5" y="5" width="90" height="90" preserveAspectRatio="xMidYMid slice"/></g><rect x="5" y="5" width="90" height="90" rx="16" fill="none" stroke="#000" stroke-width="4" opacity="0.6"/><rect x="4" y="4" width="92" height="92" rx="18" fill="none" stroke="#d5ad57" stroke-width="3"/>`;
    await sharp(Buffer.from(svg(160, 160, "", body))).png().toFile(join(OUT, `${id}.png`));
    console.log(`icons/${id}.png (painted)`);
    continue;
  }
  const [d, b] = fn();
  await sharp(Buffer.from(svg(160, 160, d, b))).png().toFile(join(OUT, `${id}.png`));
  console.log(`icons/${id}.png`);
}
