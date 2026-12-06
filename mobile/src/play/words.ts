// The Daily Dungeon Run's words, English and French (tu, as everywhere in the app for members).
import type { Lang } from "../i18n";

const W = {
  title: { en: "Daily Dungeon Run", fr: "Donjon du jour" },
  tagline: { en: "A new crypt every day, the same for the whole guild.", fr: "Une nouvelle crypte chaque jour, la même pour toute la guilde." },
  todayCrypt: { en: "Today's crypt", fr: "La crypte du jour" },
  boss: { en: "Boss", fr: "Boss" },
  newCryptIn: { en: "New crypt in {time}", fr: "Nouvelle crypte dans {time}" },
  streak: { en: "{n}-day streak", fr: "Série de {n} jours" },
  bestStreak: { en: "Best {n}", fr: "Record {n}" },
  chooseHero: { en: "Choose your hero", fr: "Choisis ton héros" },
  start: { en: "Enter the crypt", fr: "Entrer dans la crypte" },
  resume: { en: "Resume today's run", fr: "Reprendre la partie du jour" },
  resumeAt: { en: "{time} survived so far", fr: "{time} de survie jusqu'ici" },
  doneToday: { en: "Today's run is done", fr: "La partie du jour est finie" },
  yourScore: { en: "Your score: {score}", fr: "Ton score : {score}" },
  practice: { en: "Practice", fr: "Entraînement" },
  practiceNote: { en: "A random crypt. Not scored, not shown to the guild.", fr: "Une crypte au hasard. Ni comptée ni montrée à la guilde." },
  practiceBest: { en: "Best practice score: {score}", fr: "Meilleur score d'entraînement : {score}" },
  oneRun: { en: "One scored run a day. It counts from the moment you enter.", fr: "Une partie comptée par jour. Elle compte dès que tu entres." },
  boardToday: { en: "Today", fr: "Aujourd'hui" },
  boardWeek: { en: "This week", fr: "Cette semaine" },
  boardEmpty: { en: "No one has finished today's crypt yet. Be the first.", fr: "Personne n'a encore fini la crypte du jour. Sois le premier." },
  runs: { en: "{n} runs", fr: "{n} parties" },
  bossDown: { en: "Boss down", fr: "Boss vaincu" },
  whySignedOut: { en: "Sign in with your guild to play the daily run and its board. Practice is open to everyone.", fr: "Connecte-toi avec ta guilde pour jouer la partie du jour et voir le classement. L'entraînement est ouvert à tous." },
  whySample: { en: "The sample guild plays practice runs only.", fr: "La guilde d'exemple ne joue qu'en entraînement." },
  whyPersonal: { en: "Pick a guild server in Me to play its daily run. Practice is open.", fr: "Choisis un serveur de guilde dans Moi pour jouer sa partie du jour. L'entraînement est ouvert." },
  whyNotMember: { en: "You are not on this guild's roster yet, so it's practice for now.", fr: "Tu n'es pas encore dans l'effectif de cette guilde, donc c'est l'entraînement pour l'instant." },
  whyOff: { en: "The daily run is off on this server. Practice is open.", fr: "La partie du jour est désactivée sur ce serveur. L'entraînement est ouvert." },
  whyOffline: { en: "Guilded could not be reached. Practice works offline.", fr: "Impossible de joindre Guilded. L'entraînement marche hors ligne." },
  whyVersion: { en: "Update the app to play today's run. Practice still works.", fr: "Mets l'appli à jour pour jouer la partie du jour. L'entraînement marche toujours." },
  loading: { en: "Lighting the torches…", fr: "On allume les torches…" },
  // in the run
  pause: { en: "Pause", fr: "Pause" },
  paused: { en: "Paused", fr: "En pause" },
  resumeRun: { en: "Resume", fr: "Reprendre" },
  soundOn: { en: "Sound: on", fr: "Son : activé" },
  soundOff: { en: "Sound: off", fr: "Son : coupé" },
  giveUp: { en: "Give up", fr: "Abandonner" },
  giveUpDaily: { en: "Give up today's run? It ends here and counts as today's score.", fr: "Abandonner la partie du jour ? Elle s'arrête ici et compte comme ton score du jour." },
  quitPractice: { en: "Leave practice", fr: "Quitter l'entraînement" },
  keepPlaying: { en: "Keep playing", fr: "Continuer" },
  levelUp: { en: "Level {n}", fr: "Niveau {n}" },
  chooseOne: { en: "Choose one", fr: "Choisis-en un" },
  reroll: { en: "Reroll (1)", fr: "Relancer (1)" },
  rerollUsed: { en: "Reroll used", fr: "Relance utilisée" },
  newItem: { en: "New", fr: "Nouveau" },
  newAtLevel: { en: "New · level {n}", fr: "Nouveau · niveau {n}" },
  rare: { en: "Rare +2", fr: "Rare +2" },
  chestOpened: { en: "Chest opened", fr: "Coffre ouvert" },
  levelN: { en: "Level {n}", fr: "Niveau {n}" },
  awakens: { en: "Awakens", fr: "S'éveille" },
  weapon: { en: "Weapon", fr: "Arme" },
  relic: { en: "Relic", fr: "Relique" },
  pairs: { en: "Pairs with {name}", fr: "Va avec {name}" },
  bossArrives: { en: "{name} awakens", fr: "{name} s'éveille" },
  enrage: { en: "The boss is enraged", fr: "Le boss est enragé" },
  go: { en: "Go!", fr: "Go !" },
  drag: { en: "Drag anywhere to move", fr: "Glisse n'importe où pour bouger" },
  // result
  victory: { en: "Victory", fr: "Victoire" },
  survived: { en: "Survived", fr: "Survivant" },
  fallen: { en: "Fallen", fr: "Tombé" },
  gaveUp: { en: "Run ended", fr: "Partie terminée" },
  slainBy: { en: "Slain by {name}", fr: "Tué par {name}" },
  score: { en: "Score", fr: "Score" },
  time: { en: "Time", fr: "Temps" },
  kills: { en: "Monsters", fr: "Monstres" },
  elites: { en: "Elites", fr: "Élites" },
  level: { en: "Level", fr: "Niveau" },
  bestWeapon: { en: "Best weapon", fr: "Meilleure arme" },
  newBest: { en: "New best!", fr: "Nouveau record !" },
  rank: { en: "#{n} in the guild today", fr: "{n}e de la guilde aujourd'hui" },
  saving: { en: "Saving your run…", fr: "Enregistrement de ta partie…" },
  savedOffline: { en: "Kept on this phone. It is sent when Guilded can be reached.", fr: "Gardée sur ce téléphone. Elle sera envoyée dès que Guilded sera joignable." },
  retry: { en: "Try again", fr: "Réessayer" },
  done: { en: "Done", fr: "Terminé" },
  again: { en: "Practice again", fr: "Encore un entraînement" },
  refused: { en: "Guilded did not accept this run: {why}", fr: "Guilded n'a pas accepté cette partie : {why}" },
  couldNotResume: { en: "That saved run can no longer be played.", fr: "Cette partie enregistrée ne peut plus être jouée." }
} as const;

export type WordKey = keyof typeof W;

export function w(lang: Lang, key: WordKey, vars?: Record<string, string | number>): string {
  let text: string = W[key][lang];
  if (vars) for (const [k, v] of Object.entries(vars)) text = text.replace(`{${k}}`, String(v));
  return text;
}

/** 2:05 */
export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
