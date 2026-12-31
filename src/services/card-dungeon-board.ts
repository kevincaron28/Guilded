import sharp, { type OverlayOptions } from "sharp";
import { cardArtPlain } from "./card-backdrop.js";
import { ACCENTS, CARD_H, CARD_W, CardCanvas, INK, SUB, cleanText, type TextReport } from "./card-kit.js";
import { plainArt } from "./card-layouts-recap.js";
import { arrow, medal, metalFor } from "./card-podium.js";
import { classPortrait, roundBadge } from "./card-raid-kill.js";
import { roleEmblem } from "./card-roles.js";
import { artHeight, artImage, hasArt, preloadPodiumArt } from "./podium-art.js";
import { classColor, type DungeonBoardGroup, type DungeonBoardRow, type ScoreCard } from "./score-card.js";

/**
 * The dungeon rankings card (28 Dec 2026): the painted dungeon gate, a podium with class portraits for the first three of the main level
 * group, the next five beside it, and the first three of up to three other level groups below. Each level group is its own competition, so
 * each has its own ranks. Same kit as every card: Pirata One and Carlito, 24 px floor, contrast measured. The picture stays close to
 * Discord's own proportions (wider than tall) so it is shown large without a click.
 */
const PAD = 40, BODY = "#15110d", PANEL = "#1b1510", EDGE = "#4a3b28", GAP = 16;
const { accent, tint } = ACCENTS.weekly;
const TOP = 226, POD_H = 306, LIST_ROW = 58, GROUP_HEAD = 54, GROUP_ROW = 50;
export const BOARD_PODIUM = 3, BOARD_LIST = 5, BOARD_OTHERS = 3, BOARD_OTHER_ROWS = 3;

const ROLE = { TANK: "tank", HEALER: "healer", DPS: "dps" } as const;
/** "Lebowski Holyroller" on two lines under a portrait; a one-word name stays one line. Nothing is dropped. */
export function nameLines(name: string): [string, string] {
  const words = cleanText(name).split(" ").filter(Boolean);
  return [words[0] ?? "", words.slice(1).join(" ")];
}

export async function renderDungeonBoardCard(card: ScoreCard): Promise<Buffer> {
  return (await drawDungeonBoard(card)).png;
}

/** The PNG and its text report (tests check the size and contrast rules on it). */
export async function drawDungeonBoard(card: ScoreCard): Promise<{ png: Buffer; report: TextReport[] }> {
  const v = card.dungeonBoard!, inner = CARD_W - 2 * PAD;
  const top = v.main.rows.slice(0, BOARD_PODIUM), list = v.main.rows.slice(BOARD_PODIUM, BOARD_PODIUM + BOARD_LIST);
  const others = v.others.filter(group => group.rows.length).slice(0, BOARD_OTHERS);
  const wide = others.length === 1; // one group takes the whole width: its rows sit side by side, three per line
  const lines = wide ? Math.ceil(others[0]!.rows.length / 3) : Math.max(0, ...others.map(group => Math.min(BOARD_OTHER_ROWS, group.rows.length)));
  const othersTop = TOP + POD_H + 22, othersH = others.length ? GROUP_HEAD + lines * GROUP_ROW + 12 : 0;
  const H = Math.max(CARD_H, othersTop + (others.length ? othersH + 16 : 0) + 46);

  await preloadPodiumArt();
  const c = new CardCanvas(H), used = new Set<string>();
  const faces: OverlayOptions[] = [];
  // --- the painting fills the top of the card and fades into the body; the title sits on its dark left side ---
  const art = await sharp((await cardArtPlain(card.backdrop)) ?? await plainArt()).resize(CARD_W, CARD_H, { fit: "cover" }).removeAlpha().jpeg({ quality: 90 }).toBuffer();
  const body = await sharp({ create: { width: CARD_W, height: H, channels: 3, background: BODY } }).png().toBuffer();
  c.gradient(0, 0, 820, CARD_H, "h", [[0, "#000", 0.7], [0.6, "#000", 0.35], [1, "#000", 0]]);
  c.gradient(0, 150, CARD_W, CARD_H - 150, "v", [[0, BODY, 0], [0.55, BODY, 0.72], [1, BODY, 1]]);
  c.rect(0, 0, CARD_W, 6, accent);
  c.emblem("gate", PAD + 2, 20, 38, tint);
  await c.text((card.eyebrow ?? card.title).split("·").pop()!.trim().toUpperCase(), PAD + 54, 22, { size: 30, face: "title", color: tint, spacing: 800, maxW: 560, shadow: true });
  await c.text(card.title, PAD, 68, { size: 66, face: "title", maxW: 900, shadow: true });
  const sub = await c.text(v.main.title, PAD, 160, { size: 38, face: "bold", color: tint, maxW: 420, shadow: true });
  if (v.main.note) await c.text(v.main.note, sub.right + 18, 170, { size: 28, color: INK, maxW: 1160 - sub.right - 18, shadow: true });

  // --- the podium: first, second, third from left to right, the first one framed in gold ---
  const podW = list.length ? 732 : inner, tileW = Math.min(460, Math.floor((podW - (top.length - 1) * GAP) / Math.max(1, top.length)));
  const podX = list.length ? PAD : Math.round((CARD_W - top.length * tileW - (top.length - 1) * GAP) / 2); // one or two alone stand in the middle
  for (const [i, row] of top.entries()) await tile(c, row, podX + i * (tileW + GAP), tileW, used, faces);

  // --- the next five ---
  if (list.length) {
    const x = PAD + podW + GAP, w = CARD_W - PAD - x;
    c.rect(x, TOP, w, POD_H, PANEL, { rx: 16, opacity: 0.88, stroke: EDGE, strokeWidth: 1.5 });
    const first = TOP + (POD_H - BOARD_LIST * LIST_ROW) / 2;
    for (const [i, row] of list.entries()) {
      const y = first + i * LIST_ROW;
      if (i) c.rect(x + 16, y, w - 32, 1, "#ffffff", { opacity: 0.1 });
      await rankRow(c, row, x + 14, y + (LIST_ROW - 38) / 2, w - 30, 30);
    }
  }

  // --- the other level groups, side by side ---
  const cols = others.length, colW = cols ? Math.floor((inner - (cols - 1) * GAP) / cols) : 0;
  for (const [g, group] of others.entries()) {
    const x = PAD + g * (colW + GAP);
    await groupPanel(c, group, x, othersTop, colW, othersH, wide, v.moreWord);
  }

  // --- small print: who is left out, and when it was drawn ---
  const hidden = v.main.total - top.length - list.length;
  await c.text(v.updated, PAD, H - 40, { size: 24, color: SUB, maxW: 760 });
  if (hidden > 0) await c.text(`${v.main.title} : +${hidden} ${v.moreWord}`, CARD_W - PAD, H - 40, { size: 24, color: SUB, anchor: "r", maxW: 380 });
  const { png, report } = await c.finish([{ input: body, left: 0, top: 0 }, { input: art, left: 0, top: 0 }]);
  return { png: faces.length ? await sharp(png).composite(faces).png().toBuffer() : png, report };
}

async function tile(c: CardCanvas, row: DungeonBoardRow, x: number, w: number, used: Set<string>, faces: OverlayOptions[]): Promise<void> {
  const place = Math.min(3, row.rank), metal = metalFor(place), color = classColor(row.className), cx = x + w / 2, face = 104, cy = TOP + 20 + face / 2;
  c.rect(x, TOP, w, POD_H, PANEL, { rx: 16, opacity: 0.86, stroke: metal.wash, strokeWidth: place === 1 ? 4 : 2.5 });
  c.rect(x, TOP, w, POD_H, metal.wash, { rx: 16, opacity: place === 1 ? 0.14 : 0.07 });
  const bytes = await classPortrait(row.className), round = bytes ? await roundBadge(bytes, face - 8) : null;
  c.raw(`<circle cx="${cx}" cy="${cy}" r="${face / 2}" fill="#16110c" stroke="${metal.text}" stroke-width="5"/>`);
  if (round) faces.push({ input: round, left: Math.round(cx - (face - 8) / 2), top: Math.round(cy - (face - 8) / 2) });
  else await c.text((nameLines(row.name)[0][0] ?? "?").toUpperCase(), cx, cy - 32, { size: 56, face: "bold", color, anchor: "c", maxW: face - 20 });
  if (place === 1 && hasArt("crown")) c.raw(artImage("crown", cx - 32, TOP - artHeight("crown", 64) + 16, 64));
  await medal(c, x + 38, TOP + 50, 24, row.rank, metal);
  if (row.role) c.raw(await roleEmblem(ROLE[row.role], "painted", x + w - 58, TOP + 14, 44, used));
  arrow(c, x + w - 36, TOP + 80, row.move, metal.text);
  const [firstName, lastName] = nameLines(row.name);
  const nameY = TOP + 20 + face + 10;
  await c.text(firstName, cx, lastName ? nameY : nameY + 12, { size: 34, face: "bold", color, anchor: "c", maxW: w - 24 });
  if (lastName) await c.text(lastName, cx, nameY + 35, { size: 28, face: "bold", color, anchor: "c", maxW: w - 24 });
  await c.text(row.score, cx, TOP + POD_H - 98, { size: 54, face: "bold", color: metal.text, anchor: "c", maxW: w - 24 });
  if (row.note) await c.text(row.note, cx, TOP + POD_H - 40, { size: 25, color: SUB, anchor: "c", maxW: w - 24 });
}

/** One line: rank, movement, the full name in its class colour, the score. A long name shrinks, then takes two lines, before it is ever cut. */
async function rankRow(c: CardCanvas, row: DungeonBoardRow, x: number, y: number, w: number, size: number): Promise<void> {
  const rankColor = row.rank <= 3 ? metalFor(row.rank).text : SUB;
  await c.text(String(row.rank), x + 30, y, { size, face: "bold", color: rankColor, anchor: "r", maxW: 34 });
  arrow(c, x + 44, y + Math.round(size * 0.6), row.move, tint);
  const score = await c.text(row.score, x + w, y - 1, { size: size + 2, face: "bold", color: tint, anchor: "r", maxW: 120 });
  const nameX = x + 58, room = x + w - score.w - 14 - nameX, color = classColor(row.className), [firstName, lastName] = nameLines(row.name);
  // Too long for one line at the smallest size: first and last name on two lines, so the whole name stays readable.
  if (lastName && (await c.width(row.name, 24, "bold")) > room) {
    await c.text(firstName, nameX, y - 6, { size: 24, face: "bold", color, maxW: room });
    await c.text(lastName, nameX, y + 18, { size: 24, face: "bold", color, maxW: room });
  } else await c.text(row.name, nameX, y, { size, face: "bold", color, maxW: room });
}

async function groupPanel(c: CardCanvas, group: DungeonBoardGroup, x: number, y: number, w: number, h: number, wide: boolean, moreWord: string): Promise<void> {
  c.rect(x, y, w, h, PANEL, { rx: 14, stroke: EDGE, strokeWidth: 1.5 });
  c.rect(x, y + 16, 5, 26, accent, { rx: 2 });
  const title = await c.text(group.title, x + 20, y + 12, { size: 28, face: "bold", color: tint, maxW: w - 40 });
  const shown = wide ? group.rows : group.rows.slice(0, BOARD_OTHER_ROWS), hidden = group.total - shown.length;
  if (hidden > 0) await c.text(`+${hidden} ${moreWord}`, x + w - 18, y + 16, { size: 24, color: SUB, anchor: "r", maxW: Math.max(24, x + w - 32 - title.right) });
  const cellW = wide ? Math.floor((w - 16) / 3) : w;
  for (const [i, row] of shown.entries()) {
    const col = wide ? i % 3 : 0, line = wide ? Math.floor(i / 3) : i;
    await rankRow(c, row, x + 6 + col * cellW, y + GROUP_HEAD + line * GROUP_ROW, cellW - 24, 27);
  }
}
