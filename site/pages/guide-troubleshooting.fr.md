<p class="eyebrow">JOUEURS ET OFFICIERS</p>

# Dépannage

Trouvez la ligne qui ressemble à ce que vous voyez et ouvrez-la. La plupart des problèmes ont la même première solution : WoW
n’enregistre les données de l’addon que si vous tapez `/reload` ou vous déconnectez. Tapez-le une fois, laissez le
[compagnon](/guide/words/?lang=fr#companion-fr) synchroniser, puis regardez de nouveau.

**Aller à :** [Joueurs : l’addon](#addon-fr) · [le compagnon](#companion-fr) · [personnages et donjons](#characters-fr) ·
[Officiers](#officers-fr) · [Toujours coincé ?](#stuck-fr)

<h2 id="addon-fr">Joueurs : l’addon</h2>

<details><summary>Guilded n’est pas dans la liste des addons du jeu</summary><p>Fermez WoW complètement. Vérifiez que les fichiers sont à <code>_forever_\Interface\AddOns\Guilded\Guilded.toc</code>, sans deuxième dossier Guilded dans le premier. Relancez WoW. <a href="/guide/install/?lang=fr">Installer l’addon</a> montre chaque étape.</p><p><strong>Vous devriez voir</strong> Guilded dans la liste des addons, à l’écran des personnages.</p></details>
<details><summary>Il est dans la liste, mais /guilded ne fait rien</summary><p>À l’écran des personnages, ouvrez la liste des addons, cochez <strong>Guilded</strong> et cochez <strong>Charger les addons périmés</strong>. Reconnectez-vous ensuite.</p><p><strong>Vous devriez voir</strong> la fenêtre Guilded sur sa page Accueil.</p></details>
<details><summary>Le jeu affiche une erreur ou un message d’action bloquée</summary><p>Tapez <code>/guilded diag</code>, copiez le texte et envoyez-le avec <code>/report bug</code> dans le Discord de votre guilde. La version la plus récente règle souvent le problème : commencez par là.</p></details>
<details><summary>Le bouton de la mini-carte a disparu</summary><p>Tapez <code>/guilded minimap show</code>. <code>/guilded</code> ouvre toujours la fenêtre, avec ou sans le bouton.</p></details>
<details><summary>Ma liste de métiers est vide</summary><p>Ouvrez la fenêtre de votre métier en jeu et attendez qu’elle ait fini de charger. C’est à ce moment que Guilded la lit.</p></details>

<h2 id="companion-fr">Joueurs : le compagnon</h2>

<details><summary>Je ne trouve pas le compagnon sur mon PC</summary><p>Il est peut-être déjà ouvert. Appuyez sur la petite flèche près de l’horloge de Windows pour voir les icônes cachées, ou ouvrez <strong>Guilded Companion</strong> dans le menu Démarrer.</p></details>
<details><summary>World of Warcraft introuvable</summary><p>Appuyez sur <strong>Choisir le dossier</strong> et prenez le dossier World of Warcraft qui contient <code>_forever_</code>. Dans Battle.net, la roue dentée à côté de Jouer, puis <em>Afficher dans l’explorateur</em>, l’ouvre.</p><p><strong>Vous devriez voir</strong> la ligne World of Warcraft passer au vert.</p></details>
<details><summary>La dernière synchronisation ne change pas</summary><p>Tapez <code>/reload</code> en jeu, puis appuyez sur <strong>Synchroniser maintenant</strong>. Si ça ne marche toujours pas, <strong>Avancé → Activité</strong> donne la raison.</p><p><strong>Vous devriez voir</strong> la ligne Dernière synchronisation en vert, avec l’heure.</p></details>
<details><summary>Une ligne est rouge ou orange</summary><p>Appuyez sur le bouton à côté. Si ça ne suffit pas, ouvrez <strong>Avancé</strong> et appuyez sur <strong>Réparer</strong>.</p></details>
<details><summary>La connexion avec Discord ne se termine pas</summary><p>La fenêtre du navigateur peut se cacher derrière le compagnon. Si vous l’avez fermée, appuyez sur <strong>Annuler</strong>, puis de nouveau sur <strong>Se connecter avec Discord</strong>. Discord envoie parfois un courriel pour confirmer un nouvel emplacement : acceptez-le d’abord.</p></details>
<details><summary>Il dit que je ne suis pas dans un serveur qui utilise Guilded</summary><p>Rejoignez d’abord le serveur Discord de votre guilde (un officier a l’invitation), puis reconnectez-vous.</p></details>

<h2 id="characters-fr">Joueurs : personnages et donjons</h2>

<details><summary>Mon personnage n’est pas lié</summary><p>Envoyez au bot Guilded le <a href="/guide/words/?lang=fr#full-name-fr">nom complet</a> de votre personnage en message privé sur Discord, ou écrivez-le dans le salon d’invitation de guilde de votre serveur. <code>/character list</code> montre ce qui est lié. <a href="/guide/link-character/?lang=fr">Lier votre personnage</a> donne toutes les façons de faire.</p></details>
<details><summary>Un lien attend encore d’être confirmé</summary><p>Un lien fait avec un nom est confirmé à la prochaine <a href="/guide/words/?lang=fr#sync-fr">synchronisation</a> qui montre le personnage dans la guilde. Demandez à un officier de taper <code>/reload</code> avec son compagnon ouvert.</p></details>
<details><summary>Il manque un donjon dans le jeu</summary><p>Un essai est enregistré quand l’addon est actif et que le dernier boss meurt. <code>/guilded dungeon</code> dit pourquoi un essai reçu ne compte pas encore.</p></details>
<details><summary>Un essai est dans le jeu, mais pas sur le site</summary><p>Tapez <code>/reload</code>, puis regardez la ligne Dernière synchronisation du compagnon. Sans compagnon, il en faut un à quelqu’un de votre groupe ou de votre guilde : un seul suffit pour tout le groupe.</p></details>
<details><summary>Un essai est sur le site sans score</summary><p>Ouvrez l’essai : sa page dit pourquoi. Les raisons habituelles sont un joueur hors des niveaux permis, ou un donjon qui n’a pas encore de temps cible. <a href="/guide/dungeons/?lang=fr">Donjons et scores</a> donne les règles.</p></details>
<details><summary>Le classement en jeu semble vieux</summary><p>Il revient par un compagnon. Appuyez sur <strong>Synchroniser maintenant</strong>, attendez le vert, puis tapez <code>/reload</code>.</p></details>

<h2 id="officers-fr">Officiers</h2>

<details><summary>Les données de raid ne sont pas sur Discord</summary><p>Un officier tape <code>/reload</code> et laisse le compagnon synchroniser. Regardez ensuite <code>/setup import held</code> : les entrées qui attendent votre révision y sont, avec la raison. Ne donnez pas les points une deuxième fois avant d’avoir regardé.</p></details>
<details><summary>Le bot reste muet ou ne peut pas publier</summary><p><code>/setup start status:true</code> montre ce qui manque dans la configuration, et <code>/setup system permissions</code> montre les salons où le bot n’a pas le droit d’écrire.</p></details>
<details><summary>Le bot ne donne pas les rôles ou ne change pas les pseudos</summary><p>Dans Discord, ouvrez Paramètres du serveur → Rôles et glissez le rôle de Guilded au-dessus des rôles qu’il doit donner. Discord ne laisse jamais un bot toucher à un rôle placé au-dessus du sien, ni au pseudo du propriétaire du serveur.</p></details>
<details><summary>Un officier ne voit pas les commandes d’officier</summary><p>Sans la permission Gérer le serveur, elles sont cachées. Autorisez le rôle d’officier dans Paramètres du serveur → Intégrations → Guilded.</p></details>
<details><summary>Des commandes disent qu’il faut une approbation</summary><p>Votre serveur est sur <a href="/guide/words/?lang=fr#lite-fr">Guilded Lite</a>. Le <a href="/guide/officers/?lang=fr">guide des officiers</a> liste ce qui marche maintenant et ce qui s’ouvre après l’approbation.</p></details>
<details><summary>Un personnage n’appartient à personne sur Discord</summary><p><code>/officer character unclaimed</code> les liste, et <code>/officer character link</code> en donne un à un membre.</p></details>

<h2 id="stuck-fr">Toujours coincé ?</h2>

1. Dans le compagnon, ouvrez **Avancé** et appuyez sur **Copier le rapport d’assistance**. Pour l’addon, tapez `/guilded diag` et copiez le
   texte.
2. Envoyez-le avec `/report bug` dans le Discord de votre guilde, ou demandez sur [notre Discord ↗](https://discord.gg/YjzFwtP64V). Dites ce
   que vous avez fait juste avant, et ce que vous pensiez voir.
3. Plus rien ne marche ? [L’état du service](/status/?lang=fr) montre si le problème vient de nous.

Ensuite : [Les mots de Guilded](/guide/words/?lang=fr) · [Aide à la configuration (en anglais)](/docs/AI_SETUP_HELP.html)
