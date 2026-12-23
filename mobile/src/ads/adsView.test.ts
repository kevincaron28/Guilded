import { describe, expect, it } from "vitest";
import { ADS_WORDS, adFreeLine } from "./adsView";

describe("ads page", () => {
  const now = 1_000_000_000;
  it("says how long the ad-free day lasts", () => {
    expect(adFreeLine(now + 17.5 * 3600_000, now, "en")).toBe("No ads for 18 more hours");
    expect(adFreeLine(now + 20 * 60_000, now, "en")).toBe("No ads for 1 more hour");
    expect(adFreeLine(now + 2 * 3600_000, now, "fr")).toBe("Aucune pub pendant encore 2 heures");
    expect(adFreeLine(now - 1, now, "en")).toBeNull();
  });
  it("has French for every line", () => {
    for (const words of Object.values(ADS_WORDS)) expect(words.fr.length).toBeGreaterThan(0);
  });
});
