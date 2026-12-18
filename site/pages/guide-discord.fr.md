<p class="eyebrow">OFFICIERS · ENVIRON 10 MINUTES</p>

# Ajouter le bot Discord Guilded

Le bot Discord gratuit de Guilded donne à votre guilde WoW Forever les inscriptions de raid, le classement
EP/GP, les cartes de donjon et de duel et une page de guilde publique, dans votre propre serveur. L’addon
fonctionne sans lui : ajoutez le bot seulement si votre guilde vit sur Discord.

<p><a class="button" href="https://discord.com/oauth2/authorize?client_id=1552633893587394590&amp;scope=bot+applications.commands&amp;integration_type=0&amp;permissions=2270826941508694">Ajouter Guilded à Discord ↗</a></p>

## Ce qu’il fait

| Dans votre serveur | Comment |
| --- | --- |
| **Inscriptions de raid** avec rôles, réserves et rappels | `/lead create`, puis les membres cliquent les boutons de l’annonce |
| **EP/GP et butin** : classement, enchères et historique | `/epgp balance`, `/loot bid`, `/lead loot` |
| **Cartes de donjon et de duel** quand un membre termine un donjon ou un duel | Publiées toutes seules après la synchro du compagnon |
| **Classements** des donjons, des duels, du PvP et des points communautaires | `/leaderboard` |
| **Personnages liés**, surnoms et rôles de rang venus du jeu | `/character link`, `/mod rankroles set` |
| **Une page de guilde publique** et une annonce de recrutement | `/mod page create`, `/mod recruit set` |

<figure><a href="/images/discord/daily-recap-fr.webp"><img src="/images/discord/daily-recap-fr.webp" alt="Le résumé du jour de la guilde publié par le bot Guilded (exemple, données fictives)" width="1200" height="630" loading="lazy"></a><figcaption>Le résumé du jour que le bot publie dans votre serveur (exemple, données fictives).</figcaption></figure>

## L’installer en trois étapes

1. **Ajoutez le bot** avec le bouton ci-dessus. Il faut la permission **Gérer le serveur** sur ce serveur Discord.
2. **Lancez `/setup start`.** Il demande la langue (français ou anglais), le fuseau horaire et les rôles, et
   crée les salons dont il a besoin. Vous pouvez le relancer sans risque; `/setup start status:true` montre ce qui manque.
3. **Placez le rôle de Guilded au-dessus des rôles qu’il donne** (Paramètres du serveur → Rôles), pour qu’il
   puisse attribuer les rôles de rang et de raid.

**Guilded Lite** fonctionne tout de suite : `/setup start`, `/help`, les inscriptions `/raid` de base et
`/dungeon group`. **La synchro de l’addon, l’EP/GP, les sondages, les classements et les saisons** se
débloquent après l’approbation du serveur. Le [guide des officiers](/guide/officers/?lang=fr) détaille les
deux, et vous pouvez demander sur le [Discord de Guilded](https://discord.gg/YjzFwtP64V).

## Relier le jeu

- Les membres [installent l’addon](/guide/install/?lang=fr). Un seul officier avec le
  [compagnon Windows](/guide/companion/?lang=fr) suffit pour amener le classement, les donjons et les duels de la guilde sur Discord.
- Les membres lient leurs personnages avec `/character link`, ou en envoyant au bot le nom complet de leur
  personnage en message privé. Voir [Lier votre personnage](/guide/link-character/?lang=fr).

## Questions

**Nous utilisons déjà Raid-Helper. Pouvons-nous le garder ?** Oui. Les deux bots peuvent partager un serveur;
l’EP/GP, le butin et les classements de Guilded viennent de l’addon, quel que soit l’outil d’inscription.

**Est-ce gratuit ?** Oui. Le bot hébergé est gratuit; le soutien sur [Ko-fi](https://ko-fi.com/wowguilded) aide à payer l’hébergement.

**Comment le retirer ?** `/setup uninstall` efface les salons et les données de Guilded, puis expulsez le bot.

Ensuite : [Guide des officiers](/guide/officers/?lang=fr) · [Soirée de raid](/guide/raid-night/?lang=fr) · [Toutes les commandes](/reference/?lang=fr)
