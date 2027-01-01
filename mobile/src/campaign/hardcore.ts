// Hardcore (Kevin, 23 December 2026: "maybe a pvp mode launch or hardcore mode eventually?"): a second set of heroes, one a class, with their
// own bag and gold, who live once. A lost fight on the road ends a hero for good, and its name goes on the list of the fallen. Hardcore
// heroes play the road, its dungeons, Heroic and the keyed dungeons; co-op, Endless and the events keep the usual heroes (a party member's
// bad line, or a mode that always ends in a fall, must not cost a life). The Hall and what the account wears are shared. On this phone only.
import type { HeroId, Text } from "../play/engine";
import type { Lang } from "../i18n";
import { ZONES } from "./content";
import type { Account } from "./account";
import type { CampaignSave, HeroSave } from "./progress";
import { grantCosmetic } from "../game/cosmetics";

/** A hero who fell: how far it came, where it ended, and the day. */
export interface Fallen { hero: HeroId; level: number; /** The last stage it had won (null: none). */ best: string | null; /** The stage it fell in. */ stage: string; day: string }
/** How many of the fallen are kept, newest first. */
export const FALLEN_KEPT = 30;

const t = (en: string, fr: string): Text => ({ en, fr });
/** Titles for the level a Hardcore hero reaches alive. */
export const HARDCORE_TITLES: { level: number; id: string }[] = [{ level: 20, id: "one_life" }, { level: 60, id: "deathless" }];

/** The last stage of the road this hero has won, Heroic not counted. */
export function bestStage(h: Pick<HeroSave, "stars">): string | null {
  let best: string | null = null;
  for (const z of ZONES) for (const s of z.stages) if ((h.stars[s.id] ?? 0) > 0) best = s.id;
  return best;
}

/**
 * A fight on the road is over. A Hardcore hero who won may earn a title; one who lost has fallen: it is marked at once, so closing the game on
 * the result saves nobody, and leaves the set when the result closes (bury). Returns whether it fell. Nothing for the usual heroes.
 */
export function settleHardcore(save: CampaignSave, hero: HeroId, account: Account, won: boolean, stage: string, day: string): boolean {
  const h = save.heroes[hero];
  if (!save.hc || !h) return false;
  if (!won) { h.fell = { stage, day }; return true; }
  for (const x of HARDCORE_TITLES) if (h.level >= x.level) grantCosmetic(account, "title", x.id);
  return false;
}

/** Moves the heroes marked as fallen to the list. Returns whether anyone moved. */
export function bury(save: CampaignSave): boolean {
  let moved = false;
  for (const [id, h] of Object.entries(save.heroes) as [HeroId, HeroSave][]) {
    if (!h.fell) continue;
    save.fallen = [{ hero: id, level: h.level, best: bestStage(h), stage: h.fell.stage, day: h.fell.day }, ...(save.fallen ?? [])].slice(0, FALLEN_KEPT);
    delete save.heroes[id];
    moved = true;
  }
  return moved;
}

const WORDS = {
  tabMain: t("Heroes", "Héros"), tabHc: t("Hardcore", "Hardcore"),
  about: t("One life. Lose a fight and this hero is gone for good.", "Une seule vie. Perds un combat et ce héros disparaît pour de bon."),
  more: t("They have their own bag and gold, and play the road, its dungeons and keys. Co-op, Endless and events keep your other heroes.", "Ils ont leur propre sac et leur or, et jouent la route, ses donjons et les clés. La coop, la Horde sans fin et les événements gardent tes autres héros."),
  fell: t("{hero} has fallen", "Fin de l'aventure pour : {hero}"),
  fellAt: t("Level {n}. Hardcore heroes live once.", "Niveau {n}. Un héros Hardcore ne vit qu'une fois."),
  leave: t("Leave the fight? It counts as a loss, and this hero is gone for good.", "Quitter le combat ? C'est une défaite, et ce héros disparaît pour de bon."),
  back: t("Back to the heroes", "Retour aux héros"),
  list: t("The fallen", "Tombés au combat"),
  row: t("Level {n} · {stage}", "Niveau {n} · {stage}")
} satisfies Record<string, Text>;
export const hcw = (lang: Lang, key: keyof typeof WORDS, vars: Record<string, string | number> = {}): string => WORDS[key][lang].replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""));
