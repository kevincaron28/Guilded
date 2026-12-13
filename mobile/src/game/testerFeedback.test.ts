import { describe, expect, it, vi } from "vitest";

// Trash Pull, Testers Community report of 13 December 2026: rate, share and Back on the home screen.
const openURL = vi.fn<(url: string) => Promise<void>>(() => Promise.resolve());
const share = vi.fn(() => Promise.resolve());
vi.mock("react-native", () => ({
  BackHandler: { addEventListener: vi.fn() },
  Platform: { OS: "android" }, Linking: { openURL: (url: string) => openURL(url) }, Share: { share: (x: unknown) => share(x) }
}));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn() } }));

import { openRating, shareApp, shareMessage } from "../review";
import { TRASH_PULL_MARKET_URL, TRASH_PULL_PLAY_URL, PLAY_MARKET_URL } from "../links";
import { g } from "./words";

describe("Trash Pull rate and share", () => {
  it("rates the game's own Play listing, and Guilded's by default", async () => {
    openURL.mockClear();
    await openRating("game");
    expect(openURL).toHaveBeenCalledWith(TRASH_PULL_MARKET_URL);
    openURL.mockClear();
    await openRating();
    expect(openURL).toHaveBeenCalledWith(PLAY_MARKET_URL);
  });
  it("falls back to the web listing when the Play Store app is missing", async () => {
    openURL.mockClear();
    openURL.mockImplementationOnce(() => Promise.reject(new Error("no market")));
    await openRating("game");
    expect(openURL).toHaveBeenLastCalledWith(TRASH_PULL_PLAY_URL);
  });
  it("shares the game's link in both languages", async () => {
    for (const lang of ["en", "fr"] as const) {
      const m = shareMessage("game", lang);
      expect(m.title).toBe("Trash Pull");
      expect(m.url).toBe(TRASH_PULL_PLAY_URL);
      expect(m.message).toContain(TRASH_PULL_PLAY_URL);
    }
    expect(shareMessage("guilded", "en").message).not.toContain("trashpull");
    await shareApp("fr", "game");
    expect(share).toHaveBeenCalledWith(shareMessage("game", "fr"));
  });
  it("has the new menu words in English and French", () => {
    for (const key of ["support", "rate", "rateSub", "share", "pressBackAgain"] as const) {
      expect(g("en", key)).toBeTruthy();
      expect(g("fr", key)).toBeTruthy();
      expect(g("fr", key)).not.toBe(g("en", key));
    }
  });
});
