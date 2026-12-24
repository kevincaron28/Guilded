// Turns the repository's own tests into sample pages: every page a test asks the bot for is written to dist/site/samples/.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
mkdirSync("dist/site/samples", { recursive: true });
const save = `import { existsSync as __e, readFileSync as __r, writeFileSync as __w } from "node:fs";
const __save = async (tag, target, answer) => { const r = await answer; try { if (typeof r?.body === "string" && r.body.startsWith("<!doctype")) { const slug = tag + "_" + (String(target).replace(/^https?:..[^/]+/, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 60) || "home") + (r.status === 200 ? "" : "-" + r.status); const p = "dist/site/samples/" + slug + ".html"; if (!__e(p) || __r(p, "utf8").length < r.body.length) __w(p, r.body); } } catch (error) { console.error(error); } return r; };
`;
const patch = (file, tag, from, to) => { const text = readFileSync(`tests/${file}`, "utf8"); if (!text.includes(from)) { console.error("no match in", file); return; } writeFileSync(`tests/zz-${file}`, "// @ts-nocheck\n" + save + text.replace(from, to)); };
patch("public-leaderboard.test.ts", "board", "return app.respond({ method, path: url.pathname, query: url.searchParams, headers, ...(body !== undefined ? { body } : {}) }) as Promise<WebResponse>;", 'return __save("board", target, app.respond({ method, path: url.pathname, query: url.searchParams, headers, ...(body !== undefined ? { body } : {}) })) as Promise<WebResponse>;');
const web = readFileSync("tests/web-recruitment.test.ts", "utf8");
const m = /return app\.respond\([^;]+\)(?: as Promise<WebResponse>)?;/.exec(web);
if (m) patch("web-recruitment.test.ts", "web", m[0], `return __save("web", target, ${m[0].slice(7).replace(/;$/, "").replace(/ as Promise<WebResponse>$/, "")}) as Promise<WebResponse>;`); else console.error("web-recruitment: no request()");
writeFileSync("tests/zz-raids.test.ts", `// @ts-nocheck
import { expect, it, vi } from "vitest"; import { writeFileSync } from "node:fs";
vi.mock("../src/database.js", () => ({ prisma: {} }));
import { buildRaidBoard, raidBoardBody, singleRaidBody, RAID_CATALOG } from "../src/services/raid-progress.js";
import { layout } from "../src/services/web-layout.js"; import { renderGuildPage } from "../src/services/guild-page.js"; import { notFoundBody } from "../src/services/leaderboard-hub.js";
it("writes samples", () => {
  const at = (d, h) => new Date(Date.UTC(2026, 11, d, h)); const kills = [];
  const bosses = [["Chillhowl", 3491], ["Elder Tangleclaw", 3486], ["Khalith the Dreadspinner", 3487], ["Well of Sorrow", 3488], ["Amethrax", 3489]];
  [["a", 5, 10], ["b", 4, 11], ["c", 2, 14]].forEach(([g, n, d]) => bosses.slice(0, n).forEach(([bossName, encounterId], i) => kills.push({ guildId: g, instanceId: 3052, instanceName: "Barrow Deeps", encounterId, bossName, difficultyId: 3, killedAt: at(d + i, 2 + i), durationSec: 180 + 20 * i, reporters: 3 })));
  const guilds = new Map([["a", { id: "a", slug: "sample-one", name: "Sample Guild One", faction: "HORDE" }], ["b", { id: "b", slug: "sample-two", name: "Sample Guild Two", faction: "ALLIANCE" }], ["c", { id: "c", slug: "sample-three", name: "Sample Guild Three", faction: "HORDE" }]]);
  const board = buildRaidBoard(kills, guilds, new Map([[3052, 8]]));
  for (const lang of ["en", "fr"]) { const t = (e, f) => lang === "fr" ? f : e; const page = (path, title, body) => layout({ lang, title, path, body, account: null, csrf: null, signInOn: true });
    writeFileSync("dist/site/samples/raids-" + lang + ".html", page("/leaderboards/raids/", t("Raid progress", "Progression en raid"), raidBoardBody(board, { t, lang, now: at(20, 0) })));
    writeFileSync("dist/site/samples/raid-one-" + lang + ".html", page("/leaderboards/raids/3052/", "Barrow Deeps", singleRaidBody(board.raids[0], { t, lang, now: at(20, 0) })));
    writeFileSync("dist/site/samples/notfound-" + lang + ".html", page("/leaderboards/x/", "404", notFoundBody(t, lang)));
    writeFileSync("dist/site/samples/guild-" + lang + ".html", renderGuildPage({ slug: "sample", name: "Sample Guild", language: lang, indexable: true, intro: t("A sample guild for this picture.", "Une guilde d'exemple pour cette image."), sections: ["cores", "loot", "rosters", "rankings", "recruitment"], cores: [{ name: "Core One", description: null, realm: "Sample", schedule: "Wed 8-11pm", timezone: "America/Toronto", lootMode: "EPGP", decayPercent: 0.1, minEp: 0, roster: [{ name: "Tankone", className: "Warrior", role: "TANK", bench: false, trial: false }, { name: "Healone", className: "Priest", role: "HEALER", bench: true, trial: false }], ranking: [{ name: "Tankone", ep: 120, gp: 60, pr: 2 }] }], recruitment: { text: t("We raid twice a week.", "Nous raidons deux fois par semaine."), inviteUrl: "https://discord.gg/abc123" }, dungeonPage: "/leaderboards/guild/sample", armory: { fetchedAt: at(20, 0), memberCount: 120, faction: "HORDE", rows: Array.from({ length: 120 }, (_, i) => ({ name: "Member" + i, level: 60 - i % 30, className: ["Druid", "Mage", "Warrior"][i % 3], rankLabel: "Rank " + i % 6, source: "armory" })) } }));
  }
  expect(1).toBe(1);
});
`);
writeFileSync("only.json", JSON.stringify(["/samples/"]));
