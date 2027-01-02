// Pictures only, never merged. A small phone: 360 x 740.
import { chromium } from "@playwright/test";
const shots = [["player", "/leaderboards/character/Ysolde%20Frostmere?", ".pnext"], ["top-player", "/leaderboards/character/Brannoc%20Ashvale?", ".ptitle"], ["ranking", "/leaderboards/characters/?bracket=60&", null], ["dungeon", "/leaderboards/dungeons/?dungeon=289&", null], ["wings", "/leaderboards/dungeons/?dungeon=429&", null], ["brd", "/leaderboards/dungeons/?dungeon=230&", null], ["run", "/leaderboards/run/sample7?", null], ["titles", "/leaderboards/scoring/?", "#titles"]];
const browser = await chromium.launch();
for (const lang of ["en", "fr"]) {
  const page = await browser.newPage({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  for (const [name, path, at] of shots) {
    const answer = await page.goto(`http://127.0.0.1:8899${path}lang=${lang}`, { waitUntil: "load" });
    await page.evaluate(async () => { for (const image of document.images) image.loading = "eager"; await Promise.race([Promise.all([...document.images].map((image) => image.complete || new Promise((done) => { image.onload = image.onerror = done; }))), new Promise((done) => setTimeout(done, 4000))]); await document.fonts.ready; });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    const top = at ? await page.evaluate((css) => { const box = document.querySelector(css)?.getBoundingClientRect(); return box ? Math.max(0, box.top + scrollY - 12) : -1; }, at) : 0;
    console.log(`PAGE ${name}-${lang} status ${answer.status()} width ${wide} top ${top}`);
    const tall = await page.evaluate(() => document.documentElement.scrollHeight);
    const bytes = await page.screenshot({ type: "jpeg", quality: 72, fullPage: true, clip: { x: 0, y: Math.max(0, top), width: 360, height: Math.min(1100, tall - Math.max(0, top)) } });
    const text = bytes.toString("base64");
    for (let i = 0, part = 0; i < text.length; i += 30000, part++) console.log(`SHOT ${name}-${lang} ${part} ${text.slice(i, i + 30000)}`);
  }
  await page.close();
}
await browser.close();
