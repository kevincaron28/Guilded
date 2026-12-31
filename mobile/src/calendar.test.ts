import { describe, expect, it } from "vitest";
import { RAID_HOURS, raidCalendarLink } from "./calendar";

describe("add a raid to the calendar", () => {
  it("fills a Google Calendar event with the raid's time, title, core and Discord link", () => {
    const link = raidCalendarLink({ title: "Molten Core", at: "2026-12-10T00:30:00.000Z", core: "Core A", guildName: "Quebec Gold", discordLink: "https://discord.com/events/1/2" }, "en");
    expect(link).not.toBeNull();
    const url = new URL(link!);
    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("text")).toBe("Molten Core (Quebec Gold)");
    expect(RAID_HOURS).toBe(3);
    expect(url.searchParams.get("dates")).toBe("20261210T003000Z/20261210T033000Z");
    expect(url.searchParams.get("details")).toContain("Core: Core A");
    expect(url.searchParams.get("details")).toContain("https://discord.com/events/1/2");
  });
  it("speaks French and leaves out what is missing", () => {
    const url = new URL(raidCalendarLink({ title: "Onyxia", at: "2026-12-12T01:00:00Z", core: null }, "fr")!);
    expect(url.searchParams.get("text")).toBe("Onyxia");
    expect(url.searchParams.get("dates")).toBe("20261212T010000Z/20261212T040000Z");
    expect(url.searchParams.get("details")).toBe("Ajouté depuis l'app Guilded.");
  });
  it("uses the raid's planned end when it has one, also past midnight", () => {
    const dates = (end: string) => new URL(raidCalendarLink({ title: "Onyxia", at: "2026-12-12T01:00:00Z", end, core: null }, "en")!).searchParams.get("dates");
    expect(dates("2026-12-12T05:30:00Z")).toBe("20261212T010000Z/20261212T053000Z");
    // An end that is unreadable or before the start: three hours, as before.
    expect(dates("soon")).toBe("20261212T010000Z/20261212T040000Z");
    expect(dates("2026-12-12T00:00:00Z")).toBe("20261212T010000Z/20261212T040000Z");
  });
  it("gives nothing for a time it cannot read", () => {
    expect(raidCalendarLink({ title: "X", at: "tonight", core: null }, "en")).toBeNull();
  });
});
