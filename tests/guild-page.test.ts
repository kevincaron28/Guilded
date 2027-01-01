import type { PrismaClient } from "../src/generated/prisma/client.js";
import { describe, expect, it, vi } from "vitest";
import { guildBannerTheme } from "../src/services/guild-banner.js";
import {
  checkInviteUrl, createGuildPageServer, editGuildPage, guildPageJson, guildPageSections, isPageSlug, loadGuildPageView, parseSections, renderGuildPage, slugFromName,
  type GuildPageView
} from "../src/services/guild-page.js";

const view = (over: Partial<GuildPageView> = {}): GuildPageView => ({
  slug: "quebec-gold", name: "Quebec Gold", language: "en", indexable: true, intro: "Francophone guild.",
  sections: ["cores", "loot", "rosters", "rankings", "recruitment"],
  cores: [{
    name: "Les Pulliticiens", description: null, realm: "Doomhowl", schedule: "Wed 8-11pm", timezone: "America/Toronto",
    lootMode: "EPGP", decayPercent: 0.1, minEp: 0,
    roster: [{ name: "Kev", className: "Warrior", role: "TANK", bench: false, trial: false }],
    ranking: [{ name: "Kev", ep: 120, gp: 60, pr: 2 }]
  }],
  recruitment: { text: "We raid twice a week.", inviteUrl: "https://discord.gg/abc123" },
  ...over
});

describe("guild page banner", () => {
  it("is the same picture as the guild's leaderboard page, keyed on the guild id", () => {
    expect(renderGuildPage(view({ guildId: "g1" }))).toContain(`/images/web/banner-${guildBannerTheme("g1")}-1600.webp`);
    expect(renderGuildPage(view())).toContain(`banner-${guildBannerTheme("quebec-gold")}-1600.webp`);
  });
});

describe("guild page addresses and inputs", () => {
  it("makes a clean address from a guild name", () => {
    expect(slugFromName("⚜Quebec Gold⚜")).toBe("quebec-gold");
    expect(slugFromName("Les Aggros Anonymé")).toBe("les-aggros-anonyme");
    expect(slugFromName("⚜⚜")).toBe("guild");
    expect(isPageSlug("a".repeat(41))).toBe(false);
    expect(isPageSlug("-x")).toBe(false);
  });

  it("accepts only known sections and Discord invites", () => {
    expect(parseSections(" Cores, loot,cores ")).toEqual(["cores", "loot"]);
    expect(() => parseSections("cores,members")).toThrow("Unknown section: members");
    expect(checkInviteUrl("https://discord.gg/PCs8BeE8bg")).toBe("https://discord.gg/PCs8BeE8bg");
    expect(() => checkInviteUrl("https://evil.example/discord.gg/x")).toThrow();
    expect(() => checkInviteUrl("javascript:alert(1)")).toThrow();
  });
});

describe("guild page rendering", () => {
  it("escapes guild text and shows only turned-on sections", () => {
    const html = renderGuildPage(view({ name: "<script>x</script>", sections: ["cores"], recruitment: null }));
    expect(html).not.toContain("<script>x");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("Raid cores and times");
    expect(html).not.toContain("EPGP ranking");
    expect(html).not.toContain("<table");
  });

  it("writes French labels and asks search engines not to index when turned off", () => {
    const html = renderGuildPage(view({ language: "fr", indexable: false }));
    expect(html).toContain('<html lang="fr">');
    expect(html).toContain("Classement EPGP");
    expect(html).toContain("Royaume : Doomhowl");
    expect(html).toContain('<aside class="card recruitment-card"><h2>Recrutement</h2>');
    expect(html).toContain("We raid twice a week.");
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(renderGuildPage(view())).not.toContain("noindex");
  });

  it("carries the site menu, a way back to the guild list and the join steps when it has an invite", () => {
    const html = renderGuildPage(view({ language: "fr" }));
    expect(html).toContain('<nav aria-label="Navigation principale">');
    expect(html).toContain(">Classements</a>");
    expect(html).toContain('href="/recruitment/guilds/?lang=fr">Guildes</a>');
    expect(html).toContain("Comment nous rejoindre");
    expect(renderGuildPage(view({ recruitment: null }))).not.toContain("How to join");
    expect(guildPageJson(view({ guildId: "secret-id" }))).not.toHaveProperty("guildId");
  });

  it("follows the visitor's language, not the guild's: labels, class names and raid times change, officers' own words stay", () => {
    const french = view({ language: "fr", cores: [{ ...view().cores[0]!, schedule: "mercredi 19:00", schedules: { en: "Wednesday 19:00", fr: "mercredi 19:00" } }] });
    const en = renderGuildPage(french, "en");
    expect(en).toContain('<html lang="en">');
    expect(en).toContain("Raid cores and times");
    expect(en).toContain("Wednesday 19:00");
    expect(en).not.toContain("mercredi");
    expect(en).toContain("Francophone guild.");
    expect(en).toContain('href="/g/quebec-gold/?lang=fr"');
    expect(renderGuildPage(french, "fr")).toContain("mercredi 19:00");
  });

  it("gives the leaderboard page the same sections: what a visitor reads first, then the long lists", () => {
    const sections = guildPageSections(view());
    expect(sections.about).toContain("Raid cores and times");
    expect(sections.about).toContain("We raid twice a week.");
    expect(sections.lists.map((list) => list.title)).toEqual(["Roster · Les Pulliticiens", "EPGP ranking · Les Pulliticiens"]);
    expect(guildPageSections(view({ sections: [], recruitment: null }))).toEqual({ style: "", about: "", lists: [] });
  });

  // Quebec Gold's cores use EPGP priority; the page once called it an officer-made list (27 Oct 2026).
  const lootCore = (lootMode: string, over: object = {}) => [{ ...view().cores[0]!, lootMode, roster: [], ranking: [], ...over }];

  it("names each loot system as Discord does, in English and French", () => {
    const fr = renderGuildPage(view({ language: "fr", sections: ["loot"], cores: lootCore("PRIORITY", { baseGp: 100, offspecPercent: 50 }) }));
    expect(fr).toContain("Priorité EPGP — prix fixes");
    expect(fr).toContain("Chaque objet a un prix fixe en GP");
    expect(fr).not.toContain("liste établie par les officiers");
    expect(fr).toContain("GP de base : 100");
    expect(fr).toContain("Hors spé : 50 % du prix");
    const bids = renderGuildPage(view({ sections: ["loot"], cores: lootCore("EPGP") }));
    expect(bids).toContain("GP bids");
    expect(bids).toContain("Players bid GP; the highest bid wins and pays it.");
    expect(renderGuildPage(view({ sections: ["loot"], cores: lootCore("COUNCIL") }))).not.toContain("Decay");
  });

  it("says weekly decay only when it runs by itself", () => {
    const manual = renderGuildPage(view({ sections: ["loot"], cores: lootCore("PRIORITY", { autoDecay: false }) }));
    expect(manual).toContain("Decay 10%, applied by officers");
    expect(manual).not.toContain("weekly");
    const weekly = renderGuildPage(view({ language: "fr", sections: ["loot"], cores: lootCore("EPGP", { autoDecay: true }) }));
    expect(weekly).toContain("Dégradation de 10 % après chaque réinitialisation hebdomadaire");
  });

  it("marks players under the minimum EP in the ranking", () => {
    const html = renderGuildPage(view({ sections: ["rankings"], cores: lootCore("PRIORITY", { ranking: [{ name: "Newbie", ep: 40, gp: 10, pr: 4, belowMin: true }] }) }));
    expect(html).toContain("Newbie <span class=\"tag\">under minimum EP</span>");
  });
});

describe("guild page server", () => {
  it("redirects to the canonical address, refuses writes and unknown paths", async () => {
    const pages = createGuildPageServer(async () => view());
    expect(await pages.respond("GET", "/companion/")).toBeNull();
    expect((await pages.respond("GET", "/g/quebec-gold"))!.headers["location"]).toBe("/g/quebec-gold/");
    expect((await pages.respond("POST", "/g/quebec-gold/"))!.status).toBe(405);
    expect((await pages.respond("GET", "/g/Quebec_Gold/"))!.status).toBe(404);
    expect((await pages.respond("GET", "/g/quebec-gold/admin"))!.status).toBe(404);
  });

  it("sends a guild that publishes its runs to its leaderboard page, in the language asked for", async () => {
    const pages = createGuildPageServer(async () => view({ language: "fr", dungeonPage: "/forever/leaderboards/guild/quebec-gold" }));
    const plain = (await pages.respond("GET", "/g/quebec-gold/"))!;
    expect(plain.status).toBe(301);
    expect(plain.headers["location"]).toBe("/forever/leaderboards/guild/quebec-gold");
    expect(plain.headers["cache-control"]).toBe("public, max-age=300");
    expect((await pages.respond("GET", "/g/quebec-gold/", new URLSearchParams("lang=fr")))!.headers["location"]).toBe("/forever/leaderboards/guild/quebec-gold?lang=fr");
    expect((await pages.respond("GET", "/g/quebec-gold", new URLSearchParams("lang=fr")))!.headers["location"]).toBe("/g/quebec-gold/?lang=fr");
    expect((await pages.respond("GET", "/g/quebec-gold/guild.json"))!.status).toBe(200);
  });

  it("shows a guild with private runs in English unless French is asked for", async () => {
    const pages = createGuildPageServer(async () => view({ language: "fr" }));
    expect((await pages.respond("GET", "/g/quebec-gold/"))!.body).toContain('<html lang="en">');
    expect((await pages.respond("GET", "/g/quebec-gold/", new URLSearchParams("lang=fr")))!.body).toContain('<html lang="fr">');
  });

  it("serves the published page as JSON for the phone app and 404s an unknown slug", async () => {
    const pages = createGuildPageServer(async (slug) => (slug === "quebec-gold" ? view() : null));
    const ok = (await pages.respond("GET", "/g/quebec-gold/guild.json"))!;
    expect(ok.status).toBe(200);
    expect(ok.headers["content-type"]).toContain("application/json");
    const data = JSON.parse(ok.body) as { slug: string; cores: unknown[] };
    expect(data.slug).toBe("quebec-gold");
    expect(Array.isArray(data.cores)).toBe(true);
    expect(ok.body).not.toContain("discordId");
    expect((await pages.respond("GET", "/g/nobody/guild.json"))!.status).toBe(404);
    expect((await pages.respond("POST", "/g/quebec-gold/guild.json"))!.status).toBe(405);
  });

  it("keeps a rendered copy so repeat visits do not reach the database", async () => {
    let now = 0;
    const load = vi.fn(async (slug: string) => (slug === "quebec-gold" ? view() : null));
    const pages = createGuildPageServer(load, { ttlMs: 1_000, now: () => now });
    const first = await pages.respond("GET", "/g/quebec-gold/");
    expect(first!.status).toBe(200);
    expect(first!.headers["content-security-policy"]).toContain("default-src 'none'");
    await pages.respond("HEAD", "/g/quebec-gold/");
    expect(load).toHaveBeenCalledTimes(1);
    now = 1_000;
    await pages.respond("GET", "/g/quebec-gold/");
    expect(load).toHaveBeenCalledTimes(2);
    expect((await pages.respond("GET", "/g/unknown/"))!.status).toBe(404);
  });
});

// Just enough of Prisma for the page queries.
function fakeDatabase(page: Record<string, unknown> | null, cores: unknown[] = [], sums: unknown[] = []) {
  return {
    publicProfileHidden: { findUnique: vi.fn(async () => null), findMany: vi.fn(async () => []) },
    guildPage: { findUnique: vi.fn(async () => page) },
    raidCore: { findMany: vi.fn(async () => cores) },
    epgpTransaction: { groupBy: vi.fn(async () => sums) }
  } as unknown as PrismaClient;
}
const guild = { id: "g1", name: "Quebec Gold", discordId: "111111111111111111", settings: { language: "fr", timezone: "America/Toronto", lootMode: "EPGP", baseGp: 10, epgpDecayPercent: 0.1 } };
const core = {
  id: "c1", name: "Core A", description: null, realm: null, schedule: "Wed 8pm", weeklyTimezone: null, lootMode: null, decayPercent: null, minEp: null, baseGp: null, separatePool: false,
  members: [
    { memberId: "m1", role: "HEALER", bench: false, trial: false, character: { name: "Healy", className: "Priest" }, member: { characters: [] } },
    { memberId: "m2", role: "TANK", bench: true, trial: false, character: null, member: { characters: [{ name: "Tanky", className: "Warrior" }] } },
    { memberId: "m3", role: "DPS", bench: false, trial: false, character: null, member: { characters: [] } }
  ]
};

describe("guild page data", () => {
  it("returns nothing for drafts and servers that are not allowed", async () => {
    const draft = { slug: "quebec-gold", published: false, sections: [], guild };
    expect(await loadGuildPageView(fakeDatabase(draft), "quebec-gold", () => true)).toBeNull();
    const published = { ...draft, published: true };
    expect(await loadGuildPageView(fakeDatabase(published), "quebec-gold", () => false)).toBeNull();
  });

  it("puts cut-off first letters back in the guild's member list and its rosters", async () => {
    const members = [{ wowId: 1n, name: "Nø", level: 60, classId: 8, rank: 3 }, { wowId: 2n, name: "Amy", level: 50, classId: 5, rank: 3 }];
    const database = Object.assign(fakeDatabase({ slug: "quebec-gold", published: true, sections: ["rosters"], guild }, [{ ...core, members: [{ memberId: "m1", role: "DPS", bench: false, trial: false, character: { name: "Nø øubt", className: "Mage" }, member: { characters: [] } }] }]), {
      webCharacter: { findMany: async () => [] },
      character: { findMany: async () => [{ name: "Nø Ðøubt", displayName: null }] },
      armoryGuild: { findUnique: async () => ({ guildId: "g1", fetchedAt: new Date("2026-12-31T10:00:00Z"), memberCount: 2, faction: "HORDE", achievementPoints: null }) },
      armoryRosterEntry: { findMany: async () => members },
      guildRosterEntry: { findMany: async () => [{ name: "Nø øubt", level: 60, className: "MAGE", rankName: "Alt", rankIndex: 3, wowId: 1n }] }
    });
    const result = (await loadGuildPageView(database as never, "quebec-gold", () => true))!;
    expect(result.armory!.rows.map((row) => [row.name, row.level, row.rankLabel])).toEqual([["Nø Ðøubt", 60, "Alt"], ["Amy", 50, "Alt"]]);
    expect(result.cores[0]!.roster!.map((row) => row.name)).toEqual(["Nø Ðøubt"]);
    expect(JSON.stringify(guildPageJson(result))).not.toContain("Nø øubt");
  });

  it("points to the guild's leaderboard page by its stored address, never for private runs or a test server", async () => {
    const load = async (settings: object, extra: object = {}) => (await loadGuildPageView(fakeDatabase({ slug: "quebec-gold", published: true, sections: [], guild: { ...guild, ...extra, settings: { ...guild.settings, ...settings } } }), "quebec-gold", () => true))!.dungeonPage;
    expect(await load({ publicDungeonRuns: true, publicSlug: "quebec-gold" })).toBe("/forever/leaderboards/guild/quebec-gold");
    expect(await load({ publicDungeonRuns: true, publicSlug: null })).toBe("/forever/leaderboards/guild/g1");
    expect(await load({ publicDungeonRuns: false, publicSlug: "quebec-gold" })).toBeNull();
    expect(await load({ publicDungeonRuns: true, publicSlug: "quebec-gold" }, { isTestServer: true })).toBeNull();
  });

  it("shows character names in role order, skips members without a character and ranks the core's pool", async () => {
    const page = { slug: "quebec-gold", published: true, sections: ["rosters", "rankings", "bogus"], intro: null, recruitment: "Hi", inviteUrl: null, indexable: true, guild };
    const database = fakeDatabase(page, [core], [{ memberId: "m1", _sum: { epAmount: 100, gpAmount: 40 } }, { memberId: "m2", _sum: { epAmount: 0, gpAmount: 0 } }]);
    const result = await loadGuildPageView(database, "quebec-gold", () => true);
    expect(result!.language).toBe("fr");
    expect(result!.sections).toEqual(["rosters", "rankings"]);
    expect(result!.recruitment).toBeNull();
    expect(result!.cores[0]!.roster!.map((row) => row.name)).toEqual(["Tanky", "Healy"]);
    expect(result!.cores[0]!.ranking).toEqual([{ name: "Healy", ep: 100, gp: 40, pr: 2 }]);
    const query = (database.epgpTransaction.groupBy as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![0] as { where: { coreId: string | null } };
    expect(query.where.coreId).toBeNull();
  });

  it("uses the core's effective rules and ranks players under its minimum EP last, as loot does", async () => {
    const page = { slug: "quebec-gold", published: true, sections: ["loot", "rankings"], intro: null, recruitment: null, inviteUrl: null, indexable: true, guild: { ...guild, settings: { ...guild.settings, autoDecay: false } } };
    const own = { ...core, lootMode: "PRIORITY", minEp: 50, decayPercent: 0.2, separatePool: true };
    const database = fakeDatabase(page, [own], [{ memberId: "m1", _sum: { epAmount: 40, gpAmount: 10 } }, { memberId: "m2", _sum: { epAmount: 100, gpAmount: 50 } }]);
    const result = (await loadGuildPageView(database, "quebec-gold", () => true))!.cores[0]!;
    expect(result).toMatchObject({ lootMode: "PRIORITY", decayPercent: 0.2, minEp: 50, baseGp: 10, offspecPercent: 50, autoDecay: false });
    // Healy has the higher PR (40 / 20 = 2 against 100 / 60) but is under the 50 EP minimum.
    expect(result.ranking!.map((row) => [row.name, row.belowMin ?? false])).toEqual([["Tanky", false], ["Healy", true]]);
  });

  it("shows the guild's decay for a core on the shared pool", async () => {
    const page = { slug: "quebec-gold", published: true, sections: ["loot"], intro: null, recruitment: null, inviteUrl: null, indexable: true, guild: { ...guild, settings: { ...guild.settings, epgpDecayPercent: 0.15 } } };
    const result = await loadGuildPageView(fakeDatabase(page, [{ ...core, decayPercent: 0.3 }]), "quebec-gold", () => true);
    expect(result!.cores[0]!.decayPercent).toBe(0.15);
  });
});

describe("owner page editing", () => {
  const serverId = "111111111111111111";
  function editable(existing: Record<string, unknown> | null, taken = false) {
    const page = { id: "p1", slug: "quebec-gold", published: false, publishedAt: null, sections: [], intro: null, recruitment: null, inviteUrl: null, indexable: true, ...existing };
    return {
      guild: { findUnique: vi.fn(async () => ({ id: "g1", name: "⚜Quebec Gold⚜", page: existing ? page : null })) },
      guildPage: {
        findUnique: vi.fn(async () => (taken ? page : null)),
        create: vi.fn(async ({ data }: { data: { slug: string } }) => ({ ...page, slug: data.slug })),
        update: vi.fn(async ({ data }: { data: object }) => ({ ...page, ...data }))
      }
    } as unknown as PrismaClient;
  }

  it("creates a draft from the guild name and refuses a taken address", async () => {
    expect(await editGuildPage(editable(null), "create", serverId)).toContain("/g/quebec-gold/ is a draft");
    await expect(editGuildPage(editable(null, true), "create", serverId)).rejects.toThrow("already taken");
    await expect(editGuildPage(editable(null), "create", "not-an-id")).rejects.toThrow("Use: npm run guild-page");
  });

  it("publishes, validates the invite and refuses unknown actions", async () => {
    const database = editable({});
    expect(await editGuildPage(database, "publish", serverId)).toContain("is published");
    const update = (database.guildPage.update as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![0] as { data: { publishedAt: Date } };
    expect(update.data.publishedAt).toBeInstanceOf(Date);
    await expect(editGuildPage(database, "invite", serverId, "https://example.com")).rejects.toThrow("Discord invite");
    await expect(editGuildPage(database, "delete", serverId)).rejects.toThrow("Use: npm run guild-page");
    await expect(editGuildPage(editable(null), "publish", serverId)).rejects.toThrow("Create the page first");
  });
});

describe("guild page polish (24 December 2026)", () => {
  const armory = (count: number) => ({ fetchedAt: new Date("2026-12-24T10:00:00Z"), memberCount: count, faction: "HORDE",
    rows: Array.from({ length: count }, (_, i) => ({ name: `Member${i}`, level: 60, className: "Druid", rankLabel: "Rank 3", source: "armory" })) }) as unknown as NonNullable<GuildPageView["armory"]>;

  it("folds a long Armory roster after its first rows, and loses nobody", () => {
    const html = renderGuildPage(view({ armory: armory(500) }));
    expect(html).toContain("Show the other 460 characters");
    expect(html.indexOf("Member39 <")).toBeLessThan(html.indexOf("<details class=\"roster-rest\">"));
    expect(html.indexOf("Member40 <")).toBeGreaterThan(html.indexOf("<details class=\"roster-rest\">"));
    expect(html).toContain("Member499 <");
    expect(renderGuildPage(view({ armory: armory(12) }))).not.toContain("<details class=\"roster-rest\">");
  });

  it("names classes in French on a French guild page", () => {
    const html = renderGuildPage(view({ language: "fr", armory: armory(1) }));
    expect(html).toContain("<td>Druide</td>");
    expect(html).toContain("<td>Guerrier</td>");
    expect(renderGuildPage(view({ armory: armory(1) }))).toContain("<td>Druid</td>");
  });

  it("starts with a skip link to the main text", () => {
    const html = renderGuildPage(view());
    expect(html).toMatch(/<body><a class="skip" href="#main">/);
    expect(html).toContain('<main id="main"');
  });
});
