// Trash Pull's campaign (docs/plans/TRASH_PULL_CAMPAIGN.md): eight zones on the road from level 1 to 60, each with nine stages
// that end in a dungeon. Original names and art only (owner, 7 December 2026: "Original names, same journey"); the road follows
// the feel of an MMO's levelling journey: a bright forest start, farmland bandits, a haunted wood, a swamp, a desert, snowy
// peaks, a volcano and a blighted land.
// The monsters, bosses and arenas here are added to the engine's lists by addCampaignContent (marked `zone`, so the daily
// crypt never draws them).
import { addCampaignContent, type AttackId, type BossDef, type HazardKind, type MonsterDef, type Text } from "../play/engine";

const t = (en: string, fr: string): Text => ({ en, fr });

// ---- monsters (stats in the daily crypt's scale: before the stage's level and difficulty) ----

type M = Omit<MonsterDef, "zone">;
const mon = (id: string, en: string, fr: string, tier: MonsterDef["tier"], hp: number, speed: number, dmg: number, radius: number, extra: Partial<M> = {}): M =>
  ({ id, name: t(en, fr), tier, hp, speed, dmg, radius, xp: tier === 4 ? 25 : tier === 3 ? 5 : tier === 2 ? 3 : 1, ...extra });
const ranged = (shot: number, bolt: HazardKind, range = 250): Partial<M> => ({ range, shot, bolt });

export const CAMPAIGN_MONSTERS: M[] = [
  // Brightvale
  mon("meadow_wolf", "Meadow Wolf", "Loup des prés", 1, 12, 95, 4, 11, { aim: 20 }),
  mon("candle_digger", "Candle Digger", "Creuseur à chandelle", 1, 14, 72, 4, 10),
  mon("candle_tosser", "Candle Tosser", "Lanceur de chandelles", 2, 18, 60, 4, 10, ranged(4, "fire", 230)),
  mon("bristle_boar", "Bristleback Boar", "Sanglier hérissé", 2, 30, 112, 6, 13, { aim: 34 }),
  mon("thicket_bear", "Thicket Bear", "Ours des fourrés", 3, 62, 58, 9, 18),
  mon("digger_overseer", "Digger Overseer", "Contremaître creuseur", 4, 420, 50, 12, 24),
  // Harrowfields
  mon("harvest_crow", "Harvest Crow", "Corbeau des moissons", 1, 9, 112, 4, 8, { aim: 10 }),
  mon("kerchief_thug", "Dustkerchief Thug", "Brute du Foulard-Poussière", 1, 20, 76, 5, 11),
  mon("kerchief_slinger", "Dustkerchief Slinger", "Frondeur du Foulard-Poussière", 2, 20, 62, 5, 11, ranged(5, "arrow", 260)),
  mon("straw_sentry", "Straw Sentry", "Sentinelle de paille", 2, 38, 55, 7, 13),
  mon("harvest_golem", "Harvest Golem", "Golem des moissons", 3, 76, 45, 10, 20),
  mon("reaper_construct", "Reaper Construct", "Faucheur mécanique", 4, 480, 52, 13, 26),
  // Gloamwood (with the crypt's hounds, archers, spiders and bats)
  mon("gloam_ghoul", "Gloam Ghoul", "Goule du crépuscule", 1, 18, 80, 5, 11),
  mon("night_howler", "Night Howler", "Hurleur nocturne", 3, 50, 116, 9, 15, { aim: 24 }),
  mon("gloam_widow", "Gloam Widow", "Veuve du crépuscule", 2, 26, 95, 6, 13),
  mon("hollow_wraith", "Hollow Wraith", "Spectre creux", 4, 440, 60, 12, 24, ranged(9, "hex", 280)),
  // Mirefen (with the Bog Lurker and the Mire Hag)
  mon("bloodgnat", "Bloodgnat Swarm", "Nuée de moucherons", 1, 8, 122, 4, 8, { aim: 8 }),
  mon("mirejaw", "Mirejaw Snapper", "Gueule-de-vase", 2, 34, 70, 8, 14),
  mon("fen_hexer", "Fen Hexer", "Envoûteur des marais", 2, 22, 60, 5, 11, ranged(5, "hex", 250)),
  mon("moss_hulk", "Moss Hulk", "Colosse de mousse", 4, 520, 46, 14, 28),
  // Sunscar Wastes
  mon("dune_stinger", "Dune Stinger", "Dard des dunes", 1, 16, 86, 5, 11),
  mon("sand_reaver", "Sand Reaver", "Ravageur des sables", 2, 32, 92, 7, 12),
  mon("dust_devil", "Dust Devil", "Diable de poussière", 2, 22, 140, 6, 12, { aim: 14 }),
  mon("sun_zealot", "Sunscar Zealot", "Fanatique du Soleil-Balafre", 2, 24, 62, 6, 11, ranged(6, "fire", 260)),
  mon("sandstone_colossus", "Sandstone Colossus", "Colosse de grès", 4, 560, 42, 15, 29),
  // Frosthollow
  mon("rime_wolf", "Rime Wolf", "Loup de givre", 1, 16, 100, 5, 11, { aim: 20 }),
  mon("frost_wisp", "Frost Wisp", "Feu follet de givre", 1, 12, 104, 4, 9, { aim: 12 }),
  mon("rime_trapper", "Rime Trapper", "Trappeur du givre", 2, 26, 62, 6, 12, ranged(6, "water", 260)),
  mon("rime_brute", "Rime Brute", "Brute de givre", 3, 82, 64, 11, 19),
  mon("frost_giant", "Frost Giant", "Géant du givre", 4, 600, 44, 16, 30),
  // Cinderdeep (with the crypt's imps, cultists and golems)
  mon("magma_hound", "Magma Hound", "Molosse de magma", 2, 30, 126, 7, 12, { aim: 28 }),
  mon("ember_wraith", "Ember Wraith", "Spectre de braise", 3, 40, 70, 8, 13, ranged(7, "fire", 240)),
  mon("molten_giant", "Molten Giant", "Géant de lave", 4, 620, 44, 16, 30),
  // Blightmarch (with the crypt's rats, archers, knights and bats)
  mon("blight_gargoyle", "Blight Gargoyle", "Gargouille de la rouille", 3, 45, 130, 8, 13, { aim: 12 }),
  mon("plaguebearer", "Plaguebearer", "Porte-peste", 2, 30, 60, 6, 12, ranged(6, "hex", 250)),
  mon("stitched_brute", "Stitched Brute", "Brute recousue", 4, 650, 46, 17, 30),
  // Obsidra's Roost (raid)
  mon("roost_whelp", "Roost Whelp", "Dragonnet du perchoir", 1, 10, 118, 5, 10, { aim: 14 }),
  // a boss's "shield": three stand around it, and while one does the boss takes a fifth of the damage (Health set by the boss)
  mon("ward_crystal", "Ward Crystal", "Cristal de garde", 2, 60, 0, 0, 18)
];

/** Monsters' own moves (engine 3.1): a marked slam around the big ones, a wind-up then a rush, three bolts at once, a blast
 * when they fall. The first zone keeps only the boar's rush and the bear's slam (it teaches the game). */
const SKILLS: Record<string, NonNullable<MonsterDef["skill"]>> = {
  thicket_bear: "slam", digger_overseer: "slam", harvest_golem: "slam", reaper_construct: "slam", moss_hulk: "slam", rime_brute: "slam",
  sandstone_colossus: "slam", frost_giant: "slam", molten_giant: "slam", stitched_brute: "slam", straw_sentry: "slam",
  bristle_boar: "charge", night_howler: "charge", mirejaw: "charge", sand_reaver: "charge", magma_hound: "charge", blight_gargoyle: "charge",
  kerchief_slinger: "fan", fen_hexer: "fan", sun_zealot: "fan", rime_trapper: "fan", ember_wraith: "fan", plaguebearer: "fan", hollow_wraith: "fan",
  frost_wisp: "burst", dust_devil: "burst", gloam_ghoul: "burst"
};
for (const m of CAMPAIGN_MONSTERS) if (SKILLS[m.id]) m.skill = SKILLS[m.id];

// ---- bosses: each stage's named foe, the zone's great foe and the dungeon's last boss ----

type B = Omit<BossDef, "zone">;
/** A named foe drawn with a monster's own picture, made bigger (see LOOKS). */
const named = (id: string, en: string, fr: string, hp: number, speed: number, dmg: number, radius: number, attacks: [AttackId, AttackId], extra: Partial<B> = {}): B =>
  ({ id, name: t(en, fr), hp, speed, dmg, radius, attacks, ...extra });

export const CAMPAIGN_BOSSES: B[] = [
  // Brightvale
  named("gnashfang", "Gnashfang the Pack Leader", "Grincecroc, chef de meute", 900, 70, 14, 26, ["dash", "summon"], { adds: "meadow_wolf" }),
  named("waxwick", "Old Waxwick", "Vieux Mèche-de-cire", 1000, 55, 14, 24, ["summon", "nova"], { adds: "candle_digger", shot: "fire" }),
  named("tusker", "Tusker the Unbroken", "Défenseur l'Indompté", 1100, 60, 16, 28, ["dash", "leap"]),
  named("burrowmaw", "Burrowmaw", "Gueule-de-terrier", 1150, 50, 16, 30, ["leap", "bog"]),
  named("candlelord", "Taper the Candle-King", "Bougie, roi des chandelles", 1200, 55, 15, 26, ["barrage", "summon"], { adds: "candle_tosser" }),
  named("old_bristleback", "Old Bristleback", "Vieux Dos-Hérissé", 1900, 62, 20, 40, ["dash", "leap"]),
  named("foreman_grisk", "Foreman Grisk", "Contremaître Grisk", 2100, 52, 20, 38, ["barrage", "summon"], { adds: "candle_digger", phases: [["barrage", "summon"], ["barrage", "summon", "soak"], ["soak", "summon", "barrage"]] }),
  // Harrowfields
  named("redcrest", "Redcrest the Thief", "Crête-Rouge le voleur", 1250, 72, 16, 24, ["dash", "spikes"], { shot: "arrow" }),
  named("strawmaw", "Strawmaw", "Gueule-de-paille", 1300, 50, 17, 28, ["summon", "bog"], { adds: "harvest_crow" }),
  named("mother_corvia", "Mother Corvia", "Mère Corvia", 1300, 60, 16, 26, ["summon", "barrage"], { adds: "harvest_crow" }),
  named("big_hob", "Big Hob Ironhand", "Gros Hob Main-de-fer", 1450, 55, 19, 30, ["leap", "summon"], { adds: "kerchief_thug" }),
  named("dusty_dalla", "Dusty Dalla", "Dalla la Poussiéreuse", 1400, 65, 17, 24, ["spikes", "dash"], { shot: "arrow" }),
  named("harvest_reaper", "The Harvest Reaper", "Le Faucheur des moissons", 1950, 52, 20, 42, ["fire_ring", "barrage"]),
  named("captain_saltbeard", "Captain Saltbeard", "Capitaine Barbe-de-sel", 2250, 55, 21, 38, ["barrage", "summon"], { adds: "kerchief_slinger", phases: [["barrage", "summon"], ["shield", "barrage", "summon"], ["soak", "barrage", "shield"]] }),
  // Gloamwood
  named("rotgut", "Rotgut", "Tripe-Pourrie", 1450, 60, 17, 26, ["summon", "bog"], { adds: "gloam_ghoul" }),
  named("silkmother", "Silkmother Vey", "Mère-Soie Vey", 1500, 62, 17, 26, ["webs", "spiderlings"]),
  named("greymane", "Greymane the Howler", "Crin-Gris le hurleur", 1600, 80, 19, 28, ["dash", "summon"], { adds: "night_howler" }),
  named("sexton_mord", "Sexton Mord", "Fossoyeur Mord", 1600, 55, 18, 26, ["summon", "spikes"], { adds: "bone_archer", shot: "hex" }),
  named("the_hollow_one", "The Hollow One", "Le Creux", 1500, 56, 18, 30, ["nova", "barrage"], { shot: "hex", phases: [["nova", "barrage"], ["safe", "nova", "barrage"], ["safe", "barrage", "shield"]] }),
  // Mirefen
  named("gulpjaw", "Gulpjaw", "Gobe-Tout", 1750, 55, 20, 32, ["leap", "tide"]),
  named("hexmother_ula", "Hexmother Ula", "Mère-Sort Ula", 1750, 55, 19, 28, ["spikes", "summon"], { adds: "fen_hexer", shot: "hex" }),
  named("the_droning", "The Droning", "Le Bourdon", 1800, 75, 18, 26, ["summon", "dash"], { adds: "bloodgnat" }),
  named("mossback", "Mossback", "Dos-de-mousse", 1900, 48, 21, 34, ["bog", "leap"]),
  named("old_snapper", "Old Snapper", "Vieux Claqueur", 1900, 60, 21, 32, ["whirlpool", "dash"], { phases: [["whirlpool", "dash"], ["soak", "whirlpool", "dash"], ["soak", "dash", "safe"]] }),
  // Sunscar Wastes
  named("dunehide", "Dunehide", "Cuir-des-dunes", 1950, 62, 21, 28, ["dash", "summon"], { adds: "dune_stinger" }),
  named("whirling_kesh", "Whirling Kesh", "Kesh le Tourbillon", 1950, 85, 20, 26, ["dash", "nova"], { shot: "fire" }),
  named("prophet_azim", "Prophet Azim", "Prophète Azim", 2000, 55, 21, 26, ["fire_ring", "summon"], { adds: "sun_zealot" }),
  named("rattletail", "Rattletail", "Queue-Crécelle", 2100, 70, 22, 30, ["spikes", "leap"], { shot: "arrow" }),
  named("sandmaw", "Sandmaw", "Gueule-de-sable", 2200, 50, 23, 36, ["leap", "barrage"]),
  named("queen_sekhra", "Queen Sekhra the Stinger", "Reine Sekhra la Piqueuse", 2700, 64, 25, 40, ["spikes", "summon"], { adds: "dune_stinger", shot: "hex" }),
  named("the_sand_king", "The Sand King", "Le Roi des sables", 3100, 52, 27, 44, ["barrage", "nova"], { shot: "fire", phases: [["barrage", "nova"], ["safe", "barrage", "nova"], ["shield", "safe", "barrage"]] }),
  // Frosthollow
  named("whitefang", "Whitefang", "Croc-Blanc", 2200, 85, 22, 28, ["dash", "summon"], { adds: "rime_wolf" }),
  named("shiver", "Shiver", "Frisson", 2200, 70, 21, 26, ["nova", "summon"], { adds: "frost_wisp", shot: "water" }),
  named("trapper_hrolf", "Trapper Hrolf", "Trappeur Hrolf", 2300, 60, 22, 28, ["spikes", "webs"], { shot: "water" }),
  named("avalanche", "Avalanche", "Avalanche", 2400, 50, 24, 36, ["leap", "barrage"]),
  named("icehowl", "Icehowl", "Hurlegivre", 2450, 70, 24, 34, ["dash", "whirlpool"]),
  named("hrimgar", "Hrimgar the Frostbound", "Hrimgar le Lié-au-givre", 2900, 55, 27, 44, ["leap", "nova"], { shot: "water" }),
  named("ilsabet", "Ilsabet the Cryomancer", "Ilsabet la Cryomancienne", 3300, 58, 28, 38, ["nova", "barrage"], { shot: "water", phases: [["nova", "barrage"], ["shield", "nova", "barrage"], ["safe", "soak", "nova"]] }),
  // Trash Pull 1.3's Frost Crypt (campaign/frostCrypt.ts), the winter event's arena: its keeper, under the glacier
  named("hoarfrost_warden", "The Hoarfrost Warden", "Le Gardien du frimas", 3200, 55, 27, 42, ["nova", "summon"], { adds: "frost_wisp", shot: "water", phases: [["nova", "summon"], ["safe", "nova", "summon"], ["shield", "soak", "nova"]] }),
  // Cinderdeep
  named("cinderpaw", "Cinderpaw", "Patte-de-cendre", 2450, 85, 24, 28, ["dash", "summon"], { adds: "magma_hound" }),
  named("brother_soot", "Brother Soot", "Frère Suie", 2500, 55, 24, 26, ["fire_ring", "imps"]),
  named("slagheart", "Slagheart", "Cœur-de-scorie", 2600, 45, 26, 36, ["barrage", "bog"]),
  named("the_kindled", "The Kindled", "L'Embrasé", 2600, 65, 25, 30, ["nova", "summon"], { adds: "ember_wraith", shot: "fire" }),
  named("ashmaw", "Ashmaw", "Gueule-de-cendre", 2700, 55, 26, 36, ["leap", "fire_ring"]),
  named("forgemaster_kragg", "Forgemaster Kragg", "Maître-forge Kragg", 3500, 52, 30, 40, ["barrage", "summon"], { adds: "rust_golem", phases: [["barrage", "summon"], ["soak", "barrage", "summon"], ["shield", "soak", "barrage"]] }),
  // Blightmarch
  named("gristle", "Gristle", "Cartilage", 2700, 60, 26, 30, ["summon", "bog"], { adds: "gloam_ghoul" }),
  named("plaguewing", "Plaguewing", "Aile-de-peste", 2750, 85, 25, 28, ["dash", "bats"]),
  named("deacon_vile", "Deacon Vile", "Diacre Vil", 2800, 55, 26, 26, ["spikes", "summon"], { adds: "plaguebearer", shot: "hex" }),
  named("the_ossified", "The Ossified", "L'Ossifié", 2900, 50, 27, 32, ["summon", "barrage"], { adds: "bone_archer" }),
  named("rotmother", "Rotmother", "Mère-Pourriture", 3000, 50, 28, 34, ["bog", "nova"], { shot: "hex" }),
  named("stitched_colossus", "The Stitched Colossus", "Le Colosse recousu", 3600, 46, 31, 46, ["leap", "summon"], { adds: "plaguebearer" }),
  named("archlich_morvane", "Archlich Morvane", "Archiliche Morvane", 4000, 55, 32, 38, ["nova", "barrage"], { shot: "hex", phases: [["nova", "barrage"], ["shield", "nova", "barrage"], ["safe", "soak", "shield"]] }),
  // the raids (co-op, level 60): attacks change with each third of their Health
  // The Searing Depths
  named("cindermaw", "Cindermaw the Houndlord", "Gueule-Cendre, seigneur des molosses", 6000, 70, 26, 40, ["summon", "dash"],
    { adds: "magma_hound", shot: "fire", phases: [["summon", "dash"], ["summon", "dash", "soak"], ["spread", "summon", "dash"]] }),
  named("baron_smolder", "Baron Smolder", "Baron Fumerolle", 5500, 55, 24, 36, ["leap", "nova"],
    { shot: "fire", phases: [["leap", "nova"], ["spread", "leap", "nova"], ["spread", "safe", "leap"]] }),
  named("steward_ashveil", "Steward Ashveil", "Intendant Voile-de-cendre", 5500, 50, 22, 34, ["summon", "leap"],
    { adds: "ash_cultist", shot: "fire", phases: [["summon", "leap"], ["shield", "spikes", "leap"], ["nova", "summon", "leap"]] }),
  named("pyrrhos", "Pyrrhos, Lord of Cinders", "Pyrrhos, seigneur des braises", 7500, 40, 24, 50, ["fire_ring", "leap"],
    { adds: "ember_wraith", shot: "fire", phases: [["fire_ring", "leap"], ["summon", "fire_ring", "leap"], ["safe", "spread", "meteor"]] }),
  // Obsidra's Roost
  named("whelpmaster_grubb", "Whelpmaster Grubb", "Grubb, maître des dragonnets", 5500, 75, 30, 32, ["summon", "dash"],
    { adds: "roost_whelp", phases: [["summon", "dash"], ["summon", "leap", "dash"], ["summon", "soak", "meteor"]] }),
  named("overseer_vrakk", "Overseer Vrakk", "Surveillant Vrakk", 6000, 55, 27, 38, ["spikes", "leap"],
    { adds: "barrow_knight", shot: "arrow", phases: [["spikes", "leap"], ["spikes", "soak", "leap"], ["spread", "spikes", "leap"]] }),
  named("chromara", "Chromara the Many-Scaled", "Chromara aux mille écailles", 6000, 58, 22, 44, ["nova", "barrage"],
    { shot: "hex", phases: [["nova", "barrage"], ["shield", "nova", "barrage"], ["spread", "nova", "leap"]] }),
  named("obsidra", "Obsidra, Broodmother of the Roost", "Obsidra, mère de la couvée", 8500, 60, 25, 52, ["dash", "leap"],
    { adds: "roost_whelp", shot: "fire", phases: [["dash", "leap"], ["safe", "summon", "barrage"], ["fire_ring", "spread", "safe"]] }),
  // The Hollow Crown
  named("gatewarden_vorn", "Gatewarden Vorn", "Vorn, gardien de la porte", 9000, 48, 34, 48, ["summon", "leap"],
    { adds: "barrow_knight", phases: [["summon", "leap"], ["shield", "meteor", "leap"], ["spread", "meteor", "summon"]] }),
  named("matron_vexis", "Matron Vexis", "Matrone Vexis", 11500, 62, 32, 44, ["webs", "spiderlings"],
    { shot: "hex", phases: [["webs", "spiderlings"], ["spread", "webs", "spiderlings"], ["soak", "spread", "spiderlings"]] }),
  named("sireth", "Sireth of the Drowned Choir", "Sireth du chœur noyé", 10000, 52, 33, 40, ["whirlpool", "tide"],
    { shot: "water", phases: [["whirlpool", "tide"], ["safe", "tide", "bog"], ["whirlpool", "spread", "meteor"]] }),
  named("king_malcor", "King Malcor the Hollow", "Le roi Malcor le Creux", 15000, 55, 36, 46, ["barrage", "summon"],
    { adds: "ember_wraith", shot: "fire", phases: [["barrage", "summon"], ["shield", "meteor", "summon"], ["soak", "spread", "safe"]] }),
  // The Sunken Court (1.4): a step above the Hollow Crown, and the raid's own two moves, "undertow" and "rift"
  named("sir_coralmere", "Sir Coralmere, Knight of the Gate", "Sire Coralmer, chevalier de la porte", 12000, 50, 36, 46, ["summon", "leap"],
    { adds: "barrow_knight", shot: "water", phases: [["summon", "leap"], ["rift", "summon", "leap"], ["undertow", "rift", "spread"]] }),
  named("the_twice_drowned", "The Twice-Drowned", "Le Deux-fois-Noyé", 12500, 55, 37, 44, ["whirlpool", "tide"],
    { shot: "water", phases: [["whirlpool", "tide"], ["undertow", "whirlpool", "soak"], ["undertow", "tide", "safe"]] }),
  named("gorrlo_tidecaller", "Gorrlo the Tidecaller", "Gorrlo l'Appel-des-marées", 13000, 48, 38, 50, ["summon", "barrage"],
    { adds: "mirejaw", shot: "water", phases: [["summon", "barrage"], ["rift", "summon", "barrage"], ["rift", "meteor", "summon"]] }),
  named("queen_velassa", "Queen Velassa the Tide-Crowned", "La reine Velassa, couronnée des marées", 17500, 56, 40, 48, ["rift", "barrage"],
    { adds: "fen_hexer", shot: "water", phases: [["rift", "barrage"], ["shield", "undertow", "rift"], ["undertow", "spread", "safe"]] })
];

/**
 * The picture of a named foe that has no art of its own: a monster's picture, drawn this many times its usual size.
 * Bosses with their own art (and the daily crypt's five) are not listed.
 */
export const LOOKS: Record<string, { sprite: string; scale: number }> = {
  gnashfang: { sprite: "meadow_wolf", scale: 2.4 }, waxwick: { sprite: "candle_digger", scale: 2.5 }, tusker: { sprite: "bristle_boar", scale: 2.2 },
  burrowmaw: { sprite: "thicket_bear", scale: 1.7 }, candlelord: { sprite: "candle_tosser", scale: 2.6 },
  redcrest: { sprite: "kerchief_thug", scale: 2.2 }, strawmaw: { sprite: "straw_sentry", scale: 2.2 }, mother_corvia: { sprite: "harvest_crow", scale: 3.2 },
  big_hob: { sprite: "kerchief_thug", scale: 2.7 }, dusty_dalla: { sprite: "kerchief_slinger", scale: 2.2 },
  rotgut: { sprite: "gloam_ghoul", scale: 2.4 }, silkmother: { sprite: "gloam_widow", scale: 2.1 }, greymane: { sprite: "night_howler", scale: 1.9 },
  sexton_mord: { sprite: "ash_cultist", scale: 2.2 }, the_hollow_one: { sprite: "hollow_wraith", scale: 1.3 },
  gulpjaw: { sprite: "mirejaw", scale: 2.3 }, hexmother_ula: { sprite: "fen_hexer", scale: 2.5 }, the_droning: { sprite: "bloodgnat", scale: 3.4 },
  mossback: { sprite: "moss_hulk", scale: 1.2 }, old_snapper: { sprite: "mirejaw", scale: 2.4 },
  dunehide: { sprite: "sand_reaver", scale: 2.3 }, whirling_kesh: { sprite: "dust_devil", scale: 2.3 }, prophet_azim: { sprite: "sun_zealot", scale: 2.4 },
  rattletail: { sprite: "dune_stinger", scale: 2.8 }, sandmaw: { sprite: "sandstone_colossus", scale: 1.25 },
  whitefang: { sprite: "rime_wolf", scale: 2.5 }, shiver: { sprite: "frost_wisp", scale: 2.9 }, trapper_hrolf: { sprite: "rime_trapper", scale: 2.3 },
  avalanche: { sprite: "rime_brute", scale: 1.9 }, icehowl: { sprite: "rime_brute", scale: 1.8 }, hoarfrost_warden: { sprite: "frost_giant", scale: 1.4 },
  cinderpaw: { sprite: "magma_hound", scale: 2.3 }, brother_soot: { sprite: "ash_cultist", scale: 2.2 }, slagheart: { sprite: "rust_golem", scale: 1.8 },
  the_kindled: { sprite: "ember_wraith", scale: 2.3 }, ashmaw: { sprite: "molten_giant", scale: 1.2 },
  gristle: { sprite: "gloam_ghoul", scale: 2.7 }, plaguewing: { sprite: "blight_gargoyle", scale: 2.2 }, deacon_vile: { sprite: "plaguebearer", scale: 2.4 },
  the_ossified: { sprite: "barrow_knight", scale: 2.0 }, rotmother: { sprite: "stitched_brute", scale: 1.15 },
  gatewarden_vorn: { sprite: "stitched_brute", scale: 1.7 }, matron_vexis: { sprite: "gloam_widow", scale: 4.4 },
  sireth: { sprite: "fen_hexer", scale: 3.6 }, king_malcor: { sprite: "hollow_wraith", scale: 2.1 },
  cindermaw: { sprite: "magma_hound", scale: 3.0 }, baron_smolder: { sprite: "ember_wraith", scale: 2.8 },
  steward_ashveil: { sprite: "ash_cultist", scale: 2.8 }, pyrrhos: { sprite: "molten_giant", scale: 1.7 },
  whelpmaster_grubb: { sprite: "candle_digger", scale: 3.2 }, overseer_vrakk: { sprite: "barrow_knight", scale: 2.5 },
  // The Sunken Court (painted on the raid sheet; these are only the stand-ins if it is missing)
  sir_coralmere: { sprite: "barrow_knight", scale: 2.9 }, the_twice_drowned: { sprite: "bog_lurker", scale: 3.1 },
  gorrlo_tidecaller: { sprite: "moss_hulk", scale: 1.6 }, queen_velassa: { sprite: "mire_hag", scale: 2.0 }
};

// ---- arenas (floors, walls, stones and light: mobile/scripts/gen-play-art.mjs and render.ts) ----

export const CAMPAIGN_ARENAS: { id: string; name: Text }[] = [
  { id: "vale", name: t("Brightvale", "Clairval") },
  { id: "fields", name: t("Harrowfields", "Champs-Herses") },
  { id: "gloam", name: t("Gloamwood", "Bois-Crépuscule") },
  { id: "fen", name: t("Mirefen", "Fange-Marais") },
  { id: "dunes", name: t("Sunscar Wastes", "Désert du Soleil-Balafre") },
  { id: "frost", name: t("Frosthollow", "Creux-de-Givre") },
  { id: "cinder", name: t("Cinderdeep", "Gouffre-Braise") },
  { id: "blight", name: t("Blightmarch", "Marche-Rouille") },
  // Trash Pull 1.3's Frost Crypt (Frosthollow's floor, walls and stones until it has its own)
  { id: "frost_crypt", name: t("The Frost Crypt", "La crypte de givre") },
  // the raids with their own ground (24 Dec 2026)
  { id: "sunken_court", name: t("The Sunken Court", "La Cour engloutie") },
  { id: "roost", name: t("Obsidra's Roost", "Le perchoir d'Obsidra") },
  { id: "hollow_crown", name: t("The Hollow Crown", "La Couronne creuse") }
];

let added = false;
/** Put the campaign's monsters, bosses and arenas into the engine's lists (once). */
export function ensureCampaignContent(): void {
  if (added) return;
  addCampaignContent({ monsters: CAMPAIGN_MONSTERS, bosses: CAMPAIGN_BOSSES, arenas: CAMPAIGN_ARENAS });
  added = true;
}

// ---- zones and stages ----

/** hunt: a named foe at the end; hold: survive to the end (no boss); elite: a tougher named foe; zone: the zone's great foe; dungeon: the last stage. */
export type StageKind = "hunt" | "hold" | "elite" | "zone" | "dungeon" | "raid";

export interface StageDef {
  id: string; kind: StageKind; name: Text; story: Text;
  /** The level of the stage's monsters (the hero should be about this level). */
  level: number;
  arena: string;
  /** Named foe (absent on "hold" stages). */
  boss?: string;
  /** Seconds until the boss comes, and the stage's length. */
  bossAt: number; length: number;
}

export interface ZoneDef {
  id: string; name: Text; blurb: Text; levels: [number, number];
  /** The zone's monsters by tier (1 fodder, 2 fighters, 3 heavies) and its elites. */
  pool: { 1: string[]; 2: string[]; 3: string[]; elite: string[] };
  arena: string; dungeon: Text;
  stages: StageDef[];
  /** The zone's colour on the map and cards. */
  color: string;
}

/** Boss time and stage length up to 0.9 (seconds): the timeline the spawn schedule is written on. */
const LENGTH_0_9: Record<StageKind, [number, number]> = { hunt: [120, 255], hold: [999, 180], elite: [150, 270], zone: [180, 300], dungeon: [210, 345], raid: [75, 420] };
/** Shorter runs (owner, 9 Dec 2026: about 1:30-2:00 a stage, not ~3:00): the boss comes this much sooner, and the spawn
 * schedule before it is squeezed by the same factor (progress.ts stageWaves), so a stage keeps its fights, kills and XP,
 * only faster. The time after the boss comes is unchanged. A hold is squeezed whole. */
export const WAVE_PACE: Record<StageKind, number> = { hunt: 0.55, hold: 0.6, elite: 0.55, zone: 0.5, dungeon: 0.45, raid: 1 };
/** The one-minute fights (Kevin, 24 December 2026): the boss lands at 0:42 and the minute is up at 1:00, with a short overtime;
 * a hold is exactly a minute; a zone's great foe comes at 1:00. Dungeons and raids keep their length (co-op shares them). */
export const ONE_MINUTE: Partial<Record<StageKind, [number, number]>> = { hunt: [42, 72], hold: [999, 60], elite: [42, 74], zone: [60, 100] };
const LENGTH = Object.fromEntries(Object.entries(LENGTH_0_9).map(([kind, [bossAt, length]]) => {
  const pace = WAVE_PACE[kind as StageKind], minute = ONE_MINUTE[kind as StageKind];
  if (minute) return [kind, minute];
  return [kind, kind === "hold" ? [bossAt, Math.round(length * pace)] : [Math.round(bossAt * pace), Math.round(bossAt * pace) + length - bossAt]];
})) as Record<StageKind, [number, number]>;

function zone(id: string, name: Text, blurb: Text, levels: [number, number], arena: string, dungeonArena: string, dungeon: Text, color: string,
  pool: ZoneDef["pool"], stages: [StageKind, string | undefined, Text, Text][]): ZoneDef {
  const [lo, hi] = levels;
  return {
    id, name, blurb, levels, pool, arena, dungeon, color,
    stages: stages.map(([kind, boss, stageName, story], i) => {
      const [bossAt, length] = LENGTH[kind];
      return { id: `${id}-${i + 1}`, kind, name: stageName, story, level: Math.round(lo + ((hi - lo) * i) / (stages.length - 1)), arena: kind === "dungeon" ? dungeonArena : arena, ...(boss ? { boss } : {}), bossAt, length };
    })
  };
}

export const ZONES: ZoneDef[] = [
  zone("brightvale", t("Brightvale", "Clairval"), t("Green hills and a quiet abbey town, until the candle diggers broke out of the old mine.", "Des collines vertes et un bourg paisible, jusqu'à ce que les creuseurs à chandelle sortent de la vieille mine."),
    [1, 10], "vale", "crypt", t("The Candle Mine", "La mine aux chandelles"), "#7cc46a",
    { 1: ["meadow_wolf", "candle_digger"], 2: ["candle_tosser", "bristle_boar"], 3: ["thicket_bear"], elite: ["digger_overseer"] }, [
      ["hunt", "gnashfang", t("Wolves at the Fence", "Des loups à la clôture"), t("A pack has been taking the abbey's sheep. Find the leader.", "Une meute vole les moutons de l'abbaye. Trouve son chef.")],
      ["hold", undefined, t("Hold the Mill Road", "Tenir la route du moulin"), t("Diggers swarm the road. Keep it open until the wagons pass.", "Les creuseurs envahissent la route. Tiens-la ouverte jusqu'au passage des charrettes.")],
      ["hunt", "waxwick", t("Old Waxwick", "Vieux Mèche-de-cire"), t("A digger with a candle as tall as he is leads the raids.", "Un creuseur à la chandelle aussi grande que lui mène les raids.")],
      ["elite", "tusker", t("The Unbroken Boar", "Le sanglier indompté"), t("No hunter has brought down Tusker. Be the first.", "Aucun chasseur n'a abattu Défenseur. Sois le premier.")],
      ["hold", undefined, t("Night at the Abbey", "Nuit à l'abbaye"), t("The abbey bells ring all night. Stand at the gate.", "Les cloches sonnent toute la nuit. Garde la porte.")],
      ["hunt", "burrowmaw", t("Burrowmaw", "Gueule-de-terrier"), t("Something huge is digging under the farms.", "Quelque chose d'énorme creuse sous les fermes.")],
      ["hunt", "candlelord", t("The Candle-King", "Le roi des chandelles"), t("The diggers crowned a king. Snuff him out.", "Les creuseurs ont couronné un roi. Éteins-le.")],
      ["zone", "old_bristleback", t("Old Bristleback", "Vieux Dos-Hérissé"), t("The oldest boar of the vale has gone mad with mine dust.", "Le plus vieux sanglier du val est devenu fou à cause de la poussière de la mine.")],
      ["dungeon", "foreman_grisk", t("The Candle Mine", "La mine aux chandelles"), t("Go down the mine and end Foreman Grisk's digging for good.", "Descends dans la mine et mets fin pour de bon aux fouilles du contremaître Grisk.")]
    ]),
  zone("harrowfields", t("Harrowfields", "Champs-Herses"), t("Golden farmland where the Dustkerchief gang robs every wagon and the harvest machines have turned on their makers.", "Des terres dorées où la bande du Foulard-Poussière pille chaque charrette et où les machines des moissons se sont retournées contre leurs maîtres."),
    [10, 20], "fields", "flooded", t("Saltbeard's Cove", "La crique de Barbe-de-sel"), "#e0b84a",
    { 1: ["harvest_crow", "kerchief_thug"], 2: ["kerchief_slinger", "straw_sentry"], 3: ["harvest_golem"], elite: ["reaper_construct"] }, [
      ["hunt", "redcrest", t("Wanted: Redcrest", "Recherché : Crête-Rouge"), t("The gang's quickest thief has a price on his head.", "Le voleur le plus rapide de la bande a la tête mise à prix.")],
      ["hold", undefined, t("Guard the Granary", "Garder le grenier"), t("The thieves want the winter grain. They won't get it.", "Les voleurs veulent le grain de l'hiver. Ils ne l'auront pas.")],
      ["hunt", "strawmaw", t("The Walking Scarecrow", "L'épouvantail qui marche"), t("A scarecrow left its pole. Crows follow it everywhere.", "Un épouvantail a quitté son piquet. Les corbeaux le suivent partout.")],
      ["elite", "big_hob", t("Big Hob Ironhand", "Gros Hob Main-de-fer"), t("The gang's muscle guards their camp by the river.", "Le gros bras de la bande garde leur camp près de la rivière.")],
      ["hold", undefined, t("The Long Harvest", "La longue moisson"), t("The machines march on the farmhouse. Hold until dawn.", "Les machines marchent sur la ferme. Tiens jusqu'à l'aube.")],
      ["hunt", "mother_corvia", t("Mother Corvia", "Mère Corvia"), t("A crow the size of a cart nests in the old windmill.", "Un corbeau grand comme une charrette niche dans le vieux moulin.")],
      ["hunt", "dusty_dalla", t("Dusty Dalla", "Dalla la Poussiéreuse"), t("Dalla knows where the gang's hideout is. Make her talk.", "Dalla sait où se cache la bande. Fais-la parler.")],
      ["zone", "harvest_reaper", t("The Harvest Reaper", "Le Faucheur des moissons"), t("The biggest harvest machine ever built is mowing down the fields.", "La plus grande machine des moissons jamais construite fauche les champs.")],
      ["dungeon", "captain_saltbeard", t("Saltbeard's Cove", "La crique de Barbe-de-sel"), t("The gang answers to a pirate hiding in a sea cave. Sink his plans.", "La bande obéit à un pirate caché dans une grotte marine. Coule ses plans.")]
    ]),
  zone("gloamwood", t("Gloamwood", "Bois-Crépuscule"), t("A forest where the sun never quite rises. The dead walk, and something howls at the manor.", "Une forêt où le soleil ne se lève jamais vraiment. Les morts marchent et quelque chose hurle au manoir."),
    [20, 30], "gloam", "ossuary", t("Ravenhold Manor", "Le manoir de Corbeaufort"), "#7a6cc8",
    { 1: ["gloam_ghoul", "bat"], 2: ["grave_hound", "bone_archer", "gloam_widow"], 3: ["night_howler"], elite: ["hollow_wraith", "mire_hag"] }, [
      ["hunt", "rotgut", t("The Hungry Dead", "Les morts affamés"), t("Ghouls have dug up the village graveyard. Their leader is fat on it.", "Des goules ont retourné le cimetière du village. Leur chef s'en est gavé.")],
      ["hold", undefined, t("The Lantern Road", "La route des lanternes"), t("Walk the travellers through the wood. Keep the dark away.", "Escorte les voyageurs à travers le bois. Repousse l'obscurité.")],
      ["hunt", "silkmother", t("Silkmother Vey", "Mère-Soie Vey"), t("The webs are getting thicker every night.", "Les toiles s'épaississent chaque nuit.")],
      ["elite", "greymane", t("Greymane the Howler", "Crin-Gris le hurleur"), t("The howling has a name. Hunt it under the full moon.", "Le hurlement a un nom. Traque-le sous la pleine lune.")],
      ["hold", undefined, t("Siege of the Chapel", "Le siège de la chapelle"), t("The villagers hide in the chapel. Hold the doors.", "Les villageois se cachent dans la chapelle. Tiens les portes.")],
      ["hunt", "sexton_mord", t("Sexton Mord", "Fossoyeur Mord"), t("The gravedigger has been raising what he buries.", "Le fossoyeur relève ce qu'il enterre.")],
      ["hunt", "the_hollow_one", t("The Hollow One", "Le Creux"), t("A shape with no face haunts the crossroads.", "Une silhouette sans visage hante le carrefour.")],
      ["zone", "mother_ysolde", t("The Web Mother", "La mère des toiles"), t("Silkmother Vey was only a daughter. Her mother waits below.", "Mère-Soie Vey n'était qu'une fille. Sa mère attend en dessous.")],
      ["dungeon", "countess_vael", t("Ravenhold Manor", "Le manoir de Corbeaufort"), t("The countess of the manor rules the wood from her iron crypt.", "La comtesse du manoir règne sur le bois depuis sa crypte de fer.")]
    ]),
  zone("mirefen", t("Mirefen", "Fange-Marais"), t("A steaming swamp of sunken ruins, snapping jaws and hexers who speak to the water.", "Un marais fumant de ruines englouties, de mâchoires qui claquent et d'envoûteurs qui parlent à l'eau."),
    [30, 38], "fen", "flooded", t("The Sunken Idol", "L'idole engloutie"), "#5fa88e",
    { 1: ["bloodgnat", "bog_lurker"], 2: ["mirejaw", "fen_hexer"], 3: ["storm_harpy"], elite: ["moss_hulk", "mire_hag"] }, [
      ["hunt", "gulpjaw", t("Gulpjaw", "Gobe-Tout"), t("The ferryman's boat was swallowed whole. Find what did it.", "La barque du passeur a été avalée tout rond. Trouve le coupable.")],
      ["hold", undefined, t("The Stilt Village", "Le village sur pilotis"), t("The water rises and the swamp comes with it.", "L'eau monte et le marais avec elle.")],
      ["hunt", "hexmother_ula", t("Hexmother Ula", "Mère-Sort Ula"), t("The hexers obey an old witch in the reeds.", "Les envoûteurs obéissent à une vieille sorcière dans les roseaux.")],
      ["elite", "the_droning", t("The Droning", "Le Bourdon"), t("A cloud of gnats with one mind. Burn it out.", "Un nuage de moucherons avec un seul esprit. Brûle-le.")],
      ["hold", undefined, t("Fog on the Water", "Brouillard sur l'eau"), t("You can't see them coming. You can hear them.", "Tu ne les vois pas venir. Tu les entends.")],
      ["hunt", "mossback", t("Mossback", "Dos-de-mousse"), t("An island just stood up and walked away.", "Une île vient de se lever et de partir.")],
      ["hunt", "old_snapper", t("Old Snapper", "Vieux Claqueur"), t("The biggest jaw in the fen guards the way to the idol.", "La plus grande mâchoire du marais garde le chemin de l'idole.")],
      ["zone", "drowned_warden", t("The Drowned Warden", "Le Gardien noyé"), t("The warden of the sunken prison still does his rounds.", "Le gardien de la prison engloutie fait toujours sa ronde.")],
      ["dungeon", "old_grimjaw", t("The Sunken Idol", "L'idole engloutie"), t("The bog king sits on the idol's throne. Take it back.", "Le roi des tourbières siège sur le trône de l'idole. Reprends-le.")]
    ]),
  zone("sunscar", t("Sunscar Wastes", "Désert du Soleil-Balafre"), t("Endless dunes, buried tombs and a cult that worships the burning sky.", "Des dunes sans fin, des tombeaux ensevelis et un culte qui vénère le ciel brûlant."),
    [38, 46], "dunes", "ossuary", t("Tomb of the Sand King", "Le tombeau du Roi des sables"), "#e08a3a",
    { 1: ["dune_stinger", "crypt_rat"], 2: ["sand_reaver", "dust_devil", "sun_zealot"], 3: ["rust_golem"], elite: ["sandstone_colossus"] }, [
      ["hunt", "dunehide", t("Dunehide", "Cuir-des-dunes"), t("The reavers' chief raids the caravans at noon.", "Le chef des ravageurs attaque les caravanes à midi.")],
      ["hold", undefined, t("The Last Oasis", "La dernière oasis"), t("Every thirsty thing in the desert wants this water.", "Tout ce qui a soif dans le désert veut cette eau.")],
      ["hunt", "whirling_kesh", t("Whirling Kesh", "Kesh le Tourbillon"), t("A dust devil that laughs. Catch it if you can.", "Un diable de poussière qui rit. Attrape-le si tu peux.")],
      ["elite", "prophet_azim", t("Prophet Azim", "Prophète Azim"), t("The cult's prophet calls fire from the sky.", "Le prophète du culte fait tomber le feu du ciel.")],
      ["hold", undefined, t("The Sandstorm", "La tempête de sable"), t("The storm hides an army. Stand fast.", "La tempête cache une armée. Tiens bon.")],
      ["hunt", "rattletail", t("Rattletail", "Queue-Crécelle"), t("Hear the rattle and it's already too late.", "Quand tu entends la crécelle, il est déjà trop tard.")],
      ["hunt", "sandmaw", t("Sandmaw", "Gueule-de-sable"), t("A colossus guards the tomb's door.", "Un colosse garde la porte du tombeau.")],
      ["zone", "queen_sekhra", t("Queen Sekhra", "Reine Sekhra"), t("The stingers have a queen, and she is angry.", "Les dards ont une reine, et elle est furieuse.")],
      ["dungeon", "the_sand_king", t("Tomb of the Sand King", "Le tombeau du Roi des sables"), t("The cult woke the Sand King. Put him back to sleep.", "Le culte a réveillé le Roi des sables. Rendors-le.")]
    ]),
  zone("frosthollow", t("Frosthollow", "Creux-de-Givre"), t("Snowbound peaks where the wolves are white, the brutes are huge and a cryomancer freezes the passes shut.", "Des sommets enneigés où les loups sont blancs, les brutes énormes et une cryomancienne gèle les cols."),
    [46, 52], "frost", "frost", t("The Glacier Vault", "Le caveau du glacier"), "#8fd0ee",
    { 1: ["rime_wolf", "frost_wisp"], 2: ["rime_trapper", "storm_harpy"], 3: ["rime_brute"], elite: ["frost_giant"] }, [
      ["hunt", "whitefang", t("Whitefang", "Croc-Blanc"), t("The pack hunts the mountain road. Their alpha is white as snow.", "La meute chasse sur la route de montagne. Leur alpha est blanc comme neige.")],
      ["hold", undefined, t("The Frozen Pass", "Le col gelé"), t("Hold the pass while the miners dig out the road.", "Tiens le col pendant que les mineurs dégagent la route.")],
      ["hunt", "shiver", t("Shiver", "Frisson"), t("A wisp that steals the warmth from campfires.", "Un feu follet qui vole la chaleur des feux de camp.")],
      ["elite", "trapper_hrolf", t("Trapper Hrolf", "Trappeur Hrolf"), t("The trapper sells furs, and travellers go missing.", "Le trappeur vend des fourrures, et des voyageurs disparaissent.")],
      ["hold", undefined, t("Whiteout", "Blanc total"), t("The blizzard blinds you. They come anyway.", "Le blizzard t'aveugle. Ils viennent quand même.")],
      ["hunt", "avalanche", t("Avalanche", "Avalanche"), t("A brute so big the mountain shakes when it walks.", "Une brute si grosse que la montagne tremble quand elle marche.")],
      ["hunt", "icehowl", t("Icehowl", "Hurlegivre"), t("Its howl freezes the lakes. Silence it.", "Son hurlement gèle les lacs. Fais-le taire.")],
      ["zone", "hrimgar", t("Hrimgar the Frostbound", "Hrimgar le Lié-au-givre"), t("The brutes follow a king bound in living ice.", "Les brutes suivent un roi pris dans la glace vivante.")],
      ["dungeon", "ilsabet", t("The Glacier Vault", "Le caveau du glacier"), t("Ilsabet freezes the passes from a vault inside the glacier.", "Ilsabet gèle les cols depuis un caveau au cœur du glacier.")]
    ]),
  zone("cinderdeep", t("Cinderdeep", "Gouffre-Braise"), t("A volcano hollowed into a forge city, where the ash never stops falling.", "Un volcan creusé en cité-forge, où la cendre ne cesse jamais de tomber."),
    [52, 57], "cinder", "cinder", t("The Molten Forge", "La forge en fusion"), "#e2553a",
    { 1: ["cinder_imp", "crypt_rat"], 2: ["magma_hound", "ash_cultist"], 3: ["ember_wraith", "rust_golem"], elite: ["molten_giant"] }, [
      ["hunt", "cinderpaw", t("Cinderpaw", "Patte-de-cendre"), t("The forge's hounds have a master. Find him in the ash.", "Les molosses de la forge ont un maître. Trouve-le dans la cendre.")],
      ["hold", undefined, t("The Ash Road", "La route de cendre"), t("Ash falls like snow. The imps come with it.", "La cendre tombe comme la neige. Les diablotins avec elle.")],
      ["hunt", "brother_soot", t("Brother Soot", "Frère Suie"), t("A cultist who walked out of the fire unburnt.", "Un cultiste sorti du feu sans une brûlure.")],
      ["elite", "slagheart", t("Slagheart", "Cœur-de-scorie"), t("A golem with molten slag for a heart.", "Un golem avec de la scorie en fusion pour cœur.")],
      ["hold", undefined, t("The Eruption", "L'éruption"), t("The mountain wakes. Survive until it sleeps again.", "La montagne s'éveille. Survis jusqu'à ce qu'elle se rendorme.")],
      ["hunt", "the_kindled", t("The Kindled", "L'Embrasé"), t("The wraiths gather around one brighter flame.", "Les spectres se rassemblent autour d'une flamme plus vive.")],
      ["hunt", "ashmaw", t("Ashmaw", "Gueule-de-cendre"), t("A giant of lava blocks the forge gate.", "Un géant de lave bloque la porte de la forge.")],
      ["zone", "ember_abbot", t("The Ember Abbot", "L'Abbé des braises"), t("The cult's abbot preaches fire from the volcano's mouth.", "L'abbé du culte prêche le feu depuis la bouche du volcan.")],
      ["dungeon", "forgemaster_kragg", t("The Molten Forge", "La forge en fusion"), t("Kragg forges an army of golems. Break his hammer.", "Kragg forge une armée de golems. Brise son marteau.")]
    ]),
  zone("blightmarch", t("Blightmarch", "Marche-Rouille"), t("A land of rot and red rust where the archlich raises the dead faster than you can bury them.", "Une terre de pourriture et de rouille où l'archiliche relève les morts plus vite qu'on ne les enterre."),
    [57, 60], "blight", "crypt", t("The Ashen Necropolis", "La nécropole cendrée"), "#a3c43a",
    { 1: ["crypt_rat", "gloam_ghoul", "bat"], 2: ["plaguebearer", "bone_archer"], 3: ["blight_gargoyle", "barrow_knight"], elite: ["stitched_brute"] }, [
      ["hunt", "gristle", t("Gristle", "Cartilage"), t("The first thing you meet on the march is hungry.", "La première chose que tu croises sur la marche a faim.")],
      ["hold", undefined, t("The Rust Wall", "Le mur de rouille"), t("The last living town is behind this wall. Hold it.", "La dernière ville vivante est derrière ce mur. Tiens-le.")],
      ["hunt", "plaguewing", t("Plaguewing", "Aile-de-peste"), t("A gargoyle spreads the blight from the towers.", "Une gargouille répand la rouille depuis les tours.")],
      ["elite", "deacon_vile", t("Deacon Vile", "Diacre Vil"), t("The archlich's preacher brings the plague to the wells.", "Le prêcheur de l'archiliche apporte la peste aux puits.")],
      ["hold", undefined, t("The Dead March", "La marche des morts"), t("An army of the dead marches on the wall.", "Une armée de morts marche sur le mur.")],
      ["hunt", "the_ossified", t("The Ossified", "L'Ossifié"), t("A knight turned to bone leads the archers.", "Un chevalier changé en os mène les archers.")],
      ["hunt", "rotmother", t("Rotmother", "Mère-Pourriture"), t("She stitches the brutes together. Cut the thread.", "Elle recoud les brutes. Coupe le fil.")],
      ["zone", "stitched_colossus", t("The Stitched Colossus", "Le Colosse recousu"), t("Rotmother's last work is the size of a house.", "La dernière œuvre de Mère-Pourriture est grande comme une maison.")],
      ["dungeon", "archlich_morvane", t("The Ashen Necropolis", "La nécropole cendrée"), t("Morvane waits on her throne of ash. End the march.", "Morvane attend sur son trône de cendre. Mets fin à la marche.")]
    ])
];

export const stageById = (id: string): { zone: ZoneDef; stage: StageDef; index: number } | null => {
  for (const zone of [...ZONES, ...RAIDS]) { const index = zone.stages.findIndex((s) => s.id === id); if (index >= 0) return { zone, stage: zone.stages[index]!, index }; }
  return null;
};

// ---- the raids (co-op only, level 60): four raids of four bosses, short trash then a long fight with three phases ----
// Each raid is an homage to a kind of raid that WoW Forever players know (docs/plans/TRASH_PULL_CAMPAIGN.md, "Raid nods"):
// the fire lord under the mountain, the black dragon's lair, the undead court, the drowned palace of a sea queen. Names,
// words and art are our own; the nods are the archetypes, the fights' famous moves and the jokes players tell about them.

export const RAIDS: ZoneDef[] = [
  zone("searingdepths", t("The Searing Depths", "Les Profondeurs ardentes"),
    t("Under the volcano lies a lake of fire, and a lord who should have slept another thousand years. His steward is about to wake him early. Bring four friends, and fire resistance.", "Sous le volcan dort un lac de feu, et un seigneur qui devait dormir mille ans de plus. Son intendant va le réveiller trop tôt. Amène quatre amis, et de la résistance au feu."),
    [60, 60], "cinder", "cinder", t("The Searing Depths", "Les Profondeurs ardentes"), "#ff7a2a",
    { 1: ["cinder_imp", "magma_hound"], 2: ["ember_wraith", "ash_cultist"], 3: ["rust_golem"], elite: ["molten_giant"] }, [
      ["raid", "cindermaw", t("Cindermaw the Houndlord", "Gueule-Cendre, seigneur des molosses"), t("His hounds come in pairs and never stop coming. He howls, everyone panics. Burn the master.", "Ses molosses viennent par paires et n'arrêtent jamais. Il hurle, tout le monde panique. Brûle le maître.")],
      ["raid", "baron_smolder", t("Baron Smolder", "Baron Fumerolle"), t("When the baron sets you ticking, run away from your friends. Everyone knows someone who didn't.", "Quand le baron te fait tic-tac, éloigne-toi de tes amis. Tout le monde connaît quelqu'un qui ne l'a pas fait.")],
      ["raid", "steward_ashveil", t("Steward Ashveil", "Intendant Voile-de-cendre"), t("The fire lord's steward hides behind his priests. Beat him and he gives up, then takes you to his master.", "L'intendant du seigneur du feu se cache derrière ses prêtres. Bats-le et il se rend, puis il t'emmène voir son maître.")],
      ["raid", "pyrrhos", t("Pyrrhos, Lord of Cinders", "Pyrrhos, seigneur des braises"), t("Woken too soon, and he is NOT happy about it. When he sinks into the lava, his sons rise. Stay out of the fire.", "Réveillé trop tôt, et il n'est PAS content. Quand il plonge dans la lave, ses fils se lèvent. Ne reste pas dans le feu.")]
    ]),
  zone("obsidraroost", t("Obsidra's Roost", "Le perchoir d'Obsidra"),
    t("A black dragon nests at the top of the mountain with her keepers, her guards and far too many whelps. Bring four friends, and somebody watch the eggs.", "Une dragonne noire niche au sommet de la montagne avec ses gardiens, ses gardes et beaucoup trop de dragonnets. Amène quatre amis, et que quelqu'un surveille les œufs."),
    [60, 60], "roost", "roost", t("Obsidra's Roost", "Le perchoir d'Obsidra"), "#e0503a",
    { 1: ["roost_whelp", "cinder_imp"], 2: ["ash_cultist", "storm_harpy"], 3: ["barrow_knight"], elite: ["ogre_brute"] }, [
      ["raid", "whelpmaster_grubb", t("Whelpmaster Grubb", "Grubb, maître des dragonnets"), t("Grubb cracks every egg in the hatchery at once. Many whelps. Handle it.", "Grubb casse tous les œufs du couvoir d'un coup. Beaucoup de dragonnets. Débrouille-toi.")],
      ["raid", "overseer_vrakk", t("Overseer Vrakk", "Surveillant Vrakk"), t("The suppression hall is all traps and alarms. Someone stop pulling the levers, please.", "La salle de suppression n'est que pièges et alarmes. Que quelqu'un arrête de tirer les leviers, s'il vous plaît.")],
      ["raid", "chromara", t("Chromara the Many-Scaled", "Chromara aux mille écailles"), t("Her breath changes every time: fire, frost, poison. Nobody brought the right potion. Heal harder.", "Son souffle change à chaque fois : feu, givre, poison. Personne n'a la bonne potion. Soigne plus fort.")],
      ["raid", "obsidra", t("Obsidra, Broodmother of the Roost", "Obsidra, mère de la couvée"), t("On the ground, then in the air raining fire, then down for the last stand. When she takes a deep breath, MOVE.", "Au sol, puis dans les airs à cracher le feu, puis au sol pour la fin. Quand elle prend une grande inspiration, BOUGE.")]
    ]),
  zone("hollowcrown", t("The Hollow Crown", "La Couronne creuse"),
    t("The last king of the blighted land never died. His court waits for him in a spire of ash. Bring four friends.", "Le dernier roi de la terre rouillée n'est jamais mort. Sa cour l'attend dans une flèche de cendre. Amène quatre amis."),
    [60, 60], "hollow_crown", "hollow_crown", t("The Hollow Crown", "La Couronne creuse"), "#c06bff",
    { 1: ["crypt_rat", "gloam_ghoul"], 2: ["plaguebearer", "blight_gargoyle"], 3: ["stitched_brute"], elite: ["stitched_brute"] }, [
      ["raid", "gatewarden_vorn", t("Gatewarden Vorn", "Vorn, gardien de la porte"), t("The spire's gate is a man of stitched iron. He calls the barrow guard, and his fists fall like stars.", "La porte de la flèche est un homme de fer recousu. Il appelle la garde des tertres, et ses poings tombent comme des étoiles.")],
      ["raid", "matron_vexis", t("Matron Vexis", "Matrone Vexis"), t("The court's spider queen weaves in the dark. When she marks you, step away from your friends.", "La reine-araignée de la cour tisse dans le noir. Quand elle te marque, éloigne-toi de tes amis.")],
      ["raid", "sireth", t("The Drowned Choir", "Le chœur noyé"), t("Sireth sings the tide into the halls. Find the gap in the wave.", "Sireth chante la marée dans les salles. Trouve la brèche dans la vague.")],
      ["raid", "king_malcor", t("King Malcor the Hollow", "Le roi Malcor le Creux"), t("The hollow king takes back his crown. Three phases, then fire everywhere.", "Le roi creux reprend sa couronne. Trois phases, puis le feu partout.")]
    ]),
  zone("sunkencourt", t("The Sunken Court", "La Cour engloutie"),
    t("A palace sank into the fen a thousand years ago, and its court never noticed. The queen still holds audience under the water. Bring four friends, and hold your breath.", "Un palais a sombré dans le marais il y a mille ans, et sa cour ne s'en est jamais rendu compte. La reine donne encore audience sous l'eau. Amène quatre amis, et retiens ton souffle."),
    [60, 60], "sunken_court", "sunken_court", t("The Sunken Court", "La Cour engloutie"), "#2ab8c8",
    { 1: ["bloodgnat", "bog_lurker"], 2: ["mirejaw", "fen_hexer"], 3: ["barrow_knight"], elite: ["moss_hulk", "mire_hag"] }, [
      ["raid", "sir_coralmere", t("Sir Coralmere, Knight of the Gate", "Sire Coralmer, chevalier de la porte"), t("He has guarded the gate for a thousand years and nobody told him the palace sank. His drowned guard still answers. Don't stand in a line.", "Il garde la porte depuis mille ans et personne ne lui a dit que le palais a coulé. Sa garde noyée répond encore. Ne reste pas en ligne.")],
      ["raid", "the_twice_drowned", t("The Twice-Drowned", "Le Deux-fois-Noyé"), t("He drowned once in clean water and once in foul. He never decided which he liked better. When the water closes in, find the gap.", "Il s'est noyé une fois dans l'eau claire et une fois dans l'eau croupie. Il n'a jamais décidé laquelle il préférait. Quand l'eau se referme, trouve la brèche.")],
      ["raid", "gorrlo_tidecaller", t("Gorrlo the Tidecaller", "Gorrlo l'Appel-des-marées"), t("Every time he stamps, the floor cracks and the snappers come running. They are always hungry. Keep moving.", "Chaque fois qu'il tape du pied, le sol craque et les claqueurs accourent. Ils ont toujours faim. Continue de bouger.")],
      ["raid", "queen_velassa", t("Queen Velassa the Tide-Crowned", "La reine Velassa, couronnée des marées"), t("The queen holds court under the waves. When her shield goes up, smash her pearls. When the tide pulls, swim out. When she points at you, MOVE.", "La reine tient sa cour sous les vagues. Quand son bouclier se lève, brise ses perles. Quand la marée t'aspire, nage dehors. Quand elle te pointe du doigt, BOUGE.")]
    ])
];
