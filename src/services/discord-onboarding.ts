import type { Guild, GuildOnboardingPromptData } from "discord.js";
import type { Lang } from "../i18n.js";

// Discord server onboarding from the class and raid role panel (6 December 2026). The two questions ("Your class",
// "Your raid role(s)") give the same roles as the panel's menus, so a newcomer picks them while joining. An officer
// adds or removes them with one button on the panel; only Guilded's own two questions are ever touched. Everything else
// in the server's onboarding (other questions, default channels, whether it is switched on) is sent back unchanged.
// Discord only offers onboarding to servers with the Community feature, so without it nothing here is offered.

export const ONBOARDING_FEATURE = "COMMUNITY";
export const onboardingAvailable = (guild: { features: readonly string[] }) => (guild.features ?? []).includes(ONBOARDING_FEATURE);

const TITLES = {
  class: { en: "Your class", fr: "Ta classe" },
  raid: { en: "Your raid role(s)", fr: "Ton ou tes rôles de raid" }
} as const;
const OUR_TITLES = new Set(Object.values(TITLES).flatMap((title) => [title.en.toLowerCase(), title.fr.toLowerCase()]));
export const isOurPrompt = (title: string) => OUR_TITLES.has(title.trim().toLowerCase());

export interface SlotChoice { key: string; label: string; roleId: string }

/** Guilded's two questions, one option per role of the panel. A question with no role is left out. */
export function guildedPrompts(classes: SlotChoice[], raid: SlotChoice[], lang: Lang): GuildOnboardingPromptData[] {
  const prompt = (title: string, choices: SlotChoice[], singleSelect: boolean): GuildOnboardingPromptData[] => choices.length
    ? [{ title, singleSelect, required: false, inOnboarding: true, type: 0, options: choices.map((choice) => ({ title: choice.label.slice(0, 50), roles: [choice.roleId], channels: [] })) }]
    : [];
  return [...prompt(TITLES.class[lang], classes, true), ...prompt(TITLES.raid[lang], raid, false)];
}

// What discord.js gives back for a prompt, read as plainly as possible (Collections are Maps).
interface ExistingPrompt {
  id: string; title: string; singleSelect: boolean; required: boolean; inOnboarding: boolean; type: number;
  options: Iterable<{ id: string; title: string; description: string | null; emoji: unknown; channels: { keys(): Iterable<string> }; roles: { keys(): Iterable<string> } }>;
}
const values = <T>(collection: Iterable<T> | { values(): Iterable<T> }): T[] => "values" in collection ? [...collection.values()] : [...collection];

/** The server's existing questions as edit data, without Guilded's own, followed by `ours`. */
export function mergePrompts(existing: Iterable<ExistingPrompt> | { values(): Iterable<ExistingPrompt> }, ours: GuildOnboardingPromptData[]): GuildOnboardingPromptData[] {
  const kept = values(existing).filter((prompt) => !isOurPrompt(prompt.title)).map((prompt): GuildOnboardingPromptData => ({
    id: prompt.id, title: prompt.title, singleSelect: prompt.singleSelect, required: prompt.required, inOnboarding: prompt.inOnboarding, type: prompt.type,
    options: values(prompt.options).map((option) => ({
      id: option.id, title: option.title, description: option.description, emoji: option.emoji as never,
      channels: [...option.channels.keys()], roles: [...option.roles.keys()]
    }))
  }));
  return [...kept, ...ours];
}

export type OnboardingResult = "added" | "removed" | "unavailable" | "refused";

type OnboardingGuild = Pick<Guild, "features" | "fetchOnboarding" | "editOnboarding">;

/** Replaces Guilded's questions in the server's onboarding (an empty `ours` removes them). Never changes anything else. */
export async function applyOnboarding(guild: OnboardingGuild, ours: GuildOnboardingPromptData[], reason: string): Promise<OnboardingResult> {
  if (!onboardingAvailable(guild)) return "unavailable";
  try {
    const current = await guild.fetchOnboarding();
    await guild.editOnboarding({ prompts: mergePrompts(current.prompts as never, ours), reason });
    return ours.length ? "added" : "removed";
  } catch (error) {
    console.warn("Discord onboarding edit refused", error instanceof Error ? error.message : error);
    return "refused";
  }
}
