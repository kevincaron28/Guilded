import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
import { newAccount, parseAccount } from "../campaign/account";
import { DRAGONFIRE, chooseCosmetic, dressHero, frameChoices, frameDef, lookChoices, lookDef, pullChoices, shownFrame, shownLook, shownTitle, titleChoices, titleName, wearDragonfire } from "../game/cosmetics";
import { sw } from "../game/seasonWords";
import { HERO_LOOK } from "../play/looks";
import type { BillingStore, Memory, StorePurchase } from "./oneTime";
import { SIGNUP_PRODUCT, ownsDragonfire, signupReward, tellDragonfire } from "./signupReward";
import { SUPPORTER_PRODUCT, ownsSupporterPack, supporterPack } from "./supporterPack";

const GIFT: StorePurchase = { productId: SIGNUP_PRODUCT, state: "purchased" };
/** One Google account, as Google Play answers for it on any phone. */
const google = (at: { owned: StorePurchase[]; offline?: boolean }): BillingStore => ({
  async price() { return "CA$3.99"; },
  async purchases() { if (at.offline) throw new Error("offline"); return at.owned; },
  async buy() { throw new Error("never sold"); },
  async restore() {}
});
const phone = (value = false): Memory & { value: boolean } => { const m = { value, async read() { return m.value; }, async save(owned: boolean) { m.value = owned; } }; return m; };
const worn = (a: ReturnType<typeof newAccount>) => [shownTitle(a), shownFrame(a)?.id ?? null, shownLook(a)?.id ?? null];

afterEach(() => { signupReward.resetForTest(); supporterPack.resetForTest(); dressHero(null); });

describe("The sign-up gift", () => {
  it("gives nothing to a player who did not sign up, even while the product is active", async () => {
    await signupReward.start(google({ owned: [] }), phone());
    const a = newAccount();
    expect([titleChoices(a), frameChoices(a), lookChoices(a), pullChoices()]).toEqual([[], [], [], []]);
    for (const kind of ["title", "frame", "look"] as const) expect(chooseCosmetic(a, kind, DRAGONFIRE)).toBe(false);
    wearDragonfire(a);
    expect(worn(a)).toEqual([null, null, null]);
    expect(tellDragonfire(ownsDragonfire(), false)).toBe(false);
  });

  it("is told once and worn whole when Google Play delivered it", async () => {
    await signupReward.start(google({ owned: [GIFT] }), phone());
    expect([tellDragonfire(ownsDragonfire(), null), tellDragonfire(ownsDragonfire(), false), tellDragonfire(ownsDragonfire(), true)]).toEqual([false, true, false]);
    const a = newAccount();
    wearDragonfire(a);
    expect(worn(a)).toEqual([DRAGONFIRE, DRAGONFIRE, DRAGONFIRE]);
    dressHero(a);
    expect([HERO_LOOK.skin, HERO_LOOK.tint]).toEqual(["dragonfire", null]); // its own painted heroes, never a wash of colour
    expect(chooseCosmetic(a, "look", null)).toBe(true);
    expect(worn(a)).toEqual([DRAGONFIRE, DRAGONFIRE, null]);
  });

  it("arrives while the game is open (a promo code, or a slow delivery)", async () => {
    const at: { owned: StorePurchase[] } = { owned: [] };
    await signupReward.start(google(at), phone());
    expect(ownsDragonfire()).toBe(false);
    at.owned = [GIFT];
    await signupReward.refresh();
    expect(ownsDragonfire()).toBe(true);
  });

  it("comes back on a reinstall and on a second phone of the same Google account", async () => {
    const account = { owned: [GIFT] };
    for (let i = 0; i < 2; i++) {
      signupReward.resetForTest();
      const empty = phone(); // nothing kept from before
      await signupReward.start(google(account), empty);
      expect([ownsDragonfire(), empty.value]).toEqual([true, true]);
    }
  });

  it("stays on offline, and leaves with the Google account that has it", async () => {
    const at: { owned: StorePurchase[]; offline?: boolean } = { owned: [GIFT], offline: true }, saved = phone(true);
    await signupReward.start(google(at), saved);
    expect(ownsDragonfire()).toBe(true);
    at.offline = false; at.owned = []; // another Google account on this phone
    await signupReward.refresh();
    expect([ownsDragonfire(), saved.value]).toEqual([false, false]);
  });

  it("is never kept in the save, so a copied or cloud save gives it to nobody", async () => {
    await signupReward.start(google({ owned: [GIFT] }), phone());
    const a = newAccount();
    wearDragonfire(a);
    expect(a.cosmetics).toMatchObject({ titles: [], frames: [], looks: [] });
    const copy = parseAccount(JSON.stringify({ ...a, cosmetics: { ...a.cosmetics, titles: [DRAGONFIRE], frames: [DRAGONFIRE], looks: [DRAGONFIRE] } }));
    signupReward.resetForTest();
    expect(copy.cosmetics).toMatchObject({ titles: [], frames: [], looks: [] });
    expect(worn(copy)).toEqual([null, null, null]);
  });

  it("does not count a pending or an unknown purchase, and is apart from the supporter pack", async () => {
    await signupReward.start(google({ owned: [{ productId: SIGNUP_PRODUCT, state: "pending" }, { productId: SUPPORTER_PRODUCT, state: "purchased" }] }), phone());
    await supporterPack.start(google({ owned: [GIFT] }), phone());
    expect([ownsDragonfire(), ownsSupporterPack()]).toEqual([false, false]);
  });

  it("is never offered for sale: nothing in the game buys it", () => {
    const src = join(dirname(fileURLToPath(import.meta.url)), "..");
    const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !f.includes(".test."));
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter((f) => /signupReward\s*\.\s*(buy|restore)\b/.test(readFileSync(join(src, f), "utf8")))).toEqual([]);
  });

  it("has its words in both languages, and a party member's phone can draw it", () => {
    expect([titleName("en", DRAGONFIRE), titleName("fr", DRAGONFIRE)]).toEqual(["Dragonfire", "Feu de dragon"]);
    expect(frameDef(DRAGONFIRE)?.inner).toBeDefined();
    expect(sw("en", "dragonfireTitle")).toBe("The Dragonfire set is yours");
    expect(sw("fr", "dragonfireTitle")).toBe("L'ensemble Feu de dragon est à toi");
  });
});
