import { t, type Lang } from "../i18n.js";

// The companion installer itself (the same file the addon, the site and the CurseForge page link to), and its Store page.
// Owner, 15 December 2026: members get the direct download link in the welcome, the link reminder and every guide.
export const COMPANION_DOWNLOAD_URL = "https://guildedwow.com/downloads/Guilded.Companion.Setup.exe";
export const COMPANION_STORE_URL = "https://apps.microsoft.com/detail/9N680XX3QFL9";

/** One line for members: the optional Windows companion, its direct download first, then the Store. */
export function companionDownloadLine(lang: Lang): string {
  return t(lang, "companion.download", { url: COMPANION_DOWNLOAD_URL, store: COMPANION_STORE_URL });
}
