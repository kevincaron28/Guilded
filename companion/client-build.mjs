import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { editionFromInterface } from "./game-edition.mjs";
import { folderEdition } from "./wow-folder.mjs";

// Which WoW version a "_classic_" folder holds (roadmap AN4). The name does not tell: Mists Classic is installed there and Blizzard
// has reused the folder for one version after another. Battle.net writes two small files that do tell:
//   <WoW>\_classic_\.flavor.info   the product installed in that folder ("Product Flavor!STRING:0", then "wow_classic")
//   <WoW>\.build.info              one row per installed product with its version ("...|5.5.4.71317|...|wow_classic")
// So the version comes from the install itself: 5.5.x is Mists Classic, and the day Blizzard puts another version in that folder the
// answer follows. When either file is missing or says something unknown the folder stays unjudged, as before.

/** @param {string} text a Battle.net table: "Name!TYPE:size|Name!TYPE:size", then one line per row @returns {Record<string, string>[]} */
function tableRows(text) {
  const lines = String(text ?? "").replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim() !== "" && !line.startsWith("##"));
  const names = (lines.shift() ?? "").split("|").map((name) => name.split("!")[0].trim());
  return lines.map((line) => Object.fromEntries(line.split("|").map((value, index) => [names[index] ?? "", value.trim()])));
}

/** The product code of a game folder's .flavor.info ("wow_classic"), or null. @param {string} text */
export function flavorProduct(text) {
  const product = tableRows(text)[0]?.["Product Flavor"]?.toLowerCase();
  return product && /^[a-z0-9_]{2,40}$/.test(product) ? product : null;
}

/** "5.5.4.71317" for a product in .build.info, or null. The row Battle.net marks active wins. @param {string} text @param {string} product */
export function buildVersion(text, product) {
  const rows = tableRows(text).filter((row) => row.Product?.toLowerCase() === product && /^\d+\.\d+\.\d+/.test(row.Version ?? ""));
  return (rows.find((row) => row.Active === "1") ?? rows[0])?.Version ?? null;
}

/** "5.5.4.71317" is interface 50504. @param {string | null} version */
export function editionFromVersion(version) {
  const match = /^(\d{1,2})\.(\d{1,2})\.(\d{1,2})(?:\.|$)/.exec(version ?? "");
  return match ? editionFromInterface(Number(match[1]) * 10000 + Number(match[2]) * 100 + Number(match[3])) : null;
}

/**
 * The WoW version of a game folder: by its name when the name tells, and for "_classic_" by what Battle.net installed there.
 * @param {string} root the WoW install folder @param {string} flavor the "_xxx_" folder inside it
 * @returns {Promise<import("./game-edition.mjs").GameEdition | null>}
 */
export async function gameFolderEdition(root, flavor) {
  const named = folderEdition(flavor);
  if (named || String(flavor ?? "").toLowerCase() !== "_classic_") return named;
  try {
    const product = flavorProduct(await readFile(join(root, flavor, ".flavor.info"), "utf8"));
    return product ? editionFromVersion(buildVersion(await readFile(join(root, ".build.info"), "utf8"), product)) : null;
  } catch { return null; }
}
