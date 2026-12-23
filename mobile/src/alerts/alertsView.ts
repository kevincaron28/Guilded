// The Notifications page (page review 29, 22 December 2026): push switches in groups with a short title, which phone reminders
// to keep, and the count shown on Me. Pure, so it is tested without the screen.
import type { PushKinds } from "../api";
import type { CopyKey, Lang } from "../i18n";
import { REMINDER_LEADS_MS, type PlannedReminder } from "../reminders";

type Kind = keyof PushKinds;
export interface PushGroup { key: "raids" | "help" | "groups" | "guild"; title: { en: string; fr: string }; kinds: { key: Kind; title: { en: string; fr: string }; when: CopyKey }[] }

/** The ten push switches in three groups; `when` is the sentence that already says when each one fires. */
export const PUSH_GROUPS: PushGroup[] = [
  { key: "raids", title: { en: "Raids", fr: "Raids" }, kinds: [
    { key: "newRaids", title: { en: "New raids", fr: "Nouveaux raids" }, when: "pushNewRaid" },
    { key: "raidReminders", title: { en: "Raid reminders", fr: "Rappels de raid" }, when: "pushRaidReminders" },
    { key: "raidChanges", title: { en: "Raid changes", fr: "Changements de raid" }, when: "pushRaidChanges" },
    { key: "raidNudges", title: { en: "Not answered yet", fr: "Pas encore répondu" }, when: "pushNudge" }
  ] },
  { key: "help", title: { en: "Help and raid spots", fr: "Aide et places de raid" }, kinds: [
    { key: "helpCalls", title: { en: "Calls for help", fr: "Appels à l'aide" }, when: "pushHelp" },
    { key: "raidSpots", title: { en: "Raid spot opens", fr: "Place de raid libre" }, when: "pushRaid" }
  ] },
  { key: "groups", title: { en: "Group finder", fr: "Recherche de groupe" }, kinds: [
    { key: "groupJoins", title: { en: "Someone joins", fr: "Quelqu'un rejoint" }, when: "pushGroupJoins" },
    { key: "groupAccepted", title: { en: "Group spot opens", fr: "Place de groupe libre" }, when: "pushGroupAccepted" },
    { key: "groupFull", title: { en: "Group full", fr: "Groupe complet" }, when: "pushGroupFull" },
    { key: "groupMatches", title: { en: "Matching groups", fr: "Groupes qui correspondent" }, when: "pushGroupMatches" }
  ] },
  { key: "guild", title: { en: "Guild", fr: "Guilde" }, kinds: [
    { key: "craftUpdates", title: { en: "Crafting requests", fr: "Demandes d'artisanat" }, when: "pushCraft" },
    { key: "wishlistDrops", title: { en: "Wishlist drops", fr: "Objets de ma liste" }, when: "pushWishlistDrop" },
    { key: "bankUpdates", title: { en: "Bank requests", fr: "Demandes à la banque" }, when: "pushBank" },
    { key: "newPolls", title: { en: "New polls", fr: "Nouveaux sondages" }, when: "pushPoll" },
    { key: "newApplications", title: { en: "New applications (officers)", fr: "Nouvelles candidatures (officiers)" }, when: "pushApplication" }
  ] }
];

/** The switches of one group that need flipping to turn it all on or all off. */
export function toFlip(group: PushGroup, kinds: PushKinds, on: boolean): Kind[] {
  return group.kinds.map((k) => k.key).filter((key) => kinds[key] !== on);
}

/** "7 of 10 on" for the Me shortcut, or null while push is off. */
export function pushCount(kinds: PushKinds, remoteOn: boolean, lang: Lang): string | null {
  if (!remoteOn) return null;
  const all = PUSH_GROUPS.flatMap((g) => g.kinds.map((k) => k.key));
  const on = all.filter((key) => kinds[key]).length;
  return lang === "fr" ? `${on} sur ${all.length} activées` : `${on} of ${all.length} on`;
}

/** Which phone reminders to keep (24 h, 2 h, 60 min before), stored as their minutes; every lead when nothing is stored. */
export function parseLeads(raw: string | null): Set<number> {
  const all = new Set<number>(REMINDER_LEADS_MS);
  if (!raw) return all;
  try {
    const minutes = JSON.parse(raw) as unknown;
    if (!Array.isArray(minutes)) return all;
    return new Set(REMINDER_LEADS_MS.filter((ms) => minutes.includes(ms / 60000)));
  } catch { return all; }
}
export const leadsText = (leads: Set<number>): string => JSON.stringify(REMINDER_LEADS_MS.filter((ms) => leads.has(ms)).map((ms) => ms / 60000));
export function keepLeads(planned: PlannedReminder[], leads: Set<number>): PlannedReminder[] {
  return leads.size === REMINDER_LEADS_MS.length ? planned : planned.filter((p) => leads.has(p.leadMs));
}

export const ALERT_WORDS = {
  allOn: { en: "All on", fr: "Tout activer" },
  allOff: { en: "All off", fr: "Tout désactiver" },
  leads: { en: "Remind me", fr: "Me rappeler" },
  lead1440: { en: "A day before", fr: "La veille" },
  lead120: { en: "2 hours before", fr: "2 heures avant" },
  lead60: { en: "1 hour before", fr: "1 heure avant" },
  test: { en: "Send a test notification", fr: "Envoyer une notification d'essai" },
  testTitle: { en: "Guilded", fr: "Guilded" },
  testBody: { en: "Notifications work on this phone.", fr: "Les notifications fonctionnent sur ce téléphone." },
  testSent: { en: "Sent. It should show on your phone in a moment.", fr: "Envoyée. Elle devrait s'afficher sur ton téléphone dans un instant." },
  testFailed: { en: "Your phone did not allow it. Turn on notifications for Guilded in the phone's settings.", fr: "Ton téléphone ne l'a pas permis. Active les notifications de Guilded dans les réglages du téléphone." }
} as const;
export const alw = (lang: Lang, key: keyof typeof ALERT_WORDS): string => ALERT_WORDS[key][lang];
export const leadWord = (ms: number): keyof typeof ALERT_WORDS => (ms >= 24 * 3600000 ? "lead1440" : ms >= 2 * 3600000 ? "lead120" : "lead60");
