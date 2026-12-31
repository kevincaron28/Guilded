// A picture of every Trash Pull screen, in English and French, on a small and a large phone: the game exported for the web
// (APP_VARIANT=game) and walked by Playwright with prepared saves and a chosen day. Used to look the game over before a release
// (docs/plans/TRASH_PULL_ROADMAP.md) and run by .github/workflows/trash-pull-screens.yml. Nothing leaves the machine: every
// request that is not the export itself is answered here (the world board with made-up rows) or refused, the online link (a
// WebSocket) talks to a made-up server below, and the workflow builds the export with an address that leads nowhere for it.
// Playwright's page.route does not see WebSockets: without the two, each picture would make an account on the live server.
//
// Usage: node trash-pull-screens.mjs EXPORT_DIR OUT_DIR [--only name,name] [--lang en,fr] [--size small,large] [--part 1/4] [--log]
/* global localStorage, document, getComputedStyle, performance, requestAnimationFrame, cancelAnimationFrame -- used inside the page, not here */
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(join(process.cwd(), "x.js"));
const { chromium } = require("playwright");
const here = dirname(fileURLToPath(import.meta.url));
const [exportDir, outDir, ...rest] = process.argv.slice(2);
const opt = (name) => { const i = rest.indexOf(`--${name}`); return i < 0 ? null : (rest[i + 1] ?? "").split(",").filter(Boolean); };
const only = opt("only"), langs = opt("lang") ?? ["en", "fr"], sizes = opt("size") ?? ["small", "large"], toLog = rest.includes("--log");
const [part, parts] = (opt("part")?.[0] ?? "1/1").split("/").map(Number);
const SIZE = { small: { width: 360, height: 640 }, medium: { width: 411, height: 731 }, large: { width: 430, height: 932 } };
// pages made to fit one screen: also on a 1080 x 1920 phone, between the two
const ONE_SCREEN = ["hub", "hub-veteran", "heroes", "heroes-first", "heroes-veteran", "event-pull", "crypt", "endless", "gifts", "character", "road"];
const WALK = JSON.parse(readFileSync(resolve(here, "../../scripts/trash-pull-walk-save.json"), "utf8"));
const parse = (v) => (typeof v === "string" ? JSON.parse(v) : v);
const clone = (v) => JSON.parse(JSON.stringify(v));
const save = (who, change = () => {}) => { const c = clone(parse(WALK[who]["trashpull.campaign.v1"])), a = clone(parse(WALK[who]["trashpull.account.v1"])); change(c, a); return { "trashpull.campaign.v1": c, "trashpull.account.v1": a }; };
/** Today's sign-in gifts already taken, so the sheet stays closed where it is not the subject. */
const claimed = (day, stores) => { const a = stores["trashpull.account.v1"]; if (a && !a.calendar) { a.calendar = { claimed: 4, last: day }; a.signIn = { last: day, streak: 4, best: 4, paid: [3] }; if (a.festivals === undefined && day >= "2027-01-07" && day <= "2027-01-24") a.festivals = { "great-pull-2027": { stamps: [], n: {}, claimed: [], gifts: { n: 3, last: day } } }; } return stores; };
/** Everything the shop sells, worn (game/shop.ts ShopWear). */
const WORN = { sets: { rogue: "bandit_king", warrior: "gravekeeper", mage: "snowy_owl", hunter: "luna_moth", priest: "candle_keeper", druid: "autumn_stag", paladin: "bell_ringer", shaman: "blue_dart", warlock: "white_raven" }, back: "ghostbone", pet: "scraps", finish: "grave_grab", trail: "trail_leaves", pull: "pull_blizzard" };
/** A wallet that got every piece (game/shinies.ts), the ids as game/shop.ts writes them. */
const EVERYTHING = Object.fromEntries([...readFileSync(new URL("../src/game/shop.ts", import.meta.url), "utf8").matchAll(/(?:outfit\(|piece\("\w+", |\[)"(\w+)", /g)].map((m) => [m[1], 100]));
const wallet = (earned, got = {}) => ({ earned: earned + Object.values(got).reduce((n, x) => n + x, 0), bought: 0, got, zones: [] });
const CLOSED = { "trashpull.whatsnew.v1": "99.0.0", "trashpull.opened.v1": ["raid_roost", "arsenal", "codex", "raid_crown", "raid_court", "keys"] };

const HEROES = ["mage", "warrior", "rogue", "hunter", "priest", "druid", "paladin", "shaman", "warlock"];
/** For each hero: an outfit, a trail, a PULL, wings and a companion from the shop, worn in the fights below. */
const WORN_FIGHTS = [["rogue", "red_panda", "trail_paws", "pull_cherry_gust", "moth_wings", "acorn_squirrel"], ["warrior", "royal_tomb", "trail_candles", "pull_vigil", "candle_wings", "lantern_moth"], ["mage", "night_owl", "trail_snow", "pull_blizzard", "owl_wings", "owl_chick"], ["hunter", "moth_hunter", "trail_moths", "pull_moth_moon", "moth_wings", "lantern_moth"], ["priest", "candle_keeper", "trail_candles", "pull_vigil", "candle_wings", "acorn_squirrel"],
  ["druid", "autumn_stag", "trail_leaves", "pull_leaf_storm", "leaf_wings", "acorn_squirrel"], ["paladin", "bell_ringer", "trail_song", "pull_cherry_gust", "leaf_wings", "owl_chick"], ["shaman", "toad_caller", "trail_bubbles", "pull_plague_toll", "owl_wings", "little_toad"], ["warlock", "crow_doctor", "trail_feathers", "pull_plague_toll", "crow_wings", "errand_crow"]];
const NAMES = ["Marlowe", "Tessaline", "Brix", "Oakhollow", "Juniper", "Vex", "Sablewing", "Dorrin", "Pim", "Quillfeather", "Grumbold", "Isolde"];
const world = (day) => ({ enabled: true, day, engineVersion: 4, nextDayAt: null, world: NAMES.map((name, i) => ({ name, guild: ["The Night Shift", "Pull First", "Les Raclures"][i % 3], score: 48210 - i * 2870, won: i < 7, hero: HEROES[i % 9], seconds: 60 - (i % 4), kills: 300 - i * 9 })) });

/** The online server, made up: my account, three friends, one open party. Never connects anywhere. */
const online = (at, off, party) => (ws) => {
  let mine = null, sent = 0, clock = null;
  const seats = () => [mine, ...(party ?? [["Tessaline", "priest"]]).map(([name, hero, wear]) => ({ name, hero, save: { ...mine.save, account: { ...mine.save.account, wear } } }))];
  const say = (msg) => ws.send(JSON.stringify(msg));
  ws.onMessage((raw) => {
    const m = JSON.parse(String(raw));
    if (off) return;
    if (m.t === "hello") {
      say({ t: "me", id: "p1", name: "Adventurer", tag: "0427", code: "TRSHPL", hidden: false });
      say({ t: "friends", list: [
        { id: "f1", name: "Tessaline", tag: "1180", state: "friend", st: "on", at }, { id: "f2", name: "Brix", tag: "7731", state: "friend", st: "run", fight: "brightvale-9", heroic: false, seats: 3, at },
        { id: "f3", name: "Oakhollow", tag: "2054", state: "friend", st: "off", at: at - 7_200_000 }, { id: "f4", name: "Quillfeather", tag: "9032", state: "in" }, { id: "f5", name: "Pim", tag: "3309", state: "played" }] });
    } else if (m.t === "create") {
      say({ t: "room", code: "QWERT", seat: 0, token: "x", host: 0, phase: "lobby", dungeon: m.dungeon, heroic: false, heat: {}, public: true,
        members: (mine = { name: m.name, hero: m.hero, save: m.save, s: 0, p: -1 }, seats()).map((x, i) => ({ name: x.name, hero: x.hero, save: x.save, ready: i > 0, online: true })) });
    } else if (m.t === "start") {
      // the fight, stepped as the relay does: my stick and card come back in a step, the partners walk in small circles beside me and take their first card
      say({ t: "start", seed: 20270203, dungeon: "brightvale-9", heroic: false, heat: {}, in: 1000, seats: seats().map(({ name, hero, save }) => ({ name, hero, save })) });
      const from = Date.now() + 1000;
      clock = setInterval(() => {
        const due = Math.floor((Date.now() - from) * 30 / 1000), s = [], k = sent;
        for (; sent < due && s.length < 6; sent++) { s.push(seats().map((_, i) => (i ? (((sent >> 3) + i * 5) % 16 + 1) * 4 + (sent % 20 === 0 ? 1 : 0) : mine.s * 4 + mine.p + 1))); mine.p = -1; }
        if (s.length) try { say({ t: "f", k, s }); } catch { clearInterval(clock); }
      }, 33);
      clock.unref(); // it must not keep the script alive once the page is gone
    } else if (m.t === "in") { mine.s = m.s; if (m.p !== undefined) mine.p = m.p; }
    else if (m.t === "done" || m.t === "leave") clearInterval(clock);
    else if (m.t === "save") say({ t: "saved", at });
    else if (m.t === "lobbies") say({ t: "lobbies", list: [{ room: "ABCD", fight: "brightvale-9", heroic: false, seats: 2, lo: 5, hi: 9, roles: { tank: 1, healer: 0, damage: 1 }, host: "Tessaline", friend: true }] });
  });
};

/** The Great Pull with the first `n` headliners beaten, this many monsters cleared and these prizes taken. */
const PULLED = (n, kills, claimed) => ({ "great-pull-2027": { stamps: ["brightvale", "harrowfields", "gloamwood", "mirefen", "sunscar", "frosthollow", "cinderdeep", "blightmarch"].flatMap((z) => [`${z}-8`, `${z}-9`]).slice(0, n), n: { kills }, claimed, gifts: { n: 7, last: "2027-01-14" } } });

/** All of the War Banner pack, worn. */
const WAR_BANNER = { title: "supporter", frame: "supporter", pull: "supporter", crown: "supporter" };

/** Each scenario: the save, the day, and the steps to its screens. `s` has tap (by its English and French label), shot and page. */
const SCENES = {
  "new-player": { day: "2027-01-07", store: () => ({}), run: async (s) => { await s.shot("hub-new", { fold: true }); await s.home("Fights", "Combats"); await s.shot("fights-new"); } },
  gifts: { day: "2027-01-12", gifts: true, store: () => ({ ...save("young", (_c, a) => { a.calendar = { claimed: 3, last: "2027-01-11" }; a.signIn = { last: "2027-01-11", streak: 6, best: 6, paid: [3] }; a.festivals = { "great-pull-2027": { stamps: [], n: {}, claimed: [], gifts: { n: 3, last: "2027-01-11" } } }; }), ...CLOSED }), run: async (s) => {
    await s.shot("gifts"); await s.page.getByRole("button", { name: /^(Claim today's gifts|Prendre les cadeaux du jour)$/ }).click(); await s.page.waitForTimeout(1200); await s.shot("gifts-claimed"); } },
  "gifts-late": { day: "2027-03-12", gifts: true, store: () => ({ ...save("veteran", (_c, a) => { a.calendar = { claimed: 30, last: "2027-03-10" }; a.signIn = { last: "2027-03-10", streak: 29, best: 29, paid: [3, 7, 14, 21] }; }), ...CLOSED }), run: async (s) => {
    await s.shot("gifts-late"); await s.page.getByRole("button", { name: /^(Claim today's gifts|Prendre les cadeaux du jour)$/ }).click(); await s.page.waitForTimeout(1200); await s.shot("gifts-late-claimed"); } },
  hub: { day: "2027-01-12", store: () => ({ ...save("young"), ...CLOSED }), run: async (s) => { await s.shot("hub", { fold: true }); await s.page.getByRole("button", { name: /^(Next hero|Héros suivant)/ }).click(); await s.page.waitForTimeout(900); await s.shot("hub-hero", { fold: true }); await s.home("Fights", "Combats"); await s.shot("fights"); } },
  "hub-news": { day: "2027-01-03", store: () => ({ ...save("young"), "trashpull.whatsnew.v1": "1.0.0" }), run: async (s) => { await s.shot("hub-news", { fold: true }); } },
  "hub-veteran": { day: "2027-03-12", store: () => ({ ...save("veteran"), ...CLOSED, "trashpull.opened.v1": ["raid_roost", "arsenal", "codex", "raid_crown", "keys"] }), run: async (s) => { await s.shot("hub-veteran", { fold: true }); await s.home("Fights", "Combats"); await s.shot("fights-veteran"); } },
  crypt: { day: "2027-01-12", store: () => ({ ...save("young"), ...CLOSED }), run: async (s) => { await s.tap("Today's crypt", "Crypte du jour"); await s.shot("crypt"); } },
  world: { day: "2027-01-12", store: () => ({ ...save("young"), ...CLOSED }), run: async (s) => { await s.home("Fights", "Combats"); await s.tap("World board", "Classement"); await s.shot("world"); } },
  "world-off": { day: "2027-01-12", offline: true, store: () => ({ ...save("young"), ...CLOSED }), run: async (s) => { await s.home("Fights", "Combats"); await s.tap("World board", "Classement"); await s.shot("world-off"); } },
  "friends-none": { day: "2027-01-12", offline: true, store: () => ({ ...save("young"), ...CLOSED }), run: async (s) => { await s.home("Friends", "Amis"); await s.page.waitForTimeout(7000); await s.shot("friends-none"); } },
  friends: { day: "2027-01-12", store: () => ({ ...save("young"), ...CLOSED }), run: async (s) => { await s.home("Friends", "Amis"); await s.shot("friends"); } },
  settings: { day: "2027-01-12", store: () => ({ ...save("veteran"), ...CLOSED }), run: async (s) => { await s.page.getByRole("button", { name: /^(Settings|Réglages|Paramètres)$/ }).first().click(); await s.page.waitForTimeout(900); await s.shot("settings"); await s.tap("Link my guild", "Lier ma guilde"); await s.shot("sign-in"); } },
  // the shop (src/game/ShopPage.tsx, with the pretend shop's prices): a shelf at a time with one of its pieces on the pedestal, a second tap on Buy, then the purse
  shop: { day: "2027-02-03", store: () => ({ ...save("veteran", (_c, a) => { a.embers = 520; a.shiny = wallet(440, { bandit_king: 400 }); a.cosmetics = { titles: [], frames: [], looks: [], shop: { sets: { rogue: "bandit_king" } } }; }), ...CLOSED }), run: async (s) => {
    const look = async (key, name) => { await s.page.getByRole("button", { name }).first().click(); await s.page.waitForTimeout(700); await s.shot(`shop-${key}`, { fold: true }); };
    await s.shot("shop-hub", { fold: true }); await s.tap("Shop", "Boutique"); await s.shot("shop-first");
    await look("bandit", /^(Bandit King|Roi des bandits)\./); await look("red-panda", /^(Red Panda|Panda roux)$/); await look("stag", /^(Autumn Stag|Cerf d'automne)\./); await look("winter-stag", /^(Winter Stag|Cerf d'hiver)$/);
    await s.tap("Extras", "Extras"); await look("scraps", /^(Scraps|Grappille)/); await look("sure", /^(Buy|Acheter)/);
    await s.tap("Effects", "Effets"); await look("pull", /^(Whiteout|Blanc total)\./); await look("trail", /^(Falling Leaves|Feuilles mortes)\./); await look("grab", /^(Grave Grab|Poigne du tombeau)/);
    await s.tap("Names", "Noms"); await look("frame", /^(Moth frame|Cadre du papillon)\./); await look("embers", /^(Lantern frame|Cadre de la lanterne)/);
    await s.tap("Outfits", "Tenues"); await s.page.getByRole("button", { name: /^(Shinies|Brillants):/ }).first().click(); await s.page.waitForTimeout(700); await s.shot("shop-purse"); } },
  // the shop open with its packs on hold (src/game/shopOpen.ts), and the pieces of a look seen together
  "shop-hold": { day: "2027-02-03", store: () => ({ ...save("veteran", (_c, a) => { a.embers = 520; a.shiny = wallet(263, { gravekeeper: 400 }); a.cosmetics = { titles: [], frames: [], looks: [], shop: { sets: { warrior: "gravekeeper" } } }; }), ...CLOSED, "demo.hold": "1" }), run: async (s) => {
    const pick = async (name) => { await s.page.getByRole("button", { name }).first().click(); await s.page.waitForTimeout(1300); };
    await s.shot("shop-hold-hub", { fold: true }); await s.tap("Shop", "Boutique"); await s.page.waitForTimeout(600); await s.shot("shop-hold-first", { fold: true });
    for (const [key, name] of [["crow", /^(Crow Doctor|Docteur corbeau)\./], ["owl", /^(Snowy Owl Sage|Sage harfang)\./], ["stag", /^(Autumn Stag|Cerf d'automne)\./], ["moth", /^(Moth Hunter|Chasse-papillons)\./]]) {
      await pick(name); await s.shot(`shop-hold-${key}`, { fold: true }); await pick(/^(See the whole look|Voir l'ensemble)$/); await s.shot(`shop-hold-${key}-whole`, { fold: true }); await pick(/^(Just this piece|Cette pièce seule)$/); }
    await s.tap("Effects", "Effets"); await pick(/^(Vigil|Veillée)\./).catch(() => {}); await s.shot("shop-hold-get", { fold: true });
    await s.page.getByRole("button", { name: /^(Shinies|Brillants):/ }).first().click(); await s.page.waitForTimeout(700); await s.shot("shop-hold-purse"); } },
  // the day the shop opens: a player from the version before, with no Shinies yet
  "shop-day": { day: "2027-01-15", store: () => ({ ...save("young"), "trashpull.whatsnew.v1": "1.3.4", "demo.hold": "1" }), run: async (s) => {
    await s.shot("shop-day-news", { fold: true }); await s.page.getByText(/^(Got it|Compris|OK|C'est noté)!?$/).first().click({ timeout: 3000 }).catch(() => {}); await s.page.waitForTimeout(900); await s.shot("shop-day-hub", { fold: true });
    await s.tap("Shop", "Boutique"); await s.page.waitForTimeout(700); await s.shot("shop-day-page"); } },
  // each PULL and trail on the pedestal
  "shop-effects": { day: "2027-02-03", sizes: ["large"], langs: ["en"], store: () => ({ ...save("veteran", (_c, a) => { a.shiny = wallet(2000, {}); a.cosmetics = { titles: [], frames: [], looks: [], shop: {} }; }), ...CLOSED }), run: async (s) => {
    await s.tap("Shop", "Boutique"); await s.tap("Effects", "Effets");
    for (const n of ["Leaf Storm", "Whiteout", "Moth Moon", "Plague Toll", "Vigil", "Cherry Gust", "Falling Leaves", "First Snow", "Candlelight", "Moth Wake", "Guilty Paws", "Loose Feathers", "Swamp Bubbles", "Little Tune"]) {
      await s.page.getByRole("button", { name: new RegExp(`^${n}\\.`) }).first().click(); await s.page.waitForTimeout(1300); await s.shot(`shop-effects-${n.toLowerCase().replaceAll(" ", "-")}`, { fold: true }); } } },
  // every wing, companion and finisher on the pedestal
  "shop-extras": { day: "2027-02-03", store: () => ({ ...save("veteran", (_c, a) => { a.shiny = wallet(2000, { bandit_king: 400 }); a.cosmetics = { titles: [], frames: [], looks: [], shop: { sets: { rogue: "bandit_king" } } }; }), ...CLOSED }), run: async (s) => {
    const each = async (names, key) => { for (const [i, [en, fr]] of names.entries()) { await s.page.getByRole("button", { name: new RegExp(`^(${en}|${fr})\\.`) }).first().click(); await s.page.waitForTimeout(700); await s.shot(`shop-extras-${key}-${i}`, { fold: true }); } };
    await s.tap("Shop", "Boutique"); await s.tap("Extras", "Extras");
    await each([["Moth Wings", "Ailes de papillon de nuit"], ["Crow Wings", "Ailes de corbeau"], ["Snowy Owl Wings", "Ailes de harfang"], ["Maple Wings", "Ailes d'érable"], ["Candlelight Wings", "Ailes de cierges"]], "wings");
    await each([["Lily the Toad", "Nénu le crapaud"], ["Quill the Crow", "Plume le corbeau"], ["Professor Fluff", "Professeur Duvet"], ["Wick the Moth", "Mèche le papillon"], ["Sir Acorn", "Sire Gland"]], "pet");
    await s.tap("Effects", "Effets");
    await each([["Bell Toll", "Coup de cloche"], ["Toad Gulp", "Gobe-boss"], ["Root Grasp", "Poigne des racines"], ["Murder of Crows", "Nuée de corbeaux"]], "finish"); } },
  "shop-worn": { day: "2027-02-03", store: () => ({ ...save("veteran", (c, a) => { c.heroes.rogue = clone(c.heroes.warrior); c.hero = "rogue"; a.shiny = wallet(1250, EVERYTHING); a.cosmetics = { titles: [], frames: [], looks: [], frame: "moth", shop: WORN }; }), ...CLOSED }), run: async (s) => {
    await s.shot("shop-worn-hub", { fold: true }); await s.tap("Shop", "Boutique"); await s.shot("shop-worn-page", { fold: true }); } },
  // the painted frames round the name on the home
  ...Object.fromEntries(["bell", "wax", "lily", "feather", "maple"].map((f) => [`shop-frame-${f}`, { day: "2027-02-03", sizes: ["large"], langs: ["en"], store: () => ({ ...save("veteran", (_c, a) => { a.shiny = wallet(1250, EVERYTHING); a.cosmetics = { titles: [], frames: [], looks: [], frame: f, shop: {} }; }), ...CLOSED }), run: async (s) => { await s.shot(`shop-frame-${f}`, { fold: true }); } }])),
  // what the pieces look like in a fight: one hero at a time, a few blasts of its PULL, then the walk in between
  ...Object.fromEntries(WORN_FIGHTS.map(([hero, set, trail, pull, back, pet]) => [`shop-fight-${hero}`, { day: "2027-02-03", slow: true, sizes: ["large"], langs: ["en"],
    store: () => ({ ...save("young", (c, a) => { c.heroes[hero] = clone(c.heroes.mage); c.hero = hero; a.shiny = wallet(0, EVERYTHING); a.cosmetics = { titles: [], frames: [], looks: [], shop: { sets: { [hero]: set }, trail, pull, back, pet } }; }), ...CLOSED }), run: async (s) => {
    await s.pull(); await s.page.waitForTimeout(5000); await s.shot(`shop-fight-${hero}-0`, { fold: true });
    // the walk, with what it leaves behind
    for (const [i, dx, dy] of [[1, 90, 20], [2, -60, 80]]) { await s.page.mouse.move(215, 520); await s.page.mouse.down(); await s.page.mouse.move(215 + dx, 520 + dy, { steps: 4 }); await s.page.waitForTimeout(1500); await s.shot(`shop-walk-${hero}-${i}`, { fold: true }); await s.page.mouse.up(); }
    await s.blasts(`shop-fight-${hero}`, 2); } }])),
  // the same looks with the class powers at work: the bear, the shadows, the wolf, and a PULL that ends the class's own way
  ...Object.fromEntries(WORN_FIGHTS.map(([hero, set, trail, pull, back, pet]) => [`shop-power-${hero}`, { day: "2027-02-03", slow: true, sizes: ["large"], langs: ["en"],
    store: () => ({ ...save("young", (c, a) => { c.heroes[hero] = { ...clone(c.heroes.mage), talents: {}, level: 14 }; c.hero = hero; a.shiny = wallet(0, EVERYTHING); a.cosmetics = { titles: [], frames: [], looks: [], shop: { sets: { [hero]: set }, trail, pull, back, pet } }; }), ...CLOSED }), run: async (s) => { await s.pull(); await s.power(`shop-power-${hero}`); } }])),
  // a fight to its end, everything worn: the boss's finisher and what the run paid
  ...Object.fromEntries([["", "druid", {}], ["-bell", "paladin", { finish: "bell_toll", back: "candle_wings", pet: "owl_chick" }], ["-toad", "shaman", { finish: "toad_gulp", back: "moth_wings", pet: "little_toad" }], ["-roots", "rogue", { finish: "root_grasp", back: "leaf_wings", pet: "acorn_squirrel" }], ["-crows", "warlock", { finish: "crow_murder", back: "crow_wings", pet: "errand_crow" }]].map(([key, hero, more]) => [`shop-end${key}`, { day: "2027-02-03", slow: true, sizes: ["large"], langs: ["en"], store: () => ({ ...save("young", (c, a) => { c.heroes[hero] = clone(c.heroes.mage); c.hero = hero; a.shiny = wallet(0, EVERYTHING); a.cosmetics = { titles: [], frames: [], looks: [], shop: { ...WORN, ...more } }; }), ...CLOSED }), run: async (s) => {
    await s.pull(); await s.page.waitForTimeout(4000); await s.play(400000, { every: [1, 2, 3, 4].map((n) => `shop-end${key}-${n}`), until: async () => await s.over() || await s.bossNear(20) }); await s.fall(`shop-end${key}-fall`); await s.page.waitForTimeout(3500); await s.shot(`shop-end${key}-result`, { fold: true }); } }])),
  // a group fight: partners wearing the shop's pieces, in the lobby's list and in the dungeon (the made-up relay above)
  "shop-party": { day: "2027-02-03", slow: true, sizes: ["large"], langs: ["en"], party: [["Tessaline", "hunter", { set: "sunset_moth", back: "ghostbone", trail: "trail_moths" }], ["Brix", "paladin", { set: "midnight_bell", pet: "scraps", trail: "trail_song", crown: "supporter" }], ["Pim", "priest", { set: "rose_wax", trail: "trail_candles" }]],
    store: () => ({ ...save("young", (c, a) => { c.heroes.mage.level = 14; a.shiny = wallet(0, EVERYTHING); a.cosmetics = { titles: [], frames: [], looks: [], shop: { sets: { mage: "snowy_owl" }, pet: "scraps", trail: "trail_snow" } }; }), ...CLOSED }), run: async (s) => {
      await s.home("Fights", "Combats"); await s.tap("Co-op dungeons", "Donjons en coop"); await s.page.getByRole("button", { name: /^(Make a party|Créer un groupe)$/ }).click(); await s.page.waitForTimeout(1200); await s.shot("shop-party", { fold: true });
      await s.page.getByText(/^(Start the run|Lancer la partie)$/).last().click(); await s.page.waitForTimeout(6000);
      for (let i = 0; i < 6; i++) { await s.shot(`shop-party-fight-${i}`, { fold: true }); if (await s.page.getByTestId("live-card").count()) await s.page.getByTestId("live-card").first().click({ timeout: 1500 }).catch(() => {}); await s.page.waitForTimeout(7000); } } },
  // what an owner of the War Banner pack sees (the pretend shop, src/ads/demoStore.ts): before and after wearing it, and its PULL blast
  "supporter-owned": { day: "2027-02-20", store: () => ({ ...save("veteran"), ...CLOSED, "demo.owned": "supporter_pack" }), run: async (s) => {
    await s.page.getByRole("button", { name: /^(Settings|Réglages|Paramètres)$/ }).first().click(); await s.page.waitForTimeout(900); await s.shot("supporter-thanks");
    await s.tap("Wear the whole set", "Porter tout l'ensemble"); await s.shot("supporter-worn");
    await s.page.goto(new URL("/", s.page.url()).href); await s.page.waitForTimeout(3500); await s.shot("supporter-hub", { fold: true }); } },
  "supporter-pull": { day: "2027-02-20", slow: true, sizes: ["large"], store: () => ({ ...save("veteran", (_c, a) => { a.cosmetics = { titles: [], frames: [], looks: [], title: "supporter", frame: "supporter", pull: "supporter", crown: "supporter" }; }), ...CLOSED, "demo.owned": "supporter_pack" }), run: async (s) => {
    await s.pull(); await s.blasts("supporter-pull", 1); } },
  // the banner's fall picture by picture, on a clock of our own (30 a second, however slow the browser is), and the crown on every hero at home and in a fight
  ...Object.fromEntries(["warrior", "paladin", "priest"].map((hero) => [`banner-film-${hero}`, { day: "2027-02-20", slow: true, film: true, sizes: ["large"], langs: ["en"], store: () => ({ ...save("young", (c, a) => { c.heroes[hero] = clone(c.heroes.mage); c.hero = hero; a.cosmetics = { titles: [], frames: [], looks: [], ...WAR_BANNER }; }), ...CLOSED, "demo.owned": "supporter_pack" }), run: async (s) => {
    await s.pull(); await s.film(`banner-film-${hero}`, 90); } }])),
  "banner-heroes": { day: "2027-02-20", sizes: ["large"], langs: ["en"], store: () => ({ ...save("young", (c, a) => { for (const h of HEROES) c.heroes[h] = { ...clone(c.heroes.mage), level: 14 }; a.cosmetics = { titles: [], frames: [], looks: [], ...WAR_BANNER }; }), ...CLOSED, "demo.owned": "supporter_pack" }), run: async (s) => {
    for (let i = 1; i <= 9; i++) { await s.shot(`banner-hero-${i}`, { fold: true }); await s.page.getByRole("button", { name: "Next hero" }).first().click(); await s.page.waitForTimeout(1000); } } },
  ...Object.fromEntries(HEROES.map((hero) => [`banner-fight-${hero}`, { day: "2027-02-20", slow: true, sizes: ["large"], langs: ["en"], store: () => ({ ...save("young", (c, a) => { c.heroes[hero] = clone(c.heroes.mage); c.hero = hero; a.cosmetics = { titles: [], frames: [], looks: [], ...WAR_BANNER }; }), ...CLOSED, "demo.owned": "supporter_pack" }), run: async (s) => {
    await s.pull(); await s.page.waitForTimeout(5000); for (let i = 0; i < 4; i++) { if (await s.page.getByTestId("live-card").count()) await s.page.getByTestId("live-card").first().click({ timeout: 1500 }).catch(() => {}); await s.shot(`banner-fight-${hero}-${i}`, { fold: true }); await s.page.waitForTimeout(400); } } }])),
  "banner-win": { day: "2027-02-20", slow: true, sizes: ["large"], langs: ["en"], store: () => ({ ...save("veteran", (_c, a) => { a.cosmetics = { titles: [], frames: [], looks: [], ...WAR_BANNER }; }), ...CLOSED, "demo.owned": "supporter_pack" }), run: async (s) => {
    await s.pull(); await s.play(300000, { until: s.over }); await s.page.waitForTimeout(3500); await s.shot("banner-win", { fold: true }); } },
  // the gift for signing up before the launch, delivered: the news on the home, wearing it, then the picker in Settings and a fight
  dragonfire: { day: "2027-01-07", store: () => ({ ...save("young"), ...CLOSED, "demo.owned": "dragonfire_set" }), run: async (s) => {
    await s.shot("dragonfire-news", { fold: true });
    await s.tap("Wear it now", "Le porter maintenant"); await s.shot("dragonfire-hub", { fold: true });
    await s.page.getByRole("button", { name: /^(Settings|Réglages|Paramètres)$/ }).first().click(); await s.page.waitForTimeout(900); await s.shot("dragonfire-settings"); } },
  // the painted set on each of the nine heroes
  "dragonfire-heroes": { day: "2027-01-07", sizes: ["large"], langs: ["en"], store: () => ({ ...save("young", (_c, a) => { a.cosmetics = { titles: [], frames: [], looks: [], title: "dragonfire", frame: "dragonfire", look: "dragonfire" }; }), ...CLOSED, "demo.owned": "dragonfire_set", "trashpull.dragonfire.told": "1" }), run: async (s) => {
    for (let i = 1; i <= 9; i++) { await s.shot(`dragonfire-hero-${i}`, { fold: true }); await s.page.getByRole("button", { name: "Next hero" }).first().click(); await s.page.waitForTimeout(1000); } } },
  "dragonfire-fight": { day: "2027-01-07", slow: true, sizes: ["large"], store: () => ({ ...save("young", (_c, a) => { a.cosmetics = { titles: [], frames: [], looks: [], title: "dragonfire", frame: "dragonfire", look: "dragonfire" }; }), ...CLOSED, "demo.owned": "dragonfire_set", "trashpull.dragonfire.told": "1" }), run: async (s) => {
    await s.pull(); await s.page.waitForTimeout(5000); for (let i = 1; i <= 4; i++) { await s.shot(`dragonfire-fight-${i}`, { fold: true }); await s.page.waitForTimeout(700); } } },
  // each class's own power (engine POWERS): the first hand, the power at work, and what its PULL leaves behind
  ...Object.fromEntries(HEROES.map((id, i) => [`power-${id}`, { day: "2027-01-12", slow: true, sizes: ["large"], langs: [i % 3 === 2 ? "fr" : "en"],
    store: () => ({ ...save("young", (c) => { c.heroes[id] = { ...clone(c.heroes.mage), talents: {}, level: 14 }; c.hero = id; }), ...CLOSED }), run: async (s) => { await s.pull(); await s.power(`power-${id}`); } }])),
  endless: { day: "2027-01-12", store: () => ({ ...save("young"), ...CLOSED }), run: async (s) => { await s.home("Fights", "Combats"); await s.tap("Endless Horde", "Horde sans fin"); await s.shot("endless"); } },
  heroes: { day: "2027-01-12", store: () => ({ ...save("young"), ...CLOSED }), run: async (s) => { await s.home("Heroes", "Héros"); await s.shot("heroes");
    await s.page.getByRole("button", { name: /^(Paladin)\. / }).click(); await s.page.waitForTimeout(900); await s.shot("heroes-new-class", { fold: true }); } },
  "heroes-first": { day: "2027-01-07", store: () => ({ ...CLOSED }), run: async (s) => { await s.home("Heroes", "Héros"); await s.shot("heroes-first"); } },
  "heroes-veteran": { day: "2027-03-12", store: () => ({ ...save("veteran", (c) => { const w = c.heroes.warrior; c.heroes.rogue = { ...clone(w), level: 34, xp: 900 }; c.heroes.priest = { ...clone(w), level: 12, xp: 100 }; }), ...CLOSED }), run: async (s) => { await s.home("Heroes", "Héros"); await s.shot("heroes-veteran"); } },
  road: { day: "2027-01-12", store: () => ({ ...save("young"), ...CLOSED }), run: async (s) => {
    await s.home("Road", "Route"); await s.shot("road");
    await s.tap("Brightvale", "Clairval", { last: true }); await s.shot("zone"); await s.tap(/LV 2$/i, /NIV 2$/i); await s.shot("briefing", { fold: true }); } },
  "road-veteran": { day: "2027-03-12", store: () => ({ ...save("veteran"), ...CLOSED }), run: async (s) => {
    await s.home("Road", "Route"); await s.shot("road-veteran");
    await s.tap("Heroic", "Héroïque"); await s.shot("road-heroic"); await s.tap(/^Key \+\d+$/, /^Clé \+\d+$/); await s.shot("key-briefing", { fold: true }); } },
  character: { day: "2027-01-12", store: () => ({ ...save("veteran", (c) => { const worn = Object.values(c.heroes.warrior.gear); c.bag = [...worn, ...worn.slice(2, 7)].map((it, i) => ({ ...it, uid: 9000 + i, quality: [4, 3, 2, 1, 0][i % 5], ilvl: it.ilvl + (i % 4) - 1 })); }), ...CLOSED }), run: async (s) => {
    await s.home("Heroes", "Héros"); await s.tap("Character", "Personnage"); await s.shot("character-gear");
    await s.tap(/^Bags|^BAGS/, /^Sacs|^SACS/); await s.shot("character-bags"); await s.page.getByRole("button", { name: /^(Weapon|Arme)$/ }).last().click(); await s.page.waitForTimeout(500); await s.shot("character-item", { fold: true }); await s.tap(/^Talents|^TALENTS/, /^Talents|^TALENTS/); await s.shot("character-talents"); } },
  hall: { day: "2027-01-12", store: () => ({ ...save("veteran"), ...CLOSED }), run: async (s) => {
    await s.home("Hall", "Hall"); await s.shot("hall"); await s.tap("Heat", "Chaleur"); await s.shot("hall-heat"); await s.tap("Unlocks", "Déblocages"); await s.shot("hall-unlocks"); } },
  coop: { day: "2027-03-12", store: () => ({ ...save("veteran"), ...CLOSED }), run: async (s) => { await s.home("Fights", "Combats"); await s.tap("Co-op dungeons", "Donjons en coop"); await s.shot("coop"); } },
  // a dungeon with AI allies: the fight, and the level-up cards over it
  "coop-fight": { day: "2027-01-12", slow: true, store: () => ({ ...save("young", (c) => { c.heroes.mage.level = 14; }), ...CLOSED, "guilded.play.prefs": { cardTime: true } }), run: async (s) => {
    await s.home("Fights", "Combats"); await s.tap("Co-op dungeons", "Donjons en coop"); await s.page.waitForTimeout(800);
    await s.page.getByRole("button", { name: "Go", exact: true }).first().click({ timeout: 30000, noWaitAfter: true });
    await s.page.waitForTimeout(6000); await s.shot("coop-fight", { fold: true });
    // the browser draws a dungeon at a fraction of its speed: walk through the experience until the first level
    const cards = s.page.getByTestId("live-card"), end = Date.now() + 200000, { width: w, height: h } = s.page.viewportSize();
    for (let turn = 0; Date.now() < end && !await cards.count(); turn++) {
      const [dx, dy] = [[70, 0], [0, 70], [-70, 0], [-70, 0], [0, -70], [0, -70], [70, 0], [70, 0], [0, 70]][turn % 9];
      await s.page.mouse.move(w / 2, h * 0.55); await s.page.mouse.down(); await s.page.mouse.move(w / 2 + dx, h * 0.55 + dy, { steps: 4 });
      await cards.first().waitFor({ timeout: 4000 }).catch(() => {}); await s.page.mouse.up();
    }
    await s.shot("coop-cards", { fold: true });
    if (await cards.count() > 1) { await cards.nth(0).click({ timeout: 1500 }).catch(() => {}); await s.shot("coop-picked", { fold: true }); }
    else await s.shot("coop-no-cards", { fold: true });
    await s.page.waitForTimeout(6000); await s.shot("coop-later", { fold: true }); } },
  // two AI allies beside a player who walks: where they stand, a picture every few steps
  allies: { day: "2027-01-12", slow: true, sizes: ["large"], langs: ["en"], store: () => ({ ...save("young", (c) => { c.heroes.mage.level = 14; }), ...CLOSED }), run: async (s) => {
    await s.home("Fights", "Combats"); await s.tap("Co-op dungeons", "Donjons en coop"); await s.page.waitForTimeout(800);
    await s.page.getByRole("button", { name: "Go", exact: true }).first().click({ timeout: 30000, noWaitAfter: true }); await s.page.waitForTimeout(9000);
    const { width: w, height: h } = s.page.viewportSize();
    for (let i = 0; i < 10; i++) {
      const [dx, dy] = [[60, 0], [0, 60], [-60, 0], [0, -60]][i % 4];
      await s.page.mouse.move(w / 2, h * 0.6); await s.page.mouse.down(); await s.page.mouse.move(w / 2 + dx, h * 0.6 + dy, { steps: 4 }); await s.page.waitForTimeout(4000); await s.page.mouse.up();
      if (await s.page.getByTestId("live-card").count()) await s.page.getByTestId("live-card").first().click({ timeout: 1500 }).catch(() => {});
      await s.shot(`allies-${i}`, { fold: true });
    } } },
  "coop-new": { day: "2027-01-12", store: () => ({ ...save("young"), ...CLOSED }), run: async (s) => { await s.home("Fights", "Combats"); await s.tap("Co-op dungeons", "Donjons en coop"); await s.shot("coop-young"); } },
  party: { day: "2027-01-12", store: () => ({ ...save("young"), ...CLOSED }), run: async (s) => { await s.home("Fights", "Combats"); await s.tap("Co-op dungeons", "Donjons en coop"); await s.page.getByRole("button", { name: /^(Make a party|Créer un groupe)$/ }).click(); await s.page.waitForTimeout(1200); await s.shot("party"); } },
  season: { day: "2027-02-20", store: () => ({ ...save("veteran", (_c, a) => { a.season = { id: "frost-2027", points: 1240, claimed: [1, 2, 3], day: "2027-02-20", today: 60 }; }), ...CLOSED }), run: async (s) => { await s.home("Fights", "Combats"); await s.tap("Season of Frost", "Saison du Givre"); await s.shot("season"); } },
  "season-embers": { day: "2027-04-10", store: () => ({ ...save("veteran"), ...CLOSED }), run: async (s) => { await s.shot("hub-embers", { fold: true }); await s.home("Fights", "Combats"); await s.tap("Season of Embers", "Saison des Braises"); await s.shot("season-embers"); } },
  codex: { day: "2027-02-20", store: () => ({ ...save("veteran", (_c, a) => { a.codex = { m: ["crypt_rat", "bat", "meadow_wolf", "bristle_boar"], b: ["greymane"], w: ["ember_bolt", "cleave"], day: "2027-02-20", paid: 60, owed: 25 }; }), ...CLOSED }), run: async (s) => { await s.home("Fights", "Combats"); await s.tap("Codex", "Codex"); await s.shot("codex"); } },
  "event-pull": { day: "2027-01-12", store: () => ({ ...save("young"), ...CLOSED }), run: async (s) => { await s.tap("The Great Pull", "Le Grand Ménage"); await s.shot("event-great-pull"); } },
  "event-pull-soon": { day: "2027-01-03", store: () => ({ ...save("young"), ...CLOSED }), run: async (s) => { await s.tap("The Great Pull", "Le Grand Ménage"); await s.shot("event-pull-soon"); } },
  // today's headliner beaten and prizes to claim, then the last days with every headliner out, then the days after the end
  "event-pull-won": { day: "2027-01-14", store: () => ({ ...save("veteran", (_c, a) => { a.festivals = PULLED(8, 23000, [0]); }), ...CLOSED }), run: async (s) => { await s.tap("The Great Pull", "Le Grand Ménage"); await s.shot("event-pull-won"); } },
  "event-pull-over": { day: "2027-01-26", store: () => ({ ...save("veteran", (_c, a) => { a.festivals = PULLED(8, 23000, [0]); }), ...CLOSED }), run: async (s) => { await s.tap("The Great Pull", "Le Grand Ménage"); await s.shot("event-pull-over"); } },
  "event-ember": { day: "2027-04-22", store: () => ({ ...save("veteran"), ...CLOSED }), run: async (s) => { await s.tap("Ember Night", "Nuit des Braises"); await s.shot("event-ember"); } },
  // a whole headliner fight from the event's big button to its own result
  "event-fight": { day: "2027-01-12", slow: true, sizes: ["large"], store: () => ({ ...save("young"), ...CLOSED }), run: async (s) => {
    await s.tap("The Great Pull", "Le Grand Ménage"); await s.page.getByRole("button", { name: /^(Fight|Combattre)\. / }).click({ timeout: 15000 }); await s.page.waitForTimeout(3000);
    await s.play(420000, { until: s.over }); await s.page.waitForTimeout(2500); await s.shot("event-result", { fold: true }); } },
  "event-horde": { day: "2027-01-30", store: () => ({ ...save("veteran"), ...CLOSED }), run: async (s) => { await s.tap("Horde Weeks", "Les semaines de la Horde"); await s.shot("event-horde"); } },
  "event-frost": { day: "2027-02-12", store: () => ({ ...save("veteran"), ...CLOSED }), run: async (s) => { await s.tap("Frostfall", "Tombée du givre"); await s.shot("event-frostfall"); } },
  // the one-minute fight from the one button: the opening, the fight, a level-up in slow motion, the end, and the next one
  fight: { day: "2027-01-12", slow: true, store: () => ({ ...save("young"), ...CLOSED }), run: async (s) => {
    await s.pull(); await s.page.waitForTimeout(2500); await s.shot("fight-start", { fold: true });
    await s.play(420000, { cards: "fight-cards", every: ["fight-1", "fight-2", "fight-3", "fight-4"], until: s.over });
    await s.page.waitForTimeout(3500); await s.shot("result-young", { fold: true });
    await s.page.getByRole("button", { name: /PULL|AGAIN|ENCORE|REVENGE|REVANCHE/ }).last().click(); await s.page.waitForTimeout(6000); await s.shot("fight-again", { fold: true }); } },
  "fight-left": { day: "2027-01-12", slow: true, store: () => ({ ...save("young"), ...CLOSED }), run: async (s) => {
    await s.pull(); await s.page.waitForTimeout(4000);
    await s.page.getByRole("button", { name: "Pause" }).click({ timeout: 20000 }); await s.page.waitForTimeout(1500); await s.shot("paused", { fold: true });
    await s.tap("Leave the fight", "Quitter le combat"); await s.page.waitForTimeout(5000); await s.shot("result-left", { fold: true }); } },
  "first-fight": { day: "2027-01-07", slow: true, store: () => ({}), run: async (s) => {
    await s.pull(); await s.page.waitForTimeout(3500); await s.shot("first-fight", { fold: true });
    await s.play(300000, { cards: "first-cards", every: ["first-1", "first-2", "first-3"], until: s.over }); await s.page.waitForTimeout(4000); await s.shot("result", { fold: true }); } },
  "fight-boss": { day: "2027-03-12", slow: true, store: () => ({ ...save("veteran"), ...CLOSED }), run: async (s) => {
    await s.pull(); await s.play(300000, { every: ["veteran-1", "veteran-2", "veteran-3", "veteran-4", "veteran-5", "veteran-6"], until: s.over }); await s.page.waitForTimeout(3500); await s.shot("result-veteran", { fold: true }); } },
  // each hero's own weapon striking (heft.ts): a few pictures in a row, in English on one phone
  ...Object.fromEntries(HEROES.filter((h) => h !== "mage").map((hero) => [`hits-${hero}`, { day: "2027-01-12", slow: true, sizes: ["large"], langs: ["en"], store: () => ({ ...save("young", (c) => { c.heroes[hero] = clone(c.heroes.mage); c.hero = hero; }), ...CLOSED }), run: async (s) => {
    await s.pull(); await s.page.waitForTimeout(5000);
    for (let i = 0; i < 7; i++) { if (await s.page.getByTestId("live-card").count()) await s.page.getByTestId("live-card").first().click({ timeout: 1500 }).catch(() => {}); await s.shot(`hits-${hero}-${i}`, { fold: true }); await s.page.waitForTimeout(120); } } }]))
};

const MIME = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".ttf": "font/ttf", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav" };
const root = resolve(exportDir);
const server = createServer((req, res) => {
  let file = normalize(join(root, decodeURIComponent(new URL(req.url, "http://x").pathname)));
  if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = join(root, "index.html");
  res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const origin = `http://127.0.0.1:${server.address().port}`;
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const problems = [];

async function scene(name, lang, size) {
  const def = SCENES[name], tag = `${lang}-${size}`;
  const ctx = await browser.newContext({ viewport: SIZE[size], deviceScaleFactor: def.slow && !def.film && size === "large" ? 1 : 2, hasTouch: true, locale: lang === "fr" ? "fr-CA" : "en-CA", timezoneId: "America/Toronto" });
  const at = Date.parse(`${def.day}T15:00:00Z`);
  await ctx.addInitScript(({ at, store, lang }) => {
    const shift = at - Date.now(), Real = Date;
    class Moved extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift); } static now() { return Real.now() + shift; } }
    globalThis.Date = Moved;
    if (!localStorage.getItem("seeded")) {
      localStorage.setItem("seeded", "1"); localStorage.setItem("guilded.mobile.lang", lang); localStorage.setItem("guilded.play.sound", "off");
      for (const [k, v] of Object.entries(store)) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
    }
  }, { at, store: def.gifts ? def.store() : claimed(def.day, def.store()), lang });
  // a film: from __film() on, the page's clock and its frames move only when __tick(ms) says so
  if (def.film) await ctx.addInitScript(() => {
    const raf = requestAnimationFrame.bind(globalThis), real = performance.now.bind(performance);
    let on = false, at = 0, id = 1e6, queue = new Map();
    globalThis.requestAnimationFrame = (cb) => { if (!on) return raf((t) => (on ? queue.set(++id, cb) : cb(t))); queue.set(++id, cb); return id; };
    const cancel = cancelAnimationFrame.bind(globalThis);
    globalThis.cancelAnimationFrame = (n) => { if (!queue.delete(n)) cancel(n); };
    performance.now = () => (on ? at : real());
    globalThis.__film = () => { at = real(); on = true; };
    globalThis.__tick = (ms) => { at += ms; const now = queue; queue = new Map(); for (const cb of now.values()) cb(at); };
  });
  await ctx.routeWebSocket(() => true, online(at, def.offline, def.party));
  const page = await ctx.newPage();
  await page.route((url) => !url.href.startsWith(origin) && !/^(data|blob):/.test(url.href), (route) => {
    if (!def.offline && /daily-run\.json/.test(route.request().url())) return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(world(def.day)) });
    return route.abort();
  });
  page.on("console", (m) => { if (m.type() === "error" && /React|hook|undefined|not a function/i.test(m.text())) problems.push(`${name} ${tag} console: ${m.text().slice(0, 300)}`); });
  page.on("pageerror", (e) => problems.push(`${name} ${tag}: ${e.message.slice(0, 300)}`));
  const say = (en, fr) => (lang === "fr" ? fr : en);
  const print = (path) => { if (toLog) { const data = readFileSync(path).toString("base64"); const lines = [`THUMB-BEGIN ${path.split("/").pop()}`]; for (let i = 0; i < data.length; i += 4000) lines.push("THUMB " + data.slice(i, i + 4000)); console.log([...lines, "THUMB-END"].join("\n")); } };
  const s = {
    page,
    async tap(en, fr, { last } = {}) {
      const want = say(en, fr);
      const all = page.getByText(want, typeof want === "string" ? { exact: true } : {}).filter({ visible: true });
      const el = last ? all.last() : all.first();
      await el.scrollIntoViewIfNeeded({ timeout: 8000 }); await el.click({ timeout: 8000 });
      await page.waitForTimeout(1300);
    },
    async shot(label, { fold } = {}) {
      const file = (part) => join(outDir, `${label}-${tag}${part}.jpg`);
      await page.screenshot({ path: file(""), type: "jpeg", quality: 72 }); print(file(""));
      if (fold) return;
      // the whole page: a screen tall enough for the longest scrolling list
      const tall = await page.evaluate(() => { let extra = 0; for (const el of document.querySelectorAll("div")) { const o = getComputedStyle(el).overflowY; if (o === "auto" || o === "scroll") extra = Math.max(extra, el.scrollHeight - el.clientHeight); } return extra; });
      if (tall < 8) return;
      await page.setViewportSize({ width: SIZE[size].width, height: Math.min(6000, SIZE[size].height + tall) });
      await page.waitForTimeout(700);
      await page.screenshot({ path: file("-full"), type: "jpeg", quality: 72 }); print(file("-full"));
      await page.setViewportSize(SIZE[size]); await page.waitForTimeout(300);
    },
    /** The home's bar at the bottom: Heroes, Road, Fights, Hall, Friends. */
    home: (en, fr) => s.tap(en, fr, { last: true }),
    /** The one big button. */
    async pull() { await page.getByRole("button", { name: /^PULL!/ }).first().click({ timeout: 15000 }); await page.waitForTimeout(1500); },
    /** The result is up: its big button is there. */
    over: () => page.getByRole("button", { name: /^(NEXT PULL!|PULL SUIVANT !|AGAIN|ENCORE|REVENGE!|REVANCHE !)$/ }).filter({ visible: true }).count(),
    /** The PULL is charged: what it heals shows on its button. */
    charged: () => page.getByText(/^\S*\s*\+\d+%$/).filter({ visible: true }).count(),
    /** The last boss's bar is up, with at most this much of its Health left. */
    bossNear: (pct) => page.evaluate((most) => /yells|Tusker the Unbroken/.test(document.body.innerText) && [...document.querySelectorAll("div")].some((el) => !el.children.length && /^\d+%$/.test(el.textContent ?? "") && Number.parseInt(el.textContent, 10) <= most), pct),
    /** Pictures as fast as they come while the boss goes down, keeping the ones around its end (its fall lasts a second and a half). */
    async fall(label) {
      const { width: w, height: h } = SIZE[size], end = Date.now() + 60000, kept = [];
      for (let turn = 0, gone = 0; Date.now() < end && gone < 7; turn++) {
        if (await page.getByTestId("live-card").count()) { await page.getByTestId("live-card").first().click({ timeout: 1500 }).catch(() => {}); continue; }
        kept.push(await page.screenshot({ type: "jpeg", quality: 72 }));
        if (gone || !(await s.bossNear(100))) gone++; else await page.mouse.click(w / 2, h * 0.45);
      }
      for (const [i, data] of kept.slice(-8).entries()) { const path = join(outDir, `${label}-${i}-${tag}.jpg`); writeFileSync(path, data); print(path); }
    },
    /** Plays until the PULL is charged, presses it and takes pictures as fast as they come (the blast lasts half a second), `times` over. */
    async blasts(label, times) {
      const { width: w, height: h } = SIZE[size], end = Date.now() + 240000, button = page.getByRole("button", { name: /^PULL ?: / });
      for (let done = 0, turn = 0; done < times && Date.now() < end; turn++) {
        if (await s.over()) break;
        if (await page.getByTestId("live-card").count()) { await page.getByTestId("live-card").first().click({ timeout: 1500 }).catch(() => {}); continue; }
        if (await button.count() && await s.charged()) {
          // the button beats while it waits, so Playwright's own click would never find it still
          const at = await button.first().boundingBox(); if (!at) continue;
          await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2); done++;
          for (let i = 0; i < 14; i++) await s.shot(`${label}-${done}-${String(i).padStart(2, "0")}`, { fold: true });
          continue;
        }
        const [dx, dy] = [[70, 0], [0, 70], [-70, 0], [0, -70]][turn % 4];
        await page.mouse.move(w / 2, h * 0.55); await page.mouse.down(); await page.mouse.move(w / 2 + dx, h * 0.55 + dy, { steps: 4 }); await page.waitForTimeout(1000); await page.mouse.up();
      }
    },
    /** Plays until the PULL is charged, stops the clock, presses it and takes a picture for every thirtieth of a second. */
    async film(label, frames) {
      const { width: w, height: h } = SIZE[size], end = Date.now() + 200000, button = page.getByRole("button", { name: /^PULL ?: / });
      for (let turn = 0; Date.now() < end; turn++) {
        if (await page.getByTestId("live-card").count()) { await page.getByTestId("live-card").first().click({ timeout: 1500 }).catch(() => {}); continue; }
        if (await button.count() && await s.charged()) break;
        const [dx, dy] = [[70, 0], [0, 70], [-70, 0], [0, -70]][turn % 4];
        await page.mouse.move(w / 2, h * 0.55); await page.mouse.down(); await page.mouse.move(w / 2 + dx, h * 0.55 + dy, { steps: 4 }); await page.waitForTimeout(1000); await page.mouse.up();
      }
      const at = await button.first().boundingBox();
      await page.evaluate(() => globalThis.__film()); await page.waitForTimeout(200);
      for (let i = 0; i < frames; i++) {
        if (i === 6) { await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2); await page.waitForTimeout(150); }
        await page.evaluate(() => globalThis.__tick(1000 / 30)); await s.shot(`${label}-${String(i).padStart(3, "0")}`, { fold: true });
      }
    },
    /** The class's power: a picture of the first hand, its middle card taken, some of the fight, then the PULL and what comes after. */
    async power(label) {
      const { width: w, height: h } = SIZE[size], end = Date.now() + 150000, button = page.getByRole("button", { name: /^PULL ?: / }), card = page.getByTestId("live-card");
      const drag = async (turn, ms) => { const [dx, dy] = [[70, 0], [0, 70], [-70, 0], [0, -70]][turn % 4]; await page.mouse.move(w / 2, h * 0.55); await page.mouse.down(); await page.mouse.move(w / 2 + dx, h * 0.55 + dy, { steps: 3 }); await page.waitForTimeout(ms); };
      let hands = 0, pulls = 0, shots = 0;
      for (let turn = 0; pulls < 2 && Date.now() < end; turn++) {
        if (await s.over()) break;
        if (await card.count()) {
          if (!hands++) { await page.waitForTimeout(500); await s.shot(`${label}-cards`, { fold: true }); }
          await card.nth(1).click({ timeout: 1500 }).catch(() => {}); await page.waitForTimeout(400); continue;
        }
        if (hands && shots >= 3 && await button.count() && await s.charged()) {
          const at = await button.first().boundingBox(); if (!at) continue;
          await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2); pulls++;
          for (let i = 0; i < 9; i++) await s.shot(`${label}-pull${pulls}-${i}`, { fold: true });
          continue;
        }
        await drag(turn, 700);
        if (hands && shots < 5) await s.shot(`${label}-${++shots}`, { fold: true });
        await page.mouse.up();
      }
    },
    /** Plays the fight: slow circles with one thumb and a tap (the PULL) after each, a picture of the first cards, some on the way, until `until` says so. */
    async play(ms, { cards, every = [], until }) {
      const { width: w, height: h } = SIZE[size], end = Date.now() + ms;
      let seen = !cards;
      for (let turn = 0; Date.now() < end; turn++) {
        if (await until()) return;
        const [dx, dy] = [[70, 0], [0, 70], [-70, 0], [0, -70]][turn % 4];
        await page.mouse.move(w / 2, h * 0.55); await page.mouse.down(); await page.mouse.move(w / 2 + dx, h * 0.55 + dy, { steps: 4 });
        await page.waitForTimeout(1200);
        const live = await page.getByTestId("live-card").count();
        if (live && !seen) { seen = true; await s.shot(cards, { fold: true }); }
        await page.mouse.up();
        if (live) await page.getByTestId("live-card").nth(1).click({ timeout: 1500 }).catch(() => {}); else await page.mouse.click(w / 2, h * 0.45);
        if (turn % 5 === 4 && every.length) await s.shot(every.shift(), { fold: true });
      }
      problems.push(`${name} ${tag}: the fight did not end`);
    }
  };
  try {
    await page.goto(origin, { waitUntil: "load" });
    await page.getByRole("button", { name: /^PULL!/ }).first().waitFor({ timeout: 30000 });
    await page.waitForTimeout(1800);
    await def.run(s);
  } catch (e) {
    problems.push(`${name} ${tag}: ${String(e.message ?? e).split("\n").slice(0, 3).join(" ")}`);
    await s.shot(`STUCK-${name}`, { fold: true }).catch(() => {});
  }
  await ctx.close();
}

const jobs = Object.keys(SCENES).filter((n) => !only || only.includes(n)).sort((a, b) => Number(!!SCENES[b].slow) - Number(!!SCENES[a].slow))
  .flatMap((n) => langs.flatMap((l) => [...sizes, ...(ONE_SCREEN.includes(n) && !sizes.includes("medium") ? ["medium"] : [])].map((z) => [n, l, z]))).filter(([n, l, z]) => (!SCENES[n].sizes || SCENES[n].sizes.includes(z)) && (!SCENES[n].langs || SCENES[n].langs.includes(l))).filter(([n, l, z]) => !SCENES[n].slow || SCENES[n].langs || (l === "en") === (z === "small"));
// one of several machines: every n-th picture, the slow fights spread over them
jobs.splice(0, jobs.length, ...jobs.filter((_, i) => i % parts === part - 1));
const next = async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await scene(...j); };
await Promise.all(Array.from({ length: 4 }, next));
await browser.close(); server.close();
if (problems.length) { console.log("SCREENS PROBLEMS:\n" + problems.join("\n")); process.exitCode = 1; } else console.log("SCREENS OK");
