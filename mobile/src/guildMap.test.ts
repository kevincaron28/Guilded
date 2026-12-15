import { afterEach, describe, expect, it, vi } from "vitest";
import { GuildedClient } from "./api";
import { attackersLine, classColor, gankAttackers, continentTabs, heatLevel, onPicture, parseGuildMap, place, sampleGuildMap, timeAgo, zoneLabels } from "./guildMap";

// Track M: the guildmate map tab (last seen dots, heat map, help pins).
const body = {
  enabled: true, sharing: true, days: 28,
  mates: [
    { character: "Aldric Vane", name: "Aldric Vane", className: "Warrior", level: 42, mine: true, zone: "Elwynn Forest", mapId: 1429, x: 0.4, y: 0.6, continentId: 1415, cx: 0.45, cy: 0.71, seenAt: "2026-11-07T11:00:00.000Z" },
    { character: "Bo", zone: "Duskwood", mapId: 1431, x: 0.2, y: 0.3, continentId: 1415, cx: 3, cy: 0.5, seenAt: "2026-11-07T10:00:00.000Z" },
    { character: "Cy", zone: "Somewhere new", mapId: 9999, x: 0.2, y: 0.3, continentId: 1415, cx: 3, cy: 0.5, seenAt: "2026-11-07T10:00:00.000Z" },
    { character: "Broken", zone: "?", mapId: 1, x: -1, y: 0, seenAt: "x" }
  ],
  continents: [{ id: 1415, name: "Eastern Kingdoms", cells: [[0, 0, 2], [99, 0, 1], [3, 4, 5]], max: 5, zones: [{ zone: "Elwynn Forest", cx: 0.45, cy: 0.7, count: 7 }, { zone: "bad", cx: 2, cy: 0 }] }],
  calls: [{ character: "Bo", name: "Bo", zone: "Duskwood", subzone: null, continentId: 1430, cx: 0.5, cy: 0.5, attackers: [{ name: "Thug", class: "ROGUE", level: 60 }, { class: "MAGE" }], calledAt: "2026-11-07T11:58:00.000Z", active: true, cleared: false }]
};

afterEach(() => { vi.unstubAllGlobals(); });

describe("guild map parsing", () => {
  it("drops unreadable rows and treats an off-map point as no map position", () => {
    const map = parseGuildMap(body);
    expect(map.mates.map((m) => m.character)).toEqual(["Aldric Vane", "Bo", "Cy"]);
    // A known zone is placed from its own zone position, whatever continent position came with it.
    expect(map.mates[1]).toMatchObject({ name: "Bo", continentId: 1415, cx: 0.4462, cy: 0.7552 });
    expect(map.mates[2]).toMatchObject({ continentId: null, cx: null });
    expect(map.continents[0]!.cells).toEqual([[0, 0, 2], [3, 4, 5]]);
    expect(map.continents[0]!.zones).toHaveLength(1);
    expect(map.calls[0]!.attackers).toEqual([{ name: "Thug", class: "ROGUE", level: 60 }]);
    expect(() => parseGuildMap({ nope: true })).toThrow("not understood");
  });

  it("offers a tab for every continent with heat, a dot or a pin", () => {
    expect(continentTabs(parseGuildMap(body))).toEqual([{ id: 1415, name: "Eastern Kingdoms" }, { id: 1430, name: "Map 1430" }]);
    expect(continentTabs(parseGuildMap(body), "fr")[0]).toEqual({ id: 1415, name: "Royaumes de l'Est" });
  });

  it("puts a zone position where the in-game world map shows it", () => {
    // Orgrimmar's gate (Durotar 45.5, 12.5) lands in Durotar's rectangle on Kalimdor, and on the Kalimdor picture.
    const p = place(1411, 0.455, 0.125);
    expect(p.continentId).toBe(1414);
    expect(p.cx).toBeCloseTo(0.5171 + 0.455 * (0.6608 - 0.5171), 4);
    const on = onPicture(1414, p.cx!, p.cy!)!;
    expect(on.px).toBeGreaterThan(0.5); expect(on.px).toBeLessThan(1); expect(on.py).toBeGreaterThan(0.4); expect(on.py).toBeLessThan(0.6);
    // Stormwind (Elwynn Forest) is on the Eastern Kingdoms picture, south of Ironforge (Dun Morogh).
    const elwynn = place(1429, 0.5, 0.5), morogh = place(1426, 0.5, 0.5);
    expect(elwynn.continentId).toBe(1415);
    expect(onPicture(1415, elwynn.cx!, elwynn.cy!)!.py).toBeGreaterThan(onPicture(1415, morogh.cx!, morogh.cy!)!.py);
    expect(onPicture(4242, 0.5, 0.5)).toBeNull();
    expect(place(null, 0.5, 0.5)).toEqual({ continentId: null, cx: null, cy: null });
  });

  it("labels every zone of a continent inside its picture, in the app language", () => {
    const labels = zoneLabels(1415, "fr");
    expect(labels.find((l) => l.id === 1429)?.name).toBe("Forêt d'Elwynn");
    for (const l of [...labels, ...zoneLabels(1414, "en")]) {
      expect(l.px).toBeGreaterThan(0); expect(l.px).toBeLessThan(1); expect(l.py).toBeGreaterThan(0); expect(l.py).toBeLessThan(1);
    }
    expect(zoneLabels(4242, "en")).toEqual([]);
  });

  it("formats times, attackers, heat and class colours", () => {
    const now = Date.parse("2026-11-07T12:00:00Z");
    expect(timeAgo("2026-11-07T11:58:00Z", now, "en")).toBe("2 min ago");
    expect(timeAgo("2026-11-07T09:00:00Z", now, "fr")).toBe("il y a 3 h");
    expect(timeAgo("2026-11-04T12:00:00Z", now, "en")).toBe("3 d ago");
    expect(attackersLine(parseGuildMap(body).calls[0]!)).toBe("Thug (60 Rogue)");
    expect(heatLevel(4, 16)).toBe(0.5);
    expect(heatLevel(0, 16)).toBe(0);
    expect(classColor("Death Knight")).toBe("#c41e3a");
    expect(classColor(null)).toBe("#d5ad57");
  });

  it("has a sample map that parses like a real answer", () => {
    const sample = sampleGuildMap(Date.parse("2026-11-07T12:00:00Z"));
    expect(parseGuildMap(JSON.parse(JSON.stringify(sample)))).toEqual(sample);
  });
});

describe("gank log and enemy list", () => {
  it("reads both when the bot sends them and leaves them empty when an older bot doesn't", () => {
    expect(parseGuildMap(body).gankLog).toEqual([]);
    expect(parseGuildMap(body).enemies).toEqual([]);
    const map = parseGuildMap({ ...body,
      gankLog: [
        { character: "Bo", zone: "Duskwood", attackers: ["Thug", "Slyfox", "Gank", "Fourth"], calledAt: "2026-11-07T11:58:00.000Z", cleared: false, listed: ["thug"] },
        { character: "", zone: "x", attackers: [], calledAt: "bad" }
      ],
      enemies: [{ name: "Thug", note: "camps the road" }, { name: "" }, "bad"] });
    expect(map.gankLog).toHaveLength(1);
    expect(map.gankLog[0]!.attackers).toEqual(["Thug", "Slyfox", "Gank"]);
    expect(map.enemies).toEqual([{ name: "Thug", note: "camps the road" }]);
    expect(gankAttackers(map.gankLog[0]!, "no name")).toBe("🎯 Thug, Slyfox, Gank");
    expect(gankAttackers({ ...map.gankLog[0]!, attackers: [] }, "no name")).toBe("no name");
    expect(map.gankLog[0]!.kind).toBe("call");
  });
  it("reads a death line with its killer (bot 10.1, E5)", () => {
    const map = parseGuildMap({ ...body, gankLog: [{ kind: "death", character: "Bo", zone: "Duskwood", attackers: ["Stabby"], calledAt: "2026-11-07T11:58:00.000Z", listed: [] }] });
    expect(map.gankLog[0]).toMatchObject({ kind: "death", attackers: ["Stabby"], cleared: false });
  });
  it("the sample shows both", () => {
    expect(sampleGuildMap().gankLog.length).toBeGreaterThan(0);
    expect(sampleGuildMap().enemies.length).toBeGreaterThan(0);
  });
});

describe("guild map requests", () => {
  it("asks for this guild with the companion credential and posts the sharing switch", async () => {
    const fetchMock = vi.fn(async (_url: URL, init?: RequestInit) => new Response(JSON.stringify(init?.method === "POST" ? { ok: true, share: false, deleted: 3, map: { ...body, sharing: false } } : body), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const client = new GuildedClient("https://guilded.kcaron.top", "c".repeat(40));
    expect((await client.guildMap("123456")).mates).toHaveLength(3);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("https://guilded.kcaron.top/api/v1/companion/guild-map?guild=123456");
    expect((init?.headers as Record<string, string>)["x-companion-credential"]).toBe("c".repeat(40));
    expect((await client.setMapSharing("123456", false)).sharing).toBe(false);
    expect(JSON.parse(String(fetchMock.mock.calls[1]![1]?.body))).toEqual({ guildDiscordId: "123456", share: false });
  });
});
