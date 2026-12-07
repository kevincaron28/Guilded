# Participation Discord

Guilded ajoute des récompenses plafonnées dans une **saison communautaire Discord**.
Elles utilisent le portefeuille et le classement `/community` existants; aucun EP/GP,
point de donjon, protocole de compagnon ou SavedVariables n'est modifié. Guide mis à jour pour 8.0.

## Activer sur les salons choisis

**Par défaut, les messages de tous les salons accessibles au bot comptent** : salons
textuels, annonces, clavardage des vocaux/scènes et fils, y compris les publications
des forums et médias. Les fils privés exigent un accès existant (adhésion ou
modération); le bot ne les rejoint pas automatiquement. Les MP, bots, webhooks et
messages système sont exclus. Le temps vocal compte séparément, hors salon AFK.
`all-text:false` ou `all-voice:false` dans `/setup participation settings` revient à une
liste de salons choisis. Les listes de messages visent des identifiants exacts;
choisir un salon parent n'inscrit pas automatiquement ses futurs fils.

Depuis `/setup start`, « Créer ceux qui manquent » (étape 2) et « Configurer la communauté »
(liste de vérification) font tout ceci automatiquement sur un nouveau serveur : catégorie
Communauté, salons activités / leaderboard / chat, première saison Discord et participation
activée avec les règles par défaut (messages de tous les salons accessibles et vocaux hors AFK).
`/setup participation settings season:SAISON all-voice:true` compte tous les vocaux (sauf AFK), y compris
les vocaux temporaires des groupes; `all-voice:false` revient à la liste de salons choisis.
Une saison existante et des réglages déjà choisis ne sont jamais écrasés. Les commandes
ci-dessous servent à ajuster ou à configurer à la main.

Un officier crée une saison Discord dans un salon communautaire accessible au bot :

```text
/organize start-season name:Participation octobre game:DISCORD
/setup participation settings season:SAISON channel:#discussion enabled:true
/setup participation settings season:SAISON channel:Vocal
/setup participation channels season:SAISON
/participation status season:SAISON
```

Utiliser l'identifiant renvoyé à la place de `SAISON`. En mode liste restreinte,
ajouter les salons ou fils un à la fois. La sélection d'un salon vocal règle le
suivi du temps vocal; `all-text:true` inclut aussi son clavardage dans les messages.
Le suivi exige une saison Discord active, les gains activés et au moins un salon
choisi ou un mode tous-salons actif.
`enabled:false` suspend les gains. `channel:... remove:true` retire un salon.
`settings` sans autre option affiche les règles. Maximum 20 salons de chaque type.

`/setup participation channels` donne aux officiers un rapport privé paginé des salons
admissibles, exclus, en pause ou inaccessibles au bot. Il n'affiche que les salons
visibles par l'officier. Les parents de forum/média sont indiqués comme publications;
les fils accessibles sont couverts par le mode tous-salons sans être énumérés.
`page:2` affiche les 20 salons suivants. Aucun réglage ni aucune permission n'est
modifié par ce rapport. « Admissible » ne garantit pas un point par message : délai
de cinq minutes, plafonds, ancienneté, audience et filtres continuent de s'appliquer.

## Règles par défaut

### Profil vocal de deux heures (9 octobre 2026)

Recette de configuration historique du 9 octobre : le taux configurable est livré.
Vérifier les réglages de la saison avant de l'appliquer; ceci ne décrit pas
automatiquement la configuration de chaque serveur.

Le taux est maintenant configurable avec `voice-points` (1 à 4 points par
tranche de 15 minutes). Le profil demandé par le propriétaire est
`voice-minutes:120 voice-points:4` : **32 points en deux heures par jour**.
Les saisons sans taux explicite conservent 2 points par tranche et leur plafond
existant. Déployer le bot et réenregistrer les commandes avant d'appliquer :

```text
/setup participation settings season:SAISON voice-minutes:120 voice-points:4
```

Le nouveau taux s'applique uniquement aux tranches nouvellement terminées. Les
points déjà attribués et le temps consommé aujourd'hui restent inchangés; le
jour du changement peut donc rapporter moins de 32 points. Aucun rattrapage ni
retrait rétroactif. Le statut et les réglages affichent le taux sélectionné.
La rotation mensuelle reprend ces réglages. Le rééquilibrage associé est décrit dans `COMMUNITY_REWARDS_HANDOFF.md`.

| Source | Points | Protection |
| --- | --- | --- |
| Messages | 1 toutes les 5 minutes, maximum 10/jour | Délai partagé entre salons et au changement de jour; bots, webhooks et messages système exclus. |
| Vocal | 2 par tranche de 15 minutes, maximum 240 minutes/jour et **16 points/jour** (plafond fixe depuis le 7 décembre 2026, quel que soit le taux) | Deux humains admissibles dans le même vocal; aucun temps AFK, assourdi, seul ou hors des salons choisis. Les personnes muettes peuvent écouter et comptent. |
| Réactions reçues | 1 par personne distincte, maximum 3/message et 6/jour | Tous les emojis par défaut (les officiers peuvent choisir une liste); aucun bot ou auto-réaction. Maximum 2 points du même donneur au même destinataire/jour. Plusieurs emojis ou retraits/ajouts ne récompensent pas à nouveau. |
| Entraide validée | 15 par contribution, maximum 45/semaine | Nomination expliquée, validation par un officier qui n'est ni auteur ni bénéficiaire de la nomination. |
| Soirées et défis | 25 par soirée et 30 par défi par défaut; montant ajustable par l'organisateur, au plus 50 par soirée, 60 par défi et 20 par quiz (7 décembre 2026) | Réutilise la présence confirmée et la revue de preuves `/community`; une inscription seule ne donne aucun point. |

Les limites journalières suivent le fuseau du serveur (America/Toronto par défaut),
et la semaine commence le lundi. Comptes Discord âgés d'au moins 7 jours et présence
sur le serveur depuis au moins 3 jours par défaut; rôle de saison et accès aux salons
requis. Les officiers peuvent changer `member-days`, les plafonds `messages` et
`reactions`, `voice-minutes` (jamais au-delà de 240), les `emojis` positifs séparés
par virgules et `weekly-goal`. Mettre un plafond à zéro désactive cette source.
Les nouvelles règles ne réinitialisent pas les compteurs déjà consommés.

Une réaction compte sur un message datant de moins de 48 heures (dès la publication, depuis le 16 novembre 2026),
lorsqu'elle est ajoutée. Les réactions aux anciens messages ne
sont pas rattrapées plus tard. Une récompense acquise reste acquise si la réaction
est ensuite retirée; la réajouter ne donne rien. Les échanges suspects restent
révisables par les officiers. Les comptes alternatifs anciens et la présence réelle
derrière un ordinateur ne sont pas vérifiables automatiquement.

Sans `MESSAGE_CONTENT_INTENT`, les messages sont comptés avec délai et plafond,
mais leur longueur et les doublons de texte sont invisibles. Avec cet accès optionnel,
Guilded ignore les commandes préfixées, les textes très courts/répétitifs, les messages
constitués uniquement de liens/mentions et les doublons normalisés déjà récompensés
ce jour-là. Seules des empreintes SHA-256 sont conservées, pas le texte. Ce filtre
ne juge pas la qualité d'une réponse. Activer le commutateur du Developer Portal
**avant** de définir `MESSAGE_CONTENT_INTENT=true`; aucun nouvel intent privilégié
n'est rendu obligatoire.

## Entraide, reconnaissance et corrections

```text
/participation nominate season:SAISON player:@membre reason:A aidé un nouveau joueur
/setup participation claims season:SAISON
/setup participation review season:SAISON id:NOMINATION decision:APPROVE reason:Vérifié
/participation history season:SAISON
/participation history season:SAISON player:@membre
/setup participation reverse season:SAISON id:GAIN reason:Récompense incorrecte
```

Maximum 3 nominations par auteur/semaine et une nomination par auteur/destinataire/
semaine, même après refus. `claims`, `review`, `settings`, `reverse` et l'historique
d'autrui sont réservés aux officiers. Nominations et motifs sont affichés en privé.
`REJECT` refuse une nomination sans points. Les refus et corrections restent possibles
quand les gains sont en pause. L'auteur et le bénéficiaire ne peuvent pas valider la
nomination, même s'ils sont officiers. Une correction ajoute une
écriture inverse, préserve le gain initial et ne libère pas les plafonds. Un solde
négatif après des dépenses bloque les achats suivants, comme les défis existants.

`status` montre les plafonds du jour, le temps vocal, un badge de palier à 50/150/300
points de saison, les membres ayant le plus de points d'entraide cette semaine et
un objectif collectif de 10 participants distincts/semaine. Toutes les sources de
points communautaires comptent pour les paliers et l'objectif; les annulations sont
déduites. Ces badges sont affichés dans le statut et ne donnent aucun rôle ou droit.
Les défis coopératifs, quiz, loteries à points et soirées réutilisent `/community`.

Créer une saison chaque mois permet un nouveau départ. Fermer ses activités et
traiter les nominations/preuves en attente avant `/organize end-season`; les scores
finaux restent figés et consultables. Le passage mensuel se fait par un organisateur,
après revue, et chaque nouvelle saison doit sélectionner ses propres salons.

## Intégrité et livraison

Les compteurs, fractions de tranches vocales, références de récompenses et nominations
sont persistants. Un verrou PostgreSQL partagé avec `/community` sérialise gains,
dépenses, corrections et archives. Les suppressions de messages reçues du Discord
inversent leurs gains et ceux de leurs réactions une fois; une référence de suppression
empêche un gestionnaire retardé de donner des points après la suppression. Les messages
supprimés pendant une panne du bot ne peuvent pas tous être détectés; utiliser la
correction d'officier lorsque nécessaire. Une saison archivée est immuable.

Le vocal est mesuré par les états de connexion, sans rejoindre un vocal ni enregistrer
l'audio. Un checkpoint toutes les 30 secondes et à chaque changement de vocal/membre
crédite le dernier intervalle admissible; l'éligibilité est recalculée pour tous les
participants concernés. Une panne, reconnexion, changement de configuration ou pause
de plus de 90 secondes redémarre une observation sans créditer le temps non observé.
Les fractions déjà enregistrées et plafonds du jour survivent aux redémarrages.

Migration additive `20261030090000_community_participation` : configuration, compteurs
quotidiens, nominations et références de suppression. Les sauvegardes génériques
incluent ces tables; elles suivent la cascade de suppression d'une guilde/saison.
Les intents non privilégiés GuildMessages, GuildVoiceStates et GuildMessageReactions
sont demandés; Message Content reste optionnel. Aucune nouvelle dépendance.

Vérifier les quatre commandes obligatoires d'AGENTS.md. Le contrôle PostgreSQL existant
inclut `scripts/verify-participation-postgres.ts` : concurrence, doublons, limite de
240 minutes, nominations/annulations, suppression avant/après gain, rollback, isolation
et restauration. PostgreSQL/Windows CI et le processus de sauvegarde/déploiement de
`V5_0_RELEASE_HANDOFF.md` restent requis. Ne jamais lancer un deuxième bot.

Essais Discord réels avant activation : deux humains en vocal, un départ, changement
de salon, assourdissement, AFK, personne muette, bot et membre seul; redémarrage et
reconnexion; messages rapprochés/doublons, réaction personnelle/multiple, retrait/
réajout, suppression; nomination/refus/validation/correction et membre sans rôle;
contrôle des totaux dans `/community wallet` et archive après traitement des demandes.
