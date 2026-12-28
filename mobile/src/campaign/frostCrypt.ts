// Trash Pull 1.3 "Season of Frost": the Frost Crypt, the arena of the winter event. Frosthollow's monsters at the hero's own
// level, in a crypt under the glacier (Frosthollow's floor, walls and stones), and its keeper, the Hoarfrost Warden, as a
// dungeon's last boss. The arsenal (the new weapons and relics) is on, as in every campaign run. The event (another 1.3 piece)
// decides when it opens and what it pays; this module only builds the run.
import { createStageRun, heroDef, type HeroId, type RunState, type Text } from "../play/engine";
import { ZONES, ensureCampaignContent, type StageDef, type ZoneDef } from "./content";
import { MAX_HERO_LEVEL, heroPower, layoutFor, stageMods, type HeroSave } from "./progress";
import { hallBonus, heatWaves, pactRank, withAccount, type Account } from "./account";
import { blitzMods, blitzWaves, tuneBlitz } from "./blitz";
import { lootRng } from "./gear";

export const FROST_CRYPT_ARENA = "frost_crypt";
export const FROST_CRYPT_BOSS = "hoarfrost_warden";
/** The stage id the run reports (never a campaign stage: no stars, no zone progress). */
export const FROST_CRYPT_ID = "frostcrypt-9";
export const FROST_CRYPT_NAME: Text = { en: "The Frost Crypt", fr: "La crypte de givre" };
export const FROST_CRYPT_STORY: Text = {
  en: "Under the glacier, the Hoarfrost Warden keeps the coldest tomb in the world. Break the ice and bring back its winter loot.",
  fr: "Sous le glacier, le Gardien du frimas veille sur le tombeau le plus froid du monde. Brise la glace et rapporte son butin d'hiver."
};

const frostZone = (): ZoneDef => ZONES.find((z) => z.id === "frosthollow")!;

/**
 * The crypt is a limited event for every hero, so it is gentler than Frosthollow's own dungeon (whose late-zone monsters
 * met a level-30 hero as a level-48 zone would): monsters' and the Warden's Health and damage, and the monsters' speed, in
 * percent of the dungeon's. Tuned with scripts/trash-pull-frost-crypt-sim.ts (24 Dec 2026): target 60% wins or more for a
 * level-30 hero, the one most players will bring.
 */
export const CRYPT_EASE = { foeHp: 60, foeDmg: 92, bossHp: 90, bossDmg: 96, foeSpeed: 95 };
/** How hard it hits by the level it is played at (percent, a straight line between two): a new hero has no gear or talents to
 * meet a dungeon with, and a finished one has both. */
export const CRYPT_CLIMB: [number, number][] = [[1, 64], [10, 84], [30, 98], [60, 165]];
export function cryptClimb(level: number): number {
  const i = CRYPT_CLIMB.findIndex(([at]) => at >= level);
  if (i <= 0) return CRYPT_CLIMB[i === 0 ? 0 : CRYPT_CLIMB.length - 1]![1];
  const [a, x] = CRYPT_CLIMB[i - 1]!, [b, y] = CRYPT_CLIMB[i]!;
  return Math.round(x + ((y - x) * (level - a)) / (b - a));
}

/** The Frost Crypt as a stage at a hero's level: Frosthollow's dungeon (its timing and its map), in the crypt, with the Warden. */
export function frostCryptStage(level: number): StageDef {
  const vault = frostZone().stages.find((s) => s.kind === "dungeon")!;
  const lv = Math.max(1, Math.min(MAX_HERO_LEVEL, Math.floor(level) || 1));
  return { ...vault, id: FROST_CRYPT_ID, name: FROST_CRYPT_NAME, story: FROST_CRYPT_STORY, level: lv, arena: FROST_CRYPT_ARENA, boss: FROST_CRYPT_BOSS };
}

/**
 * The Frost Crypt's run for a hero: Frosthollow's monsters scaled to the hero's level (no level gap), its dungeon's waves and
 * map, the Warden at the end, the hero's gear, talents and class feats, and with an account its Hall, unlocked cards and Heat.
 */
export function frostCryptRun(hero: HeroId, heroSave: HeroSave, seed: number, account?: Pick<Account, "hall" | "renown" | "heat">, level?: number, thin?: number): RunState {
  ensureCampaignContent();
  const zone = frostZone();
  const vault = zone.stages.find((s) => s.kind === "dungeon")!;
  // `level`: the monsters' level when it isn't the hero's own (the Frost Crypt event meets the hero from its lowest level)
  const stage = frostCryptStage(level ?? heroSave.level);
  const heat = account?.heat ?? {};
  const dungeon = stageMods(hero, heroSave, stage, false, undefined, { zoneIndex: ZONES.indexOf(zone) });
  const ease = (v: number, pct: number) => Math.round((v * pct) / 100), climb = cryptClimb(stage.level);
  const eased = {
    ...dungeon, arsenal: true,
    foeHp: ease(dungeon.foeHp, CRYPT_EASE.foeHp), foeDmg: ease(dungeon.foeDmg, (CRYPT_EASE.foeDmg * climb) / 100), foeSpeed: ease(dungeon.foeSpeed, CRYPT_EASE.foeSpeed),
    bossHp: ease(dungeon.bossHp, CRYPT_EASE.bossHp), bossDmg: ease(dungeon.bossDmg, (CRYPT_EASE.bossDmg * climb) / 100)
  };
  const base = { ...tuneBlitz(eased, "dungeon", 0, 9), blitz: blitzMods(zone, stage, { heroic: false, twists: [], crowd: 100 + 15 * pactRank(heat, "hordes"), ...(thin !== undefined ? { thin } : {}), ...(eased.powers ? { powers: true } : {}) }) };
  const run = createStageRun(seed, hero, {
    arena: FROST_CRYPT_ARENA, boss: FROST_CRYPT_BOSS, waves: heatWaves(blitzWaves(zone, stage, lootRng(seed ^ 0x5a17), undefined), heat), layout: layoutFor(zone, vault),
    mods: account ? withAccount(base, heroDef(hero)!.hp, account.hall, account.renown, heat) : base
  });
  const p = heroPower(hero, heroSave);
  run.rerollsLeft += p.rerolls + (account ? hallBonus(account.hall).reroll : 0);
  if (p.opening && run.weapons[0]) run.weapons[0].level = 2;
  return run;
}
