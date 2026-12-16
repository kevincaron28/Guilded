import { t, type Lang } from "../i18n.js";

// The companion installer itself (the same file the addon, the site and the CurseForge page link to), and its Store page.
// Owner, 15 December 2026: members get the direct download link in the welcome, the link reminder and every guide.
export const COMPANION_DOWNLOAD_URL = "https://guildedwow.com/downloads/Guilded.Companion.Setup.exe";
export const COMPANION_STORE_URL = "https://apps.microsoft.com/detail/9N680XX3QFL9";

/** One line for members: the optional Windows companion, its direct download first, then the Store. */
export function companionDownloadLine(lang: Lang): string {
  return t(lang, "companion.download", { url: COMPANION_DOWNLOAD_URL, store: COMPANION_STORE_URL });
}

// Owner, 16 December 2026: the welcome also tells World of Warcraft players to download the Guilded addon (its CurseForge page).
export const ADDON_DOWNLOAD_URL = "https://www.curseforge.com/wow/addons/guilded";

/** One line for members who play World of Warcraft: where to download the Guilded addon. */
export function addonDownloadLine(lang: Lang): string {
  return t(lang, "addon.download", { url: ADDON_DOWNLOAD_URL });
}
