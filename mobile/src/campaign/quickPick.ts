// What the home's PULL! button starts: the hero's next stage; once the road is won, the next Heroic one if Heroic is open, and
// otherwise the stage with the fewest stars (the easiest to better first), so one tap always starts a fight.
import { ZONES } from "./content";
import { heroicOpen, nextStage, type HeroSave } from "./progress";

export interface QuickPick { stageId: string; heroic: boolean }

export function quickPick(h: HeroSave | null): QuickPick {
  const stages = ZONES.flatMap((z) => z.stages);
  if (!h) return { stageId: stages[0]!.id, heroic: false };
  const next = nextStage(h);
  if (next) return { stageId: next.id, heroic: false };
  const heroic = heroicOpen(h) ? nextStage(h, true) : null;
  if (heroic) return { stageId: heroic.id, heroic: true };
  const stars = heroicOpen(h) ? h.heroic : h.stars;
  const least = [...stages].sort((a, b) => (stars[a.id] ?? 0) - (stars[b.id] ?? 0))[0]!;
  // three stars everywhere: any fight, a different one each time the hero wins
  const pick = (stars[least.id] ?? 0) >= 3 ? stages[(h.wins * 7) % stages.length]! : least;
  return { stageId: pick.id, heroic: heroicOpen(h) };
}
