// The Auction House style category tree of the crafting orders browser (12 December 2026, docs/plans/CRAFTING_ORDERS_BROWSE.md).
// Every recipe the game has goes in exactly one leaf, from the item's class, subclass and equip slot in the client tables
// (Item.db2) or, for an enchant, from the slot in its spell name. The addon (Data/Reagents.lua) and the bot (data/recipes/
// catalog.json, for the phone app) read the same generated list, so both show the same tree.
//
// A leaf is a path of two or three English labels; translations live in the addon's Locale.lua and the phone's i18n.

const ARMOR_SLOTS = { 1: "Head", 3: "Shoulders", 5: "Chest", 20: "Chest", 6: "Waist", 7: "Legs", 8: "Feet", 9: "Wrists", 10: "Hands" };
const ARMOR_TYPES = { 1: "Cloth", 2: "Leather", 3: "Mail", 4: "Plate" };
const ENCHANT_SLOTS = {
  "2h weapon": "Two-hand weapon", weapon: "Weapon", chest: "Chest", boots: "Boots", bracer: "Bracer", gloves: "Gloves",
  cloak: "Cloak", shield: "Shield", "off-hand": "Off-hand", necklace: "Necklace"
};

/** Every leaf, in the order the tree shows them. The index in this list is what the generated data stores. */
export const CATEGORIES = [
  ["Weapons", "One-handed"], ["Weapons", "Two-handed"], ["Weapons", "Ranged"], ["Weapons", "Other"],
  ["Projectiles", "Arrows"], ["Projectiles", "Bullets"],
  ...["Cloth", "Leather", "Mail", "Plate"].flatMap((type) =>
    ["Head", "Shoulders", "Chest", "Waist", "Legs", "Feet", "Wrists", "Hands", "Other"].map((slot) => ["Armor", type, slot])),
  ["Armor", "Cloaks"], ["Armor", "Shields"], ["Armor", "Jewelry and trinkets"], ["Armor", "Off-hand"], ["Armor", "Shirts"],
  ["Armor", "Relics"], ["Armor", "Other"],
  ["Consumables", "Potions"], ["Consumables", "Elixirs"], ["Consumables", "Flasks"], ["Consumables", "Food and drink"],
  ["Consumables", "Bandages"], ["Consumables", "Explosives"], ["Consumables", "Devices"], ["Consumables", "Item enhancements"],
  ["Consumables", "Scrolls"], ["Consumables", "Other"],
  ...["Weapon", "Two-hand weapon", "Chest", "Boots", "Bracer", "Gloves", "Cloak", "Shield", "Off-hand", "Necklace", "Tinkers", "Other"]
    .map((slot) => ["Enchants", slot]),
  ["Bags", "Bags"], ["Bags", "Reagent bags"], ["Bags", "Special bags"],
  ["Trade goods", "Parts"], ["Trade goods", "Metal and stone"], ["Trade goods", "Cloth"], ["Trade goods", "Leather"],
  ["Trade goods", "Elemental"], ["Trade goods", "Rods and oils"], ["Trade goods", "Other"],
  ["Miscellaneous", "Fireworks and toys"], ["Miscellaneous", "Gadgets"], ["Miscellaneous", "Stations and furniture"], ["Miscellaneous", "Other"]
];

const INDEX = new Map(CATEGORIES.map((path, i) => [path.join("/"), i]));
const at = (...path) => {
  const i = INDEX.get(path.join("/"));
  if (i === undefined) throw new Error(`no category ${path.join("/")}`);
  return i;
};

/**
 * The leaf of one recipe. `item` is { key, name, cls, sub, slot } (cls/sub/slot from Item.db2; an enchant has a negative key
 * and no item). Returns the index into CATEGORIES.
 */
export function categorize({ key, name = "", cls, sub, slot }) {
  const lower = String(name).toLowerCase();
  if (key < 0) {
    if (lower.startsWith("tinker")) return at("Enchants", "Tinkers");
    const m = /^enchant (.+?) -/.exec(lower);
    const leaf = m && ENCHANT_SLOTS[m[1]];
    return leaf ? at("Enchants", leaf) : at("Enchants", "Other");
  }
  cls = Number(cls); sub = Number(sub); slot = Number(slot);
  // Stations a profession builds (Forever: Alchemy Laboratory, Fermenter, Fishing Hut, ...) sit in "Other" classes: by name first.
  if (/\b(laboratory|fermenter|workbench|hut|rack|greenhouse|hybridizer|chair|candle|field guide|fish bowl|anvil|forge)\b/.test(lower) &&
      !(cls === 2 || cls === 4)) return at("Miscellaneous", "Stations and furniture");
  if (cls === 2) {
    if ([0, 4, 7, 13, 15].includes(sub)) return at("Weapons", "One-handed");
    if ([1, 5, 6, 8, 10].includes(sub)) return at("Weapons", "Two-handed");
    if ([2, 3, 16, 18, 19].includes(sub)) return at("Weapons", "Ranged");
    return at("Weapons", "Other");
  }
  // Arrows and bullets (shot, shells) under their own top category, like the Classic auction house (in-game test, 12 Dec 2026).
  if (cls === 6) return at("Projectiles", sub === 2 ? "Arrows" : "Bullets");
  // Quivers and ammo pouches are containers (class 11), like the game's own bags: not weapons.
  if (cls === 11) return at("Bags", "Special bags");
  if (cls === 4) {
    if (slot === 16) return at("Armor", "Cloaks");
    if (sub === 6 || slot === 14) return at("Armor", "Shields");
    if (ARMOR_TYPES[sub]) return at("Armor", ARMOR_TYPES[sub], ARMOR_SLOTS[slot] || "Other");
    if ([2, 11, 12].includes(slot)) return at("Armor", "Jewelry and trinkets");
    if (slot === 23) return at("Armor", "Off-hand");
    if (slot === 4) return at("Armor", "Shirts");
    if (slot === 28 || [7, 8, 9, 10].includes(sub)) return at("Armor", "Relics");
    return at("Armor", "Other");
  }
  if (cls === 0) {
    if (sub === 7 || /\bbandage\b/.test(lower)) return at("Consumables", "Bandages");
    if (sub === 5) return at("Consumables", "Food and drink");
    if (sub === 3 || /^flask\b/.test(lower)) return at("Consumables", "Flasks");
    if (sub === 2 || /\belixir\b/.test(lower)) return at("Consumables", "Elixirs");
    if (sub === 1 || /\b(potion|draught)\b/.test(lower)) return at("Consumables", "Potions");
    if (sub === 0 && /\b(bomb|dynamite|grenade|charge|sheep|explosive)\b/.test(lower)) return at("Consumables", "Explosives");
    if (sub === 14) return at("Consumables", "Devices");
    if (sub === 6 || sub === 15 || /\b(armor kit|sharpening stone|weightstone|oil|spike|scope|spurs|chain|counterweight)\b/.test(lower)) return at("Consumables", "Item enhancements");
    if (sub === 4) return at("Consumables", "Scrolls");
    return at("Consumables", "Other");
  }
  if (cls === 1) {
    if (sub === 0) return at("Bags", "Bags");
    if (sub === 11) return at("Bags", "Reagent bags");
    return at("Bags", "Special bags");
  }
  if (cls === 7) {
    if ([1, 2, 3].includes(sub)) return at("Trade goods", "Parts");
    if (sub === 7) return at("Trade goods", "Metal and stone");
    if (sub === 5) return at("Trade goods", "Cloth");
    if (sub === 6) return at("Trade goods", "Leather");
    if (sub === 10) return at("Trade goods", "Elemental");
    if (sub === 12) return at("Trade goods", "Rods and oils");
    return at("Trade goods", "Other");
  }
  if (cls === 15 && [2, 3].includes(sub)) return at("Miscellaneous", "Fireworks and toys");
  if ((cls === 15 && sub === 4) || cls === 12 || cls === 13) return at("Miscellaneous", "Gadgets");
  return at("Miscellaneous", "Other");
}
