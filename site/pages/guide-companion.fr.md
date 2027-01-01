<p class="eyebrow">JOUEURS · ENVIRON 5 MINUTES</p>

# Le compagnon Windows

Le compagnon est une petite application Windows qui **synchronise** pour vous : il prend ce que l’addon a enregistré sur votre PC et
l’envoie au Discord de votre guilde et à ce site. WoW n’enregistre ces données que si vous tapez `/reload` ou vous déconnectez :
c’est donc à ce moment qu’une synchronisation se fait.

Il est facultatif : l’addon fonctionne seul, et vos donjons et vos duels peuvent arriver aux
classements par le compagnon d’un autre joueur. C’est la façon la plus rapide de lier vos personnages
à Discord (sans lui, envoyez au bot Guilded le nom complet de votre personnage en message privé), et
il n’y a aucun bouton à presser. Il est gratuit, pour Windows 10 et 11.

## L’installer

1. [Téléchargez-le](/download/?lang=fr#companion), ou prenez-le dans le Microsoft Store, où il porte le
   nom **Guild Sync Companion**.
2. Lancez le fichier. Si Windows dit qu’il a protégé votre PC, choisissez **Informations
   complémentaires → Exécuter quand même** (l’installateur du site n’est pas signé).
3. Laissez-le ouvert. Il démarre avec Windows et reste près de l’horloge. Il trouve World of Warcraft,
   installe ou met à jour l’addon Guilded et choisit le serveur Discord de votre guilde d’après votre
   guilde en jeu.
4. Dans WoW, tapez `/reload` (ou déconnectez-vous). La ligne **Dernière synchronisation** devient verte
   avec l’heure.

## Ce que montre la fenêtre

| Ligne ou bouton | Ce que ça veut dire |
| --- | --- |
| **World of Warcraft** | Le dossier du jeu utilisé. Introuvable ? Appuyez sur **Choisir le dossier** et prenez le dossier World of Warcraft qui contient `_forever_`. |
| **Addon Guilded** | L’addon est installé et à jour. |
| **Dernière synchronisation** | Le dernier envoi de vos données. **Synchroniser maintenant** les envoie tout de suite. |
| **Synchronisé en tant que** | Votre nom Discord après la connexion. **Se connecter avec Discord** est facultatif : il confirme vos personnages et ouvre les messages Discord. |
| **Avancé** | **Réparer**, **Réinstaller l’addon**, **Comptes WoW**, **Tous les problèmes**, **Activité** et **Copier le rapport d’assistance**. |

## Ce qu’il fait tout seul

Rien à appuyer. Il :

- **envoie**, après chaque `/reload` ou déconnexion, vos personnages, vos donjons, vos duels, le JcJ sauvage, vos exploits, les présences
  de raid et les événements du calendrier de guilde au Discord de votre guilde et au site.
- **ramène** le classement de votre guilde dans le jeu (une fois connecté avec Discord).
- **garde les addons à jour**, Guilded et Guilded Dungeons, quand WoW est fermé.
- **avec GoldCandle**, télécharge les derniers prix de l’hôtel des ventes environ toutes les
  30 minutes, pour que GoldCandle affiche un prix avant votre premier scan.

## Mises à jour

Le compagnon se met à jour tout seul : une nouvelle version s’installe quand vous le quittez ou le
redémarrez, ou tout de suite avec **Mettre à jour**. La version du Microsoft Store est mise à jour par
le Store.

## Plusieurs comptes WoW sur un même PC

À la première installation, le compagnon demande quel compte est le vôtre ; avec un seul, il ne demande rien.

Quand Guilded a enregistré des données sur un autre compte, le compagnon le trouve et montre ses
personnages. Rien n’en est envoyé tant que vous n’appuyez pas sur **Ajouter**. Si quelqu’un d’autre y joue,
appuyez sur **Pas à moi**. À partir de deux comptes, la ligne **Comptes WoW** montre qui se synchronise, et
**Voir les comptes** ouvre la liste pour en ajouter un ou en arrêter un. Un compte sans données Guilded y
est aussi : connectez-vous dessus et tapez `/reload` une fois.

## Ensuite

- [Lier votre personnage](/guide/link-character/?lang=fr)
- [Les mots de Guilded](/guide/words/?lang=fr)
- [Dépannage](/guide/troubleshooting/?lang=fr) · [Installer l’addon à la main](/guide/install/?lang=fr)
