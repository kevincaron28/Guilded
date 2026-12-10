// Trash Pull brand art (standalone Daily Dungeon Run game, docs/plans/DAILY_DUNGEON_RUN.md section 9): app icon, adaptive
// icon layers, splash, the in-app logo and the Play store images. All original, drawn here as SVG and rendered by sharp:
// no Blizzard names, art or logos. Fonts: Pirata One and Carlito (both SIL Open Font License, in site/fonts); install them
// for fontconfig before running (copy to ~/.fonts and run fc-cache), or the text falls back to a system serif.
//   node scripts/gen-game-brand.mjs
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const sharp = require("sharp");
const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "assets", "game");
const store = join(here, "..", "store", "trash-pull");
mkdirSync(out, { recursive: true });
mkdirSync(store, { recursive: true });

const GOLD = `<linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1b8"/><stop offset=".45" stop-color="#f2c24f"/><stop offset="1" stop-color="#a8681c"/></linearGradient>`;
const FLAME = `<radialGradient id="flame" cx=".5" cy=".6" r=".5"><stop offset="0" stop-color="#f4ffd8"/><stop offset=".35" stop-color="#9dff6a"/><stop offset="1" stop-color="#2fae4a" stop-opacity="0"/></radialGradient>`;
const GLOW = `<radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#8dff7a" stop-opacity=".55"/><stop offset=".5" stop-color="#3fbf5a" stop-opacity=".18"/><stop offset="1" stop-color="#0b0712" stop-opacity="0"/></radialGradient>`;
const BG = `<radialGradient id="bg" cx=".5" cy=".42" r=".75"><stop offset="0" stop-color="#3a2552"/><stop offset=".55" stop-color="#1a1028"/><stop offset="1" stop-color="#07040c"/></radialGradient>`;

/** Glowing eyes in the dark: the trash pack waiting to be pulled. */
const eyes = (x, y, s, color = "#ff4d3a") => `<g transform="translate(${x} ${y}) scale(${s})">
  <ellipse cx="-14" cy="0" rx="9" ry="6" fill="${color}"/><ellipse cx="14" cy="0" rx="9" ry="6" fill="${color}"/>
  <ellipse cx="-14" cy="0" rx="20" ry="14" fill="${color}" opacity=".18"/><ellipse cx="14" cy="0" rx="20" ry="14" fill="${color}" opacity=".18"/></g>`;

/** The lantern on its chain, centred on (0,0), about 520 units tall. */
const lantern = () => `<g>
  <circle cx="0" cy="40" r="330" fill="url(#glow)"/>
  <path d="M0 -300 v70" stroke="url(#gold)" stroke-width="16" stroke-linecap="round"/>
  <circle cx="0" cy="-318" r="26" fill="none" stroke="url(#gold)" stroke-width="14"/>
  <path d="M-92 -200 h184 l-26 -36 h-132 z" fill="url(#gold)" stroke="#3a2306" stroke-width="8" stroke-linejoin="round"/>
  <rect x="-110" y="-200" width="220" height="36" rx="10" fill="url(#gold)" stroke="#3a2306" stroke-width="8"/>
  <path d="M-96 -164 L-112 160 H112 L96 -164 Z" fill="#14201a" stroke="#3a2306" stroke-width="10" stroke-linejoin="round"/>
  <ellipse cx="0" cy="40" rx="70" ry="120" fill="url(#flame)"/>
  <path d="M0 140 C-60 90 -40 20 -8 -40 C-4 0 20 10 18 -30 C60 30 58 100 0 140 Z" fill="#c8ff8a" opacity=".95"/>
  <path d="M0 128 C-26 100 -18 60 0 30 C14 62 24 96 0 128 Z" fill="#fbffe8"/>
  <path d="M-96 -164 L-112 160 M96 -164 L112 160 M-34 -164 L-38 160 M34 -164 L38 160" stroke="url(#gold)" stroke-width="16" stroke-linecap="round"/>
  <rect x="-132" y="152" width="264" height="44" rx="12" fill="url(#gold)" stroke="#3a2306" stroke-width="8"/>
  <path d="M-70 196 L-50 236 H50 L70 196" fill="url(#gold)" stroke="#3a2306" stroke-width="8" stroke-linejoin="round"/>
</g>`;

const defs = `<defs>${GOLD}${FLAME}${GLOW}${BG}</defs>`;

/** Square app art: the lantern and the pack's eyes on the crypt-purple background. `pad` shrinks it into the adaptive safe zone. */
function iconSvg(size, { background = true, scale = 1 } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${defs}
  ${background ? `<rect width="1024" height="1024" fill="url(#bg)"/>` : ""}
  <g transform="translate(512 540) scale(${scale})">
    ${eyes(-330, 230, 1.1)}${eyes(330, 170, 1.0, "#ffb347")}${eyes(-250, -230, .8, "#b78cff")}${eyes(300, -260, .7)}
    <g transform="scale(1.05)">${lantern()}</g>
  </g></svg>`;
}

const title = (x, y, size, anchor = "middle") => `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Pirata One" font-size="${size}"
  fill="url(#gold)" stroke="#1a0d02" stroke-width="${size / 9}" paint-order="stroke" stroke-linejoin="round" letter-spacing="${size / 40}">Trash Pull</text>`;
const tagline = (x, y, size, text, anchor = "middle") => `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Carlito" font-weight="bold" font-size="${size}"
  fill="#d9c7ff" letter-spacing="${size / 4}">${text}</text>`;

async function png(svg, file, w, h) {
  await sharp(Buffer.from(svg)).resize(w, h).png({ compressionLevel: 9 }).toFile(file);
  console.log("wrote", file);
}

const portrait = (name) => `data:image/png;base64,${readFileSync(join(here, "..", "assets", "play", "portraits", `${name}.png`)).toString("base64")}`;

// App icon (Expo icon and Play's 512 icon), adaptive layers, monochrome, splash image.
// Since 10 Dec 2026 the app icon is the painted goblin brute (assets/game/source/icon-painted.png, made with ChatGPT,
// all original, Kevin's pick): the Expo icon, Play's 512 icon and the adaptive background come from it. The painting fills
// the adaptive background's visible window (72 of 108 dp) and a blurred copy fills the parallax margin, so the foreground
// layer is empty. Without the painting, the drawn lantern icon below is used.
const painted = join(here, "..", "assets", "game", "source", "icon-painted.png");
if (existsSync(painted)) {
  await sharp(painted).resize(1024, 1024).png({ compressionLevel: 9 }).toFile(join(out, "icon.png"));
  await sharp(painted).resize(512, 512).png({ compressionLevel: 9 }).toFile(join(store, "icon-512.png"));
  const inner = 744; // a little more than the 683 px visible window, so no edge of the painting shows
  const art = await sharp(painted).resize(inner, inner).png().toBuffer();
  await sharp(painted).resize(1024, 1024).blur(40).modulate({ brightness: 0.7 })
    .composite([{ input: art, left: (1024 - inner) / 2, top: (1024 - inner) / 2 }]).png({ compressionLevel: 9 })
    .toFile(join(out, "adaptive-background.png"));
  await sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .png().toFile(join(out, "adaptive-icon.png"));
  console.log("wrote the painted app icon");
} else {
  await png(iconSvg(1024), join(out, "icon.png"), 1024, 1024);
  await png(iconSvg(512), join(store, "icon-512.png"), 512, 512);
  await png(iconSvg(1024, { background: false, scale: .62 }), join(out, "adaptive-icon.png"), 1024, 1024);
  await png(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${defs}<rect width="1024" height="1024" fill="url(#bg)"/></svg>`, join(out, "adaptive-background.png"), 1024, 1024);
}
// Themed (monochrome) icons keep the lantern silhouette: a painting does not reduce to one flat shape.
await sharp(Buffer.from(iconSvg(1024, { background: false, scale: .62 }))).resize(1024, 1024).greyscale().threshold(40).png().toFile(join(out, "adaptive-monochrome.png"));
await png(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 1024 1024">${defs}<g transform="translate(512 470) scale(.7)">${lantern()}</g>${title(512, 920, 150)}</svg>`, join(out, "splash.png"), 800, 800);

// In-app logo (home screen), transparent: the title and the tagline.
const logo = (lang) => `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="420" viewBox="0 0 1200 420">${defs}
  ${title(600, 250, 230)}${tagline(600, 345, 46, lang === "fr" ? "TUER LE TEMPS AVANT LE RAID" : "RAID TIME KILLER")}</svg>`;
await png(logo("en"), join(out, "logo-en.png"), 1200, 420);
await png(logo("fr"), join(out, "logo-fr.png"), 1200, 420);

// Play feature graphic (1024 x 500): the logo with a party of heroes facing the pack.
const party = ["warrior", "priest", "mage", "rogue", "druid"];
const feature = (lang) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1024" height="500" viewBox="0 0 1024 500">${defs}
  <rect width="1024" height="500" fill="url(#bg)"/>
  <g transform="translate(860 250) scale(.55)">${lantern()}</g>
  ${eyes(700, 120, .8)}${eyes(980, 90, .7, "#ffb347")}${eyes(960, 430, .8, "#b78cff")}
  ${title(60, 210, 170, "start")}${tagline(66, 280, 34, lang === "fr" ? "TUER LE TEMPS AVANT LE RAID" : "RAID TIME KILLER", "start")}
  ${party.map((name, i) => `<image href="${portrait(name)}" x="${60 + i * 110}" y="330" width="100" height="100"/>`).join("")}
</svg>`;
await png(feature("en"), join(store, "feature-en.png"), 1024, 500);
await png(feature("fr"), join(store, "feature-fr.png"), 1024, 500);
