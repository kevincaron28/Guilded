import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
import { newAccount, parseAccount } from "../campaign/account";
import { PRODUCTS, ownsPaid, shopOpen, shopProduct } from "../ads/shopStore";
import type { BillingStore, Memory, StorePurchase } from "../ads/oneTime";
import { HERO_LOOK } from "../play/looks";
import { SHOP_ATLAS } from "../play/atlas-shop";
import { buyWithEmbers, dressHero, frameDef, ownsShopItem, shownOutfit, shownTitle, titleName, wearShopItem, wearsShopItem } from "./cosmetics";
import { BUNDLE, FOR_EMBERS, PAID, SHOP, setTrial, shopItem } from "./shop";

const owning = (...ids: string[]): BillingStore => ({ async price() { return "CA$3.99"; }, async purchases(): Promise<StorePurchase[]> { return ids.map((productId) => ({ productId, state: "purchased" })); }, async buy() { return "cancelled"; }, async restore() {} });
const phone = (): Memory => ({ async read() { return false; }, async save() {} });
const sell = async (...ids: string[]) => { for (const p of PRODUCTS.values()) await p.start(owning(...ids), phone()); };
const set = shopItem("bandit_king")!, wings = shopItem("ghostbone")!, pet = shopItem("scraps")!;
afterEach(() => { for (const p of PRODUCTS.values()) p.resetForTest(); setTrial(null); dressHero(null); });

describe("The shop", () => {
  it("has both languages, one way to pay for each piece, and its pictures", () => {
    for (const i of SHOP) {
      expect(i.name.en && i.name.fr && i.text.en && i.text.fr, i.id).toBeTruthy();
      expect(!!i.product, i.id).toBe(!i.embers);
      expect(!!i.hero, i.id).toBe(i.kind === "set");
      if (i.kind === "title") expect(titleName("fr", i.id)).toBe(i.name.fr);
      if (i.kind === "frame") expect(frameDef(i.id)?.name).toEqual(i.name);
      if (i.product) expect(existsSync(join(__dirname, `../../assets/game/shop/${i.id}.webp`)), i.id).toBe(true);
      if (i.kind === "set") for (const side of ["r", "l"]) for (const f of ["0", "1", "2", "3", "a"]) expect(SHOP_ATLAS[`shop:${i.id}:${side}${f}`], i.id).toBeDefined();
    }
    expect(new Set([...PAID.map((i) => i.product), BUNDLE.product]).size).toBe(PAID.length + 1);
    // embers are never for sale, and nothing sold is anything but a look
    expect(PAID.every((i) => ["set", "back", "pet", "finish"].includes(i.kind))).toBe(true);
  });

  it("stays shut until Google Play sells something", async () => {
    expect(shopOpen()).toBe(false);
    await shopProduct(set.product!).start({ ...owning(), async price() { return null; } }, phone());
    expect(shopOpen()).toBe(false);
    await sell();
    expect(shopOpen()).toBe(true);
  });

  it("dresses only the piece's own hero, and only while Google Play says it is owned", async () => {
    const a = newAccount();
    expect(wearShopItem(a, set)).toBe(false);
    await sell(set.product!, pet.product!);
    expect([wearShopItem(a, set), wearShopItem(a, pet), wearShopItem(a, wings)]).toEqual([true, true, false]);
    expect(shownOutfit(a, "rogue")).toEqual({ set: "bandit_king", pet: "scraps" });
    expect(shownOutfit(a, "mage")).toEqual({ pet: "scraps" });
    // the choice is kept in the save, the ownership is not: a copied save or a refund shows nothing
    const copy = parseAccount(JSON.stringify(a));
    expect(shownOutfit(copy, "rogue")).toEqual({ set: "bandit_king", pet: "scraps" });
    await sell();
    expect(shownOutfit(copy, "rogue")).toEqual({});
  });

  it("counts the collection as every piece of it", async () => {
    await sell(BUNDLE.product);
    expect(PAID.every((i) => ownsPaid(i.id))).toBe(true);
  });

  it("lets a piece be tried in one fight, then gives the hero its own clothes back", () => {
    const a = newAccount();
    setTrial(set);
    dressHero(a);
    expect(HERO_LOOK.wear?.("rogue")).toEqual({ set: "bandit_king" });
    expect(HERO_LOOK.wear?.("mage")).toEqual({});
    dressHero(a);
    expect(HERO_LOOK.wear?.("rogue")).toEqual({});
  });

  it("sells titles and frames for embers, once", () => {
    const a = newAccount(), title = FOR_EMBERS.find((i) => i.kind === "title")!;
    a.embers = title.embers! - 1;
    expect(buyWithEmbers(a, title.id)).toBe(false);
    a.embers = title.embers! + 5;
    expect(buyWithEmbers(a, title.id)).toBe(true);
    expect([a.embers, shownTitle(a), ownsShopItem(a, title)]).toEqual([5, title.id, true]);
    a.embers = 9999;
    expect([buyWithEmbers(a, title.id), buyWithEmbers(a, set.id)]).toEqual([false, false]);
    expect(wearShopItem(a, title)).toBe(true);
    expect(wearsShopItem(a, title)).toBe(false);
  });

  it("drops what it does not know from a save", () => {
    const raw = { ...newAccount(), cosmetics: { titles: [], frames: [], looks: [], shop: { sets: { mage: "bandit_king", rogue: "nope" }, back: "scraps", pet: 4, tried: { ghostbone: "2027-02-03", nope: "x" } } } };
    expect(parseAccount(JSON.stringify(raw)).cosmetics?.shop).toEqual({ tried: { ghostbone: "2027-02-03" } });
  });
});
