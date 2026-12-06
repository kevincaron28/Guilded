import { describe, expect, it, vi } from "vitest";
import { applyOnboarding, guildedPrompts, isOurPrompt, mergePrompts, onboardingAvailable } from "../src/services/discord-onboarding.js";

const classes = [{ key: "mage", label: "Mage", roleId: "r-mage" }, { key: "priest", label: "Prêtre", roleId: "r-priest" }];
const raid = [{ key: "tank", label: "Tank", roleId: "r-tank" }];

const theirs = {
  id: "p1", title: "Interests", singleSelect: false, required: true, inOnboarding: true, type: 0,
  options: new Map([["o1", { id: "o1", title: "PvP", description: "Battlegrounds", emoji: null, channels: new Map([["c1", {}]]), roles: new Map([["r1", {}]]) }]])
};
const oldOurs = { ...theirs, id: "p2", title: "Ta classe", options: new Map() };

describe("Discord onboarding", () => {
  it("is offered only with the Community feature", () => {
    expect(onboardingAvailable({ features: ["COMMUNITY", "NEWS"] })).toBe(true);
    expect(onboardingAvailable({ features: ["NEWS"] })).toBe(false);
  });

  it("makes a single-choice class question and a multiple-choice raid role question, both optional", () => {
    const prompts = guildedPrompts(classes, raid, "en");
    expect(prompts.map((prompt) => [prompt.title, prompt.singleSelect, prompt.required])).toEqual([["Your class", true, false], ["Your raid role(s)", false, false]]);
    expect(prompts[0]!.options).toEqual([{ title: "Mage", roles: ["r-mage"], channels: [] }, { title: "Prêtre", roles: ["r-priest"], channels: [] }]);
    expect(guildedPrompts([], raid, "fr").map((prompt) => prompt.title)).toEqual(["Ton ou tes rôles de raid"]);
    expect(guildedPrompts([], [], "en")).toEqual([]);
  });

  it("keeps the server's own questions untouched and replaces only Guilded's", () => {
    expect(isOurPrompt(" your CLASS ")).toBe(true);
    expect(isOurPrompt("Interests")).toBe(false);
    const merged = mergePrompts(new Map([["p1", theirs], ["p2", oldOurs]]) as never, guildedPrompts(classes, [], "en"));
    expect(merged.map((prompt) => prompt.title)).toEqual(["Interests", "Your class"]);
    expect(merged[0]).toMatchObject({ id: "p1", required: true, inOnboarding: true, type: 0 });
    expect(merged[0]!.options).toEqual([{ id: "o1", title: "PvP", description: "Battlegrounds", emoji: null, channels: ["c1"], roles: ["r1"] }]);
  });

  it("adds, removes, and never touches onboarding without the feature or when Discord refuses", async () => {
    const edit = vi.fn(async () => undefined);
    const guild = (features: string[], fail = false) => ({
      features, fetchOnboarding: async () => { if (fail) throw new Error("missing access"); return { prompts: new Map([["p1", theirs]]) }; }, editOnboarding: edit
    }) as never;
    expect(await applyOnboarding(guild(["NEWS"]), guildedPrompts(classes, raid, "en"), "x")).toBe("unavailable");
    expect(edit).not.toHaveBeenCalled();
    expect(await applyOnboarding(guild(["COMMUNITY"]), guildedPrompts(classes, raid, "en"), "x")).toBe("added");
    expect((edit.mock.calls[0] as unknown as [{ prompts: unknown[]; enabled?: boolean; defaultChannels?: unknown }])[0]).not.toHaveProperty("enabled");
    expect(await applyOnboarding(guild(["COMMUNITY"]), [], "x")).toBe("removed");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await applyOnboarding(guild(["COMMUNITY"], true), [], "x")).toBe("refused");
  });
});
