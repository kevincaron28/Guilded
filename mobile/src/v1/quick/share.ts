// Share links (phone 1.0): an https://guildedwow.com/app/... link that opens the app at a raid or a character.
// The parser in routes.ts accepts only these fixed destinations; the website sends everyone without the app to a page.
import { Share } from "react-native";
import { DEFAULT_WEB_ORIGIN } from "../../links";
import type { Lang } from "../../i18n";
import { characterFromLink } from "./names";
export { characterFromLink };

const words = {
  share: { en: "Share", fr: "Partager" },
  raidMessage: { en: "{title} on Guilded", fr: "{title} sur Guilded" },
  characterMessage: { en: "{name} on Guilded", fr: "{name} sur Guilded" },
  groupMessage: { en: "Join my group: {title}", fr: "Rejoins mon groupe : {title}" }
} as const;
export const shareLabel = (lang: Lang): string => words.share[lang];

/** The link for one raid of one server. Ids are digits and an opaque raid id, always encoded. */
export function raidShareUrl(guildDiscordId: string, raidId: string): string | null {
  if (!/^\d{5,30}$/.test(guildDiscordId) || !raidId || raidId.length > 200) return null;
  return `${DEFAULT_WEB_ORIGIN}/app/raids?guild=${encodeURIComponent(guildDiscordId)}&raidId=${encodeURIComponent(raidId)}`;
}

/** Page review 36: the link for one group finder group of one server (the app opens that group). */
export function groupShareUrl(guildDiscordId: string, groupId: string): string | null {
  if (!/^\d{5,30}$/.test(guildDiscordId) || !/^[\w:-]{1,120}$/.test(groupId)) return null;
  return `${DEFAULT_WEB_ORIGIN}/app/groups?guild=${encodeURIComponent(guildDiscordId)}&groupId=${encodeURIComponent(groupId)}`;
}

/** The link for one public character (a name is letters, up to 40 of them: anything else gives no link). */
export function characterShareUrl(name: string): string | null {
  const clean = name.trim();
  if (!clean || clean.length > 40) return null;
  return `${DEFAULT_WEB_ORIGIN}/app/character?name=${encodeURIComponent(clean)}`;
}

export const raidShareMessage = (title: string, url: string, lang: Lang): string => `${words.raidMessage[lang].replace("{title}", title)}\n${url}`;
export const groupShareMessage = (title: string, url: string, lang: Lang): string => `${words.groupMessage[lang].replace("{title}", title)}\n${url}`;
export const characterShareMessage = (name: string, url: string, lang: Lang): string => `${words.characterMessage[lang].replace("{name}", name)}\n${url}`;

/** Opens the system share sheet. Never throws: a dismissed sheet is not an error. */
export async function shareLink(message: string, url: string): Promise<boolean> {
  try {
    const result = await Share.share({ message, url, title: "Guilded" });
    return result.action !== Share.dismissedAction;
  } catch { return false; }
}
