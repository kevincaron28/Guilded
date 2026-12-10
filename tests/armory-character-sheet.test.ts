import { describe, expect, it } from "vitest";
import { parseEquipment, parseSpecializations, parseStatistics, parseProfessions, parseCharacterProfile, parseItemInfo, type ArmoryProfile } from "../src/services/blizzard-armory.js";
import { createCharacterSheets, iconName } from "../src/services/armory-profile.js";
import { averageItemLevel, characterSheetHtml } from "../src/services/armory-sheet-html.js";
import { createLeaderboardPages, type LeaderboardStore, type LeaderRun } from "../src/services/public-leaderboard.js";
import { createWebApp, type WebResponse } from "../src/services/web-app.js";
import { memoryWebStore } from "./helpers/memory-web-store.js";

const NOW = new Date("2026-12-10T20:00:00Z");

describe("Armory character sheet parsers", () => {
  it("reads gear, talents, stats, professions and the profile", () => {
    const gear = parseEquipment({ equipped_items: [
      { slot: { type: "HEAD", name: "Head" }, item: { id: 20640 }, name: "Southsea Head Bucket", quality: { type: "UNCOMMON" }, enchantments: [{ display_string: "+8 Stamina" }] },
      { slot: { type: "NECK" }, item: { id: "x" }, name: "Broken" }
    ] });
    expect(gear).toEqual([{ slot: "HEAD", slotName: "Head", itemId: 20640, name: "Southsea Head Bucket", quality: "UNCOMMON", enchants: ["+8 Stamina"] }]);
    const specs = parseSpecializations({ specialization_groups: [{ is_active: false, specializations: [] }, { is_active: true, specializations: [
      { specialization_name: "Holy", spent_points: 31, talents: [{ talent: { id: 1 }, spell_tooltip: { spell: { name: "Divine Intellect", id: 20257 } }, talent_rank: 5 }] },
      { specialization_name: "Retribution", talents: [{ spell_tooltip: { spell: { name: "Benediction" } }, talent_rank: 3 }] }
    ] }] });
    expect(specs).toEqual([{ name: "Holy", points: 31, talents: [{ name: "Divine Intellect", rank: 5, spellId: 20257 }] }, { name: "Retribution", points: 3, talents: [{ name: "Benediction", rank: 3, spellId: null }] }]);
    expect(parseStatistics({ health: 2100, strength: { base: 50, effective: 72 }, melee_crit: { value: 5.123 }, junk: 3 })).toEqual([{ key: "health", value: 2100 }, { key: "strength", value: 72 }, { key: "melee_crit", value: 5.12 }]);
    expect(parseProfessions({ primaries: [{ profession: { name: "Mining" }, skill_points: 150, max_skill_points: 225 }], secondaries: [{ profession: { name: "Cooking" }, tiers: [{ skill_points: 75, max_skill_points: 150 }] }] }))
      .toEqual([{ name: "Mining", skill: 150, max: 225 }, { name: "Cooking", skill: 75, max: 150 }]);
    expect(parseCharacterProfile({ id: 6978517, name: "Lebowski", level: 49, character_class: { name: "Paladin" }, race: { name: "Undead" }, guild: { name: "Québec Gold" } }))
      .toMatchObject({ id: 6978517n, level: 49, className: "Paladin", race: "Undead", guild: "Québec Gold" });
    expect(parseCharacterProfile({})).toBeNull();
    expect(parseItemInfo({ level: 45, required_level: 40 }, { assets: [{ key: "icon", value: "https://render.worldofwarcraft.com/classic-us/icons/56/inv_helmet_31.jpg" }] }))
      .toEqual({ level: 45, requiredLevel: 40, icon: "https://render.worldofwarcraft.com/classic-us/icons/56/inv_helmet_31.jpg" });
    expect(parseSpecializations(null)).toEqual([]);
  });

  it("keeps only Blizzard icon addresses as icon keys", () => {
    expect(iconName("https://render.worldofwarcraft.com/classic-us/icons/56/inv_helmet_31.jpg")).toBe("classic-us~inv_helmet_31");
    expect(iconName("https://evil.example/classic-us/icons/56/x.jpg")).toBeNull();
    expect(iconName("https://render.worldofwarcraft.com/../../etc/passwd")).toBeNull();
  });
});

const profile: ArmoryProfile = { id: 6978517n, name: "Lebowski", level: 49, className: "Paladin", race: "Undead", gender: "MALE", faction: "HORDE", guild: "Québec Gold",
  gear: [{ slot: "HEAD", slotName: "Head", itemId: 20640, name: "Southsea Head Bucket", quality: "UNCOMMON", enchants: [] }, { slot: "MAIN_HAND", slotName: "Main Hand", itemId: 19019, name: "Thunderfury <script>", quality: "LEGENDARY", enchants: [] }],
  specs: [{ name: "Holy", points: 31, talents: [{ name: "Divine Intellect", rank: 5, spellId: null }] }], stats: [{ key: "health", value: 2100 }, { key: "melee_crit", value: 5.12 }],
  professions: [{ name: "Mining", skill: 150, max: 225 }], pvp: { honorableKills: 42, rank: 3 } };

describe("character sheets", () => {
  it("adds item levels and icons, caches the sheet and serves icons", async () => {
    let calls = 0;
    const client = { fetchForeverCharacterProfile: async () => { calls++; return profile; },
      fetchForeverItemInfo: async (id: number) => ({ level: id === 19019 ? 80 : 40, requiredLevel: null, icon: `https://render.worldofwarcraft.com/classic-us/icons/56/item_${id}.jpg` }) };
    const sheets = createCharacterSheets({ client, now: () => NOW.getTime(), fetchIcon: async (url) => Buffer.from(url) });
    const sheet = (await sheets.forName("Lebowski Holyroller"))!;
    expect(sheet.gear).toEqual([expect.objectContaining({ slot: "HEAD", level: 40, icon: "classic-us~item_20640" }), expect.objectContaining({ slot: "MAIN_HAND", level: 80 })]);
    expect(sheet.id).toBe("6978517");
    await sheets.forName("Lebowski Holyroller");
    expect(calls).toBe(1);
    expect(await sheets.forName("Lebowski")).toBeNull();
    expect((await sheets.icon("classic-us~item_20640"))!.toString()).toBe("https://render.worldofwarcraft.com/classic-us/icons/56/item_20640.jpg");
    expect(await sheets.icon("../x")).toBeNull();
    expect(averageItemLevel(sheet.gear)).toBe(60);
    const html = characterSheetHtml(sheet, { t: (en) => en, figureSrc: "/f.webp", figureAlt: "Lebowski", iconHref: (k) => `/leaderboards/icon/${k}.jpg`, armoryUrl: null, date: (d) => d.toISOString().slice(0, 10) });
    expect(html).toContain("Southsea Head Bucket");
    expect(html).toContain("Thunderfury &lt;script&gt;");
    expect(html).toContain("Item level 80");
    expect(html).toContain("Holy <b>31</b>");
    expect(html).toContain("© Blizzard Entertainment");
  });
  it("is empty without a Battle.net app", async () => {
    expect(await createCharacterSheets({ client: null }).forName("Lebowski Holyroller")).toBeNull();
  });
});

describe("character page with the Armory sheet and picture", () => {
  const run: LeaderRun = { runId: "r1", instanceId: 389, dungeonName: "Ragefire Chasm", durationSec: 1500, endedAt: new Date(NOW.getTime() - 3_600_000), deaths: 0, bracket: "15-29", season: "2026-Q4", confirmations: 2, routeKey: null, difficultyId: 0,
    evidence: { startedAt: new Date(NOW.getTime() - 5_200_000), completedBy: "final boss", encounters: [] },
    players: [{ character: "Lebowski Holyroller", realm: "Doomhowl", className: "Paladin", role: "TANK", level: 20, minLevel: 20, presentSec: 1500 }] };
  const store: LeaderboardStore = {
    async runs() { return [run]; }, async characterRuns(name) { return name.toLowerCase().startsWith("lebowski") ? [run] : []; },
    async guilds() { return []; }, async guildRuns() { return []; }, async guildRoster() { return []; }
  };
  const sheetOf = { ...profile, id: "6978517", gear: [{ slot: "HEAD", itemId: 20640, name: "Southsea Head Bucket", quality: "UNCOMMON", enchants: [], level: 40, icon: "classic-us~inv_helmet_31" }], fetchedAt: NOW.toISOString() };
  const pages = createLeaderboardPages({ store, personal: null, now: () => NOW, figures: async (id) => (id === 6978517n ? Buffer.from("webp") : null),
    sheets: { forName: async (name) => (name === "Lebowski Holyroller" ? sheetOf : null), icon: async (key) => (key === "classic-us~inv_helmet_31" ? Buffer.from("jpg") : null) } });
  const app = createWebApp({ store: memoryWebStore().store, auth: null, allows: () => true, postApplication: async () => null, routes: [pages.route], now: () => NOW });
  const get = (path: string) => { const url = new URL(path, "https://guildedwow.com"); return app.respond({ method: "GET", path: url.pathname, query: url.searchParams, headers: {} }) as Promise<WebResponse>; };

  it("shows the sheet, the picture and serves both images from our address", async () => {
    const page = await get("/leaderboards/character/Lebowski%20Holyroller-Doomhowl");
    expect(page.status).toBe(200);
    expect(page.body).toContain("Character sheet");
    expect(page.body).toContain("Southsea Head Bucket");
    expect(page.body).toContain("/leaderboards/icon/classic-us~inv_helmet_31.jpg");
    expect(page.body).toContain("/figure.webp");
    const figure = await get("/leaderboards/character/Lebowski%20Holyroller-Doomhowl/figure.webp");
    expect(figure.status).toBe(200);
    expect(figure.headers["content-type"]).toBe("image/webp");
    expect((await get("/leaderboards/icon/classic-us~inv_helmet_31.jpg")).status).toBe(200);
    expect((await get("/leaderboards/icon/classic-us~nope.jpg")).status).toBe(404);
    expect((await get("/leaderboards/character/Nobody%20Here-Doomhowl/figure.webp")).status).toBe(404);
    const json = await get("/leaderboards/character/Lebowski%20Holyroller-Doomhowl/sheet.json");
    expect(json.status).toBe(200);
    expect(JSON.parse(json.body)).toMatchObject({ name: "Lebowski", figure: "/leaderboards/character/Lebowski%20Holyroller-Doomhowl/figure.webp", gear: [{ iconUrl: "/leaderboards/icon/classic-us~inv_helmet_31.jpg" }] });
    expect((await get("/leaderboards/character/Nobody%20Here-Doomhowl/sheet.json")).status).toBe(404);
  });
});

describe("guild page extras", () => {
  it("shows the officer intro, Discord button, Blizzard roster by class and raid progress", async () => {
    const store: LeaderboardStore = {
      async runs() { return []; }, async characterRuns() { return []; },
      async guilds() { return [{ id: "g1", name: "Quebec Gold", slug: "quebec-gold", indexable: true }]; }, async guildRuns() { return []; }, async guildRoster() { return []; },
      async guildProfile() { return { intro: "We raid <Tuesdays>.\n\nAll welcome.", inviteUrl: "https://discord.gg/abc", armory: { memberCount: 120, at60: 30, achievementPoints: 900, classes: [{ className: "Paladin", count: 20 }, { className: "Mage", count: 10 }], fetchedAt: NOW },
        raids: [{ instanceName: "Molten Core", bosses: 3, known: 10, rank: 2, of: 5, fullClearAt: null }] }; }
    };
    const pages = createLeaderboardPages({ store, personal: null, now: () => NOW });
    const app = createWebApp({ store: memoryWebStore().store, auth: null, allows: () => true, postApplication: async () => null, routes: [pages.route], now: () => NOW });
    const url = new URL("https://guildedwow.com/leaderboards/guild/quebec-gold/");
    const page = await app.respond({ method: "GET", path: url.pathname, query: url.searchParams, headers: {} }) as WebResponse;
    expect(page.status).toBe(200);
    expect(page.body).toContain("We raid &lt;Tuesdays&gt;.");
    expect(page.body).toContain('href="https://discord.gg/abc"');
    expect(page.body).toContain("Raid progress");
    expect(page.body).toContain("3/10");
    expect(page.body).toContain("Paladin");
    expect(page.body).toContain("120");
  });
});

describe("full-body picture", () => {
  it("trims the empty border", async () => {
    const sharp = (await import("sharp")).default;
    const { fullFigure } = await import("../src/services/character-portrait.js");
    const png = await sharp({ create: { width: 400, height: 300, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: await sharp({ create: { width: 60, height: 200, channels: 4, background: { r: 200, g: 50, b: 50, alpha: 1 } } }).png().toBuffer(), left: 170, top: 50 }]).png().toBuffer();
    const out = (await fullFigure(png))!;
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.height).toBe(200);
    expect(meta.width).toBe(60);
  });
});

describe("item levels and pictures from Blizzard's own addresses", () => {
  it("falls back to the Classic Era item when Forever has none, and uses character-media's picture address", async () => {
    const { createArmoryClient } = await import("../src/services/blizzard-armory.js");
    const seen: string[] = [];
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    const client = createArmoryClient({ clientId: "id", clientSecret: "secret", sleep: async () => {}, retries: 0, log: () => {}, fetch: async (url) => {
      seen.push(url);
      if (url.includes("oauth")) return json({ access_token: "t", expires_in: 3600 });
      if (url.includes("/data/wow/item/6461") && url.includes("static-forever-us")) return json({}, 404);
      if (url.includes("/data/wow/item/6461") && url.includes("static-classic1x-us")) return json({ level: 27, required_level: 22 });
      if (url.includes("/media/item/6461")) return json({ assets: [{ key: "icon", value: "https://render.worldofwarcraft.com/forever-us/icons/56/135036.jpg" }] });
      if (url.includes("/character-media")) return json({ character: { id: 102718762 }, assets: [{ key: "main-raw", value: "https://render.worldofwarcraft.com/forever-us/character/6934/42/102718762-main-raw.png" }] });
      if (/character\/\/weskil/.test(url) && !/character\/\/[^/?]+\//.test(url)) return json({ id: 102718762, name: "Weskilé", level: 20 });
      return json({});
    } });
    expect(await client.fetchForeverItemInfo!(6461)).toEqual({ level: 27, requiredLevel: 22, icon: "https://render.worldofwarcraft.com/forever-us/icons/56/135036.jpg" });
    const profile = await client.fetchForeverCharacterProfile!("weskilé-leptitbum");
    expect(profile?.figureUrl).toBe("https://render.worldofwarcraft.com/forever-us/character/6934/42/102718762-main-raw.png");
  });
});
