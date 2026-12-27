/* global window */
import { createReadStream, existsSync, mkdirSync, statSync, renameSync, unlinkSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { createRequire } from "node:module";
const { chromium } = createRequire(join(process.cwd(), "x.js"))("playwright");
const root = resolve(process.argv[2]), out = resolve(process.argv[3]), q = process.argv[4] ?? "n=5&d=3";
mkdirSync(out, { recursive: true });
const MIME = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ttf": "font/ttf", ".mp3": "audio/mpeg" };
const server = createServer((req, res) => { let f = normalize(join(root, decodeURIComponent(new URL(req.url, "http://x").pathname))); if (!f.startsWith(root) || !existsSync(f) || statSync(f).isDirectory()) f = join(root, "index.html"); res.writeHead(200, { "content-type": MIME[extname(f)] ?? "application/octet-stream" }); createReadStream(f).pipe(res); });
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 412, height: 870 }, deviceScaleFactor: 1.5, hasTouch: true });
await ctx.addInitScript(() => {
  // time by hand: once held, a frame happens only when step(ms) asks for it
  const rp = performance.now.bind(performance), rd = Date.now.bind(Date), rr = window.requestAnimationFrame.bind(window), rc = window.cancelAnimationFrame.bind(window);
  let held = false, vp = 0, d0 = 0, p0 = 0, id = 1e6, queue = new Map();
  performance.now = () => (held ? vp : rp()); Date.now = () => (held ? d0 + (vp - p0) : rd());
  window.requestAnimationFrame = (cb) => { if (!held) return rr((t) => { if (held) queue.set(id++, cb); else cb(t); }); queue.set(++id, cb); return id; };
  window.cancelAnimationFrame = (i) => { if (!queue.delete(i)) rc(i); };
  window.hold = () => { vp = p0 = rp(); d0 = rd(); held = true; };
  window.step = (ms) => { vp += ms; const run = [...queue.values()]; queue = new Map(); for (const cb of run) cb(vp); };
  localStorage.setItem("guilded.play.sound", "off"); localStorage.setItem("trashpull.hint.v1", "9");
});
await ctx.route((u) => !u.href.startsWith(origin) && !/^(data|blob):/.test(u.href), (r) => r.abort());
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("page error", e.message.slice(0, 300))); page.on("console", (m) => { if (m.type() === "error") console.log("console", m.text().slice(0, 200)); });
await page.goto(`${origin}/?${q}`);
await page.waitForFunction(() => window.shot, null, { timeout: 90000 });
await page.waitForTimeout(3000);
// a first drag, so the "drag to move" line has gone
await page.mouse.move(200, 500); await page.mouse.down(); await page.mouse.move(260, 520, { steps: 6 }); await page.waitForTimeout(700); await page.mouse.move(150, 480, { steps: 6 }); await page.waitForTimeout(500); await page.mouse.up(); await page.waitForTimeout(300);
await page.evaluate(() => { window.auto = true; window.hold(); });
const info = () => page.evaluate(() => { const p = window.shot.party; return { tick: p.run.tick, level: p.members[0].level, offers: p.members.map((m) => m.offers.length), guard: p.members.map((m) => m.guard ?? 0), foes: p.run.monsters.length, phase: p.run.phase, near: p.members[0].xp / p.members[0].xpNext, alive: p.members.map((m) => m.alive) }; });
const step = (ms) => page.evaluate((ms) => window.step(ms), ms);
const WANT = Number(process.argv[5] ?? 5), began = Date.now();
let n = 0, at = await info(), f = 0;
const shot = () => page.screenshot({ path: join(out, `f${String(f++).padStart(3, "0")}.jpg`), type: "jpeg", quality: 88 });
while (Date.now() - began < 240000) {
  const close = at.level >= WANT - 1 && at.near > 0.75;
  if (close) { await step(33); await step(33.4); await page.waitForTimeout(25); await shot(); } else await step(100);
  if (n++ % 40 === 0) console.log(JSON.stringify(at));
  at = await info();
  if (at.level >= WANT - 1 && !at.offers[0]) await page.evaluate(() => { window.auto = false; });
  if (at.level >= WANT && at.offers[0]) break;
  if (at.phase !== "play") break;
}
console.log("cards", JSON.stringify(at));
// the second before the cards, then the choice
for (let i = 0; i < f; i++) { const keep = i - (f - 12), from = join(out, `f${String(i).padStart(3, "0")}.jpg`); if (keep < 0 && f > 12) unlinkSync(from); else if (f > 12) renameSync(from, join(out, `f${String(keep).padStart(3, "0")}.jpg`)); }
f = Math.min(f, 12); console.log("before", f);
for (let i = 0; i < 52; i++) {
  if (i === 21) { await page.evaluate(() => window.shot.choose(1)); }
  if ([6, 14, 24, 32].includes(i)) console.log(i, JSON.stringify(await info()));
  await step(33); await step(33.4); await page.waitForTimeout(25); await shot();
}
await browser.close(); server.close();
