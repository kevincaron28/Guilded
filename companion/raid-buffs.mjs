// Shared planning/observation catalog; generate the addon's Lua copy with
// node scripts/build-raid-buff-catalog.mjs. These are aura families, not promises
// that a class has learned a spell or that a party aura covers a whole raid.
// WoW Forever only (docs/plans/FOREVER_ONLY_REMOVAL.md): Forever uses the Classic Era aura ids, provisionally.
export const BUFF_SOURCES = {
  era: "https://github.com/rgd87/LibClassicDurations/blob/master/classAbilities.lua",
  tbc: "https://github.com/WeakAuras/WeakAuras2/blob/main/WeakAurasTemplates/TriggerTemplatesDataTBC.lua",
  mists: "https://github.com/WeakAuras/WeakAuras2/blob/main/WeakAurasTemplates/TriggerTemplatesDataMists.lua"
};
// labels: [English, French, German, Spanish]. Extra fields (all optional):
//   need: "mana"   only players with a mana bar need it (Arcane Intellect, Divine Spirit)
//   blessing: true a paladin blessing: each paladin gives one, so a player needs as many as there are paladins
//   talent: true   only a talented caster has it, so it is never required
//   best: [ids]    the top ranks a level 60 caster has; any other listed id is a lower rank
const buff = (key, [label, french, german, spanish], classes, spells, scope = "target", extra = {}) => ({ key, label, french, german, spanish, classes, spells, scope, ...extra });
const classic = [
  buff("sta", ["Fortitude", "Robustesse", "Seelenstärke", "Entereza"], ["PRIEST"], [1243, 1244, 1245, 2791, 10937, 10938, 21562, 21564], "target", { best: [10938, 21564] }),
  buff("int", ["Arcane intellect", "Intelligence des arcanes", "Arkane Intelligenz", "Intelecto Arcano"], ["MAGE"], [1459, 1460, 1461, 10156, 10157, 23028], "target", { need: "mana", best: [10157, 23028] }),
  buff("wild", ["Mark / Gift of the Wild", "Marque / Don du fauve", "Mal / Gabe der Wildnis", "Marca / Don de lo Salvaje"], ["DRUID"], [1126, 5232, 5234, 6756, 8907, 9884, 9885, 21849, 21850], "target", { best: [9885, 21850] }),
  buff("spirit", ["Divine spirit (talent)", "Esprit divin (talent)", "Göttlicher Willen (Talent)", "Espíritu divino (talento)"], ["PRIEST"], [14752, 14818, 14819, 27841, 27681], "target", { need: "mana", talent: true, best: [27841, 27681] }),
  buff("ap", ["Battle Shout (party)", "Cri de guerre (groupe)", "Schlachtruf (Gruppe)", "Grito de batalla (grupo)"], ["WARRIOR"], [6673, 5242, 6192, 11549, 11550, 11551, 25289], "party"),
  buff("kings", ["Blessing of Kings", "Bénédiction des rois", "Segen der Könige", "Bendición de reyes"], ["PALADIN"], [20217, 25898], "target", { blessing: true }),
  buff("might", ["Blessing of Might", "Bénédiction de puissance", "Segen der Macht", "Bendición de poderío"], ["PALADIN"], [19740, 19834, 19835, 19836, 19837, 19838, 25291, 25782, 25916], "target", { blessing: true, best: [25291, 25916] }),
  buff("wisdom", ["Blessing of Wisdom", "Bénédiction de sagesse", "Segen der Weisheit", "Bendición de sabiduría"], ["PALADIN"], [19742, 19850, 19852, 19853, 19854, 25290, 25894, 25918], "target", { blessing: true, best: [25290, 25918] }),
  buff("salvation", ["Blessing of Salvation", "Bénédiction de salut", "Segen der Rettung", "Bendición de salvación"], ["PALADIN"], [1038, 25895], "target", { blessing: true }),
  buff("light", ["Blessing of Light", "Bénédiction de lumière", "Segen des Lichts", "Bendición de luz"], ["PALADIN"], [19977, 19978, 19979, 25890], "target", { blessing: true }),
  buff("sanctuary", ["Blessing of Sanctuary", "Bénédiction du sanctuaire", "Segen des Refugiums", "Bendición de santuario"], ["PALADIN"], [20911, 20912, 20913, 25899], "target", { blessing: true })
];
// Optional observations. These effects compete for aura/totem slots, depend on
// party range or come from the world; absence is never a readiness failure.
// Aura IDs (not totem summon IDs), verified against LibClassicDurations on 2026-10-26 and 2026-12-10.
const optional = (key, labels, classes, spells, scope = "party", extra = {}) => ({ ...buff(key, labels, classes, spells, scope, extra), optional: true });
const classicUtility = [
  optional("shadow-prot", ["Shadow Protection", "Protection contre l'Ombre", "Schattenschutz", "Protección contra las Sombras"], ["PRIEST"], [976, 10957, 10958, 27683], "target", { best: [10958, 27683] }),
  optional("thorns", ["Thorns (tanks)", "Épines (tanks)", "Dornen (Tanks)", "Espinas (tanques)"], ["DRUID"], [467, 782, 1075, 8914, 9756, 9910], "target", { best: [9910] }),
  optional("fire-res", ["Fire resistance", "Résistance au feu", "Feuerwiderstand", "Resistencia al Fuego"], ["PALADIN", "SHAMAN"], [19891, 19899, 19900, 8185, 10534, 10535]),
  optional("frost-res", ["Frost resistance", "Résistance au givre", "Frostwiderstand", "Resistencia a la Escarcha"], ["PALADIN", "SHAMAN"], [19888, 19897, 19898, 8182, 10476, 10477]),
  optional("shadow-res", ["Shadow Resistance Aura", "Aura de résistance à l'ombre", "Schattenwiderstandsaura", "Aura de resistencia a las Sombras"], ["PALADIN"], [19876, 19895, 19896]),
  optional("nature-res", ["Nature Resistance Totem", "Totem de résistance à la nature", "Totem des Naturwiderstands", "Tótem de resistencia a la Naturaleza"], ["SHAMAN"], [10596, 10598, 10599]),
  optional("strength-earth", ["Strength of Earth Totem", "Totem de force de la terre", "Totem der Erdstärke", "Tótem de Fuerza de la Tierra"], ["SHAMAN"], [8076, 8162, 8163, 10441, 25362]),
  optional("grace-air", ["Grace of Air Totem", "Totem de grâce aérienne", "Totem der luftgleichen Anmut", "Tótem de Gracia del Aire"], ["SHAMAN"], [8836, 10626, 25360]),
  optional("mana-spring", ["Mana Spring Totem", "Totem Fontaine de mana", "Totem der Manaquelle", "Tótem Fuente de maná"], ["SHAMAN"], [5677, 10491, 10493, 10494]),
  optional("healing-stream", ["Healing Stream Totem", "Totem guérisseur", "Totem des heilenden Flusses", "Tótem Corriente de sanación"], ["SHAMAN"], [5672, 6371, 6372, 10460, 10461]),
  optional("stoneskin", ["Stoneskin Totem", "Totem de peau de pierre", "Totem der Steinhaut", "Tótem Piel de piedra"], ["SHAMAN"], [8072, 8156, 8157, 10403, 10404, 10405])
];
const classicWorld = [
  // Do not treat Chronoboon's suspended aura IDs as active world buffs.
  optional("dragonslayer", ["Rallying Cry of the Dragonslayer", "Cri de ralliement du tueur de dragons", "Sammelruf des Drachentöters", "Grito de guerra del Cazadragones"], [], [22888], "world"),
  optional("zandalar", ["Spirit of Zandalar", "Esprit des Zandalar", "Geist der Zandalar", "Espíritu de Zandalar"], [], [24425], "world"),
  optional("warchief", ["Warchief's Blessing", "Bénédiction du chef de guerre", "Segen des Kriegshäuptlings", "Bendición del Jefe de Guerra"], [], [16609], "world"),
  optional("songflower", ["Songflower Serenade", "Sérénade de Chanteflor", "Liedblumenserenade", "Serenata de Flor Cantora"], [], [15366], "world"),
  optional("dire-maul", ["Dire Maul tributes", "Tributs de Hache-Tripes", "Düsterbruch-Tribute", "Tributos de La Masacre"], [], [22817, 22818, 22820], "world"),
  optional("darkmoon", ["Darkmoon Faire fortune", "Destin de Sombrelune", "Dunkelmond-Schicksal", "Fortuna de la Luna Negra"], [], [23768, 23736, 23737, 23738, 23766, 23767, 23769], "world")
];
// Mists Classic raid buff families (as before 7 November 2026): each covers the whole group.
const mists = [
  buff("sta", ["Stamina", "Endurance", "Ausdauer", "Aguante"], ["PRIEST", "WARRIOR"], [21562, 469], "group"),
  buff("int", ["Arcane Brilliance", "Illumination des arcanes", "Arkane Brillanz", "Luminosidad Arcana"], ["MAGE"], [1459], "group"),
  buff("stats", ["Primary stats", "Caractéristiques principales", "Primärwerte", "Estadísticas principales"], ["DRUID", "PALADIN", "MONK"], [1126, 20217, 117666], "group"),
  buff("ap", ["Attack power", "Puissance d'attaque", "Angriffskraft", "Poder de ataque"], ["WARRIOR", "HUNTER", "DEATHKNIGHT"], [6673, 19506, 57330], "group"),
  buff("might", ["Blessing of Might", "Bénédiction de puissance", "Segen der Macht", "Bendición de poderío"], ["PALADIN"], [19740], "group"),
  buff("tiger", ["Legacy of the White Tiger", "Héritage du Tigre blanc", "Vermächtnis des Weißen Tigers", "Legado del Tigre Blanco"], ["MONK"], [116781], "group")
];
// Retail (Midnight) raid buffs (as before 7 November 2026): each covers the whole group.
const retail = [
  buff("ap", ["Attack power", "Puissance d'attaque", "Angriffskraft", "Poder de ataque"], ["WARRIOR"], [6673], "group"),
  buff("sta", ["Stamina", "Endurance", "Ausdauer", "Aguante"], ["PRIEST"], [21562], "group"),
  buff("int", ["Intellect", "Intelligence", "Intelligenz", "Intelecto"], ["MAGE"], [1459], "group"),
  buff("vers", ["Versatility", "Polyvalence", "Vielseitigkeit", "Versatilidad"], ["DRUID"], [1126], "group"),
  buff("mast", ["Mastery", "Maîtrise", "Meisterschaft", "Maestría"], ["SHAMAN"], [462854], "group"),
  buff("move", ["Movement", "Déplacement", "Bewegung", "Movimiento"], ["EVOKER"], [381748, 381758, 381732, 381741, 381746, 381750, 381749, 381751, 381752, 381753, 381754, 381756, 381757], "group")
];
export const BUFF_CATALOGS = {
  forever: { provisional: true, source: BUFF_SOURCES.era, buffs: [...classic, ...classicUtility, ...classicWorld] },
  // Classic Era runs in game only (the bot refuses its uploads); its catalog is the one Forever copies.
  "classic-era": { provisional: false, source: BUFF_SOURCES.era, buffs: [...classic, ...classicUtility, ...classicWorld] },
  // Shared base/rank ids plus client-resolved spell names recognize later TBC ranks. Unresolved or hidden names
  // remain unknown, never assumed equivalent (as before 7 November 2026).
  "classic-tbc": { provisional: false, source: BUFF_SOURCES.tbc, buffs: [...classic, ...classicUtility] },
  "classic-mists": { provisional: false, source: BUFF_SOURCES.mists, buffs: mists },
  retail: { provisional: false, source: "addon/Guilded/Modules/ConsumableData.lua (before 7 November 2026)", buffs: retail }
};
export function raidBuffCatalog(edition) {
  return Object.hasOwn(BUFF_CATALOGS, edition) ? BUFF_CATALOGS[edition] : null;
}
