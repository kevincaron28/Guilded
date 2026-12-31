# Guilded privacy / Confidentialité

Last updated / Dernière mise à jour : 31 December / décembre 2026.

## English

**Everything is shared.** From Guilded 8.5 there are no privacy or sharing settings. When you install Guilded and
connect your characters, everything it records about them is shared by design: your stats, levels, gear and
professions, achievements and badges, dungeon runs and scores, battleground results, duel results, map position
in the addon, the race to 60 and the leaderboards, in your guild and on the public leaderboards and player
profiles of guilded.kcaron.top. Do not install or connect Guilded if you do not want that. The controls left are
**Delete my data** (below) and **hide my profile** (`/character privacy hide`): hidden, your characters leave the public
pages and public runs and duels show you as "Hidden player" (your own server's boards do not change).

One exception is the **guild map in the phone app** (owner decision, 6 November 2026): your companion uploads where
your own characters were last seen outdoors (zone, map point and time, kept 28 days) and your own calls for help (kept
7 days). Only signed-in members of your guild see them; they are never public. It is on by default; the **Share my
position** switch on the phone's Map tab turns it off and deletes every stored position of yours, and officers can turn
the map off for the server (`/officer roster map`). Delete my data removes them too.

**World PvP kills and deaths are public** (owner decision, 14 November 2026). For each open-world kill and death the addon keeps the
time, the zone and your position on the map (never the enemy's class), and the companion sends the newest of them to the bot
when the bot supports it. Since 10.1 a death also keeps the name of the player who killed you, when the game gives it; that name is
shown only to your guild's signed-in members in the gank log, never on a public page, and the bot clears it after 7 days. They are shown by zone and position on the public pages of guilds that publish. Turning off the World PvP module
(`/guilded modules off worldpvp`) stops recording them and drops the ones stored on your PC. A point appears on the public map only about six hours after it happened, rounded to a square of about 1% of the zone, and only where the points shown come from at least three members. The bot keeps at most five weeks of them.

This notice describes Guilded Mobile for Android, Guilded Companion, the Guilded website and the project-hosted
Guilded service operated by Kevin Caron (Guilded). A guild using its own server has
its own operator; contact that operator about its hosting and retention choices.

### Information used and why

On Android, public rankings and news are available without signing in. Connecting
a guild stores a device credential in Android-backed secure storage. The phone
uses it to read your data and your guild's data from the server you selected, and
the app renews it from time to time. Discord handles browser sign-in. The fictional
sample guild needs no guild account.

Signed in, the app sends only what you ask it to do:

- your wishlist changes (item, priority and character);
- your raid answers (I'm in, Maybe or Can't come) and role;
- making one of your characters your main, or unlinking it;
- the text of a crafting search, used to answer it and not stored;
- craft requests: the item, quantity, an optional character and an optional note of
  up to 300 characters, which your guild can see;
- your map-sharing switch (turning it off deletes your stored positions);
- signing out, and **Delete my data**.

If the app breaks and you press **Send error report**, it sends the error text, a
short technical trace with links and file paths removed, the app version, platform
and screen name, without your name, sign-in or guild data. Nothing is sent
automatically.

Local reminders use the raid schedule already downloaded by your phone. If you
enable push alerts, your guild server associates an Expo push token, your alert
choices (raids, calls for help, open raid spots) and your language with your device
connection, and keeps raid details and delivery status so it can send reminders,
schedule changes and cancellations. A call-for-help alert shows the caller's
character name and zone. Expo and Firebase Cloud Messaging process the token and
notification text for Android delivery, and that text can appear on your lock screen.
Turn off push alerts in the app while connected to stop server delivery.
If you lose access to the phone, revoke the connection through your Guilded
account. Android notification settings also let you silence the app.

The app keeps the last public boards and news and your guild views on the phone so
they show offline. Signing out or **Delete my data** erases the saved guild views;
clearing the app's storage in Android erases everything it saved.

At each launch, builds configured for Expo Updates contact Expo to check for a
compatible app update. The request includes the app version, platform, update
channel and a random installation identifier that is not tied to your account.
In the app, **Me > Settings > Delete my data** deletes your account data; you can
also ask using the contact instructions below.

Optional weekly recap delivery stores your chosen schedule, timezone, quiet hours,
on/off preference and latest delivery receipt. It sends a private Discord message
only after you opt in with `/automation recap`; pause with `action:off`. Preferences
and the latest receipt remain with your guild member record until removed under
the existing deletion process. Pausing does not recall messages already delivered
to Discord. Your visible preferences are included in `/me/data` and its export.


The desktop companion uses the game files you select to provide synchronization.
WoW records can include character names and realms, guild and edition identifiers,
roster and profession details, raid participation, gear/readiness, dungeon runs,
loot and EP/GP activity. The data depends on the installed addon, selected mode
and your permissions. Supported exports go to the configured Guilded service;
returned standings are written into your selected addon folder.

Open-world PvP kills and deaths are sent with where they happened: the game's zone
(its map id) and your position on that zone's map, with the time. A death also
carries the zone's name and, when the game gives it, the killer's character name,
which only your guild's members see (gank log) and which is cleared after 7 days;
neither is on a public page. They appear as counts and dots by zone on the public PvP
leaderboard page of a guild that has chosen to publish its leaderboards, next to
your main character's class and level; a position can be approximate (the last one
the game allowed). Records are kept about five weeks and are removed by "Delete my
data". Guilds that do not publish show nothing.

GoldCandle guild prices: when the companion is signed in with Discord and GoldCandle is installed, it sends
your own recent GoldCandle auction scans (per item only the market value, the lowest listing, how many were
listed and the scan time, for your auction house and faction) and receives your guild's. Nothing names you,
your characters or your gold; each price is kept at most 14 days. `/gc market guild off` in game stops it.

Optional Path of Exile 2 tracking reads recognized events from your selected
Client.txt log and sends parsed map-visit records with your configured character
and league information. It keeps a local retry journal. The visit payload does
not include the entire log or its chat text. The GRM converter produces a local
archive from a backup you choose; private history is excluded unless you enable
it. Conversion does not itself upload the archive.

Discord sign-in provides your Discord ID, username and available display name
using Discord's identify permission. Guilded does not ask for your Discord
password. Guild membership and roles are checked for protected features.
Authentication cookies maintain website sessions; the current session lifetime
is up to 30 days. A `guilded_edition` cookie remembers the WoW version you last
viewed on the website (`forever`) for up to a year; it holds nothing else. Technical requests and error records may contain connection
metadata and the context needed to operate, troubleshoot and protect the service.

Optional Battle.net linking was removed on 7 November 2026 (Guilded supports WoW Forever
only, and Blizzard's profile API has no WoW Forever characters). Character selections confirmed
before then are kept privately, unused: Battle.net account ID/BattleTag, character and realm IDs,
names, region, edition, account main choice and verification time. They never published alts or
changed guild permissions. **Delete my data** removes them; retained backups follow their normal rules.

Guilds that do not use Guilded: since 2 December 2026 the public Race to 60 board and the guild directory also show the public
Blizzard Armory roster (first names, levels, classes) of WoW Forever guilds that Guilded players met in dungeons and duels, marked
"Armory". Nobody in those guilds is contacted and no account is made for them. Profile hides apply to these rows as well, and the Guilded
owner removes a guild that asks.

Character pictures: since 20 November 2026 members no longer upload pictures. Cards show the public WoW
Armory picture of your character (looked up by its character id or name) or, without one, your Discord
avatar. Pictures that members uploaded earlier are no longer shown or changed; they stay stored until they
are deleted, and **Delete my data** still removes them.

Duels outside your guild and records carried for others: when you duel a player who is not in a
Guilded server, the addon can hand the result to the companion of a player near you, which sends it
to Guilded, and your companion does the same for other players near you. A result holds both
players' names and realms, classes and levels, the time, how the duel ended and which side reported
it. Once the other player's own report confirms it, it appears on the public duel pages and
ladders, with both players' names. A carried result nobody confirms is deleted after about 60 days. Turn it off with `/guilded carry off` (or `/gdungeons carry off`);
an officer can turn it off for a whole guild. **Delete my data** removes what is linked to your account.

Companion connections have separate credentials and device names. Manage or
revoke them under your account's Connections page. Enabled Windows profiles keep
syncing in the background until paused or the companion exits. Pausing one profile
does not pause the others; quitting stops all profiles on that device.

If enabled, the website's static pages count visits with Cloudflare Web Analytics:
page views, referring sites, countries and page speed, with no cookies, no
fingerprinting and no cross-site tracking. Pages served by the bot (leaderboards,
recruitment, profiles, guild pages and the companion) never load it.

The website also counts, on Cloudflare, how many times each page is opened, bot
pages included, and each file downloaded: the page's address without what follows
"?", its language, the visitor's country, whether it looks like a search engine or
other robot, and the source tag of a link we shared. No IP address, cookie or
account is kept with it.

### Storage, recipients and security

Desktop profiles store selected paths, preferences and pairing credentials on
your computer. The Microsoft Store edition protects its configuration with
Windows-backed encryption in a separate Store profile folder. Other software
running as your Windows user may still access that user's data. Existing
standalone editions can store configuration as JSON; protect access to your
Windows account and do not share configuration files or pairing codes.

The configured Guilded server receives synchronized records. Project hosting uses
Oracle servers, including a PostgreSQL database the project runs itself (moved from
Aiven on 20 November 2026) with nightly backups, and Cloudflare delivery; providers
process the information needed to deliver their services. Independently hosted guilds
choose their own infrastructure. Discord handles sign-in and guild messages;
Microsoft handles Store installation and updates. External services have their
own privacy notices. Data may be processed outside your country.

Guild records are shown according to guild roles and feature permissions.
Profiles, badges, statistics and leaderboards are shared by default and there is
no switch to turn that off; private items such as pairing codes, application
messages and credentials are never shared. Content posted
to Discord or a public page can be copied by people with access. Guilded uses
authentication, access checks and HTTPS for its hosted service. Configure a
trusted HTTPS endpoint when using a separately hosted server.

### Choices, access and deletion

**Delete my data.** In your guild's Discord server, type `/character privacy action:delete` and press the confirm button
(the command shows what will be removed first; see also guildedwow.com/delete-my-data/). This removes your website account (profile, recruitment card,
Battle.net selection, devices and sign-ins), your guild characters and what hangs off them, and your
personal records (battleground reports, achievements, milestones, recap schedule, alerts, availability,
pairing and companion credentials, badge shelves). Your Discord ID and name on guild member rows are replaced
by "Deleted member"; points, loot and raid attendance stay in each guild's history under that name, because other
members' records depend on them. Backups and Discord messages already posted are not changed (see Retention).
If you left the server or only use the addon, ask through the support contact below.

Pause tracking, disable an optional game connection, or quit the companion to
stop its ongoing tracking. Removing locally saved app data leaves your game files
alone and does not automatically erase records already received by a server or
Discord. You can review available records through your Guilded account and guild
tools, subject to your role, and request access, correction or deletion through
the support contact below. We may need to verify the requester's identity and
scope without requesting passwords or government ID in a public channel.

The web availability feature ("Who's free?") is retired: no new posts are possible and nothing displays
them. Posts made before its retirement are still purged at their expiry by housekeeping and are removed by
Delete my data. Addon-observed local presence was never uploaded to that feature.

### Advertising and cookies

Some reading pages of guildedwow.com (the home page, the player articles, the command reference and some guides) and
the creator page kcaron.top may show advertising from Google AdSense. Ads never appear on the leaderboards, player
and guild pages, on download, companion, install, sign-in or account pages, in the addon or the companion. The Android phone app shows one banner from
version 0.8.0 (see "Phone app" below).

- **Non-personalised until you accept.** On these pages Google's ad script loads with the page and shows
  non-personalised ads (based on the page, not on you) until you choose. A banner asks you to **Accept** or
  **Decline**, with equal weight.
- **If you accept**, Google loads its ad script in personalised mode, which may set or read advertising cookies and
  similar identifiers in your browser, and Google receives your IP address and page address to select and measure ads.
- **If you decline**, or before you choose, ads stay non-personalised: Google receives your IP address and the page
  address to serve and measure them and may use cookies for frequency capping, fraud prevention and aggregate
  reporting, but not to personalise ads (since 11 December 2026; from 3 to 11 December nothing from Google loaded
  before an Accept). Google acts as its own controller for the ads it serves; see
  [Google's advertising policies](https://policies.google.com/technologies/ads).
- **Where the choice is kept:** only in your browser (local storage, key `guilded_ad_consent`). Guilded does not
  send it anywhere. Use **Cookie choices** at the bottom of a page to change your mind; withdrawing consent reloads
  the page with non-personalised ads only. You can also clear the site's data in your browser.
- **Supporters:** a supporter's Discord ID is kept with a supporter mark (and, for a payment, the payment service's
  reference, never card details). When a supporter signs in, the website sets a `__Host-guilded_noads` cookie that
  only says "show no ads"; signing out removes it. Deleting your data removes the mark. See [Remove ads](https://guildedwow.com/supporter/).
- **Ko-fi tips:** since 7 December 2026 a Ko-fi tip is a thank-you only and no longer removes ads. Ko-fi tells Guilded
  about each payment. The bot reads the Discord name or ID given to Ko-fi, and posts a thank-you notice only administrators
  can read, with the amount, the Ko-fi name, the message and the transaction number; nothing is stored. Your email address
  is not read or kept by Guilded.
- **Quebec Law 25 and PIPEDA:** personalised advertising is opt-in. The person responsible for the protection of
  personal information on guildedwow.com and kcaron.top is **Kevin Caron**; reach them through the private
  request route described under Contact below.

**Daily Dungeon Run (phone app, from version 0.10.0).** When you play your guild's daily run, the app sends the bot your hero, the run's move-and-pick log (the direction of your stick and the cards you chose, no location or device data) every 30 seconds and at the end, so the bot can replay it and score it. Your server's board and the weekly report then show your name (your main character's), score, time, kills and whether you beat the boss. From version 0.11.0, the three best finished runs of the day in your server are also replayed as "ghosts" on the phones of your guildmates who play that day, so their phones receive those runs' logs with the board (moves and card picks, your character's name and class; nothing else). The run is kept with your other guild records and removed by Delete my data. Practice runs and the sound setting stay on the phone and are never sent. If you play as one of your linked characters, the app reads your characters list (already shown in Me) to set your class and name on the screen; that choice is not sent.

**Phone app (Android, from version 0.8.0).** One Google AdMob banner appears at the bottom of the Stats and News tabs
and of the Guild tab once a guild is open, from the second time you open the app. There is none on the walkthrough,
sign-in or pairing, the Me tab (notifications, settings, this policy, Delete my data, Report a problem) or the Play tab.

- **Consent first.** Where the law asks for it (for example in the European Economic Area and the United Kingdom),
  Google's consent form appears before any ad is requested, and **Me > Settings > Ad privacy choices** lets you change
  your answer later.
- **Never personalised.** Players aged 13 to 15 use the app, and in many countries they are under the age of consent
  for personalised ads. The app cannot tell anyone's age, so from the update after 0.8.0 every ad request is tagged for
  users under the age of consent: Google then shows no personalised ads or remarketing, sends no request to third-party
  ad vendors and does not receive the advertising ID, whatever you answer in the consent form. (0.8.0 as first built
  asked for personalised ads only when you agreed to them in that form.) Ads are limited to content rated for teens (T)
  or lower.
- **What Google receives.** The Google Mobile Ads SDK sends Google your IP address (which can show your general area),
  how you interact with ads and technical diagnostics, to show and measure ads and prevent fraud. Google acts as its own controller for this; see
  [how Google uses information from apps that use its services](https://policies.google.com/technologies/partner-sites).
  You can reset or delete the advertising ID in Android's settings.
- **What Guilded does not do.** Guilded sends Google nothing about your account, guild or characters, and **Delete my
  data** does not delete what Google holds.
- **Remove ads (from version 0.12.0).** **Me > Settings > Remove ads** is a one-time Google Play purchase. Google Play
  handles the payment; the app only asks Google Play whether your Google account owns it, and keeps that answer on the
  phone so an offline start shows no ad. Nothing about the purchase is sent to Guilded.

### Retention

During normal operation, applied raw addon imports become eligible for cleanup
after 30 days, pending imports after 90 days and error reports after 90 days.
Older gear snapshots are cleaned after 45 days while retaining the latest one.
Availability is hidden immediately at expiry and purged within six hours by
housekeeping. Points, loot and raid records remain part of guild history until
removed through applicable administration or a reviewed request.

Do-not-invite list: a guild's officers may keep a private list of characters (and, if 
known, the linked Discord account) that the guild chose not to invite again, with a kind, a short
reason and optional evidence. It is visible to officers only (names, without the reason, in the officers'
addon), is never published, expires after one year unless an officer sets another term, and is deleted
30 days after it expires or is cleared. A listed person can appeal through Discord (`/character appeal`);
every add, clear and appeal decision is kept in the audit log without names. Delete my data removes
entries tied to your Discord account.

The automatic daily database backup retains the latest 14 copies; season backups
retain the latest 24. Separate deployment/recovery archives may be retained for
recovery and incident investigation. A live deletion does not immediately erase
every retained backup or Discord message. Contact support about the scope of a
request; restoration must account for applicable deletion requests. Self-hosted
operators can configure different retention.

### Contact

For privacy, access or deletion requests, contact Kevin Caron / Guilded through
the [Guilded support community](https://discord.gg/YjzFwtP64V). Ask for a private
conversation with the project maintainer and identify the relevant guild or
account. Do not post credentials, pairing codes, identity documents or private
guild exports in public channels. This notice will be updated when data practices
change.

## Français

**Tout est partagé.** À partir de Guilded 8.5, il n'y a aucun réglage de confidentialité ni de partage. Lorsque vous
installez Guilded et reliez vos personnages, tout ce qu'il enregistre à leur sujet est partagé par conception : vos
statistiques, niveaux, équipement et métiers, succès et badges, donjons et scores, résultats de champs de bataille,
résultats de duels, position sur la carte dans l'addon, la course au 60 et les classements, dans votre guilde et
sur les classements et profils publics de guilded.kcaron.top. N'installez pas et ne reliez pas Guilded si vous ne
le souhaitez pas. Les contrôles restants sont **Supprimer mes données** (ci-dessous) et **masquer mon profil**
(`/character privacy hide`) : masqués, vos personnages quittent les pages publiques et les donjons et duels publics vous
montrent comme « Joueur masqué » (les tableaux de votre propre serveur ne changent pas).

Une exception : la **carte de la guilde dans l'appli mobile** (décision du propriétaire, 6 novembre 2026). Votre
compagnon envoie où vos propres personnages ont été vus dehors pour la dernière fois (zone, point sur la carte et heure,
gardés 28 jours) et vos propres appels à l'aide (gardés 7 jours). Seuls les membres connectés de votre guilde les voient ;
ils ne sont jamais publics. C'est activé par défaut ; l'interrupteur **Partager ma position** de l'onglet Carte le coupe
et efface toutes vos positions gardées, et les officiers peuvent couper la carte pour le serveur
(`/officer roster map`). Supprimer mes données les efface aussi.

**Les éliminations et les morts du PvP mondial sont publiques** (décision du propriétaire, 14 novembre 2026). Pour chaque élimination et chaque mort
en monde ouvert, l'addon garde l'heure, la zone et votre position sur la carte (jamais la classe de l'ennemi), et le compagnon envoie
les plus récentes au bot lorsque celui-ci le gère. Depuis la 10.1, une mort garde aussi le nom du joueur qui vous a tué, quand le jeu le
donne ; ce nom n'est montré qu'aux membres connectés de votre guilde dans le journal des embuscades, jamais sur une page publique, et le bot
l'efface après 7 jours. Elles sont affichées par zone et par position sur les pages publiques des guildes qui
publient. Couper le module PvP mondial (`/guilded modules off worldpvp`) arrête leur enregistrement et efface celles qui sont gardées sur votre PC. Un point n'apparaît sur la carte publique qu'environ six heures après l'événement, arrondi à un carré d'environ 1 % de la zone, et seulement là où les points affichés viennent d'au moins trois membres. Le bot en garde cinq semaines au plus.

Le bilan hebdomadaire facultatif conserve votre horaire, fuseau, heures de silence,
choix actif/inactif et dernier résultat d'envoi. Un MP Discord est envoyé seulement
après votre accord avec `/automation recap`; `action:off` suspend les prochains.
Ces préférences restent liées à votre fiche membre jusqu'à leur suppression selon
la procédure existante. Une pause ne rappelle pas les messages déjà livrés.
Les préférences visibles figurent dans `/me/data` et son export.


Cette politique concerne Guilded Mobile pour Android, Guilded Companion, le site Guilded et le service hébergé
par le projet, exploité par Kevin Caron (Guilded). Une guilde utilisant son propre
serveur a son propre exploitant, à contacter pour son hébergement et sa conservation.

### Données utilisées et finalités

Sur Android, les classements publics et les nouvelles sont accessibles sans
connexion. Lorsque vous connectez une guilde, le téléphone conserve un identifiant
de connexion dans le stockage sécurisé d’Android. Il l’utilise pour consulter vos
données et celles de votre guilde sur le serveur choisi, et l’appli le renouvelle de
temps à autre. Discord gère la connexion dans le navigateur. La guilde fictive est
accessible sans compte de guilde.

Une fois connectée, l’appli n’envoie que ce que vous lui demandez de faire :

- vos modifications de liste de souhaits (objet, priorité et personnage) ;
- vos réponses aux raids (présent, peut-être ou absent) et votre rôle ;
- le choix d’un de vos personnages comme principal, ou sa dissociation ;
- le texte d’une recherche d’artisanat, qui sert à y répondre et n’est pas conservé ;
- les demandes d’artisanat : l’objet, la quantité, un personnage facultatif et une
  note facultative d’au plus 300 caractères, que votre guilde peut voir ;
- l’interrupteur de partage sur la carte (le couper efface vos positions gardées) ;
- la déconnexion et **Supprimer mes données**.

Si l’appli plante et que vous appuyez sur **Envoyer le rapport d’erreur**, elle
envoie le texte de l’erreur, une courte trace technique sans liens ni chemins de
fichiers, la version de l’appli, la plateforme et le nom de l’écran, sans votre nom,
votre connexion ni les données de guilde. Rien n’est envoyé automatiquement.

Les rappels locaux utilisent le calendrier déjà téléchargé sur le téléphone.
Si vous activez les alertes poussées, le serveur associe à votre connexion un jeton
Expo, vos choix d’alertes (raids, appels à l’aide, places de raid libérées) et votre
langue, et garde les renseignements sur les raids et le suivi des envois pour vous
envoyer les rappels, les changements et les annulations. Une alerte d’appel à l’aide
montre le nom du personnage qui appelle et sa zone. Expo et Firebase Cloud Messaging
traitent le jeton et le texte pour livrer les alertes Android, et ce texte peut
apparaître sur l’écran verrouillé. Désactivez les alertes poussées dans l’appli
lorsque vous avez une connexion. Si vous perdez le téléphone, révoquez la connexion
depuis votre compte Guilded. Les réglages Android permettent aussi de mettre les
notifications en sourdine.

L’appli garde sur le téléphone les derniers classements publics, les nouvelles et vos
vues de guilde pour les afficher hors ligne. La déconnexion ou **Supprimer mes
données** efface les vues de guilde enregistrées ; effacer le stockage de l’appli dans
Android efface tout ce qu’elle a enregistré.

À chaque lancement, les versions configurées pour Expo Updates contactent Expo pour
vérifier la disponibilité d’une mise à jour compatible. La requête inclut la version
de l’appli, la plateforme, le canal et un identifiant d’installation aléatoire qui
n’est pas lié à votre compte. Dans l’appli, **Moi > Réglages > Supprimer mes
données** efface les données de votre compte ; vous pouvez aussi le demander avec les
coordonnées ci-dessous.

Le compagnon utilise les fichiers de jeu sélectionnés pour la synchronisation.
Les données WoW peuvent comprendre les noms et royaumes des personnages, la guilde
et l'édition, l'effectif et les métiers, les présences en raid, l'équipement et la
préparation, les donjons, le butin et les activités EP/GP. Leur contenu dépend de
l'addon, du mode choisi et de vos permissions. Les exports pris en charge sont
envoyés au service configuré; les classements reçus sont écrits dans le dossier
d'addon sélectionné.

Les victimes et les morts en PvP de monde ouvert sont envoyées avec le lieu : la zone
du jeu (son identifiant de carte) et votre position sur la carte de la zone, avec
l'heure. Une mort porte aussi le nom de la zone et, quand le jeu le donne, le nom du
personnage qui vous a tué, que seuls les membres de votre guilde voient (journal des
embuscades) et qui est effacé après 7 jours ; ni l'un ni l'autre n'est sur une page
publique. Elles apparaissent en comptes et en
points par zone sur la page publique des classements PvP d'une guilde qui a choisi de
publier ses classements, avec la classe et le niveau de votre personnage principal;
une position peut être approximative (la dernière que le jeu a permise). Les
enregistrements sont conservés environ cinq semaines et supprimés par « Delete my
data ». Les guildes qui ne publient pas n'affichent rien.

Prix de guilde GoldCandle : quand le companion est connecté avec Discord et que GoldCandle est installé, il
envoie vos analyses récentes de l'hôtel des ventes faites par GoldCandle (par objet seulement la valeur du
marché, la vente la moins chère, la quantité en vente et l'heure de l'analyse, pour votre hôtel des ventes et
votre faction) et reçoit celles de votre guilde. Rien ne vous nomme, ni vos personnages ni votre or; chaque prix
est conservé au plus 14 jours. `/gc market guild off` en jeu l'arrête.

Le suivi Path of Exile 2 facultatif lit les événements reconnus de Client.txt et
transmet les visites de cartes analysées, avec le personnage et la ligue configurés.
Un journal local permet les nouvelles tentatives. Le contenu envoyé n'inclut ni
le journal complet ni ses conversations. La conversion GRM produit une archive
locale à partir du fichier choisi; l'historique privé est exclu sauf activation
explicite. Cette conversion ne téléverse pas elle-même l'archive.

La connexion Discord fournit l'identifiant, le nom d'utilisateur et le nom
d'affichage disponible, via la permission identify. Guilded ne demande pas votre
mot de passe Discord. Les accès et rôles de guilde sont vérifiés. Des témoins
d'authentification maintiennent les sessions web, actuellement jusqu'à 30 jours.
Un témoin `guilded_edition` retient la version de WoW consultée en dernier sur le site
(`forever`) pendant au plus un an; il ne contient rien d'autre.
Les requêtes techniques et erreurs peuvent contenir les métadonnées de connexion
et le contexte nécessaires au fonctionnement, au dépannage et à la protection.

La connexion Battle.net facultative a été retirée le 7 novembre 2026 (Guilded prend en charge
WoW Forever uniquement, et l'API de profils de Blizzard ne connaît pas les personnages WoW Forever).
Les sélections confirmées avant cette date sont conservées en privé, sans être utilisées :
l'identifiant Battle.net et le BattleTag, les noms et identifiants des personnages et royaumes, la
région, l'édition, le choix du principal du compte et la date de vérification. Elles n'ont jamais
publié les alts ni modifié les permissions de guilde. **Supprimer mes données** les efface; les
sauvegardes conservées suivent leurs règles habituelles.

Guildes qui n'utilisent pas Guilded : depuis le 2 décembre 2026, la course au niveau 60 publique et l'annuaire des guildes montrent
aussi la liste publique de l'Armurerie de Blizzard (prénoms, niveaux, classes) des guildes de WoW Forever que des joueurs de Guilded ont
croisées en donjon et en duel, marquée « Armurerie ». Personne dans ces guildes n'est contacté et aucun compte n'est créé pour eux. Les
profils masqués s'appliquent aussi à ces lignes, et le propriétaire de Guilded retire une guilde qui le demande.

Les images de personnage sont facultatives. Une image choisie pour un personnage dans Ma page
est réduite par votre navigateur; Guilded ne garde qu'une copie réencodée de 512 px et une
vignette, sans les métadonnées du fichier (appareil, lieu). Elle apparaît sur les cartes et
pages de ce personnage pour votre guilde seulement, ou aussi sur les pages publiques si vous
choisissez Public. Vous pouvez la changer ou la retirer en tout temps; les officiers peuvent la
retirer ou désactiver les images pour leur serveur. Les cartes déjà publiées dans Discord gardent
l'image avec laquelle elles ont été dessinées. **Supprimer mes données** efface vos images.

Duels hors de votre guilde et données relayées pour d'autres : quand vous affrontez un joueur qui
n'est pas dans un serveur Guilded, l'addon peut confier le résultat au companion d'un joueur proche,
qui l'envoie à Guilded, et votre companion fait de même pour les autres joueurs proches de vous. Un
résultat contient les noms et royaumes des deux joueurs, leurs classes et niveaux, l'heure, la façon
dont le duel s'est terminé et le camp qui l'a signalé. Une fois confirmé par le rapport de l'autre
joueur, il apparaît sur les pages et classements publics des duels, avec le nom des deux joueurs.
Un résultat relayé que personne ne confirme est supprimé après environ 60 jours.
Désactivez-le avec `/guilded carry off` (ou `/gdungeons carry off`); un officier peut le désactiver
pour toute la guilde. **Supprimer mes données** efface ce qui est lié à votre compte.

Chaque connexion compagnon possède son propre identifiant d'accès et nom d'appareil.
La page Connexions de votre compte permet de les gérer ou révoquer. Les profils
Windows activés continuent de synchroniser en arrière-plan jusqu'à leur mise en
pause ou la fermeture du compagnon. Mettre un profil en pause n'arrête pas les
autres; quitter le compagnon arrête tous les profils de cet appareil.

Si elle est activée, la mesure d'audience Cloudflare Web Analytics compte les
visites des pages statiques du site : pages vues, sites d'origine, pays et vitesse
des pages, sans témoin, sans empreinte numérique ni suivi entre sites. Les pages
servies par le bot (classements, recrutement, profils, pages de guilde et compagnon)
ne la chargent jamais.

Le site compte aussi, chez Cloudflare, combien de fois chaque page est ouverte,
pages du bot comprises, et chaque fichier téléchargé : l'adresse de la page sans ce
qui suit le « ? », sa langue, le pays du visiteur, s'il semble s'agir d'un moteur de
recherche ou d'un autre robot, et l'étiquette de provenance d'un lien que nous avons
partagé. Aucune adresse IP, aucun témoin ni aucun compte n'y est associé.

### Conservation locale, destinataires et sécurité

Les profils du compagnon conservent les chemins, préférences et identifiants
d'appairage sur votre PC. L'édition Microsoft Store chiffre sa configuration avec
la protection Windows dans un dossier distinct. Un autre logiciel exécuté sous
votre utilisateur Windows peut néanmoins accéder aux données de cet utilisateur.
Les éditions autonomes existantes peuvent conserver la configuration en JSON;
protégez votre compte Windows et ne partagez pas ces fichiers ni vos codes.

Le serveur Guilded configuré reçoit les données synchronisées. Le service du
projet utilise des serveurs Oracle, dont une base de données PostgreSQL que le projet
exploite lui-même (déplacée d’Aiven le 20 novembre 2026) avec des sauvegardes
quotidiennes, et Cloudflare; ces fournisseurs traitent
les données nécessaires à leurs services. Les guildes autonomes choisissent leurs
fournisseurs. Discord gère la connexion et les messages; Microsoft gère le Store
et ses mises à jour. Leurs politiques s'appliquent également. Le traitement peut
avoir lieu hors de votre pays.

La visibilité suit les rôles et permissions. Les profils, badges, statistiques et
classements sont partagés par défaut, sans réglage pour l'éviter; les éléments
privés (codes d'appairage, messages de candidature, identifiants) ne sont jamais
partagés. Les publications Discord ou publiques
peuvent être copiées par leurs lecteurs. Le service hébergé utilise HTTPS,
l'authentification et des contrôles d'accès. Pour un hébergement autonome,
configurez une adresse HTTPS de confiance.

### Choix, accès et suppression

**Supprimer mes données.** Dans le serveur Discord de votre guilde, tapez `/character privacy action:delete` et appuyez sur le bouton de
confirmation (la commande montre d'abord ce qui sera retiré; voir aussi guildedwow.com/delete-my-data/). Cela supprime votre compte du site (profil, fiche de
recrutement, sélection Battle.net, appareils et connexions), vos personnages de guilde et leurs dépendances, et vos
données personnelles (rapports JcJ, succès, jalons, bilans, alertes, disponibilité, identifiants d'appairage et du
compagnon, badges). Votre identifiant et votre nom Discord sur les fiches de membre sont remplacés par « Deleted
member »; les points, le butin et les présences de raid restent dans l'historique de chaque guilde sous ce nom, car
les dossiers des autres membres en dépendent. Les sauvegardes et les messages Discord déjà publiés ne sont pas
modifiés (voir Durées de conservation). Si vous avez quitté le serveur ou n'utilisez que l'addon, demandez-la au contact ci-dessous.

Suspendez le suivi, désactivez une connexion facultative ou quittez le compagnon
pour arrêter le suivi actif. Supprimer les données locales ne supprime ni vos
fichiers de jeu ni automatiquement les données déjà reçues par un serveur ou
Discord. Consultez vos données via les outils disponibles selon votre rôle, ou
demandez un accès, une correction ou une suppression au contact ci-dessous.
L'identité et le périmètre de la demande peuvent être vérifiés sans demander de
mot de passe ni de pièce d'identité dans un salon public.

La disponibilité web nécessite une annonce et un consentement explicites. Seuls
les membres actuels de la guilde et de l'édition choisies y accèdent. Vous pouvez
la retirer; elle expire au plus tard après une heure. La présence locale observée
par l'addon n'est pas téléversée vers cette fonction.

### Publicité et témoins

Certaines pages de lecture de guildedwow.com (l'accueil, les articles, la référence des commandes et certains guides) et
la page de créateur kcaron.top peuvent afficher de la publicité Google AdSense. Aucune publicité n'apparaît sur les
classements, les pages de joueurs et de guildes, ni sur les pages de téléchargement, du compagnon, d'installation, de
connexion ou de compte, ni dans l'addon ou le compagnon. L'application Android affiche une bannière à partir de la version 0.8.0 (voir « Application
mobile » plus bas).

- **Non personnalisées tant que vous n'acceptez pas.** Sur ces pages, le script publicitaire de Google se charge
  avec la page et affiche des publicités non personnalisées (choisies selon la page, pas selon vous) jusqu'à votre
  choix. Une bannière vous demande d'**Accepter** ou de **Refuser**, avec la même importance.
- **Si vous acceptez**, Google charge son script publicitaire en mode personnalisé, qui peut déposer ou lire des
  témoins (cookies) et identifiants publicitaires dans votre navigateur, et Google reçoit votre adresse IP et
  l'adresse de la page pour choisir et mesurer les publicités.
- **Si vous refusez**, ou avant votre choix, les publicités restent non personnalisées : Google reçoit votre adresse
  IP et l'adresse de la page pour les servir et les mesurer et peut utiliser des témoins pour limiter la répétition,
  prévenir la fraude et produire des statistiques globales, mais pas pour personnaliser les publicités (depuis le
  11 décembre 2026; du 3 au 11 décembre, rien de Google ne se chargeait avant un accord). Google agit à titre de
  responsable distinct pour les publicités qu'il sert; voyez les
  [règles publicitaires de Google](https://policies.google.com/technologies/ads).
- **Où le choix est conservé :** uniquement dans votre navigateur (stockage local, clé `guilded_ad_consent`).
  Guilded ne l'envoie nulle part. Utilisez **Choix de témoins** au bas d'une page pour changer d'avis; le retrait du
  consentement recharge la page avec des publicités non personnalisées seulement. Vous pouvez aussi effacer les données du site dans votre
  navigateur.
- **Soutien :** l'identifiant Discord d'une personne qui soutient Guilded est gardé avec une marque de soutien (et,
  pour un paiement, la référence du service de paiement, jamais de données de carte). À la connexion, le site place un
  témoin `__Host-guilded_noads` qui dit seulement « aucune publicité »; la déconnexion le retire. Supprimer vos données
  retire la marque. Voyez [Retirer les publicités](https://guildedwow.com/fr/supporter/).
- **Pourboires Ko-fi :** depuis le 7 décembre 2026, un pourboire Ko-fi est un simple merci et ne retire plus les
  publicités. Ko-fi signale chaque paiement à Guilded. Le robot lit le nom ou l'identifiant Discord donné à Ko-fi, et
  publie un avis de remerciement que seuls les administrateurs peuvent lire, avec le montant, le nom Ko-fi, le message et
  le numéro de transaction; rien n'est conservé. Guilded ne lit ni ne conserve votre adresse courriel.
- **Loi 25 du Québec et LPRPDE :** la publicité personnalisée repose sur votre consentement. La personne responsable
  de la protection des renseignements personnels sur guildedwow.com et kcaron.top est **Kevin Caron**; joignez-la par
  la voie de demande privée décrite sous Contact ci-dessous.

**Donjon du jour (appli mobile, à partir de la version 0.10.0).** Quand vous jouez le donjon du jour de votre guilde, l'appli envoie au bot votre héros et le journal de la partie (la direction de votre joystick et les cartes choisies, sans position ni donnée de l'appareil) toutes les 30 secondes et à la fin, pour que le bot la rejoue et la note. Le classement de votre serveur et le rapport de la semaine montrent ensuite votre nom (celui de votre personnage principal), votre score, votre temps, vos victimes et si vous avez vaincu le boss. La partie est gardée avec vos autres données de guilde et effacée par Supprimer mes données. Les parties d'entraînement et le réglage du son restent sur le téléphone et ne sont jamais envoyés.

**Application mobile (Android, à partir de la version 0.8.0).** Une bannière Google AdMob paraît au bas des onglets
Stats et Nouvelles, et de l'onglet Guilde quand une guilde est ouverte, à partir de la deuxième ouverture de l'appli.
Aucune sur la visite guidée, la connexion ou le jumelage, l'onglet Moi (notifications, réglages, cette politique, Supprimer mes
données, Signaler un problème) ni l'onglet Jouer.

- **Le consentement d'abord.** Là où la loi l'exige (par exemple dans l'Espace économique européen et au Royaume-Uni),
  le formulaire de consentement de Google paraît avant toute demande de publicité, et **Moi > Réglages > Choix de
  confidentialité des pubs** permet de changer votre réponse plus tard.
- **Jamais personnalisée.** Des joueurs de 13 à 15 ans utilisent l'appli et, dans plusieurs pays, ils n'ont pas l'âge
  du consentement pour la publicité personnalisée. L'appli ne peut pas connaître l'âge de chacun : depuis la mise à jour
  qui suit la 0.8.0, chaque demande de publicité est marquée pour les utilisateurs sous l'âge du consentement. Google
  n'affiche alors ni publicité personnalisée ni remarketing, n'envoie aucune demande à des régies tierces et ne reçoit
  pas l'identifiant publicitaire, quelle que soit votre réponse au formulaire de consentement. (La 0.8.0 telle que
  compilée au départ demandait des publicités personnalisées seulement si vous les aviez acceptées dans ce formulaire.)
  Le contenu est limité à la cote adolescents (T) ou moins.
- **Ce que Google reçoit.** Le SDK Google Mobile Ads envoie à Google votre adresse IP (qui peut révéler votre région),
  vos interactions avec les publicités et des diagnostics techniques, pour afficher et mesurer les publicités et
  prévenir la fraude. Google agit à titre de responsable
  distinct; voyez [comment Google utilise les données des applis qui utilisent ses services](https://policies.google.com/technologies/partner-sites?hl=fr).
  Vous pouvez réinitialiser ou supprimer l'identifiant publicitaire dans les réglages d'Android.
- **Ce que Guilded ne fait pas.** Guilded n'envoie à Google rien sur votre compte, votre guilde ou vos personnages, et
  **Supprimer mes données** n'efface pas ce que Google détient.
- **Retirer les publicités (à partir de la version 0.12.0).** **Moi > Réglages > Retirer les publicités** est un achat
  unique sur Google Play. Google Play s'occupe du paiement; l'appli demande seulement à Google Play si votre compte Google
  le possède, et garde cette réponse sur le téléphone pour qu'un démarrage hors ligne n'affiche aucune publicité. Rien de
  l'achat n'est envoyé à Guilded.

### Durées de conservation

En fonctionnement normal, les exports bruts appliqués sont nettoyables après
30 jours, les imports en attente et rapports d'erreur après 90 jours. Les anciens
relevés d'équipement sont nettoyés après 45 jours en conservant le plus récent.
La disponibilité est masquée à expiration, puis purgée dans les six heures par
le nettoyage. Les points, butins et raids restent dans l'historique jusqu'à leur
suppression par l'administration applicable ou après examen d'une demande.

Liste ne pas inviter : les officiers d'une guilde peuvent garder une liste privée de personnages (et, si
connu, du compte Discord lié) que la guilde a choisi de ne plus inviter, avec un type, une courte
raison et des preuves facultatives. Elle n'est visible que des officiers (les noms, sans la raison, dans
l'addon des officiers), n'est jamais publiée, expire après un an sauf autre durée choisie par un officier,
et est supprimée 30 jours après son expiration ou son retrait. Une personne inscrite peut faire appel par Discord
(`/character appeal`); chaque ajout, retrait et décision d'appel est consigné au journal d'audit sans noms.
« Supprimer mes données » retire les entrées liées à votre compte Discord.

La sauvegarde quotidienne conserve les 14 dernières copies; les sauvegardes de
saison, les 24 dernières. Des archives de déploiement/récupération peuvent être
conservées pour la récupération et l'analyse d'incidents. Une suppression active
n'efface pas immédiatement toutes les sauvegardes ni les messages Discord.
Contactez le soutien pour préciser votre demande; une restauration doit tenir
compte des demandes de suppression applicables. L'hébergement autonome peut
prévoir d'autres durées.

### Contact

Contactez Kevin Caron / Guilded via la [communauté de soutien](https://discord.gg/YjzFwtP64V)
et demandez un échange privé avec le responsable du projet. Indiquez la guilde
ou le compte concerné. Ne publiez pas de mot de passe, code d'appairage, pièce
d'identité ou export privé dans les salons publics. Cette politique sera mise
à jour lorsque les pratiques changent.
