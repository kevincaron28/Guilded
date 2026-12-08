import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Share: { share: vi.fn(), dismissedAction: "dismissedAction" } }));
import { ANSWER_CATEGORY, COMING_ACTION, LATE_CATEGORY, categoryActions, quickChoice, quickTarget, runQuickAnswer } from "./actions";
import { characterShareUrl, raidShareUrl } from "./share";
import { mobileRoute, routeTarget } from "../../routes";

const data = { type: "raid", guildDiscordId: "123456789", raidId: "raid-1" };
describe("quick answer buttons", () => {
  it("offers Late only on the close-to-start category", () => {
    expect(categoryActions(LATE_CATEGORY, "en").map((a) => a.identifier)).toEqual(["coming", "late", "cant"]);
    expect(categoryActions(ANSWER_CATEGORY, "fr").map((a) => a.buttonTitle)).toEqual(["J'y vais", "Je ne peux pas"]);
    expect(categoryActions(ANSWER_CATEGORY, "en").every((a) => !a.options.opensAppToForeground)).toBe(true);
  });
  it("maps actions to sign-up choices", () => {
    expect(quickChoice(COMING_ACTION)).toBe("YES");
    expect(quickChoice("cant")).toBe("NO");
    expect(quickChoice("late")).toBeNull();
    expect(quickChoice("expo.modules.notifications.actions.DEFAULT")).toBeNull();
  });
  it("reads only raid notifications with safe ids", () => {
    expect(quickTarget(data)).toEqual({ guildDiscordId: "123456789", raidId: "raid-1" });
    expect(quickTarget({ ...data, guildDiscordId: "abc" })).toBeNull();
    expect(quickTarget({ ...data, type: "help" })).toBeNull();
    expect(quickTarget({ ...data, raidId: "" })).toBeNull();
  });
  it("answers in the background, or asks to open the raid", async () => {
    const answer = vi.fn().mockResolvedValue({});
    expect(await runQuickAnswer({ actionIdentifier: "coming", data, currentGuildDiscordId: "123456789", answer })).toBe("done");
    expect(answer).toHaveBeenCalledWith("raid-1", "YES");
    expect(await runQuickAnswer({ actionIdentifier: "cant", data, currentGuildDiscordId: "999999", answer })).toBe("open");
    expect(await runQuickAnswer({ actionIdentifier: "cant", data, currentGuildDiscordId: null, answer })).toBe("open");
    expect(await runQuickAnswer({ actionIdentifier: "late", data, currentGuildDiscordId: "123456789", answer })).toBe("ignore");
    answer.mockRejectedValueOnce(new Error("closed"));
    expect(await runQuickAnswer({ actionIdentifier: "coming", data, currentGuildDiscordId: "123456789", answer })).toBe("open");
  });
});
describe("share links", () => {
  it("builds links the app parser reads back", () => {
    const raid = raidShareUrl("123456789", "raid 1/x")!;
    expect(raid.startsWith("https://guildedwow.com/app/raids?")).toBe(true);
    expect(mobileRoute(raid)).toEqual({ section: "raids", guildDiscordId: "123456789", raidId: "raid 1/x" });
    const character = characterShareUrl("Élodie")!;
    expect(mobileRoute(character)).toEqual({ section: "character", character: "Élodie" });
    expect(routeTarget({ section: "character", character: "Élodie" })).toEqual({ tab: "stats", character: "Élodie" });
  });
  it("refuses bad ids and names", () => {
    expect(raidShareUrl("", "r")).toBeNull();
    expect(raidShareUrl("123456789", "")).toBeNull();
    expect(characterShareUrl("  ")).toBeNull();
    expect(characterShareUrl("x".repeat(41))).toBeNull();
    expect(mobileRoute("https://guildedwow.com/app/character")).toBeNull();
    expect(mobileRoute("https://guildedwow.com/app/character?name=%3Cscript%3E")).toBeNull();
  });
});
