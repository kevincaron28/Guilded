// Trash Pull's talents: from level 10 a hero earns one point a level (51 at level 60), spent in three trees of their class.
// A tree's rows open at 0, 5, 10 and 15 points spent in it, like an MMO's talent trees; the last talent of each tree is a
// one-point keystone. Tree and talent names are original.
import type { HeroId, Text } from "../play/engine";

const t = (en: string, fr: string): Text => ({ en, fr });

/** What one rank of a talent gives. */
export type Effect = "dmg" | "crit" | "haste" | "hp" | "armor" | "regen" | "speed" | "area" | "pickup" | "xp" | "gold" | "luck"
  | "second_wind" | "opening" | "reroll" | "chest_heal";
export const PER_RANK: Record<Effect, number> = {
  dmg: 3, crit: 2, haste: 2, hp: 4, armor: 1, regen: 4, speed: 3, area: 5, pickup: 15, xp: 3, gold: 5, luck: 3,
  second_wind: 1, opening: 1, reroll: 1, chest_heal: 1
};
export const EFFECT_TEXT: Record<Effect, (n: number) => Text> = {
  dmg: (n) => t(`+${n}% damage`, `+${n} % de dégâts`),
  crit: (n) => t(`+${n}% chance to hit twice`, `+${n} % de chances de frapper deux fois`),
  haste: (n) => t(`-${n}% cooldown`, `-${n} % de temps de recharge`),
  hp: (n) => t(`+${n}% max Health`, `+${n} % de Santé max`),
  armor: (n) => t(`+${n} armour`, `+${n} d'armure`),
  regen: (n) => t(`+${n} Health a minute`, `+${n} de Santé par minute`),
  speed: (n) => t(`+${n}% speed`, `+${n} % de vitesse`),
  area: (n) => t(`+${n}% area`, `+${n} % de zone`),
  pickup: (n) => t(`+${n}% pickup range`, `+${n} % de portée de ramassage`),
  xp: (n) => t(`+${n}% experience`, `+${n} % d'expérience`),
  gold: (n) => t(`+${n}% gold`, `+${n} % d'or`),
  luck: (n) => t(`+${n}% better loot`, `+${n} % de meilleur butin`),
  second_wind: () => t("Once a stage, rise again with 40% Health", "Une fois par étape, relève-toi avec 40 % de Santé"),
  opening: () => t("Your class weapon starts at level 2", "L'arme de ta classe commence au niveau 2"),
  reroll: () => t("One more reroll each stage", "Une relance de plus par étape"),
  chest_heal: () => t("Elite chests heal 30 more", "Les coffres d'élite soignent 30 de plus")
};

export interface TalentDef { id: string; name: Text; effect: Effect; max: number; row: number }
export interface TreeDef { id: string; name: Text; talents: TalentDef[] }

/** A tree's shape: two 5-rank talents, a 3-rank and a 5-rank, a 3-rank, then a 1-rank keystone. */
const SHAPE: { row: number; max: number }[] = [{ row: 0, max: 5 }, { row: 0, max: 5 }, { row: 1, max: 3 }, { row: 1, max: 5 }, { row: 2, max: 3 }, { row: 3, max: 1 }];
export const ROW_POINTS = 5;

function tree(id: string, name: Text, talents: [string, string, string, Effect][]): TreeDef {
  return { id, name, talents: talents.map(([key, en, fr, effect], i) => ({ id: `${id}.${key}`, name: t(en, fr), effect, ...SHAPE[i]! })) };
}

export const TREES: Record<HeroId, [TreeDef, TreeDef, TreeDef]> = {
  warrior: [
    tree("warrior.blade", t("Blademaster", "Maître-lame"), [["edge", "Honed Edge", "Fil aiguisé", "dmg"], ["sweep", "Wide Sweep", "Large balayage", "area"], ["pace", "Battle Pace", "Rythme de combat", "haste"], ["deep", "Deep Wounds", "Plaies profondes", "crit"], ["drill", "Drill Sergeant", "Sergent instructeur", "xp"], ["opener", "First Blood", "Premier sang", "opening"]]),
    tree("warrior.rage", t("Berserker", "Berserker"), [["fury", "Red Fury", "Furie rouge", "dmg"], ["frenzy", "Frenzy", "Frénésie", "haste"], ["charge", "Headlong", "Tête baissée", "speed"], ["blood", "Bloodthirst", "Soif de sang", "regen"], ["loot", "Spoils of War", "Butin de guerre", "gold"], ["rise", "Unbowed", "Insoumis", "second_wind"]]),
    tree("warrior.bulwark", t("Bulwark", "Rempart"), [["plate", "Plated", "Blindé", "armor"], ["vigor", "Vigor", "Vigueur", "hp"], ["second", "Second Breath", "Second souffle", "regen"], ["stance", "Iron Stance", "Posture de fer", "hp"], ["grip", "Iron Grip", "Poigne de fer", "pickup"], ["chest", "Quartermaster", "Intendant", "chest_heal"]])
  ],
  paladin: [
    tree("paladin.dawn", t("Dawnlight", "Lumière de l'aube"), [["glow", "Inner Glow", "Lueur intérieure", "regen"], ["halo", "Halo", "Halo", "area"], ["grace", "Grace", "Grâce", "hp"], ["sear", "Searing Light", "Lumière brûlante", "dmg"], ["tithe", "Tithe", "Dîme", "gold"], ["rise", "Martyr's Return", "Retour du martyr", "second_wind"]]),
    tree("paladin.aegis", t("Aegis", "Égide"), [["shield", "Shield Wall", "Mur de bouclier", "armor"], ["oath", "Oath", "Serment", "hp"], ["steady", "Steadfast", "Inébranlable", "regen"], ["bastion", "Bastion", "Bastion", "hp"], ["reach", "Long Arm", "Bras long", "pickup"], ["chest", "Almoner", "Aumônier", "chest_heal"]]),
    tree("paladin.zeal", t("Zeal", "Zèle"), [["verdict", "Verdict", "Verdict", "dmg"], ["swift", "Swift Judgment", "Jugement prompt", "haste"], ["crusade", "Crusade", "Croisade", "speed"], ["wrath", "Holy Wrath", "Courroux sacré", "crit"], ["study", "Devotion", "Dévotion", "xp"], ["opener", "Kindled Lantern", "Lanterne allumée", "opening"]])
  ],
  hunter: [
    tree("hunter.marks", t("Marksman", "Tireur d'élite"), [["aim", "Steady Aim", "Visée stable", "dmg"], ["eye", "Hawk Eye", "Œil de faucon", "crit"], ["draw", "Quick Draw", "Tir rapide", "haste"], ["lethal", "Lethal Shots", "Tirs mortels", "crit"], ["track", "Tracking", "Pistage", "xp"], ["opener", "Bone Fletching", "Empennage d'os", "opening"]]),
    tree("hunter.trap", t("Trapper", "Trappeur"), [["spikes", "Barbed Spikes", "Pointes barbelées", "area"], ["snare", "Snare Craft", "Art du collet", "dmg"], ["scout", "Scout", "Éclaireur", "speed"], ["kit", "Field Kit", "Trousse de campagne", "regen"], ["skins", "Skinner", "Dépeceur", "gold"], ["reroll", "Second Look", "Second regard", "reroll"]]),
    tree("hunter.wild", t("Wildstrider", "Arpenteur sauvage"), [["hide", "Thick Hide", "Cuir épais", "armor"], ["stride", "Long Stride", "Grandes enjambées", "speed"], ["lungs", "Deep Lungs", "Poumons profonds", "hp"], ["forage", "Forager", "Glaneur", "pickup"], ["luck", "Lucky Find", "Trouvaille", "luck"], ["rise", "Feign Death", "Mort feinte", "second_wind"]])
  ],
  rogue: [
    tree("rogue.shadow", t("Shadow", "Ombre"), [["sneak", "Sneak", "Furtivité", "speed"], ["ambush", "Ambush", "Embuscade", "crit"], ["vanish", "Slip Away", "Esquive", "regen"], ["dark", "Darkness", "Ténèbres", "crit"], ["pockets", "Light Fingers", "Doigts agiles", "gold"], ["rise", "Cheat Death", "Tromper la mort", "second_wind"]]),
    tree("rogue.venom", t("Venom", "Venin"), [["coat", "Coated Blades", "Lames enduites", "dmg"], ["quick", "Quick Hands", "Mains rapides", "haste"], ["fumes", "Fumes", "Vapeurs", "area"], ["toxin", "Deadly Toxin", "Toxine mortelle", "dmg"], ["study", "Alchemist", "Alchimiste", "xp"], ["opener", "Sharpened Set", "Jeu affûté", "opening"]]),
    tree("rogue.duel", t("Duelist", "Duelliste"), [["parry", "Parry", "Parade", "armor"], ["riposte", "Riposte", "Riposte", "dmg"], ["footwork", "Footwork", "Jeu de jambes", "speed"], ["nerve", "Nerve", "Sang-froid", "hp"], ["luck", "Gambler", "Joueur", "luck"], ["reroll", "Marked Deck", "Cartes marquées", "reroll"]])
  ],
  priest: [
    tree("priest.grace", t("Grace", "Grâce"), [["mend", "Mending", "Guérison", "regen"], ["ward", "Ward", "Égide", "hp"], ["calm", "Calm", "Calme", "armor"], ["renew", "Renewal", "Renouveau", "regen"], ["alms", "Alms", "Aumônes", "gold"], ["rise", "Spirit's Return", "Retour de l'esprit", "second_wind"]]),
    tree("priest.radiance", t("Radiance", "Rayonnement"), [["shine", "Shine", "Éclat", "area"], ["smite", "Smite", "Châtiment", "dmg"], ["focus", "Focus", "Concentration", "haste"], ["burst", "Burst of Light", "Éclat de lumière", "dmg"], ["lore", "Lore", "Savoir", "xp"], ["opener", "Bright Orbit", "Orbite lumineuse", "opening"]]),
    tree("priest.umbra", t("Umbra", "Pénombre"), [["whisper", "Whispers", "Murmures", "crit"], ["dread", "Dread", "Effroi", "dmg"], ["drift", "Drift", "Dérive", "speed"], ["siphon", "Siphon", "Siphon", "regen"], ["omens", "Omens", "Présages", "luck"], ["reroll", "Second Sight", "Seconde vue", "reroll"]])
  ],
  shaman: [
    tree("shaman.storm", t("Stormcaller", "Mande-orage"), [["spark", "Spark", "Étincelle", "dmg"], ["surge", "Surge", "Déferlante", "haste"], ["arc", "Arcing", "Arc", "area"], ["thunder", "Thunder", "Tonnerre", "crit"], ["read", "Read the Sky", "Lire le ciel", "xp"], ["opener", "Charged", "Chargé", "opening"]]),
    tree("shaman.earth", t("Earthen", "Terrestre"), [["stone", "Stoneskin", "Peau de pierre", "armor"], ["root", "Rooted", "Enraciné", "hp"], ["shake", "Quake", "Séisme", "area"], ["bedrock", "Bedrock", "Socle", "hp"], ["ore", "Prospector", "Prospecteur", "gold"], ["chest", "Earth's Bounty", "Don de la terre", "chest_heal"]]),
    tree("shaman.tide", t("Tidebinder", "Lieur des marées"), [["flow", "Flow", "Flux", "regen"], ["current", "Current", "Courant", "speed"], ["pull", "Undertow", "Ressac", "pickup"], ["spring", "Spring", "Source", "regen"], ["luck", "Tide's Gift", "Don des marées", "luck"], ["rise", "Ancestral Return", "Retour ancestral", "second_wind"]])
  ],
  mage: [
    tree("mage.ember", t("Ember", "Braise"), [["kindle", "Kindle", "Attiser", "dmg"], ["ignite", "Ignite", "Embraser", "crit"], ["blaze", "Blaze", "Brasier", "area"], ["inferno", "Inferno", "Fournaise", "dmg"], ["study", "Studious", "Studieux", "xp"], ["opener", "Hot Start", "Départ brûlant", "opening"]]),
    tree("mage.rime", t("Rime", "Givre"), [["chill", "Chill", "Frisson", "armor"], ["ice", "Ice Barrier", "Barrière de glace", "hp"], ["shatter", "Shatter", "Éclatement", "crit"], ["frostbite", "Frostbite", "Engelure", "area"], ["glint", "Glint", "Reflet", "luck"], ["rise", "Ice Block", "Bloc de glace", "second_wind"]]),
    tree("mage.runes", t("Runes", "Runes"), [["quick", "Quickened", "Accéléré", "haste"], ["blink", "Blink", "Transfert", "speed"], ["draw", "Draw", "Attraction", "pickup"], ["flux", "Flux", "Flux", "haste"], ["coin", "Conjured Coin", "Pièce conjurée", "gold"], ["reroll", "Foresight", "Prescience", "reroll"]])
  ],
  warlock: [
    tree("warlock.hex", t("Hexes", "Maléfices"), [["curse", "Curse", "Malédiction", "dmg"], ["rot", "Rot", "Pourriture", "haste"], ["drain", "Drain", "Drain", "regen"], ["doom", "Doom", "Funeste", "dmg"], ["tomes", "Forbidden Tomes", "Tomes interdits", "xp"], ["opener", "Sown Spikes", "Pointes semées", "opening"]]),
    tree("warlock.pact", t("Pacts", "Pactes"), [["blood", "Blood Pact", "Pacte de sang", "hp"], ["fel", "Dark Vigor", "Vigueur sombre", "regen"], ["ward", "Shadow Ward", "Garde d'ombre", "armor"], ["soul", "Soul Link", "Lien d'âme", "hp"], ["toll", "Toll", "Péage", "gold"], ["rise", "Soulstone", "Pierre d'âme", "second_wind"]]),
    tree("warlock.ruin", t("Ruin", "Ruine"), [["ash", "Ashfall", "Pluie de cendres", "area"], ["ruin", "Ruin", "Ruine", "crit"], ["haunt", "Haunt", "Hantise", "speed"], ["cata", "Cataclysm", "Cataclysme", "area"], ["omen", "Dark Omen", "Sombre présage", "luck"], ["reroll", "Bargain", "Marché", "reroll"]])
  ],
  druid: [
    tree("druid.thorn", t("Thornwild", "Ronce sauvage"), [["thorns", "Thorns", "Épines", "dmg"], ["bramble", "Bramble", "Roncier", "area"], ["claw", "Claw", "Griffe", "crit"], ["wild", "Wildness", "Sauvagerie", "dmg"], ["lore", "Old Lore", "Vieux savoir", "xp"], ["opener", "Sprouting", "Bourgeon", "opening"]]),
    tree("druid.grove", t("Grove", "Bosquet"), [["bloom", "Bloom", "Floraison", "regen"], ["bark", "Barkskin", "Écorce", "armor"], ["seed", "Seedling", "Semis", "hp"], ["regrow", "Regrowth", "Repousse", "regen"], ["gather", "Gatherer", "Cueilleur", "gold"], ["rise", "Rebirth", "Renaissance", "second_wind"]]),
    tree("druid.moon", t("Moonfall", "Chute-de-lune"), [["moon", "Moonlight", "Clair de lune", "crit"], ["star", "Starfall", "Pluie d'étoiles", "haste"], ["owl", "Night Owl", "Hibou de nuit", "speed"], ["tide", "Moon Tide", "Marée lunaire", "pickup"], ["luck", "Moon's Favour", "Faveur de la lune", "luck"], ["reroll", "Stargazer", "Astronome", "reroll"]])
  ]
};

/** Talent points at a level: one a level from 10 (51 at 60). */
export const talentPoints = (level: number): number => Math.max(0, level - 9);

export type Ranks = Record<string, number>;

const treeSpent = (tree: TreeDef, ranks: Ranks): number => tree.talents.reduce((n, x) => n + (ranks[x.id] ?? 0), 0);
export const spentPoints = (hero: HeroId, ranks: Ranks): number => TREES[hero].reduce((n, tree) => n + treeSpent(tree, ranks), 0);
export const treePoints = treeSpent;

/** Whether one more point can go into a talent (points left, its row open, not at its last rank). */
export function canLearn(hero: HeroId, level: number, ranks: Ranks, talentId: string): boolean {
  for (const tree of TREES[hero]) {
    const talent = tree.talents.find((x) => x.id === talentId);
    if (!talent) continue;
    if (spentPoints(hero, ranks) >= talentPoints(level)) return false;
    if ((ranks[talentId] ?? 0) >= talent.max) return false;
    return treeSpent(tree, ranks) >= talent.row * ROW_POINTS;
  }
  return false;
}

/** The sum of every learned rank by effect. */
export function talentTotals(hero: HeroId, ranks: Ranks): Record<Effect, number> {
  const out = Object.fromEntries(Object.keys(PER_RANK).map((k) => [k, 0])) as Record<Effect, number>;
  for (const tree of TREES[hero]) for (const x of tree.talents) out[x.effect] += (ranks[x.id] ?? 0) * PER_RANK[x.effect];
  return out;
}

/** Gold a talent reset costs at a level, in copper (an MMO's respec fee, kept small). */
export const resetPrice = (level: number): number => 100 * Math.max(1, level) * 5;
