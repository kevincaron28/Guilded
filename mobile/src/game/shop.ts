// Trash Pull's shop (Kevin, 27 December 2026: "start researching and creating cosmetics and shop items"): what is in it, what each
// piece costs and who wears it. Looks only, never strength. Two ways to get a piece: a one-time Google Play purchase (ads/shopStore.ts
// answers what is owned; it is never written into the save, so a refund takes it back), or embers, which nobody can buy.
import type { Text, HeroId } from "../play/engine";
import type { Wear } from "../play/looks";

const t = (en: string, fr: string): Text => ({ en, fr });

/** set: a painted outfit for one hero. back, pet and finish: for every hero. title and frame: beside the name. */
export type ShopKind = "set" | "back" | "pet" | "finish" | "title" | "frame";
export interface ShopItem { id: string; kind: ShopKind; name: Text; text: Text; hero?: HeroId; /** Google Play's product. */ product?: string; /** Or its price in embers. */ embers?: number }

export const SHOP: readonly ShopItem[] = [
  { id: "bandit_king", kind: "set", hero: "rogue", product: "set_bandit_king", name: t("Bandit King", "Roi des bandits"),
    text: t("If it shines, it's already in his bag. The crown too.", "Si ça brille, c'est déjà dans son sac. La couronne aussi.") },
  { id: "gravekeeper", kind: "set", hero: "warrior", product: "set_gravekeeper", name: t("Gravekeeper", "Gardien des tombes"),
    text: t("Graves dug, graves guarded. Knocking from inside is extra.", "Tombes creusées, tombes gardées. Frapper de l'intérieur, c'est en plus.") },
  { id: "snowy_owl", kind: "set", hero: "mage", product: "set_snowy_owl", name: t("Snowy Owl Sage", "Sage harfang"),
    text: t("He sees everything. He judges most of it.", "Il voit tout. Il juge presque tout.") },
  { id: "ghostbone", kind: "back", product: "back_ghostbone", name: t("Ghostbone Wings", "Ailes d'os spectrales"),
    text: t("They can't fly. Nobody has dared to tell them.", "Elles ne volent pas. Personne n'a osé leur dire.") },
  { id: "scraps", kind: "pet", product: "pet_scraps", name: t("Scraps the Raccoon", "Grappille le raton"),
    text: t("Follows you everywhere. Keeps the change.", "Te suit partout. Garde la monnaie.") },
  { id: "grave_grab", kind: "finish", product: "finish_grave_grab", name: t("Grave Grab", "Poigne du tombeau"),
    text: t("When a boss falls, something below comes to collect.", "Quand un boss tombe, quelque chose monte le chercher.") },
  { id: "window_shopper", kind: "title", embers: 150, name: t("Window Shopper", "Lèche-vitrine"),
    text: t("Just looking, thanks.", "Je regarde seulement, merci.") },
  { id: "lantern", kind: "frame", embers: 400, name: t("Lantern frame", "Cadre de la lanterne"),
    text: t("Warm brass around your name.", "Du laiton chaud autour de ton nom.") },
  { id: "ghostfire", kind: "frame", embers: 800, name: t("Ghostfire frame", "Cadre de feu spectral"),
    text: t("Green flames that never burn out.", "Des flammes vertes qui ne s'éteignent jamais.") }
];
/** Every piece sold above, in one purchase. */
export const BUNDLE = { product: "bundle_crypt", name: t("The Crypt Collection", "La collection de la crypte") } as const;

export const PAID = SHOP.filter((i) => i.product), FOR_EMBERS = SHOP.filter((i) => i.embers);
export const shopItem = (id: string | null | undefined): ShopItem | null => SHOP.find((i) => i.id === id) ?? null;

/** What the player chose to wear from the shop: a set a hero, and a back piece, a companion and a finisher for all of them. */
export interface ShopWear { sets?: Partial<Record<HeroId, string>>; back?: string; pet?: string; finish?: string; /** The day a piece was last tried in a fight. */ tried?: Record<string, string> }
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
  for (const kind of ["back", "pet", "finish"] as const) if (is(r[kind], kind)) out[kind] = r[kind] as string;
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
  } else if (item.kind === "back" || item.kind === "pet" || item.kind === "finish") { if (w[item.kind] === item.id) delete w[item.kind]; else w[item.kind] = item.id; }
}
export const wears = (w: ShopWear | undefined, item: ShopItem): boolean =>
  item.kind === "set" ? w?.sets?.[item.hero!] === item.id : item.kind === "back" || item.kind === "pet" || item.kind === "finish" ? w?.[item.kind] === item.id : false;

/** What shows on a hero: only what is owned, plus the piece being tried. */
export type Outfit = Wear;
export function outfitOf(w: ShopWear | undefined, hero: HeroId, owns: (id: string) => boolean, trying?: ShopItem | null): Outfit {
  const out: Outfit = {}, set = w?.sets?.[hero];
  if (set && owns(set)) out.set = set;
  for (const kind of ["back", "pet", "finish"] as const) { const id = w?.[kind]; if (id && owns(id)) out[kind] = id; }
  if (trying && (trying.kind === "back" || trying.kind === "pet" || trying.kind === "finish" || (trying.kind === "set" && trying.hero === hero))) out[trying.kind] = trying.id;
  return out;
}

/** What a co-op partner's phone says their hero wears: only pieces this phone knows, on the hero they are for. */
export function seatWear(raw: unknown, hero: HeroId): Outfit {
  const r = raw && typeof raw === "object" ? raw as Record<string, unknown> : {}, out: Outfit = {};
  for (const kind of ["set", "back", "pet", "finish"] as const) {
    const item = typeof r[kind] === "string" ? shopItem(r[kind] as string) : null;
    if (item?.kind === kind && (kind !== "set" || item.hero === hero)) out[kind] = item.id;
  }
  return out;
}

/** The piece worn for the next fight only ("Try it in a fight"), once a day each. */
let trial: ShopItem | null = null;
export const setTrial = (item: ShopItem | null): void => { trial = item; };
export const takeTrial = (): ShopItem | null => { const now = trial; trial = null; return now; };
export const triedToday = (w: ShopWear | undefined, id: string, day: string): boolean => w?.tried?.[id] === day;
