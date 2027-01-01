import { createServer } from "node:http"; import { readFile } from "node:fs/promises"; import { existsSync, readFileSync } from "node:fs"; import { extname, join, resolve } from "node:path"; import { chromium } from "@playwright/test";
const dir = resolve(process.argv[2]), root = resolve("dist/site");
const mime = { ".css": "text/css", ".js": "text/javascript", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".ico": "image/x-icon" };
createServer(async (q, r) => { const p = decodeURIComponent(new URL(q.url, "http://x").pathname), page = /^\/(before|after)\/(\w+)$/.exec(p);
  try { if (page) { r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); r.end(await readFile(join(dir, page[1], `${page[2]}.html`))); return; }
    const f = resolve(root, "." + p); if (!f.startsWith(root) || !existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": mime[extname(f)] ?? "application/octet-stream" }); r.end(await readFile(f)); } catch { r.writeHead(404); r.end(); } }).listen(8877);
const browser = await chromium.launch();
const spots = [["players", /premier essai class/], ["guilds", /reven(ez|iens)|revien/], ["guilds", /voir (votre|ta) guilde/], ["character", /propre page comme/], ["dungeons", /personnages dans Mon Guilded/]];
const shots = {};
for (const which of ["before", "after"]) for (const [i, [name, text]] of spots.entries()) for (const [size, width, height] of [["phone", 390, 420], ["computer", 1000, 340]]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  await page.goto(`http://localhost:8877/${which}/${name}`, { waitUntil: "load" });
  const at = page.locator("main").getByText(text).last();
  await at.evaluate((el) => { const r = el.getBoundingClientRect(); window.scrollBy(0, r.top + r.height / 2 - innerHeight / 2); });
  await page.waitForTimeout(300);
  shots[`${which}-${i}-${size}`] = (await page.screenshot({ type: "png" })).toString("base64");
  await page.close();
}
const sheet = async (file, size, w) => { const page = await browser.newPage({ viewport: { width: w * 2 + 60, height: 800 }, deviceScaleFactor: 1.5 });
  const col = (which, title) => `<div><h2>${title}</h2>${spots.map((_, i) => `<img width=${w} src="data:image/png;base64,${shots[`${which}-${i}-${size}`]}">`).join("")}</div>`;
  await page.setContent(`<style>body{margin:0;padding:16px;background:#fff;font:600 20px sans-serif;display:flex;gap:28px}h2{margin:0 0 10px;font-size:22px}img{display:block;margin-bottom:14px;border:1px solid #bbb}</style>${col("before", "Before (vous)")}${col("after", "After (tu)")}`);
  await page.waitForTimeout(300); await page.screenshot({ path: join(dir, file), fullPage: true }); await page.close(); };
await sheet("phone.png", "phone", 390); await sheet("computer.png", "computer", 700);
await browser.close(); process.exit(0);
