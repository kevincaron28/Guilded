<p class="eyebrow">JOUEURS · ENVIRON 5 MINUTES</p>

# Donjons et scores dans WoW Forever

Guilded enregistre vos donjons dans WoW Forever : temps, boss, morts et composition du groupe. Chaque essai
donne un score de donjon et peut vous placer, avec votre groupe et votre guilde, dans les
[classements](/leaderboards/?lang=fr) publics. Rien à taper : jouez le donjon.

<figure><a href="/images/discord/dungeon-run-fr.webp"><img src="/images/discord/dungeon-run-fr.webp" alt="Une carte de donjon Guilded : temps, score, dernier boss, morts et les cinq joueurs (exemple, données fictives)" width="1200" height="630" loading="lazy"></a><figcaption>Un essai terminé, tel que le bot le publie dans le Discord d’une guilde (exemple, données fictives). Le « +41 » en vert est ce que l’essai ajoute au score de saison d’un joueur, pas le score de l’essai.</figcaption></figure>

## Enregistrer un essai

1. **Installez un addon.** [Guilded](/download/?lang=fr) enregistre les donjons avec les outils de guilde. Seulement
   les donjons ? **Guilded Dungeons** est la version légère; si les deux sont installés, un seul enregistre.
2. **Entrez dans un donjon avec votre groupe.** L’enregistrement démarre seul et l’essai se termine au dernier boss.
3. **Voyez le résultat en jeu** dans la fenêtre Donjons (`/gdg`) : temps, score et meilleur résultat de la saison.

## Trouver un groupe

La recherche de groupe de la guilde est la même liste sur Discord, dans l’application mobile et dans le jeu :

- **Sur Discord**, un officier ou un membre publie un groupe avec `/dungeon group`. Chaque joueur apparaît comme sur une
  inscription de raid : classe, personnage, niveau, niveau d’objet, et pour un donjon sa cote de temps, sa note de rôle et ses
  essais de ce donjon cette saison. Une ligne sous les rôles donne le niveau moyen et le niveau d’objet moyen du groupe.
- **Rejoignez avec un bouton** (Tank, Heal ou DPS). Si vous avez plusieurs personnages, un message privé montre lequel rejoint :
  changez-le au besoin, puis appuyez sur le bouton vert **Confirmer**. La réponse dit que vous êtes inscrit, avec votre personnage et votre rôle.
  Vous pouvez le changer ensuite avec **Changer de perso**. Un personnage hors des niveaux, du type de royaume, de la faction
  ou du royaume Hardcore du groupe est refusé, avec la raison.
- **Sur le téléphone**, la page Groupes montre les mêmes groupes, les vôtres en premier, avec le niveau et le niveau d’objet de chaque joueur.
- **Dans le jeu**, la page Groupes de la guilde (ou `/guilded groups`) montre les groupes ouverts, avec Tank, Heal et DPS pour
  rejoindre, Quitter, et Inviter le groupe pour le chef. Un clic dans le jeu arrive sur Discord et sur le téléphone au prochain
  envoi du compagnon.

## Apparaître dans les classements

Un addon ne peut pas joindre Internet : un essai passe par un **compagnon**, l’application Windows gratuite.

- Avec le [compagnon](/guide/companion/?lang=fr) sur votre PC, vos essais partent dès que WoW les enregistre
  (à la déconnexion ou après `/reload`).
- Sans compagnon, votre addon confie l’essai à un membre de votre groupe ou de votre guilde qui en a un. Un
  seul compagnon dans le groupe suffit.
- L’essai apparaît ensuite dans le [classement des donjons](/leaderboards/dungeons/?lang=fr) et sur la page de
  chaque joueur. Les guildes qui ont le bot reçoivent aussi la carte sur Discord.

## Le calcul des scores

Chaque parcours de donjon a un temps cible. L’égaler donne 200 points; plus vite rapporte plus (jusqu’à 400),
plus lentement rapporte moins (jamais moins de 50). Un essai qui saute des boss vaut moins qu’un donjon complet.
Seul votre meilleur essai sur chaque parcours compte, et votre score de saison additionne vos meilleurs parcours
dans votre tranche de niveaux (8 au niveau 60) : essayez-les tous. Les règles complètes sont sur la
[page des scores](/leaderboards/scoring/?lang=fr).

Les saisons suivent le jeu : **la saison 2 a commencé avec les premiers raids le 9 décembre 2026.** Les saisons
précédentes restent consultables dans les [archives](/leaderboards/?lang=fr).

## Notes par rôle

À côté du score, chaque joueur reçoit pour son essai une **note de 0 à 100**, lue dans le compteur de dégâts du jeu. Elle vous
compare aux joueurs du même rôle dans le même donjon et la même tranche de niveaux cette saison (100 est le meilleur) : les DPS
sur les dégâts par seconde et les interruptions, les soigneurs sur le peu de morts du groupe, les soins par seconde et les
dissipations, les tanks sur le temps du parcours, les morts du groupe, leur part des dégâts subis et les interruptions, et tous
les rôles sur le peu de dégâts évitables subis (dès Guilded 10.1.0, quand assez d'essais les portent). Ce qui dépend de votre classe (dégâts, soins,
dissipations, interruptions et part des dégâts subis d'un tank) est comparé à **votre propre classe** dès qu'assez d'essais le
permettent : la classe commence à compter après 10 de ses essais dans un donjon et compte entièrement dès 20. Les paladins et les
chasseurs n'ont pas d'interruption : cette partie est donc retirée pour eux. Seuls certains druides, prêtres et démonistes en ont une
(un talent ou un familier) : pour eux, elle ne compte que si elle monte la note. Chacune de vos morts coûte 5. Un essai
reçoit une note provisoire, marquée ~, dès 10 joueurs de son rôle dans le donjon et une note complète dès 20. La note ne change jamais
le score, qui reste basé sur le temps pour tout le groupe. Voir les [classements par rôle](/leaderboards/roles/?lang=fr),
`/leaderboard tableau: Notes par rôle` dans Discord, ou la page Notes par rôle de l’addon.

## Si un essai manque

- **Absent en jeu :** vérifiez que l’addon est activé et que le dernier boss est tombé.
- **En jeu, absent en ligne :** faites `/reload`, puis regardez la ligne **Dernière synchronisation** du compagnon. Sans
  compagnon, il en faut un dans votre groupe ou votre guilde.
- **En ligne, sans score :** l’essai sort peut-être des règles de la saison (niveaux, parcours). La page de l’essai dit pourquoi.

Plus d’aide : [Dépannage](/guide/troubleshooting/?lang=fr) · [Installer l’addon](/guide/install/?lang=fr)
