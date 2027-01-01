import { describe, expect, it } from "vitest";
import { CoopRelay, type RelayConn } from "../src/services/coop-relay.js";
import { TrashPullHub, cleanName } from "../src/services/trash-pull-hub.js";
import { MemoryStore } from "../src/services/trash-pull-store.js";

interface Msg {
  t: string; id?: string; key?: string; code?: string; name?: string; e?: string; data?: unknown; list?: unknown; room?: string;
  from?: unknown; check?: number; short?: string; members?: unknown[]; players?: number; st?: string; seats?: number; fight?: string;
}
const save = (level = 20) => ({ level, rules: 2, gear: {}, talents: {} });

function harness() {
  let t = 1_000_000, r = 0;
  const now = () => t;
  const random = () => { r = (r * 9301 + 49297) % 233280; return r / 233280; };
  const store = new MemoryStore();
  const hub = new TrashPullHub(store, { now, random, relay: new CoopRelay({ now, random }), log: () => {} });
  const phone = () => {
    const got: Msg[] = [];
    const conn: RelayConn = { send: (text) => got.push(JSON.parse(text) as Msg), close: () => {} };
    const io = hub.connect(conn);
    const say = async (m: unknown) => { io.message(JSON.stringify(m)); await hub.idle(); };
    const last = (k: string) => [...got].reverse().find((m) => m.t === k);
    return { got, io, say, last, close: () => io.closed() };
  };
  const signUp = async (name: string) => {
    const p = phone();
    await p.say({ t: "hello", name });
    return { ...p, me: p.last("me")! };
  };
  return { hub, store, phone, signUp, advance: async (ms: number) => { t += ms; hub.tick(); await hub.idle(); } };
}

describe("Trash Pull hub: accounts", () => {
  it("makes a guest account with a key and signs back in with it", async () => {
    const h = harness();
    const a = await h.signUp("Lebowski");
    expect(a.me.id).toMatch(/^[a-f0-9]{16}$/);
    expect(a.me.key).toMatch(/^[a-f0-9]{48}$/);
    expect(a.me.code).toMatch(/^[A-Z]{6}$/);
    expect(a.me.name).toBe("Lebowski");
    const b = h.phone();
    await b.say({ t: "hello", id: a.me.id, key: a.me.key });
    expect(b.last("me")!.id).toBe(a.me.id);
    expect(b.last("me")!.key).toBeUndefined();
    const c = h.phone();
    await c.say({ t: "hello", id: a.me.id, key: "0".repeat(48) });
    expect(c.last("err")!.e).toBe("bad-key");
  });

  it("allows one new account per connection and refuses bad names", async () => {
    const h = harness();
    const a = h.phone();
    await a.say({ t: "hello", name: "x" });
    expect(a.last("me")!.name).toBe("Adventurer");
    await a.say({ t: "hello" });
    expect(a.last("err")!.e).toBe("slow-down");
    await a.say({ t: "rename", name: "Admin Bob" });
    expect(a.last("err")!.e).toBe("name");
    await a.say({ t: "rename", name: "Holy Roller" });
    expect(a.last("me")!.name).toBe("Holy Roller");
    expect(cleanName("  Ana  ")).toBe("Ana");
    expect(cleanName("n1gg3r")).toBeNull();
  });

  it("keeps a cloud save and forgets the account on request", async () => {
    const h = harness();
    const a = await h.signUp("Ana");
    await a.say({ t: "save", data: "{\"heroes\":1}" });
    expect(a.last("saved")).toBeTruthy();
    const b = h.phone();
    await b.say({ t: "hello", id: a.me.id, key: a.me.key });
    await b.say({ t: "load" });
    expect(b.last("cloud")!.data).toBe("{\"heroes\":1}");
    await b.say({ t: "forget" });
    expect(a.last("forgotten")).toBeTruthy();
    const c = h.phone();
    await c.say({ t: "hello", id: a.me.id, key: a.me.key });
    expect(c.last("err")!.e).toBe("bad-key");
  });
});

describe("Trash Pull hub: reported names", () => {
  it("takes a name off once two players reported it, and never gives that one back", async () => {
    const h = harness();
    const bad = await h.signUp("Grumblor"), a = await h.signUp("Ana"), b = await h.signUp("Bo");
    await a.say({ t: "report", id: bad.me.id });
    await a.say({ t: "report", id: bad.me.id });
    expect(a.last("reported")!.id).toBe(bad.me.id);
    expect(bad.last("me")!.name).toBe("Grumblor");
    await b.say({ t: "report", id: bad.me.id });
    expect(bad.last("me")!.name).toBe("Adventurer");
    expect(bad.last("renamed")).toBeTruthy();
    await bad.say({ t: "rename", name: "Grumblor" });
    expect(bad.last("err")!.e).toBe("name");
    await bad.say({ t: "rename", name: "Mossy" });
    expect(bad.last("me")!.name).toBe("Mossy");
  });

  it("starts the count again with a new name, and ignores a report of oneself or of nobody", async () => {
    const h = harness();
    const x = await h.signUp("Grumblor"), a = await h.signUp("Ana"), b = await h.signUp("Bo");
    await a.say({ t: "report", id: x.me.id });
    await x.say({ t: "rename", name: "Mossy" });
    await b.say({ t: "report", id: x.me.id });
    expect(x.last("me")!.name).toBe("Mossy");
    await x.say({ t: "report", id: x.me.id });
    await x.say({ t: "report", id: "nobody" });
    expect(x.last("reported")).toBeUndefined();
    await a.say({ t: "forget" });
    expect([...h.store.reportRows.values()].filter((r) => r.fromId === a.me.id)).toEqual([]);
  });
});

describe("Trash Pull hub: friends and presence", () => {
  it("adds a friend by code, both sides see each other online, then in a lobby with its code", async () => {
    const h = harness();
    const a = await h.signUp("Ana"), b = await h.signUp("Bo");
    await a.say({ t: "friend", code: String(b.me.code).toLowerCase() });
    const bList = b.last("friends")!.list as { id: string; state: string }[];
    expect(bList.find((f) => f.id === a.me.id)!.state).toBe("in");
    await b.say({ t: "accept", id: a.me.id });
    const aList = a.last("friends")!.list as { id: string; state: string; st: string }[];
    expect(aList[0]).toMatchObject({ id: b.me.id, state: "friend", st: "on" });
    await b.say({ t: "create", name: "Bo", hero: "mage", save: save(), dungeon: "brightvale-9" });
    await h.advance(3_000);
    expect(a.last("pres")).toMatchObject({ id: b.me.id, st: "lobby", fight: "brightvale-9", seats: 1 });
    expect(String(a.last("pres")!.room)).toMatch(/^[A-Z]{5}$/);
    b.close();
    await h.advance(3_000);
    expect(a.last("pres")).toMatchObject({ id: b.me.id, st: "off" });
  });

  it("hides status when appearing offline, and a block ends the friendship", async () => {
    const h = harness();
    const a = await h.signUp("Ana"), b = await h.signUp("Bo");
    await a.say({ t: "friend", id: b.me.id });
    await b.say({ t: "friend", id: a.me.id });
    await b.say({ t: "hide", on: true });
    await h.advance(3_000);
    expect(a.last("pres")).toMatchObject({ id: b.me.id, st: "off" });
    await b.say({ t: "block", id: a.me.id });
    expect((a.last("friends")!.list as unknown[]).length).toBe(0);
    await a.say({ t: "friend", id: b.me.id });
    expect(a.last("err")!.e).toBe("blocked");
  });

  it("sends an invite to an online friend from a lobby", async () => {
    const h = harness();
    const a = await h.signUp("Ana"), b = await h.signUp("Bo");
    await a.say({ t: "friend", id: b.me.id });
    await b.say({ t: "accept", id: a.me.id });
    await a.say({ t: "invite", id: b.me.id });
    expect(a.last("err")!.e).toBe("no-lobby");
    await a.say({ t: "create", name: "Ana", hero: "warrior", save: save(), dungeon: "brightvale-9" });
    await a.say({ t: "invite", id: b.me.id });
    const inv = b.last("invited")!;
    expect(inv.room).toBe(a.last("room")!.code);
    expect((inv.from as { name: string }).name).toBe("Ana");
  });
});

describe("Trash Pull hub: lobby browser and matchmaking", () => {
  it("lists public lobbies of the same rules only, friends' first", async () => {
    const h = harness();
    const a = await h.signUp("Ana"), b = await h.signUp("Bo"), c = await h.signUp("Cy");
    await c.say({ t: "friend", id: b.me.id });
    await b.say({ t: "accept", id: c.me.id });
    await a.say({ t: "create", name: "Ana", hero: "warrior", save: save(), dungeon: "brightvale-9", public: true });
    await b.say({ t: "create", name: "Bo", hero: "mage", save: save(), dungeon: "brightvale-9" });
    await c.say({ t: "lobbies", rules: 2 });
    expect((c.last("lobbies")!.list as unknown[]).length).toBe(1);
    await b.say({ t: "set", public: true });
    await c.say({ t: "lobbies", rules: 2 });
    const list = c.last("lobbies")!.list as { host: string; friend: boolean }[];
    expect(list.map((l) => l.host)).toEqual(["Bo", "Ana"]);
    expect(list[0]!.friend).toBe(true);
    await c.say({ t: "lobbies", rules: 1 });
    expect((c.last("lobbies")!.list as unknown[]).length).toBe(0);
  });

  it("forms a 1-1-3 party, runs a ready check and starts when all are ready", async () => {
    const h = harness();
    const heroes = ["warrior", "priest", "mage", "rogue", "hunter"];
    const phones = heroes.map(() => h.phone());
    for (const [i, p] of phones.entries()) await p.say({ t: "queue", hero: heroes[i], save: save(20 + i), rules: 2, fights: [{ id: "brightvale-9", level: 20 }] });
    expect(phones[0]!.last("queued")).toMatchObject({ players: 1 });
    await h.advance(3_000);
    const rooms = phones.map((p) => p.last("matched")?.room);
    expect(new Set(rooms).size).toBe(1);
    expect(phones[4]!.last("room")!.check).toBeGreaterThan(0);
    for (const p of phones) await p.say({ t: "ready" });
    await h.advance(66);
    expect(phones.every((p) => p.last("start"))).toBe(true);
  });

  it("does not match two tanks early, relaxes after a minute, and seats out a missed ready check", async () => {
    const h = harness();
    const a = h.phone(), b = h.phone(), c = h.phone();
    for (const [p, hero] of [[a, "warrior"], [b, "paladin"], [c, "mage"]] as const) await p.say({ t: "queue", hero, save: save(), rules: 2, fights: [{ id: "brightvale-9", level: 20 }] });
    await h.advance(3_000);
    expect(a.last("matched")).toBeUndefined();
    expect(a.last("queued")!.short).toBe("healer");
    await h.advance(60_000);
    expect(a.last("matched")).toBeTruthy();
    await a.say({ t: "ready" });
    await b.say({ t: "ready" });
    await h.advance(21_000);
    expect(c.last("err")!.e).toBe("missed-check");
    // the ready heroes keep the room as an open public lobby the matchmaker can fill
    expect((a.last("room")!.members as unknown[]).length).toBe(2);
    const d = h.phone();
    await d.say({ t: "lobbies", rules: 2 });
    expect((d.last("lobbies")!.list as unknown[]).length).toBe(1);
  });

  it("backfills a free seat in a public lobby before making a new party", async () => {
    const h = harness();
    const host = h.phone();
    await host.say({ t: "create", name: "Ana", hero: "warrior", save: save(), dungeon: "brightvale-9", public: true });
    const q = h.phone();
    await q.say({ t: "queue", hero: "priest", save: save(22), rules: 2, fights: [{ id: "brightvale-9", level: 20 }] });
    await h.advance(3_000);
    expect(q.last("matched")!.room).toBe(host.last("room")!.code);
    expect((host.last("room")!.members as unknown[]).length).toBe(2);
  });

  it("drops a ticket when the phone disconnects and refuses fights far over the hero's level", async () => {
    const h = harness();
    const a = h.phone();
    await a.say({ t: "queue", hero: "mage", save: save(10), rules: 2, fights: [{ id: "emberpeak-1", level: 50 }] });
    expect(a.last("err")!.e).toBe("no-fight");
    await a.say({ t: "queue", hero: "mage", save: save(10), rules: 2, fights: [{ id: "brightvale-9", level: 12 }] });
    a.close();
    const b = h.phone();
    await b.say({ t: "queue", hero: "mage", save: save(10), rules: 2, fights: [{ id: "brightvale-9", level: 12 }] });
    expect(b.last("queued")!.players).toBe(1);
  });
});
