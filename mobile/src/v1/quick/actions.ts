// One-tap answers on raid notifications (phone 1.0): action buttons "Coming", "Late" and "Can't come".
// Pure helpers only; notify.ts registers the categories and App.tsx runs the answer from the response listener.
import type { Lang } from "../../i18n";

/** Reminders sent two hours or less before the start (the bot's push and the on-device ones): Coming, Late, Can't come. Same id as 0.x builds, so their single Late button keeps working. */
export const LATE_CATEGORY = "guilded-raid-soon";
/** "New raid posted" and early reminders: Coming and Can't come (Late makes no sense days before). An older app does not know this id and shows no buttons. */
export const ANSWER_CATEGORY = "guilded-raid-answer";
export const LATE_ACTION = "late";
export const COMING_ACTION = "coming";
export const NO_ACTION = "cant";

const words = {
  coming: { en: "Coming", fr: "J'y vais" },
  late: { en: "⏱ Late", fr: "⏱ En retard" },
  cant: { en: "Can't come", fr: "Je ne peux pas" }
} as const;

export interface ActionButton { identifier: string; buttonTitle: string; options: { opensAppToForeground: boolean } }

/** The buttons of one category. Coming and Can't come answer in the background; Late opens the raid, as it did before. */
export function categoryActions(category: string, lang: Lang): ActionButton[] {
  const coming: ActionButton = { identifier: COMING_ACTION, buttonTitle: words.coming[lang], options: { opensAppToForeground: false } };
  const cant: ActionButton = { identifier: NO_ACTION, buttonTitle: words.cant[lang], options: { opensAppToForeground: false } };
  if (category === LATE_CATEGORY) return [coming, { identifier: LATE_ACTION, buttonTitle: words.late[lang], options: { opensAppToForeground: true } }, cant];
  return [coming, cant];
}

/** Which sign-up choice a tapped action stands for (null: the plain tap, or Late, which has its own flow). */
export function quickChoice(actionIdentifier: unknown): "YES" | "NO" | null {
  return actionIdentifier === COMING_ACTION ? "YES" : actionIdentifier === NO_ACTION ? "NO" : null;
}

/** The raid and server a notification names, or null when it is not a raid notification. */
export function quickTarget(data: unknown): { guildDiscordId: string; raidId: string } | null {
  if (!data || typeof data !== "object") return null;
  const row = data as Record<string, unknown>;
  if (row.type !== "raid" || typeof row.raidId !== "string" || !row.raidId || row.raidId.length > 200) return null;
  if (typeof row.guildDiscordId !== "string" || !/^\d{5,30}$/.test(row.guildDiscordId)) return null;
  return { guildDiscordId: row.guildDiscordId, raidId: row.raidId };
}

/**
 * Answers the raid of a tapped button without opening the app. "done": saved. "open": it could not be saved here (another
 * server, signed out, closed sign-ups, a refusal, no network), so the caller opens the raid and the member answers there.
 */
export async function runQuickAnswer(input: {
  actionIdentifier: unknown; data: unknown; currentGuildDiscordId: string | null;
  answer: (raidId: string, choice: "YES" | "NO") => Promise<unknown>;
}): Promise<"done" | "open" | "ignore"> {
  const choice = quickChoice(input.actionIdentifier);
  if (!choice) return "ignore";
  const target = quickTarget(input.data);
  if (!target) return "ignore";
  if (input.currentGuildDiscordId !== target.guildDiscordId) return "open";
  try { await input.answer(target.raidId, choice); return "done"; } catch { return "open"; }
}
