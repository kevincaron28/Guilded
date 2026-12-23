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
/** Page review 36 (23 Dec 2026): Maybe on new-raid alerts and early reminders. */
export const MAYBE_ACTION = "maybe";

const words = {
  coming: { en: "Coming", fr: "J'y vais" },
  late: { en: "⏱ Late", fr: "⏱ En retard" },
  cant: { en: "Can't come", fr: "Je ne peux pas" },
  maybe: { en: "Maybe", fr: "Peut-être" }
} as const;

export interface ActionButton { identifier: string; buttonTitle: string; options: { opensAppToForeground: boolean } }

/** The buttons of one category, all answered in the background (page review 36: Late too, and Maybe on the early ones). */
export function categoryActions(category: string, lang: Lang): ActionButton[] {
  const coming: ActionButton = { identifier: COMING_ACTION, buttonTitle: words.coming[lang], options: { opensAppToForeground: false } };
  const cant: ActionButton = { identifier: NO_ACTION, buttonTitle: words.cant[lang], options: { opensAppToForeground: false } };
  if (category === LATE_CATEGORY) return [coming, { identifier: LATE_ACTION, buttonTitle: words.late[lang], options: { opensAppToForeground: false } }, cant];
  return [coming, { identifier: MAYBE_ACTION, buttonTitle: words.maybe[lang], options: { opensAppToForeground: false } }, cant];
}

/** Which sign-up choice a tapped action stands for (null: the plain tap, or Late, which has its own flow). */
export type QuickChoice = "YES" | "NO" | "MAYBE" | "LATE";
export function quickChoice(actionIdentifier: unknown): QuickChoice | null {
  return actionIdentifier === COMING_ACTION ? "YES" : actionIdentifier === NO_ACTION ? "NO" : actionIdentifier === MAYBE_ACTION ? "MAYBE" : actionIdentifier === LATE_ACTION ? "LATE" : null;
}

const saved = {
  YES: { en: "Saved: you're in for {title}", fr: "Enregistré : tu viens à {title}" },
  MAYBE: { en: "Saved: maybe for {title}", fr: "Enregistré : peut-être pour {title}" },
  NO: { en: "Saved: you can't come to {title}", fr: "Enregistré : tu ne viens pas à {title}" },
  LATE: { en: "Saved: running late for {title}", fr: "Enregistré : en retard pour {title}" },
  failTitle: { en: "Couldn't save your answer", fr: "Réponse non enregistrée" },
  failBody: { en: "Tap to answer {title}", fr: "Touche pour répondre à {title}" },
  raid: { en: "the raid", fr: "le raid" }
} as const;

/** The raid's name for the confirmation: the push's own raid title when it sends one, else "the raid". */
export function quickTitle(data: unknown): string {
  const row = data && typeof data === "object" ? data as Record<string, unknown> : {};
  const title = typeof row.title === "string" ? row.title.trim() : typeof row.raidTitle === "string" ? row.raidTitle.trim() : "";
  return title && title.length <= 80 ? title : "";
}

/** The note after a button answer: what was saved, or that it was not (tapping that note opens the raid). */
export function quickNote(outcome: "done" | "open", choice: QuickChoice, title: string, lang: Lang): { title: string; body: string } {
  const name = title || saved.raid[lang];
  if (outcome === "done") return { title: saved[choice][lang].replace("{title}", name), body: "" };
  return { title: saved.failTitle[lang], body: saved.failBody[lang].replace("{title}", name) };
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
  answer: (raidId: string, choice: "YES" | "NO" | "MAYBE") => Promise<unknown>;
  /** Late: signs me in (when not yet) and marks me late. */
  late?: (raidId: string) => Promise<unknown>;
}): Promise<"done" | "open" | "ignore"> {
  const choice = quickChoice(input.actionIdentifier);
  if (!choice) return "ignore";
  const target = quickTarget(input.data);
  if (!target) return "ignore";
  if (input.currentGuildDiscordId !== target.guildDiscordId) return "open";
  try {
    if (choice === "LATE") {
      if (!input.late) return "open";
      await input.late(target.raidId);
    } else await input.answer(target.raidId, choice);
    return "done";
  } catch { return "open"; }
}

const otherServer = {
  title: { en: "Another server", fr: "Un autre serveur" },
  body: { en: "This link is for a server that isn't signed in on this phone. Add it from the Guild tab to open it.", fr: "Ce lien est pour un serveur qui n'est pas connecté sur ce téléphone. Ajoute-le depuis l'onglet Guilde pour l'ouvrir." },
  add: { en: "Add a server", fr: "Ajouter un serveur" },
  notNow: { en: "Not now", fr: "Pas maintenant" }
} as const;
/** Page review 36: the words when a link or push names a server this phone is not signed in to. */
export const otherServerWord = (key: keyof typeof otherServer, lang: Lang): string => otherServer[key][lang];

/** True when a link names a server that is neither open nor waiting in this phone's list. */
export function unknownServer(target: string | undefined, current: string | null | undefined, others: readonly { guildDiscordId: string }[]): boolean {
  return Boolean(target && current && target !== current && !others.some((other) => other.guildDiscordId === target));
}
