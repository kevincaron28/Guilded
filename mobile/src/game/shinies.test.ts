import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
import { grantRun, newAccount, parseAccount } from "../campaign/account";
import { bountiesFor } from "../campaign/bounties";
import { ZONES } from "../campaign/content";
import { PACKS, PLAIN_PACK, buyPack, packs, packsOffered, resetPacksForTest, startPacks, type PackPurchase, type PackStore } from "../ads/packs";
import { claimDaily } from "./dailyGifts";
import { finishWeekly } from "./weeklyCrypt";
import { SHINY_PAY, earnShinies, openWallet, parseWallet, shinies, spendShinies, worth } from "./shinies";

const all = { kills: 9000, elites: 99, mods: { twist: "fog" }, shrines: Array.from({ length: 9 }, () => ({ got: true })), feats: [{ level: 9 }] };
const day = "2027-02-03";

describe("Shinies", () => {
  it("pays nothing until the shop has opened", () => {
    const a = newAccount();
    expect(grantRun(a, all, { id: "brightvale-8", level: 9, kind: "zone" }, true, 3, day).shinies).toBe(0);
    expect([earnShinies(a, 5), a.shiny, spendShinies(a, "scraps", 1)]).toEqual([0, undefined, false]);
    expect([openWallet(a), openWallet(a), shinies(a)]).toEqual([true, false, 0]);
  });

  it("pays each bounty once, all three once, and a zone's boss once for good", () => {
    const a = newAccount();
    openWallet(a);
    const zone = { id: "brightvale-8", level: 9, kind: "zone" };
    // two wins finish whatever the day asks but the four-win bounty
    let got = 0;
    for (let i = 0; i < 4; i++) got += grantRun(a, all, zone, true, 3, day).shinies;
    expect(bountiesFor(day, 1).length).toBe(3);
    expect(got).toBe(3 * SHINY_PAY.bounty + SHINY_PAY.allBounties + SHINY_PAY.zone);
    expect(grantRun(a, all, zone, true, 3, day).shinies).toBe(0);
    expect(grantRun(a, all, { ...zone, id: "goldmeadow-8" }, false, 3, day).shinies).toBe(0);
    expect(grantRun(a, all, { ...zone, id: "goldmeadow-8" }, true, 3, day).shinies).toBe(SHINY_PAY.zone);
    expect(shinies(parseAccount(JSON.stringify(a)))).toBe(got + SHINY_PAY.zone);
  });

  it("counts eight zone bosses in the campaign", () => {
    expect(ZONES.flatMap((z) => z.stages).filter((s) => s.kind === "zone").length).toBe(8);
  });

  it("pays the week's first weekly crypt and every seventh sign-in", () => {
    const a = newAccount();
    openWallet(a);
    const rec = { week: "2027-02-01", best: 0, chest: false }, once = finishWeekly(rec, a, 900);
    expect([once.shinies, shinies(once.account), shinies(a)]).toEqual([SHINY_PAY.weekly, SHINY_PAY.weekly, 0]);
    expect(finishWeekly(once.record, once.account, 950).shinies).toBe(0);
    let b = newAccount(), paid: number[] = [];
    openWallet(b);
    for (let d = 1; d <= 14; d++) { const r = claimDaily(b, `2027-02-${String(d).padStart(2, "0")}`); b = r.account; paid = [...paid, r.given!.shinies]; }
    expect(paid.map((n, i) => (n ? i + 1 : 0)).filter(Boolean)).toEqual([7, 14]);
    expect(shinies(b)).toBe(2 * SHINY_PAY.calendarWeek);
  });

  it("reads a broken save as an empty or a smaller wallet", () => {
    expect(parseWallet(null)).toBeNull();
    expect(parseWallet({ earned: -4, bought: "x", got: { scraps: 300, "Bad Id": 5, moth: "y" }, zones: ["a-1", "a-1", 4] })).toEqual({ earned: 0, bought: 0, got: { scraps: 300 }, zones: ["a-1"] });
  });

  it("says what a price is worth the way Google Play writes money", () => {
    expect([100, 200, 300, 400].map((n) => worth("CA$3.99", 400, n))).toEqual(["CA$1.00", "CA$2.00", "CA$2.99", "CA$3.99"]);
    expect(worth("3,99\u00a0$", 400, 300)).toBe("2,99\u00a0$");
    expect(worth("¥600", 400, 100)).toBe("¥150");
    expect(worth("Rp 65.000", 400, 300)).toBe("Rp 48.750");
    expect(worth("free", 400, 300)).toBeNull();
  });
});

describe("Packs of Shinies", () => {
  afterEach(resetPacksForTest);
  const shop = (over: Partial<PackStore> = {}): PackStore & { left: PackPurchase[]; gone: string[] } => {
    const s = { left: [] as PackPurchase[], gone: [] as string[],
      async prices() { return Object.fromEntries(PACKS.map((p) => [p.id, "CA$3.99"])); },
      async buy(id: string) { const token = `t-${id}-${s.gone.length}`; s.left.push({ productId: id, token }); return { result: "done" as const, token }; },
      async waiting() { return [...s.left]; },
      async used(p: PackPurchase) { s.left = s.left.filter((x) => x.token !== p.token); s.gone.push(p.token); }, ...over };
    return s;
  };

  it("has a plain pack, and the extras it says", () => {
    expect(PLAIN_PACK).toMatchObject({ n: 400, extra: 0 });
    expect(PACKS.map((p) => p.n - p.extra)).toEqual([200, 400, 1000, 2000]);
  });

  it("offers nothing until the server can check a purchase", async () => {
    let ready = false;
    const store = shop(), server = { ready: () => ready, claim: async () => true };
    await startPacks(store, server);
    expect([packsOffered(), packs().prices]).toEqual([false, {}]);
    await buyPack("shinies_400");
    expect(store.gone).toEqual([]);
    ready = true;
    await startPacks(store, server);
    expect(packsOffered()).toBe(true);
    await startPacks(null, server);
    await buyPack("shinies_400");
    expect(store.gone).toEqual([]);
  });

  it("uses a purchase up only once the server has it, and hands over what was left behind", async () => {
    let up = false;
    const store = shop(), seen: string[] = [], server = { ready: () => true, claim: async (p: PackPurchase) => { if (up) seen.push(p.token); return up; } };
    await startPacks(store, server);
    await buyPack("shinies_400");
    expect([packs().note, store.left.length, store.gone.length]).toEqual(["later", 1, 0]);
    up = true;
    await startPacks(store, server);
    expect([seen.length, store.left.length, store.gone.length]).toEqual([1, 0, 1]);
    await buyPack("shinies_200");
    expect([packs().note, packs().busy, store.gone.length]).toEqual(["thanks", false, 2]);
  });

  it("says when a payment waits, was cancelled or failed", async () => {
    for (const [result, note] of [["pending", "pending"], ["cancelled", "none"], ["failed", "failed"]] as const) {
      resetPacksForTest();
      await startPacks(shop({ async buy() { return { result }; } }), { ready: () => true, claim: async () => true });
      await buyPack("shinies_200");
      expect(packs().note).toBe(note);
    }
  });
});
