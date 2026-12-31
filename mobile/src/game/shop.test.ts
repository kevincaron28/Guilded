import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
import { newAccount, parseAccount, seatAccountOf, type Account } from "../campaign/account";
import { FINISH_MOVES, HERO_LOOK, PET_MOVES, PULL_LOOKS, TRAIL_LOOKS, pullLookOf } from "../play/looks";
import { SET_IDS, SHOP_ATLAS } from "../play/atlas-shop";
import { supporterPack } from "../ads/supporterPack";
import { buyWithEmbers, buyWithShinies, chooseCosmetic, dressHero, frameDef, needsFirst, ownsShopItem, shownFrame, shownOutfit, shownPull, shownTitle, titleName, wearShopItem, wearsShopItem } from "./cosmetics";
import { FOR_EMBERS, FOR_SHINIES, LOOKS, SHOP, colorsOf, lookOf, seatWear, setTrial, shopItem } from "./shop";
import { SALE_OPEN, SHOP_OPEN } from "./shopOpen";
import { openWallet, shinies } from "./shinies";

const rich = (n = 100_000): Account => { const a = newAccount(); openWallet(a); a.shiny!.earned = n; return a; };
const set = shopItem("bandit_king")!, color = shopItem("red_panda")!, wings = shopItem("ghostbone")!, pet = shopItem("scraps")!;
beforeEach(() => supporterPack.resetForTest());
afterEach(() => { setTrial(null); dressHero(null); });

describe("The shop", () => {
  it("has both languages, one way to pay for each piece, and its pictures", () => {
    expect(new Set(SHOP.map((i) => i.id)).size).toBe(SHOP.length);
    for (const i of SHOP) {
      expect(i.name.en && i.name.fr && i.text.en && i.text.fr, i.id).toBeTruthy();
      expect(!!i.shinies, i.id).toBe(!i.embers);
      expect(!!i.hero, i.id).toBe(i.kind === "set");
      if (i.kind === "title") expect(titleName("fr", i.id)).toBe(i.name.fr);
      else if (i.kind === "frame") {
        expect(frameDef(i.id)?.name).toEqual(i.name);
        if (frameDef(i.id)?.mark) expect(existsSync(join(__dirname, `../../assets/game/shop/mark-${frameDef(i.id)!.mark}.webp`)), i.id).toBe(true);
      } else expect(existsSync(join(__dirname, `../../assets/game/shop/${i.id}.webp`)), i.id).toBe(true);
      if (i.kind === "set") {
        expect(SET_IDS, i.id).toContain(i.id);
        for (const f of [`game/shop/${i.id}-atk`, `play/shop/${i.id}`]) expect(existsSync(join(__dirname, `../../assets/${f}.webp`)), f).toBe(true);
      }
      if (i.kind === "back") expect(SHOP_ATLAS[`shop:${i.id}:0`], i.id).toBeDefined();
      if (i.kind === "pet") for (const cell of ["r0", "r1", "l0", "l1"]) expect(SHOP_ATLAS[`shop:${i.id}:${cell}`], i.id).toBeDefined();
      if (i.kind === "finish") expect(SHOP_ATLAS[`shop:${i.id}`], i.id).toBeDefined();
      const look = i.kind === "trail" ? TRAIL_LOOKS[i.id] : i.kind === "pull" ? PULL_LOOKS[i.id] : null;
      if (i.kind === "trail" || i.kind === "pull") { expect(look, i.id).toBeTruthy(); for (const b of look!.bits) expect(SHOP_ATLAS[`shop:bit:${b}`], b).toBeDefined(); }
      if (i.kind === "pull") expect(SHOP_ATLAS[`shop:sign:${PULL_LOOKS[i.id]!.sign}`], i.id).toBeDefined();
    }
    for (const id of Object.keys(PET_MOVES)) expect(shopItem(id)?.kind, id).toBe("pet");
    for (const id of Object.keys(FINISH_MOVES)) expect(shopItem(id)?.kind, id).toBe("finish");
    expect(FOR_SHINIES).toHaveLength(64);
  });

  it("puts pieces painted for each other together: an outfit first, then at most one of each kind", () => {
    const all = LOOKS.flatMap((l) => l.pieces);
    expect(new Set(all).size).toBe(all.length);
    for (const l of LOOKS) {
      const kinds = l.pieces.map((id) => shopItem(id)!.kind);
      expect([kinds[0], new Set(kinds).size], l.pieces[0]).toEqual(["set", kinds.length]);
    }
    expect(lookOf(color)).toBe(lookOf(set));
  });

  it("is open, and sells no coins yet (shopOpen.ts: each is Kevin's word, and an update)", () => {
    expect([SHOP_OPEN, SALE_OPEN]).toEqual([true, false]);
  });

  it("asks prices a pack can match, with every outfit in two more colours at the same price", () => {
    for (const i of FOR_SHINIES) expect(i.shinies! % 100, i.id).toBe(0);
    const outfits = FOR_SHINIES.filter((i) => i.kind === "set" && !i.of);
    expect(new Set(outfits.map((i) => i.hero)).size).toBe(9);
    for (const o of outfits) { expect(colorsOf(o).length, o.id).toBe(3); expect(colorsOf(o).every((c) => c.hero === o.hero)).toBe(true); expect(o.shinies).toBe(400); }
  });

  it("sells a piece once, for exactly its price, and puts it on", () => {
    const a = rich(set.shinies! - 1);
    expect(buyWithShinies(a, set.id)).toBe(false);
    a.shiny!.earned += 6;
    expect(buyWithShinies(a, set.id)).toBe(true);
    expect([shinies(a), ownsShopItem(a, set), wearsShopItem(a, set)]).toEqual([5, true, true]);
    a.shiny!.earned = 9999;
    expect([buyWithShinies(a, set.id), buyWithShinies(a, FOR_EMBERS[0]!.id), buyWithShinies(a, "nope")]).toEqual([false, false, false]);
    expect(shownOutfit(a, "rogue")).toEqual({ set: "bandit_king" });
    expect(shownOutfit(a, "mage")).toEqual({});
  });

  it("sells a colour only to who has its outfit, and changes the outfit into it", () => {
    const a = rich();
    expect(needsFirst(a, color)).toBe(set);
    expect(buyWithShinies(a, color.id)).toBe(false);
    buyWithShinies(a, set.id);
    expect(buyWithShinies(a, color.id)).toBe(true);
    expect(shownOutfit(a, "rogue")).toEqual({ set: "red_panda" });
    wearShopItem(a, set);
    expect(shownOutfit(a, "rogue")).toEqual({ set: "bandit_king" });
  });

  it("shows only what was got: a save that says it wears more shows nothing of it", () => {
    const a = rich();
    expect([wearShopItem(a, set), buyWithShinies(a, pet.id), wearShopItem(a, wings)]).toEqual([false, true, false]);
    a.cosmetics!.shop!.back = "ghostbone";
    const copy = parseAccount(JSON.stringify(a));
    expect(shownOutfit(copy, "rogue")).toEqual({ pet: "scraps" });
    // a refund never takes a piece back
    copy.shiny!.bought = 0; copy.shiny!.earned = 0;
    expect([shownOutfit(copy, "rogue"), shinies(copy)]).toEqual([{ pet: "scraps" }, -300]);
  });

  it("wears one PULL at a time, the shop's or the supporter pack's", async () => {
    const a = rich();
    await supporterPack.start({ async price() { return null; }, async purchases() { return [{ productId: supporterPack.productId, state: "purchased" }]; }, async buy() { return "cancelled"; }, async restore() {} }, { async read() { return true; }, async save() {} });
    chooseCosmetic(a, "pull", "supporter");
    expect(shownPull(a)?.style).toBe("banner");
    buyWithShinies(a, "pull_blizzard");
    dressHero(a);
    expect([shownPull(a), pullLookOf("mage")]).toEqual([null, PULL_LOOKS["pull_blizzard"]]);
    chooseCosmetic(a, "pull", "supporter");
    dressHero(a);
    expect([shownPull(a)?.style, pullLookOf("mage")]).toEqual(["banner", null]);
  });

  it("lets a piece be tried in one fight, then gives the hero its own clothes back", () => {
    const a = newAccount();
    setTrial(set);
    dressHero(a);
    expect(HERO_LOOK.wear?.("rogue")).toEqual({ set: "bandit_king" });
    expect(HERO_LOOK.wear?.("mage")).toEqual({});
    dressHero(a);
    expect(HERO_LOOK.wear?.("rogue")).toEqual({});
    setTrial(shopItem("trail_snow"));
    dressHero(a);
    expect(HERO_LOOK.wear?.("mage")).toEqual({ trail: "trail_snow" });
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

  it("puts a frame bought with Shinies round the name, and keeps it through a save", () => {
    const a = rich();
    expect(chooseCosmetic(a, "frame", "moth")).toBe(false);
    expect(buyWithShinies(a, "moth")).toBe(true);
    expect(shownFrame(parseAccount(JSON.stringify(a)))?.id).toBe("moth");
  });

  it("drops what it does not know from a save and from a partner's phone", () => {
    const raw = { ...newAccount(), cosmetics: { titles: [], frames: [], looks: [], shop: { sets: { mage: "bandit_king", rogue: "nope" }, back: "scraps", pet: 4, trail: "pull_vigil", tried: { ghostbone: "2027-02-03", nope: "x" } } } };
    expect(parseAccount(JSON.stringify(raw)).cosmetics?.shop).toEqual({ tried: { ghostbone: "2027-02-03" } });
    const seat = seatAccountOf({ hall: {}, renown: 0, wear: { set: "red_panda", trail: "trail_paws", pull: "pull_vigil", back: "scraps" } });
    expect(seatWear(seat.wear, "rogue")).toEqual({ set: "red_panda", trail: "trail_paws", pull: "pull_vigil" });
    expect(seatWear(seat.wear, "mage")).toEqual({ trail: "trail_paws", pull: "pull_vigil" });
  });
});
