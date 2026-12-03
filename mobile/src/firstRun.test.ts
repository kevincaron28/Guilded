import { beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ bag: new Map<string, string>(), tag: "en_US" }));
vi.mock("react-native", () => ({ Platform: { OS: "android" }, I18nManager: { getConstants: () => ({ localeIdentifier: fixture.tag }) } }));
vi.mock("expo-crypto", () => ({ getRandomBytesAsync: async () => new Uint8Array(32) }));
vi.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => fixture.bag.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => { fixture.bag.set(key, value); },
  deleteItemAsync: async (key: string) => { fixture.bag.delete(key); }
}));

import { BANNER_GAP } from "./ads/policy";
import { langOfTag } from "./phoneLang";
import { offersReminders } from "./reminders";
import { readLang, readReminderOffered, saveLang, saveReminderOffered } from "./storage";

beforeEach(() => { fixture.bag.clear(); fixture.tag = "en_US"; });

describe("first run", () => {
  it("starts in the phone's language until the member chooses one", async () => {
    expect(["fr", "fr_CA", "fr-FR", "FR-ca"].map(langOfTag)).toEqual(["fr", "fr", "fr", "fr"]);
    expect(["en_CA", "de-DE", "fil-PH", "", undefined].map(langOfTag)).toEqual(["en", "en", "en", "en", "en"]);
    fixture.tag = "fr_CA";
    expect(await readLang()).toBe("fr");
    await saveLang("en");
    expect(await readLang()).toBe("en");
  });
  it("offers reminders once, after an I'm in, to a member who gets none", async () => {
    const base = { status: "SIGNED_UP", remindersOn: false, remoteOn: false, preview: false, web: false, offered: false };
    expect(offersReminders(base)).toBe(true);
    expect(offersReminders({ ...base, status: "WAITLISTED" })).toBe(true);
    for (const change of [{ status: "MAYBE" }, { status: "CANCELLED" }, { remindersOn: true }, { remoteOn: true }, { preview: true }, { web: true }, { offered: true }]) {
      expect(offersReminders({ ...base, ...change })).toBe(false);
    }
    expect(await readReminderOffered()).toBe(false);
    await saveReminderOffered();
    expect(await readReminderOffered()).toBe(true);
  });
  it("keeps space between the banner and the tab bar", () => {
    expect(BANNER_GAP).toBeGreaterThanOrEqual(12);
  });
});
