// The bosses of each Season 1 dungeon, as the addon reports them (Forever native encounter ids). Facts only: each boss name with every
// encounter id it has been recorded under (the guild's own runs of 10-14 November 2026, the game's journal ids and, since 11 December 2026, the
// client's own DungeonEncounter table in data/dungeons/encounters.csv, checked by tests/dungeon-encounters-data.test.ts), written for this
// project; no other addon's files or text are used. A dungeon without an entry has no boss list: the bot treats its runs as having no
// boss information.
//
// - ids: one boss can carry several ids (the journal id and the native encounter id). Any of them counts as a kill.
// - final: ends the dungeon. Exactly one per dungeon.
// - optional: a rare or secret boss. It is not part of the "all bosses" total and killing it adds nothing, so a normal full clear never
//   looks like a skip because of it.
// Which bosses are optional follows one rule: killed in fewer than 60% of at least 5 completed runs (`season-rules-change.ts --kill-shares`, 14 Nov 2026:
// Old Serra'kis, Lordaeron Captain, Lyn the Ignored); with fewer runs the journal and judgement decide (Cookie, Lorgus Jett, Obsidian Sentinel, Ragglesnout).
// 12 Dec 2026, from 306 Season 1-2 runs saved on the owner's PC (docs/plans/DUNGEON_SCORING_REVIEW_2026-12-12.md), the same rule both ways:
// optional now are Solakar Flamewreath (no encounter in the Forever client, 0 of 11 Upper Spire clears), Hazzas (0/17: never recorded as its
// own encounter), The Questioner (1/7), Hydromancer Velratha (4/14), Tinkerer Gizlock (4/18), Rotgrip (1/18) and Jergosh the Invoker (7/13).
// Required now are Maraudon's wing bosses Noxxion, Razorlash, Lord Vyletongue and Celebras (12-14 of 18: a Princess-only rush stays a skip
// run), Dreamscythe, Weaver and Atal'alarion (16, 16 and 13 of 17: an 18-minute partial Sunken Temple scored 400), Shadowpriest Sezz'ziz
// (14/14), The Unforgiven, Malor the Zealous (7/7) and Magistrate Barthilas (15/15). Kept optional although killed in 60% or more, because
// making them required mid-season would cap real clears that missed one (the skip cap is harsh until Season 3's time penalty): Quartermaster
// Zigris (10/11), Gizrul the Slavener (11/11), Old Serra'kis (5/6), Obsidian Sentinel (4/6); and Hearthsinger Forresten, Ezra Grimm and the
// Black Guard Swordsmith, which do not always appear. Blackrock Depths is left as it is: its runs are either Emperor rushes or 3-hour full
// clears, one route cannot fit both (Season 3).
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
    { ids: [432, 2734], name: "Jergosh the Invoker", optional: true },
    { ids: [433, 2735], name: "Bazzalan", final: true }
  ] },
  { key: "3065", instanceId: 3065, name: "The Hall of Thanes", bosses: [
    { ids: [3493], name: "Faldrim Anvilmar" },
    { ids: [3494], name: "Plunder" },
    { ids: [3496], name: "Durgen Dirgehammer", final: true },
    { ids: [3495], name: "Infurnus", optional: true }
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
    { ids: [167, 2747], name: "Edwin VanCleef", final: true },
    { ids: [3676], name: "Miner Johnson", optional: true }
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
    { ids: [222, 2913, 2764], name: "Lorgus Jett", optional: true },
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
    { ids: [3482], name: "Relic Guardian", final: true },
    { ids: [3644], name: "Highland Horror", optional: true }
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
    { ids: [3301], name: "Mana Elemental" },
    { ids: [3312], name: "Mana Wraith", optional: true }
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
    { ids: [3415], name: "The Questioner", optional: true },
    { ids: [3418], name: "Katerina the Cleaner" },
    { ids: [3409], name: "Blazeroar", final: true }
  ] },
  // Forever's two level 55-60 dungeons (owner request, 11 December 2026: every dungeon in the game). Not Season 2 routes: Season 2 started
  // before their map ids were known and cannot gain routes. Bosses and ids from the client's DungeonEncounter table (build 1.60.1.71346);
  // the final boss is the one the game's own "Kill ..." achievement names (Varrox Bleakhoof, Nanaya). Bosses after the final boss in the
  // client's order, and the rares the game lists with other dungeons' rares (Cinder, King Op, Bolt, Snowtalon), are optional.
  { key: "2974", instanceId: 2974, name: "Blackmaw Hold", unverified: true, bosses: [
    { ids: [3315], name: "Withermaw" },
    { ids: [3316], name: "Impaan the Imprisoner" },
    { ids: [3327], name: "Elder Shaman Bloodmane" },
    { ids: [3322], name: "Bonesnout the Unbroken" },
    { ids: [3334], name: "Varrox Bleakhoof", final: true },
    { ids: [3323], name: "Blackmaw Behemoth", optional: true },
    { ids: [3336], name: "Unbound Spirit", optional: true }
  ] },
  { key: "3001", instanceId: 3001, name: "Shaper's Terrace", unverified: true, bosses: [
    { ids: [3498], name: "Titanosaur" },
    { ids: [3499], name: "Ravasaur Hunters" },
    { ids: [3500], name: "Thunderhoof" },
    { ids: [3501], name: "Venomridge" },
    { ids: [3507], name: "Direhorn Matriarch" },
    { ids: [3502], name: "Nanaya", final: true },
    { ids: [3503], name: "Cinder", optional: true },
    { ids: [3504], name: "King Op", optional: true },
    { ids: [3597], name: "Snowtalon", optional: true },
    { ids: [3505], name: "Bolt", optional: true },
    { ids: [3600], name: "Vitrix", optional: true }
  ] },
  // Season 2 endgame routes (owner decision, 30 November 2026: boss lists before 9 December). Written from the Classic dungeons; no Forever run
  // has recorded them yet, so they stay `unverified` (see RouteBosses); their ids come from the client's DungeonEncounter table. Required: the bosses every normal full clear of the
  // route fights. Optional: rares, summons, side wings and anything whose place on the route is doubtful (it never caps a clear).
  // Final bosses and their French names follow addon/Guilded/Compat.lua and ENDGAME_WINGS (dungeon-rating.ts).
  { key: "209", instanceId: 209, name: "Zul'Farrak", unverified: true, bosses: [
    { ids: [595], name: "Antu'sul" },
    { ids: [596], name: "Theka the Martyr" },
    { ids: [597], name: "Witch Doctor Zum'rah" },
    { ids: [593], name: "Hydromancer Velratha", optional: true },
    { ids: [598], name: "Nekrum Gutchewer" },
    { ids: [600], name: "Chief Ukorz Sandscalp", final: true, aliases: ["Chef Ukorz Scalpessable"] },
    { ids: [599], name: "Shadowpriest Sezz'ziz" },
    { ids: [594], name: "Gahz'rilla", optional: true },
    { ids: [], name: "Zerillis", optional: true },
    { ids: [], name: "Sandarr Dunereaver", optional: true },
    { ids: [], name: "Dustwraith", optional: true },
    { ids: [], name: "Ruuzlu", optional: true }
  ] },
  // Maraudon: the 50 minute target is the inner run to the Princess; the purple and orange wings are optional.
  { key: "349", instanceId: 349, name: "Maraudon", unverified: true, bosses: [
    { ids: [427], name: "Tinkerer Gizlock", optional: true },
    { ids: [426], name: "Landslide" },
    { ids: [428], name: "Rotgrip", optional: true },
    { ids: [429], name: "Princess Theradras", final: true, aliases: ["Princesse Theradras"] },
    { ids: [422], name: "Noxxion" },
    { ids: [423], name: "Razorlash" },
    { ids: [424], name: "Lord Vyletongue" },
    { ids: [425], name: "Celebras the Cursed" },
    { ids: [], name: "Meshlok the Harvester", optional: true }
  ] },
  { key: "109", instanceId: 109, name: "Temple of Atal'Hakkar (Sunken Temple)", unverified: true, bosses: [
    { ids: [3589, 488], name: "Jammal'an the Prophet" },
    { ids: [3586, 490], name: "Morphaz" },
    { ids: [3585, 491], name: "Hazzas", optional: true },
    { ids: [3584, 493], name: "Shade of Eranikus", final: true, aliases: ["Ombre d'Eranikus"] },
    { ids: [], name: "Ogom the Wretched", optional: true },
    { ids: [3588, 486], name: "Dreamscythe" },
    { ids: [3587, 487], name: "Weaver" },
    { ids: [3582, 2814], name: "Atal'alarion" },
    { ids: [3583, 492], name: "Avatar of Hakkar", optional: true },
    { ids: [], name: "Spawn of Hakkar", optional: true }
  ] },
  // Blackrock Depths: the route is the full run to the Emperor (70 minutes); the bosses that open his way are required, side bosses optional.
  { key: "230", instanceId: 230, name: "Blackrock Depths", unverified: true, bosses: [
    { ids: [236], name: "General Angerforge" },
    { ids: [237], name: "Golem Lord Argelmach" },
    { ids: [242], name: "Ambassador Flamelash" },
    { ids: [244], name: "Magmus" },
    { ids: [2790], name: "Emperor Dagran Thaurissan", final: true, aliases: ["Empereur Dagran Thaurissan"] },
    { ids: [243], name: "The Seven", optional: true },
    { ids: [227], name: "High Interrogator Gerstahn", optional: true },
    { ids: [228], name: "Lord Roccor", optional: true },
    { ids: [229], name: "Houndmaster Grebmar", optional: true },
    { ids: [230], name: "Ring of Law", optional: true },
    { ids: [231], name: "Pyromancer Loregrain", optional: true },
    { ids: [232], name: "Lord Incendius", optional: true },
    { ids: [233], name: "Warder Stilgiss", optional: true },
    { ids: [234], name: "Fineous Darkvire", optional: true },
    { ids: [235], name: "Bael'Gar", optional: true },
    { ids: [238], name: "Hurley Blackbreath", optional: true },
    { ids: [239], name: "Phalanx", optional: true },
    { ids: [240], name: "Ribbly Screwspigot", optional: true },
    { ids: [241], name: "Plugger Spazzring", optional: true },
    { ids: [2789], name: "Princess Moira Bronzebeard", optional: true },
    { ids: [3758], name: "Theldren", optional: true },
    { ids: [2791], name: "The Vault", optional: true }
  ] },
  { key: "229:lower", instanceId: 229, name: "Lower Blackrock Spire", unverified: true, bosses: [
    { ids: [267], name: "Highlord Omokk" },
    { ids: [268], name: "Shadow Hunter Vosh'gajin" },
    { ids: [269], name: "War Master Voone" },
    { ids: [270], name: "Mother Smolderweb" },
    { ids: [274], name: "Halycon" },
    { ids: [275], name: "Overlord Wyrmthalak", final: true, aliases: ["Seigneur Wyrmthalak"] },
    { ids: [271], name: "Urok Doomhowl", optional: true },
    { ids: [272], name: "Quartermaster Zigris", optional: true },
    { ids: [273], name: "Gizrul the Slavener", optional: true }
  ] },
  { key: "229:upper", instanceId: 229, name: "Upper Blackrock Spire", unverified: true, bosses: [
    { ids: [3062], name: "Pyroguard Emberseer" },
    { ids: [], name: "Solakar Flamewreath", optional: true },
    { ids: [3063], name: "Warchief Rend Blackhand" },
    { ids: [3068], name: "The Beast" },
    { ids: [3069], name: "General Drakkisath", final: true, aliases: ["Général Drakkisath"] },
    { ids: [], name: "Jed Runewatcher", optional: true },
    { ids: [], name: "Goraluk Anvilcrack", optional: true },
    { ids: [3070], name: "Lord Valthalak", optional: true },
    { ids: [3761], name: "Mor Grayhoof", optional: true }
  ] },
  { key: "429:east", instanceId: 429, name: "Dire Maul: East", unverified: true, bosses: [
    { ids: [343], name: "Zevrim Thornhoof" },
    { ids: [344], name: "Hydrospawn" },
    { ids: [345], name: "Lethtendris" },
    { ids: [346], name: "Alzzin the Wildshaper", final: true, aliases: ["Alzzin le Modeleur"] },
    { ids: [2792], name: "Pusillin", optional: true },
    { ids: [3759], name: "Isalien", optional: true }
  ] },
  { key: "429:west", instanceId: 429, name: "Dire Maul: West", unverified: true, bosses: [
    { ids: [350], name: "Tendris Warpwood" },
    { ids: [347], name: "Illyanna Ravenoak" },
    { ids: [348], name: "Magister Kalendris" },
    { ids: [349], name: "Immol'thar" },
    { ids: [361], name: "Prince Tortheldrin", final: true },
    { ids: [2794], name: "Tsu'zee", optional: true },
    { ids: [2793], name: "Lord Hel'nurath", optional: true }
  ] },
  // Dire Maul North: tribute runs leave the guards alive on purpose, so the guards are optional; the captain and the king are not.
  { key: "429:north", instanceId: 429, name: "Dire Maul: North", unverified: true, bosses: [
    { ids: [366], name: "Captain Kromcrush" },
    { ids: [368], name: "King Gordok", final: true, aliases: ["Roi Gordok"] },
    { ids: [362], name: "Guard Mol'dar", optional: true },
    { ids: [363], name: "Stomper Kreeg", optional: true },
    { ids: [364], name: "Guard Fengus", optional: true },
    { ids: [365], name: "Guard Slip'kik", optional: true },
    { ids: [367], name: "Cho'Rush the Observer", optional: true }
  ] },
  // Scholomance: Gandling appears once the six room bosses are dead, so they are required; the rest is optional.
  { key: "289", instanceId: 289, name: "Scholomance", unverified: true, bosses: [
    { ids: [2803], name: "Instructor Malicia" },
    { ids: [2802], name: "Doctor Theolen Krastinov" },
    { ids: [2808], name: "Lorekeeper Polkelt" },
    { ids: [2812], name: "The Ravenian" },
    { ids: [2807], name: "Lord Alexei Barov" },
    { ids: [2806], name: "Lady Illucia Barov" },
    { ids: [2801], name: "Darkmaster Gandling", final: true, aliases: ["Sombre Maître Gandling"] },
    { ids: [2805], name: "Kirtonos the Herald", optional: true, aliases: ["Kirtonos"] },
    { ids: [2804], name: "Jandice Barov", optional: true },
    { ids: [2811], name: "Rattlegore", optional: true },
    { ids: [2809], name: "Marduk Blackpool", optional: true },
    { ids: [2813], name: "Vectus", optional: true },
    { ids: [2810], name: "Ras Frostwhisperer", optional: true, aliases: ["Ras Frostwhisper"] },
    { ids: [], name: "Death Knight Darkreaver", optional: true },
    { ids: [3055], name: "Kormok", optional: true }
  ] },
  { key: "329:main", instanceId: 329, name: "Stratholme: Main Gate", unverified: true, bosses: [
    { ids: [474], name: "Timmy the Cruel" },
    { ids: [475], name: "Cannon Master Willey" },
    { ids: [477], name: "Archivist Galford" },
    { ids: [478], name: "Balnazzar", final: true },
    { ids: [472], name: "The Unforgiven" },
    { ids: [476], name: "Malor the Zealous" },
    { ids: [473], name: "Hearthsinger Forresten", optional: true },
    { ids: [2799], name: "Skul", optional: true },
    { ids: [2798], name: "Postmaster Malown", optional: true },
    { ids: [], name: "Fras Siabi", optional: true },
    { ids: [2797], name: "Ezra Grimm", optional: true },
    { ids: [2796], name: "Crimson Hammersmith", optional: true },
    { ids: [3760], name: "Jarien and Sothos", optional: true }
  ] },
  { key: "329:service", instanceId: 329, name: "Stratholme: Service Gate", unverified: true, bosses: [
    { ids: [479], name: "Baroness Anastari" },
    { ids: [480], name: "Nerub'enkan" },
    { ids: [481], name: "Maleki the Pallid" },
    { ids: [483], name: "Ramstein the Gorger" },
    { ids: [484], name: "Baron Rivendare", final: true },
    { ids: [482], name: "Magistrate Barthilas" },
    { ids: [2800], name: "Stonespine", optional: true },
    { ids: [2795], name: "Black Guard Swordsmith", optional: true }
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

const WING_FINALS = new Map<string, string>(ROUTE_BOSSES.filter((route) => route.key.includes(":"))
  .flatMap((route) => route.bosses.filter((boss) => boss.final).flatMap((boss) => boss.ids.map((id): [string, string] => [`${route.instanceId}:${id}`, boss.name]))));
/**
 * The name to tell a wing by. A wing (Scarlet Monastery, Blackrock Spire, Dire Maul, Stratholme) is told by the name of its last boss, in
 * English or French; a client in another language names that boss its own way, but sends the same encounter id: then the English name is
 * used, so a German or Spanish run finds its wing too. Any other boss keeps the name it came with.
 */
export const wingBossName = (instanceId: number, event: { id?: unknown; name?: unknown; kind?: unknown }): string | undefined =>
  (typeof event.id === "number" && event.kind !== "npc" ? WING_FINALS.get(`${instanceId}:${event.id}`) : undefined) ?? (typeof event.name === "string" ? event.name : undefined);

/** The boss that ends this dungeon, or null when the bot has no (single) boss list for it. */
export const finalBossOf = (instanceId: number): RouteBoss | null => routeBosses(instanceId)?.bosses.find((boss) => boss.final) ?? null;

/** Dungeons whose unfinished runs may be completed at their final boss kill (dungeon-recovery.ts): only where an older addon did not know that boss. */
const RECOVERABLE_INSTANCES: ReadonlySet<number> = new Set([2970, 3039, 2994]);
export const recoverableFinalBoss = (instanceId: number): RouteBoss | null => RECOVERABLE_INSTANCES.has(instanceId) ? finalBossOf(instanceId) : null;
