// What Trash Pull reports to Google Play Games (docs/plans/TRASH_PULL_PLAY_GAMES.md): achievements and leaderboard scores,
// worked out from the phone's save and account every time the player is back on the menu. Every value is a total that only
// grows, so sending it again is harmless: a standard achievement is unlocked once it reaches 1, an incremental one gets its
// steps set (never added), and a leaderboard keeps the best score. Google's guidance (June 2025): at least 15 achievements,
// about 5 reachable in the first two hours, the best games offer 40 or more. Names and descriptions live in Play Console
// (scripts/play-games-import.ts builds the bulk import).
import { HALL, HEAT_LEVEL, MAX_HEAT, renownLevel, type Account } from "../campaign/account";
import { ZONES } from "../campaign/content";
import { MAX_HERO_LEVEL, heroicOpen, type CampaignSave } from "../campaign/progress";
import { HEROES } from "../play/engine";

export interface Facts {
  maxLevel: number; heroes: number; sixties: number; stars: number; heroicStars: number;
  /** Per zone, in order: its dungeon (stage 9) won by any hero. */
  zones: boolean[];
  heroicOpen: boolean; heroicDone: boolean; renownLevel: number; renown: number;
  /** The highest Heat any stage was won at. */
  heat: number; hallBought: boolean; hallMaxed: boolean; epic: boolean;
  runs: number; wins: number; kills: number; elites: number; shrines: number; coopWins: number; raidWins: number; bountyDays: number;
  /** Daily crypt and practice runs finished on this phone (game/playGames.ts counts them). */
  crypts: number;
}

export function factsOf(save: CampaignSave, account: Account, crypts = 0): Facts {
  const heroes = Object.values(save.heroes).filter((h) => !!h);
  const sum = (f: (h: (typeof heroes)[number]) => number) => heroes.reduce((n, h) => n + f(h), 0);
  const starsIn = (r: Record<string, number>) => Object.values(r).reduce((n, v) => n + Math.max(0, Math.min(3, v)), 0);
  const last = ZONES[ZONES.length - 1]!.stages[8]!.id;
  const life = account.life;
  return {
    maxLevel: Math.max(0, ...heroes.map((h) => h.level)),
    heroes: heroes.filter((h) => h.level > 1 || h.wins + h.losses > 0).length,
    sixties: heroes.filter((h) => h.level >= MAX_HERO_LEVEL).length,
    stars: sum((h) => starsIn(h.stars)),
    heroicStars: sum((h) => starsIn(h.heroic)),
    zones: ZONES.map((z) => heroes.some((h) => (h.stars[z.stages[8]!.id] ?? 0) > 0)),
    heroicOpen: heroes.some(heroicOpen),
    heroicDone: heroes.some((h) => (h.heroic[last] ?? 0) > 0),
    // level 1 is where everyone starts: nothing to report until the first level up
    renownLevel: account.renown > 0 && renownLevel(account.renown).level > 1 ? renownLevel(account.renown).level : 0,
    renown: account.renown,
    heat: Math.max(0, ...Object.values(account.bestHeat)),
    hallBought: Object.values(account.hall).some((r) => r > 0),
    hallMaxed: HALL.every((d) => (account.hall[d.id] ?? 0) >= d.ranks),
    epic: heroes.some((h) => Object.values(h.gear).some((it) => (it?.quality ?? 0) >= 4)),
    runs: life?.runs ?? 0, wins: Math.max(life?.wins ?? 0, sum((h) => h.wins)), kills: life?.kills ?? 0, elites: life?.elites ?? 0,
    shrines: life?.shrines ?? 0, coopWins: life?.coopWins ?? 0, raidWins: life?.raidWins ?? 0, bountyDays: life?.bountyDays ?? 0,
    crypts
  };
}

/** steps 1: a standard achievement (unlocked when value >= 1); more: incremental with that many steps. */
/** points: Play Games XP, a multiple of 5 (5 to 200), 1000 at most for the whole game. Names and texts hold no commas (the bulk import is CSV). */
export interface AchievementDef { key: string; steps: number; points: number; value: (f: Facts) => number; en: string; enText: string; fr: string; frText: string; hidden?: boolean }
const yes = (b: boolean) => (b ? 1 : 0);
const ZONE_POINTS = [10, 15, 15, 20, 20, 25, 25, 40];
const zone = (i: number, en: string, fr: string): AchievementDef => {
  const z = ZONES[i]!;
  return { key: `zone_${z.id}`, steps: 1, points: ZONE_POINTS[i]!, value: (f) => yes(!!f.zones[i]), en, enText: `Win the last dungeon of ${z.name.en}.`, fr, frText: `Gagne le dernier donjon de ${z.name.fr}.` };
};

export const ACHIEVEMENTS: AchievementDef[] = [
  // the first two hours
  { key: "first_win", steps: 1, points: 10, value: (f) => f.wins, en: "First Pull", enText: "Win your first campaign stage.", fr: "Premier pull", frText: "Gagne ta première étape de campagne." },
  { key: "kills_1000", steps: 1000, points: 15, value: (f) => f.kills, en: "Trash Collector", enText: "Defeat 1000 monsters.", fr: "Ramasse-déchets", frText: "Vaincs 1 000 monstres." },
  { key: "hero_10", steps: 10, points: 15, value: (f) => f.maxLevel, en: "Getting Started", enText: "Bring a hero to level 10.", fr: "Bien parti", frText: "Monte un héros au niveau 10." },
  { key: "hall_first", steps: 1, points: 10, value: (f) => yes(f.hallBought), en: "Home Improvements", enText: "Buy your first upgrade in the Hall.", fr: "Rénovations", frText: "Achète ta première amélioration dans le Hall." },
  { key: "bounty_day", steps: 1, points: 15, value: (f) => f.bountyDays, en: "Bounty Hunter", enText: "Finish all three bounties in one day.", fr: "Chasseur de primes", frText: "Termine les trois primes d'une même journée." },
  { key: "crypt_first", steps: 1, points: 10, value: (f) => f.crypts, en: "Into the Crypt", enText: "Finish a run in the daily crypt.", fr: "Dans la crypte", frText: "Termine une partie dans la crypte du jour." },
  { key: "coop_win", steps: 1, points: 20, value: (f) => f.coopWins, en: "Better Together", enText: "Win a co-op dungeon.", fr: "Mieux à plusieurs", frText: "Gagne un donjon en coop." },
  // the campaign, zone by zone
  zone(0, "The Candle Mine", "La mine aux chandelles"),
  zone(1, "Harrowed", "Hersé"),
  zone(2, "Out of the Woods", "Sorti du bois"),
  zone(3, "Bog Standard", "Les pieds dans la vase"),
  zone(4, "Sunstruck", "Coup de soleil"),
  zone(5, "Cold Feet", "Les pieds gelés"),
  zone(6, "Into the Fire", "Dans le feu"),
  zone(7, "The Last Pull", "Le dernier pull"),
  // heroes
  { key: "hero_30", steps: 30, points: 25, value: (f) => f.maxLevel, en: "Seasoned", enText: "Bring a hero to level 30.", fr: "Aguerri", frText: "Monte un héros au niveau 30." },
  { key: "hero_60", steps: MAX_HERO_LEVEL, points: 50, value: (f) => f.maxLevel, en: "Max Level", enText: `Bring a hero to level ${MAX_HERO_LEVEL}.`, fr: "Niveau max", frText: `Monte un héros au niveau ${MAX_HERO_LEVEL}.` },
  { key: "all_classes", steps: HEROES.length, points: 40, value: (f) => f.heroes, en: "Altaholic", enText: `Play every one of the ${HEROES.length} classes.`, fr: "Accro aux rerolls", frText: `Joue chacune des ${HEROES.length} classes.` },
  { key: "three_sixties", steps: 3, points: 40, value: (f) => f.sixties, en: "Army of Alts", enText: `Bring three heroes to level ${MAX_HERO_LEVEL}.`, fr: "Armée de rerolls", frText: `Monte trois héros au niveau ${MAX_HERO_LEVEL}.` },
  { key: "epic_gear", steps: 1, points: 20, value: (f) => yes(f.epic), en: "Purple Pixels", enText: "Equip an epic item.", fr: "Pixels violets", frText: "Équipe un objet épique." },
  // stars and heroic
  { key: "stars_100", steps: 100, points: 40, value: (f) => f.stars, en: "Star Gazer", enText: "Earn 100 stars in the campaign.", fr: "Tête dans les étoiles", frText: "Gagne 100 étoiles en campagne." },
  { key: "heroic_open", steps: 1, points: 50, value: (f) => yes(f.heroicOpen), en: "Heroic Mode", enText: "Open the heroic campaign.", fr: "Mode héroïque", frText: "Ouvre la campagne héroïque." },
  { key: "heroic_done", steps: 1, points: 60, value: (f) => yes(f.heroicDone), en: "Heroic Finish", enText: "Win the last heroic dungeon.", fr: "Fin héroïque", frText: "Gagne le dernier donjon héroïque." },
  // renown, the Hall and Heat
  { key: "renown_10", steps: 10, points: 20, value: (f) => f.renownLevel, en: "Known Around Town", enText: "Reach renown level 10.", fr: "Connu en ville", frText: "Atteins le niveau de renommée 10." },
  { key: "renown_20", steps: 20, points: 40, value: (f) => f.renownLevel, en: "Famous", enText: "Reach renown level 20.", fr: "Célèbre", frText: "Atteins le niveau de renommée 20." },
  { key: "renown_40", steps: 40, points: 60, value: (f) => f.renownLevel, en: "Trash King", enText: "Reach renown level 40.", fr: "Roi des déchets", frText: "Atteins le niveau de renommée 40." },
  { key: "hall_maxed", steps: 1, points: 40, value: (f) => yes(f.hallMaxed), en: "Fully Furnished", enText: "Buy every rank of every Hall upgrade.", fr: "Tout équipé", frText: "Achète tous les rangs de toutes les améliorations du Hall." },
  { key: "heat_win", steps: 1, points: 20, value: (f) => yes(f.heat >= 1), en: "Turn Up the Heat", enText: `Win a stage with at least one Heat pact (renown ${HEAT_LEVEL}).`, fr: "Ça chauffe", frText: `Gagne une étape avec au moins un pacte de chaleur (renommée ${HEAT_LEVEL}).` },
  { key: "heat_max", steps: 1, points: 40, value: (f) => yes(f.heat >= MAX_HEAT), en: "Inferno", enText: `Win a stage at Heat ${MAX_HEAT}.`, fr: "Fournaise", frText: `Gagne une étape à chaleur ${MAX_HEAT}.`, hidden: true },
  // long haul
  { key: "kills_10000", steps: 10000, points: 40, value: (f) => f.kills, en: "Pest Control", enText: "Defeat 10000 monsters.", fr: "Dératiseur", frText: "Vaincs 10 000 monstres." },
  { key: "elites_100", steps: 100, points: 30, value: (f) => f.elites, en: "Elite Hunter", enText: "Defeat 100 elite monsters.", fr: "Chasseur d'élites", frText: "Vaincs 100 monstres d'élite." },
  { key: "shrines_25", steps: 25, points: 20, value: (f) => f.shrines, en: "Devout", enText: "Take 25 shrine blessings.", fr: "Dévot", frText: "Prends 25 bénédictions de sanctuaire." },
  { key: "raid_win", steps: 1, points: 30, value: (f) => f.raidWins, en: "Raid Night", enText: "Defeat a raid boss with your party.", fr: "Soir de raid", frText: "Vaincs un boss de raid avec ton groupe." },
  { key: "raid_10", steps: 10, points: 50, value: (f) => f.raidWins, en: "Raid Regular", enText: "Defeat 10 raid bosses.", fr: "Habitué des raids", frText: "Vaincs 10 boss de raid." },
  { key: "crypt_7", steps: 7, points: 20, value: (f) => f.crypts, en: "Crypt Keeper", enText: "Finish 7 crypt runs.", fr: "Gardien de crypte", frText: "Termine 7 parties dans la crypte." }
];

export interface LeaderboardDef { key: string; value: (f: Facts) => number; en: string; fr: string }
/** Sent from the menu. The daily crypt board ("crypt") is sent by the crypt itself, a scored run's own score. */
export const LEADERBOARDS: LeaderboardDef[] = [
  { key: "renown", value: (f) => f.renown, en: "Renown", fr: "Renommée" },
  { key: "stars", value: (f) => f.stars + f.heroicStars, en: "Campaign stars", fr: "Étoiles de campagne" }
];
export const CRYPT_BOARD = "crypt";

/** What changed since the last send: achievements to unlock or set, scores to submit. `sent` is updated in place. */
export interface Plan { unlock: string[]; steps: [string, number][]; scores: [string, number][] }
export interface Sent { a: Record<string, number>; l: Record<string, number> }
export function planSync(f: Facts, sent: Sent): Plan {
  const plan: Plan = { unlock: [], steps: [], scores: [] };
  for (const d of ACHIEVEMENTS) {
    const v = Math.max(0, Math.min(d.steps, Math.floor(d.value(f))));
    if (v <= (sent.a[d.key] ?? 0)) continue;
    if (d.steps === 1) plan.unlock.push(d.key); else plan.steps.push([d.key, v]);
    sent.a[d.key] = v;
  }
  for (const d of LEADERBOARDS) {
    const v = Math.max(0, Math.floor(d.value(f)));
    if (v <= (sent.l[d.key] ?? 0)) continue;
    plan.scores.push([d.key, v]);
    sent.l[d.key] = v;
  }
  return plan;
}
export function parseSent(text: string | null): Sent {
  try {
    const v = JSON.parse(text ?? "null") as Partial<Sent> | null;
    const clean = (o: unknown) => Object.fromEntries(Object.entries(o && typeof o === "object" ? o : {}).filter(([, n]) => typeof n === "number" && Number.isFinite(n)));
    return { a: clean(v?.a), l: clean(v?.l) };
  } catch { return { a: {}, l: {} }; }
}
