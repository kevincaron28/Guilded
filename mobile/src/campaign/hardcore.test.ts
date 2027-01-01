import { beforeEach, describe, expect, it, vi } from "vitest";
const bag = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async (k: string) => bag.get(k) ?? null, setItem: async (k: string, v: string) => { bag.set(k, v); }, removeItem: async (k: string) => { bag.delete(k); } } }));
import AsyncStorage from "@react-native-async-storage/async-storage";
import { previewUnlocks, unlocked } from "../game/unlocks";
import { restore, snapshot } from "../online/cloud";
import { newAccount } from "./account";
import { ZONES, ensureCampaignContent } from "./content";
import { FALLEN_KEPT, bestStage, bury, hcw, settleHardcore } from "./hardcore";
import { heroSave, newSave, parseSave, type CampaignSave } from "./progress";
import { SET_KEYS, readCampaign, showSet, shownSet, writeCampaign } from "./save";

ensureCampaignContent();
const stage = (n: number) => ZONES[0]!.stages[n]!.id;
const hardcore = (): CampaignSave => { const s: CampaignSave = { ...newSave(), hc: true }; heroSave(s, "mage"); return s; };

describe("Hardcore heroes", () => {
  beforeEach(async () => { bag.clear(); previewUnlocks(true); for (const k of [...Object.values(SET_KEYS), "trashpull.campaign.set.v1"]) await AsyncStorage.removeItem(k); });

  it("ends a hero on a lost fight, with its level and how far it came, and leaves the usual heroes alone", () => {
    const s = hardcore(), a = newAccount();
    Object.assign(heroSave(s, "mage"), { level: 9, stars: { [stage(0)]: 3, [stage(1)]: 1 } });
    expect(settleHardcore(s, "mage", a, true, stage(1), "2027-04-07")).toBe(false);
    expect(settleHardcore(s, "mage", a, false, stage(2), "2027-04-08")).toBe(true);
    expect(s.heroes.mage).toBeTruthy(); // still there for the result screen
    expect(bury(s)).toBe(true);
    expect(s.heroes.mage).toBeUndefined();
    expect(s.fallen).toEqual([{ hero: "mage", level: 9, best: stage(1), stage: stage(2), day: "2027-04-08" }]);
    expect(bury(s)).toBe(false);
    const usual = newSave(); heroSave(usual, "mage");
    expect(settleHardcore(usual, "mage", a, false, stage(0), "2027-04-08")).toBe(false);
    expect(usual.heroes.mage!.fell).toBeUndefined();
  });

  it("can't be dodged by closing the game on the result", async () => {
    const s = hardcore();
    settleHardcore(s, "mage", newAccount(), false, stage(0), "2027-04-08");
    await writeCampaign(s);
    const back = await readCampaign("hardcore");
    expect(back.heroes.mage).toBeUndefined();
    expect(back.fallen).toHaveLength(1);
  });

  it("keeps the two sets apart, each with its own bag and gold", async () => {
    const usual = newSave(); usual.gold = 500; heroSave(usual, "warrior").level = 30;
    await writeCampaign(usual); await writeCampaign({ ...hardcore(), gold: 7 });
    expect(await shownSet()).toBe("main");
    expect((await readCampaign()).gold).toBe(500);
    await showSet("hardcore");
    expect(await readCampaign()).toMatchObject({ gold: 7, hc: true });
    expect((await readCampaign("main")).heroes.warrior!.level).toBe(30);
  });

  it("opens with Season 2: before it, the usual heroes show whatever was chosen", async () => {
    await showSet("hardcore"); previewUnlocks(false);
    expect([unlocked("hardcore", "2027-04-05"), unlocked("hardcore", "2027-04-06")]).toEqual([false, true]);
    if (!unlocked("hardcore")) expect(await shownSet()).toBe("main");
  });

  it("goes to the cloud and back with the usual heroes", async () => {
    await writeCampaign(newSave()); await writeCampaign({ ...hardcore(), gold: 7 });
    const data = (await snapshot())!;
    await AsyncStorage.removeItem(SET_KEYS.hardcore);
    expect(await restore(data)).toBe(true);
    expect((await readCampaign("hardcore")).gold).toBe(7);
  });

  it("gives its titles to the living, and reads a damaged list safely", () => {
    const s = hardcore(), a = newAccount();
    heroSave(s, "mage").level = 20;
    settleHardcore(s, "mage", a, true, stage(0), "2027-04-08");
    expect(a.cosmetics?.titles).toEqual(["one_life"]);
    heroSave(s, "mage").level = 60;
    settleHardcore(s, "mage", a, true, stage(0), "2027-04-08");
    expect(a.cosmetics?.titles).toEqual(["one_life", "deathless"]);
    const many = Array.from({ length: 40 }, () => ({ hero: "mage", level: 3, best: null, stage: stage(0), day: "2027-04-08" }));
    expect(parseSave(JSON.stringify({ ...hardcore(), fallen: [null, { hero: "nobody" }, ...many] })).fallen).toHaveLength(FALLEN_KEPT);
    expect(parseSave(JSON.stringify(newSave())).fallen).toBeUndefined();
    expect(bestStage({ stars: {} })).toBeNull();
    expect(hcw("fr", "fellAt", { n: 9 })).toContain("Niveau 9");
  });
});
