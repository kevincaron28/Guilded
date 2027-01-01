import { beforeEach, describe, expect, it, vi } from "vitest";
const bag = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async (k: string) => bag.get(k) ?? null, setItem: async (k: string, v: string) => { bag.set(k, v); }, removeItem: async (k: string) => { bag.delete(k); } } }));
import AsyncStorage from "@react-native-async-storage/async-storage";
import { newAccount } from "../campaign/account";
import { CoopLink, type RaceView } from "../coop/relay";
import { titleName } from "./cosmetics";
import { handIn, parsePending, raceLeft, raceTitles, readPending, refusalWord, rw, sendPending } from "./race";

const ID = "0123456789abcdef";
/** The game's link on a pretend socket. */
async function phone() {
  const sent: Record<string, unknown>[] = [];
  const sock = { send: (t: string) => { sent.push(JSON.parse(t) as Record<string, unknown>); }, close: () => {}, readyState: 1, onopen: null, onmessage: null, onclose: null, onerror: null } as unknown as { onopen: (e: unknown) => void; onmessage: (e: { data: unknown }) => void };
  const link = new CoopLink("ws://x", () => sock as never);
  sock.onopen({});
  const hear = (m: object) => sock.onmessage({ data: JSON.stringify(m) });
  const last = (t: string) => [...sent].reverse().find((m) => m["t"] === t);
  return { link, hear, last, sent };
}
const me = { t: "me", id: ID, name: "Ana", tag: "1234", code: "ABCDEF", hidden: false };
const week = { week: "2027-02-08", seed: 7, hero: "mage", v: 4, ends: 0, tries: 1, max: 10, best: [], total: 0, place: null, players: 0, rows: [], last: null };

describe("the weekly race on the phone", () => {
  beforeEach(async () => { bag.clear(); await AsyncStorage.removeItem("trashpull.race.pending.v1"); });

  it("knows of no race on an older server, and asks for it only while it is open", async () => {
    const p = await phone();
    p.hear(me); p.link.askRace();
    expect([p.link.raceOpen, p.last("race")]).toEqual([false, undefined]);
    p.hear({ ...me, race: true }); p.link.askRace();
    expect(p.last("race")).toBeTruthy();
    p.hear({ t: "race", ...week });
    expect(p.link.race).toMatchObject({ hero: "mage", tries: 1 });
    p.hear({ t: "race-no", e: "closed" });
    expect([p.link.raceOpen, p.link.race]).toEqual([false, null]);
  });

  it("begins a try with the game's version, or hears why not", async () => {
    const p = await phone();
    expect(await p.link.beginRace(4)).toBeNull();
    p.hear({ ...me, race: true });
    const go = p.link.beginRace(4);
    expect(p.last("race-go")).toEqual({ t: "race-go", v: 4 });
    p.hear({ t: "race-go", id: "a1", week: week.week, seed: 7, hero: "mage" });
    expect(await go).toMatchObject({ id: "a1", seed: 7, hero: "mage" });
    const no = p.link.beginRace(4);
    p.hear({ t: "race-no", e: "tries" });
    expect(await no).toBe("tries");
  });

  it("keeps a finished try until the bot has answered, and sends it only for the player who played it", async () => {
    const off = await phone(), t = { player: ID, id: "a1", log: "4.m.B1.." };
    expect(await handIn(off.link, t)).toBeNull();
    expect(await readPending()).toEqual(t);
    const p = await phone();
    p.hear({ ...me, id: "ffffffffffffffff", race: true });
    await sendPending(p.link);
    expect(p.last("race-run")).toBeUndefined();
    p.hear({ ...me, race: true });
    const sent = sendPending(p.link);
    await vi.waitFor(() => expect(p.last("race-run")).toEqual({ t: "race-run", id: "a1", log: t.log }));
    p.hear({ t: "race-end", id: "a1", score: 900 });
    await sent;
    expect(await readPending()).toBeNull();
    expect(parsePending("{broken")).toBeNull();
  });

  it("gives a finished week's titles once: three tries for one, the first three places for the other", () => {
    const a = newAccount(), last = (place: number, runs: number): RaceView["last"] => ({ week: "2027-02-08", place, players: 40, runs });
    expect([raceTitles(a, null), raceTitles(a, last(1, 2))]).toEqual([null, null]);
    expect(raceTitles(a, last(4, 3))).toBe("crypt_racer");
    expect(raceTitles(a, last(9, 3))).toBeNull();
    expect(raceTitles(a, last(3, 3))).toBe("crypt_champion");
    expect(a.cosmetics?.titles).toEqual(["crypt_racer", "crypt_champion"]);
    expect(titleName("fr", "crypt_champion")).toBe("Champion de la crypte");
  });

  it("says how long is left, and why a try doesn't count, in both languages", () => {
    expect([raceLeft("en", 76 * 3_600_000), raceLeft("fr", 76 * 3_600_000), raceLeft("en", 312 * 60_000), raceLeft("en", -5)]).toEqual(["3 d 4 h", "3 j 4 h", "5 h 12 min", "0 min"]);
    expect([refusalWord("tries"), refusalWord("copy"), refusalWord("version")]).toEqual(["noneLeft", "refused", "version"]);
    expect(rw("fr", "goSub", { n: 7, max: 10 })).toContain("7 sur 10");
  });
});
