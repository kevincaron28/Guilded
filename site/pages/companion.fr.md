<section class="community-hero companion-hero" aria-labelledby="companion-title">
<p class="eyebrow">COMPAGNON · WINDOWS</p>
<h1 id="companion-title">Obtenir le compagnon <em>Guilded.</em></h1>
<p>Une petite application Windows gratuite qui envoie les données enregistrées de votre addon à Discord et au site, et, une fois connecté avec Discord, rapporte les classements dans le jeu.</p>
<div class="actions"><a class="button" href="https://apps.microsoft.com/detail/9N680XX3QFL9">Microsoft Store (recommandé) <span aria-hidden="true">↗</span></a><a class="button secondary" href="{{COMPANION_DIRECT_URL}}">Télécharger pour Windows <span aria-hidden="true">↓</span></a></div>
<p class="micro">Gratuit · Windows 10 et 11 · le Store d’abord : il y est affiché sous le nom <strong>Guild Sync Companion</strong> · téléchargement direct d’environ 120 Mo · se met à jour tout seul</p>
<p class="micro">Le Store reçoit chaque nouvelle version quelques jours après ce site (Microsoft l’examine d’abord). Pour avoir la plus récente tout de suite, utilisez <strong>Télécharger pour Windows</strong> : lancez-le par-dessus votre copie du Store, sans désinstaller, et il garde vos réglages et votre liaison Discord.</p>
</section>

<h2 id="android">Application Android</h2>

{{PLAY_BADGE}}

L’application mobile gratuite de Guilded : consultez le roster de raid de votre guilde, les réserves, la liste de souhaits de butin et les classements, et recevez des rappels de raid. Installez-la à partir de Google Play, ouvrez **Guilded** et connectez-vous avec Discord. Sur iPhone, ouvrez [guildedwow.com/webapp/](/webapp/) dans Safari, touchez **Partager**, puis **Sur l’écran d’accueil**. L’application web pour iPhone offre tout, sauf les notifications.

Si vous avez installé une ancienne application Guilded à partir de ce site, **désinstallez-la d’abord**, puis installez-la à partir de Google Play.

## En ai-je besoin ?

- **Addon seulement :** non. L’addon fonctionne seul en jeu, et votre guilde partage EP/GP, butin et classements en jeu sans le compagnon.
- **Classements et page de joueur :** pas obligatoire. Vos donjons et vos duels arrivent aussi sur le site par le compagnon d’un autre joueur (dans votre groupe ou votre guilde). Votre propre compagnon rend cela instantané.
- **Lier vos personnages à Discord, succès et classements synchronisés avec le Discord de votre guilde :** oui, ils exigent le compagnon pour envoyer vos données enregistrées.

Le compagnon fonctionne **sous Windows seulement**. Il n’existe pas de version Mac ou Linux, ni de version dans le navigateur.

## Synchroniser avec Discord en 3 étapes

1. **Procurez-vous-le, le Store d’abord.** [Installez-le à partir du Microsoft Store](https://apps.microsoft.com/detail/9N680XX3QFL9), où il est affiché sous le nom **Guild Sync Companion** : il est signé par le Store, donc Windows n’affiche aucun avertissement. Pas de Store sur ce PC ? [Télécharger pour Windows]({{COMPANION_DIRECT_URL}}) ; ce lien donne toujours la version la plus récente.
2. **Lancez-le.** Ouvrez l’application (ou le fichier téléchargé). Pour le téléchargement direct seulement, Windows peut indiquer qu’il « a protégé votre PC » : choisissez **Informations complémentaires → Exécuter quand même** (l’installateur est gratuit et n’est pas signé). Il n’y a rien à choisir : il s’installe et ouvre le compagnon tout seul.
3. **Laissez-le ouvert.** Il démarre avec Windows et reste dans la zone de notification. Le compagnon trouve World of Warcraft sur n’importe quel disque, installe ou met à jour l’addon Guilded et choisit le serveur Discord de votre guilde d’après votre guilde en jeu. Après votre prochain `/reload` dans WoW (ou à la déconnexion), il synchronise tout seul.

**La connexion avec Discord est facultative.** Tant que vous ne vous connectez pas, vos personnages sont affichés comme signalés par votre PC ; appuyez sur **Se connecter avec Discord** dans le compagnon pour les confirmer et débloquer les messages Discord. Vos donjons, votre PvP en monde ouvert, vos duels et vos jalons comptent dès la première synchronisation ; les badges et les annonces de hauts faits arrivent une fois connecté. **Les classements en jeu exigent aussi la connexion :** sans elle, vos données partent, mais rien ne revient de Discord dans le jeu.

C’est tout. Le compagnon **se met à jour tout seul** : les nouvelles versions se téléchargent en arrière-plan et s’installent quand vous le quittez ou le redémarrez, ou tout de suite avec **Mettre à jour** dans sa fenêtre.

**Plusieurs comptes WoW sur ce PC ?** À la première installation, le compagnon demande lequel est le vôtre. Ensuite, quand Guilded a enregistré des données sur un autre compte (WoW1, WoW2…), le compagnon le trouve et montre ses personnages. Rien n’en est envoyé tant que vous n’appuyez pas sur **Ajouter**. Quelqu’un d’autre y joue ? Appuyez sur **Pas à moi** et il est laissé de côté. Plus tard, **Voir les comptes** sur la ligne **Comptes WoW** (ou **Avancé → Comptes WoW**) permet d’en ajouter un ou d’en arrêter un. Connectez-vous une fois sur un nouveau compte et tapez `/reload` pour que WoW enregistre ses données.

**Vous avez déjà Guilded Companion du Microsoft Store (affiché sous le nom Guild Sync Companion) ?** Cet installateur le remplace en gardant vos réglages et votre liaison Discord, pour n’en avoir qu’un. Vous préférez le Store ? [Obtenez-le sur Microsoft Store](https://apps.microsoft.com/detail/9N680XX3QFL9) : il est signé par le Store, qui le met à jour (pour mettre à jour tout de suite, choisissez **Ouvrir Microsoft Store** dans la fenêtre du compagnon).

**Un problème ?** Ouvrez le compagnon : la fenêtre dit simplement ce qui fonctionne et ce qui demande votre attention, avec un bouton pour cela. Pour aller plus loin, choisissez **Avancé** et appuyez sur **Réparer** (il vérifie le dossier WoW, l’addon, votre connexion et la synchronisation, corrige ce qu’il peut et dit clairement ce qui reste) ou sur **Réinstaller l'addon**. Le [guide du compagnon](/guide/companion/?lang=fr) explique chaque ligne de la fenêtre, et le [dépannage](/guide/troubleshooting/?lang=fr) couvre le reste.

**Vérifier le fichier vous-même.** L’empreinte SHA-256 de l’installateur (version {{COMPANION_DIRECT_VERSION}}) est `{{COMPANION_DIRECT_SHA256}}`, et chaque version liste ses empreintes dans `SHA256SUMS` sur la [page de la version](https://github.com/kevincaron28/Guilded/releases/latest).
