// Friend links (friends research, 9 Dec 2026): a shared link or a scanned QR opens Trash Pull on the Friends page with the
// code filled in. The web page (site/pages/trash-pull-friend.md, site.js) hands it to the app with an Android intent link
// and falls back to the Play listing; the app reads trashpull://f/CODE (or the https link itself).
import { DEFAULT_WEB_ORIGIN } from "../links";

export const friendLinkUrl = (code: string) => `${DEFAULT_WEB_ORIGIN}/trash-pull-friend/?c=${encodeURIComponent(code)}`;

/** The 6-letter friend code in a link the app was opened with, or null. */
export function friendCodeFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = /^trashpull:\/\/f\/([A-Za-z]{6})\b/.exec(url) ?? /\/trash-pull-friend\/?\?(?:.*&)?c=([A-Za-z]{6})\b/.exec(url);
  return m ? m[1]!.toUpperCase() : null;
}

/** Whether a link asks for the event that is on (trashpull://event: a post or a notice about it opens the game right there). */
export const isEventLink = (url: string | null | undefined): boolean => /^trashpull:\/\/event\b/.test(url ?? "");

/** The pages a trashpull://open/PAGE link can show: every page of the hub that needs nothing more to open. */
export const LINK_PAGES = ["daily", "campaign", "coop", "endless", "season", "codex", "world", "friends", "settings"] as const;
export type LinkPage = (typeof LINK_PAGES)[number];
/** The page a trashpull://open/PAGE link asks for (the release test opens every page this way), or null. */
export function pageFromUrl(url: string | null | undefined): LinkPage | null {
  const name = /^trashpull:\/\/open\/([a-z]+)\/?$/.exec(url ?? "")?.[1];
  return LINK_PAGES.find((p) => p === name) ?? null;
}
