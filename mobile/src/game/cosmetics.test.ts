import { describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
import { newAccount, parseAccount, renownToLevel, seatAccountOf } from "../campaign/account";
import { chooseCosmetic, grantCosmetic, parseCosmetics, shownFrame, shownLook, shownTitle, titleChoices, titleName } from "./cosmetics";

describe("Cosmetics", () => {
  it("shows the highest renown title until another is chosen", () => {
    const a = newAccount();
    expect(shownTitle(a)).toBeNull();
    for (let l = 1; l < 11; l++) a.renown += renownToLevel(l);
    expect(shownTitle(a)).toBe("puller");
    expect(titleChoices(a)).toEqual(["trash_panda", "puller"]);
    expect(chooseCosmetic(a, "title", "frostbitten")).toBe(false);
    grantCosmetic(a, "title", "frostbitten");
    expect(chooseCosmetic(a, "title", "frostbitten")).toBe(true);
    expect(shownTitle(a)).toBe("frostbitten");
    expect(chooseCosmetic(a, "title", "trash_panda")).toBe(true);
    expect(shownTitle(a)).toBe("trash_panda");
    expect(chooseCosmetic(a, "title", null)).toBe(true);
    expect(shownTitle(a)).toBe("puller");
  });

  it("picks only owned frames and looks", () => {
    const a = newAccount();
    expect(chooseCosmetic(a, "frame", "rime")).toBe(false);
    grantCosmetic(a, "frame", "rime"); grantCosmetic(a, "frame", "rime"); grantCosmetic(a, "look", "aurora");
    expect(a.cosmetics?.frames).toEqual(["rime"]);
    expect(chooseCosmetic(a, "frame", "rime")).toBe(true);
    expect(chooseCosmetic(a, "look", "aurora")).toBe(true);
    expect(shownFrame(a)?.id).toBe("rime");
    expect(shownLook(a)?.id).toBe("aurora");
  });

  it("names titles in both languages and ignores unknown ones", () => {
    expect(titleName("fr", "frost_monarch")).toBe("Monarque du givre");
    expect(titleName("en", "puller")).toBe("Puller");
    expect(titleName("en", "from_a_newer_phone")).toBeNull();
  });

  it("reads saves safely, and passes the title and frame to party members", () => {
    expect(parseCosmetics(5)).toBeNull();
    expect(parseCosmetics({ titles: ["frostbitten", "made_up", 4], frames: ["rime"], looks: "x", title: "puller", frame: "nope" })).toEqual({ titles: ["frostbitten"], frames: ["rime"], looks: [], title: "puller" });
    const a = newAccount();
    grantCosmetic(a, "frame", "glacier"); chooseCosmetic(a, "frame", "glacier");
    expect(parseAccount(JSON.stringify(a)).cosmetics).toEqual(a.cosmetics);
    expect(seatAccountOf({ hall: {}, renown: 3, title: "frostbitten", frame: "glacier" })).toEqual({ hall: {}, renown: 3, title: "frostbitten", frame: "glacier" });
    expect(seatAccountOf({ hall: {}, renown: 3, title: "<script>", frame: 4 })).toEqual({ hall: {}, renown: 3 });
  });
});
