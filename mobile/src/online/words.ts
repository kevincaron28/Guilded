// Online words (friends, lobby list, quick match, account), English and French (tu), like the rest of Trash Pull.
import type { Lang } from "../i18n";

const W = {
  friends: { en: "Friends", fr: "Amis" },
  you: { en: "You", fr: "Toi" },
  yourCode: { en: "Your friend code", fr: "Ton code ami" },
  shareCode: { en: "Share", fr: "Partager" },
  shareText: { en: "Add me in Trash Pull: {link} (friend code {code})", fr: "Ajoute-moi dans Trash Pull : {link} (code ami {code})" },
  showQr: { en: "QR code", fr: "Code QR" },
  qrHint: { en: "A friend scans this with their phone camera to add you.", fr: "Un ami scanne ce code avec l'appareil photo de son téléphone pour t'ajouter." },
  qrLabel: { en: "QR code of your friend link", fr: "Code QR de ton lien ami" },
  linkCode: { en: "Code from your link: tap Add to send the request.", fr: "Code venu de ton lien : touche Ajouter pour envoyer la demande." },
  addTitle: { en: "Add a friend", fr: "Ajouter un ami" },
  addHint: { en: "Friend code", fr: "Code ami" },
  add: { en: "Add", fr: "Ajouter" },
  requests: { en: "Friend requests", fr: "Demandes d'amis" },
  accept: { en: "Accept", fr: "Accepter" },
  decline: { en: "Decline", fr: "Refuser" },
  pending: { en: "Request sent", fr: "Demande envoyée" },
  cancel: { en: "Cancel", fr: "Annuler" },
  list: { en: "Friends", fr: "Amis" },
  none: { en: "No friends yet. Share your code, or add someone you played with.", fr: "Pas encore d'amis. Partage ton code, ou ajoute quelqu'un avec qui tu as joué." },
  played: { en: "Played with recently", fr: "Joué avec récemment" },
  blocked: { en: "Blocked", fr: "Bloqués" },
  unblock: { en: "Unblock", fr: "Débloquer" },
  remove: { en: "Remove", fr: "Retirer" },
  block: { en: "Block", fr: "Bloquer" },
  sure: { en: "Sure?", fr: "Sûr ?" },
  joinParty: { en: "Join", fr: "Rejoindre" },
  invite: { en: "Invite", fr: "Inviter" },
  invited: { en: "Invited", fr: "Invité" },
  online: { en: "Online", fr: "En ligne" },
  inLobby: { en: "In a party · {fight} · {n}/5", fr: "Dans un groupe · {fight} · {n}/5" },
  inRun: { en: "In a fight · {fight}", fr: "En combat · {fight}" },
  offline: { en: "Offline", fr: "Hors ligne" },
  seen: { en: "Last seen {when}", fr: "Vu {when}" },
  justNow: { en: "just now", fr: "à l'instant" },
  minutes: { en: "{n} min ago", fr: "il y a {n} min" },
  hours: { en: "{n} h ago", fr: "il y a {n} h" },
  days: { en: "{n} d ago", fr: "il y a {n} j" },
  noServer: { en: "No connection to Trash Pull online. Your friends will be back as soon as your phone is.", fr: "Pas de connexion à Trash Pull en ligne. Tes amis reviennent dès que ton téléphone a du réseau." },
  tryAgain: { en: "Try again", fr: "Réessayer" },
  notOnline: { en: "Connecting to Trash Pull online...", fr: "Connexion à Trash Pull en ligne..." },
  invitesYou: { en: "{name} invites you: {fight}", fr: "{name} t'invite : {fight}" },
  later: { en: "Later", fr: "Plus tard" },
  // co-op page
  quick: { en: "Quick match", fr: "Partie rapide" },
  quickSub: { en: "We find a party for your hero: one tank, one healer, three damage, levels close.", fr: "On te trouve un groupe pour ton héros : un tank, un soigneur, trois dégâts, des niveaux proches." },
  findDungeon: { en: "Find a dungeon party", fr: "Trouver un groupe de donjon" },
  findRaid: { en: "Find a raid party", fr: "Trouver un groupe de raid" },
  reachLevel: { en: "Reach level {n} for your first dungeon.", fr: "Atteins le niveau {n} pour ton premier donjon." },
  searching: { en: "Looking for a party · {time}", fr: "Recherche d'un groupe · {time}" },
  inQueue: { en: "{n} heroes looking right now", fr: "{n} héros cherchent en ce moment" },
  estimate: { en: "Usual wait as {role}: {time}", fr: "Attente habituelle en {role} : {time}" },
  estimateNone: { en: "No recent matches to estimate from yet", fr: "Pas encore assez de parties pour estimer l'attente" },
  need_tank: { en: "Tanks are needed: a tank hero finds a party fastest.", fr: "On manque de tanks : un héros tank trouve un groupe plus vite." },
  need_healer: { en: "Healers are needed: a healer hero finds a party fastest.", fr: "On manque de soigneurs : un héros soigneur trouve un groupe plus vite." },
  need_damage: { en: "Damage heroes are needed: one finds a party fastest.", fr: "On manque de héros de dégâts : un d'eux trouve un groupe plus vite." },
  relax: { en: "After a minute, any roles and 3 heroes are OK.", fr: "Après une minute, tous les rôles et 3 héros suffisent." },
  stop: { en: "Stop looking", fr: "Arrêter de chercher" },
  tank: { en: "tank", fr: "tank" },
  healer: { en: "healer", fr: "soigneur" },
  damage: { en: "damage", fr: "dégâts" },
  open: { en: "Open parties", fr: "Groupes ouverts" },
  openNone: { en: "No open parties right now. Make one and list it, or use Quick match.", fr: "Aucun groupe ouvert pour l'instant. Crée-en un et ouvre-le, ou lance une partie rapide." },
  refresh: { en: "Refresh", fr: "Actualiser" },
  levels: { en: "Levels {lo}-{hi}", fr: "Niveaux {lo}-{hi}" },
  friendTag: { en: "Friend", fr: "Ami" },
  listed: { en: "Listed in Open parties", fr: "Visible dans Groupes ouverts" },
  unlisted: { en: "Code only", fr: "Par code seulement" },
  check: { en: "Party found! Ready check · {n} s", fr: "Groupe trouvé ! Appel · {n} s" },
  checkSub: { en: "Everyone presses Ready. Anyone not ready loses their seat.", fr: "Tout le monde appuie sur Prêt. Qui n'est pas prêt perd sa place." },
  inviteFriends: { en: "Invite friends", fr: "Inviter des amis" },
  // settings
  account: { en: "Online account", fr: "Compte en ligne" },
  accountNote: { en: "Made for you, no email needed. Your friends, cloud save and name live here.", fr: "Créé pour toi, sans courriel. Tes amis, ta sauvegarde et ton nom sont ici." },
  name: { en: "Name", fr: "Nom" },
  save: { en: "Save", fr: "Enregistrer" },
  appearOffline: { en: "Appear offline", fr: "Apparaître hors ligne" },
  cloudSave: { en: "Cloud save", fr: "Sauvegarde en ligne" },
  recallOffer: { en: "Your Google Play Games profile already has a Trash Pull account: {name}. Switch to it? This phone's own account can only come back with its recovery code.", fr: "Ton profil Google Play Jeux a déjà un compte Trash Pull : {name}. Passer à ce compte ? Le compte de ce téléphone ne pourra revenir qu'avec son code de récupération." },
  recallSwitch: { en: "Switch", fr: "Changer" },
  recallKeep: { en: "Keep this one", fr: "Garder celui-ci" },
  cloudAuto: { en: "Your heroes are backed up when you come back to the menu.", fr: "Tes héros sont sauvegardés quand tu reviens au menu." },
  savedAt: { en: "Last backup: {when}", fr: "Dernière sauvegarde : {when}" },
  backupNow: { en: "Back up now", fr: "Sauvegarder maintenant" },
  restoreCloud: { en: "Get my cloud save", fr: "Récupérer ma sauvegarde" },
  cloudEmpty: { en: "No cloud save on this account yet.", fr: "Pas encore de sauvegarde sur ce compte." },
  cloudFound: { en: "Cloud save from {when}: {n} heroes, best level {lvl}. Replace this phone's progress with it?", fr: "Sauvegarde du {when} : {n} héros, meilleur niveau {lvl}. Remplacer la progression de ce téléphone ?" },
  replace: { en: "Replace", fr: "Remplacer" },
  restored: { en: "Done: your heroes are back.", fr: "C'est fait : tes héros sont de retour." },
  recovery: { en: "Recovery code", fr: "Code de récupération" },
  recoveryNote: { en: "Keep it private. On a new phone, enter it here to get this account back (friends and cloud save).", fr: "Garde-le secret. Sur un nouveau téléphone, entre-le ici pour retrouver ce compte (amis et sauvegarde)." },
  show: { en: "Show", fr: "Afficher" },
  hide: { en: "Hide", fr: "Masquer" },
  useCode: { en: "Use a recovery code", fr: "Utiliser un code de récupération" },
  useCodeBtn: { en: "Sign in with it", fr: "Me connecter avec" },
  badCode: { en: "That code is not complete (64 letters and digits).", fr: "Ce code n'est pas complet (64 lettres et chiffres)." },
  deleteAccount: { en: "Delete my online account", fr: "Supprimer mon compte en ligne" },
  deleteSure: { en: "Delete the account, its friends and cloud save? Heroes on this phone stay.", fr: "Supprimer le compte, ses amis et sa sauvegarde ? Les héros sur ce téléphone restent." },
  deleted: { en: "Online account deleted. A new one is made next time you open the game.", fr: "Compte en ligne supprimé. Un nouveau sera créé à la prochaine ouverture du jeu." },
  err_name: { en: "That name can't be used (3 to 16 letters, digits, spaces).", fr: "Ce nom ne peut pas être utilisé (3 à 16 lettres, chiffres, espaces)." },
  "err_no-player": { en: "No player has that friend code.", fr: "Aucun joueur n'a ce code ami." },
  err_blocked: { en: "You can't add this player.", fr: "Tu ne peux pas ajouter ce joueur." },
  "err_friends-full": { en: "Your friends list is full (200).", fr: "Ta liste d'amis est pleine (200)." },
  "err_no-lobby": { en: "Make or join a party first, then invite.", fr: "Crée ou rejoins un groupe d'abord, puis invite." },
  "err_not-friend": { en: "Only friends can be invited.", fr: "Seuls les amis peuvent être invités." },
  "err_friend-off": { en: "That friend is offline.", fr: "Cet ami est hors ligne." },
  "err_bad-key": { en: "That recovery code doesn't match an account.", fr: "Ce code ne correspond à aucun compte." },
  "err_slow-down": { en: "Too many new accounts right now. Try again in a minute.", fr: "Trop de nouveaux comptes en ce moment. Réessaie dans une minute." },
  "err_no-account": { en: "Your online account isn't ready yet.", fr: "Ton compte en ligne n'est pas encore prêt." },
  "err_save-size": { en: "The save is too large to back up.", fr: "La sauvegarde est trop grosse." },
  err_server: { en: "The server had a problem. Try again shortly.", fr: "Le serveur a eu un problème. Réessaie bientôt." }
} as const;

export type OnlineWord = keyof typeof W;
export function ow(lang: Lang, key: OnlineWord, vars: Record<string, string | number> = {}): string {
  let text: string = W[key][lang];
  for (const [k, v] of Object.entries(vars)) text = text.replace(`{${k}}`, String(v));
  return text;
}

/** "5 min ago" from a time. */
export function ago(lang: Lang, at: number, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - at) / 1000));
  if (s < 90) return ow(lang, "justNow");
  if (s < 3600) return ow(lang, "minutes", { n: Math.floor(s / 60) });
  if (s < 86400) return ow(lang, "hours", { n: Math.floor(s / 3600) });
  return ow(lang, "days", { n: Math.floor(s / 86400) });
}
/** 75 -> "1:15". */
export const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
