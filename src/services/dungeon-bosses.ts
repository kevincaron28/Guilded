// The bosses of each Season 1 dungeon, as the addon reports them (Forever native encounter ids). Facts only: each boss name with every
// encounter id it has been recorded under (the guild's own runs of 10-14 November 2026 and the game's journal ids), written for this
// project; no other addon's files or text are used. A dungeon without an entry has no boss list: the bot treats its runs as having no
// boss information.
//
// - ids: one boss can carry several ids (the journal id and the native encounter id). Any of them counts as a kill.
// - final: ends the dungeon. Exactly one per dungeon.
// - optional: a rare or secret boss. It is not part of the "all bosses" total and killing it adds nothing, so a normal full clear never
//   looks like a skip because of it.
// Which bosses are optional follows one rule: killed in fewer than 60% of at least 5 completed runs (`season-rules-change.ts --kill-shares`, 14 Nov 2026:
// Old Serra'kis, Lordaeron Captain, Lyn the Ignored); with fewer runs the journal and judgement decide (Cookie, Lorgus Jett, Obsidian Sentinel, Ragglesnout).
// Scarlet Monastery shares one map (189); each wing has its own list under the key "189:<wing>", told apart by the wing's last boss.

export interface RouteBoss {
  ids: readonly number[];
  name: string;
  final?: boolean;
  optional?: boolean;
  /** Other names the game may send for this boss (the French client's), matched like `name`. */
  aliases?: readonly string[];
}

/**
 * `unverified`: a list written from the game's Classic version, never recorded on a Forever client yet (no ids). The boss rule then also counts
 * a successful kill whose name matches no boss of the list (a French client, a renamed boss) toward the required bosses, so an unknown name
 * never makes a full clear look like a skip. Replace it with recorded ids once `season-rules-change.ts --kill-shares` has real runs.
 */
export interface RouteBosses { key: string; instanceId: number; name: string; bosses: readonly RouteBoss[]; unverified?: true }

export const ROUTE_BOSSES: readonly RouteBosses[] = [
  { key: "389", instanceId: 389, name: "Ragefire Chasm", bosses: [
    { ids: [430, 2732], name: "Oggleflint" },
    { ids: [431, 2733], name: "Taragaman the Hungerer" },
    { ids: [432, 2734], name: "Jergosh the Invoker" },
    { ids: [433, 2735], name: "Bazzalan", final: true }
  ] },
  { key: "3065", instanceId: 3065, name: "The Hall of Thanes", bosses: [
    { ids: [3493], name: "Faldrim Anvilmar" },
    { ids: [3494], name: "Plunder" },
    { ids: [3496], name: "Durgen Dirgehammer", final: true }
  ] },
  { key: "43", instanceId: 43, name: "Wailing Caverns", bosses: [
    { ids: [585], name: "Lady Anacondra" },
    { ids: [586], name: "Lord Cobrahn" },
    { ids: [587], name: "Kresh" },
    { ids: [588], name: "Lord Pythas" },
    { ids: [589], name: "Skum" },
    { ids: [590], name: "Lord Serpentis" },
    { ids: [591], name: "Verdan the Everliving" },
    { ids: [592], name: "Mutanus the Devourer", final: true }
  ] },
  { key: "2999", instanceId: 2999, name: "Ruins of Lordaeron", bosses: [
    { ids: [3353], name: "Witherfang" },
    { ids: [3354], name: "Rath'mael", final: true },
    { ids: [3357], name: "The Abandoned" },
    { ids: [3408], name: "Lordaeron Captain", optional: true },
    { ids: [3411], name: "Viktor the Vile" },
    { ids: [3412], name: "Bjork" },
    { ids: [3355], name: "The Butcher" }
  ] },
  { key: "36", instanceId: 36, name: "The Deadmines", bosses: [
    { ids: [161, 2741], name: "Rhahk'Zor" },
    { ids: [162, 2742], name: "Sneed" },
    { ids: [163, 2743], name: "Gilnid" },
    { ids: [164, 2745], name: "Mr. Smite" },
    { ids: [165, 2746], name: "Cookie", optional: true },
    { ids: [166, 2744], name: "Captain Greenskin" },
    { ids: [167, 2747], name: "Edwin VanCleef", final: true }
  ] },
  { key: "33", instanceId: 33, name: "Shadowfang Keep", bosses: [
    { ids: [464, 2748], name: "Rethilgore" },
    { ids: [465, 2749], name: "Razorclaw the Butcher" },
    { ids: [466, 2750], name: "Baron Silverlaine" },
    { ids: [467, 2751], name: "Commander Springvale" },
    { ids: [468, 2752], name: "Odo the Blindwatcher" },
    { ids: [469, 2753], name: "Fenrus the Devourer" },
    { ids: [470, 2754], name: "Wolf Master Nandos" },
    { ids: [471, 2755], name: "Archmage Arugal", final: true }
  ] },
  { key: "34", instanceId: 34, name: "The Stockade", bosses: [
    { ids: [2756], name: "Targorr the Dread" },
    { ids: [2757], name: "Kam Deepfury" },
    { ids: [2758], name: "Hamhock" },
    { ids: [2759], name: "Dextren Ward" },
    { ids: [2760], name: "Bazil Thredd", final: true }
  ] },
  { key: "48", instanceId: 48, name: "Blackfathom Deeps", bosses: [
    { ids: [219, 2761, 2916], name: "Ghamoo-ra" },
    { ids: [220, 2762, 2915], name: "Lady Sarevess" },
    { ids: [221, 2763, 2914], name: "Gelihast" },
    { ids: [222], name: "Lorgus Jett", optional: true },
    { ids: [224, 2765, 2912], name: "Old Serra'kis", optional: true },
    { ids: [225, 2766, 2911], name: "Twilight Lord Kelris" },
    { ids: [226, 2767, 2910], name: "Aku'mai", final: true }
  ] },
  { key: "129", instanceId: 129, name: "Razorfen Downs", bosses: [
    { ids: [434, 2780], name: "Tuten'kash" },
    { ids: [435, 2782], name: "Mordresh Fire Eye" },
    { ids: [436, 2784], name: "Glutton" },
    { ids: [437, 2785], name: "Amnennar the Coldbringer", final: true },
    { ids: [2781], name: "Plaguemaw the Rotting" },
    { ids: [2783], name: "Ragglesnout", optional: true }
  ] },
  { key: "2998", instanceId: 2998, name: "Excavation Site: Wetlands", bosses: [
    { ids: [3480], name: "Saltspine" },
    { ids: [3481], name: "Shadetooth" },
    { ids: [3482], name: "Relic Guardian", final: true }
  ] },
  { key: "189:graveyard", instanceId: 189, name: "Scarlet Monastery: Graveyard", bosses: [
    { ids: [444], name: "Interrogator Vishas" },
    { ids: [445, 2779], name: "Bloodmage Thalnos", final: true }
  ] },
  { key: "2959", instanceId: 2959, name: "City of Dalaran", bosses: [
    { ids: [3298], name: "Arcane Anomaly" },
    { ids: [3299], name: "Fel Ancient" },
    { ids: [3300], name: "Mana Devourer" },
    { ids: [3302], name: "Unstable Sentinel" },
    { ids: [3303], name: "Shade of the Archmage", final: true },
    { ids: [3310], name: "Lyn the Ignored", optional: true },
    { ids: [3311], name: "Atrexis the Grave Knight" },
    { ids: [3301], name: "Mana Elemental" }
  ] },
  { key: "90", instanceId: 90, name: "Gnomeregan", bosses: [
    { ids: [378, 2769], name: "Viscous Fallout" },
    { ids: [379, 2768], name: "Grubbis" },
    { ids: [380, 2770], name: "Electrocutioner 6000" },
    { ids: [381, 2771], name: "Crowd Pummeler 9-60" },
    { ids: [382, 2772], name: "Mekgineer Thermaplugg", final: true }
  ] },
  { key: "47", instanceId: 47, name: "Razorfen Kraul", bosses: [
    { ids: [439, 2774], name: "Aggem Thorncurse" },
    { ids: [440, 2775], name: "Death Speaker Jargba" },
    { ids: [441, 2776], name: "Overlord Ramtusk" },
    { ids: [443, 2778], name: "Charlga Razorflank", final: true },
    { ids: [883, 2777], name: "Agathelos the Raging" },
    { ids: [2773], name: "Roogug" }
  ] },
  { key: "189:library", instanceId: 189, name: "Scarlet Monastery: Library", bosses: [
    { ids: [446], name: "Houndmaster Loksey" },
    { ids: [447], name: "Arcanist Doan", final: true }
  ] },
  { key: "189:armory", instanceId: 189, name: "Scarlet Monastery: Armory", bosses: [
    { ids: [448], name: "Herod", final: true }
  ] },
  { key: "189:cathedral", instanceId: 189, name: "Scarlet Monastery: Cathedral", bosses: [
    { ids: [449], name: "High Inquisitor Fairbanks" },
    { ids: [450], name: "High Inquisitor Whitemane", final: true }
  ] },
  { key: "70", instanceId: 70, name: "Uldaman", bosses: [
    { ids: [547], name: "Revelosh" },
    { ids: [548], name: "The Lost Dwarves" },
    { ids: [549], name: "Ironaya" },
    { ids: [551], name: "Ancient Stone Keeper" },
    { ids: [552], name: "Galgann Firehammer" },
    { ids: [553], name: "Grimlok" },
    { ids: [554], name: "Archaedas", final: true },
    { ids: [1887], name: "Obsidian Sentinel", optional: true }
  ] },
  { key: "2970", instanceId: 2970, name: "The Drowned City", bosses: [
    { ids: [3474], name: "Zul'Alai" },
    { ids: [3475], name: "Var'Taka" },
    { ids: [3476], name: "Captain Dreadrise" },
    { ids: [3478], name: "Deathless Guardians" },
    { ids: [3479], name: "Min'loth the Serpent", final: true },
    { ids: [3511], name: "Primeval Elemental" }
  ] },
  // Real guild runs of 19 Nov 2026 (encounter order as recorded): Overseer Mugg was the last boss of every complete run.
  { key: "3039", instanceId: 3039, name: "Krol'dok Stronghold", bosses: [
    { ids: [3450], name: "Slavecrusher Grox" },
    { ids: [3452], name: "Twilight Commander Zarmok" },
    { ids: [3453], name: "Handler Ashka" },
    { ids: [3449], name: "Nar'gurk" },
    { ids: [3451], name: "Overseer Mugg", final: true }
  ] },
  { key: "2994", instanceId: 2994, name: "Alcaz Prison", bosses: [
    { ids: [3403], name: "Overseer Wrex" },
    { ids: [3410], name: "Tidemistress Ca'zass" },
    { ids: [3415], name: "The Questioner" },
    { ids: [3418], name: "Katerina the Cleaner" },
    { ids: [3409], name: "Blazeroar", final: true }
  ] },
  // Season 2 endgame routes (owner decision, 30 November 2026: boss lists before 9 December). Written from the Classic dungeons; no Forever run
  // has recorded them yet, so they carry no ids and are `unverified` (see RouteBosses). Required: the bosses every normal full clear of the
  // route fights. Optional: rares, summons, side wings and anything whose place on the route is doubtful (it never caps a clear).
  // Final bosses and their French names follow addon/Guilded/Compat.lua and ENDGAME_WINGS (dungeon-rating.ts).
  { key: "209", instanceId: 209, name: "Zul'Farrak", unverified: true, bosses: [
    { ids: [], name: "Antu'sul" },
    { ids: [], name: "Theka the Martyr" },
    { ids: [], name: "Witch Doctor Zum'rah" },
    { ids: [], name: "Hydromancer Velratha" },
    { ids: [], name: "Nekrum Gutchewer" },
    { ids: [], name: "Chief Ukorz Sandscalp", final: true, aliases: ["Chef Ukorz Scalpessable"] },
    { ids: [], name: "Shadowpriest Sezz'ziz", optional: true },
    { ids: [], name: "Gahz'rilla", optional: true },
    { ids: [], name: "Zerillis", optional: true },
    { ids: [], name: "Sandarr Dunereaver", optional: true },
    { ids: [], name: "Dustwraith", optional: true },
    { ids: [], name: "Ruuzlu", optional: true }
  ] },
  // Maraudon: the 50 minute target is the inner run to the Princess; the purple and orange wings are optional.
  { key: "349", instanceId: 349, name: "Maraudon", unverified: true, bosses: [
    { ids: [], name: "Tinkerer Gizlock" },
    { ids: [], name: "Landslide" },
    { ids: [], name: "Rotgrip" },
    { ids: [], name: "Princess Theradras", final: true, aliases: ["Princesse Theradras"] },
    { ids: [], name: "Noxxion", optional: true },
    { ids: [], name: "Razorlash", optional: true },
    { ids: [], name: "Lord Vyletongue", optional: true },
    { ids: [], name: "Celebras the Cursed", optional: true },
    { ids: [], name: "Meshlok the Harvester", optional: true }
  ] },
  { key: "109", instanceId: 109, name: "Temple of Atal'Hakkar (Sunken Temple)", unverified: true, bosses: [
    { ids: [], name: "Jammal'an the Prophet" },
    { ids: [], name: "Morphaz" },
    { ids: [], name: "Hazzas" },
    { ids: [], name: "Shade of Eranikus", final: true, aliases: ["Ombre d'Eranikus"] },
    { ids: [], name: "Ogom the Wretched", optional: true },
    { ids: [], name: "Dreamscythe", optional: true },
    { ids: [], name: "Weaver", optional: true },
    { ids: [], name: "Atal'alarion", optional: true },
    { ids: [], name: "Avatar of Hakkar", optional: true },
    { ids: [], name: "Spawn of Hakkar", optional: true }
  ] },
  // Blackrock Depths: the route is the full run to the Emperor (70 minutes); the bosses that open his way are required, side bosses optional.
  { key: "230", instanceId: 230, name: "Blackrock Depths", unverified: true, bosses: [
    { ids: [], name: "General Angerforge" },
    { ids: [], name: "Golem Lord Argelmach" },
    { ids: [], name: "Ambassador Flamelash" },
    { ids: [], name: "Magmus" },
    { ids: [], name: "Emperor Dagran Thaurissan", final: true, aliases: ["Empereur Dagran Thaurissan"] },
    { ids: [], name: "The Seven", optional: true },
    { ids: [], name: "High Interrogator Gerstahn", optional: true },
    { ids: [], name: "Lord Roccor", optional: true },
    { ids: [], name: "Houndmaster Grebmar", optional: true },
    { ids: [], name: "Ring of Law", optional: true },
    { ids: [], name: "Pyromancer Loregrain", optional: true },
    { ids: [], name: "Lord Incendius", optional: true },
    { ids: [], name: "Warder Stilgiss", optional: true },
    { ids: [], name: "Fineous Darkvire", optional: true },
    { ids: [], name: "Bael'Gar", optional: true },
    { ids: [], name: "Hurley Blackbreath", optional: true },
    { ids: [], name: "Phalanx", optional: true },
    { ids: [], name: "Ribbly Screwspigot", optional: true },
    { ids: [], name: "Plugger Spazzring", optional: true },
    { ids: [], name: "Princess Moira Bronzebeard", optional: true }
  ] },
  { key: "229:lower", instanceId: 229, name: "Lower Blackrock Spire", unverified: true, bosses: [
    { ids: [], name: "Highlord Omokk" },
    { ids: [], name: "Shadow Hunter Vosh'gajin" },
    { ids: [], name: "War Master Voone" },
    { ids: [], name: "Mother Smolderweb" },
    { ids: [], name: "Halycon" },
    { ids: [], name: "Overlord Wyrmthalak", final: true, aliases: ["Seigneur Wyrmthalak"] },
    { ids: [], name: "Urok Doomhowl", optional: true },
    { ids: [], name: "Quartermaster Zigris", optional: true },
    { ids: [], name: "Gizrul the Slavener", optional: true }
  ] },
  { key: "229:upper", instanceId: 229, name: "Upper Blackrock Spire", unverified: true, bosses: [
    { ids: [], name: "Pyroguard Emberseer" },
    { ids: [], name: "Solakar Flamewreath" },
    { ids: [], name: "Warchief Rend Blackhand" },
    { ids: [], name: "The Beast" },
    { ids: [], name: "General Drakkisath", final: true, aliases: ["Général Drakkisath"] },
    { ids: [], name: "Jed Runewatcher", optional: true },
    { ids: [], name: "Goraluk Anvilcrack", optional: true },
    { ids: [], name: "Lord Valthalak", optional: true }
  ] },
  { key: "429:east", instanceId: 429, name: "Dire Maul: East", unverified: true, bosses: [
    { ids: [], name: "Zevrim Thornhoof" },
    { ids: [], name: "Hydrospawn" },
    { ids: [], name: "Lethtendris" },
    { ids: [], name: "Alzzin the Wildshaper", final: true, aliases: ["Alzzin le Modeleur"] },
    { ids: [], name: "Pusillin", optional: true },
    { ids: [], name: "Isalien", optional: true }
  ] },
  { key: "429:west", instanceId: 429, name: "Dire Maul: West", unverified: true, bosses: [
    { ids: [], name: "Tendris Warpwood" },
    { ids: [], name: "Illyanna Ravenoak" },
    { ids: [], name: "Magister Kalendris" },
    { ids: [], name: "Immol'thar" },
    { ids: [], name: "Prince Tortheldrin", final: true },
    { ids: [], name: "Tsu'zee", optional: true },
    { ids: [], name: "Lord Hel'nurath", optional: true }
  ] },
  // Dire Maul North: tribute runs leave the guards alive on purpose, so the guards are optional; the captain and the king are not.
  { key: "429:north", instanceId: 429, name: "Dire Maul: North", unverified: true, bosses: [
    { ids: [], name: "Captain Kromcrush" },
    { ids: [], name: "King Gordok", final: true, aliases: ["Roi Gordok"] },
    { ids: [], name: "Guard Mol'dar", optional: true },
    { ids: [], name: "Stomper Kreeg", optional: true },
    { ids: [], name: "Guard Fengus", optional: true },
    { ids: [], name: "Guard Slip'kik", optional: true },
    { ids: [], name: "Cho'Rush the Observer", optional: true }
  ] },
  // Scholomance: Gandling appears once the six room bosses are dead, so they are required; the rest is optional.
  { key: "289", instanceId: 289, name: "Scholomance", unverified: true, bosses: [
    { ids: [], name: "Instructor Malicia" },
    { ids: [], name: "Doctor Theolen Krastinov" },
    { ids: [], name: "Lorekeeper Polkelt" },
    { ids: [], name: "The Ravenian" },
    { ids: [], name: "Lord Alexei Barov" },
    { ids: [], name: "Lady Illucia Barov" },
    { ids: [], name: "Darkmaster Gandling", final: true, aliases: ["Sombre Maître Gandling"] },
    { ids: [], name: "Kirtonos the Herald", optional: true },
    { ids: [], name: "Jandice Barov", optional: true },
    { ids: [], name: "Rattlegore", optional: true },
    { ids: [], name: "Marduk Blackpool", optional: true },
    { ids: [], name: "Vectus", optional: true },
    { ids: [], name: "Ras Frostwhisper", optional: true },
    { ids: [], name: "Death Knight Darkreaver", optional: true }
  ] },
  { key: "329:main", instanceId: 329, name: "Stratholme: Main Gate", unverified: true, bosses: [
    { ids: [], name: "Timmy the Cruel" },
    { ids: [], name: "Cannon Master Willey" },
    { ids: [], name: "Archivist Galford" },
    { ids: [], name: "Balnazzar", final: true },
    { ids: [], name: "The Unforgiven", optional: true },
    { ids: [], name: "Malor the Zealous", optional: true },
    { ids: [], name: "Hearthsinger Forresten", optional: true },
    { ids: [], name: "Skul", optional: true },
    { ids: [], name: "Postmaster Malown", optional: true },
    { ids: [], name: "Fras Siabi", optional: true }
  ] },
  { key: "329:service", instanceId: 329, name: "Stratholme: Service Gate", unverified: true, bosses: [
    { ids: [], name: "Baroness Anastari" },
    { ids: [], name: "Nerub'enkan" },
    { ids: [], name: "Maleki the Pallid" },
    { ids: [], name: "Ramstein the Gorger" },
    { ids: [], name: "Baron Rivendare", final: true },
    { ids: [], name: "Magistrate Barthilas", optional: true },
    { ids: [], name: "Stonespine", optional: true }
  ] }
];

/** Every list of this instance (Scarlet Monastery has four, one per wing); empty when the dungeon has no boss list. */
export const routesOfInstance = (instanceId: number): readonly RouteBosses[] => ROUTE_BOSSES.filter((route) => route.instanceId === instanceId);

/** The single list of an instance, or null when it has none or several wings (use `routesOfInstance`). */
export const routeBosses = (instanceId: number): RouteBosses | null => {
  const routes = routesOfInstance(instanceId);
  return routes.length === 1 ? routes[0]! : null;
};

export const bossKillNormalName = (name: unknown): string => typeof name === "string" ? name.toLowerCase().replace(/[^a-z0-9]/g, "") : "";

/** Whether a recorded encounter (by id, or by name when the id is unknown to us) is this boss. */
export const isBoss = (boss: RouteBoss, event: { id?: unknown; name?: unknown }): boolean => {
  if (typeof event.id === "number" && boss.ids.includes(event.id)) return true;
  const name = bossKillNormalName(event.name);
  return !!name && [boss.name, ...(boss.aliases ?? [])].some((known) => bossKillNormalName(known) === name);
};

/** The boss that ends this dungeon, or null when the bot has no (single) boss list for it. */
export const finalBossOf = (instanceId: number): RouteBoss | null => routeBosses(instanceId)?.bosses.find((boss) => boss.final) ?? null;

/** Dungeons whose unfinished runs may be completed at their final boss kill (dungeon-recovery.ts): only where an older addon did not know that boss. */
const RECOVERABLE_INSTANCES: ReadonlySet<number> = new Set([2970, 3039, 2994]);
export const recoverableFinalBoss = (instanceId: number): RouteBoss | null => RECOVERABLE_INSTANCES.has(instanceId) ? finalBossOf(instanceId) : null;
