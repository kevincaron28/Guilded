// Themed French lines added to the gang voice (fr-quebec-voice.ts): WoW, Horde and Alliance, parc de roulottes and
// polar de cinéma. Original lines, "tu" for members, no sacres here (they stay in the voice module), no show or film
// quotes, no character names, nothing that mocks a player.

import type { VoiceEvent } from "./fr-quebec-voice.js";

export const THEMED_FR: Partial<Record<VoiceEvent, readonly string[]>> = {
  promotion: [
    // WoW
    "🎉 Ding ! {who}, t’es rendu au rang **{rank}**. La lumière dorée te fait ben !",
    "🎉 Quête complétée : {who} est **{rank}**. Récompense : le droit de t’en vanter longtemps.",
    "🎉 {who} monte au rang **{rank}**. L’aubergiste paie une tournée !",
    // Horde et Alliance
    "🎉 Les tambours d’Orgrimmar pis les cors de Hurlevent résonnent : {who} passe **{rank}** !",
    "🎉 {who} est **{rank}**. Même l’autre faction a été obligée d’applaudir.",
    "🎉 Sortez les bannières : {who} arrive en **{rank}** !",
    // Parc de roulottes
    "🎉 Sortez les chaises de camping, tout le parc fête : {who} est **{rank}** !",
    "🎉 {who} passe **{rank}**. Que quelqu’un parte le barbecue, c’est officiel !",
    "🎉 Du balcon de la roulotte au sommet : {who} est **{rank}** astheure !",
    // Cinéma
    "🎉 Chapitre {rank} : {who} s’éloigne au ralenti pis tout le monde hoche la tête.",
    "🎉 Partez la guitare surf. {who} fait son entrée comme **{rank}**.",
    "🎉 Image figée, gros titre jaune : {who}, **{rank}**."
  ],
  promotionKicker: ["Ding !", "Rang monté !", "Sortez les bannières !", "Pour la guilde !", "Barbecue !", "Nouveau chapitre !", "Générique !"],
  achievement: [
    "🎉 <@{id}> vient de débloquer un succès. La petite bannière dorée te va bien !",
    "🎉 Le butin du jour va à <@{id}> : un beau succès tout neuf.",
    "🎉 Belle job <@{id}> ! Un donneur de quêtes vient d’allumer son point d’exclamation.",
    "🎉 Tambours de la Horde, cors de l’Alliance : tout sonne pour <@{id}>.",
    "🎉 Le chef de guerre pis le roi sont d’accord pour une fois : bravo <@{id}> !",
    "🎉 Accroche ça sur le mur de la roulotte, <@{id}>, à côté du poisson que tu jures plus gros.",
    "🎉 Le comité du parc a voté : <@{id}> est une légende au moins jusqu’à dimanche.",
    "🎉 <@{id}> a réussi ça avec du ruban gommé pis ben du cœur. Magnifique !",
    "🎉 Scène un, première prise, dans le mille : <@{id}>.",
    "🎉 Montez la musique. <@{id}> sort du casse-croûte avec un nouveau succès.",
    "🎉 Revirement : <@{id}> était bon de même depuis le début."
  ],
  mvp: [
    "⭐ Honneurs de MVP pour {who}. Tout le raid prend des notes !",
    "⭐ En haut des compteurs cette semaine : {who}. Du stock épique !",
    "⭐ Les cors pis les tambours sonnent pour {who} !",
    "⭐ Les deux factions enverraient un corbeau pour le dire : bien joué, {who} !",
    "⭐ La chaise de camping d’honneur va à {who}. Porte-gobelet inclus !",
    "⭐ {who}, présence, entraide pis barbecue : MVP !",
    "⭐ Générique d’ouverture, grosses lettres jaunes : {who}.",
    "⭐ Le premier rôle de la semaine : {who}. Quelle performance !"
  ],
  weeklyMvp: [
    "⭐ {who}, MVP de la semaine. Butin légendaire confirmé !",
    "⭐ La première mondiale de l’effort va à {who}, MVP de la semaine !",
    "⭐ Sonnez le cor de guerre : {who}, MVP de la semaine !",
    "⭐ D’Orgrimmar à Hurlevent, ça se dit : {who}, MVP de la semaine !",
    "⭐ Tout le parc fait la file pour te serrer la pince, {who}, MVP de la semaine !",
    "⭐ Ouvrez la glacière : {who}, MVP de la semaine !",
    "⭐ Chapitre sept : {who} prend la semaine. MVP !",
    "⭐ Mettant en vedette {who} dans le rôle de MVP de la semaine."
  ],
  top3: [
    "🏆 Le podium est tombé pis c’est de qualité épique : {names} !",
    "🏆 Quête de groupe [3] complétée : {names}. Les récompenses attendent le trio !",
    "🏆 Les bannières montent pour les champions du mois : {names} !",
    "🏆 Horde, Alliance, tout le monde debout pour {names} !",
    "🏆 La crème du parc, en avant : {names} !",
    "🏆 Trois chaises de camping d’honneur pour {names}. Les meilleures places du parc !",
    "🏆 Dernière bobine, trois noms à l’affiche : {names} !",
    "🏆 Côte à côte, au ralenti : {names} !"
  ],
  badge: [
    "🏅 Ding ! **{name}**, **{threshold} points communautaires** cette saison. Ton badge t’attend dans /community badges. Merci de garder la taverne au chaud !",
    "🏅 Réputation montée ! **{name}**, t’as **{threshold} points communautaires** cette saison. Ton badge est dans /community badges. Merci d’être là !",
    "🏅 Sors ta chaise de camping, **{name}** : **{threshold} points communautaires** cette saison. Ton badge est dans /community badges. Merci, voisin du parc !",
    "🏅 Nouvelle scène : **{name}** entre avec **{threshold} points communautaires** cette saison. Ton badge est dans /community badges. Merci de faire partie de l’histoire !"
  ],
  welcome: [
    "Un aventurier apparaît ! Bienvenue dans {guild}, {mention} ! Les boutons ci-dessous répondent en privé : toi seul vois les réponses.",
    "Pose ta pierre de foyer icitte, {mention} : bienvenue dans {guild} ! Les boutons ci-dessous répondent en privé : toi seul vois les réponses.",
    "Les portes sont ouvertes, {mention} : bienvenue dans {guild} ! Les boutons ci-dessous répondent en privé : toi seul vois les réponses.",
    "Tire-toi une chaise de camping, {mention}, t’es dans {guild} astheure ! Les boutons ci-dessous répondent en privé : toi seul vois les réponses.",
    "Nouveau voisin dans le parc ! Bienvenue dans {guild}, {mention} ! Les boutons ci-dessous répondent en privé : toi seul vois les réponses.",
    "Chapitre un : {mention} entre dans {guild}. Bienvenue ! Les boutons ci-dessous répondent en privé : toi seul vois les réponses."
  ],
  joined: [
    "✅ **{name}** a accepté l’invitation. Quête complétée, bienvenue !",
    "✅ **{name}** porte le tabard astheure. Bienvenue à bord !",
    "✅ **{name}** a rejoint les rangs. Sonnez le cor, bienvenue !",
    "✅ **{name}** s’est installé dans le parc. Bienvenue, voisin !",
    "✅ **{name}** a rejoint la guilde. Que quelqu’un sorte une chaise de camping !",
    "✅ **{name}** est dans la distribution. Bienvenue dans le film !"
  ],
  bossKill: [
    "⚔️ C’est l’heure du butin ! **{boss}** tombe dans {raid}.",
    "⚔️ Un autre trophée pour le hall de la guilde : **{boss}** est à terre dans {raid}.",
    "⚔️ Pour la guilde ! **{boss}** tombe dans {raid} !",
    "⚔️ Même l’autre faction lèverait sa chope : **{boss}** est à terre dans {raid}.",
    "⚔️ Allumez le BBQ, **{boss}** est fini dans {raid} !",
    "⚔️ Sortie au ralenti de {raid}. En arrière, **{boss}** reste à terre."
  ],
  guildRecord: [
    "🏆 Le boss a pas vu venir le chrono : record dans **{dungeon}**, {before} → **{now}** !",
    "🏆 Nouveau record ! L’ancien temps de **{dungeon}** vient d’être désenchanté : {before} → **{now}**",
    "🏆 Chargez ! Record de guilde dans **{dungeon}** : {before} → **{now}** !",
    "🏆 Les tambours de guerre ont doublé la cadence : record dans **{dungeon}**, {before} → **{now}** !",
    "🏆 Plus vite qu’un panier d’épicerie dans la côte du parc : record dans **{dungeon}**, {before} → **{now}** !",
    "🏆 Du ruban gommé pis de l’entraide : record dans **{dungeon}**, {before} → **{now}** !",
    "🏆 Coupez, on la garde : record dans **{dungeon}**, {before} → **{now}** !",
    "🏆 Le char de fuite attendait dehors : record dans **{dungeon}**, {before} → **{now}** !"
  ],
  personalBest: [
    "⭐ Bottes de vitesse équipées : record personnel dans {dungeon} pour {names} !",
    "⭐ Pour la gloire ! Record personnel dans {dungeon} : {names} !",
    "⭐ Les cors sonnent un record personnel dans {dungeon} : {names} !",
    "⭐ Record du parc, version personnelle, dans {dungeon} : {names} !",
    "⭐ La suite bat l’original : record personnel dans {dungeon} pour {names} !",
    "⭐ Une seule prise dans {dungeon}, record personnel : {names} !"
  ],
  rookie: [
    "Nouveau dans la gang : belle première quête, bienvenue !",
    "Nouveau dans la gang : les deux factions te recruteraient. Bienvenue !",
    "Nouveau voisin dans le parc, pis ça part fort. Bienvenue !",
    "Nouveau dans la gang : la chaise de camping est à toi. Bienvenue !",
    "Nouveau dans la gang : toute une scène d’ouverture. Bienvenue !"
  ],
  duelKo: ["K.O. : coup critique !", "K.O. : jusqu’au cimetière !", "K.O. : tambours de guerre !", "K.O. : la roulotte a shaké !", "K.O. : coupez !"],
  duelFled: ["Repli stratégique.", "Parti par la porte d’en arrière.", "Retour à l’auberge."],
  duelUpset: ["Revirement !", "Surprise critique !", "Fin inattendue !"],
  duelSwing: ["Coup critique sur le classement !", "Les tambours ont entendu ça !", "Tout le parc l’a senti passer !", "Nouveau classement, coupez !"],
  duelUpsetLine: [
    "Personne avait ça sur sa carte de bingo !", "Celui qu’on attendait pas a réécrit la fin. Beau combat, les deux !",
    "Cette surprise-là mérite sa chanson de taverne !", "Du balcon de la roulotte aux livres d’histoire !"
  ],
  duelSummaryTitle: ["Ça continue dans l’arène !", "Nouvelles de la taverne !", "Pendant ce temps-là, au parc…", "La bobine suivante !"],
  hallTitle: ["🏆 Ding ! N° {order} au niveau {cap} !", "🏆 N° {order} au niveau {cap} : sonnez les cors !", "🏆 N° {order} au niveau {cap} : party au parc !", "🏆 N° {order} au niveau {cap} : générique !"],
  hallHead: [
    "**{n}** héros au niveau {cap}, par ordre d’arrivée. Ding après ding !",
    "**{n}** au niveau {cap}, par ordre d’arrivée. Le camp de guerre se remplit !",
    "**{n}** au niveau {cap}, par ordre d’arrivée. Le parc est plein de légendes !",
    "**{n}** au niveau {cap}, par ordre d’entrée en scène."
  ],
  anniversary: [
    "🎂 **{name}** fête ses {years} {unit} ! Du gâteau pour tout le raid !",
    "🎂 Sortez les bannières : **{name}** fête ses {years} {unit} !",
    "🎂 **{name}** fête ses {years} {unit}. Party dans le parc !",
    "🎂 **{name}** fête ses {years} {unit}. Même belle distribution, nouvelle saison !"
  ]
};
