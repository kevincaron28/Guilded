// Editable planning suggestions, not verified encounter requirements. Never infer a
// preset from a title: an officer must choose it, and explicit seat counts win.
// WoW Forever's named raids are those open there (docs/raid-loot/FOREVER_RAID_LOOT_2026-10-25.md). Their role split
// follows what the first clearing guilds brought (aotc.gg, 11 December 2026, docs/RAID_ROLE_SPLITS.md):
// Barrow Deeps 2 healers (9 of the top 10), Hyjal Summit 5 (7 of 10), Onyxia 3 tanks and 8 healers
// (top guilds ran 4-8, guides say about 10). The generic sizes keep the plain split.
import { currentEdition } from "./edition-context.js";
import type { GameEdition } from "./game-edition.js";

const SPLITS = { 10: [2, 2, 6], 20: [2, 4, 14], 25: [2, 5, 18], 30: [2, 6, 22], 40: [2, 8, 30] } as const;
function preset(id: string, name: string, raidSize: keyof typeof SPLITS, editions: readonly GameEdition[] | null,
  split: readonly [number, number, number] = SPLITS[raidSize]) {
  const [tankLimit, healerLimit, dpsLimit] = split;
  return { id, name, raidSize, tankLimit, healerLimit, dpsLimit, editions };
}

export const RAID_PRESETS = [
  preset("barrow", "Barrow Deeps", 10, ["forever"]),
  preset("hyjal", "Hyjal Summit", 20, ["forever"], [2, 5, 13]),
  preset("onyxia", "Onyxia's Lair", 40, ["forever"], [3, 8, 29]),
  // The other WoW versions' raids (docs/plans/OTHER_WOW_VERSIONS.md, S2b), with the plain split of their size: no clearing
  // guilds were studied for them, so officers adjust the seats. Retail gets the generic sizes only (its raids change each season).
  preset("era-mc", "Molten Core", 40, ["classic-era"]),
  preset("era-onyxia", "Onyxia's Lair", 40, ["classic-era"]),
  preset("era-bwl", "Blackwing Lair", 40, ["classic-era"]),
  preset("era-zg", "Zul'Gurub", 20, ["classic-era"]),
  preset("era-aq20", "Ruins of Ahn'Qiraj", 20, ["classic-era"]),
  preset("era-aq40", "Temple of Ahn'Qiraj", 40, ["classic-era"]),
  preset("era-naxx", "Naxxramas", 40, ["classic-era"]),
  preset("tbc-kara", "Karazhan", 10, ["classic-tbc"]),
  preset("tbc-gruul", "Gruul's Lair", 25, ["classic-tbc"]),
  preset("tbc-mag", "Magtheridon's Lair", 25, ["classic-tbc"]),
  preset("tbc-ssc", "Serpentshrine Cavern", 25, ["classic-tbc"]),
  preset("tbc-tk", "Tempest Keep", 25, ["classic-tbc"]),
  preset("tbc-hyjal", "Hyjal Summit", 25, ["classic-tbc"]),
  preset("tbc-bt", "Black Temple", 25, ["classic-tbc"]),
  preset("tbc-za", "Zul'Aman", 10, ["classic-tbc"]),
  preset("tbc-swp", "Sunwell Plateau", 25, ["classic-tbc"]),
  preset("mop-msv", "Mogu'shan Vaults", 25, ["classic-mists"]),
  preset("mop-hof", "Heart of Fear", 25, ["classic-mists"]),
  preset("mop-toes", "Terrace of Endless Spring", 25, ["classic-mists"]),
  preset("mop-tot", "Throne of Thunder", 25, ["classic-mists"]),
  preset("mop-soo", "Siege of Orgrimmar", 25, ["classic-mists"]),
  preset("group10", "10 players", 10, null),
  preset("group20", "20 players", 20, null),
  preset("group25", "25 players", 25, null),
  preset("group30", "30 players", 30, null),
  preset("group40", "40 players", 40, null)
];
export const raidPresetLabel = (p: { name: string; raidSize: number }) => `${p.name} (${p.raidSize})`;
export const raidPresetsForEdition = () => {
  const edition = currentEdition();
  return RAID_PRESETS.filter(row => !row.editions || row.editions.includes(edition));
};

// Takes the id from autocomplete, or a typed name/label that matches exactly one preset.
export function raidPreset(id: string | null | undefined) {
  if (id == null) return null;
  const key = id.trim().toLowerCase();
  const matches = raidPresetsForEdition().filter(row => row.id === key || row.name.toLowerCase() === key || raidPresetLabel(row).toLowerCase() === key);
  if (matches.length !== 1) throw new Error("Unknown raid preset / Modèle de raid inconnu.");
  return matches[0]!;
}

export function raidPresetChoices(query: string) {
  const q = query.trim().toLowerCase();
  return raidPresetsForEdition().filter(row => !q || raidPresetLabel(row).toLowerCase().includes(q))
    .slice(0, 25).map(row => ({ name: raidPresetLabel(row), value: row.id }));
}

export function presetComposition(id: string) {
  const preset = raidPreset(id)!;
  return { raidSize: preset.raidSize, tankLimit: preset.tankLimit, healerLimit: preset.healerLimit, dpsLimit: preset.dpsLimit };
}
