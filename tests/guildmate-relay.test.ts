import { describe, expect, it } from "vitest";
import { applyGuildmateRelay, relayableCraftData, relayableDungeonRuns, RELAYED_RECIPE_SETS_PER_UPLOAD, RELAYED_RUNS_PER_UPLOAD } from "../src/services/guildmate-relay.js";
import { personalSnapshot } from "../src/services/companion-access.js";
import { parseAddonSnapshot } from "../src/integrations/addon.js";
import { parseAddonExportText } from "../companion/lua-export-content.mjs";
import { acknowledgements, pruneAcknowledged } from "../companion/delta.mjs";

// Track K (8.5): a paired member's upload relays guildmates' self-reported digests and witnessed
// dungeon runs, without ever linking characters or replacing newer first-hand data.

const NOW = new Date("2026-12-20T12:00:00Z");
const nowSec = Math.floor(NOW.getTime() / 1000);

interface Row { id: string; name: string; realm: string; memberId: string; gameEdition: string; level: number | null; className: string; race: string | null; professionsUpdatedAt: Date | null; relayedAt?: Date; relayedById?: string }

function fakeDatabase(rows: Row[]) {
  const skills: { characterId: string; profession: string; skillLevel: number }[] = [];
  const updates: { id: string; data: Record<string, unknown> }[] = [];
  const reads: unknown[] = [];
  const tx = {
    character: {
      findMany: async () => rows.map((row) => ({ ...row })),
      findUnique: async ({ where }: { where: { id: string } }) => rows.find((row) => row.id === where.id) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        updates.push({ id: where.id, data });
        Object.assign(rows.find((row) => row.id === where.id)!, data);
        return rows.find((row) => row.id === where.id);
      },
      create: async () => { throw new Error("the relay must never create a character"); }
    },
    professionSkill: {
      findMany: async ({ where }: { where: { characterId: string | { in: string[] } } }) => {
        reads.push(where.characterId);
        const match = (id: string) => typeof where.characterId === "string" ? id === where.characterId : where.characterId.in.includes(id);
        return skills.filter((skill) => match(skill.characterId)).map(({ characterId, profession, skillLevel }) => ({ characterId, profession, skillLevel }));
      },
      deleteMany: async ({ where }: { where: { characterId: string; profession: { notIn: string[] } } }) => {
        for (let i = skills.length - 1; i >= 0; i--) if (skills[i]!.characterId === where.characterId && !where.profession.notIn.includes(skills[i]!.profession)) skills.splice(i, 1);
      },
      upsert: async ({ create }: { create: { characterId: string; profession: string; skillLevel: number } }) => {
        const existing = skills.find((skill) => skill.characterId === create.characterId && skill.profession === create.profession);
        if (existing) existing.skillLevel = create.skillLevel; else skills.push({ ...create });
      }
    },
    recipeKnown: { deleteMany: async () => ({ count: 0 }) },
    professionCooldown: { deleteMany: async () => ({ count: 0 }) }
  };
  const database = { $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx) };
  return { database: database as never, rows, skills, updates, reads };
}

const linked = (overrides: Partial<Row> = {}): Row => ({ id: "c1", name: "Lebowski", realm: "Realm", memberId: "m-dude", gameEdition: "forever",
  level: 20, className: "WARRIOR", race: "Human", professionsUpdatedAt: new Date("2026-12-01T00:00:00Z"), ...overrides });

function snapshot(characters: Record<string, unknown>[]) {
  return parseAddonSnapshot({ source: "Guilded", exportedAt: NOW, gameEdition: "forever", characters });
}
const heard = (overrides: Record<string, unknown> = {}) => ({ name: "Lebowski", realm: "Realm", class: "WARRIOR", race: "Human", level: 24,
  observedAt: "2026-12-20T10:00:00Z", professionsComplete: true, professionsAt: "2026-12-19T00:00:00Z",
  professions: [{ name: "Mining", skillLevel: 120 }], ...overrides });

describe("guildmate relay: characters", () => {
  it("raises the level and replaces older professions of a linked guildmate, stamped with who relayed it", async () => {
    const db = fakeDatabase([linked()]);
    const result = await applyGuildmateRelay(db.database, "g", "m-walter", snapshot([heard()]), NOW);
    expect(result).toEqual({ updated: 1, professions: 1, unlinked: 0, ignored: 0 });
    expect(db.rows[0]).toMatchObject({ level: 24, relayedAt: NOW, relayedById: "m-walter", professionsUpdatedAt: new Date("2026-12-19T00:00:00Z") });
    expect(db.skills).toEqual([{ characterId: "c1", profession: "Mining", skillLevel: 120 }]);
  });

  it("reads the stored professions of all heard guildmates in one query, not one per guildmate", async () => {
    const db = fakeDatabase([linked(), linked({ id: "c2", name: "Donny" }), linked({ id: "c3", name: "Maude" })]);
    db.skills.push({ characterId: "c2", profession: "Mining", skillLevel: 120 });
    const result = await applyGuildmateRelay(db.database, "g", "m-walter", snapshot([heard(), heard({ name: "Donny" }), heard({ name: "Maude", professions: [{ name: "Herbalism", skillLevel: 50 }] })]), NOW);
    expect(db.reads).toHaveLength(1);
    expect(db.reads[0]).toEqual({ in: ["c1", "c2", "c3"] });
    // Donny's stored skills already match what was heard: unchanged; the other two are replaced.
    expect(result.professions).toBe(2);
    expect(db.skills.filter((skill) => skill.characterId === "c1")).toEqual([{ characterId: "c1", profession: "Mining", skillLevel: 120 }]);
    expect(db.skills.filter((skill) => skill.characterId === "c3")).toEqual([{ characterId: "c3", profession: "Herbalism", skillLevel: 50 }]);
  });

  it("never lowers a level and never replaces newer first-hand professions", async () => {
    const db = fakeDatabase([linked({ level: 30, professionsUpdatedAt: new Date("2026-12-20T09:00:00Z") })]);
    const result = await applyGuildmateRelay(db.database, "g", "m-walter", snapshot([heard({ level: 24 })]), NOW);
    expect(result).toEqual({ updated: 0, professions: 0, unlinked: 0, ignored: 1 });
    expect(db.updates).toEqual([]);
    expect(db.skills).toEqual([]);
  });

  it("never links or creates an unlinked guildmate, and leaves the uploader's own characters to their own upload", async () => {
    const db = fakeDatabase([linked({ memberId: "m-walter" })]);
    const result = await applyGuildmateRelay(db.database, "g", "m-walter", snapshot([heard(), heard({ name: "Donny" })]), NOW);
    expect(result).toEqual({ updated: 0, professions: 0, unlinked: 1, ignored: 1 });
    expect(db.updates).toEqual([]);
  });

  it("ignores digests with no time heard, stale ones and ones from the future", async () => {
    const db = fakeDatabase([linked()]);
    const result = await applyGuildmateRelay(db.database, "g", "m-walter", snapshot([
      heard({ observedAt: undefined }),
      heard({ observedAt: "2026-10-01T00:00:00Z" }),
      heard({ observedAt: "2026-12-21T12:00:00Z" })
    ]), NOW);
    expect(result).toEqual({ updated: 0, professions: 0, unlinked: 0, ignored: 2 });
    expect(db.updates).toEqual([]);
  });

  it("a newer stamp with the same skills is no change: nothing written, nothing counted (8.5 hotfix)", async () => {
    const db = fakeDatabase([linked({ level: 24 })]);
    db.skills.push({ characterId: "c1", profession: "Mining", skillLevel: 120 });
    // Every 10-minute digest carries a fresh professionsAt; only real differences count.
    const result = await applyGuildmateRelay(db.database, "g", "m-walter", snapshot([heard({ professionsAt: "2026-12-20T11:50:00Z" })]), NOW);
    expect(result).toEqual({ updated: 0, professions: 0, unlinked: 0, ignored: 1 });
    expect(db.updates).toEqual([]);
    // A real skill-up still counts.
    const changed = await applyGuildmateRelay(db.database, "g", "m-walter", snapshot([heard({ professionsAt: "2026-12-20T11:55:00Z", professions: [{ name: "Mining", skillLevel: 121 }] })]), NOW);
    expect(changed.professions).toBe(1);
  });

  it("an incomplete profession list never replaces anything", async () => {
    const db = fakeDatabase([linked({ level: 24 })]);
    const result = await applyGuildmateRelay(db.database, "g", "m-walter", snapshot([heard({ professionsComplete: false })]), NOW);
    expect(result.professions).toBe(0);
    expect(db.skills).toEqual([]);
  });
});

describe("guildmate relay: dungeon runs", () => {
  const run = (overrides: Record<string, unknown> = {}) => ({ id: "QG-1", endedAt: nowSec - 3600,
    players: [{ character: "Lebowski", realm: "Realm" }, { character: "Donny", realm: "Realm" }], ...overrides });
  const owned = new Set(["walter"]);

  it("keeps runs the uploader played and runs reported by someone who played them", () => {
    const mine = run({ id: "mine", players: [{ character: "Walter", realm: "Realm" }] });
    const witnessed = run({ id: "witnessed", reporterNames: ["Lebowski"] });
    expect(relayableDungeonRuns([mine, witnessed], owned, nowSec).map((r) => (r as { id: string }).id)).toEqual(["mine", "witnessed"]);
  });

  it("drops runs nobody in them reported, old runs and runs from the future", () => {
    const runs = [
      run({ id: "unwitnessed" }),
      run({ id: "stranger", reporterNames: ["Maude"] }),
      run({ id: "old", reporterNames: ["Lebowski"], endedAt: nowSec - 40 * 86400 }),
      run({ id: "future", reporterNames: ["Lebowski"], endedAt: nowSec + 3600 }),
      { forged: true }
    ];
    expect(relayableDungeonRuns(runs, owned, nowSec)).toEqual([]);
  });

  it("caps a member's upload to the newest runs", () => {
    const runs = Array.from({ length: RELAYED_RUNS_PER_UPLOAD + 5 }, (_, i) => run({ id: `r${i}`, reporterNames: ["Donny"], endedAt: nowSec - 60 * i }));
    const kept = relayableDungeonRuns(runs, owned, nowSec);
    expect(kept).toHaveLength(RELAYED_RUNS_PER_UPLOAD);
    expect((kept[0] as { id: string }).id).toBe("r0");
  });

  it("keeps the member's own waiting run when guildmates' newer runs fill every upload", () => {
    // 15 abandoned runs and 10 runs with a note go with every upload (the bot answered them all); the member's own run of 4 days ago never got through.
    const at = Math.floor(Date.now() / 1000);
    const lua = (id: string, endedAt: number, who: string, state = "COMPLETED") => `["${id}"] = { id = "${id}", state = "${state}", instanceId = 389, name = "Ragefire Chasm", difficultyId = 1, startedAt = ${endedAt - 1500}, endedAt = ${endedAt}, recorder = "${who}", reporters = { ["${who}"] = true }, encounters = {}, players = { ["${who}"] = { class = "MAGE", role = "DPS", level = 20, presentSec = 1500, deaths = 0 } } }`;
    const abandoned = Array.from({ length: 15 }, (_, i) => `QG-ab-${i}`), noted = Array.from({ length: 10 }, (_, i) => `QG-no-${i}`);
    const rows = [lua("QG-mine", at - 4 * 86400, "Kev Me"), ...abandoned.map((id, i) => lua(id, at - 3600 * (i + 1), "Mate Other", "ABANDONED")), ...noted.map((id, i) => lua(id, at - 3600 * (i + 20), "Mate Other"))];
    const full = parseAddonExportText(`GuildedDB = { version = 3, interface = 16001, guildKey = "G-R", character = { name = "Kev Me", class = "MAGE", level = 20, interface = 16001 }, epgp = {}, dungeon = { runs = { ${rows.join(",")} } } }`, "R");
    const refs = [...abandoned, ...noted];
    const ack = acknowledgements({ personal: { acceptedRunRefs: refs, runNotes: Object.fromEntries(noted.map((id) => [id, "Too low for this dungeon"])) } });
    const { exported } = pruneAcknowledged(full, ack, new Set(["ledger-delta"]), Date.now(), { resendRuns: false, fullSent: new Set(refs) });
    const kept = (relayableDungeonRuns(exported.dungeonRuns, new Set(["kev me"]), at) as { id: string }[]).map((r) => r.id);
    expect(kept).toHaveLength(RELAYED_RUNS_PER_UPLOAD);
    expect(kept[0]).toBe("QG-mine");
    // The newest guildmates' runs fill the rest; the oldest one is the one left out.
    expect(kept).not.toContain("QG-no-9");
  });

  it("a member's upload now carries witnessed runs but still no ledger, prices or other players' readiness", () => {
    const parsed = parseAddonSnapshot({ source: "Guilded", exportedAt: new Date(), gameEdition: "forever",
      epgpTransactions: [{ character: "Walter", realm: "Realm", epAmount: 999, type: "EP_AWARD", reason: "forged" }],
      readiness: [{ character: "Walter", realm: "Realm" }, { character: "Donny", realm: "Realm" }],
      dungeonRuns: [run({ id: "witnessed", reporterNames: ["Donny"], endedAt: Math.floor(Date.now() / 1000) - 60 }), run({ id: "unwitnessed", endedAt: Math.floor(Date.now() / 1000) - 60 })] });
    const result = personalSnapshot(parsed, [{ name: "Walter", realm: "Realm" }]);
    expect(result.dungeonRuns.map((r) => (r as { id: string }).id)).toEqual(["witnessed"]);
    expect(result.epgpTransactions).toEqual([]);
    expect(result.readiness.map((r) => r.character)).toEqual(["Walter"]);
    expect(result.characters).toEqual([]);
  });
});

describe("companion export provenance", () => {
  it("says when the uploader's addon heard each guildmate's digest", () => {
    const lua = `GuildedDB = { character = { name = "Walter", realm = "Realm", class = "WARRIOR", gameEdition = "forever" },
      peerRoster = { ["Lebowski"] = { identity = { class = "WARRIOR", race = "Human", level = 24, spec = "" }, professions = "Mining:120",
        professionsComplete = true, professionsAt = 1797000000, seenAt = 1797001000, updatedAt = "2026-12-20T10:00:00Z" } } }`;
    const exported = parseAddonExportText(lua, "Realm") as { characters: { name: string; observedAt?: string; level: number }[] };
    const lebowski = exported.characters.find((c) => c.name === "Lebowski");
    expect(lebowski).toMatchObject({ level: 24, observedAt: new Date(1797001000 * 1000).toISOString() });
    expect(snapshot([lebowski!]).characters[0]!.observedAt).toEqual(new Date(1797001000 * 1000));
  });
});

// 9.1: guildmates' recipes, cooldowns and attunements in a member's upload (relayableCraftData).
describe("guildmate relay: crafting data", () => {
  const rows = [
    { name: "Walter", realm: "Realm", memberId: "m-walter", gameEdition: "forever" },
    { name: "Donny", realm: "Realm", memberId: "m-donny", gameEdition: "forever" },
    { name: "Maude", realm: "Realm", memberId: "m-maude", gameEdition: "forever" }
  ];
  const ago = (hours: number) => new Date(NOW.getTime() - hours * 3600_000).toISOString();
  const upload = (extra: Record<string, unknown>) => parseAddonSnapshot({ source: "Guilded", exportedAt: NOW, gameEdition: "forever", ...extra });
  const set = (character: string, over: Record<string, unknown> = {}) => ({ character, realm: "Realm", profession: "Alchemy", at: ago(2), keys: [13446, -17187], ...over });
  const relay = (snap: ReturnType<typeof upload>) => relayableCraftData(snap, "m-walter", rows, NOW);

  it("keeps linked guildmates' lists, drops the uploader's own, strangers, empty and ancient ones", () => {
    const out = relay(upload({
      recipes: [set("Donny"), set("Walter"), set("Stranger"), set("Maude", { keys: [] }), set("Maude", { profession: "Mining", at: new Date(NOW.getTime() - 200 * 86400_000).toISOString() }), set("Maude", { profession: "Cooking", keys: [6888] })],
      recipeNames: { "13446": "Elixir", "-17187": "Enchant", "6888": "Stew", "999": "Unused" }
    }));
    expect(out.recipes.map((r) => `${r.character}:${r.profession}`)).toEqual(["Donny:Alchemy", "Maude:Cooking"]);
    expect(Object.keys(out.recipeNames).sort()).toEqual(["-17187", "13446", "6888"]);
  });

  it("never believes a stamp from the future: it is clamped to the upload time", () => {
    const out = relay(upload({ recipes: [set("Donny", { at: new Date(NOW.getTime() + 3 * 86400_000).toISOString() })] }));
    expect(out.recipes[0]!.at.getTime()).toBe(NOW.getTime());
  });

  it("relays cooldowns and completed attunements of other linked members only", () => {
    const out = relay(upload({
      cooldowns: [{ character: "Donny", realm: "Realm", at: ago(1), entries: [{ profession: "Alchemy", name: "Transmute", readyAt: ago(-20) }] },
        { character: "Walter", realm: "Realm", at: ago(1), entries: [{ profession: "Alchemy", name: "Transmute", readyAt: ago(-20) }] }],
      attunements: [{ character: "Donny", realm: "Realm", name: "Onyxia", completed: true }, { character: "Donny", realm: "Realm", name: "Karazhan", completed: false },
        { character: "Walter", realm: "Realm", name: "Onyxia", completed: true }, { character: "Nobody", realm: "Realm", name: "Onyxia", completed: true }]
    }));
    expect(out.cooldowns.map((c) => c.character)).toEqual(["Donny"]);
    expect(out.attunements.map((a) => `${a.character}:${a.name}`)).toEqual(["Donny:Onyxia"]);
  });

  it("is capped per upload", () => {
    const many = Array.from({ length: RELAYED_RECIPE_SETS_PER_UPLOAD + 20 }, (_, i) => set("Donny", { profession: `P${i}` }));
    expect(relay(upload({ recipes: many })).recipes).toHaveLength(RELAYED_RECIPE_SETS_PER_UPLOAD);
  });

  it("personalSnapshot adds them only when told who is linked; without that nothing of the guild's leaks", () => {
    const snap = upload({ recipes: [set("Donny"), set("Walter")], attunements: [{ character: "Donny", realm: "Realm", name: "Onyxia", completed: true }] });
    const withoutLink = personalSnapshot(snap, [{ name: "Walter", realm: "Realm" }]);
    expect(withoutLink.recipes.map((r) => r.character)).toEqual(["Walter"]);
    expect(withoutLink.attunements).toEqual([]);
    const withLink = personalSnapshot(snap, [{ name: "Walter", realm: "Realm" }], { uploaderMemberId: "m-walter", linked: rows, now: NOW });
    expect(withLink.recipes.map((r) => r.character).sort()).toEqual(["Donny", "Walter"]);
    expect(withLink.attunements.map((a) => a.character)).toEqual(["Donny"]);
  });

  it("the companion export carries every guildmate's recipes and attunements for the bot to filter", () => {
    const lua = `GuildedDB = { character = { name = "Walter", realm = "Realm", class = "WARRIOR", gameEdition = "forever" },
      recipeBook = { people = { Donny = { Alchemy = { v = 1797000000, keys = { 13446, -17187 } } } }, names = {}, cooldowns = {}, cooldownAt = {} },
      attunements = { Donny = { Onyxia = { completed = true, at = "2026-12-20T10:00:00Z", by = "Donny" } } } }`;
    const exported = parseAddonExportText(lua, "Realm") as { recipes: { character: string }[]; attunements: { character: string; name: string }[] };
    expect(exported.recipes.map((r) => r.character)).toEqual(["Donny"]);
    expect(exported.attunements).toMatchObject([{ character: "Donny", name: "Onyxia" }]);
  });
});
