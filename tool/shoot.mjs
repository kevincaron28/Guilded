import { chromium } from "@playwright/test";
import { readdirSync, readFileSync, statSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
const out = process.argv[2]; const root = "dist/site"; mkdirSync(out, { recursive: true });
const walk = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith(".html") ? [p] : []; });
const all = walk(root).map(p => "/" + relative(root, p).replaceAll("\\", "/").replace(/index\.html$/, "")).filter(p => !/^\/google|^\/creator|^\/samples/.test(p));
const samples = existsSync(`${root}/samples`) ? walk(`${root}/samples`).map(p => "/" + relative(root, p)) : [];
const only = existsSync("only.json") ? JSON.parse(readFileSync("only.json")) : null;
const pages = [...all, ...samples].filter(p => !only || only.some(o => p.startsWith(o)));
const sizes = { phone: { width: 390, height: 844 }, computer: { width: 1280, height: 800 } };
const browser = await chromium.launch();
const report = [];
const audit = () => {
  const vis = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  const sel = e => `${e.tagName.toLowerCase()}${e.id ? "#" + e.id : ""}${typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : ""}`;
  const w = document.documentElement.clientWidth;
  const inScroll = e => { for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return true; return false; };
  const els = [...document.querySelectorAll("body *")].filter(vis);
  const parse = c => { const m = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]; if (/^color\(srgb/.test(c)) return [m[0] * 255, m[1] * 255, m[2] * 255, m[3] ?? 1]; return [m[0], m[1], m[2], m[3] ?? 1]; };
  const lum = c => { const f = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const over = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const bg = e => { const stack = []; for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p); if (s.backgroundImage !== "none") return null; const c = parse(s.backgroundColor); if (c[3] > 0) { stack.push(c); if (c[3] === 1) break; } } let b = [13, 17, 19, 1]; for (const c of stack.reverse()) b = over(c, b); return b; };
  const contrast = [], small = [], tiny = [];
  for (const e of els) {
    if (![...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim())) continue;
    const s = getComputedStyle(e), size = parseFloat(s.fontSize);
    if (size < 12) small.push(`${sel(e)} ${size}px "${e.textContent.trim().slice(0, 40)}"`);
    const b = bg(e); if (!b) continue;
    const c = over(parse(s.color), b), a = lum(c), d = lum(b), r = (Math.max(a, d) + .05) / (Math.min(a, d) + .05);
    if (r < (size >= 24 || (size >= 18.66 && +s.fontWeight >= 700) ? 3 : 4.5)) contrast.push(`${sel(e)} ${r.toFixed(2)} "${e.textContent.trim().slice(0, 40)}"`);
  }
  for (const e of document.querySelectorAll("a[href],button,summary,input,select")) { if (!vis(e)) continue; const r = e.getBoundingClientRect(); const inline = getComputedStyle(e).display === "inline" && e.closest("p,li,td,figcaption"); if (!inline && (r.height < 24 || r.width < 24) && r.top > 60) tiny.push(`${sel(e)} ${Math.round(r.width)}x${Math.round(r.height)} "${e.textContent.trim().slice(0, 30)}"`); }
  const heads = [...document.querySelectorAll("h1,h2,h3,h4,h5")].filter(vis).map(h => [+h.tagName[1], h.textContent.trim().replace(/\s+/g, " ")]);
  const ids = [...document.querySelectorAll("[id]")].map(e => e.id);
  return {
    title: document.title, desc: document.querySelector('meta[name=description]')?.content, robots: document.querySelector('meta[name=robots]')?.content ?? "", h1: heads.filter(h => h[0] === 1).map(h => h[1]),
    skips: heads.filter((h, i) => i && h[0] > heads[i - 1][0] + 1).map(h => `h${h[0]} ${h[1]}`), heads: heads.map(h => `${"#".repeat(h[0])} ${h[1]}`),
    overflow: document.documentElement.scrollWidth > w ? els.filter(e => e.getBoundingClientRect().right > w + 1 && !inScroll(e)).slice(0, 5).map(sel) : [],
    broken: [...document.images].filter(i => vis(i) && !i.naturalWidth).map(i => i.getAttribute("src")), noalt: [...document.images].filter(i => !i.hasAttribute("alt")).map(i => i.getAttribute("src")),
    contrast: [...new Set(contrast)].slice(0, 15), small: [...new Set(small)].slice(0, 12), tiny: [...new Set(tiny)].slice(0, 15), dup: [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))],
    words: document.querySelector("main")?.innerText.split(/\s+/).length ?? 0, height: document.documentElement.scrollHeight,
    links: [...document.querySelectorAll("a[href]")].filter(vis).map(a => [a.getAttribute("href"), a.textContent.trim().replace(/\s+/g, " ").slice(0, 60)]), text: document.querySelector("main")?.innerText ?? ""
  };
};
const jobs = []; for (const path of pages) for (const lang of ["en", "fr"]) for (const size of Object.keys(sizes)) { if (path.startsWith("/samples/") && lang === "fr") continue; jobs.push({ path, lang, size }); }
const worker = async () => { for (let j; (j = jobs.shift());) {
  const ctx = await browser.newContext({ viewport: sizes[j.size], locale: j.lang === "fr" ? "fr-CA" : "en-CA", colorScheme: "dark", reducedMotion: "reduce", timezoneId: "America/Toronto", isMobile: j.size === "phone", hasTouch: j.size === "phone" });
  const page = await ctx.newPage(); const errors = [], failed = [];
  await page.route("**/*", r => new URL(r.request().url()).origin === "http://127.0.0.1:8800" ? r.continue() : r.abort());
  page.on("pageerror", e => errors.push(String(e))); page.on("response", r => { if (r.status() >= 400) failed.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  await page.goto(`http://127.0.0.1:8800${j.path}${j.lang === "fr" ? "?lang=fr" : ""}`, { waitUntil: "load" });
  await page.evaluate(async () => { for (const i of document.images) { i.loading = "eager"; } window.scrollTo(0, document.body.scrollHeight); await new Promise(r => setTimeout(r, 250)); window.scrollTo(0, 0); await document.fonts.ready; });
  const slug = (j.path === "/" ? "home" : j.path.replace(/^\/|\/$|\.html$/g, "").replaceAll("/", "_")) + (j.lang === "fr" ? ".fr" : "");
  mkdirSync(`${out}/${j.size}`, { recursive: true });
  await page.screenshot({ path: `${out}/${j.size}/${slug}.jpg`, type: "jpeg", quality: 72, fullPage: true });
  report.push({ ...j, slug, errors, failed: [...new Set(failed)], ...await page.evaluate(audit) }); await ctx.close(); } };
await Promise.all([1, 2, 3, 4].map(worker)); await browser.close();
report.sort((a, b) => a.slug.localeCompare(b.slug) || a.size.localeCompare(b.size));
writeFileSync(`${out}/report.json`, JSON.stringify(report)); console.log(report.length, "pictures");
