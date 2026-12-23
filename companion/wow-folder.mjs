// Which WoW game folder a saved file comes from. Since 22 December 2026 Guilded syncs every WoW version
// (docs/plans/OTHER_WOW_VERSIONS.md, stage S1b): each game folder that names its version is read, and the
// companion keeps to the version of the file it watches, so one connection never mixes two versions' data.
// Plain ESM with no imports: the Electron main process and the renderer bundle both load it.

/** The versions Guilded syncs (companion/game-edition.mjs SYNCED_EDITIONS; kept here because this file has no imports). */
const SYNCED = ["forever", "classic-era", "classic-tbc", "classic-mists", "retail"];

/**
 * The WoW version of a game folder: "forever" for a Forever folder ("_classic_beta_" was the closed Forever beta
 * client), "classic-era", "classic-tbc" or "retail" for the folders Blizzard names after them, null when the name
 * does not tell. "_classic_" in particular is NOT judged: Mists Classic saves there, and the live Forever client may.
 * @param {string} name the "_xxx_" game folder inside the install, or the install folder itself
 * @returns {"forever" | "classic-era" | "classic-tbc" | "retail" | null}
 */
export function folderEdition(name) {
  const folder = String(name ?? "").toLowerCase();
  if (/forever/.test(folder) || /beta/.test(folder)) return "forever";
  if (folder === "_classic_era_") return "classic-era";
  if (folder === "_anniversary_") return "classic-tbc";
  if (folder === "_retail_") return "retail";
  return null;
}

/** True when a game folder clearly belongs to a WoW version Guilded does not sync (none today). @param {string} name */
export const isOtherEditionFolder = (name) => {
  const edition = folderEdition(name);
  return edition !== null && !SYNCED.includes(edition);
};

/** True when two game folders clearly belong to two different WoW versions; a folder that does not tell matches any. */
export const differentEditionFolders = (a, b) => {
  const left = folderEdition(a), right = folderEdition(b);
  return left !== null && right !== null && left !== right;
};
