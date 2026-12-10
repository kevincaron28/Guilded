import { describe, expect, it } from "vitest";
import { worldPvpRecapCard } from "../src/services/world-pvp-card.js";
import { recapText, type WeekRecap } from "../src/services/world-pvp-extras.js";
import { cardAltText } from "../src/services/card-alt.js";
import { scoreCardPng } from "../src/services/score-card.js";

const s = (name: string, kills: number, defends: number, helped: number) => ({ memberId: name, name, kills, defends, helped });
const recap: WeekRecap = { killer: s("Aldric", 12, 1, 0), defender: s("Brenna", 3, 7, 2), helper: s("Cedric", 0, 0, 5), quickest: { character: "Dara", zone: "Duskwood", seconds: 75 }, calls: 14, totals: { kills: 20, deaths: 8 } };

describe("world PvP recap card", () => {
  it("carries every line of the text recap", async () => {
    const card = worldPvpRecapCard(recap, "en", { from: new Date("2026-12-01T15:00:00Z"), to: new Date("2026-12-08T15:00:00Z") });
    // 10 Dec 2026: the player is the row's name and the category its small line, so a long name is not cut after the category.
    expect(card.rows?.map(r => `${r.name}|${r.sub ?? ""}|${r.right}`)).toEqual([
      "Aldric|Top killer|12 kills", "Brenna|Defender of the week|7 defends", "Cedric|Most calls answered|5 calls", "Dara|Quickest all clear · Duskwood|75 s"]);
    for (const line of ["Aldric", "Brenna", "Cedric", "Dara"]) expect(recapText(recap, "en")).toContain(line);
    expect(card.title).toBe("Week of Dec 1–8");
    // The guild's week leads; deaths, K/D and calls are labelled figures of their own (the alt text carries them).
    expect(card.stats.map(stat => `${stat.label}=${stat.value}`)).toEqual(["Guild kills=20", "Guild deaths=8", "K/D=2.5", "Calls for help=14"]);
    expect(recapText(recap, "en")).toContain("deaths");
    expect(cardAltText(card)).toContain("Guild deaths: 8");
    expect(cardAltText(card)).toContain("K/D: 2.5");
    expect(worldPvpRecapCard({ ...recap, totals: { kills: 20, deaths: 0 } }, "en").stats.some(stat => stat.label === "Guild deaths")).toBe(false);
    expect(card.backdrop).toEqual({ kind: "board", key: "world-pvp-recap", fallbackKey: "world-pvp" });
    expect(cardAltText(card)).toContain("World PvP");
    // The alt text reads each row's category from its small line.
    for (const label of ["Aldric (Top killer) 12 kills", "Cedric (Most calls answered)", "Dara (Quickest all clear"]) expect(cardAltText(card)).toContain(label);
    expect((await scoreCardPng(card))?.subarray(1, 4).toString()).toBe("PNG");
  });

  it("never cuts a long name after the category", () => {
    const card = worldPvpRecapCard({ ...recap, killer: s("Oomgoblinator-Doomhowl", 34, 0, 0) }, "fr");
    expect(card.rows![0]).toMatchObject({ name: "Oomgoblinator-Doomhowl", sub: "Meilleur tueur", right: "34 kills" });
  });

  it("leaves out categories nobody won, and speaks French with the game's English terms", () => {
    const card = worldPvpRecapCard({ ...recap, defender: null, helper: null, quickest: null }, "fr", { from: new Date("2026-12-01T15:00:00Z"), to: new Date("2026-12-08T15:00:00Z") });
    expect(card.rows).toHaveLength(1);
    expect(card.eyebrow).toBe("PvP en monde ouvert");
    expect(card.title).toBe("Semaine du 1–8 déc.");
    expect(worldPvpRecapCard(recap, "fr").title).toBe("La semaine dernière");
    expect(card.stats.map(stat => stat.label)).toEqual(["Kills de la guilde", "Morts de la guilde", "K/D", "Appels à l'aide"]);
    expect(card.footer).toContain("aucun point");
    expect(card.footer).not.toContain("guildedwow.com");
    expect(card.rows![0]!.name).toBe("Aldric");
    expect(card.rows![0]!.sub).toBe("Meilleur tueur");
  });

  it("leads with the calls when nobody killed anyone", () => {
    const card = worldPvpRecapCard({ ...recap, killer: null, totals: { kills: 0, deaths: 0 } }, "en");
    expect(card.stats.map(stat => stat.label)).toEqual(["Calls for help"]);
  });
});
