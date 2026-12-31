# GoldCandle 0.9.0 beta

GoldCandle is still in beta: it works today, and more testing and planned features come before it is complete.
This file covers what changed since 0.8.0. *Le français suit l'anglais.*

## New: items new on the auction house

- **In the Buy tab, under the great deals**: the items seen for sale on your auction house for the first time in the last 3 days, with how many are listed, today's lowest price, the first price and how far it moved. What sells for the most gold comes first, 50 at most.
- **Click one to search it**, or click the first line to search one of each, up to 20% over the price shown. Every buy still needs your click, and your spend limits hold.
- **It needs Guilded companion 10.4.0 or newer**, which brings the list from the GoldCandle app with the prices. With an older companion, or none, the Buy tab stays as it was.
- **The same companion version starts two things that came with 0.8.0**: guild prices, and **Sells fast / slowly** in item tooltips.

## Fixes

- **Clicking a character to mail**: a click on a name in the **Send to** list, or on **Fill mail**, could crash the game, since 0.6.2. GoldCandle resized the game's To box every time its text changed, and that never ended. It no longer does. The end of a very long name can now be cut off in the box. The full name is under the **Send to** list and in the chat line.
- **"GoldCandle has been blocked" at the mailbox**: closing the mailbox after a click on a name could show that message, because GoldCandle pressed the game's Send Mail tab for you. It no longer does: from the inbox, click a name, then click Send Mail yourself, and the mail fills in. On the Send Mail page one click still does it all.
- **Fill mail** moved beside the mail window's tabs, clear of the money boxes.
- **Your old Guilded Market data on WoW 1.60.2**: the game could skip the small folder that hands your old prices, groups and ledger to GoldCandle. The old file stays on your PC. If you already use GoldCandle on 1.60.2, `/gc legacy` shows what the old file holds and `/gc legacy apply` brings over what is missing.

---

# GoldCandle 0.9.0 bêta

GoldCandle est encore en bêta : il fonctionne déjà, et d'autres tests et fonctions prévues viendront avant qu'il soit complet.
Voici ce qui a changé depuis la version 0.8.0.

## Nouveau : les nouveautés à l'hôtel des ventes

- **Dans l'onglet Acheter, sous les bonnes affaires** : les objets vus en vente dans ton hôtel des ventes pour la première fois ces 3 derniers jours, avec le nombre en vente, le prix le plus bas du jour, le premier prix et l'écart entre les deux. Ce qui se vend pour le plus d'or vient en premier, 50 objets au plus.
- **Clique sur un objet pour le chercher**, ou sur la première ligne pour en chercher un de chaque, jusqu'à 20 % au-dessus du prix affiché. Chaque achat demande toujours ton clic, et tes limites d'achat s'appliquent.
- **Il faut le compagnon Guilded 10.4.0 ou plus récent**, qui apporte la liste de l'appli GoldCandle avec les prix. Avec un compagnon plus ancien, ou sans compagnon, l'onglet Acheter reste comme avant.
- **La même version du compagnon met en marche deux nouveautés de la 0.8.0** : les prix de guilde, et la mention **Se vend vite / lentement** dans les infobulles des objets.

## Corrections

- **Clic sur un personnage pour lui envoyer du courrier** : un clic sur un nom de la liste **Envoyer à**, ou sur **Remplir le courrier**, pouvait faire planter le jeu, depuis la 0.6.2. GoldCandle redimensionnait le champ Destinataire à chaque changement de texte, sans fin. Il ne le fait plus. La fin d'un très long nom peut maintenant être coupée dans le champ. Le nom complet est sous la liste **Envoyer à** et dans la ligne du chat.
- **« GoldCandle has been blocked » à la boîte aux lettres** : fermer la boîte après un clic sur un nom pouvait afficher ce message, parce que GoldCandle cliquait à ta place sur l'onglet d'envoi du jeu. Il ne le fait plus : depuis la boîte de réception, clique sur un nom, puis sur l'onglet d'envoi, et le courrier se remplit. Sur la page d'envoi, un seul clic suffit toujours.
- **Remplir le courrier** est maintenant à côté des onglets de la fenêtre, à l'écart des champs d'argent.
- **Tes anciennes données Guilded Market sur WoW 1.60.2** : le jeu pouvait ignorer le petit dossier qui transmet tes anciens prix, groupes et registre à GoldCandle. L'ancien fichier reste sur ton PC. Si tu utilises déjà GoldCandle sur 1.60.2, `/gc legacy` montre ce que contient l'ancien fichier et `/gc legacy apply` reprend ce qui manque.
