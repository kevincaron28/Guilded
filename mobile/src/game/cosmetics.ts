// Trash Pull 1.3 "Season of Frost": cosmetics, all drawn in code and none of them adding power. A chosen title (the renown
// titles the account has reached, plus titles earned in a season or an event), a nameplate frame (a coloured frame around the
// player's name and portrait on the hub and in party lists) and a hero look (a colour wash over the hero in a run and on the
// hub, campaign, Endless Horde and event runs only: the crypts and co-op show the plain hero). Saved in the account (campaign/account.ts).
import type { Text } from "../play/engine";
import { TITLES, renownLevel, type Account } from "../campaign/account";
import { hw } from "../campaign/hallWords";
import type { Lang } from "../i18n";

const t = (en: string, fr: string): Text => ({ en, fr });

/** Titles a season track or an event gives (the renown titles are in campaign/account.ts TITLES). */
export const EARNED_TITLES: { id: string; name: Text }[] = [
  { id: "frostbitten", name: t("Frostbitten", "Mordu du givre") },
  { id: "snow_puller", name: t("Snow Puller", "Puller des neiges") },
  { id: "icebreaker", name: t("Icebreaker", "Brise-glace") },
  { id: "blizzard_tank", name: t("Blizzard Tank", "Tank du blizzard") },
  { id: "frost_monarch", name: t("Frost Monarch", "Monarque du givre") },
  { id: "frostfall_legend", name: t("Frostfall Legend", "Légende de la Tombée du givre") },
  // Season 2, the Season of Embers (game/season.ts)
  { id: "emberborn", name: t("Emberborn", "Né des braises") },
  { id: "ash_walker", name: t("Ash Walker", "Marcheur des cendres") },
  { id: "flamecaller", name: t("Flamecaller", "Appelle-flamme") },
  { id: "cinder_tank", name: t("Cinder Tank", "Tank des cendres") },
  { id: "ember_monarch", name: t("Ember Monarch", "Monarque des braises") }
];

/** Nameplate frames: the frame's colour, its glow, and an inner line for the double frames. */
export interface FrameDef { id: string; name: Text; color: string; glow: string; inner?: string }
export const FRAMES: FrameDef[] = [
  { id: "rime", name: t("Rime frame", "Cadre de givre"), color: "#8fd0ee", glow: "#6fc4ff" },
  { id: "aurora", name: t("Aurora frame", "Cadre d'aurore"), color: "#5fe3b4", glow: "#3fffc0", inner: "#b58cff" },
  { id: "glacier", name: t("Glacier frame", "Cadre du glacier"), color: "#e4f4ff", glow: "#a8dcff", inner: "#6fa8d8" },
  { id: "frostfire", name: t("Frostfire frame", "Cadre de feu-givre"), color: "#ff8a5a", glow: "#ff6a3a", inner: "#8fd0ee" },
  // Season 2, the Season of Embers
  { id: "ash", name: t("Ash frame", "Cadre de cendre"), color: "#9a948e", glow: "#d0c8c0" },
  { id: "ember", name: t("Ember frame", "Cadre de braise"), color: "#ff7a2a", glow: "#ff5a1a" },
  { id: "magma", name: t("Magma frame", "Cadre de magma"), color: "#ff4a2a", glow: "#ff2a0a", inner: "#ffb02a" },
  { id: "phoenix", name: t("Phoenix frame", "Cadre du phénix"), color: "#ffcf4a", glow: "#ff8a2a", inner: "#ff3a3a" }
];

/** Hero looks: a colour wash (red, green, blue 0 to 1, and how strong) laid over the hero's own picture. */
export interface LookDef { id: string; name: Text; tint: [number, number, number]; strength: number }
export const LOOKS: LookDef[] = [
  { id: "frostbite", name: t("Frostbite look", "Allure engelure"), tint: [0.55, 0.82, 1], strength: 0.4 },
  { id: "aurora", name: t("Aurora look", "Allure d'aurore"), tint: [0.42, 1, 0.72], strength: 0.36 },
  { id: "snowblind", name: t("Snowblind look", "Allure blanc total"), tint: [0.96, 0.98, 1], strength: 0.46 },
  // Season 2, the Season of Embers
  { id: "cinder", name: t("Cinder look", "Allure de cendre"), tint: [0.58, 0.52, 0.5], strength: 0.42 },
  { id: "magma", name: t("Magma look", "Allure de magma"), tint: [1, 0.45, 0.2], strength: 0.4 },
  { id: "phoenix", name: t("Phoenix look", "Allure du phénix"), tint: [1, 0.78, 0.3], strength: 0.42 }
];

export interface Cosmetics { titles: string[]; frames: string[]; looks: string[]; title?: string; frame?: string; look?: string }
export const newCosmetics = (): Cosmetics => ({ titles: [], frames: [], looks: [] });

const known = (ids: readonly { id: string }[]) => new Set(ids.map((x) => x.id));
const TITLE_IDS = known(EARNED_TITLES), FRAME_IDS = known(FRAMES), LOOK_IDS = known(LOOKS);

export function parseCosmetics(raw: unknown): Cosmetics | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const list = (v: unknown, ok: Set<string>) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && ok.has(x)))] : []);
  const out: Cosmetics = { titles: list(r["titles"], TITLE_IDS), frames: list(r["frames"], FRAME_IDS), looks: list(r["looks"], LOOK_IDS) };
  const renownIds = new Set(TITLES.map(([, id]) => id));
  if (typeof r["title"] === "string" && (TITLE_IDS.has(r["title"]) || renownIds.has(r["title"]))) out.title = r["title"];
  if (typeof r["frame"] === "string" && FRAME_IDS.has(r["frame"])) out.frame = r["frame"];
  if (typeof r["look"] === "string" && LOOK_IDS.has(r["look"])) out.look = r["look"];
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
  return [...TITLES.filter(([at]) => at <= level).map(([, id]) => id), ...(a.cosmetics?.titles ?? [])];
}
export const frameChoices = (a: Account): string[] => a.cosmetics?.frames ?? [];
export const lookChoices = (a: Account): string[] => a.cosmetics?.looks ?? [];

/** Picks what to show (null: back to the default). Only an owned cosmetic can be picked. Returns whether it changed. */
export function chooseCosmetic(a: Account, kind: "title" | "frame" | "look", id: string | null): boolean {
  const owned = kind === "title" ? titleChoices(a) : kind === "frame" ? frameChoices(a) : lookChoices(a);
  if (id !== null && !owned.includes(id)) return false;
  const c = a.cosmetics ?? newCosmetics();
  if (id === null) delete c[kind]; else c[kind] = id;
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
export const shownFrame = (a: { cosmetics?: Cosmetics } | null): FrameDef | null => {
  const id = a?.cosmetics?.frame;
  return id && a?.cosmetics?.frames.includes(id) ? FRAMES.find((f) => f.id === id) ?? null : null;
};
export const shownLook = (a: { cosmetics?: Cosmetics } | null): LookDef | null => {
  const id = a?.cosmetics?.look;
  return id && a?.cosmetics?.looks.includes(id) ? LOOKS.find((l) => l.id === id) ?? null : null;
};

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
