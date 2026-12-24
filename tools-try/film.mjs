// Films one scene of the exported game, frame by frame on a clock of its own, so a slow machine still gives a smooth clip.
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(join(process.cwd(), "x.js"))("playwright");
const [root, out, name] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const WALK = JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../scripts/trash-pull-walk-save.json"), "utf8"));
const parse = (v) => (typeof v === "string" ? JSON.parse(v) : v);
const store = (who, change) => { const c = parse(WALK[who]["trashpull.campaign.v1"]), a = parse(WALK[who]["trashpull.account.v1"]); change?.(c, a); a.calendar = { claimed: 4, last: "2027-01-07" }; a.signIn = { last: "2027-01-07", streak: 4, best: 4, paid: [3] }; a.festivals = { "great-pull-2027": { stamps: [], n: {}, claimed: [], gifts: { n: 3, last: "2027-01-07" } } }; return { "trashpull.campaign.v1": c, "trashpull.account.v1": a, "trashpull.whatsnew.v1": "99.0.0", "trashpull.opened.v1": ["raid_roost", "arsenal", "codex", "raid_crown", "raid_court", "keys"] }; };
const without = (prefix) => (c) => { const h = c.heroes[c.hero]; for (const k of Object.keys(h.stars)) if (k.startsWith(prefix)) delete h.stars[k]; };
const SCENES = { first: { store: {}, bot: "kite", next: 12 }, mage: { store: store("young"), bot: "kite", next: 4 }, late: { store: store("veteran", without("blightmarch")), bot: "kite", next: 4 }, loss: { store: store("veteran", without("blightmarch")), bot: "stand", next: 6 } };
const def = SCENES[name];
const MIME = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".ttf": "font/ttf", ".mp3": "audio/mpeg", ".wav": "audio/wav" };
const server = createServer((q, r) => { let f = join(root, decodeURIComponent(new URL(q.url, "http://x").pathname)); if (!existsSync(f) || statSync(f).isDirectory()) f = join(root, "index.html"); r.writeHead(200, { "content-type": MIME[extname(f)] ?? "application/octet-stream" }); r.end(readFileSync(f)); });
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const W = 390, H = 780, FPS = 20;
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: true, locale: "en-CA", timezoneId: "America/Toronto" });
await ctx.addInitScript(({ store, bot }) => {
  globalThis.__bot = bot;
  if (!localStorage.getItem("seeded")) { localStorage.setItem("seeded", "1"); localStorage.setItem("guilded.play.sound", "off"); localStorage.setItem("guilded.play.prefs", JSON.stringify({ crowd: "full" })); for (const [k, v] of Object.entries(store)) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); }
  // the clock: real until __film() is called, then moved by hand
  const real = { now: performance.now.bind(performance), raf: requestAnimationFrame.bind(window), caf: cancelAnimationFrame.bind(window), st: setTimeout.bind(window), ct: clearTimeout.bind(window), si: setInterval.bind(window), ci: clearInterval.bind(window) };
  const RealDate = Date, shift = RealDate.parse("2027-01-07T15:00:00Z") - RealDate.now();
  let manual = false, t = 0, base = 0, id = 1e6; const frames = new Map(), timers = new Map();
  const now = () => (manual ? t : real.now());
  performance.now = now;
  class Moved extends RealDate { constructor(...a) { if (a.length) super(...a); else super(Moved.now()); } static now() { return RealDate.now() + shift + (manual ? t - base - (real.now() - base) : 0); } }
  globalThis.Date = Moved;
  window.requestAnimationFrame = (f) => { const k = ++id; frames.set(k, f); if (!manual) real.raf(() => { const g = frames.get(k); if (g && !manual) { frames.delete(k); g(now()); } }); return k; };
  window.cancelAnimationFrame = (k) => { frames.delete(k); };
  window.setTimeout = (f, ms = 0, ...a) => { if (!manual || ms < 5) return real.st(f, ms, ...a); const k = ++id; timers.set(k, { at: t + ms, f: () => f(...a) }); return k; };
  window.clearTimeout = (k) => { if (!timers.delete(k)) real.ct(k); };
  window.setInterval = (f, ms = 0, ...a) => { if (!manual) return real.si(f, ms, ...a); const k = ++id; timers.set(k, { at: t + ms, every: ms, f: () => f(...a) }); return k; };
  window.clearInterval = (k) => { if (!timers.delete(k)) real.ci(k); };
  globalThis.__film = () => { t = base = real.now(); manual = true; };
  globalThis.__advance = (ms) => {
    t += ms;
    for (const a of document.getAnimations()) { try { const end = a.effect.getComputedTiming().endTime; a.pause(); const c = Number(a.currentTime ?? 0) + ms; if (Number.isFinite(end) && c >= end) a.finish(); else a.currentTime = c; } catch { /* gone */ } }
    for (const [k, x] of [...timers]) if (x.at <= t) { if (x.every) x.at += x.every; else timers.delete(k); x.f(); }
    const due = [...frames]; frames.clear(); for (const [, f] of due) f(t);
  };
}, { store: def.store, bot: def.bot });
const page = await ctx.newPage();
await page.route((u) => !u.href.startsWith(origin) && !/^(data|blob):/.test(u.href), (r) => r.abort());
page.on("pageerror", (e) => console.log("PAGEERROR " + e.message.slice(0, 200)));
await page.goto(origin); const pull = page.getByRole("button", { name: /^PULL!/ }).first(); await pull.waitFor({ timeout: 60000 }); await page.waitForTimeout(3000);
await page.evaluate(() => globalThis.__film());
let n = 0; const stats = [];
const roll = async (seconds, until) => { for (let i = 0; i < seconds * FPS; i++) {
  await page.evaluate((ms) => globalThis.__advance(ms), 1000 / FPS); await page.waitForTimeout(8);
  writeFileSync(join(out, `f${String(n++).padStart(5, "0")}.jpg`), await page.screenshot({ type: "jpeg", quality: 80 }));
  if (n % FPS === 0) stats.push(await page.evaluate(() => { const r = globalThis.__run; if (!r) return null; const v = r.monsters.filter((m) => Math.abs(m.x - r.x) < 175 * 16 && Math.abs(m.y - r.y) < 350 * 16).length; return [Math.round(r.tick / 30), v, r.monsters.length, r.kills, r.hp, r.maxHp, r.phase]; }));
  if (until && n % 5 === 0 && await until()) return true; } return false; };
const over = () => page.getByRole("button", { name: /^(NEXT PULL!|AGAIN|REVENGE!)$/ }).filter({ visible: true }).count();
await roll(1.5); await pull.click({ timeout: 20000, force: true });
const ended = await roll(130, over); console.log("ENDED " + ended + " frame " + n);
await roll(5); await page.getByRole("button", { name: /^(NEXT PULL!|REVENGE!|AGAIN)$/ }).filter({ visible: true }).first().click({ force: true }).catch((e) => console.log("NEXT " + e.message.slice(0, 200)));
await roll(def.next);
await browser.close(); server.close();
console.log("STATS " + JSON.stringify(stats));
execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-framerate", String(FPS), "-i", join(out, "f%05d.jpg"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "27", "-preset", "slow", "-movflags", "+faststart", join(out, "clip.mp4")]);
const send = (file, as) => { const d = readFileSync(file).toString("base64"); console.log(`FILE-BEGIN ${as}`); for (let i = 0; i < d.length; i += 16000) console.log("F " + d.slice(i, i + 16000)); console.log("FILE-END"); };
send(join(out, "clip.mp4"), `${name}.mp4`);
