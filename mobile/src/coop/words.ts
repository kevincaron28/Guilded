// Co-op words, English and French (tu), like the rest of Trash Pull.
import type { Lang } from "../i18n";

const W = {
  title: { en: "Co-op dungeons", fr: "Donjons en coop" },
  alliesTitle: { en: "Play with AI allies", fr: "Jouer avec des alliés IA" },
  alliesSub: { en: "No friends online? Take AI allies: they fill the roles your party lacks, at your hero's level and gear.", fr: "Pas d'amis en ligne ? Prends des alliés IA : ils prennent les rôles qui manquent, au niveau et avec l'équipement de ton héros." },
  alliesRow: { en: "Level {level} · {n} AI allies", fr: "Niveau {level} · {n} alliés IA" },
  alliesGo: { en: "Go", fr: "Go" },
  alliesNone: { en: "Level your hero in the campaign to open a dungeon.", fr: "Monte ton héros dans la campagne pour ouvrir un donjon." },
  alliesDone: { en: "Back", fr: "Retour" },
  allyName: { en: "{cls} (AI)", fr: "{cls} (IA)" },
  sub: { en: "Two to five heroes, one dungeon. Bring your campaign hero: your level, gear and talents come with you.", fr: "De deux à cinq héros, un donjon. Amène ton héros de campagne : ton niveau, ton équipement et tes talents viennent avec toi." },
  noHero: { en: "Start a hero in the Campaign first: co-op uses your campaign heroes.", fr: "Commence un héros dans la Campagne d'abord : la coop utilise tes héros de campagne." },
  yourHero: { en: "Your hero", fr: "Ton héros" },
  yourName: { en: "Your name in the party", fr: "Ton nom dans le groupe" },
  create: { en: "Make a party", fr: "Créer un groupe" },
  joinTitle: { en: "Join a friend", fr: "Rejoindre un ami" },
  codeHint: { en: "Party code", fr: "Code du groupe" },
  join: { en: "Join", fr: "Rejoindre" },
  connecting: { en: "Connecting...", fr: "Connexion..." },
  lost: { en: "Signal lost. Reconnecting...", fr: "Signal perdu. Reconnexion..." },
  code: { en: "Party code", fr: "Code du groupe" },
  shareCode: { en: "Share the code", fr: "Partager le code" },
  shareText: { en: "Join my Trash Pull party: code {code}", fr: "Rejoins mon groupe Trash Pull : code {code}" },
  party: { en: "Party", fr: "Groupe" },
  leader: { en: "Leader", fr: "Chef" },
  ready: { en: "Ready", fr: "Prêt" },
  notReady: { en: "Not ready", fr: "Pas prêt" },
  away: { en: "Away", fr: "Absent" },
  level: { en: "Level {n}", fr: "Niveau {n}" },
  dungeon: { en: "Dungeon", fr: "Donjon" },
  tooHigh: { en: "Level {n}: too high for {name}", fr: "Niveau {n} : trop haut pour {name}" },
  heroic: { en: "Heroic", fr: "Héroïque" },
  normal: { en: "Normal", fr: "Normal" },
  heroicNeeds: { en: "Heroic opens when every hero has reached level 60 and cleared the last dungeon.", fr: "L'héroïque s'ouvre quand chaque héros est niveau 60 et a fini le dernier donjon." },
  start: { en: "Start the run", fr: "Lancer la partie" },
  waitReady: { en: "Waiting for everyone to be ready", fr: "On attend que tout le monde soit prêt" },
  imReady: { en: "I'm ready", fr: "Je suis prêt" },
  notReadyBtn: { en: "Not ready yet", fr: "Pas encore prêt" },
  hostPicks: { en: "The leader picks the dungeon and starts.", fr: "Le chef choisit le donjon et lance la partie." },
  leave: { en: "Leave the party", fr: "Quitter le groupe" },
  back: { en: "‹ Trash Pull", fr: "‹ Trash Pull" },
  toParty: { en: "Back to the party", fr: "Retour au groupe" },
  addParty: { en: "Add your party as friends", fr: "Ajoute ton groupe en amis" },
  requestSent: { en: "Request sent", fr: "Demande envoyée" },
  alreadyFriend: { en: "Friend", fr: "Ami" },
  heatFromHall: { en: "set in your Hall", fr: "réglée dans ton Hall" },
  raid: { en: "Raid", fr: "Raid" },
  raidBoss: { en: "Raid boss {n}", fr: "Boss de raid {n}" },
  raidRule: { en: "Raid: {n} heroes or more", fr: "Raid : {n} héros ou plus" },
  scaled: { en: "Monsters get tougher with each hero in the party.", fr: "Les monstres sont plus coriaces pour chaque héros du groupe." },
  err_bad: { en: "Something in that request was refused.", fr: "Quelque chose dans cette demande a été refusé." },
  err_busy: { en: "The co-op server is full right now. Try again in a minute.", fr: "Le serveur coop est plein. Réessaie dans une minute." },
  "err_no-room": { en: "No party has that code (or its run is over).", fr: "Aucun groupe n'a ce code (ou sa partie est finie)." },
  err_full: { en: "That party is full (5 heroes).", fr: "Ce groupe est complet (5 héros)." },
  err_started: { en: "That party's run has started. Join after it ends.", fr: "La partie de ce groupe a commencé. Rejoins-le après." },
  "err_not-ready": { en: "Everyone must be ready first.", fr: "Tout le monde doit être prêt d'abord." },
  "err_no-dungeon": { en: "Pick a dungeon first.", fr: "Choisis un donjon d'abord." },
  err_offline: { en: "The co-op server could not be reached. Check your connection.", fr: "Impossible de joindre le serveur coop. Vérifie ta connexion." }
} as const;

export type CoopWord = keyof typeof W;
export function cw(lang: Lang, key: CoopWord, vars: Record<string, string | number> = {}): string {
  let text: string = W[key][lang];
  for (const [k, v] of Object.entries(vars)) text = text.replace(`{${k}}`, String(v));
  return text;
}
