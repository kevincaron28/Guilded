// Trash Pull's own words (the standalone game's menus), English and French in tu like the rest of the app.
import type { Lang } from "../i18n";

const G = {
  tagline: { en: "One new crypt every day, the same for every player.", fr: "Une nouvelle crypte chaque jour, la même pour tout le monde." },
  daily: { en: "Today's crypt", fr: "La crypte du jour" },
  dailySub: { en: "Daily run, practice and your class", fr: "Partie du jour, entraînement et ta classe" },
  world: { en: "World board", fr: "Classement mondial" },
  worldSub: { en: "Today's best runs, every guild", fr: "Les meilleures parties du jour, toutes guildes" },
  campaign: { en: "Campaign", fr: "Campagne" },
  play: { en: "Play", fr: "Jouer" },
  continueAt: { en: "Continue: {name}", fr: "Continuer : {name}" },
  changeHero: { en: "Change hero", fr: "Changer de héros" },
  heroLevel: { en: "Level {n}", fr: "Niveau {n}" },
  nextUnlock: { en: "Next unlock", fr: "Prochain déblocage" },
  renownLeft: { en: "{n} renown to go", fr: "Encore {n} de renommée" },
  startHere: { en: "Start here", fr: "Commence ici" },
  startHereTitle: { en: "Your first fight", fr: "Ton premier combat" },
  startHereSub: { en: "A warrior, a forest road and its first monsters. About two minutes.", fr: "Un guerrier, une route en forêt et ses premiers monstres. Environ deux minutes." },
  coopNew: { en: "Best after a few campaign stages", fr: "Mieux après quelques étapes de campagne" },
  campaignSub: { en: "Levels 1 to 60: eight zones, dungeons, gear and talents", fr: "Niveaux 1 à 60 : huit zones, donjons, équipement et talents" },
  coop: { en: "Co-op dungeons", fr: "Donjons en coop" },
  coopSub: { en: "Two to five heroes: pull with your guildmates", fr: "De deux à cinq héros : pull avec ta guilde" },
  soon: { en: "Coming during the test", fr: "Pendant le test" },
  settings: { en: "Settings", fr: "Réglages" },
  guild: { en: "Your guild", fr: "Ta guilde" },
  guildOut: { en: "Not linked. Practice and the world board are open to everyone; link your Guilded guild to play its scored daily run.", fr: "Pas liée. L'entraînement et le classement mondial sont ouverts à tous ; lie ta guilde Guilded pour jouer sa partie du jour comptée." },
  guildIn: { en: "Signed in to {guild}. Your daily runs count on its board and on the world board.", fr: "Connecté à {guild}. Tes parties du jour comptent dans son classement et le classement mondial." },
  signIn: { en: "Link my guild", fr: "Lier ma guilde" },
  signOut: { en: "Sign out", fr: "Me déconnecter" },
  language: { en: "Language", fr: "Langue" },
  privacy: { en: "Privacy", fr: "Confidentialité" },
  streakGift: { en: "{n}-day crypt streak: +{embers} embers", fr: "Série de {n} jours à la crypte : +{embers} braises" },
  calendarTitle: { en: "Return calendar: day {n} of 7", fr: "Calendrier de retour : jour {n} sur 7" },
  calendarClaim: { en: "Claim {embers} embers", fr: "Prendre {embers} braises" },
  calendarDone: { en: "Claimed. Come back tomorrow for the next one; missed days are never lost.", fr: "Pris. Reviens demain pour le suivant ; un jour manqué n'est jamais perdu." },
  reminders: { en: "Crypt reminder", fr: "Rappel de la crypte" },
  remindersSub: { en: "One reminder a day, only when today's crypt is still waiting. Never at night.", fr: "Un rappel par jour, seulement si la crypte du jour t'attend encore. Jamais la nuit." },
  remindersDenied: { en: "Your phone blocks notifications for Trash Pull. Allow them in the phone's settings.", fr: "Ton téléphone bloque les notifications de Trash Pull. Autorise-les dans les réglages du téléphone." },
  hourNoon: { en: "Noon", fr: "Midi" },
  hour18: { en: "6 PM", fr: "18 h" },
  hour20: { en: "8 PM", fr: "20 h" },
  remindAsk: { en: "Want a reminder when tomorrow's crypt is waiting?", fr: "Un rappel quand la crypte de demain t'attend ?" },
  remindAskSub: { en: "One a day at 6 PM, skipped once you've played. Change it any time in Settings.", fr: "Un par jour à 18 h, sauté si tu as déjà joué. Modifiable dans les réglages." },
  remindYes: { en: "Remind me", fr: "Me le rappeler" },
  remindNo: { en: "No thanks", fr: "Non merci" },
  sound: { en: "Sound and music", fr: "Son et musique" },
  on: { en: "On", fr: "Activé" },
  off: { en: "Off", fr: "Désactivé" },
  credits: { en: "Credits", fr: "Crédits" },
  creditsMusic: { en: "Music", fr: "Musique" },
  creditsSfx: { en: "Sound effects: \"RPG Audio\" by Kenney (www.kenney.nl), CC0.", fr: "Effets sonores : « RPG Audio » de Kenney (www.kenney.nl), CC0." },
  creditsArt: { en: "Game, art and sounds made for Trash Pull. Not affiliated with Blizzard Entertainment.", fr: "Jeu, art et sons créés pour Trash Pull. Non affilié à Blizzard Entertainment." },
  back: { en: "Back", fr: "Retour" },
  support: { en: "Like the game?", fr: "Tu aimes le jeu ?" },
  rate: { en: "Rate Trash Pull", fr: "Noter Trash Pull" },
  rateSub: { en: "A few stars on Google Play help other players find the game.", fr: "Quelques étoiles sur Google Play aident d'autres joueurs à trouver le jeu." },
  share: { en: "Share with a friend", fr: "Partager avec un ami" },
  pressBackAgain: { en: "Press Back again to exit", fr: "Appuie encore sur Retour pour quitter" },
  todayLeader: { en: "Today's leader", fr: "En tête aujourd'hui" },
  worldEmpty: { en: "No one has finished today's crypt yet. Be the first.", fr: "Personne n'a encore fini la crypte du jour. Sois le premier." },
  worldOff: { en: "The world board could not be reached. Pull down to try again.", fr: "Impossible de joindre le classement mondial. Tire vers le bas pour réessayer." },
  worldNote: { en: "Scored daily runs of guilds that show their runs in public. Hidden profiles are left out.", fr: "Parties du jour comptées des guildes qui montrent leurs parties en public. Les profils cachés n'y sont pas." },
  newCryptIn: { en: "New crypt in {time}", fr: "Nouvelle crypte dans {time}" }
} as const;

export type GameWord = keyof typeof G;

export function g(lang: Lang, key: GameWord, vars?: Record<string, string | number>): string {
  let out: string = G[key][lang];
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.replace(`{${k}}`, String(v));
  return out;
}
