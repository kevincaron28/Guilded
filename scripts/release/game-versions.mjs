// Which CurseForge game versions a file is filed under. One zip can cover several clients (WoW Forever's lists 1.60.1 and
// 1.60.2), so a value is one name or several with commas: "1.60.1,1.60.2".

/** @param {string} value  @returns {string[]} */
export function gameVersionNames(value) {
  const names = [...new Set(String(value ?? "").split(",").map(name => name.trim()).filter(Boolean))];
  if (!names.length) throw new Error("A game version is missing, for example 1.60.1 or 1.60.1,1.60.2.");
  return names;
}

/**
 * CurseForge's id for each name. Every name must be exactly one CurseForge game version, or nothing is uploaded.
 * @param {string[]} names  @param {{ id: number, name: string, gameVersionTypeID?: number }[]} versions
 * @returns {Record<string, number>}
 */
export function gameVersionIds(names, versions) {
  /** @type {Record<string, number>} */
  const ids = {};
  for (const name of new Set(names)) {
    const matches = versions.filter(v => v.name === name);
    if (matches.length !== 1) {
      throw new Error(`Expected exactly one game version named ${name}, found ${matches.length}: ${matches.map(v => `${v.id} (type ${v.gameVersionTypeID})`).join(", ")}`);
    }
    ids[name] = matches[0].id;
  }
  return ids;
}
