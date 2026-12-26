import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { gameFolderEdition } from "./client-build.mjs";
import { editionFromInterface } from "./game-edition.mjs";
import { savedFileParts } from "./live-folder.mjs";
import { isOtherEditionFolder } from "./wow-folder.mjs";

// Wrong-edition install check. The client silently skips an addon whose interface it does not accept, so a
// build for another WoW version never loads, never saves Guilded.lua, and nothing says why. Read the installed
// Guilded.toc next to the watched saved file and say so. Each game folder that names its WoW version is checked
// against that version (docs/plans/OTHER_WOW_VERSIONS.md, S1b). "_classic_" does not name one: what Battle.net installed there tells
// (client-build.mjs: Mists Classic today). The install folder itself, or a "_classic_" without that information, is not judged.
const FOLDER_EDITIONS = { _forever_: "forever", _classic_era_: "classic-era", _anniversary_: "classic-tbc", _retail_: "retail" };

/** @param {string} toc @returns {string[]} editions the TOC claims to support */
export function tocEditions(toc) {
  const stated = /^##\s*X-Guilded-Edition:\s*(\S+)/m.exec(toc)?.[1];
  if (stated) return [stated];
  const list = /^##\s*Interface:\s*(.+)$/m.exec(toc)?.[1] ?? "";
  return [...new Set(list.split(",").map((part) => editionFromInterface(Number(part.trim()))).filter(Boolean))];
}

/**
 * @param {string} watchFile
 * @returns {Promise<{ status: "ok" | "wrong-edition" | "not-installed" | "unchecked" | "other-edition", expected?: string, installed?: string[], folder?: string, version?: string, extras?: { name: string, version: string }[] }>}
 */
export async function checkInstalledAddon(watchFile) {
  const parts = savedFileParts(watchFile);
  // A game folder of a WoW version Guilded does not sync is not an error: it is left alone.
  if (parts && isOtherEditionFolder(parts.flavor)) return { status: "other-edition", folder: parts.flavor };
  const expected = parts ? FOLDER_EDITIONS[parts.flavor.toLowerCase()] ?? (parts.flavor.toLowerCase() === "_classic_" ? await gameFolderEdition(parts.root, parts.flavor) : undefined) : undefined;
  if (!parts || !expected) return { status: "unchecked" };
  const folder = join(parts.root, parts.flavor, "Interface", "AddOns", "Guilded");
  // (9.1.3) Other Guilded addons installed beside Guilded (GuildedDungeons, GuildedDuels): the companion updates them with it.
  const extras = [];
  for (const name of ["GuildedDungeons", "GuildedDuels"]) {
    try {
      const text = await readFile(join(parts.root, parts.flavor, "Interface", "AddOns", name, name + ".toc"), "utf8");
      extras.push({ name, version: /^##\s*Version:\s*(\d{1,3}\.\d{1,3}\.\d{1,3})\s*$/m.exec(text)?.[1] ?? null });
    } catch { /* not installed */ }
  }
  let toc;
  try { toc = await readFile(join(folder, "Guilded.toc"), "utf8"); } catch { return { status: "not-installed", expected, folder, extras }; }
  const installed = tocEditions(toc);
  // The version on disk: newer than the one that last saved means WoW still runs the old files.
  const version = /^##\s*Version:\s*(\d{1,3}\.\d{1,3}\.\d{1,3})\s*$/m.exec(toc)?.[1] ?? null;
  return installed.includes(expected) ? { status: "ok", expected, installed, folder, version, extras } : { status: "wrong-edition", expected, installed, folder, version, extras };
}
