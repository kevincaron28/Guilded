// Quick match: which fights a hero queues for. Dungeons near the hero's level (closest first), or the raid bosses.
import type { QueueFight } from "../coop/relay";
import { DUNGEONS, RAID_BOSSES } from "../coop/party";

/** A hero more than this many levels under a fight cannot be taken there (coop/CoopPage.tsx). */
export const LEVEL_REACH = 5;
/** Dungeons this far under the hero are left out of a quick match (too easy to be worth it). */
const TOO_EASY = 12;

export function matchFights(level: number, raid: boolean): QueueFight[] {
  const all = raid ? RAID_BOSSES : DUNGEONS;
  const reach = all.filter((d) => d.stage.level <= level + LEVEL_REACH);
  let pick = reach.filter((d) => raid || d.stage.level >= level - TOO_EASY);
  if (!pick.length && reach.length) pick = [reach[reach.length - 1]!];
  return pick
    .map((d) => ({ id: d.stage.id, level: d.stage.level, ...(raid ? { raid: true } : {}) }))
    .sort((a, b) => Math.abs(a.level - level) - Math.abs(b.level - level));
}

/** The first fight a hero this level could queue for (for "reach level N"). */
export function firstFightLevel(raid: boolean): number {
  return Math.min(...(raid ? RAID_BOSSES : DUNGEONS).map((d) => d.stage.level)) - LEVEL_REACH;
}
