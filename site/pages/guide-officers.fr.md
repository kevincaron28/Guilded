<p class="eyebrow">OFFICIERS · ENVIRON 15 MINUTES</p>

# Officiers : gérez votre guilde sans tableur

Guilded réunit l’EP/GP, les règles de butin, les cores de raid, les inscriptions et la page publique
de votre guilde dans une seule boîte à outils gratuite. Commencez en jeu avec l’addon seul, et
ajoutez le [bot Discord](/guide/discord-bot/?lang=fr) quand votre guilde veut les inscriptions, les
classements et les sondages dans son serveur.

<p class="actions"><a class="button" href="https://discord.com/oauth2/authorize?client_id=1552633893587394590&amp;scope=bot+applications.commands&amp;integration_type=0&amp;permissions=2270826941508694">Ajouter Guilded à votre Discord ↗</a><a class="text-link" href="/download/?lang=fr">Addon seulement ? Téléchargez-le →</a></p>

## Deux façons de l’utiliser

| Addon seulement | Addon + bot Discord |
| --- | --- |
| EP/GP, butin, présences, recettes et donjons, partagés avec la guilde en jeu | Tout ce qui est en jeu, plus les inscriptions de raid, les classements et les sondages dans Discord |
| Rien à configurer hors de WoW | Les membres se connectent une fois avec le compagnon Windows |
| [Installer l’addon](/guide/install/?lang=fr) | Ajoutez le bot avec le bouton ci-dessus, puis suivez les étapes ci-dessous |

## Lite tout de suite, Guilded complet après approbation

Ajouter le bot donne au moins **Guilded Lite** à votre serveur immédiatement et demande tout seul l’accès
complet. Aucun formulaire à remplir.

| Fonctionne tout de suite (Lite) | Se débloque après approbation |
| --- | --- |
| `/setup start` : langue, rôles et salons | Synchro de l’addon et du compagnon, `/character link` |
| `/help`, `/mod faq`, `/report bug` | EP/GP, butin, cores de raid, saisons, présences |
| `/dungeon group` et inscriptions `/raid` de base | Classements des donjons et page publique de la guilde |
| | Rapports hebdomadaires, rappels, sondages et activités |

**Combien de temps faut-il pour l’approbation ?** Quand l’approbation automatique est active et
qu’il reste de la place, votre serveur a tout Guilded dès l’ajout du bot, ou après quelques jours
d’utilisation normale. Sinon, il reste en Lite jusqu’à ce que KCaron l’approuve à la main. Le message
d’accueil du bot indique si vous êtes en Lite, et le propriétaire du serveur reçoit un message privé une
fois l’approbation donnée. L’hébergement est limité : l’approbation n’est donc pas garantie.
Guilded est gratuit : un soutien facultatif n’achète jamais l’approbation ni la priorité.
Détails : [guide du bot hébergé](/docs/HOSTED_PILOT.html#fr).

## Configurer votre guilde en cinq étapes

1. **Ajoutez le bot** avec le bouton ci-dessus. Il faut la permission « Gérer le serveur ». Sautez
   cette étape si votre guilde ne veut que l’addon.
2. **Lancez `/setup start`** dans Discord. Choisissez le français ou l’anglais, votre fuseau horaire,
   les rôles et les salons voulus. `/setup start status:true` montre ce qui manque encore. Placez le
   rôle de Guilded au-dessus des rôles qu’il doit attribuer.
3. **Demandez aux membres d’[installer l’addon](/guide/install/?lang=fr).** Partagez
   [guildedwow.com/guide/start](/guide/start/?lang=fr) : la page guide les joueurs pour l’addon et le
   compagnon.
4. **Après l’approbation, lancez le [compagnon](/guide/companion/?lang=fr)** sur le PC d’au moins un
   officier. Les membres qui n’ont que l’addon rejoignent Discord par la synchronisation d’un
   officier. Ceux qui veulent lier leurs propres personnages l’installent aussi et choisissent
   *Se connecter avec Discord*.
5. **Rendez la guilde publique quand vous êtes prêts.** Créez la page de votre guilde avec
   `/mod page create`, puis `/mod page publish`. Ouvrez le recrutement avec `/mod recruit set`.
   Publiez vos donjons avec `/mod leaderboard`. Partagez une place de raid d’un soir avec
   `/raid pug share`.

**Comment savoir que ça marche :** `/setup start status:true` ne montre plus rien de manquant, et
après qu’un membre a tapé `/reload` en jeu, son personnage apparaît dans Discord et sur la page de
votre guilde.

## Cores de raid et prix du butin

Créez un core de raid et ses prix en GP avec `/core setup`, `/core edit` et `/core items`. Le
[guide EP/GP et butin](/guide/epgp/?lang=fr) explique les règles, et le
[guide de la soirée de raid](/guide/raid-night/?lang=fr) décrit une soirée complète, des inscriptions
au butin.

Dans le compagnon Windows, **Prix de raid** permet aux officiers de consulter les prix modifiables
par emplacement et d’activer le préréglage de décembre pour un core. Les réserves existantes
conservent leurs règles tant qu’un officier ne les modifie pas. **Classements** affiche la priorité
de raid et les scores de donjon. Utilisez l’addon et le compagnon actuels pour le flux de prix en jeu.

## Les outils de tous les jours

| Tâche | Commande |
| --- | --- |
| Planifier un raid | `/lead create` · [Guide de la soirée de raid](/guide/raid-night/?lang=fr) |
| Lier le personnage d’un membre | `/officer character link` · `/officer character unclaimed` |
| Demandes d’invitation et rangs | `/mod invites list` · `/mod rankroles set` · `/officer promotion rule` |
| Réviser les données de l’addon | `/setup import held` · `/setup import apply` |
| Demandes à la banque de guilde | `/officer bank list` · `/officer bank handle` |
| Sondages et activités | `/organize poll create` · `/organize quiz` |

Les membres ne voient pas `/officer`, `/lead`, `/organize`, `/mod`, `/setup` ni `/config`. Un officier
sans « Gérer le serveur » non plus : autorisez le rôle d’officier sur ces commandes dans Paramètres du
serveur → Intégrations → Guilded.

## Vous utilisez déjà Raid-Helper ?

Gardez-le. Les deux bots peuvent partager un serveur. L’EP/GP, le butin et les classements de
Guilded viennent de l’addon en jeu, quel que soit l’outil d’inscription de votre guilde.

## Questions

- **Est-ce vraiment gratuit ?** Oui, pour un usage non commercial. Le soutien aide l’hébergement et
  n’est jamais requis.
- **Pouvons-nous héberger notre propre bot ?** Oui : [Héberger votre bot](/guide/self-host/?lang=fr).
- **Où trouver de l’aide ?** Lisez le [dépannage](/guide/troubleshooting/?lang=fr), demandez sur
  [notre Discord](https://discord.gg/YjzFwtP64V) ou utilisez `/report bug` dans votre serveur.

[Toutes les commandes](/reference/?lang=fr) · [Notes pour le propriétaire](/docs/GUILD_OWNER_SETUP.html)
