import { describe, expect, it, vi } from "vitest";
const bag = vi.hoisted(() => new Map<string, string>());
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => bag.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => { bag.set(key, value); },
  deleteItemAsync: async (key: string) => { bag.delete(key); }
}));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async (k: string) => bag.get(k) ?? null, setItem: async (k: string, v: string) => { bag.set(k, v); }, removeItem: async (k: string) => { bag.delete(k); } } }));
vi.mock("../game/playGames", () => ({ playGamesAvailable: () => false, playGamesRecallSession: async () => null }));
import { ensureCampaignContent } from "../campaign/content";
import { CoopLink } from "../coop/relay";
import { parseRecovery, phoneIdentity, recoveryCode } from "./identity";
import { matchFights } from "./match";
ensureCampaignContent();

describe("Trash Pull online on the phone", () => {
  it("round trips a recovery code", () => {
    const id = "0123456789abcdef", key = "ab".repeat(24);
    const code = recoveryCode(id, key);
    expect(code).toMatch(/^[0-9A-F]{4}(-[0-9A-F]{4}){15}$/);
    expect(parseRecovery(code.toLowerCase().replace(/-/g, " "))).toEqual({ id, key });
    expect(parseRecovery("1234")).toBeNull();
  });

  it("queues for dungeons near the hero's level, closest first, never too high", () => {
    const fights = matchFights(30, false);
    expect(fights.length).toBeGreaterThan(0);
    expect(fights.every((f) => f.level <= 35)).toBe(true);
    expect(Math.abs(fights[0]!.level - 30)).toBeLessThanOrEqual(Math.abs(fights[fights.length - 1]!.level - 30));
    expect(matchFights(1, false)).toEqual([]);
    expect(matchFights(60, true).every((f) => f.raid)).toBe(true);
    expect(matchFights(20, true)).toEqual([]);
  });

  it("signs in with a new guest account, keeps its key, and follows friends' status", async () => {
    bag.clear();
    const sent: Record<string, unknown>[] = [];
    let sock!: { onopen: ((e: unknown) => void) | null; onmessage: ((e: { data: unknown }) => void) | null; onclose: ((e: unknown) => void) | null; onerror: ((e: unknown) => void) | null };
    const open = () => {
      sock = { onopen: null, onmessage: null, onclose: null, onerror: null };
      return Object.assign(sock, { send: (t: string) => sent.push(JSON.parse(t) as Record<string, unknown>), close: () => {}, readyState: 1 }) as never;
    };
    const link = new CoopLink("ws://x", open, phoneIdentity);
    sock.onopen!({});
    await new Promise((r) => setTimeout(r, 0));
    expect(sent[0]).toMatchObject({ t: "hello" });
    expect(sent[0]!["id"]).toBeUndefined();
    const say = (m: unknown) => sock.onmessage!({ data: JSON.stringify(m) });
    say({ t: "me", id: "0123456789abcdef", name: "Ana", tag: "1234", code: "ABCDEF", hidden: false, key: "k".repeat(48) });
    await new Promise((r) => setTimeout(r, 0));
    expect(await phoneIdentity.load()).toEqual({ id: "0123456789abcdef", key: "k".repeat(48) });
    say({ t: "friends", list: [{ id: "f1", name: "Bo", tag: "9", state: "friend", st: "on" }], played: [] });
    say({ t: "pres", id: "f1", st: "lobby", fight: "brightvale-9", seats: 2, room: "QWERT" });
    expect(link.friends[0]).toMatchObject({ name: "Bo", st: "lobby", room: "QWERT" });
    say({ t: "pres", id: "f1", st: "off", at: 5 });
    expect(link.friends[0]!.room).toBeUndefined();
    // a second connection signs in with the stored key
    sent.length = 0;
    sock.onclose!({});
    link.wake();
    await new Promise((r) => setTimeout(r, 600));
    sock.onopen!({});
    await new Promise((r) => setTimeout(r, 0));
    expect(sent[0]).toMatchObject({ t: "hello", id: "0123456789abcdef", key: "k".repeat(48) });
    link.close();
  });
});
