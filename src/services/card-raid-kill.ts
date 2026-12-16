import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { ACCENTS, CARD_H, CARD_W, CardCanvas, INK, SUB, cleanText, type TextReport } from "./card-kit.js";
import { classColor, type RaidKillRaider, type RaidKillVisual } from "./score-card.js";

/**
 * The boss kill card as an "end of boss" screen (owner request, 16 Dec 2026: "a highlight standout card that people want to share and
 * we can visually see who downed the boss"). The raid's painting (or a painting of the fallen boss, when one is approved) fills the card;
 * the boss's name is the hero line, and the raiders stand along the bottom as class portraits with their names.
 *
 * The portraits are the owner-approved Champion paintings of the mobile app (mobile/assets/clash/champions/<class>-portrait.webp,
 * approved 9 Nov 2026): original art, one per class, no game artwork. A raider whose class is unknown gets a ring in the neutral colour
 * and their initial. Up to 20 raiders are shown; past that the last place says how many more.
 *
 * PLACEHOLDER ART (16 Dec 2026): the backdrop is a stand-in until the fallen-boss paintings exist (docs/CARD_ARTWORK.md "Placeholder art").
 */
const { accent, tint } = ACCENTS.raid;
const GOLD = "#ffd75a";
const SKULL = '<path d="M32 6 C16 6 8 18 8 30 C8 40 14 44 18 46 V56 H46 V46 C50 44 56 40 56 30 C56 18 48 6 32 6 Z"/><circle cx="23" cy="31" r="6"/><circle cx="41" cy="31" r="6"/><path d="M28 45 L32 39 L36 45"/><path d="M26 56 V50 M32 56 V50 M38 56 V50"/>';
const PORTRAIT_CLASSES = new Set(["warrior", "paladin", "hunter", "rogue", "priest", "shaman", "mage", "warlock", "druid"]);
const portraits = new Map<string, Buffer | null>();

/** The class's Champion portrait (read once, kept), or null for a class without one. */
async function portrait(className: string | undefined): Promise<Buffer | null> {
  const key = (className ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (!PORTRAIT_CLASSES.has(key)) return null;
  if (portraits.has(key)) return portraits.get(key) ?? null;
  let bytes: Buffer | null;
  try { bytes = await readFile(fileURLToPath(new URL(`../../mobile/assets/clash/champions/${key}-portrait.webp`, import.meta.url))); } catch { bytes = null; }
  portraits.set(key, bytes);
  return bytes;
}

async function roundBadge(bytes: Buffer, size: number): Promise<Buffer | null> {
  const mask = Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></svg>`);
  try { return await sharp(bytes).resize(size, size, { fit: "cover" }).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer(); } catch { return null; }
}

/** The name under a portrait: the first part of a two-part name ("Hulke Hogan" → "Hulke"), so ten fit across the card. */
export const shortRaiderName = (name: string) => cleanText(name).split(" ")[0] ?? "";

/** The painting, brighter than the old banner card showed it: this card is a celebration. */
async function lift(art: Buffer): Promise<Buffer> {
  return sharp(art).resize(CARD_W, CARD_H, { fit: "cover" }).removeAlpha().modulate({ brightness: 1.05, saturation: 1.1 }).jpeg({ quality: 90 }).toBuffer();
}

/** Raider slots: one row of up to 10, two rows of up to 20. A 21st raider or more turns the last slot into "+N". */
export function raiderSlots(count: number): { shown: number; more: number; rows: number; perRow: number } {
  if (count <= 10) return { shown: count, more: 0, rows: count ? 1 : 0, perRow: 10 };
  if (count <= 20) return { shown: count, more: 0, rows: 2, perRow: 10 };
  return { shown: 19, more: count - 19, rows: 2, perRow: 10 };
}

export async function renderRaidKillCard(visual: RaidKillVisual, art: Buffer): Promise<{ png: Buffer; report: TextReport[] }> {
  const c = new CardCanvas();
  // Shade: the top carries the title, the bottom the raiders; the middle of the painting stays clear.
  c.gradient(0, 0, CARD_W, 300, "v", [[0, "#000", 0.72], [0.7, "#000", 0.28], [1, "#000", 0]]);
  c.gradient(0, 0, 820, 300, "h", [[0, "#000", 0.4], [1, "#000", 0]]);
  c.gradient(0, 300, CARD_W, CARD_H - 300, "v", [[0, "#000", 0], [0.35, "#000", 0.62], [1, "#000", 0.9]]);
  // A thin gold frame: it reads as a trophy, not a report.
  c.rect(10, 10, CARD_W - 20, CARD_H - 20, "none", { rx: 18, stroke: accent, strokeWidth: 3 });
  c.rect(18, 18, CARD_W - 36, CARD_H - 36, "none", { rx: 14, stroke: GOLD, strokeWidth: 1 });

  c.raw(`<g transform="translate(52 30) scale(${44 / 64})" fill="none" stroke="${tint}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">${SKULL}</g>`);
  await c.text(visual.label.toUpperCase(), 108, 34, { size: 30, face: "title", color: tint, spacing: 900, maxW: 640, shadow: true });
  if (visual.date) await c.text(visual.date, 1144, 38, { size: 26, color: SUB, anchor: "r", maxW: 360, shadow: true });
  const name = await c.text(visual.boss, 52, 76, { size: 96, face: "title", color: INK, maxW: 1096, shadow: true });
  // A gold rule under the boss's name, as long as the name.
  c.rect(56, Math.round(name.bottom) + 2, Math.max(160, Math.min(1088, name.w)), 4, GOLD, { opacity: 0.85, rx: 2 });
  const placeTop = Math.round(name.bottom) + 16;
  await c.text(visual.place, 56, placeTop, { size: 32, face: "bold", color: SUB, maxW: 1088, shadow: true });

  let px = 56;
  const py = placeTop + 52;
  for (const pill of visual.pills.slice(0, 4)) {
    const text = cleanText(pill.text);
    if (!text) continue;
    const pw = Math.min(420, (await c.width(text, 26, "bold")) + 40);
    if (px + pw > 1144) break;
    c.rect(px, py, pw, 44, pill.gold ? "#3b2a05" : "#0b0907", { opacity: pill.gold ? 0.88 : 0.62, rx: 22, stroke: pill.gold ? GOLD : "#ffffff", strokeWidth: 2 });
    await c.text(text, px + pw / 2, py + 8, { size: 26, face: "bold", color: pill.gold ? GOLD : INK, anchor: "c", maxW: pw - 24, shadow: true });
    px += pw + 12;
  }

  const slots = raiderSlots(visual.raiders.length);
  const faces: { input: Buffer; left: number; top: number }[] = [];
  if (slots.rows) {
    const badge = slots.rows === 1 ? 84 : 58, rowH = slots.rows === 1 ? 128 : 98;
    const top = CARD_H - 58 - rowH * slots.rows;
    // Under the pills, never on them: a long boss name pushes the pills down, so the label keeps 12 px below them.
    await c.text(visual.whoLabel.toUpperCase(), 56, Math.max(top - 40, py + 44 + 12), { size: 26, face: "bold", color: tint, spacing: 1400, maxW: 1088, shadow: true });
    const cell = 1088 / slots.perRow;
    const shown = visual.raiders.slice(0, slots.shown);
    for (const [i, raider] of shown.entries()) {
      const row = Math.floor(i / slots.perRow), col = i % slots.perRow;
      const cx = Math.round(56 + cell * col + cell / 2), cy = top + rowH * row + badge / 2;
      await drawRaider(c, raider, cx, cy, badge, cell, faces);
    }
    if (slots.more) {
      const i = slots.shown, row = Math.floor(i / slots.perRow), col = i % slots.perRow;
      const cx = Math.round(56 + cell * col + cell / 2), cy = top + rowH * row + badge / 2;
      c.raw(`<circle cx="${cx}" cy="${cy}" r="${badge / 2}" fill="#0b0907" fill-opacity=".75" stroke="${GOLD}" stroke-width="3"/>`);
      await c.text(`+${slots.more}`, cx, cy - 18, { size: 30, face: "bold", color: GOLD, anchor: "c", maxW: badge - 8, shadow: true });
    }
  }
  if (visual.strip) await c.text(visual.strip, 56, CARD_H - 50, { size: 24, color: SUB, maxW: 1088, shadow: true });
  const { png, report } = await c.finish([{ input: await lift(art), left: 0, top: 0 }]);
  return { png: faces.length ? await sharp(png).composite(faces).png().toBuffer() : png, report };
}

async function drawRaider(c: CardCanvas, raider: RaidKillRaider, cx: number, cy: number, size: number, cell: number, faces: { input: Buffer; left: number; top: number }[]) {
  const color = classColor(raider.className);
  const bytes = await portrait(raider.className);
  const round = bytes ? await roundBadge(bytes, size - 6) : null;
  c.raw(`<circle cx="${cx}" cy="${cy}" r="${size / 2}" fill="#16110c" stroke="${color}" stroke-width="3"/>`);
  if (round) faces.push({ input: round, left: Math.round(cx - (size - 6) / 2), top: Math.round(cy - (size - 6) / 2) });
  else await c.text((shortRaiderName(raider.name)[0] ?? "?").toUpperCase(), cx, cy - 20, { size: 34, face: "bold", color, anchor: "c", maxW: size - 10 });
  await c.text(shortRaiderName(raider.name), cx, cy + size / 2 + 6, { size: 24, face: "bold", color, anchor: "c", maxW: cell - 8, ellipsis: true, shadow: true });
}
