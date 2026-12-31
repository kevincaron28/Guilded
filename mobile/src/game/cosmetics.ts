// Trash Pull 1.3 "Season of Frost": cosmetics, all drawn in code and none of them adding power. A chosen title (the renown
// titles the account has reached, plus titles earned in a season or an event), a nameplate frame (a coloured frame around the
// player's name and portrait on the hub and in party lists) and a hero look (a colour wash over the hero in a run and on the
// hub, campaign, Endless Horde and event runs only: the crypts and co-op show the plain hero). Saved in the account (campaign/account.ts).
// The War Banner pack (ads/supporterPack.ts) adds one of each of SUPPORTER, worn only while Google Play says it is owned;
// so does the sign-up gift (ads/signupReward.ts) with DRAGONFIRE.
import type { HeroId, Text } from "../play/engine";
import { TITLES, renownLevel, type Account } from "../campaign/account";
import { hw } from "../campaign/hallWords";
import { ownsDragonfire } from "../ads/signupReward";
import { ownsSupporterPack } from "../ads/supporterPack";
import type { Lang } from "../i18n";
import { HERO_LOOK, type SkinId } from "../play/looks";
import type { PlateId } from "./skins";
import { gotPiece, spendShinies, type Wallet } from "./shinies";
import { FOR_SHINIES, WAR_CROWN, outfitOf, parseWear, shopItem, takeTrial, toggleWear, wears as wearsPiece, type Outfit, type ShopItem, type ShopWear } from "./shop";

const t = (en: string, fr: string): Text => ({ en, fr });

/** Titles a season track or an event gives (the renown titles are in campaign/account.ts TITLES). */
export const EARNED_TITLES: { id: string; name: Text }[] = [
  { id: "frostbitten", name: t("Frostbitten", "Mordu du givre") },
  { id: "snow_puller", name: t("Snow Puller", "Puller des neiges") },
  { id: "icebreaker", name: t("Icebreaker", "Brise-glace") },
  { id: "blizzard_tank", name: t("Blizzard Tank", "Tank du blizzard") },
  { id: "frost_monarch", name: t("Frost Monarch", "Monarque du givre") },
  { id: "frostfall_legend", name: t("Frostfall Legend", "Légende de la Tombée du givre") },
  // the launch event and Horde Weeks (game/events.ts)
  { id: "day_one", name: t("Day One Puller", "Puller du premier jour") },
  { id: "headliner", name: t("Headliner", "Tête d'affiche") },
  { id: "great_puller", name: t("The Great Puller", "Maître du Grand Ménage") },
  { id: "sweeper", name: t("Street Sweeper", "Balayeur de rues") },
  // the launch sign-in bonus (events.ts gifts) and the sign-in streak (game/dailyGifts.ts)
  { id: "opening_act", name: t("Opening Act", "Première partie") },
  { id: "front_row", name: t("Front Row", "Premier rang") },
  { id: "early_bird", name: t("Early Bird", "Lève-tôt") },
  { id: "old_faithful", name: t("Old Faithful", "Pilier de la place") },
  { id: "last_standing", name: t("Last One Standing", "Dernier debout") },
  { id: "crypt_regular", name: t("Crypt Regular", "Habitué de la crypte") },
  { id: "horde_breaker", name: t("Horde Breaker", "Briseur de horde") },
  { id: "warden_breaker", name: t("Warden Breaker", "Briseur du Gardien") },
  { id: "tidebreaker", name: t("Tidebreaker", "Brise-marée") },
  // Season 2, the Season of Embers (game/season.ts)
  { id: "emberborn", name: t("Emberborn", "Né des braises") },
  { id: "ash_walker", name: t("Ash Walker", "Marcheur des cendres") },
  { id: "flamecaller", name: t("Flamecaller", "Appelle-flamme") },
  { id: "cinder_tank", name: t("Cinder Tank", "Tank des cendres") },
  { id: "ember_monarch", name: t("Ember Monarch", "Monarque des braises") },
  // Ember Night, the Season of Embers' event (game/events.ts)
  { id: "kindled", name: t("Kindled", "Attisé") },
  { id: "night_burner", name: t("Night Burner", "Brûleur de nuit") },
  // the shop, for embers (game/shop.ts)
  { id: "window_shopper", name: t("Window Shopper", "Lèche-vitrine") },
  // the War Banner pack
  { id: "supporter", name: t("Banner Lord", "Porte-étendard") },
  // the gift for signing up on Google Play before the launch
  { id: "dragonfire", name: t("Dragonfire", "Feu de dragon") }
];

/** Nameplate frames: the frame's colour, its glow, and an inner line for the double frames. `pulse`: its border breathes between its two colours. */
export interface FrameDef { id: string; name: Text; color: string; glow: string; inner?: string; pulse?: boolean; /** Drawn with a painted set's crest and gems (Nameplate.tsx). */ painted?: PlateId; /** A small sign over the middle: shopArt.ts mark-<name>. */ mark?: string }
export const FRAMES: FrameDef[] = [
  { id: "rime", name: t("Rime frame", "Cadre de givre"), color: "#8fd0ee", glow: "#6fc4ff" },
  { id: "aurora", name: t("Aurora frame", "Cadre d'aurore"), color: "#5fe3b4", glow: "#3fffc0", inner: "#b58cff" },
  { id: "glacier", name: t("Glacier frame", "Cadre du glacier"), color: "#e4f4ff", glow: "#a8dcff", inner: "#6fa8d8" },
  { id: "frostfire", name: t("Frostfire frame", "Cadre de feu-givre"), color: "#ff8a5a", glow: "#ff6a3a", inner: "#8fd0ee" },
  { id: "confetti", name: t("Confetti frame", "Cadre confettis"), color: "#ff5fa2", glow: "#ffc94a", inner: "#5fd0ff" },
  { id: "grand_opening", name: t("Grand Opening frame", "Cadre de la grande ouverture"), color: "#ffc94a", glow: "#ffdf7a", inner: "#d0304a" },
  { id: "horde_iron", name: t("Horde Iron frame", "Cadre en fer de la Horde"), color: "#8a8f98", glow: "#ff7a4a", inner: "#ff7a4a" },
  // the Key Cup's prize (game/springEvents.ts): a key 10 won during the cup
  { id: "keycup", name: t("Key Cup frame", "Cadre de la Coupe des clés"), color: "#d8b45a", glow: "#ffd36a", inner: "#3fa7a0" },
  // sign-in gifts: the launch's fourth day, and streaks of 14 and 100 days (game/dailyGifts.ts)
  { id: "ticket", name: t("Golden Ticket frame", "Cadre du billet doré"), color: "#e8b23a", glow: "#ffe08a", inner: "#7a1f2e" },
  { id: "hearth", name: t("Hearth frame", "Cadre du foyer"), color: "#c9713a", glow: "#ffb066" },
  { id: "centennial", name: t("Centennial frame", "Cadre du centenaire"), color: "#f4f0e0", glow: "#ffe9a8", inner: "#b58cff" },
  // Season 2, the Season of Embers
  { id: "ash", name: t("Ash frame", "Cadre de cendre"), color: "#9a948e", glow: "#d0c8c0" },
  { id: "ember", name: t("Ember frame", "Cadre de braise"), color: "#ff7a2a", glow: "#ff5a1a" },
  { id: "magma", name: t("Magma frame", "Cadre de magma"), color: "#ff4a2a", glow: "#ff2a0a", inner: "#ffb02a" },
  { id: "phoenix", name: t("Phoenix frame", "Cadre du phénix"), color: "#ffcf4a", glow: "#ff8a2a", inner: "#ff3a3a" },
  // Ember Night's prize (game/events.ts)
  { id: "cinderstorm", name: t("Cinderstorm frame", "Cadre de tempête de cendres"), color: "#d0304a", glow: "#ff7a2a", inner: "#3a3030" },
  // the shop's painted ones, each with a small sign over the middle
  { id: "bell", name: t("Bell frame", "Cadre de la cloche"), color: "#8fa888", glow: "#d9b45a", inner: "#d9a03a", mark: "bell" },
  { id: "moth", name: t("Moth frame", "Cadre du papillon"), color: "#a68ad8", glow: "#cbb4ff", inner: "#e4dcff", mark: "moth" },
  { id: "wax", name: t("Wax frame", "Cadre de cire"), color: "#efe6d2", glow: "#7fb6ff", inner: "#5f9df0", mark: "flame" },
  { id: "lily", name: t("Lily pad frame", "Cadre du nénuphar"), color: "#5fae45", glow: "#a8e07a", inner: "#ffb3d0", mark: "lily" },
  { id: "feather", name: t("Feather frame", "Cadre de plume"), color: "#4a5aa8", glow: "#7f92f0", inner: "#c9d2ff", mark: "feather" },
  { id: "maple", name: t("Maple frame", "Cadre d'érable"), color: "#d9622a", glow: "#ffa03a", inner: "#ffcf5a", mark: "leaf0" },
  // the shop, for embers (game/shop.ts)
  { id: "lantern", name: t("Lantern frame", "Cadre de la lanterne"), color: "#d99a3a", glow: "#ffc46a", inner: "#5a3a1a" },
  { id: "ghostfire", name: t("Ghostfire frame", "Cadre de feu spectral"), color: "#2fd6a0", glow: "#5affc8", inner: "#c9b48a" },
  // the War Banner pack
  { id: "supporter", name: t("War Banner frame", "Cadre de l'étendard"), color: "#e0a436", glow: "#a56bff", inner: "#8f5cff", painted: "banner" },
  // the sign-up gift: a banner's royal blue and gold
  { id: "dragonfire", name: t("Dragonfire frame", "Cadre Feu de dragon"), color: "#f0a92c", glow: "#ff6a1a", inner: "#8f1420", painted: "dragonfire" }
];

/** Hero looks: a colour wash (red, green, blue 0 to 1, and how strong) laid over the hero's own picture. */
export interface LookDef { id: string; name: Text; tint: [number, number, number]; strength: number; /** A painted set: its own picture of every hero, in place of the colour. */ skin?: SkinId }
export const LOOKS: LookDef[] = [
  { id: "frostbite", name: t("Frostbite look", "Allure engelure"), tint: [0.55, 0.82, 1], strength: 0.4 },
  { id: "aurora", name: t("Aurora look", "Allure d'aurore"), tint: [0.42, 1, 0.72], strength: 0.36 },
  { id: "snowblind", name: t("Snowblind look", "Allure blanc total"), tint: [0.96, 0.98, 1], strength: 0.46 },
  { id: "golden", name: t("Golden look", "Allure dorée"), tint: [1, 0.8, 0.25], strength: 0.46 },
  { id: "embercoat", name: t("Embercoat look", "Allure de braise"), tint: [1, 0.42, 0.2], strength: 0.4 },
  // sign-in gifts: the launch's seventh day, and a streak of 30 days
  { id: "spotlight", name: t("Spotlight look", "Allure sous les projecteurs"), tint: [1, 0.55, 0.85], strength: 0.36 },
  { id: "moonlit", name: t("Moonlit look", "Allure au clair de lune"), tint: [0.6, 0.62, 1], strength: 0.4 },
  // Season 2, the Season of Embers
  { id: "cinder", name: t("Cinder look", "Allure de cendre"), tint: [0.58, 0.52, 0.5], strength: 0.42 },
  { id: "magma", name: t("Magma look", "Allure de magma"), tint: [1, 0.45, 0.2], strength: 0.4 },
  { id: "phoenix", name: t("Phoenix look", "Allure du phénix"), tint: [1, 0.78, 0.3], strength: 0.42 },
  // the sign-up gift
  { id: "dragonfire", name: t("Dragonfire look", "Allure Feu de dragon"), tint: [1, 0.45, 0.15], strength: 0, skin: "dragonfire" }
];

/** PULL blasts: how the one-minute fights' PULL looks (play/render.ts and play/fx.ts draw it). The usual one is gold and orange. */
export interface PullDef { id: string; name: Text; style: "banner" }
export const PULLS: PullDef[] = [
  { id: "supporter", name: t("War Banner PULL", "PULL de l'étendard"), style: "banner" }
];
/** Crowns: on the hero's head everywhere it shows, on partners' phones too (play/banner.ts, game/CrownArt.tsx). */
export interface CrownDef { id: string; name: Text }
export const CROWNS: CrownDef[] = [{ id: WAR_CROWN, name: t("War crown", "Couronne de guerre") }];

/** The War Banner pack (ads/supporterPack.ts; first planned as a plain supporter pack, never sold): its title, frame, PULL and crown
 * all go by this id. Never kept in the account's lists. */
export const SUPPORTER = "supporter";
/** The sign-up gift: its title, frame and hero look, the same way. */
export const DRAGONFIRE = "dragonfire" as const;
/** What only Google Play can give: never read from a save's lists. */
const FROM_PLAY: ReadonlySet<string> = new Set([SUPPORTER, DRAGONFIRE]);
export type CosmeticKind = "title" | "frame" | "look" | "pull" | "crown";

export interface Cosmetics { titles: string[]; frames: string[]; looks: string[]; title?: string; frame?: string; look?: string; pull?: string; crown?: string; /** What is worn from the shop (game/shop.ts); only what is owned shows. */ shop?: ShopWear }
export const newCosmetics = (): Cosmetics => ({ titles: [], frames: [], looks: [] });

const known = (ids: readonly { id: string }[]) => new Set(ids.map((x) => x.id));
const TITLE_IDS = known(EARNED_TITLES), FRAME_IDS = known(FRAMES), LOOK_IDS = known(LOOKS), PULL_IDS = known(PULLS), CROWN_IDS = known(CROWNS);

export function parseCosmetics(raw: unknown): Cosmetics | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const list = (v: unknown, ok: Set<string>) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && !FROM_PLAY.has(x) && ok.has(x)))] : []);
  const out: Cosmetics = { titles: list(r["titles"], TITLE_IDS), frames: list(r["frames"], FRAME_IDS), looks: list(r["looks"], LOOK_IDS) };
  const renownIds = new Set(TITLES.map(([, id]) => id));
  if (typeof r["title"] === "string" && (TITLE_IDS.has(r["title"]) || renownIds.has(r["title"]))) out.title = r["title"];
  if (typeof r["frame"] === "string" && FRAME_IDS.has(r["frame"])) out.frame = r["frame"];
  if (typeof r["look"] === "string" && LOOK_IDS.has(r["look"])) out.look = r["look"];
  if (typeof r["pull"] === "string" && PULL_IDS.has(r["pull"])) out.pull = r["pull"];
  if (typeof r["crown"] === "string" && CROWN_IDS.has(r["crown"])) out.crown = r["crown"];
  const shop = parseWear(r["shop"]);
  if (shop) out.shop = shop;
  return out;
}

/** Gives a cosmetic to the account (once). */
export function grantCosmetic(a: Account, kind: "title" | "frame" | "look", id: string): void {
  const c = a.cosmetics ?? newCosmetics();
  const list = kind === "title" ? c.titles : kind === "frame" ? c.frames : c.looks;
  if (!list.includes(id)) list.push(id);
  a.cosmetics = c;
}

/** Every title the account may show: the renown titles reached, then the earned ones. */
export function titleChoices(a: Account): string[] {
  const level = renownLevel(a.renown).level;
  return [...TITLES.filter(([at]) => at <= level).map(([, id]) => id), ...(a.cosmetics?.titles ?? []), ...bought(), ...gifted()];
}
type Wearer = { cosmetics?: Cosmetics; shiny?: Wallet };
/** The shop's frames got with Shinies (what is owned there is in the wallet, not in the lists above). */
const shopFrames = (a: Wearer): string[] => FOR_SHINIES.filter((i) => i.kind === "frame" && gotPiece(a, i.id)).map((i) => i.id);
const bought = (): string[] => (ownsSupporterPack() ? [SUPPORTER] : []);
const gifted = (): string[] => (ownsDragonfire() ? [DRAGONFIRE] : []);
export const frameChoices = (a: Wearer): string[] => [...(a.cosmetics?.frames ?? []), ...shopFrames(a), ...bought(), ...gifted()];
export const lookChoices = (a: Wearer): string[] => [...(a.cosmetics?.looks ?? []), ...gifted()];
export const pullChoices = (): string[] => bought();
export const crownChoices = (): string[] => bought();

/** Picks what to show (null: back to the default). Only an owned cosmetic can be picked. Returns whether it changed. */
export function chooseCosmetic(a: Account, kind: CosmeticKind, id: string | null): boolean {
  const owned = kind === "title" ? titleChoices(a) : kind === "frame" ? frameChoices(a) : kind === "look" ? lookChoices(a) : kind === "pull" ? pullChoices() : crownChoices();
  if (id !== null && !owned.includes(id)) return false;
  const c = a.cosmetics ?? newCosmetics();
  if (id === null) delete c[kind]; else c[kind] = id;
  // one PULL at a time: the pack's takes the shop's off
  if (kind === "pull" && id !== null && c.shop?.pull) { c.shop = { ...c.shop }; delete c.shop.pull; }
  a.cosmetics = c;
  return true;
}

/** The title shown: the one chosen while still owned, else the highest renown title (null: none yet). */
export function shownTitle(a: Account | null): string | null {
  if (!a) return null;
  const chosen = a.cosmetics?.title;
  if (chosen && titleChoices(a).includes(chosen)) return chosen;
  const level = renownLevel(a.renown).level;
  return [...TITLES].reverse().find(([at]) => at <= level)?.[1] ?? null;
}
export const shownFrame = (a: Wearer | null): FrameDef | null => {
  const id = a?.cosmetics?.frame;
  return a && id && frameChoices(a).includes(id) ? FRAMES.find((f) => f.id === id) ?? null : null;
};
export const shownLook = (a: Wearer | null): LookDef | null => {
  const id = a?.cosmetics?.look;
  return a && id && lookChoices(a).includes(id) ? LOOKS.find((l) => l.id === id) ?? null : null;
};
export const shownPull = (a: Wearer | null): PullDef | null => {
  const id = a?.cosmetics?.pull;
  return id && pullChoices().includes(id) ? PULLS.find((p) => p.id === id) ?? null : null;
};

export const shownCrown = (a: Wearer | null): CrownDef | null => {
  const id = a?.cosmetics?.crown;
  return id && crownChoices().includes(id) ? CROWNS.find((c) => c.id === id) ?? null : null;
};
/** An outfit with the crown on it, when one is worn. */
const crowned = (a: Wearer | null, outfit: Outfit): Outfit => { const c = shownCrown(a); return c ? { ...outfit, crown: c.id } : outfit; };

/** The War Banner pack: whether all of it is worn, and putting it all on. */
const SUPPORTER_KINDS = ["title", "frame", "pull", "crown"] as const;
export const wearsSupporter = (a: Wearer): boolean => SUPPORTER_KINDS.every((kind) => a.cosmetics?.[kind] === SUPPORTER);
export const wearSupporter = (a: Account): void => { for (const kind of SUPPORTER_KINDS) chooseCosmetic(a, kind, SUPPORTER); };
/** Puts the whole sign-up gift on. */
export const wearDragonfire = (a: Account): void => { for (const kind of ["title", "frame", "look"] as const) chooseCosmetic(a, kind, DRAGONFIRE); };

/** What the hero wears into a fight that shows it (campaign, Endless Horde, events), set just before the fight starts. */
export function dressHero(a: Account | null): void {
  const look = shownLook(a);
  HERO_LOOK.skin = look?.skin ?? null;
  HERO_LOOK.tint = look && !look.skin ? [...look.tint, look.strength] : null;
  HERO_LOOK.pull = shownPull(a)?.style ?? null;
  const shop = a?.cosmetics?.shop, trying = takeTrial();
  HERO_LOOK.wear = (hero) => crowned(a, outfitOf(shop, hero as HeroId, (id) => gotPiece(a, id), trying));
}

/** What a hero shows from the shop, on the home and in the shop itself (`trying`: the piece being looked at). */
export const shownOutfit = (a: Wearer | null, hero: HeroId, trying?: ShopItem | null): Outfit => crowned(a, outfitOf(a?.cosmetics?.shop, hero, (id) => gotPiece(a, id), trying));

/** Owned, whichever way it was paid. */
export const ownsShopItem = (a: Wearer | null, item: ShopItem): boolean =>
  item.shinies ? gotPiece(a, item.id) : item.kind === "title" ? !!a?.cosmetics?.titles.includes(item.id) : !!a?.cosmetics?.frames.includes(item.id);

export const wearsShopItem = (a: Wearer | null, item: ShopItem): boolean =>
  item.kind === "title" || item.kind === "frame" ? a?.cosmetics?.[item.kind] === item.id : wearsPiece(a?.cosmetics?.shop, item);

/** Puts an owned piece on, or takes it off. */
export function wearShopItem(a: Account, item: ShopItem): boolean {
  if (!ownsShopItem(a, item)) return false;
  if (item.kind === "title" || item.kind === "frame") return chooseCosmetic(a, item.kind, a.cosmetics?.[item.kind] === item.id ? null : item.id);
  const c = a.cosmetics ?? newCosmetics(), shop = { ...c.shop };
  toggleWear(shop, item);
  if (item.kind === "pull") delete c.pull;
  c.shop = shop; a.cosmetics = c;
  return true;
}

/** What still stands between a piece and the player who has the coins: a colour needs its outfit first. */
export const needsFirst = (a: Wearer | null, item: ShopItem): ShopItem | null => (item.of && !gotPiece(a, item.of) ? shopItem(item.of) : null);
/** Buys a piece with Shinies and puts it on. False when it is owned already, its outfit is missing or the coins are short. */
export function buyWithShinies(a: Account, id: string): boolean {
  const item = shopItem(id);
  if (!item?.shinies || needsFirst(a, item) || !spendShinies(a, id, item.shinies)) return false;
  if (!wearsShopItem(a, item)) wearShopItem(a, item);
  return true;
}

/** Buys a piece with embers and puts it on. False when it is owned already or the embers are short. */
export function buyWithEmbers(a: Account, id: string): boolean {
  const item = shopItem(id);
  if (!item?.embers || (item.kind !== "title" && item.kind !== "frame") || ownsShopItem(a, item) || a.embers < item.embers) return false;
  a.embers -= item.embers;
  grantCosmetic(a, item.kind, item.id);
  chooseCosmetic(a, item.kind, item.id);
  return true;
}

/** A title's name (renown or earned); null for an unknown id (a partner on a newer version). */
export function titleName(lang: Lang, id: string | null | undefined): string | null {
  if (!id) return null;
  const earned = EARNED_TITLES.find((x) => x.id === id);
  if (earned) return earned.name[lang];
  return TITLES.some(([, x]) => x === id) ? hw(lang, `title_${id}`) : null;
}
export const frameDef = (id: unknown): FrameDef | null => (typeof id === "string" ? FRAMES.find((f) => f.id === id) ?? null : null);
export const lookDef = (id: unknown): LookDef | null => (typeof id === "string" ? LOOKS.find((l) => l.id === id) ?? null : null);
/** A look's colour for React Native (the hub and the season page lay it over the hero's picture). */
export const rgb = (c: readonly number[]): string => `rgb(${Math.round(c[0]! * 255)}, ${Math.round(c[1]! * 255)}, ${Math.round(c[2]! * 255)})`;
