// Frames the pictures of preview-dungeon-board.ts as Discord posts (computer and phone widths). Usage: node scripts/preview-dungeon-board.mjs <dir>
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";
const dir = resolve(process.argv[2] ?? "dungeon-board-preview");
const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const md = s => esc(s).split("\n").map(l => { const small = l.startsWith("-# "); l = (small ? l.slice(3) : l).replace(/\\([^\w\s])/g, "$1").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`(.+?)`/g, "<code>$1</code>"); return small ? `<small>${l}</small>` : l ? `<div>${l}</div>` : "<div>&nbsp;</div>"; }).join("");
const embed = e => `<div class=e><h3>${md(e.title)}</h3><div>${md(e.description ?? "")}</div>${(e.fields ?? []).map(f => `<h4>${md(f.name)}</h4>${md(f.value)}`).join("")}${e.footer ? `<footer>${esc(e.footer.text)}</footer>` : ""}</div>`;
const post = (which, lang) => { const p = JSON.parse(readFileSync(join(dir, `post-${which}-${lang}.json`), "utf8")), img = readFileSync(join(dir, `card-${which}-${lang}.png`)).toString("base64");
  return `<div class=post><i>G</i><div class=m><b>Guilded</b> <span class=app>APP</span><img src="data:image/png;base64,${img}">${p.embeds.map(embed).join("")}${p.button ? `<a>${p.button} ↗</a>` : ""}</div></div>`; };
const css = `*{box-sizing:border-box}body{margin:0;background:#313338;color:#dbdee1;font:16px/1.375 "Noto Sans","Open Sans",sans-serif}.post{display:flex;gap:16px;padding:20px 16px}.post i{flex:0 0 40px;height:40px;border-radius:50%;background:#7a4a12;color:#ffd100;text-align:center;font:bold 22px/40px serif}.m{min-width:0;flex:1}.app{background:#5865f2;color:#fff;font-size:10px;padding:1px 5px;border-radius:3px}img{display:block;max-width:min(550px,100%);max-height:var(--h);border-radius:8px;margin:6px 0}.e{background:#2b2d31;border-left:4px solid #ffd100;border-radius:4px;padding:10px 14px 14px;margin:6px 0;max-width:516px;font-size:14px}h3{font-size:16px;margin:0 0 6px}h4{font-size:14px;margin:12px 0 4px}code{background:#1e1f22;padding:0 4px;border-radius:3px}small{display:block;font-size:12px;color:#949ba4;margin-bottom:3px}footer{font-size:12px;color:#b5bac1;margin-top:10px}a{display:inline-block;background:#4e5058;padding:7px 14px;border-radius:4px;color:#fff;font-size:14px}h2{margin:0;padding:14px 16px;background:#1e1f22;font-size:20px}h2 em{color:#ffd100;font-style:normal;float:right;font-size:14px;line-height:28px}`;
const browser = await chromium.launch();
const shot = async (file, width, html, h = "350px", scale = 2) => { const page = await browser.newPage({ viewport: { width, height: 800 }, deviceScaleFactor: scale }); await page.setContent(`<style>${css}:root{--h:${h}}</style>${html}`); await page.screenshot({ path: join(dir, file), fullPage: true }); await page.close(); };
const head = t => `<h2>${t}<em>EXEMPLE</em></h2>`;
const pair = (a, b, w) => `<div style="display:flex;align-items:flex-start;gap:14px;background:#1e1f22"><div style="width:${w}px;background:#313338">${a}</div><div style="width:${w}px;background:#313338">${b}</div></div>`;
await shot("1-computer-before-after.png", 1314, pair(head("Aujourd'hui") + post("before", "fr"), head("Proposition") + post("after", "fr"), 650));
await shot("2-phone-before-after.png", 794, pair(head("Aujourd'hui") + post("before", "fr"), head("Proposition") + post("after", "fr"), 390), "600px");
await shot("english.png", 650, head("English servers") + post("after", "en"));
await browser.close();
