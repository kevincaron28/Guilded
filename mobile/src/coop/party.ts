// Trash Pull's co-op dungeons (docs/plans/TRASH_PULL_COOP.md): the campaign's eight dungeons for a party of 2 to 5 heroes.
// Each player brings their own hero (level, gear, talents); the monsters are scaled for the party's average level and size.
// The run itself is the engine's party run, stepped in lockstep on every phone (relay.ts brings the inputs).
import { createPartyRun, type HeroId, type PartyRun, type RunMods, type SpawnEvent } from "../play/engine";
import { RAIDS, ZONES, ensureCampaignContent, stageById, type StageDef, type ZoneDef } from "../campaign/content";
import { heroPower, stageMods, stageWaves, type HeroSave } from "../campaign/progress";
import { heatWaves, withAccount, type SeatAccount } from "../campaign/account";
import { stageTwist, type TwistId } from "../campaign/twists";
import { heroDef } from "../play/engine";
import { seatWear } from "../game/shop";
import type { Wear } from "../play/looks";

export const MAX_PARTY = 5;
/** The dungeons a party can run: each zone's last stage. */
export const DUNGEONS: { zone: ZoneDef; stage: StageDef }[] = ZONES.map((zone) => ({ zone, stage: zone.stages[zone.stages.length - 1]! }));
/** The raid's bosses (level 60, tuned for five). */
export const RAID_BOSSES: { zone: ZoneDef; stage: StageDef }[] = RAIDS.flatMap((zone) => zone.stages.map((stage) => ({ zone, stage })));

export interface Seat { name: string; hero: HeroId; save: HeroSave; /** Their account's Hall and renown (absent: none). */ account?: SeatAccount }

/** What a seat's hero wears from the shop, as the fight asks for it (HERO_LOOK.wear). */
export const wornBy = (seat: Seat): ((hero: string) => Wear) => { const wear = seatWear(seat.account?.wear, seat.hero); return () => wear; };

/** How much tougher the world gets per extra hero: monsters' Health, the boss's Health and the number of monsters. */
export const PARTY_SCALE = { foeHp: 0.65, bossHp: 0.9, count: 0.3 };
/** The raid is tuned for five: a boss that needs everyone, and less trash per extra hero. */
export const RAID_SCALE = { foeHp: 0.4, bossHp: 0.9, count: 0.15 };
/** With the class powers on, heroes hit harder and mend each other: the world answers (scripts/trash-pull-allies-sim.ts --powers). */
export const POWER_SCALE = { foeHp: 1.3, foeDmg: 1.45, bossHp: 1.4 }, POWER_RAID_SCALE = { foeHp: 1.2, foeDmg: 1.25, bossHp: 1.3 };
const scaleOf = (stage: StageDef) => (stage.kind === "raid" ? RAID_SCALE : PARTY_SCALE);

/** The world's mods for a party: the monsters for the party's average level, made tougher for each extra hero. */
export function partyWorld(stage: StageDef, seats: Seat[], heroic: boolean, twist?: TwistId, arsenal = false, powers = false): RunMods {
  const per = seats.map((s) => stageMods(s.hero, s.save, stage, heroic, twist, { arsenal, powers }));
  const avg = (k: "foeHp" | "foeDmg" | "foeSpeed" | "bossHp" | "bossDmg") => Math.round(per.reduce((n, m) => n + m[k], 0) / per.length);
  const extra = seats.length - 1;
  const base = per[0]!, tough = powers ? (stage.kind === "raid" ? POWER_RAID_SCALE : POWER_SCALE) : { foeHp: 1, foeDmg: 1, bossHp: 1 };
  return {
    ...base,
    foeHp: Math.round(avg("foeHp") * tough.foeHp * (1 + scaleOf(stage).foeHp * extra)), foeDmg: Math.round(avg("foeDmg") * tough.foeDmg), foeSpeed: avg("foeSpeed"),
    bossHp: Math.round(avg("bossHp") * tough.bossHp * (1 + scaleOf(stage).bossHp * extra)), bossDmg: avg("bossDmg")
  };
}

/** The spawn schedule: the dungeon's own, with more monsters for each extra hero. */
export function partyWaves(zone: ZoneDef, stage: StageDef, seed: number, heroic: boolean, size: number, twist?: TwistId): SpawnEvent[] {
  const k = 1 + scaleOf(stage).count * (size - 1);
  return stageWaves(zone, stage, seed, heroic, twist).map((e) => (e.n > 1 || e.p === "ring" ? { ...e, n: Math.max(1, Math.round(e.n * k)) } : e));
}

/** The party run every phone builds from the same seed and seats. */
export function partyRun(dungeonStageId: string, seats: Seat[], seed: number, heroic = false, heat: Record<string, number> = {}): PartyRun {
  ensureCampaignContent();
  const found = stageById(dungeonStageId);
  if (!found || (found.stage.kind !== "dungeon" && found.stage.kind !== "raid")) throw new Error("No such dungeon.");
  const { zone, stage } = found;
  // the stage twist (campaign/twists.ts) comes from the shared seed, so every phone rolls the same one
  const twist = stageTwist(stage, seed);
  // the new weapons (game/unlocks.ts) join only when every seat says they are open for it: read from the seats, which are the
  // same on every phone, never from this phone's date, so a room around the opening day stays in step
  const arsenal = seats.every((s) => s.account?.arsenal === true);
  // and for the class powers
  const powers = seats.every((s) => s.account?.powers === true);
  // the party's Heat on the world; each hero's own Hall and unlocked cards on their own mods
  // cards at full speed behind a shield (engine CARD_SHIELD): only when every seat's game knows it. A party with AI allies slows
  // down instead (cardPace.ts), so its seats never say so
  const shield = seats.every((s) => s.account?.shield === true);
  // the same for cards that know the class cards already held (engine PartyRun.held); every AI ally's seat says it
  const held = seats.every((s) => s.account?.held === true);
  const world = withAccount(partyWorld(stage, seats, heroic, twist, arsenal, powers), 0, {}, 1_000_000, heat);
  delete world.locked;
  const memberMods = (s: Seat) => {
    const own = stageMods(s.hero, s.save, stage, heroic, twist, { arsenal, powers });
    const mods = withAccount(own, heroDef(s.hero)!.hp, s.account?.hall ?? {}, s.account?.renown ?? 0, heat);
    return { ...mods, foeHp: world.foeHp, foeDmg: world.foeDmg, foeSpeed: world.foeSpeed, bossHp: world.bossHp, bossDmg: world.bossDmg };
  };
  const party = createPartyRun(seed, { arena: stage.arena, boss: stage.boss!, waves: heatWaves(partyWaves(zone, stage, seed, heroic, seats.length, twist), heat), mods: world },
    seats.map((s) => ({ name: s.name, hero: s.hero, mods: memberMods(s) })), shield, held);
  party.members.forEach((m, i) => {
    const p = heroPower(seats[i]!.hero, seats[i]!.save);
    if (p.opening && m.weapons[0]) m.weapons[0].level = 2;
  });
  return party;
}
