<p class="eyebrow">OFFICIERS · UNE SOIRÉE DE RAID</p>

# La soirée de raid

Une page pour l’officier qui mène le raid : avant, pendant et après. Les règles de butin sont dans le
[guide EP/GP](/guide/epgp/?lang=fr), et les mots, comme [core de raid](/guide/words/?lang=fr#core-fr) et
[réservation](/guide/words/?lang=fr#soft-reserve-fr), dans [Les mots de Guilded](/guide/words/?lang=fr).

## Avant

1. **Une fois :** `/core setup` crée le core de raid et ses soirées de la semaine.
2. **Publiez le raid :** `/lead create`, avec une heure comme `vendredi 20h à 23h`. Les membres s’inscrivent
   avec les boutons de l’annonce. `/raid roster` montre qui vient.
3. **Vérifiez la préparation :** `/lead readiness-raid` montre qui est prêt pour ce soir.
4. **Réservations (si vous en utilisez),** en jeu : un officier tape `/guilded reserve open`. Les membres
   tapent `/guilded reserve` suivi d’un lien d’objet (Maj + clic), ou chuchotent `res` et le lien à cet
   officier. C’est le jeu de cet officier qui garde la liste, il doit donc être en ligne. Tapez
   `/guilded reserve lock` au début du raid.
   Tant que la liste est ouverte, les membres peuvent aussi demander avec `/loot reserve` sur Discord ou
   dans l’application ; la demande est ajoutée au prochain `/reload` de cet officier.
5. **Mettez tout le monde à jour :** l’addon et le compagnon doivent être à la version courante.

<figure><a href="/images/addon/07-ready-check.webp"><img src="/images/addon/07-ready-check.webp" alt="La page Prêt de la fenêtre Guilded" width="778" height="585" loading="lazy"></a><figcaption>Avant : la page Prêt montre à qui il manque de l’équipement, un flacon ou de la nourriture.</figcaption></figure>

## Pendant

1. En jeu, `/guilded start` avec un titre enregistre les présences, le butin, les EP et les GP.
   `/lead start` indique sur Discord que le raid est commencé.
2. Notez les présents avec `/guilded attendance group`, et les boss vaincus avec `/guilded boss` suivi du
   nom du boss.
3. Butin : suivez la méthode de votre guilde. Avec les réservations, `/guilded reserve who` suivi de
   l’objet montre qui l’a réservé, `/guilded reserve roll` lance les dés entre eux, et
   `/guilded reserve award` note le gagnant.
4. Enchères de butin sur Discord : `/lead loot auction`. Elle se ferme d’elle-même à la fin du temps
   prévu ; `/lead loot close` la termine plus tôt.

<figure><a href="/images/addon/09-raid.webp"><img src="/images/addon/09-raid.webp" alt="La page Raid de la fenêtre Guilded" width="778" height="585" loading="lazy"></a><figcaption>Pendant : la page Raid lance le raid et note les boss et les présences.</figcaption></figure>

## Après

1. En jeu, `/guilded end`, puis `/reload` (ou déconnectez-vous) pour enregistrer les données. Le
   compagnon les envoie.
2. Si votre serveur révise d’abord les données de l’addon, regardez `/setup import held`.
3. Sur Discord, `/lead end` ferme le raid et propose les EP à approuver.
4. Reliez le journal de combat avec `/lead wcl-report`, et partagez `/raid report`.

<figure><a href="/images/discord/raid-end-fr.webp"><img src="/images/discord/raid-end-fr.webp" alt="Le résumé de raid dans Discord (exemple, données fictives)" width="1200" height="630" loading="lazy"></a><figcaption>Après : le résumé que le bot publie (exemple, données fictives).</figcaption></figure>

## Liste pour la première soirée

- Un officier tient la liste de butin et reste en ligne avec l’addon activé.
- Au moins un officier fait tourner le compagnon.
- Après le premier boss, `/guilded diag` ne montre aucun problème. Sinon, envoyez-le avec
  `/report bug`.
