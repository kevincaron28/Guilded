// The headliner fights of an event's parade (game/events.ts): a campaign stage's arena, monsters and boss, met at the hero's own
// level under the event's twist, with the Hall but no Heat (the event is the same for everyone). A great boss from the last
// zone has twice the Health of one from the first, so each headliner's Health and damage are evened out: the parade is a show
// of bosses, not a second road to climb. Kept apart from events.ts so the account's save code never loads the campaign.
import type { HeroId, RunState } from "../play/engine";
import { BOSSES, MONSTERS, monsterIndex } from "../play/engine";
import { ensureCampaignContent, stageById } from "../campaign/content";
import { stageRun, xpToLevel, type HeroSave } from "../campaign/progress";
import type { Account } from "../campaign/account";
import type { FestivalDef } from "./events";

/** What a headliner's Health and damage are evened out to (the first zones' great foes), and the zone scaling they share. */
export const HEADLINER = { hp: 2000, dmg: 20, zoneIndex: 2 };
/** The same for the horde: the usual Health and damage of the small and middling monsters of a zone. */
const HORDE = { hp: 17, dmg: 5 };
/** How much of the full fight a hero of this level meets (percent, by level, in between by a straight line): a hero in their
 * first hour has two weapons and no gear, one at 60 has everything. Tuned with scripts/trash-pull-event-sim.ts so the
 * scripted player wins about two in three at every level; a person does better. */
/** One-minute fights (campaign/blitz.ts): with cards every few seconds and the PULL, the parade meets a stronger hero, so its
 * numbers go up as well (percent), keeping the wins where they were. */
export const PARADE = { bossHp: 130, bossDmg: 175, foeHp: 122, foeDmg: 180 };
export const EASE: [number, number][] = [[1, 42], [5, 51], [10, 57], [20, 78], [40, 98], [60, 125]];
export function easeAt(level: number): number {
  const i = EASE.findIndex(([at]) => at >= level);
  if (i <= 0) return EASE[i === 0 ? 0 : EASE.length - 1]![1];
  const [a, x] = EASE[i - 1]!, [b, y] = EASE[i]!;
  return Math.round(x + ((y - x) * (level - a)) / (b - a));
}
/** How far a zone's own monsters are from the usual horde (1 = the same); a little more than their numbers say, because the later
 * zones' shooters and chargers hurt beyond their damage. */
function hordeWeight(stageId: string): { hp: number; dmg: number } {
  const zone = stageById(stageId)!.zone;
  const pool = [...zone.pool[1], ...zone.pool[1], ...zone.pool[2]].map((id) => MONSTERS[monsterIndex(id)]!);
  const avg = (f: (m: (typeof pool)[number]) => number) => pool.reduce((n, m) => n + f(m), 0) / pool.length;
  return { hp: (avg((m) => m.hp) / HORDE.hp) ** 1.3, dmg: (avg((m) => m.dmg) / HORDE.dmg) ** 1.3 };
}

export function headlinerRun(def: FestivalDef, stageId: string, hero: HeroId, h: HeroSave, seed: number, account?: Pick<Account, "hall" | "renown">, thin?: number): RunState {
  ensureCampaignContent();
  const boss = BOSSES.find((b) => b.id === stageById(stageId)?.stage.boss);
  const ease = easeAt(h.level), w = hordeWeight(stageId);
  return stageRun(hero, h, stageId, seed, false, account ? { hall: account.hall, renown: account.renown, heat: {} } : undefined, {
    twist: def.twist, level: h.level, zoneIndex: HEADLINER.zoneIndex,
    bossHp: ((boss ? (ease * HEADLINER.hp) / boss.hp : ease) * PARADE.bossHp) / 100, bossDmg: ((boss ? (ease * HEADLINER.dmg) / boss.dmg : ease) * PARADE.bossDmg) / 100,
    foeHp: ((ease / w.hp) * PARADE.foeHp) / 100, foeDmg: ((ease / w.dmg) * PARADE.foeDmg) / 100, ...(thin !== undefined ? { thin } : {})
  });
}

/** The headliner as the account sees it: renown and embers as a zone boss's stage at the hero's level. */
export const headlinerStage = (def: FestivalDef, stageId: string, heroLevel: number): { id: string; level: number; kind: string } =>
  ({ id: `${def.id}:${stageId}`.slice(0, 24), level: heroLevel, kind: stageById(stageId)?.stage.kind ?? "zone" });

/** Experience for the hero: a good share of a level the first time a headliner falls, a little for a rematch or a loss. */
export function headlinerXp(level: number, won: boolean, first: boolean): number {
  return level >= 60 ? 0 : Math.round(xpToLevel(level) * (won ? (first ? 0.35 : 0.12) : 0.05));
}
/** Copper for the purse, like a stage of the hero's level: from every monster, and more for the win. */
export const headlinerGold = (level: number, won: boolean, kills: number): number => Math.round(kills * 0.5 * (1 + level * 0.6) + (won ? level * level * 5 : 0));
