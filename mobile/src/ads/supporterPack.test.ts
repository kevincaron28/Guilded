import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
import { newAccount, parseAccount } from "../campaign/account";
import { SUPPORTER, chooseCosmetic, crownChoices, dressHero, frameChoices, frameDef, pullChoices, shownCrown, shownFrame, shownOutfit, shownPull, shownTitle, titleChoices, titleName, wearSupporter, wearsSupporter } from "../game/cosmetics";
import { sw } from "../game/seasonWords";
import { HERO_LOOK } from "../play/looks";
import type { BillingStore, Memory, StorePurchase } from "./oneTime";
import { REMOVE_ADS_PRODUCT, removeAdsState, resetRemoveAdsForTest, startRemoveAds } from "./removeAds";
import { SUPPORTER_PRODUCT, ownsSupporterPack, supporterPack } from "./supporterPack";

const PAID: StorePurchase = { productId: SUPPORTER_PRODUCT, state: "purchased" };
/** Google Play with these purchases; `owned` can change between two questions. */
const play = (at: { owned: StorePurchase[]; price?: string | null; offline?: boolean }): BillingStore => ({
  async price() { if (at.offline) throw new Error("offline"); return at.price === undefined ? "CA$4.99" : at.price; },
  async purchases() { if (at.offline) throw new Error("offline"); return at.owned; },
  async buy() { at.owned = [PAID]; return "done"; },
  async restore() {}
});
const phone = (value = false): Memory & { value: boolean } => { const m = { value, async read() { return m.value; }, async save(owned: boolean) { m.value = owned; } }; return m; };

afterEach(() => { supporterPack.resetForTest(); resetRemoveAdsForTest(); dressHero(null); });

describe("The War Banner pack", () => {
  it("gives nothing and offers nothing until Google Play sells it", async () => {
    await supporterPack.start(play({ owned: [], price: null }), phone());
    expect(supporterPack.state()).toMatchObject({ owned: false, price: null });
    const a = newAccount();
    expect([titleChoices(a), frameChoices(a), pullChoices(), crownChoices()]).toEqual([[], [], [], []]);
    for (const kind of ["title", "frame", "pull", "crown"] as const) expect(chooseCosmetic(a, kind, SUPPORTER)).toBe(false);
    wearSupporter(a);
    expect(wearsSupporter(a)).toBe(false);
  });

  it("is worn whole after the purchase, and dresses the next fight", async () => {
    const saved = phone();
    await supporterPack.start(play({ owned: [] }), saved);
    expect(supporterPack.state().price).toBe("CA$4.99");
    await supporterPack.buy();
    expect(ownsSupporterPack()).toBe(true);
    expect(saved.value).toBe(true);
    const a = newAccount();
    wearSupporter(a);
    expect(wearsSupporter(a)).toBe(true);
    expect([shownTitle(a), shownFrame(a)?.id, shownPull(a)?.style]).toEqual([SUPPORTER, SUPPORTER, "banner"]);
    dressHero(a);
    expect(HERO_LOOK.pull).toBe("banner");
    expect([shownCrown(a)?.id, HERO_LOOK.wear?.("mage"), shownOutfit(a, "rogue")]).toEqual([SUPPORTER, { crown: SUPPORTER }, { crown: SUPPORTER }]);
    expect(chooseCosmetic(a, "pull", null)).toBe(true);
    dressHero(a);
    expect(HERO_LOOK.pull).toBeNull();
  });

  it("is never kept in the save, so a refund takes it back and a copied save gives nothing", async () => {
    const at = { owned: [PAID] }, saved = phone();
    await supporterPack.start(play(at), saved);
    const a = newAccount();
    wearSupporter(a);
    expect(a.cosmetics).toMatchObject({ titles: [], frames: [], looks: [] });
    const copy = parseAccount(JSON.stringify({ ...a, cosmetics: { ...a.cosmetics, titles: [SUPPORTER], frames: [SUPPORTER] } }));
    expect(copy.cosmetics).toEqual(a.cosmetics); // the choice survives the save, the lists never hold it
    at.owned = [];
    await supporterPack.refresh();
    expect(saved.value).toBe(false);
    for (const who of [a, copy]) expect([shownTitle(who), shownFrame(who), shownPull(who), shownCrown(who), shownOutfit(who, "mage")]).toEqual([null, null, null, null, {}]);
  });

  it("stays on for an owner without a network", async () => {
    await supporterPack.start(play({ owned: [], offline: true }), phone(true));
    expect(ownsSupporterPack()).toBe(true);
  });

  it("is apart from Remove ads: owning one never gives the other", async () => {
    await supporterPack.start(play({ owned: [{ productId: REMOVE_ADS_PRODUCT, state: "purchased" }] }), phone());
    await startRemoveAds(play({ owned: [PAID] }), phone());
    expect([ownsSupporterPack(), removeAdsState().owned]).toEqual([false, false]);
  });

  it("has its words in both languages, and a party member's phone can draw it", () => {
    expect([titleName("en", SUPPORTER), titleName("fr", SUPPORTER)]).toEqual(["Banner Lord", "Porte-étendard"]);
    expect(frameDef(SUPPORTER)?.painted).toBe("banner");
    expect(sw("en", "packBuy", { price: "CA$4.99" })).toBe("Get the pack · CA$4.99");
    expect(sw("fr", "packBuy", { price: "4,99 $" })).toBe("Obtenir le pack · 4,99 $");
    expect(sw("en", "packFair")).toContain("nothing here makes you stronger");
  });
});
