// TEMPORARY (PR #2014 pictures only, removed in the next commit): photographs the new website parts for Kevin.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const server = spawn(process.execPath, ["scripts/preview-site.mjs"], { stdio: "inherit" });
await new Promise((resolve) => setTimeout(resolve, 1500));
const base = "http://127.0.0.1:8800";
mkdirSync("pictures", { recursive: true });
const shots = [
  { file: "1-home-apps-block.png", path: "/", el: ".our-apps", width: 1280 },
  { file: "2-home-apps-block-french.png", path: "/?lang=fr", el: ".our-apps", width: 1280 },
  { file: "3-article-apps-block-phone.png", path: "/articles/forever-raids/", el: ".our-apps", width: 390 },
  { file: "4-guide-apps-block.png", path: "/guide/install/", el: ".our-apps", width: 1280 },
  { file: "5-download-title.png", path: "/download/", width: 1280 },
  { file: "6-download-title-french.png", path: "/download/?lang=fr", width: 1280 },
  { file: "7-guild-rankings-top.png", path: "/_pictures/rankings/", width: 1280 },
  { file: "8-guild-rankings-about.png", path: "/_pictures/rankings/", el: ".about-rankings", width: 1280 },
  { file: "9-guild-rankings-about-french.png", path: "/_pictures/rankings-fr/", el: ".about-rankings", width: 1280 },
  { file: "10-guild-rankings-phone.png", path: "/_pictures/rankings/", width: 390, full: true }
];
const browser = await chromium.launch();
try {
  for (const shot of shots) {
    const page = await browser.newPage({ viewport: { width: shot.width, height: shot.width < 500 ? 844 : 800 }, colorScheme: "dark", locale: "en-CA" });
    await page.route("**/*", (route) => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    await page.goto(base + shot.path, { waitUntil: "load" });
    await page.evaluate(async () => { for (const image of document.querySelectorAll("img")) image.loading = "eager"; await document.fonts.ready; });
    await page.waitForTimeout(400);
    if (shot.el) await page.locator(shot.el).first().screenshot({ path: `pictures/${shot.file}` });
    else await page.screenshot({ path: `pictures/${shot.file}`, fullPage: !!shot.full });
    await page.close();
    console.log("took", shot.file);
  }
} finally {
  await browser.close();
  server.kill();
}
