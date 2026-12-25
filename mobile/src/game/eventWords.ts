// Words of the dated events (game/events.ts) and of the calendar (game/unlocks.ts), English and French in tu.
import type { Lang } from "../i18n";
import type { Metric } from "./events";

const E = {
  back: { en: "Back", fr: "Retour" },
  opensOn: { en: "Opens {date}", fr: "Ouvre le {date}" },
  // the hub's banner
  live: { en: "Live now", fr: "En cours" },
  soon: { en: "Starts {date}", fr: "Commence le {date}" },
  claimPhase: { en: "Over: claim by {date}", fr: "Terminé : réclame avant le {date}" },
  daysLeft: { en: "{n} days left", fr: "encore {n} jours" },
  lastDay: { en: "Last day", fr: "Dernier jour" },
  toClaim: { en: "{n} to claim", fr: "{n} à réclamer" },
  today: { en: "Today: {name}", fr: "Aujourd'hui : {name}" },
  tag: { en: "Event", fr: "Événement" },
  titleToWin: { en: "Win the title {name}", fr: "Gagne le titre {name}" },
  tideLine: { en: "Sunken Court bosses {n}/4", fr: "Boss de la Cour engloutie {n}/4" },
  cupLine: { en: "Best key {n} · win a {goal} for the frame", fr: "Meilleure clé {n} · gagne une {goal} pour le cadre" },
  // the page
  runs: { en: "{from} to {to}", fr: "Du {from} au {to}" },
  headlinerToday: { en: "Today's headliner", fr: "Tête d'affiche du jour" },
  paradeDone: { en: "Every headliner has come. Finish the ones you missed.", fr: "Toutes les têtes d'affiche sont passées. Finis celles qui te manquent." },
  fight: { en: "Fight", fr: "Combattre" },
  again: { en: "Again", fr: "Encore" },
  parade: { en: "The parade", fr: "Le défilé" },
  paradeSub: { en: "{n} of {total} beaten. A new boss opens each day, and the ones you missed stay open to the end.", fr: "{n} sur {total} vaincues. Un nouveau boss ouvre chaque jour, et ceux que tu as manqués restent ouverts jusqu'à la fin." },
  heroAt: { en: "{name} · level {n}", fr: "{name} · niveau {n}" },
  tomorrow: { en: "Tomorrow", fr: "Demain" },
  nextPrize: { en: "Next prize", fr: "Prochain prix" },
  beaten: { en: "Beaten", fr: "Vaincu" },
  stillToBeat: { en: "Still to beat", fr: "Encore à vaincre" },
  allBeaten: { en: "You beat them all", fr: "Tu les as tous vaincus" },
  getReady: { en: "Get your hero ready", fr: "Prépare ton héros" },
  firstFight: { en: "Your first fight", fr: "Ton premier combat" },
  yourLevel: { en: "Level {n}: they meet you at your level", fr: "Niveau {n} : ils t'attendent à ton niveau" },
  noHero: { en: "Win your first fight in the campaign, then come back: the event is waiting.", fr: "Gagne ton premier combat dans la campagne, puis reviens : l'événement t'attend." },
  goals: { en: "Prizes", fr: "Prix" },
  goalsSub: { en: "Titles, frames and looks to keep. Nothing here makes you stronger, and nothing is for sale.", fr: "Des titres, des cadres et des allures à garder. Rien ici ne te rend plus fort, et rien n'est à vendre." },
  claim: { en: "Claim", fr: "Réclamer" },
  claimed: { en: "Yours", fr: "À toi" },
  play: { en: "Play", fr: "Jouer" },
  goEndless: { en: "Endless Horde", fr: "Horde sans fin" },
  goWeekly: { en: "Weekly crypt", fr: "Crypte de la semaine" },
  coming: { en: "Coming up", fr: "À venir" },
  starts: { en: "It opens {date}. Your hero can get ready in the campaign until then.", fr: "Ça ouvre le {date}. D'ici là, ton héros peut se préparer dans la campagne." },
  over: { en: "This event is over. Claim what you earned before {date}.", fr: "Cet événement est terminé. Réclame ce que tu as gagné avant le {date}." },
  // a fight's end
  won: { en: "Headliner down!", fr: "Tête d'affiche vaincue !" },
  lost: { en: "The crowd was too much", fr: "La foule était trop forte" },
  firstWin: { en: "New on your poster: {name}", fr: "Nouveau sur ton affiche : {name}" },
  cleared: { en: "monsters cleared", fr: "monstres éliminés" },
  gain: { en: "+{x} XP · +{e} embers · +{r} renown", fr: "+{x} XP · +{e} braises · +{r} renommée" },
  levelUp: { en: "Level {n}!", fr: "Niveau {n} !" },
  // the hub's card for something that just opened
  opened: { en: "Now open", fr: "Maintenant ouvert" },
  gotIt: { en: "Got it", fr: "Compris" }
} satisfies Record<string, { en: string; fr: string }>;

export type EventWord = keyof typeof E;
export function ew(lang: Lang, key: EventWord, vars?: Record<string, string | number>): string {
  let out: string = E[key][lang];
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.replace(`{${k}}`, String(v));
  return out.replace(/([^.])\.\.(?!\.)/g, "$1."); // a short month ends on a full stop of its own ("23 févr.")
}

const GOALS: Record<Metric, { en: [string, string]; fr: [string, string] }> = {
  stamps: { en: ["Beat a headliner", "Beat {n} different headliners"], fr: ["Bats une tête d'affiche", "Bats {n} têtes d'affiche différentes"] },
  kills: { en: ["Clear a monster", "Clear {n} monsters, in any mode"], fr: ["Élimine un monstre", "Élimine {n} monstres, dans tous les modes"] },
  endless: { en: ["Survive a minute in the Endless Horde", "Survive {n} minutes in the Endless Horde, all runs together"], fr: ["Survis une minute dans la Horde sans fin", "Survis {n} minutes dans la Horde sans fin, toutes parties confondues"] },
  weekly: { en: ["Finish a weekly crypt", "Finish the weekly crypt in {n} different weeks"], fr: ["Finis une crypte de la semaine", "Finis la crypte de la semaine {n} semaines différentes"] },
  coop: { en: ["Win a co-op fight", "Win {n} co-op fights (AI allies count)"], fr: ["Gagne un combat coop", "Gagne {n} combats coop (les alliés IA comptent)"] },
  raid: { en: ["Beat a raid boss", "Beat {n} raid bosses (AI allies count)"], fr: ["Bats un boss de raid", "Bats {n} boss de raid (les alliés IA comptent)"] },
  key: { en: ["Win a keyed dungeon", "Win a key of level {n} or more"], fr: ["Gagne un donjon à clé", "Gagne une clé de niveau {n} ou plus"] }
};
export const goalText = (lang: Lang, metric: Metric, need: number): string =>
  GOALS[metric][lang][need === 1 ? 0 : 1].replace("{n}", need.toLocaleString(lang === "fr" ? "fr-CA" : "en-CA"));
