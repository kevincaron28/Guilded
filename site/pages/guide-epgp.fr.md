<p class="eyebrow">OFFICIERS · ENVIRON 10 MINUTES</p>

# EP/GP et butin pour les raids de WoW Forever

L’EP/GP est une façon équitable de distribuer le butin de raid : les joueurs gagnent des **points d’effort (EP)**
en étant présents et paient des **points d’équipement (GP)** pour les objets reçus. Le meilleur ratio obtient
l’objet suivant. Guilded garde les points en jeu, avec ou sans Discord : plus besoin de tableur.

<figure><a href="/images/addon/10-loot.webp"><img src="/images/addon/10-loot.webp" alt="La page Butin de la fenêtre Guilded dans WoW (en anglais)" width="778" height="585" loading="lazy"></a><figcaption>La page Butin de la fenêtre Guilded, en jeu (montrée en anglais).</figcaption></figure>

## Le calcul de la priorité

**Priorité (PR) = EP ÷ (GP + GP de base).** Les GP de base empêchent un nouveau raider de passer tout de suite
en tête. Par exemple, 1 000 EP avec 100 GP et 100 GP de base donnent une priorité de 5. Votre guilde choisit les
GP de base, le prix des objets, le minimum d’EP et la dégradation hebdomadaire : ce sont vos règles, pas celles de Guilded.

## Avant le premier raid

1. **Entendez-vous sur les règles** entre officiers : EP par raid ou par boss, présence sur le banc, prix des
   objets, coût hors spécialisation et dégradation. Ne les changez pas en plein raid.
2. **Créez un core de raid** pour chaque équipe (les cores de 10 et de 20 joueurs peuvent garder des points
   séparés). En jeu, les pages Raid le font; avec le bot, utilisez `/core setup`, puis `/core items` pour les prix.
3. **Choisissez un officier qui inscrit** les points chaque soir, pour qu’un même gain ne soit jamais donné deux fois.

## Le soir du raid

1. Lancez le raid depuis la fenêtre Guilded (**Raid**) ou avec `/guilded start <titre>`. La présence vient du
   roster du core; vérifiez-la.
2. Donnez les EP de présence et de boss : `/guilded award <joueur> <montant> <raison>`.
3. Distribuez le butin avec la méthode de votre guilde : **enchères de GP**, **priorité EP/GP**, **conseil de
   butin** ou **réserves**. Les joueurs répondent dans une fenêtre, ou par chuchotement s’ils n’ont pas l’addon.
4. Terminez le raid. Les membres voient le nouveau classement en jeu; avec le bot, `/epgp balance` et
   `/epgp history` l’affichent aussi sur Discord.

Une erreur ? `/guilded undo` annule votre dernier gain, et `/lead epgp reverse` sur Discord garde l’historique
avec une écriture inverse. Ne supprimez jamais les fichiers sauvegardés pour corriger un chiffre.

## Questions

**Les membres ont-ils besoin de l’addon ?** C’est mieux, mais les joueurs sans addon peuvent répondre au butin par chuchotement.

**Pouvons-nous utiliser des réserves à la place ?** Oui. Un officier ouvre les réserves avec `/guilded reserve open`;
les membres réservent en jeu, avec `/loot reserve` sur Discord ou dans l’application mobile. Voir la [Soirée de raid](/guide/raid-night/?lang=fr).

Ces mots sont nouveaux pour vous ? [Les mots de Guilded](/guide/words/?lang=fr) explique chacun.

Ensuite : [Soirée de raid](/guide/raid-night/?lang=fr) · [Guide des officiers](/guide/officers/?lang=fr) · [Toutes les commandes](/reference/?lang=fr)
