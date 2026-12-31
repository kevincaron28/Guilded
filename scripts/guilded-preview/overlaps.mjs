// Reads the JSON that dump.mjs wrote and lists every place where two things a player reads or presses lie on each other:
// a button on a button, a text under a button or a box, a text on a text, or a text that runs out of its own button.
// Usage: node scripts/guilded-preview/overlaps.mjs <dir> (prints one line per fault). Used by tests/lua/layout.test.ts.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const strip = (text) => text.replace(/\|c[0-9a-fA-F]{8}|\|r/g, "").replace(/\|H.*?\|h(.*?)\|h/g, "$1").replace(/\|[TA].*?\|[ta]/g, "").trim();
const cut = (a, c) => (c ? [Math.max(a[0], c[0]), Math.max(a[1], c[1]), Math.min(a[2], c[2]), Math.min(a[3], c[3])] : a);

export function overlaps(frames) {
  const byId = new Map(frames.map((f) => [f.id, f]));
  // The window (or popup) a frame belongs to: things in two windows may cover each other, one lies in front.
  const isWindow = (o) => (o.bg && o.edge) || (o.regions ?? []).some((r) => /FrameWindow$/.test(r.texture ?? ""));
  const home = (f) => { let top = f; for (let o = f; o?.ftype; o = byId.get(o.parent)) { top = o; if (isWindow(o)) break; } return top.id; };
  const items = [];
  for (const f of frames) {
    if (!f.rect || f.alpha <= 0.05) continue;
    const scale = f.scale ?? 1;
    const window = home(f);
    const isButton = f.ftype === "Button" || f.ftype === "CheckButton";
    const texts = (f.regions ?? []).filter((r) => r.kind === "text" && r.lines?.some((l) => strip(l)) && (r.alpha ?? 1) > 0.05);
    const label = texts.map((t) => strip(t.lines.join(" "))).join(" / ");
    const pressed = f.template === "UIPanelButtonTemplate" || f.template === "UICheckButtonTemplate" || f.ftype === "CheckButton";
    if ((isButton && pressed) || f.ftype === "EditBox") {
      const box = cut(f.rect, f.clip);
      if (box[3] - box[1] > 6 && box[2] - box[0] > 2 && box[2] - box[0] < f.rect[2] - f.rect[0] - 1.5) items.push({ kind: "spill", box, name: label || f.ftype, cut: true });
      if (box[2] - box[0] > 2 && box[3] - box[1] > 6) items.push({ kind: f.ftype === "EditBox" ? "box" : "button", id: f.id, owner: f.id, window, box, name: label || f.text || f.ftype });
    }
    for (const t of texts) {
      const lineHeight = t.size + (t.spacing ?? 0);
      const shown = t.lines.slice(0, t.maxLines || undefined);
      const total = shown.length * lineHeight - (t.spacing ?? 0);
      const top = t.justifyV === "TOP" || t.fixedHeight == null ? t.rect[3] : t.justifyV === "BOTTOM" ? t.rect[1] + total : (t.rect[1] + t.rect[3]) / 2 + total / 2;
      const isIn = isButton || f.ftype === "EditBox";
      shown.forEach((line, i) => {
        if (!strip(line)) return;
        let width = t.widths[i];
        if (t.limit && t.wrap === false) width = Math.min(width, t.limit);
        const [left, , right] = t.rect;
        const x = t.justifyH === "RIGHT" ? right - width : t.justifyH === "LEFT" || right - left <= width + 0.5 ? (t.justifyH === "LEFT" ? left : (left + right - width) / 2) : (left + right - width) / 2;
        const y = top - i * lineHeight;
        const whole = [x, y - t.size, x + width, y];
        const box = cut(whole, f.clip);
        // The addon's own error line in the window: a page that broke while it was drawn.
        if (/LUA_ERROR/.test(line)) items.push({ kind: "spill", error: true, name: strip(shown.join(" ")) });
        if (isButton && f.template === "UIPanelButtonTemplate" && f.rect[2] - f.rect[0] > 26 * scale && width > f.rect[2] - f.rect[0] - 4) items.push({ kind: "spill", box: whole, name: strip(line) });
        // Half a line at the edge of a scrolled list is how a list scrolls.
        if (box[2] - box[0] <= 2 || box[3] - box[1] < t.size * 0.6) return;
        items.push({ kind: "text", id: t.id, owner: f.id, inside: isIn, window, box, name: strip(line) });
      });
    }
  }
  const within = (child, parent) => { for (let o = byId.get(child); o; o = byId.get(o.parent)) if (o.id === parent) return true; return false; };
  const faults = items.filter((i) => i.kind === "spill").map((i) => i.error ? `error on the page: ${i.name}` : i.cut ? `button "${i.name}" is cut at the side` : `"${i.name}" is wider than its button`);
  const real = items.filter((i) => i.kind !== "spill");
  for (const i of real) {
    const window = byId.get(i.window);
    if (window && i.window !== i.owner && isWindow(window) && (i.box[2] > window.rect[2] - 4 || i.box[0] < window.rect[0] + 2 || i.box[1] < window.rect[1] + 2)) faults.push(`${i.kind} "${i.name.slice(0, 60)}" leaves its window`);
  }
  for (let i = 0; i < real.length; i++) for (let j = i + 1; j < real.length; j++) {
    const a = real[i], b = real[j];
    if (a.window !== b.window || a.owner === b.owner && (a.kind !== "text" || b.kind !== "text" || a.id === b.id)) continue;
    if (within(a.owner, b.owner) && b.kind !== "text" || within(b.owner, a.owner) && a.kind !== "text") continue;
    // A button's own label is judged with its button.
    if (a.kind === "text" && a.inside && b.kind === "text" && b.inside && real.some((o) => o.kind !== "text" && o.owner === a.owner) && real.some((o) => o.kind !== "text" && o.owner === b.owner)) continue;
    const w = Math.min(a.box[2], b.box[2]) - Math.max(a.box[0], b.box[0]), h = Math.min(a.box[3], b.box[3]) - Math.max(a.box[1], b.box[1]);
    if (w > 1 && h > 2.5) faults.push(`${a.kind} "${a.name.slice(0, 60)}" and ${b.kind} "${b.name.slice(0, 60)}" lie on each other (${w.toFixed(0)} x ${h.toFixed(0)})`);
  }
  return [...new Set(faults)];
}

export function overlapsIn(dir) {
  const out = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort())
    for (const fault of overlaps(JSON.parse(readFileSync(join(dir, file), "utf8")))) out.push(`${file.slice(0, -5)}: ${fault}`);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) for (const line of overlapsIn(process.argv[2])) console.log(line);
