// Daily Dungeon Run pictures (docs/plans/DAILY_DUNGEON_RUN.md section 7): one scene per room enemy and boss, one per hero.
// Original art generated here as layered SVG (sky, ridges, fog, a silhouette with glowing eyes, particles, vignette, grain), the
// way the first Guilded Clash scenes were made (docs/plans/app-tcg-art/make-samples.mjs). No Blizzard art, logos or traced shapes,
// no text in the pictures. Painted versions can replace these files under the same names.
// Run from the repo root: node mobile/scripts/gen-play-art.mjs  (REPO_NODE_MODULES=<a node_modules with sharp> if needed)
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { mkdirSync } from "node:fs";

const require = createRequire(process.env.REPO_NODE_MODULES ? `${process.env.REPO_NODE_MODULES}/x.js` : import.meta.url);
const sharp = require("sharp");
const out = fileURLToPath(new URL("../assets/play/", import.meta.url));
mkdirSync(out, { recursive: true });

const W = 720, H = 405;
const rng = (seed) => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
const hash = (text) => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const f = (n) => n.toFixed(1);

const THEMES = {
  1: { sky: ["#0d1416", "#1d2b2c", "#3b4a44"], glow: "#7fd0c0", ridge: ["#141c1b", "#0b100f"], fog: "#9fb8b0", eye: "#c8ff6a" },
  2: { sky: ["#140f0a", "#2e2312", "#5a3a17"], glow: "#ff9b45", ridge: ["#1d150c", "#0e0a06"], fog: "#c79a62", eye: "#ffb347" },
  3: { sky: ["#0c0b18", "#1c1a36", "#3c2f5e"], glow: "#9e8cff", ridge: ["#141228", "#0a0915"], fog: "#8f86c0", eye: "#e0d4ff" },
  4: { sky: ["#120606", "#33100c", "#6b1d12"], glow: "#ffcf5a", ridge: ["#1e0907", "#0d0403"], fog: "#d0705a", eye: "#fff0a0" }
};

// Which silhouette each enemy gets.
const ENEMIES = {
  crypt_rats: [1, "rats"], bog_lurker: [1, "lurker"], bandit_cutthroat: [1, "hooded"], cinder_imp: [1, "imp"], thornback_boar: [1, "beast"],
  bone_archer: [2, "archer"], ash_cultist: [2, "hooded"], mire_hag: [2, "hag"], grave_hound: [2, "beast"], rust_golem: [2, "golem"],
  barrow_knight: [3, "knight"], venomweaver: [3, "spider"], storm_harpy: [3, "winged"], ogre_brute: [3, "ogre"],
  ember_abbot: [4, "hooded"], mother_ysolde: [4, "spider"], drowned_warden: [4, "knight"], old_grimjaw: [4, "ogre"], countess_vael: [4, "winged"]
};

function ridge(r, baseY, amp, color, step = 30) {
  let d = `M-10 ${H + 10} L-10 ${f(baseY)}`;
  for (let x = -10; x <= W + 40; x += step) d += ` L${x} ${f(baseY - r() * amp)}`;
  return `<path d="${d} L${W + 40} ${H + 10} Z" fill="${color}"/>`;
}
function fog(r, y, color, opacity, bands = 6) {
  let s = "";
  for (let i = 0; i < bands; i++) s += `<ellipse cx="${f(r() * W)}" cy="${f(y + (r() - 0.5) * 30)}" rx="${f(120 + r() * 160)}" ry="${f(12 + r() * 18)}" fill="${color}" opacity="${f(opacity * (0.5 + r() * 0.5))}" filter="url(#blur)"/>`;
  return s;
}
function particles(r, count, color, y0 = 0, y1 = H) {
  let s = "";
  for (let i = 0; i < count; i++) s += `<circle cx="${f(r() * W)}" cy="${f(y0 + r() * (y1 - y0))}" r="${f(0.6 + r() * 2.2)}" fill="${color}" opacity="${f(0.25 + r() * 0.6)}" filter="url(#soft)"/>`;
  return s;
}
const eyes = (x, y, gap, size, color) => `<g filter="url(#soft)"><circle cx="${f(x - gap)}" cy="${f(y)}" r="${f(size)}" fill="${color}"/><circle cx="${f(x + gap)}" cy="${f(y)}" r="${f(size)}" fill="${color}"/></g>`
  + `<circle cx="${f(x - gap)}" cy="${f(y)}" r="${f(size * 0.45)}" fill="#fff"/><circle cx="${f(x + gap)}" cy="${f(y)}" r="${f(size * 0.45)}" fill="#fff"/>`;

/** The creature, centred at (cx, floor), in a near-black with a rim of the theme's glow. */
function creature(kind, cx, floor, scale, theme, r) {
  const body = "#060505";
  const rim = `stroke="${theme.glow}" stroke-opacity="0.55" stroke-width="2.5"`;
  const s = scale;
  switch (kind) {
    case "rats": {
      let g = "";
      for (let i = 0; i < 5; i++) {
        const x = cx + (i - 2) * 70 * s + (r() - 0.5) * 30, y = floor - (i % 2) * 10;
        g += `<path d="M${f(x - 40 * s)} ${f(y)} Q${f(x - 30 * s)} ${f(y - 38 * s)} ${f(x + 10 * s)} ${f(y - 34 * s)} Q${f(x + 40 * s)} ${f(y - 28 * s)} ${f(x + 44 * s)} ${f(y - 8 * s)} L${f(x + 44 * s)} ${f(y)} Z" fill="${body}" ${rim}/>`;
        g += `<path d="M${f(x - 40 * s)} ${f(y - 4)} Q${f(x - 80 * s)} ${f(y - 2)} ${f(x - 95 * s)} ${f(y - 20 * s)}" fill="none" stroke="${body}" stroke-width="4"/>`;
        g += eyes(x + 30 * s, y - 20 * s, 6 * s, 3.2 * s, theme.eye);
      }
      return g;
    }
    case "beast":
      return `<path d="M${f(cx - 150 * s)} ${f(floor)} L${f(cx - 140 * s)} ${f(floor - 70 * s)} Q${f(cx - 120 * s)} ${f(floor - 150 * s)} ${f(cx - 20 * s)} ${f(floor - 150 * s)} Q${f(cx + 60 * s)} ${f(floor - 165 * s)} ${f(cx + 110 * s)} ${f(floor - 120 * s)} L${f(cx + 160 * s)} ${f(floor - 90 * s)} Q${f(cx + 170 * s)} ${f(floor - 60 * s)} ${f(cx + 130 * s)} ${f(floor - 50 * s)} L${f(cx + 110 * s)} ${f(floor)} L${f(cx + 80 * s)} ${f(floor)} L${f(cx + 70 * s)} ${f(floor - 50 * s)} L${f(cx - 90 * s)} ${f(floor - 50 * s)} L${f(cx - 100 * s)} ${f(floor)} Z" fill="${body}" ${rim}/>`
        + `<path d="M${f(cx + 120 * s)} ${f(floor - 70 * s)} Q${f(cx + 160 * s)} ${f(floor - 70 * s)} ${f(cx + 170 * s)} ${f(floor - 105 * s)}" fill="none" stroke="#e8dcc0" stroke-width="${f(5 * s)}" stroke-linecap="round"/>`
        + eyes(cx + 105 * s, floor - 110 * s, 12 * s, 5 * s, theme.eye);
    case "lurker":
      return `<path d="M${f(cx - 220 * s)} ${f(floor)} Q${f(cx - 120 * s)} ${f(floor - 130 * s)} ${f(cx)} ${f(floor - 120 * s)} Q${f(cx + 130 * s)} ${f(floor - 130 * s)} ${f(cx + 220 * s)} ${f(floor)} Z" fill="${body}" ${rim}/>`
        + `<path d="M${f(cx - 60 * s)} ${f(floor - 45 * s)} Q${f(cx)} ${f(floor - 80 * s)} ${f(cx + 60 * s)} ${f(floor - 45 * s)}" fill="none" stroke="${theme.glow}" stroke-opacity="0.6" stroke-width="3"/>`
        + eyes(cx, floor - 90 * s, 26 * s, 6 * s, theme.eye);
    case "imp":
      return `<path d="M${f(cx - 60 * s)} ${f(floor)} Q${f(cx - 70 * s)} ${f(floor - 110 * s)} ${f(cx - 40 * s)} ${f(floor - 150 * s)} L${f(cx - 70 * s)} ${f(floor - 210 * s)} L${f(cx - 20 * s)} ${f(floor - 170 * s)} Q${f(cx)} ${f(floor - 180 * s)} ${f(cx + 20 * s)} ${f(floor - 170 * s)} L${f(cx + 70 * s)} ${f(floor - 210 * s)} L${f(cx + 40 * s)} ${f(floor - 150 * s)} Q${f(cx + 70 * s)} ${f(floor - 110 * s)} ${f(cx + 60 * s)} ${f(floor)} Z" fill="${body}" ${rim}/>`
        + `<circle cx="${f(cx + 110 * s)}" cy="${f(floor - 120 * s)}" r="${f(22 * s)}" fill="${theme.glow}" opacity="0.8" filter="url(#soft)"/>`
        + eyes(cx, floor - 140 * s, 14 * s, 5 * s, theme.eye);
    case "golem":
      return `<path d="M${f(cx - 120 * s)} ${f(floor)} L${f(cx - 110 * s)} ${f(floor - 120 * s)} L${f(cx - 150 * s)} ${f(floor - 180 * s)} L${f(cx - 70 * s)} ${f(floor - 220 * s)} L${f(cx - 40 * s)} ${f(floor - 290 * s)} L${f(cx + 40 * s)} ${f(floor - 290 * s)} L${f(cx + 70 * s)} ${f(floor - 220 * s)} L${f(cx + 150 * s)} ${f(floor - 180 * s)} L${f(cx + 110 * s)} ${f(floor - 120 * s)} L${f(cx + 120 * s)} ${f(floor)} Z" fill="${body}" ${rim}/>`
        + `<path d="M${f(cx - 50 * s)} ${f(floor - 160 * s)} L${f(cx - 10 * s)} ${f(floor - 120 * s)} L${f(cx + 30 * s)} ${f(floor - 180 * s)}" fill="none" stroke="${theme.glow}" stroke-width="3" opacity="0.8"/>`
        + eyes(cx, floor - 255 * s, 16 * s, 5 * s, theme.eye);
    case "spider": {
      let legs = "";
      for (let i = 0; i < 4; i++) for (const side of [-1, 1]) {
        const a = -30 + i * 22;
        const kx = cx + side * (120 + i * 18) * s, ky = floor - (150 - i * 10) * s;
        legs += `<path d="M${f(cx + side * 40 * s)} ${f(floor - 90 * s)} L${f(kx)} ${f(ky)} L${f(cx + side * (170 + i * 26 + a) * s)} ${f(floor)}" fill="none" stroke="${body}" stroke-width="${f(9 * s)}" stroke-linejoin="round"/>`;
      }
      return legs + `<ellipse cx="${f(cx)}" cy="${f(floor - 110 * s)}" rx="${f(80 * s)}" ry="${f(64 * s)}" fill="${body}" ${rim}/><ellipse cx="${f(cx)}" cy="${f(floor - 60 * s)}" rx="${f(50 * s)}" ry="${f(40 * s)}" fill="${body}" ${rim}/>`
        + eyes(cx - 16 * s, floor - 70 * s, 9 * s, 4 * s, theme.eye) + eyes(cx + 16 * s, floor - 60 * s, 9 * s, 3 * s, theme.eye);
    }
    case "winged": {
      const wing = (side) => `<path d="M${f(cx + side * 30 * s)} ${f(floor - 200 * s)} Q${f(cx + side * 180 * s)} ${f(floor - 330 * s)} ${f(cx + side * 300 * s)} ${f(floor - 260 * s)} L${f(cx + side * 240 * s)} ${f(floor - 220 * s)} L${f(cx + side * 260 * s)} ${f(floor - 180 * s)} L${f(cx + side * 190 * s)} ${f(floor - 160 * s)} L${f(cx + side * 200 * s)} ${f(floor - 120 * s)} Q${f(cx + side * 100 * s)} ${f(floor - 150 * s)} ${f(cx + side * 40 * s)} ${f(floor - 130 * s)} Z" fill="${body}" ${rim}/>`;
      return wing(-1) + wing(1) + hooded(cx, floor, s * 0.95, body, rim, theme);
    }
    case "archer":
      return hooded(cx, floor, s, body, rim, theme)
        + `<path d="M${f(cx + 90 * s)} ${f(floor - 260 * s)} Q${f(cx + 150 * s)} ${f(floor - 160 * s)} ${f(cx + 90 * s)} ${f(floor - 60 * s)}" fill="none" stroke="${body}" stroke-width="${f(7 * s)}"/>`
        + `<path d="M${f(cx + 90 * s)} ${f(floor - 260 * s)} L${f(cx + 90 * s)} ${f(floor - 60 * s)}" stroke="${theme.glow}" stroke-opacity="0.6" stroke-width="1.5"/>`;
    case "hag":
      return hooded(cx, floor, s, body, rim, theme)
        + `<path d="M${f(cx - 110 * s)} ${f(floor)} L${f(cx - 100 * s)} ${f(floor - 300 * s)}" stroke="${body}" stroke-width="${f(8 * s)}"/><circle cx="${f(cx - 100 * s)}" cy="${f(floor - 305 * s)}" r="${f(14 * s)}" fill="${theme.glow}" filter="url(#soft)"/>`;
    case "knight":
      return `<path d="M${f(cx - 100 * s)} ${f(floor)} L${f(cx - 90 * s)} ${f(floor - 170 * s)} L${f(cx - 120 * s)} ${f(floor - 210 * s)} L${f(cx - 60 * s)} ${f(floor - 230 * s)} L${f(cx - 40 * s)} ${f(floor - 300 * s)} Q${f(cx)} ${f(floor - 330 * s)} ${f(cx + 40 * s)} ${f(floor - 300 * s)} L${f(cx + 60 * s)} ${f(floor - 230 * s)} L${f(cx + 120 * s)} ${f(floor - 210 * s)} L${f(cx + 90 * s)} ${f(floor - 170 * s)} L${f(cx + 100 * s)} ${f(floor)} Z" fill="${body}" ${rim}/>`
        + `<rect x="${f(cx - 26 * s)}" y="${f(floor - 285 * s)}" width="${f(52 * s)}" height="${f(6 * s)}" fill="${theme.eye}" filter="url(#soft)"/>`
        + `<path d="M${f(cx + 140 * s)} ${f(floor - 330 * s)} L${f(cx + 140 * s)} ${f(floor - 20 * s)}" stroke="#9aa3ad" stroke-width="${f(8 * s)}"/><path d="M${f(cx + 115 * s)} ${f(floor - 90 * s)} L${f(cx + 165 * s)} ${f(floor - 90 * s)}" stroke="${body}" stroke-width="${f(10 * s)}"/>`;
    case "ogre":
      return `<path d="M${f(cx - 160 * s)} ${f(floor)} Q${f(cx - 190 * s)} ${f(floor - 200 * s)} ${f(cx - 110 * s)} ${f(floor - 250 * s)} Q${f(cx - 60 * s)} ${f(floor - 330 * s)} ${f(cx)} ${f(floor - 320 * s)} Q${f(cx + 60 * s)} ${f(floor - 330 * s)} ${f(cx + 110 * s)} ${f(floor - 250 * s)} Q${f(cx + 190 * s)} ${f(floor - 200 * s)} ${f(cx + 160 * s)} ${f(floor)} Z" fill="${body}" ${rim}/>`
        + `<path d="M${f(cx + 150 * s)} ${f(floor - 60 * s)} L${f(cx + 250 * s)} ${f(floor - 240 * s)}" stroke="${body}" stroke-width="${f(26 * s)}" stroke-linecap="round"/>`
        + eyes(cx, floor - 265 * s, 20 * s, 6 * s, theme.eye);
    default:
      return hooded(cx, floor, s, body, rim, theme);
  }
}
function hooded(cx, floor, s, body, rim, theme) {
  return `<path d="M${f(cx - 110 * s)} ${f(floor)} Q${f(cx - 90 * s)} ${f(floor - 160 * s)} ${f(cx - 60 * s)} ${f(floor - 230 * s)} Q${f(cx - 50 * s)} ${f(floor - 320 * s)} ${f(cx)} ${f(floor - 330 * s)} Q${f(cx + 50 * s)} ${f(floor - 320 * s)} ${f(cx + 60 * s)} ${f(floor - 230 * s)} Q${f(cx + 90 * s)} ${f(floor - 160 * s)} ${f(cx + 110 * s)} ${f(floor)} Z" fill="${body}" ${rim}/>`
    + `<ellipse cx="${f(cx)}" cy="${f(floor - 270 * s)}" rx="${f(30 * s)}" ry="${f(36 * s)}" fill="#000"/>`
    + eyes(cx, floor - 275 * s, 11 * s, 4 * s, theme.eye);
}

function defs(theme) {
  return `<defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${theme.sky[0]}"/><stop offset="0.6" stop-color="${theme.sky[1]}"/><stop offset="1" stop-color="${theme.sky[2]}"/></linearGradient>
    <radialGradient id="vig" cx="0.5" cy="0.45" r="0.75"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.85"/></radialGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="14"/></filter>
    <filter id="soft"><feGaussianBlur stdDeviation="2.4"/></filter>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0.09 0"/></filter>
  </defs>`;
}

function scene(id, tier, kind) {
  const theme = THEMES[tier];
  const r = rng(hash(id));
  const glowX = W * (0.3 + r() * 0.4);
  const floor = H - 40;
  const scale = tier === 4 ? 1.05 : kind === "rats" ? 1.5 : 0.85;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs(theme)}
    <rect width="${W}" height="${H}" fill="url(#sky)"/>
    <circle cx="${f(glowX)}" cy="${f(H * 0.42)}" r="${tier === 4 ? 190 : 140}" fill="${theme.glow}" opacity="${tier === 4 ? 0.32 : 0.22}" filter="url(#blur)"/>
    ${ridge(r, H * 0.62, 70, theme.ridge[0], 40)}${fog(r, H * 0.66, theme.fog, 0.22)}
    ${ridge(r, H * 0.78, 40, theme.ridge[1], 26)}
    ${creature(kind, W / 2 + (r() - 0.5) * 60, floor, scale, theme, r)}
    <rect y="${floor - 6}" width="${W}" height="${H - floor + 6}" fill="#050403" opacity="0.85"/>
    ${fog(r, floor - 4, theme.fog, 0.18, 5)}
    ${particles(r, tier === 4 ? 90 : 55, theme.glow)}
    <rect width="${W}" height="${H}" fill="url(#vig)"/><rect width="${W}" height="${H}" filter="url(#grain)"/>
  </svg>`;
}

function heroScene(id) {
  const theme = { warrior: THEMES[2], mage: THEMES[3], rogue: THEMES[1] }[id];
  const r = rng(hash(id));
  const cx = W / 2, cy = H / 2 + 10;
  const steel = "#c9ced6";
  const emblem = {
    warrior: `<circle cx="${cx}" cy="${cy}" r="92" fill="#1a120b" stroke="${theme.glow}" stroke-width="5"/><circle cx="${cx}" cy="${cy}" r="58" fill="none" stroke="#000" stroke-opacity="0.5" stroke-width="3"/><circle cx="${cx}" cy="${cy}" r="20" fill="${theme.glow}"/>`
      + [-1, 1].map((side) => `<g transform="translate(${cx} ${cy}) rotate(${side * 40})"><rect x="-6" y="-170" width="12" height="230" rx="3" fill="${steel}"/><rect x="-26" y="54" width="52" height="10" fill="#6a4a2a"/><rect x="-5" y="64" width="10" height="44" fill="#3a2615"/></g>`).join(""),
    mage: `<path d="M${cx - 8} ${cy + 150} L${cx - 4} ${cy - 120} L${cx + 4} ${cy - 120} L${cx + 8} ${cy + 150} Z" fill="#3a2a52"/>`
      + `<circle cx="${cx}" cy="${cy - 140}" r="70" fill="${theme.glow}" opacity="0.35" filter="url(#blur)"/><circle cx="${cx}" cy="${cy - 140}" r="28" fill="#e9e2ff" filter="url(#soft)"/>`
      + Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 2; return `<circle cx="${f(cx + Math.cos(a) * 70)}" cy="${f(cy - 140 + Math.sin(a) * 70)}" r="5" fill="${theme.eye}" filter="url(#soft)"/>`; }).join(""),
    rogue: `<circle cx="${cx + 120}" cy="${cy - 110}" r="54" fill="#e6f0e8" opacity="0.85"/><circle cx="${cx + 142}" cy="${cy - 124}" r="50" fill="${theme.sky[1]}"/>`
      + [-1, 1].map((side) => `<g transform="translate(${cx} ${cy}) rotate(${side * 32})"><path d="M0 -150 L12 -40 L-12 -40 Z" fill="${steel}"/><rect x="-24" y="-42" width="48" height="8" fill="#2c3a2f"/><rect x="-5" y="-34" width="10" height="44" fill="#1a1a1a"/></g>`).join("")
  }[id];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs(theme)}
    <rect width="${W}" height="${H}" fill="url(#sky)"/>
    <circle cx="${cx}" cy="${cy}" r="170" fill="${theme.glow}" opacity="0.25" filter="url(#blur)"/>
    ${ridge(r, H * 0.8, 40, theme.ridge[1], 30)}
    ${emblem}
    ${particles(r, 60, theme.glow)}
    <rect width="${W}" height="${H}" fill="url(#vig)"/><rect width="${W}" height="${H}" filter="url(#grain)"/>
  </svg>`;
}

const jobs = [
  ...Object.entries(ENEMIES).map(([id, [tier, kind]]) => [`${id}.webp`, scene(id, tier, kind)]),
  ...["warrior", "mage", "rogue"].map((id) => [`hero-${id}.webp`, heroScene(id)])
];
for (const [file, svg] of jobs) await sharp(Buffer.from(svg)).webp({ quality: 72 }).toFile(`${out}${file}`);
console.log(`Wrote ${jobs.length} pictures to ${out}`);
