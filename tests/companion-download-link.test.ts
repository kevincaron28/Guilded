import { describe, expect, it } from "vitest";
import { COMPANION_DOWNLOAD_URL, COMPANION_STORE_URL, companionDownloadLine } from "../src/services/companion-download.js";
import { guideLinkRow } from "../src/services/install-post.js";
import { welcomeSteps } from "../src/services/housekeeping.js";
import { guideText } from "../src/services/recruiting-kit.js";
import { linkReminderMessage } from "../src/services/link-reminder.js";
import { installationAnswer } from "../src/services/answers.js";

// Owner, 15 December 2026: the companion's direct download link in the messages and guides.
const urls = (row: { toJSON: () => { components: { url?: string }[] } }) => row.toJSON().components.map((button) => button.url ?? null);

describe("companion direct download link", () => {
  it("is the published installer, the same file the addon and the site link to", () => {
    expect(COMPANION_DOWNLOAD_URL).toBe("https://guildedwow.com/downloads/Guilded.Companion.Setup.exe");
    for (const lang of ["en", "fr"] as const) {
      const line = companionDownloadLine(lang);
      expect(line).toContain(`(<${COMPANION_DOWNLOAD_URL}>)`);
      expect(line).toContain(`(<${COMPANION_STORE_URL}>)`);
    }
  });

  it("is a button on the pinned guilded-guide message, next to the Store", () => {
    for (const lang of ["en", "fr"] as const) {
      const row = guideLinkRow(lang);
      expect(urls(row as never)).toContain(COMPANION_DOWNLOAD_URL);
      expect(urls(row as never)).toContain(COMPANION_STORE_URL);
      expect(row.components.length).toBeLessThanOrEqual(5);
    }
  });

  it("follows the welcome steps, in DMs and the welcome channel alike", () => {
    const steps = welcomeSteps({ welcomeRoleIds: ["r1"], rulesChannelId: "c1", inviteChannelId: "c2", wowRoleId: "w1" }, "en");
    expect(steps).toContain(COMPANION_DOWNLOAD_URL);
    expect(steps.split("\n").at(-1)).toBe(companionDownloadLine("en"));
    expect(welcomeSteps({ welcomeRoleIds: [], rulesChannelId: null }, "fr")).toContain("téléchargement direct");
  });

  it("is in the pinned invitation-guilde guide, before the interview questions", () => {
    const text = guideText("en", ["Class?"]);
    expect(text.indexOf(COMPANION_DOWNLOAD_URL)).toBeGreaterThan(0);
    expect(text.indexOf(COMPANION_DOWNLOAD_URL)).toBeLessThan(text.indexOf("1. Class?"));
  });

  it("is in the link reminder DM, as text and as a button", () => {
    const message = linkReminderMessage({ inviteChannelId: "c2", language: "en" } as never, { id: "g1", name: "Quebec Gold" });
    expect(message.content).toContain(COMPANION_DOWNLOAD_URL);
    const row = message.components[0]!;
    expect(urls(row as never)).toContain(COMPANION_DOWNLOAD_URL);
    expect(row.components.length).toBe(3);
  });

  it("is in the bot's installation answer", () => {
    for (const lang of ["en", "fr"] as const) {
      const answer = installationAnswer(lang);
      expect(answer).toContain(COMPANION_DOWNLOAD_URL);
      expect(answer.length).toBeLessThan(1500);
    }
  });
});
