export type Lang = "en" | "fr";

const copy = {
  guildKicker: { en: "YOUR GUILD", fr: "TA GUILDE" },
  signInTitle: { en: "Sign in", fr: "Connexion" },
  signInIntro: { en: "Use the same Discord account as the Windows companion. Guilded opens its website, you choose your server, and you type the code shown here. This phone does not read a browser cookie.", fr: "Utilise le même compte Discord que le compagnon Windows. Guilded ouvre son site, tu choisis ton serveur, puis tu tapes le code affiché ici. Ce téléphone ne lit pas un cookie du navigateur." },
  signInButton: { en: "Sign in with Discord", fr: "Connexion avec Discord" },
  signInIntroApp: { en: "Use the same Discord account as the Windows companion. Guilded opens its website, you choose your server and press Connect, and the page sends you back here. No code to type.", fr: "Utilise le même compte Discord que le compagnon Windows. Guilded ouvre son site, tu choisis ton serveur et tu appuies sur Relier, puis la page te ramène ici. Aucun code à taper." },
  appReturnHelp: { en: "Choose your server on the Guilded page and press Connect. The page brings you back here and the app signs in by itself.", fr: "Choisis ton serveur sur la page Guilded et appuie sur Relier. La page te ramène ici et l'application se connecte d'elle-même." },
  appReturnStuck: { en: "Back here but still waiting? On the Guilded page, press Open the Guilded app.", fr: "Revenu ici mais toujours en attente? Sur la page Guilded, appuie sur Ouvrir l'application Guilded." },
  codeHelp: { en: "Type this code on the Guilded page. It proves this phone started the sign-in.", fr: "Tape ce code sur la page Guilded. Il prouve que ce téléphone a commencé la connexion." },
  openPage: { en: "Open the sign-in page", fr: "Ouvrir la page de connexion" },
  waiting: { en: "Waiting for you to press Connect…", fr: "En attente que tu appuies sur Relier…" },
  expired: { en: "This sign-in expired. Start again.", fr: "Cette connexion a expiré. Recommence." },
  signInRetrying: { en: "Guilded cannot be reached right now. Still trying, keep this code.", fr: "Impossible de joindre Guilded pour l'instant. On réessaie, garde ce code." },
  cancel: { en: "Cancel", fr: "Annuler" },
  retry: { en: "Try again", fr: "Réessayer" },
  pairingLabel: { en: "Or paste a code from /character link", fr: "Ou colle un code de /character link" },
  pairingHide: { en: "Hide the pairing code", fr: "Masquer le code de jumelage" },
  openPageFailed: { en: "This phone could not open the page. Open guildedwow.com in a browser and choose Sign in there.", fr: "Ce téléphone n'a pas pu ouvrir la page. Ouvre guildedwow.com dans un navigateur et choisis la connexion." },
  pairingPlaceholder: { en: "Pairing code", fr: "Code de jumelage" },
  serverIdPlaceholder: { en: "Discord server ID, if the code asks for one", fr: "ID du serveur Discord, si le code le demande" },
  connect: { en: "Connect", fr: "Relier" },
  advanced: { en: "Server address", fr: "Adresse du serveur" },
  serverAddressHelp: { en: "Leave this as guildedwow.com unless your guild runs its own bot.", fr: "Laisse guildedwow.com, sauf si ta guilde héberge son propre bot." },
  preview: { en: "Look at a sample guild", fr: "Voir une guilde d'exemple" },
  previewNote: { en: "Sample names on this phone only. It does not sign in and does not change a guild.", fr: "Des noms d'exemple, sur ce téléphone seulement. Aucune connexion, aucune guilde modifiée." },
  sampleBanner: { en: "Sample guild. Not your Discord account.", fr: "Guilde d'exemple. Pas ton compte Discord." },
  characters: { en: "Characters", fr: "Personnages" },
  reserves: { en: "Reserves", fr: "Réserves" },
  wishlist: { en: "Wishlist", fr: "Liste de souhaits" },
  raids: { en: "Raids", fr: "Raids" },
  alerts: { en: "Alerts", fr: "Alertes" },
  album: { en: "Album", fr: "Album" },
  map: { en: "Map", fr: "Carte" },
  signOut: { en: "Sign out", fr: "Déconnexion" },
  closeSample: { en: "Close sample", fr: "Fermer l'exemple" },
  refresh: { en: "Refresh", fr: "Actualiser" },
  loading: { en: "Loading your guild…", fr: "Chargement de ta guilde…" },
  addServer: { en: "Add a server", fr: "Ajouter un serveur" },
  switchServer: { en: "Switch to {name}", fr: "Passer à {name}" },
  backToServer: { en: "Back to {name}", fr: "Retour à {name}" },
  personalTitle: { en: "Public leaderboards only", fr: "Classements publics seulement" },
  personalBody: { en: "This sign-in is for the public dungeon leaderboards, not a guild. Sign in again and choose your Discord server to see characters, reserves and raids.", fr: "Cette connexion sert aux classements publics de donjons, pas à une guilde. Reconnecte-toi et choisis ton serveur Discord pour voir les personnages, les réserves et les raids." },
  noCharacters: { en: "No linked character yet. Send the Guilded bot your character's full name in a Discord message, or sign the Windows companion in so an upload can attach your characters.", fr: "Aucun personnage lié. Envoie au bot Guilded le nom complet du personnage en message privé Discord, ou connecte le compagnon Windows pour qu'un envoi attache tes personnages." },
  main: { en: "Main", fr: "Principal" },
  rank: { en: "Guild rank", fr: "Rang de guilde" },
  noRank: { en: "No guild rank recorded yet", fr: "Aucun rang de guilde enregistré" },
  level: { en: "Level", fr: "Niveau" },
  otherServer: { en: "Other server", fr: "Autre serveur" },
  battleNet: { en: "Battle.net", fr: "Compte Battle.net" },
  reservesIntro: { en: "Soft reserves are kept in the game addon: your raid leader opens the list with /guilded reserve. While it is open you can ask for a reserve here, in Discord or in game.", fr: "Les soft reserves sont gardées dans l'addon : ton responsable de raid ouvre la liste avec /guilded reserve. Tant qu'elle est ouverte, tu peux demander une réserve ici, sur Discord ou en jeu." },
  reserveItem: { en: "Item name or Wowhead link", fr: "Nom de l'objet ou lien Wowhead" },
  reserveSend: { en: "Reserve", fr: "Réserver" },
  reserveWaiting: { en: "Waiting for the loot keeper's /reload", fr: "En attente du /reload du responsable du butin" },
  reserveToRemove: { en: "to be removed", fr: "à retirer" },
  reserveAsked: { en: "Asked: {item}. It is added at the loot keeper's next /reload.", fr: "Demandé : {item}. Il sera ajouté au prochain /reload du responsable du butin." },
  reserveReplaced: { en: "It replaces your earlier reserve (one per player).", fr: "Il remplace ta réserve précédente (une par joueur)." },
  reserveByHand: { en: "Guilded does not know this item's number, so the loot keeper adds it by hand. A Wowhead link makes it automatic.", fr: "Guilded ne connaît pas le numéro de cet objet : le responsable du butin l'ajoute à la main. Un lien Wowhead le rend automatique." },
  reserveCancelled: { en: "Cancelled: {item} had not reached the game yet.", fr: "Annulé : {item} n'était pas encore dans le jeu." },
  reserveKept: { en: "{item} stays reserved.", fr: "{item} reste réservé." },
  reserveRemoval: { en: "{item} will be removed at the loot keeper's next /reload.", fr: "{item} sera retiré au prochain /reload du responsable du butin." },
  reserveNotSent: { en: "That reserve was not sent.", fr: "Cette réserve n'a pas été envoyée." },
  noReserveList: { en: "No soft-reserve list is open. An officer starts one in game with /guilded reserve open.", fr: "Aucune liste de soft reserves n'est ouverte. Un officier en démarre une en jeu avec /guilded reserve open." },
  reserveOpen: { en: "Open", fr: "Ouverte" },
  reserveLocked: { en: "Locked", fr: "Verrouillée" },
  yourReserves: { en: "Your reserves", fr: "Tes réserves" },
  nobodyReserved: { en: "Nobody has reserved yet.", fr: "Personne n'a réservé." },
  perPlayer: { en: "{count} per player", fr: "{count} par joueur" },
  whereToReserve: { en: "Where to reserve", fr: "Où réserver" },
  coresUsing: { en: "Cores using soft reserves", fr: "Cores en soft reserves" },
  noSoftReserveCores: { en: "No raid core uses soft reserves right now.", fr: "Aucun core de raid n'utilise les soft reserves pour le moment." },
  wishlistIntro: { en: "Your wishlist is saved with the guild. Priority 1 is the item you want most.", fr: "Ta liste de souhaits est enregistrée avec la guilde. La priorité 1 est l'objet que tu veux le plus." },
  noWishes: { en: "No wishlist items yet.", fr: "Aucun objet sur la liste." },
  itemPlaceholder: { en: "Item name", fr: "Nom de l'objet" },
  priority: { en: "Priority", fr: "Priorité" },
  add: { en: "Add", fr: "Ajouter" },
  remove: { en: "Remove", fr: "Retirer" },
  raidIntro: { en: "Upcoming raids and EP/GP standings for your guild. Sign up here or in Discord.", fr: "Raids à venir et classement EP/GP de ta guilde. Tu peux t'inscrire ici ou dans Discord." },
  nextRaid: { en: "Next raid", fr: "Prochain raid" },
  noNextRaid: { en: "No raid is scheduled in the next day and a half.", fr: "Aucun raid n'est prévu dans le prochain jour et demi." },
  upcoming: { en: "Upcoming", fr: "À venir" },
  noUpcoming: { en: "No upcoming raid in the next three weeks.", fr: "Aucun raid dans les trois prochaines semaines." },
  signedUp: { en: "Signed up", fr: "Inscrits" },
  maybe: { en: "Maybe", fr: "Peut-être" },
  countSigned: { en: "Signed up {count}", fr: "Inscrits {count}" },
  countTanks: { en: "Tanks {count}", fr: "Tanks {count}" },
  countHealers: { en: "Healers {count}", fr: "Heals {count}" },
  countDps: { en: "DPS {count}", fr: "DPS {count}" },
  countDpsSplit: { en: "DPS {count} ({melee} melee, {ranged} ranged)", fr: "DPS {count} ({melee} melee, {ranged} range)" },
  countMaybe: { en: "Maybe {count}", fr: "Peut-être {count}" },
  countWaitlist: { en: "Waitlist {count}", fr: "Liste d'attente {count}" },
  standings: { en: "Standings", fr: "Classement" },
  noStandings: { en: "No standings yet.", fr: "Pas encore de classement." },
  you: { en: "You", fr: "Toi" },
  character: { en: "Character", fr: "Personnage" },
  alertsIntro: { en: "Turn this on and this phone reminds you a day, two hours and an hour before each upcoming raid it can already see. A raid you answered Can't come gets no reminder. Nothing is scheduled until you allow notifications. Open the app now and then so the list stays current.", fr: "Active ceci et ce téléphone te rappelle un jour, deux heures et une heure avant chaque raid à venir qu'il peut déjà voir. Un raid où tu as répondu « Je ne peux pas » n'a aucun rappel. Rien n'est planifié tant que tu n'autorises pas les notifications. Ouvre l'application de temps en temps pour garder la liste à jour." },
  alertsWeb: { en: "This browser lists the reminders. An iPhone or Android install delivers them.", fr: "Ce navigateur affiche les rappels. Une installation iPhone ou Android les envoie." },
  alertsDenied: { en: "Notifications are off for Guilded in the phone settings.", fr: "Les notifications sont désactivées pour Guilded dans les réglages du téléphone." },
  alertsOneTitle: { en: "Raid and help alerts", fr: "Alertes de raid et d'aide" },
  alertsOneBody: { en: "Get a reminder before each raid, new raids, a free raid spot and guildmates calling for help.", fr: "Reçois un rappel avant chaque raid, les nouveaux raids, une place libre et les appels à l'aide de ta guilde." },
  alertsTurnOn: { en: "Turn on alerts", fr: "Activer les alertes" },
  alertsOn: { en: "Alerts are on.", fr: "Les alertes sont activées." },
  alertsChoose: { en: "Choose which", fr: "Choisir lesquelles" },
  remindMe: { en: "Remind me before each raid", fr: "Me rappeler avant chaque raid" },
  remindOfferBody: { en: "This phone can remind you a day, two hours and an hour before each raid.", fr: "Ce téléphone peut te rappeler chaque raid un jour, deux heures et une heure avant." },
  remindOfferYes: { en: "Turn on reminders", fr: "Activer les rappels" },
  remindOfferNo: { en: "Not now", fr: "Pas maintenant" },
  remindOfferOn: { en: "Reminders are on. You can change this in Me > Notifications.", fr: "Les rappels sont activés. Tu peux changer ça dans Moi > Notifications." },
  on: { en: "On", fr: "Activé" },
  off: { en: "Off", fr: "Désactivé" },
  noReminders: { en: "No raid is far enough out to schedule. Raids that start within the hour are listed below.", fr: "Aucun raid n'est assez loin pour un rappel. Les raids qui commencent dans l'heure sont listés plus bas." },
  startsSoon: { en: "Starting within the hour", fr: "Commence dans l'heure" },
  openDiscord: { en: "Open in Discord", fr: "Ouvrir dans Discord" },
  back: { en: "Back", fr: "Retour" },
  addItem: { en: "Add an item", fr: "Ajouter un objet" },
  addCalendar: { en: "Add to calendar", fr: "Ajouter au calendrier" },
  leaderNote: { en: "Item prices and roster edits stay on the Windows companion or in Discord.", fr: "Les prix des objets et les modifications de roster restent sur le compagnon Windows ou dans Discord." },
  bench: { en: "Bench", fr: "Banc" },
  trial: { en: "Trial", fr: "Essai" },
  backup: { en: "Backup", fr: "Remplaçant" },
  linked: { en: "Linked", fr: "Lié" },
  notLinked: { en: "Not linked", fr: "Non lié" },
  tabGuild: { en: "Guild", fr: "Guilde" },
  tabStats: { en: "Stats", fr: "Stats" },
  tabMe: { en: "Me", fr: "Moi" },
  tabPlay: { en: "Play", fr: "Jouer" },
  notifications: { en: "Notifications", fr: "Notifications" },
  goHome: { en: "go to the start screen", fr: "aller à l'écran d'accueil" },
  tabNews: { en: "News", fr: "Nouvelles" },
  roster: { en: "Loot", fr: "Butin" },
  yourCharacters: { en: "Your characters", fr: "Tes personnages" },
  activity: { en: "Activity", fr: "Activité" },
  crafting: { en: "Crafting", fr: "Artisanat" },
  members: { en: "Members", fr: "Membres" },
  bank: { en: "Bank", fr: "Banque" },
  more: { en: "More", fr: "Plus" },
  signInCardTitle: { en: "Sign in to see this", fr: "Connecte-toi pour voir ceci" },
  signInCardBody: { en: "Your characters, badges, wishlist and raid reminders need the Discord sign-in. Leaderboards and news work without it.", fr: "Tes personnages, badges, liste de souhaits et rappels de raid demandent la connexion Discord. Les classements et les nouvelles fonctionnent sans elle." },
  signInGo: { en: "Sign in or look at a sample guild", fr: "Se connecter ou voir une guilde d'exemple" },
  profile: { en: "Profile", fr: "Profil" },
  badges: { en: "Badges", fr: "Badges" },
  settings: { en: "Settings", fr: "Réglages" },
  settingsGeneral: { en: "General", fr: "Général" },
  settingsHelp: { en: "Help & feedback", fr: "Aide et avis" },
  settingsPrivacy: { en: "Privacy & data", fr: "Confidentialité et données" },
  // Settings tab labels (7 Dec 2026): short, so three fit one line on a phone in French too.
  settingsTabGeneral: { en: "General", fr: "Général" },
  settingsTabHelp: { en: "Help", fr: "Aide" },
  settingsTabPrivacy: { en: "Privacy & data", fr: "Confidentialité" },
  removeAdsTitle: { en: "Remove ads", fr: "Retirer les publicités" },
  removeAdsIntro: { en: "Pay once on Google Play to remove the ad banner on every phone with this Google account. Every feature stays free.", fr: "Payez une seule fois sur Google Play pour retirer la bannière sur chaque téléphone de ce compte Google. Toutes les fonctions restent gratuites." },
  removeAdsBuy: { en: "Remove ads · {price}", fr: "Retirer les publicités · {price}" },
  removeAdsRestore: { en: "Restore purchase", fr: "Restaurer l'achat" },
  removeAdsOwned: { en: "Ads are removed. Thank you for supporting Guilded!", fr: "Les publicités sont retirées. Merci de soutenir Guilded!" },
  removeAdsSupporter: { en: "Ads are off for your account. Thank you for supporting Guilded!", fr: "Les publicités sont retirées pour votre compte. Merci de soutenir Guilded!" },
  removeAdsPending: { en: "Google Play is waiting for your payment. Ads go away once it is paid.", fr: "Google Play attend votre paiement. Les publicités partent une fois le paiement fait." },
  removeAdsFailed: { en: "The purchase did not go through. If you paid, tap Restore purchase.", fr: "L'achat n'a pas abouti. Si vous avez payé, touchez Restaurer l'achat." },
  removeAdsNothing: { en: "Google Play shows no earlier purchase for this account.", fr: "Google Play ne montre aucun achat précédent pour ce compte." },
  hideKeyboard: { en: "Hide keyboard", fr: "Cacher le clavier" },
  helpFaq: { en: "Help & FAQ", fr: "Aide et FAQ" },
  rateApp: { en: "Rate this app", fr: "Noter l'appli" },
  shareApp: { en: "Share this app", fr: "Partager l'appli" },
  adPrivacy: { en: "Ad privacy choices", fr: "Choix de confidentialité des pubs" },
  reportProblem: { en: "Report a problem", fr: "Signaler un problème" },
  pressBackAgain: { en: "Press Back again to exit", fr: "Appuie encore sur Retour pour quitter" },
  language: { en: "Language", fr: "Langue" },
  privacyPolicy: { en: "Privacy policy", fr: "Politique de confidentialité" },
  deleteMyData: { en: "Delete my data", fr: "Supprimer mes données" },
  deleteMyDataHelp: { en: "Erases your Guilded account, your characters and your personal records on the server, then signs this phone out.", fr: "Efface ton compte Guilded, tes personnages et tes données personnelles sur le serveur, puis déconnecte ce téléphone." },
  deleteMyDataSignedOut: { en: "Sign in first to delete your data from this phone. This page explains the other ways.", fr: "Connecte-toi d'abord pour supprimer tes données depuis ce téléphone. Cette page explique les autres moyens." },
  deleteMyDataHow: { en: "How to delete your data", fr: "Comment supprimer tes données" },
  deleteConfirmTitle: { en: "Delete all your Guilded data?", fr: "Supprimer toutes tes données Guilded ?" },
  deleteConfirmBody: { en: "This cannot be undone. Your account, characters, achievements, wishlist, map positions and device sign-ins are erased. Points, loot and raid attendance stay in each guild's history under the name \"Deleted member\". Backups and Discord messages already posted are not changed.", fr: "C'est définitif. Ton compte, tes personnages, tes succès, ta liste de souhaits, tes positions sur la carte et tes connexions d'appareils sont effacés. Les points, le butin et les présences aux raids restent dans l'historique de chaque guilde sous le nom « Deleted member ». Les sauvegardes et les messages Discord déjà publiés ne sont pas modifiés." },
  deleteConfirmYes: { en: "Delete everything", fr: "Tout supprimer" },
  deleteConfirmNo: { en: "Keep my data", fr: "Garder mes données" },
  deleteWorking: { en: "Deleting…", fr: "Suppression…" },
  deleteUnavailable: { en: "This server cannot delete from the phone yet. The page below explains how.", fr: "Ce serveur ne peut pas encore supprimer depuis le téléphone. La page ci-dessous explique comment faire." },
  mapShareHere: { en: "Sharing your map position is switched in the Map section of the Guild tab.", fr: "Le partage de ta position se règle dans la section Carte de l'onglet Guilde." },
  pushTitle: { en: "Raid alerts from your guild server", fr: "Alertes de raid de ton serveur de guilde" },
  pushBody: { en: "Raid changes, cancellations and reminders reach you even when the app is closed. Push replaces the on-device reminders so nothing arrives twice.", fr: "Changements, annulations et rappels de raid te parviennent même appli fermée. Le push remplace les rappels de l'appareil pour éviter les doublons." },
  alertsReplaced: { en: "Push alerts are on, so your guild server sends these reminders.", fr: "Les alertes push sont activées : c'est ton serveur de guilde qui envoie ces rappels." },
  alertsFailed: { en: "Notifications could not be updated. Retry or check phone settings.", fr: "Les notifications n'ont pas pu être mises à jour. Réessaie ou vérifie les réglages du téléphone." },
  pushNeedsInstall: { en: "Push alerts need an installed iPhone or Android app.", fr: "Les alertes push demandent l'application installée sur iPhone ou Android." },
  pushNotLinked: { en: "Push alerts will be available when this app is linked to its Expo project. Device reminders work now.", fr: "Les alertes push seront offertes quand l'application sera liée à son projet Expo. Les rappels sur l'appareil fonctionnent déjà." },
  pushPermissionOff: { en: "Notifications are off for Guilded in phone settings. Open settings and allow them, then switch alerts on again.", fr: "Les notifications sont désactivées pour Guilded dans les réglages du téléphone. Ouvre les réglages, autorise-les, puis réactive les alertes." },
  pushNotInBuild: { en: "Push alerts are not set up in this build. Device reminders still work.", fr: "Les alertes push ne sont pas configurées dans cette version. Les rappels sur l'appareil fonctionnent quand même." },
  signInAgain: { en: "Sign in again", fr: "Me reconnecter" },
  pushRemote: { en: "Push alerts for raids", fr: "Alertes push pour les raids" },
  pushHelp: { en: "A guildmate calls for help in game", fr: "Un membre de la guilde appelle à l'aide en jeu" },
  pushRaid: { en: "A raid spot opens up for you (waiting list)", fr: "Une place de raid se libère pour toi (liste d'attente)" },
  pushNewRaid: { en: "A new raid is posted for my guild", fr: "Un nouveau raid est publié pour ma guilde" },
  pushNudge: { en: "One reminder a day before a raid I haven't answered", fr: "Un rappel la veille d'un raid où je n'ai pas répondu" },
  pushKindsNote: { en: "Push must be on for these.", fr: "Le push doit être activé pour ceux-ci." },
  nudgeLocal: { en: "Starts in 24 hours. You haven't answered yet.", fr: "Commence dans 24 heures. Tu n'as pas encore répondu." },
  raidFromAlert: { en: "FROM YOUR NOTIFICATION", fr: "DEPUIS TA NOTIFICATION" },
  raidGone: { en: "This raid is no longer listed. It may have been cancelled or already started.", fr: "Ce raid n'est plus affiché. Il a peut-être été annulé ou il a déjà commencé." },
  officerOpen: { en: "Who's coming (officers)", fr: "Qui vient (officiers)" },
  officerClose: { en: "Hide the sign-ups", fr: "Masquer les inscriptions" },
  officerSignedUp: { en: "Signed up", fr: "Inscrits" },
  officerMaybe: { en: "Maybe", fr: "Peut-être" },
  officerWaitlist: { en: "Waiting list", fr: "Liste d'attente" },
  officerCantCome: { en: "Can't come", fr: "Ne peuvent pas venir" },
  officerUnanswered: { en: "Haven't answered", fr: "N'ont pas répondu" },
  officerNobody: { en: "Nobody", fr: "Personne" },
  officerNoPhone: { en: "no push", fr: "pas de push" },
  officerReminded: { en: "reminded", fr: "rappelé" },
  officerFromCore: { en: "From this raid's core.", fr: "Selon le groupe de ce raid." },
  officerFromCores: { en: "From the members of your raid cores.", fr: "Selon les membres de vos groupes de raid." },
  officerFromRecent: { en: "From members who answered a raid in the last 60 days.", fr: "Selon les membres qui ont répondu à un raid dans les 60 derniers jours." },
  officerRemind: { en: "Send a reminder ({count})", fr: "Envoyer un rappel ({count})" },
  officerRemindNote: { en: "One push to each member above who has push on. Each member gets at most one per raid.", fr: "Un push à chaque membre ci-dessus qui a le push. Chaque membre en reçoit au plus un par raid." },
  officerRemindSent: { en: "Reminder sent to {sent}. Already reminded: {already}. Without push: {without}.", fr: "Rappel envoyé à {sent}. Déjà rappelés : {already}. Sans push : {without}." },
  officerFailed: { en: "The sign-ups could not be loaded.", fr: "Les inscriptions n'ont pas pu être chargées." },
  thisWeek: { en: "This week on Guilded", fr: "Cette semaine sur Guilded" },
  ratedRuns: { en: "Rated runs", fr: "Donjons cotés" },
  guilds: { en: "Guilds", fr: "Guildes" },
  summaryDown: { en: "The weekly summary is unavailable right now.", fr: "Le résumé de la semaine est indisponible pour le moment." },
  players: { en: "Find a player profile", fr: "Trouver un profil de joueur" },
  openSettings: { en: "Open phone settings", fr: "Ouvrir les réglages du téléphone" },
  searchPlaceholder: { en: "Search by name", fr: "Rechercher par nom" },
  filterClass: { en: "Class", fr: "Classe" },
  filterRole: { en: "Role", fr: "Rôle" },
  filterAll: { en: "All", fr: "Tous" },
  sortBy: { en: "Sort", fr: "Tri" },
  sortName: { en: "Name", fr: "Nom" },
  sortLevel: { en: "Level", fr: "Niveau" },
  sortPr: { en: "Priority", fr: "Priorité" },
  sortEp: { en: "EP", fr: "EP" },
  noMatches: { en: "Nobody matches. Clear the search or a filter.", fr: "Aucun résultat. Efface la recherche ou un filtre." },
  introSkip: { en: "Skip", fr: "Passer" },
  introNext: { en: "Next", fr: "Suivant" },
  introBack: { en: "Back", fr: "Retour" },
  introStart: { en: "Get started", fr: "Commencer" },
  introPage: { en: "Step {n} of {total}", fr: "Étape {n} sur {total}" },
  intro1Title: { en: "Your guild in your pocket", fr: "Ta guilde dans ta poche" },
  intro1Body: { en: "See your characters, raids and loot standings, follow the public dungeon and duel leaderboards, and get raid reminders, even without a signal.", fr: "Vois tes personnages, tes raids et le classement du butin, suis les classements publics des donjons et des duels, et reçois des rappels de raid, même sans signal." },
  intro2Title: { en: "Sign in with your Discord account", fr: "Connecte-toi avec ton compte Discord" },
  intro2Body: { en: "Open the Guild tab and press Sign in with Discord. The phone shows a short code: choose your server on the Guilded page and type that code there. Use the same Discord account as the Windows companion. Leaderboards and news need no sign-in.", fr: "Ouvre l'onglet Guilde et touche Connexion avec Discord. Le téléphone affiche un court code : choisis ton serveur sur la page Guilded et tape ce code. Utilise le même compte Discord que le compagnon Windows. Les classements et les nouvelles n'exigent aucune connexion." },
  intro3Title: { en: "Look around first", fr: "Jette d'abord un coup d'œil" },
  intro3Body: { en: "Not signed in yet? Open the sample guild to see every screen with made-up names. It changes nothing and signs nobody in.", fr: "Pas encore connecté ? Ouvre la guilde d'exemple pour voir chaque écran avec des noms inventés. Elle ne change rien et ne connecte personne." },
  introSample: { en: "Try the sample guild", fr: "Essayer la guilde d'exemple" },
  signInSteps: { en: "How to sign in", fr: "Comment se connecter" },
  signInStep1: { en: "Press Sign in with Discord below. A short code appears on this phone.", fr: "Touche Connexion avec Discord ci-dessous. Un court code s'affiche sur ce téléphone." },
  signInStep2: { en: "On the Guilded page that opens, choose your server and type the code.", fr: "Sur la page Guilded qui s'ouvre, choisis ton serveur et tape le code." },
  signInStep2App: { en: "On the Guilded page that opens, choose your server and press Connect.", fr: "Sur la page Guilded qui s'ouvre, choisis ton serveur et appuie sur Relier." },
  signInStep3App: { en: "The page brings you back here and the app signs in by itself.", fr: "La page te ramène ici et l'application se connecte d'elle-même." },
  signInStep3: { en: "Come back here. The app signs in by itself within a few seconds.", fr: "Reviens ici. L'application se connecte d'elle-même en quelques secondes." },
  errorTitle: { en: "Something went wrong", fr: "Un problème est survenu" },
  errorBody: { en: "Guilded hit an unexpected error. Your sign-in and data are safe. Try again, and if it keeps happening you can send the error to the developer.", fr: "Guilded a rencontré une erreur inattendue. Ta connexion et tes données sont en sécurité. Réessaie; si cela se reproduit, tu peux envoyer l'erreur au développeur." },
  errorRetry: { en: "Try again", fr: "Réessayer" },
  errorSend: { en: "Send error report", fr: "Envoyer le rapport d'erreur" },
  errorSending: { en: "Sending…", fr: "Envoi…" },
  errorSent: { en: "Report sent. Reference {ref}. Thank you.", fr: "Rapport envoyé. Référence {ref}. Merci." },
  signupRole: { en: "Role", fr: "Rôle" },
  signupYes: { en: "I'm in", fr: "J'y vais" },
  signupMaybe: { en: "Maybe", fr: "Peut-être" },
  signupNo: { en: "Can't come", fr: "Je ne peux pas" },
  signupDone: { en: "You're signed up as {role}.", fr: "Tu es inscrit comme {role}." },
  signupWaitlisted: { en: "You're on the waitlist as {role}. You move up if a place opens.", fr: "Tu es sur la liste d'attente comme {role}. Tu avances si une place se libère." },
  signupMaybeDone: { en: "You answered Maybe.", fr: "Tu as répondu Peut-être." },
  signupNoDone: { en: "You said you can't come.", fr: "Tu as dit que tu ne peux pas venir." },
  signupClear: { en: "Remove my reply", fr: "Retirer ma réponse" },
  signupClearHelp: { en: "Takes your answer off this raid, as if you never answered.", fr: "Retire ta réponse de ce raid, comme si tu n'avais jamais répondu." },
  signupLate: { en: "⏱ Running late", fr: "⏱ Je serai en retard" },
  signupOnTime: { en: "I'll be on time after all", fr: "Finalement je serai à l'heure" },
  signupLateDone: { en: "Marked late: the raid leader sees ⏱ next to your name.", fr: "Marqué en retard : le chef de raid voit ⏱ à côté de ton nom." },
  signupLateFailed: { en: "That was not saved. Try again.", fr: "Ça n'a pas été enregistré. Réessaie." },
  signupClosed: { en: "Signups are closed for this raid.", fr: "Les inscriptions sont fermées pour ce raid." },
  signupFailed: { en: "Your answer was not saved. Try again.", fr: "Ta réponse n'a pas été enregistrée. Réessaie." },
  signupRoleChanged: { en: "Tap {choice} again to save this role.", fr: "Touche encore {choice} pour enregistrer ce rôle." },
  // Open guild raids (December 2026): no core, a loot method and a volunteer leader.
  openRaidLoot: { en: "Loot: {loot}", fr: "Butin : {loot}" },
  openRaidLeader: { en: "👑 Leader: {name}", fr: "👑 Meneur : {name}" },
  openRaidWanted: { en: "👑 Leader wanted: you send the invites and fill missing seats with pugs.", fr: "👑 Meneur recherché : tu envoies les invitations et tu complètes les places libres avec des joueurs hors guilde." },
  openRaidYouLead: { en: "👑 You lead this raid. Two hours before, Discord sends you the missing roles and the invite lines.", fr: "👑 Tu mènes ce raid. Deux heures avant, Discord t'envoie les rôles manquants et les lignes d'invitation." },
  openRaidLead: { en: "👑 Lead this raid", fr: "👑 Mener ce raid" },
  openRaidStepDown: { en: "Step down as leader", fr: "Ne plus mener" },
  openRaidLeadFailed: { en: "That was not saved. Try again.", fr: "Ça n'a pas été enregistré. Réessaie." },
  errOffline: { en: "Guilded could not be reached. Check the connection and try again.", fr: "Impossible de joindre Guilded. Vérifie la connexion et réessaie." },
  errServer: { en: "Guilded is busy right now. Try again in a moment.", fr: "Guilded est occupé en ce moment. Réessaie dans un instant." },
  errBusy: { en: "Too many tries. Wait a minute and try again.", fr: "Trop d'essais. Attends une minute et réessaie." },
  errorSendFailed: { en: "The report could not be sent. Try again later.", fr: "Le rapport n'a pas pu être envoyé. Réessaie plus tard." },
  errorPrivacy: { en: "The report holds the error text, the app version and the screen. Nothing is sent unless you press the button.", fr: "Le rapport contient le texte de l'erreur, la version de l'application et l'écran. Rien n'est envoyé sans que tu touches le bouton." },
  updatedLine: { en: "Last updated {when}", fr: "Dernière mise à jour : {when}" },
  savedCopy: { en: "saved copy, could not refresh", fr: "copie enregistrée, actualisation impossible" }
} as const;

export type CopyKey = keyof typeof copy;

export function t(lang: Lang, key: CopyKey, vars?: Record<string, string | number>): string {
  const template: string = copy[key][lang];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_match, name: string) => String(vars[name] ?? ""));
}

export function formatWhen(iso: string, lang: Lang): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === "fr" ? "fr-CA" : "en-CA", {
    weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
  }).format(date);
}

export function formatPr(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return value >= 100 ? String(Math.round(value)) : value.toFixed(2);
}

export function lootModeLabel(mode: string | null, lang: Lang): string {
  const labels: Record<string, { en: string; fr: string }> = {
    EPGP: { en: "GP bids", fr: "Enchères GP" },
    COUNCIL: { en: "Loot council", fr: "Conseil" },
    RESERVE: { en: "Soft reserves", fr: "Soft reserves" },
    PRIORITY: { en: "EPGP priority", fr: "Priorité EP/GP" }
  };
  return labels[mode ?? ""]?.[lang] ?? mode ?? (lang === "fr" ? "Règle de la guilde" : "Guild default");
}

const CLASS_NAMES: Record<string, { en: string; fr: string }> = {
  warrior: { en: "Warrior", fr: "Guerrier" }, paladin: { en: "Paladin", fr: "Paladin" }, hunter: { en: "Hunter", fr: "Chasseur" },
  rogue: { en: "Rogue", fr: "Voleur" }, priest: { en: "Priest", fr: "Prêtre" }, shaman: { en: "Shaman", fr: "Chaman" },
  mage: { en: "Mage", fr: "Mage" }, warlock: { en: "Warlock", fr: "Démoniste" }, druid: { en: "Druid", fr: "Druide" }
};

/** A WoW class in the member's language ("PALADIN", "paladin" and "Paladin" all read "Paladin"; "WARLOCK" reads "Démoniste" in French). */
export function classLabel(className: string | null | undefined, lang: Lang): string {
  if (!className) return "";
  const known = CLASS_NAMES[className.toLowerCase().replace(/[^a-z]/g, "")];
  if (known) return known[lang];
  return className.charAt(0).toUpperCase() + className.slice(1).toLowerCase();
}

/** Guilded is WoW Forever only (since 7 November 2026): the edition ("forever", "WoW Forever") on every row says nothing, so it is not shown. */
export function shownEdition(value: string | null | undefined): string | null {
  if (!value) return null;
  return /^(wow\s*)?forever$/i.test(value.trim()) ? null : value;
}

// Talent specs as the addon and Discord store them (English), with the French client's names.
const SPEC_NAMES_FR: Record<string, string> = {
  arms: "Armes", fury: "Fureur", protection: "Protection", holy: "Sacré", retribution: "Vindicte", beastmastery: "Maîtrise des bêtes",
  marksmanship: "Précision", survival: "Survie", assassination: "Assassinat", combat: "Combat", subtlety: "Finesse", discipline: "Discipline",
  shadow: "Ombre", elemental: "Élémentaire", enhancement: "Amélioration", restoration: "Restauration", arcane: "Arcanes", fire: "Feu",
  frost: "Givre", affliction: "Affliction", demonology: "Démonologie", destruction: "Destruction", balance: "Équilibre", feral: "Farouche",
  feralcombat: "Combat farouche"
};

/** Spec and class together in the member's language: "Restoration Shaman", or "Chaman Restauration" in French. Unknown specs pass through. */
export function specClassLabel(spec: string | null | undefined, className: string | null | undefined, lang: Lang): string {
  const named = spec && lang === "fr" ? SPEC_NAMES_FR[spec.toLowerCase().replace(/[^a-z]/g, "")] ?? spec : spec;
  const parts = lang === "fr" ? [classLabel(className, lang), named] : [named, classLabel(className, lang)];
  return parts.filter(Boolean).join(" ");
}

export function roleLabel(role: string, lang: Lang): string {
  if (role === "TANK") return "Tank";
  if (role === "HEALER") return lang === "fr" ? "Heal" : "Healer";
  if (role === "DPS") return "DPS";
  return role;
}
