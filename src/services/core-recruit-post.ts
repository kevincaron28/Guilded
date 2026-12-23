// The recruiting post of a raid core, made from the officer panel (commands/core-recruit.ts).
// Plain text, one line per part: the private preview is the draft itself, so "Edit" reads the parts
// back from it and nothing is stored until an officer posts it.

type Lang = "en" | "fr";
export const RECRUIT_FIELDS = ["intro", "goal", "schedule", "needs", "expect"] as const;
export type RecruitField = (typeof RECRUIT_FIELDS)[number];
export type RecruitDraft = Record<RecruitField, string>;
export const RECRUIT_FIELD_MAX: Record<RecruitField, number> = { intro: 250, goal: 250, schedule: 100, needs: 150, expect: 200 };

type Labelled = Exclude<RecruitField, "intro">;
const LABEL: Record<Lang, Record<Labelled, string>> = {
  fr: { goal: "🎯 **Objectif :** ", schedule: "📅 **Horaire :** ", needs: "🛡️ **On cherche :** ", expect: "🎒 **On s'attend à :** " },
  en: { goal: "🎯 **Goal:** ", schedule: "📅 **Schedule:** ", needs: "🛡️ **Looking for:** ", expect: "🎒 **We expect:** " }
};
// The intro has no label: it is always this line of the post (title, blank line, intro).
const INTRO_LINE = 2;

export interface RecruitCore { name: string; schedule: string | null; raidSize: number | null; lootRulesNote: string | null }
export interface RecruitLinks { inviteChannelId?: string | null; chatChannelId?: string | null }

/** One line of at most `max` characters. */
export const cleanLine = (text: string, max: number) => text.replace(/\s+/g, " ").trim().slice(0, max).trim();

const title = (name: string, lang: Lang) => `⚔️ **${cleanLine(name, 50)} ${lang === "fr" ? "recrute !" : "is recruiting!"}**`;

/** What the form opens with: only what the bot knows. "needs" (and an unsaved schedule) is left for the officer. */
export function defaultDraft(core: RecruitCore, guildName: string, faction: string | null, lang: Lang): RecruitDraft {
  const size = core.raidSize ? (lang === "fr" ? ` à ${core.raidSize}` : ` of ${core.raidSize}`) : "";
  const side = faction === "HORDE" ? "Horde" : faction === "ALLIANCE" ? "Alliance" : "";
  const draft: RecruitDraft = lang === "fr" ? {
    intro: `${guildName} monte son core de raid${size} sur **WoW Forever**${side ? ` : ${side}, en français` : ", en français"}.`,
    goal: "progresser ensemble, sans drama. La famille d'abord : un imprévu, ça arrive, préviens quand tu peux.",
    schedule: core.schedule ?? "", needs: "",
    expect: "arriver à l'heure, réparé et prêt. En vocal, écouter suffit."
  } : {
    intro: `${guildName} is building its raid core${size} on **WoW Forever**${side ? ` (${side})` : ""}.`,
    goal: "progress together, no drama. Family first: things come up, tell us when you can.",
    schedule: core.schedule ?? "", needs: "",
    expect: "be on time, repaired and ready. In voice, listening is enough."
  };
  for (const field of RECRUIT_FIELDS) draft[field] = cleanLine(draft[field], RECRUIT_FIELD_MAX[field]);
  return draft;
}

export function recruitText(core: RecruitCore, draft: RecruitDraft, links: RecruitLinks, lang: Lang): string {
  const fr = lang === "fr";
  const line = (field: Labelled) => draft[field] ? [`${LABEL[lang][field]}${draft[field]}`] : [];
  const loot = cleanLine(core.lootRulesNote ?? "", 300);
  return [
    title(core.name, lang), "", draft.intro, "",
    ...line("goal"), ...line("schedule"), ...line("needs"), ...line("expect"),
    fr ? `💰 **Butin :** ${loot || "la méthode est annoncée avant le raid."}` : `💰 **Loot:** ${loot || "the method is announced before the raid."}`, "",
    fr ? "📋 **Pour postuler :** appuie sur le bouton ci-dessous, choisis ton rôle et remplis le petit formulaire. Un responsable te répond."
      : "📋 **To apply:** press the button below, pick your role and fill in the short form. An officer will get back to you.",
    ...(links.inviteChannelId ? [fr ? `Pas encore dans la guilde ? Écris d'abord le nom complet de ton perso dans <#${links.inviteChannelId}>.`
      : `Not in the guild yet? First write your character's full name in <#${links.inviteChannelId}>.`] : []),
    ...(links.chatChannelId ? ["", fr ? `Une question ? Demande dans <#${links.chatChannelId}>. 💪` : `Questions? Ask in <#${links.chatChannelId}>. 💪`] : [])
  ].join("\n");
}

/** The parts of a preview made by recruitText, or null when the message is not one. */
export function parseRecruitText(content: string, lang: Lang): RecruitDraft | null {
  const lines = content.split("\n");
  if (!lines[0]?.startsWith("⚔️ **") || !lines[INTRO_LINE]) return null;
  const part = (field: Labelled) => {
    const label = LABEL[lang][field];
    return lines.slice(INTRO_LINE + 1).find((line) => line.startsWith(label))?.slice(label.length) ?? "";
  };
  return { intro: lines[INTRO_LINE], goal: part("goal"), schedule: part("schedule"), needs: part("needs"), expect: part("expect") };
}
