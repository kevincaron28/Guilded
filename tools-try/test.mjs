// Serves the page three folders deep with a policy like the one it will live under, starts a fight, and says what was refused.
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { createRequire } from "node:module";
const { chromium } = createRequire(join(process.cwd(), "x.js"))("playwright");
const root = process.argv[2], base = "/a/b/c/";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".ttf": "font/ttf", ".mp3": "audio/mpeg", ".wav": "audio/wav" };
const server = createServer((q, r) => {
  const p = decodeURIComponent(new URL(q.url, "http://x").pathname), f = join(root, p.slice(base.length) || "index.html");
  if (!p.startsWith(base) || !existsSync(f) || statSync(f).isDirectory()) { console.log("MISSING " + p); r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": MIME[extname(f)] ?? "application/octet-stream", "content-security-policy": "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:" });
  r.end(readFileSync(f));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await (await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true })).newPage();
page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE " + m.text().slice(0, 300)); });
page.on("pageerror", (e) => console.log("PAGEERROR " + e.message.slice(0, 300)));
await page.goto(`http://127.0.0.1:${server.address().port}${base}`);
const shot = async (n) => { const d = (await page.screenshot({ type: "jpeg", quality: 70 })).toString("base64"); console.log("THUMB-BEGIN " + n + ".jpg"); for (let i = 0; i < d.length; i += 4000) console.log("THUMB " + d.slice(i, i + 4000)); console.log("THUMB-END"); };
await page.waitForTimeout(9000); await shot("try-home");
await page.getByRole("button", { name: /^PULL!/ }).first().tap(); await page.waitForTimeout(9000); await shot("try-fight");
console.log("WIDE " + JSON.stringify(await page.evaluate(() => { const o = []; for (const el of document.querySelectorAll("*")) { const r = el.getBoundingClientRect(); if (r.right > innerWidth + 4 && r.width) o.push([el.tagName, Math.round(r.left), Math.round(r.right), (el.textContent || "").slice(0, 30)]); } return [innerWidth, innerHeight, visualViewport.width, o.slice(0, 12)]; })));
await b.close(); server.close(); console.log("TRY DONE");
