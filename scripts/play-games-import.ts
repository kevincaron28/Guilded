// Builds Trash Pull's Play Games achievements import (Play Console > Play Games Services > Achievements > Import):
// AchievementsMetadata.csv, AchievementsLocalizations.csv (French), AchievementsIconsMappings.csv and one 512 x 512 icon per
// achievement, made from the game's own painted art in a gold ring. Format: support.google.com/googleplay/android-developer/answer/2990418
// (no header rows, no commas in names or descriptions, points a multiple of 5).
//   npx tsx scripts/play-games-import.ts <output folder>     then zip the folder's files (no subfolders) and import the zip.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { ACHIEVEMENTS } from "../mobile/src/game/playGamesProgress";

const out = process.argv[2];
if (!out) { console.error("Usage: npx tsx scripts/play-games-import.ts <output folder>"); process.exit(1); }
mkdirSync(out, { recursive: true });

const A = "mobile/assets/play";
const ART: Record<string, string> = {
  first_win: `${A}/ui/kind-hunt.webp`, kills_1000: `${A}/icons/knives.png`, hero_10: `${A}/portraits/warrior.png`, hall_first: `${A}/ui/up-vigor.webp`,
  bounty_day: `${A}/ui/kind-relics.webp`, crypt_first: `${A}/icons/lantern.png`, coop_win: `${A}/banners/page-coop.jpg`,
  hero_30: `${A}/portraits/paladin.png`, hero_60: `${A}/portraits/mage.png`, all_classes: `${A}/portraits/druid.png`, three_sixties: `${A}/portraits/warlock.png`,
  epic_gear: `${A}/ui/item-weapon-warhammer.webp`, stars_100: `${A}/icons/radiant_burst.png`, heroic_open: `${A}/ui/kind-elite.webp`, heroic_done: `${A}/portraits/archlich_morvane.png`,
  renown_10: `${A}/icons/lucky_coin.png`, renown_20: `${A}/icons/sun_lantern.png`, renown_40: `${A}/portraits/king_malcor.png`, hall_maxed: `${A}/ui/up-second_look.webp`,
  heat_win: `${A}/ui/up-heat.webp`, heat_max: `${A}/ui/heat-tyrant.webp`, kills_10000: `${A}/icons/cleave.png`, elites_100: `${A}/portraits/digger_overseer.png`,
  shrines_25: `${A}/icons/quiet_prayer.png`, raid_win: `${A}/banners/obsidraroost.jpg`, raid_10: `${A}/portraits/obsidra.png`, crypt_7: `${A}/icons/grave_dust.png`
};
const artOf = (key: string) => ART[key] ?? (key.startsWith("zone_") ? `${A}/banners/${key.slice(5)}.jpg` : null);

const SIZE = 512, INNER = 404;
/** A dark disc with a gold ring (bigger achievements get a brighter gold). */
function frame(points: number, back = true): Buffer {
  const gold = points >= 50 ? "#f2c766" : points >= 25 ? "#d5ad57" : "#b08a45";
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">
    <defs><radialGradient id="bg" cx="50%" cy="42%" r="60%"><stop offset="0" stop-color="#3a2552"/><stop offset="1" stop-color="#120a1c"/></radialGradient></defs>
    ${back ? `<circle cx="256" cy="256" r="250" fill="url(#bg)"/>` : ""}
    <circle cx="256" cy="256" r="226" fill="none" stroke="${gold}" stroke-width="14"/>
    <circle cx="256" cy="256" r="244" fill="none" stroke="#5a4320" stroke-width="6"/>
  </svg>`);
}
const disc = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${INNER}" height="${INNER}"><circle cx="${INNER / 2}" cy="${INNER / 2}" r="${INNER / 2}" fill="#fff"/></svg>`);

async function icon(key: string, points: number): Promise<Buffer> {
  const src = artOf(key);
  if (!src) throw new Error(`No art for ${key}`);
  // every picture fills the disc, cropped to a circle (painted icons have their own dark backgrounds)
  const art = await sharp(src).resize(INNER, INNER, { fit: "cover", position: "centre", kernel: "lanczos3" }).composite([{ input: disc, blend: "dest-in" }]).png().toBuffer();
  const offset = (SIZE - INNER) / 2;
  return sharp(frame(points)).composite([{ input: art, top: offset, left: offset }, { input: frame(points, false), blend: "over" }]).png().toBuffer();
}

const meta: string[] = [], local: string[] = [], icons: string[] = [];
let order = 1;
for (const a of ACHIEVEMENTS) {
  const incremental = a.steps > 1;
  meta.push([a.en, a.enText, incremental ? "True" : "False", incremental ? String(a.steps) : "", a.hidden ? "Hidden" : "Revealed", String(a.points), String(order++)].join(","));
  for (const locale of ["fr-CA", "fr-FR"]) local.push([a.en, a.fr, a.frText, locale].join(","));
  const file = `${a.key}.png`;
  writeFileSync(join(out, file), await icon(a.key, a.points));
  icons.push([a.en, file].join(","));
}
writeFileSync(join(out, "AchievementsMetadata.csv"), meta.join("\n") + "\n");
writeFileSync(join(out, "AchievementsLocalizations.csv"), local.join("\n") + "\n");
writeFileSync(join(out, "AchievementsIconsMappings.csv"), icons.join("\n") + "\n");
console.log(`${ACHIEVEMENTS.length} achievements, ${ACHIEVEMENTS.reduce((n, a) => n + a.points, 0)} points, written to ${out}`);
