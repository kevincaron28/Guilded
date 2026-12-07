// The MMO-style screen of the Daily Dungeon Run: what the unit frame, the target frame and the action bar show, and the bosses'
// yells. All of it reads the run; nothing here changes the bot's rules. The lines are our own words for our own bosses.
import type { Lang } from "../i18n";
import { BOSSES, HEROES, MONSTERS, PASSIVE_STEP, weaponStats, type BossId, type RunState } from "./engine";

export interface Target { key: string; name: string; pct: number; boss: boolean; portrait: string }

/** The target frame: the boss when it is in, else the nearest elite, else nothing. */
export function targetOf(run: RunState, lang: Lang): Target | null {
  let best: RunState["monsters"][number] | null = null, bestD = Infinity;
  for (const m of run.monsters) {
    if (m.dead || (!m.elite && !m.boss)) continue;
    if (m.boss) { best = m; break; }
    const d = (m.x - run.x) ** 2 + (m.y - run.y) ** 2;
    if (d < bestD) { bestD = d; best = m; }
  }
  if (!best) return null;
  if (best.boss) {
    const def = BOSSES.find((b) => b.id === run.boss)!;
    return { key: `boss:${best.id}`, name: def.name[lang], pct: Math.max(0, best.hp / best.maxHp), boss: true, portrait: def.id };
  }
  const def = MONSTERS[best.k]!;
  return { key: `m:${best.id}`, name: def.name[lang], pct: Math.max(0, best.hp / best.maxHp), boss: false, portrait: def.id };
}

/** 0 (ready) to 1 (just used): how much of a weapon's cooldown is left, for the action bar's sweep. */
export function cooldownLeft(run: RunState, index: number): number {
  const w = run.weapons[index];
  if (!w) return 0;
  const hero = HEROES.find((h) => h.id === run.hero)!;
  const hourglass = run.passives.find((p) => p.id === "hourglass")?.level ?? 0;
  const full = Math.max(1, Math.round((weaponStats(w.id, w.level, w.awake).cd * Math.max(40, 100 - hero.haste - PASSIVE_STEP.hourglass * hourglass)) / 100));
  return Math.max(0, Math.min(1, w.cd / full));
}

type Moment = "arrive" | "half" | "enrage" | "fall";
const YELLS: Record<BossId, Record<Moment, { en: string; fr: string }>> = {
  ember_abbot: {
    arrive: { en: "Kneel, and let the embers take your sins!", fr: "À genoux, et que les braises emportent tes péchés !" },
    half: { en: "The fire only grows hungrier!", fr: "Le feu n'en a que plus faim !" },
    enrage: { en: "BURN! ALL OF YOU, BURN!", fr: "BRÛLEZ ! TOUS, BRÛLEZ !" },
    fall: { en: "The flame... gutters...", fr: "La flamme... vacille..." }
  },
  mother_ysolde: {
    arrive: { en: "More little flies for my children.", fr: "Encore des petites mouches pour mes enfants." },
    half: { en: "Children! Feed!", fr: "Mes enfants ! Mangez !" },
    enrage: { en: "You will hang in my webs forever!", fr: "Tu pendras dans mes toiles pour toujours !" },
    fall: { en: "My brood... will remember you...", fr: "Ma couvée... se souviendra de toi..." }
  },
  drowned_warden: {
    arrive: { en: "No one leaves the vault. Not even the dead.", fr: "Personne ne quitte le caveau. Pas même les morts." },
    half: { en: "The tide is rising!", fr: "La marée monte !" },
    enrage: { en: "DROWN!", fr: "NOIE-TOI !" },
    fall: { en: "The water... is so cold...", fr: "L'eau... est si froide..." }
  },
  old_grimjaw: {
    arrive: { en: "Who stomps in Grimjaw's bog?!", fr: "Qui piétine le marais de Grimjaw ?!" },
    half: { en: "Grimjaw crush you flat!", fr: "Grimjaw t'écraser tout plat !" },
    enrage: { en: "GRIMJAW ANGRY NOW!", fr: "GRIMJAW EN COLÈRE MAINTENANT !" },
    fall: { en: "Grimjaw... sleep... now...", fr: "Grimjaw... dormir... maintenant..." }
  },
  countess_vael: {
    arrive: { en: "Guests! How delicious.", fr: "Des invités ! Quel délice." },
    half: { en: "You are spilling my dinner.", fr: "Tu renverses mon dîner." },
    enrage: { en: "Enough games. I am starving.", fr: "Assez joué. J'ai faim." },
    fall: { en: "The iron crypt... will hold me... again...", fr: "La crypte de fer... me reprendra... un jour..." }
  }
};

/** Campaign foes' own lines (filled by src/campaign/yells.ts); a foe with none uses the generic lines below. */
export const EXTRA_YELLS: Record<string, Partial<Record<Moment, { en: string; fr: string }>>> = {};
const GENERIC: Record<Moment, { en: string; fr: string }> = {
  arrive: { en: "You should not have come here!", fr: "Tu n'aurais pas dû venir ici !" },
  half: { en: "Is that all you have?", fr: "C'est tout ce que tu as ?" },
  enrage: { en: "Enough! Now you die!", fr: "Assez ! Maintenant, tu meurs !" },
  fall: { en: "This... isn't... over...", fr: "Ce... n'est... pas fini..." }
};
export function yell(boss: BossId, moment: Moment, lang: Lang): string {
  return ((YELLS as Record<string, Record<Moment, { en: string; fr: string }>>)[boss]?.[moment] ?? EXTRA_YELLS[boss]?.[moment] ?? GENERIC[moment])[lang];
}

/** Score as loot, the MMO way: 1 point is 1 silver, shown "75g 30s". Only a way of showing the score. */
export function asGold(score: number): string {
  const g = Math.floor(score / 100), s = score % 100;
  return g ? `${g.toLocaleString("en-US")}g ${s}s` : `${s}s`;
}
