import sharp, { type OverlayOptions } from "sharp";
import { cardArtPlain, cardBackdropArt } from "./card-backdrop.js";
import { plainArt } from "./card-layouts-recap.js";
import { ACCENTS, CARD_H, CARD_W, CardCanvas, INK, SUB, type TextReport } from "./card-kit.js";
import type { CardRow, RecapTone, ScoreCard, WeeklyRecapVisual } from "./score-card.js";

/**
 * The weekly recap card (23 Dec 2026, owner pick "One card"; mock-up in the weekly recap thread): the painted weekly banner with the title
 * and the week, a strip of up to four big figures, the raid progress panel (the raid's bosses as a bar, kills, wipes, the next raid, the
 * first fallen boss's painting on the right) and up to six panels in two columns, then the week's guild bank donors. Same kit as every card: Carlito, 24 px floor, contrast
 * measured. A panel may sit on a faint painting (site/card-art/weekly-recap/<key>.jpg) when one is approved; without the file it is plain.
 * The picture is as tall as its content: a quiet week is a short card.
 */
const PAD = 40, BANNER = 204, BODY = "#15110d", PANEL = "#201a14", EDGE = "#3d3328", GAP = 20;
const TONE: Record<RecapTone, string> = { gold: "#ffd100", green: "#86e66a", blue: "#8fbaff", red: "#ff8a7a" };
const ROW = 66, HEAD = 60, MORE = 38;

const panelRows = (rows: CardRow[], more?: string) => HEAD + rows.length * ROW + (more ? MORE : 0) + 12;

async function bannerLayer(card: ScoreCard): Promise<OverlayOptions> {
  const art = (card.backdrop ? await cardBackdropArt(card.backdrop, "wide") : null) ?? await plainArt();
  const full = await sharp(art).resize(CARD_W, CARD_H, { fit: "cover" }).removeAlpha().toBuffer();
  return { input: await sharp(full).extract({ left: 0, top: Math.round((CARD_H - BANNER) * 0.42), width: CARD_W, height: BANNER }).toBuffer(), left: 0, top: 0 };
}

/** A painting cut to a rounded box (the panel's own shape), or null when the file is missing. */
async function boxArt(kind: string, key: string, left: number, top: number, w: number, h: number, focusRight = false): Promise<OverlayOptions | null> {
  const art = await cardArtPlain({ kind, key });
  if (!art) return null;
  const mask = Buffer.from(`<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="16"/></svg>`);
  const input = await sharp(art).resize(w, h, { fit: "cover", position: focusRight ? "east" : "centre" }).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  return { input, left, top };
}

async function row(c: CardCanvas, r: CardRow, x: number, y: number, w: number): Promise<void> {
  let right = x + w;
  if (r.right) {
    const drawn = await c.text(r.right, x + w, y, { size: 30, face: "bold", color: TONE[r.rightTone ?? "gold"], anchor: "r", maxW: 170 });
    right = x + w - drawn.w - 18;
  }
  await c.text(r.name, x, y, { size: 30, face: "bold", color: r.color ?? INK, maxW: right - x, ellipsis: true });
  if (r.sub) await c.text(r.sub, x, y + 34, { size: 24, color: SUB, maxW: w, ellipsis: true });
}

async function panel(c: CardCanvas, p: WeeklyRecapVisual["panels"][number], x: number, y: number, w: number, h: number, art: boolean): Promise<void> {
  c.rect(x, y, w, h, PANEL, { rx: 16, opacity: art ? 0.8 : 1, stroke: EDGE, strokeWidth: 1.5 });
  if (art) c.gradient(x + 1, y + 1, Math.round(w * 0.7), h - 2, "h", [[0, PANEL, 0.75], [1, PANEL, 0]]);
  c.rect(x, y + 18, 5, 26, TONE[p.tone], { rx: 2 });
  await c.text(p.title.toUpperCase(), x + 22, y + 16, { size: 24, face: "bold", color: TONE[p.tone], spacing: 600, maxW: w - 44 });
  for (const [i, r] of p.rows.entries()) await row(c, r, x + 22, y + HEAD + i * ROW, w - 44);
  if (p.more) await c.text(p.more, x + 22, y + HEAD + p.rows.length * ROW + 2, { size: 24, color: SUB, maxW: w - 44 });
}

export async function renderWeeklyRecapCard(card: ScoreCard): Promise<Buffer> {
  return (await drawWeeklyRecap(card)).png;
}

/** The PNG and its text report (tests and the preview script check the size and contrast rules on it). */
export async function drawWeeklyRecap(card: ScoreCard): Promise<{ png: Buffer; report: TextReport[] }> {
  const v = card.weeklyRecap!, { accent, tint } = ACCENTS.weekly;
  const inner = CARD_W - 2 * PAD, colW = Math.floor((inner - GAP) / 2);

  // --- heights first: the card is as tall as its parts ---
  const tilesTop = BANNER + 26, tileH = 142;
  let y = v.tiles.length ? tilesTop + tileH + 22 : BANNER + 26;
  const raidTop = y, raidH = v.raid ? 128 + (v.raid.total ? 34 : 0) + v.raid.lines.length * 46 + 12 : 0;
  if (v.raid) y += raidH + GAP;
  const grid: { p: WeeklyRecapVisual["panels"][number]; x: number; y: number; w: number; h: number }[] = [];
  for (let i = 0; i < v.panels.length; i += 2) {
    const a = v.panels[i]!, b = v.panels[i + 1];
    const h = Math.max(panelRows(a.rows, a.more), b ? panelRows(b.rows, b.more) : 0);
    grid.push({ p: a, x: PAD, y, w: b ? colW : inner, h });
    if (b) grid.push({ p: b, x: PAD + colW + GAP, y, w: colW, h });
    y += h + GAP;
  }
  const H = Math.max(CARD_H, y + 58);

  const c = new CardCanvas(H);
  // The body is a layer, under the paintings of the panels (an SVG shape would cover them).
  const body = await sharp({ create: { width: CARD_W, height: H - BANNER, channels: 3, background: BODY } }).png().toBuffer();
  const layers: OverlayOptions[] = [await bannerLayer(card), { input: body, left: 0, top: BANNER }];
  // --- banner: darker on the left for the title, then the gold rule ---
  c.gradient(0, 0, 820, BANNER, "h", [[0, "#000", 0.82], [0.65, "#000", 0.4], [1, "#000", 0]]);
  c.rect(0, BANNER, CARD_W, 4, accent);
  c.emblem("cup", PAD + 4, 24, 40, tint);
  await c.text((card.eyebrow ?? card.title).split("·").pop()!.trim().toUpperCase(), PAD + 56, 26, { size: 30, face: "title", color: tint, spacing: 800, maxW: 700 });
  await c.text(card.title, PAD, 66, { size: 62, face: "title", maxW: 1060 });
  if (card.subtitle) await c.text(card.subtitle, PAD, 146, { size: 30, face: "bold", color: INK, maxW: 1060 });

  // --- the big figures ---
  const n = v.tiles.length, tileW = n ? Math.floor((inner - (n - 1) * 16) / n) : 0;
  for (const [i, tile] of v.tiles.entries()) {
    const x = PAD + i * (tileW + 16), color = TONE[tile.tone];
    c.rect(x, tilesTop, tileW, tileH, "#1b1611", { rx: 14, stroke: EDGE, strokeWidth: 1.5 });
    const value = await c.text(tile.value, x + 20, tilesTop + 8, { size: 54, face: "bold", color, maxW: tileW - 60 });
    if (tile.trend) {
      const ax = value.right + 14, ay = tilesTop + 38;
      c.raw(tile.trend === "up" ? `<path d="M${ax} ${ay + 8} L${ax + 18} ${ay + 8} L${ax + 9} ${ay - 7} Z" fill="#86e66a"/>` : `<path d="M${ax} ${ay - 7} L${ax + 18} ${ay - 7} L${ax + 9} ${ay + 8} Z" fill="#ff8a7a"/>`);
    }
    await c.text(tile.label, x + 20, tilesTop + 72, { size: 26, face: "bold", color: INK, maxW: tileW - 40 });
    if (tile.note) await c.text(tile.note, x + 20, tilesTop + 104, { size: 24, color: SUB, maxW: tileW - 40, ellipsis: true });
  }

  // --- raid progress ---
  if (v.raid) {
    const r = v.raid, art = r.bossArt ? await boxArt("raid", r.bossArt, PAD + Math.round(inner * 0.45), raidTop, inner - Math.round(inner * 0.45), raidH, true) : null;
    if (art) layers.push(art);
    c.rect(PAD, raidTop, inner, raidH, PANEL, { rx: 16, opacity: art ? 0 : 1, stroke: EDGE, strokeWidth: 1.5 });
    if (art) {
      c.rect(PAD, raidTop, Math.round(inner * 0.45) + 2, raidH, PANEL, { rx: 16 });
      c.gradient(PAD + Math.round(inner * 0.45), raidTop, Math.round(inner * 0.4), raidH, "h", [[0, PANEL, 1], [0.6, PANEL, 0.55], [1, PANEL, 0.1]]);
      c.rect(PAD, raidTop, inner, raidH, "none", { rx: 16, stroke: EDGE, strokeWidth: 1.5 });
    }
    c.rect(PAD, raidTop + 18, 5, 26, TONE.gold, { rx: 2 });
    await c.text(r.label.toUpperCase(), PAD + 22, raidTop + 16, { size: 24, face: "bold", color: TONE.gold, spacing: 600, maxW: 600 });
    const name = await c.text(r.name, PAD + 22, raidTop + 54, { size: 46, face: "title", maxW: 560 });
    if (r.size) await c.text(r.size, name.right + 18, raidTop + 70, { size: 26, color: SUB, maxW: 220 });
    let ly = raidTop + 124;
    if (r.total) {
      const pip = Math.min(64, Math.floor((560 - (r.total - 1) * 10) / r.total));
      for (let i = 0; i < r.total; i++) c.rect(PAD + 22 + i * (pip + 10), raidTop + 118, pip, 14, i < r.killed ? TONE.gold : "#3a3128", { rx: 7 });
      ly += 34;
    }
    for (const line of r.lines) {
      c.raw(`<circle cx="${PAD + 32}" cy="${ly + 17}" r="7" fill="${TONE[line.tone]}"/>`);
      const drawn = await c.text(line.name, PAD + 50, ly, { size: 30, face: "bold", color: INK, maxW: 330, ellipsis: true });
      await c.text(line.text, drawn.right + 16, ly + 3, { size: 26, color: "#e6dccb", maxW: inner - (drawn.right - PAD) - 40, ellipsis: true });
      ly += 46;
    }
  }

  // --- the panels, two per row (a last odd one takes the whole width) ---
  for (const cell of grid) {
    // The bank panel sits on the donor card's own painting (site/card-art/bank/donation.jpg).
    const art = cell.p.key === "bank" ? await boxArt("bank", "donation", cell.x, cell.y, cell.w, cell.h, true) : await boxArt("weekly-recap", cell.p.key, cell.x, cell.y, cell.w, cell.h);
    if (art) layers.push(art);
    await panel(c, cell.p, cell.x, cell.y, cell.w, cell.h, Boolean(art));
  }

  if (card.footer) await c.text(card.footer, PAD, H - 46, { size: 24, color: SUB, maxW: inner });
  const { png, report } = await c.finish(layers);
  return { png, report };
}
