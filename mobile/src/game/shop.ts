// Trash Pull's shop (Kevin, 27 December 2026: "start researching and creating cosmetics and shop items", then "lets create a lot more
// items for sale"): what is in it, what each piece costs and who wears it. Looks only, never strength, and nothing random. A piece
// is paid for in Shinies (game/shinies.ts), earned by playing or bought in packs; three small ones cost embers, which nobody can buy.
import type { Text, HeroId } from "../play/engine";
import type { Wear } from "../play/looks";

const t = (en: string, fr: string): Text => ({ en, fr });

/** set: a painted outfit for one hero, or another colour of one. back, pet, finish, trail and pull: for every hero. title and frame: beside the name. */
export type ShopKind = "set" | "back" | "pet" | "finish" | "trail" | "pull" | "title" | "frame";
export interface ShopItem { id: string; kind: ShopKind; name: Text; text: Text; hero?: HeroId; /** A colour: the outfit it is one of, which has to be owned first. */ of?: string; /** Its price in Shinies. */ shinies?: number; /** Or in embers. */ embers?: number }

const PRICE = { set: 400, back: 300, pet: 300, finish: 200, pull: 200, trail: 100, frame: 100, color: 100 } as const;
const outfit = (id: string, hero: HeroId, name: Text, text: Text, colors: [string, Text, Text][]): ShopItem[] => [
  { id, kind: "set", hero, shinies: PRICE.set, name, text },
  ...colors.map(([c, n, x]): ShopItem => ({ id: c, kind: "set", hero, of: id, shinies: PRICE.color, name: n, text: x }))
];
const piece = (kind: "back" | "pet" | "finish" | "pull" | "trail" | "frame", id: string, name: Text, text: Text): ShopItem => ({ id, kind, shinies: PRICE[kind], name, text });

export const SHOP: readonly ShopItem[] = [
  ...outfit("gravekeeper", "warrior", t("Gravekeeper", "Gardien des tombes"), t("Graves dug, graves guarded. Knocking from inside is extra.", "Tombes creusées, tombes gardées. Frapper de l'intérieur, c'est en plus."), [
    ["royal_tomb", t("Royal Tomb", "Tombeau royal"), t("For graves with a better view.", "Pour les tombes avec une plus belle vue.")],
    ["frozen_tomb", t("Frozen Tomb", "Tombeau gelé"), t("The ground is hard. So is the job.", "Le sol est dur. Le métier aussi.")]]),
  ...outfit("bell_ringer", "paladin", t("Bell Ringer", "Sonneur de cloches"), t("Rings once for dinner, twice for doom.", "Un coup pour le souper, deux pour la fin du monde."), [
    ["midnight_bell", t("Midnight Bell", "Cloche de minuit"), t("The neighbours have written letters.", "Les voisins ont écrit des lettres.")],
    ["rose_bell", t("Rose Bell", "Cloche rose"), t("A softer colour. The same headache.", "Une couleur plus douce. Le même mal de tête.")]]),
  ...outfit("moth_hunter", "hunter", t("Moth Hunter", "Chasse-papillons"), t("Follows the light. Shoots what followed it too.", "Suit la lumière. Tire sur ce qui l'a suivie aussi."), [
    ["luna_moth", t("Luna Moth", "Papillon lune"), t("Pale green, very quiet, mostly awake.", "Vert pâle, très discret, presque toujours debout.")],
    ["sunset_moth", t("Sunset Moth", "Papillon du couchant"), t("Dressed for the last light of the day.", "En tenue pour la dernière lumière du jour.")]]),
  ...outfit("bandit_king", "rogue", t("Bandit King", "Roi des bandits"), t("If it shines, it's already in his bag. The crown too.", "Si ça brille, c'est déjà dans son sac. La couronne aussi."), [
    ["red_panda", t("Red Panda", "Panda roux"), t("Twice as cute. Just as guilty.", "Deux fois plus mignon. Tout aussi coupable.")],
    ["midnight_bandit", t("Midnight Bandit", "Bandit de minuit"), t("You saw nothing. That was the plan.", "Tu n'as rien vu. C'était le plan.")]]),
  ...outfit("candle_keeper", "priest", t("Candle Keeper", "Gardien des cierges"), t("Keeps the flame, drips on everything.", "Garde la flamme, coule partout."), [
    ["moonwax", t("Moonwax", "Cire de lune"), t("Burns cold. Smells like winter.", "Brûle à froid. Sent l'hiver.")],
    ["rose_wax", t("Rose Wax", "Cire rose"), t("Lightly scented. Heavily armed.", "Légèrement parfumé. Lourdement armé.")]]),
  ...outfit("toad_caller", "shaman", t("Toad Caller", "Appelle-crapauds"), t("The toads answer. They have opinions.", "Les crapauds répondent. Ils ont des opinions."), [
    ["blue_dart", t("Blue Dart", "Dard bleu"), t("Bright colours mean do not lick.", "Couleurs vives : ne pas lécher.")],
    ["golden_toad", t("Golden Toad", "Crapaud doré"), t("Said to bring luck. Mostly brings toads.", "Porte chance, paraît-il. Amène surtout des crapauds.")]]),
  ...outfit("snowy_owl", "mage", t("Snowy Owl Sage", "Sage harfang"), t("He sees everything. He judges most of it.", "Il voit tout. Il juge presque tout."), [
    ["tawny_owl", t("Tawny Owl", "Chouette hulotte"), t("Autumn feathers, the same disapproval.", "Plumes d'automne, même désapprobation.")],
    ["night_owl", t("Night Owl", "Oiseau de nuit"), t("One more fight, then bed. Surely.", "Encore un combat, puis au lit. Promis.")]]),
  ...outfit("crow_doctor", "warlock", t("Crow Doctor", "Docteur corbeau"), t("The cure is worse. He is very proud of it.", "Le remède est pire. Il en est très fier."), [
    ["white_raven", t("White Raven", "Corbeau blanc"), t("A clean coat, for a dirty job.", "Un manteau propre, pour un sale boulot.")],
    ["plum_raven", t("Plum Raven", "Corbeau prune"), t("The doctor will see you now. Run.", "Le docteur va te recevoir. Sauve-toi.")]]),
  ...outfit("autumn_stag", "druid", t("Autumn Stag", "Cerf d'automne"), t("Sheds leaves all over the crypt. Will not sweep.", "Perd ses feuilles partout dans la crypte. Ne balaie pas."), [
    ["spring_stag", t("Spring Stag", "Cerf du printemps"), t("Everything is in bloom, the antlers included.", "Tout est en fleurs, les bois aussi.")],
    ["winter_stag", t("Winter Stag", "Cerf d'hiver"), t("The leaves froze before they could fall.", "Les feuilles ont gelé avant de tomber.")]]),
  piece("back", "ghostbone", t("Ghostbone Wings", "Ailes d'os spectrales"), t("They can't fly. Nobody has dared to tell them.", "Elles ne volent pas. Personne n'a osé leur dire.")),
  piece("back", "moth_wings", t("Moth Wings", "Ailes de papillon de nuit"), t("Four extra eyes. All of them on you.", "Quatre yeux de plus. Tous braqués sur toi.")),
  piece("back", "crow_wings", t("Crow Wings", "Ailes de corbeau"), t("Two bottles, no label, no refunds.", "Deux fioles, aucune étiquette, aucun remboursement.")),
  piece("back", "owl_wings", t("Snowy Owl Wings", "Ailes de harfang"), t("Perfectly silent. You are not.", "Parfaitement silencieuses. Toi, non.")),
  piece("back", "leaf_wings", t("Maple Wings", "Ailes d'érable"), t("Good until November.", "Bonnes jusqu'en novembre.")),
  piece("back", "candle_wings", t("Candlelight Wings", "Ailes de cierges"), t("Keep your arms down. Trust us.", "Garde les bras baissés. Crois-nous.")),
  piece("pet", "scraps", t("Scraps the Raccoon", "Grappille le raton"), t("Follows you everywhere. Keeps the change.", "Te suit partout. Garde la monnaie.")),
  piece("pet", "little_toad", t("Lily the Toad", "Nénu le crapaud"), t("Carries a pot. Won't say what's in it.", "Porte un pot. Ne dit pas ce qu'il y a dedans.")),
  piece("pet", "errand_crow", t("Quill the Crow", "Plume le corbeau"), t("Delivers medicine. Reads your mail.", "Livre les remèdes. Lit ton courrier.")),
  piece("pet", "owl_chick", t("Professor Fluff", "Professeur Duvet"), t("Has read one book. Will quote it.", "A lu un livre. Va le citer.")),
  piece("pet", "lantern_moth", t("Wick the Moth", "Mèche le papillon"), t("Finally carries a light of its own.", "Transporte enfin sa propre lumière.")),
  piece("pet", "acorn_squirrel", t("Sir Acorn", "Sire Gland"), t("Sworn to protect one nut.", "A juré de protéger une seule noisette.")),
  piece("finish", "grave_grab", t("Grave Grab", "Poigne du tombeau"), t("When a boss falls, something below comes to collect.", "Quand un boss tombe, quelque chose monte le chercher.")),
  piece("finish", "bell_toll", t("Bell Toll", "Coup de cloche"), t("It tolls for the boss. Loudly.", "Elle sonne pour le boss. Très fort.")),
  piece("finish", "toad_gulp", t("Toad Gulp", "Gobe-boss"), t("One bite. No manners.", "Une bouchée. Aucune manière.")),
  piece("finish", "root_grasp", t("Root Grasp", "Poigne des racines"), t("The forest wants a word with the boss.", "La forêt a deux mots à dire au boss.")),
  piece("finish", "crow_murder", t("Murder of Crows", "Nuée de corbeaux"), t("They were waiting for the end.", "Ils attendaient la fin.")),
  piece("pull", "pull_leaf_storm", t("Leaf Storm", "Tempête de feuilles"), t("Raking not included.", "Ratissage non compris.")),
  piece("pull", "pull_blizzard", t("Whiteout", "Blanc total"), t("Snow day, for everyone in reach.", "Tempête pour tout le monde à la ronde.")),
  piece("pull", "pull_moth_moon", t("Moth Moon", "Lune aux papillons"), t("They were all waiting for the light.", "Ils attendaient tous la lumière.")),
  piece("pull", "pull_plague_toll", t("Plague Toll", "Glas de la peste"), t("Green is not a healthy colour.", "Le vert, ce n'est pas une couleur santé.")),
  piece("pull", "pull_vigil", t("Vigil", "Veillée"), t("A hundred candles, all at once.", "Cent chandelles, toutes d'un coup.")),
  piece("pull", "pull_cherry_gust", t("Cherry Gust", "Bourrasque de cerisier"), t("Lovely. Then it lands.", "Ravissant. Puis ça tombe.")),
  piece("trail", "trail_leaves", t("Falling Leaves", "Feuilles mortes"), t("Autumn follows you around.", "L'automne te suit partout.")),
  piece("trail", "trail_snow", t("First Snow", "Première neige"), t("Melts before anyone can shovel it.", "Fond avant qu'on puisse la pelleter.")),
  piece("trail", "trail_candles", t("Candlelight", "Chandelles"), t("So you can find your way back.", "Pour retrouver ton chemin.")),
  piece("trail", "trail_moths", t("Moth Wake", "Sillage de papillons"), t("They think you're a lamp.", "Ils te prennent pour une lampe.")),
  piece("trail", "trail_paws", t("Guilty Paws", "Pattes coupables"), t("The evidence leads right to you.", "Les preuves mènent droit à toi.")),
  piece("trail", "trail_feathers", t("Loose Feathers", "Plumes au vent"), t("You're fine. You have more.", "Ça va. Il t'en reste.")),
  piece("trail", "trail_bubbles", t("Swamp Bubbles", "Bulles du marais"), t("Better not to ask what's in them.", "Mieux vaut ne pas demander ce qu'il y a dedans.")),
  piece("trail", "trail_song", t("Little Tune", "Petite mélodie"), t("Stuck in your head, and on the floor.", "Elle te reste en tête, et par terre.")),
  piece("frame", "bell", t("Bell frame", "Cadre de la cloche"), t("Old bronze that still hums a little.", "Du vieux bronze qui résonne encore un peu.")),
  piece("frame", "moth", t("Moth frame", "Cadre du papillon"), t("Settled on your name. Won't move.", "Posé sur ton nom. Ne bouge plus.")),
  piece("frame", "wax", t("Wax frame", "Cadre de cire"), t("A quiet blue flame over your name.", "Une petite flamme bleue au-dessus de ton nom.")),
  piece("frame", "lily", t("Lily pad frame", "Cadre du nénuphar"), t("Room for one small toad.", "Place pour un petit crapaud.")),
  piece("frame", "feather", t("Feather frame", "Cadre de plume"), t("Light. A bit dramatic.", "Léger. Un peu dramatique.")),
  piece("frame", "maple", t("Maple frame", "Cadre d'érable"), t("Red gold, straight off the tree.", "De l'or rouge, tout droit de l'arbre.")),
  { id: "window_shopper", kind: "title", embers: 150, name: t("Window Shopper", "Lèche-vitrine"),
    text: t("Just looking, thanks.", "Je regarde seulement, merci.") },
  { id: "lantern", kind: "frame", embers: 400, name: t("Lantern frame", "Cadre de la lanterne"),
    text: t("Warm brass around your name.", "Du laiton chaud autour de ton nom.") },
  { id: "ghostfire", kind: "frame", embers: 800, name: t("Ghostfire frame", "Cadre de feu spectral"),
    text: t("Green flames that never burn out.", "Des flammes vertes qui ne s'éteignent jamais.") }
];

export const FOR_SHINIES = SHOP.filter((i) => i.shinies), FOR_EMBERS = SHOP.filter((i) => i.embers);
const BY_ID = new Map(SHOP.map((i) => [i.id, i]));
export const shopItem = (id: string | null | undefined): ShopItem | null => BY_ID.get(id ?? "") ?? null;
/** An outfit and its other colours, the first one first. */
export const colorsOf = (item: ShopItem): ShopItem[] => { const base = item.of ?? item.id; return SHOP.filter((i) => i.id === base || i.of === base); };

/** Pieces painted for each other: an outfit first, then what goes with it, and their colour on the shelves. The shop shows them together;
 * each is still got by itself, at its own price. */
export interface Look { tone: string; pieces: readonly string[] }
export const LOOKS: readonly Look[] = [
  { tone: "#3fd0b4", pieces: ["gravekeeper", "ghostbone", "grave_grab"] },
  { tone: "#c9a04a", pieces: ["bell_ringer", "bell_toll", "trail_song", "bell"] },
  { tone: "#a884e8", pieces: ["moth_hunter", "moth_wings", "lantern_moth", "pull_moth_moon", "trail_moths", "moth"] },
  { tone: "#5fc7c0", pieces: ["bandit_king", "scraps", "trail_paws"] },
  { tone: "#6fa4ff", pieces: ["candle_keeper", "candle_wings", "pull_vigil", "trail_candles", "wax"] },
  { tone: "#7fbe4e", pieces: ["toad_caller", "little_toad", "toad_gulp", "trail_bubbles", "lily"] },
  { tone: "#7cc4f4", pieces: ["snowy_owl", "owl_wings", "owl_chick", "pull_blizzard", "trail_snow"] },
  { tone: "#6d7fe0", pieces: ["crow_doctor", "crow_wings", "errand_crow", "crow_murder", "pull_plague_toll", "trail_feathers", "feather"] },
  { tone: "#ff9040", pieces: ["autumn_stag", "leaf_wings", "acorn_squirrel", "root_grasp", "pull_leaf_storm", "trail_leaves", "maple"] }
];
/** The look a piece belongs to; an outfit's other colour belongs to its outfit's. */
export const lookOf = (item: ShopItem): Look | null => LOOKS.find((l) => l.pieces.includes(item.of ?? item.id)) ?? null;

/** Pieces worn one at a time by every hero. */
export const WORN_BY_ALL = ["back", "pet", "finish", "trail", "pull"] as const;
type ForAll = (typeof WORN_BY_ALL)[number];
const forAll = (kind: ShopKind): kind is ForAll => (WORN_BY_ALL as readonly string[]).includes(kind);

/** What the player chose to wear from the shop: a set a hero, and one of each other kind for all of them. */
export interface ShopWear extends Partial<Record<ForAll, string>> { sets?: Partial<Record<HeroId, string>>; /** The day a piece was last tried in a fight. */ tried?: Record<string, string> }
const HEROES: readonly HeroId[] = ["warrior", "paladin", "hunter", "rogue", "priest", "shaman", "mage", "warlock", "druid"];

export function parseWear(raw: unknown): ShopWear | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>, out: ShopWear = {};
  const is = (id: unknown, kind: ShopKind): id is string => typeof id === "string" && shopItem(id)?.kind === kind;
  if (r["sets"] && typeof r["sets"] === "object") {
    const sets: Partial<Record<HeroId, string>> = {};
    for (const h of HEROES) { const id = (r["sets"] as Record<string, unknown>)[h]; if (is(id, "set") && shopItem(id)!.hero === h) sets[h] = id; }
    if (Object.keys(sets).length) out.sets = sets;
  }
  for (const kind of WORN_BY_ALL) if (is(r[kind], kind)) out[kind] = r[kind] as string;
  if (r["tried"] && typeof r["tried"] === "object") {
    const tried = Object.fromEntries(Object.entries(r["tried"] as Record<string, unknown>).filter((e): e is [string, string] => !!shopItem(e[0]) && typeof e[1] === "string"));
    if (Object.keys(tried).length) out.tried = tried;
  }
  return Object.keys(out).length ? out : null;
}

/** Puts a piece on (its hero's, or everyone's), or takes it off when it is on. */
export function toggleWear(w: ShopWear, item: ShopItem): void {
  if (item.kind === "set") {
    const sets = { ...w.sets }, h = item.hero!;
    if (sets[h] === item.id) delete sets[h]; else sets[h] = item.id;
    if (Object.keys(sets).length) w.sets = sets; else delete w.sets;
  } else if (forAll(item.kind)) { if (w[item.kind] === item.id) delete w[item.kind]; else w[item.kind] = item.id; }
}
export const wears = (w: ShopWear | undefined, item: ShopItem): boolean =>
  item.kind === "set" ? w?.sets?.[item.hero!] === item.id : forAll(item.kind) ? w?.[item.kind] === item.id : false;

/** The War Banner pack's crown, by the pack's id (game/cosmetics.ts CROWNS): worn like a piece, never sold here. */
export const WAR_CROWN = "supporter";

/** What shows on a hero: only what is owned, plus the piece being tried. */
export type Outfit = Wear;
export function outfitOf(w: ShopWear | undefined, hero: HeroId, owns: (id: string) => boolean, trying?: ShopItem | null): Outfit {
  const out: Outfit = {}, set = w?.sets?.[hero];
  if (set && owns(set)) out.set = set;
  for (const kind of WORN_BY_ALL) { const id = w?.[kind]; if (id && owns(id)) out[kind] = id; }
  if (trying && (forAll(trying.kind) || (trying.kind === "set" && trying.hero === hero))) out[trying.kind] = trying.id;
  return out;
}

/** What a co-op partner's phone says their hero wears: only pieces this phone knows, on the hero they are for. */
export function seatWear(raw: unknown, hero: HeroId): Outfit {
  const r = raw && typeof raw === "object" ? raw as Record<string, unknown> : {}, out: Outfit = {};
  for (const kind of ["set", ...WORN_BY_ALL] as const) {
    const item = typeof r[kind] === "string" ? shopItem(r[kind] as string) : null;
    if (item?.kind === kind && (kind !== "set" || item.hero === hero)) out[kind] = item.id;
  }
  if (r["crown"] === WAR_CROWN) out.crown = WAR_CROWN;
  return out;
}

/** The piece worn for the next fight only ("Try it in a fight"), once a day each. */
let trial: ShopItem | null = null;
export const setTrial = (item: ShopItem | null): void => { trial = item; };
export const takeTrial = (): ShopItem | null => { const now = trial; trial = null; return now; };
export const triedToday = (w: ShopWear | undefined, id: string, day: string): boolean => w?.tried?.[id] === day;
