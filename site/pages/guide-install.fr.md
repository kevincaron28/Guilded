<p class="eyebrow">JOUEURS · ENVIRON 5 MINUTES</p>
<h1>Installer l’addon</h1>
<p>Guilded est un addon gratuit pour WoW Forever. Cette page montre où vont les fichiers, comment vérifier que le jeu les a chargés, et quoi faire si ce n’est pas le cas.</p>
<div class="note">
<p><strong>Avant de commencer</strong></p>
<ul>
<li>Il vous faut World of Warcraft installé, avec le jeu WoW Forever auquel vous jouez.</li>
<li>Fermez complètement WoW avant d’ajouter ou de mettre à jour un addon. Le jeu ne lit le dossier AddOns qu’au démarrage.</li>
<li>Sous Windows, le plus simple est de laisser le <a href="/guide/companion/?lang=fr">compagnon Guilded</a> installer l’addon pour vous. Il trouve votre dossier WoW, installe Guilded et le garde à jour. Si vous l’utilisez, passez à <a href="#verifier">Vérifier qu’il est chargé</a>.</li>
</ul>
</div>
<h2 id="curseforge">L’installer avec l’application CurseForge</h2>
<p>Appuyez sur <strong>Install</strong> sur la <a href="https://www.curseforge.com/wow/addons/guilded">page de Guilded</a>, puis lancez WoW.</p>
<figure class="shot-video"><a href="/images/addon/install-steps.gif"><img src="/images/addon/install-steps.webp" alt="Installer Guilded, étape par étape" width="1080" height="900" loading="lazy"></a><figcaption>Les étapes en 16 secondes. Cliquez l’image pour les lancer.</figcaption></figure>
<h2 id="etapes">L’installer à la main</h2>
<ol>
<li><strong>Récupérez les fichiers.</strong> Téléchargez le zip de Guilded sur la <a href="/download/?lang=fr">page de téléchargement</a>.</li>
<li><strong>Fermez complètement World of Warcraft</strong>, fenêtre du jeu comprise.</li>
<li><strong>Ouvrez votre dossier AddOns.</strong> Dans Battle.net, choisissez WoW, ouvrez l’engrenage à côté de Jouer et choisissez <em>Afficher dans l’Explorateur</em>. Ouvrez le dossier du jeu Forever (<code>_forever_</code>), puis <code>Interface</code>, puis <code>AddOns</code>. S’il n’y a pas encore de dossier <code>AddOns</code>, créez-le.</li>
<li><strong>Extrayez le zip à cet endroit.</strong> Le résultat doit ressembler à ceci :<br><code>World of Warcraft\_forever_\Interface\AddOns\Guilded\Guilded.toc</code><br>Le fichier <code>Guilded.toc</code> se trouve directement dans <code>Guilded</code>, sans deuxième dossier Guilded à l’intérieur.</li>
<li><strong>Lancez WoW.</strong> À l’écran des personnages, ouvrez <strong>AddOns</strong>, vérifiez que <strong>Guilded</strong> est coché, et cochez <strong>Charger les addons périmés</strong> si le jeu l’affiche comme périmé.</li>
</ol>
<h2 id="verifier">Vérifier qu’il est chargé</h2>
<p>En jeu, tapez <code>/guilded</code>. La fenêtre Guilded s’ouvre sur son onglet Accueil.</p>
<figure><img src="/images/addon/01-home.webp" alt="La fenêtre Guilded en jeu, ouverte sur son onglet Accueil" width="778" height="585" loading="lazy"><figcaption>Voici ce que vous devriez voir après <code>/guilded</code>.</figcaption></figure>
<p>À votre première connexion, une courte fenêtre de configuration s’ouvre aussi toute seule. Elle couvre le compagnon, l’onglet de discussion Guilded et quelques options. Vous pouvez la rouvrir quand vous voulez avec <code>/guilded setup</code>.</p>
<h2 id="donjons">Seulement les donjons ?</h2>
<p>Guilded Dungeons est un addon plus léger pour les joueurs qui ne veulent que les donjons et les scores. Il est sur la même <a href="/download/?lang=fr">page de téléchargement</a> et s’installe de la même façon. Son fichier doit se trouver à <code>Interface\AddOns\GuildedDungeons\GuildedDungeons.toc</code>. Un seul suffit : Guilded enregistre déjà vos donjons. Les deux ensemble fonctionnent aussi, et Guilded Dungeons reste alors discret.</p>
<h2 id="mise-a-jour">Mettre à jour</h2>
<p>Avec le compagnon, les mises à jour s’installent toutes seules. À la main, fermez WoW, supprimez l’ancien dossier <code>Guilded</code> de <code>AddOns</code>, et extrayez le nouveau zip au même endroit.</p>
<h2 id="problemes">Ça ne marche pas ?</h2>
<details><summary>Ça marche sur les autres versions de WoW ?</summary><p>Guilded est fait pour WoW Forever. En jeu, il marche aussi sur Classic Era, TBC Anniversary, Mists Classic et Retail : prenez ces fichiers sur <a href="https://www.curseforge.com/wow/addons/guilded">CurseForge ↗</a>, car le zip de ce site est pour WoW Forever. Les classements de ce site comptent seulement WoW Forever.</p></details>
<details><summary>Guilded n’est pas dans la liste des AddOns</summary><p>Le dossier n’est pas au bon endroit. Vérifiez qu’il se trouve dans <code>_forever_\Interface\AddOns</code>, pas dans un autre dossier de jeu comme <code>_retail_</code>, et que <code>Guilded.toc</code> est directement dans <code>Guilded</code>. Un zip extrait deux fois laisse souvent <code>Guilded\Guilded\Guilded.toc</code> : remontez le dossier intérieur d’un niveau.</p></details>
<details><summary><code>/guilded</code> ne fait rien</summary><p>L’addon n’est pas chargé. À l’écran des personnages, ouvrez AddOns, cochez Guilded et Charger les addons périmés, puis reconnectez-vous.</p></details>
<details><summary>Je vois une erreur Lua</summary><p>Installez le zip le plus récent de la page de téléchargement, en supprimant d’abord l’ancien dossier. Si l’erreur reste, copiez-la et utilisez <code>/report bug</code> dans le Discord de votre guilde, ou demandez sur <a href="https://discord.gg/YjzFwtP64V">notre Discord ↗</a>.</p></details>
<p>Autres solutions : <a href="/guide/troubleshooting/?lang=fr">Dépannage</a>.</p>
<h2 id="suite">Étape suivante</h2>
<p>Voyez à quoi sert chaque page dans la <a href="/guide/addon-window/?lang=fr">visite de la fenêtre de l’addon</a>. L’addon fonctionne seul en jeu. Pour voir vos personnages et vos donjons dans Discord et sur le site, installez le <a href="/guide/companion/?lang=fr">compagnon</a>, puis <a href="/guide/link-character/?lang=fr">liez votre personnage</a>.</p>
<p class="actions"><a class="button" href="/download/?lang=fr">Récupérer les fichiers</a><a class="button secondary" href="/guide/companion/?lang=fr">Obtenir le compagnon</a></p>
