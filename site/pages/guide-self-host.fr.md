<p class="eyebrow">PROPRIÉTAIRES DE SERVEUR · POUR LES PLUS TECHNIQUES</p>
<h1>Héberger votre propre bot</h1>
<p>La plupart des guildes devraient utiliser le bot hébergé gratuit : <a href="/guide/discord-bot/?lang=fr">ajoutez-le à votre Discord</a> et lancez <code>/setup start</code>, sans rien installer ni payer. N’hébergez votre propre copie que si vous voulez le contrôle complet du bot et de ses données, ou si votre serveur ne peut pas obtenir de place hébergée.</p>
<h2>Ce qu’il vous faut</h2>
<ul>
<li><strong>Une application de bot Discord</strong> que vous créez dans le portail des développeurs Discord. Elle vous donne le jeton du bot.</li>
<li><strong>Un petit serveur Ubuntu</strong> qui reste allumé. Les guides utilisent un serveur Oracle Cloud Always Free.</li>
<li><strong>Une base de données PostgreSQL</strong> pour les données de votre guilde, par exemple une base Neon gratuite.</li>
<li><strong>Une adresse web (nom d’hôte)</strong> que vous contrôlez, dirigée vers votre serveur, pour la page de guilde et le compagnon.</li>
<li><strong>Un moyen d’ouvrir une fenêtre de commandes sur le serveur (SSH)</strong>, et un endroit privé pour garder vos secrets.</li>
</ul>
<p>Vous n’avez pas besoin d’écrire du code. Vous créez quelques comptes, choisissez des réglages et collez des commandes. Prévoyez une première séance sans vous presser : la vérification des comptes, la capacité des serveurs et les changements d’adresse web peuvent prendre du temps, et une fois tout prêt, l’installation elle-même prend environ 30 minutes.</p>
<h2>Les grandes étapes</h2>
<ol>
<li>Créez le bot Discord et invitez-le sur votre serveur.</li>
<li>Créez le serveur Ubuntu, la base PostgreSQL et l’adresse web.</li>
<li>Connectez-vous au serveur et installez la version de Guilded qui correspond à votre addon.</li>
<li>Remplissez les réglages et passez la vérification de configuration.</li>
<li>Lancez <code>/setup start</code> dans Discord, puis connectez un officier et un membre avec le compagnon.</li>
</ol>
<p><strong>Gardez vos secrets privés.</strong> Ne collez jamais le jeton du bot, la chaîne de connexion de la base ou votre clé SSH dans Discord, une capture d’écran, une discussion avec une IA ou un ticket GitHub.</p>
<h2>Les guides complets</h2>
<ul>
<li><a href="/docs/OWNER_WALKTHROUGH.html">Pas à pas du propriétaire</a> : chaque étape depuis zéro, avec une liste de contrôle (en anglais).</li>
<li><a href="/docs/DEPLOY_ORACLE.html">Installer sur Ubuntu</a> : les commandes du serveur, les mises à jour et la récupération (en anglais).</li>
<li><a href="/docs/GUILD_OWNER_SETUP.html">Rôles et permissions</a> : les rôles Discord, les salons et le message à épingler pour les membres (en anglais).</li>
</ul>
<p>L’hébergement par vous-même est gratuit pour un usage non commercial. Des questions ? Demandez sur <a href="https://discord.gg/YjzFwtP64V">notre Discord ↗</a>.</p>
