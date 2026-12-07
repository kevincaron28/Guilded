// Trash Pull's co-op dungeons (docs/plans/TRASH_PULL_COOP.md): the campaign's eight dungeons for a party of 2 to 5 heroes.
// Each player brings their own hero (level, gear, talents); the monsters are scaled for the party's average level and size.
// The run itself is the engine's party run, stepped in lockstep on every phone (relay.ts brings the inputs).
import { createPartyRun, type HeroId, type PartyRun, type RunMods, type SpawnEvent } from "../play/engine";
import { ZONES, ensureCampaignContent, stageById, type StageDef, type ZoneDef } from "../campaign/content";
import { heroPower, stageMods, stageWaves, type HeroSave } from "../campaign/progress";

export const MAX_PARTY = 5;
/** The dungeons a party can run: each zone's last stage. */
export const DUNGEONS: { zone: ZoneDef; stage: StageDef }[] = ZONES.map((zone) => ({ zone, stage: zone.stages[zone.stages.length - 1]! }));

export interface Seat { name: string; hero: HeroId; save: HeroSave }

/** How much tougher the world gets per extra hero: monsters' Health, the boss's Health and the number of monsters. */
export const PARTY_SCALE = { foeHp: 0.65, bossHp: 0.9, count: 0.3 };

/** The world's mods for a party: the monsters for the party's average level, made tougher for each extra hero. */
export function partyWorld(stage: StageDef, seats: Seat[], heroic: boolean): RunMods {
  const per = seats.map((s) => stageMods(s.hero, s.save, stage, heroic));
  const avg = (k: keyof RunMods) => Math.round(per.reduce((n, m) => n + m[k], 0) / per.length);
  const extra = seats.length - 1;
  const base = per[0]!;
  return {
    ...base,
    foeHp: Math.round(avg("foeHp") * (1 + PARTY_SCALE.foeHp * extra)), foeDmg: avg("foeDmg"), foeSpeed: avg("foeSpeed"),
    bossHp: Math.round(avg("bossHp") * (1 + PARTY_SCALE.bossHp * extra)), bossDmg: avg("bossDmg")
  };
}

/** The spawn schedule: the dungeon's own, with more monsters for each extra hero. */
export function partyWaves(zone: ZoneDef, stage: StageDef, seed: number, heroic: boolean, size: number): SpawnEvent[] {
  const k = 1 + PARTY_SCALE.count * (size - 1);
  return stageWaves(zone, stage, seed, heroic).map((e) => (e.n > 1 || e.p === "ring" ? { ...e, n: Math.max(1, Math.round(e.n * k)) } : e));
}

/** The party run every phone builds from the same seed and seats. */
export function partyRun(dungeonStageId: string, seats: Seat[], seed: number, heroic = false): PartyRun {
  ensureCampaignContent();
  const found = stageById(dungeonStageId);
  if (!found || found.stage.kind !== "dungeon") throw new Error("No such dungeon.");
  const { zone, stage } = found;
  const world = partyWorld(stage, seats, heroic);
  const party = createPartyRun(seed, { arena: stage.arena, boss: stage.boss!, waves: partyWaves(zone, stage, seed, heroic, seats.length), mods: world },
    seats.map((s) => ({ name: s.name, hero: s.hero, mods: stageMods(s.hero, s.save, stage, heroic) })));
  party.members.forEach((m, i) => {
    const p = heroPower(seats[i]!.hero, seats[i]!.save);
    if (p.opening && m.weapons[0]) m.weapons[0].level = 2;
  });
  return party;
}
