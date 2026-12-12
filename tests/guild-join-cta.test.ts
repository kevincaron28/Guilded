import { describe, expect, it } from "vitest";
import { guildJoinCta } from "../src/services/public-leaderboard.js";

const ctx = (lang: "en" | "fr") => ({ lang, t: (en: string, fr: string) => (lang === "fr" ? fr : en) });

describe("guild page call to action (marketing plan step 10)", () => {
  it("offers the download button and the bot guide in English", () => {
    const html = guildJoinCta(ctx("en"));
    expect(html).toContain("Get your guild on this board");
    expect(html).toMatch(/class="button" href="[^"]*\/download\//);
    expect(html).toContain("/guide/discord-bot/");
  });
  it("speaks French on French pages", () => {
    const html = guildJoinCta(ctx("fr"));
    expect(html).toContain("Mettez votre guilde sur ce classement");
    expect(html).toContain("Télécharger Guilded");
  });
});
