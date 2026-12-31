// Words of the 1.3 season track, the codex and the Frostfall event, English and French in tu like the rest of the game.
import type { Lang } from "../i18n";
import { SEASON_OF_FROST, currentSeason } from "./season";
import { gameDay } from "./unlocks";

const S = {
  back: { en: "Back", fr: "Retour" },
  // hub tiles
  seasonTile: { en: "Season of Frost", fr: "Saison du Givre" },
  seasonTileSoon: { en: "Starts {date}", fr: "Commence le {date}" },
  seasonTileTier: { en: "Tier {n}/30", fr: "Palier {n}/30" },
  codexTile: { en: "Codex", fr: "Codex" },
  // season page
  seasonAbout: { en: "A free track earned by playing. Every finished run pays season points; every 100 points opens a tier. Nothing here makes you stronger: titles, frames, hero looks and embers.", fr: "Un parcours gratuit, gagné en jouant. Chaque partie finie donne des points de saison ; chaque 100 points ouvre un palier. Rien ici ne te rend plus fort : des titres, des cadres, des allures et des braises." },
  seasonSoon: { en: "Starts {date}, in {days} days. Come back then: everything you play from that day counts.", fr: "Commence le {date}, dans {days} jours. Reviens à ce moment-là : tout ce que tu joues à partir de ce jour compte." },
  seasonLive: { en: "Ends {date} · {days} days left", fr: "Finit le {date} · encore {days} jours" },
  seasonGrace: { en: "The season is over. Claim the tiers you reached before {date}.", fr: "La saison est finie. Réclame les paliers atteints avant le {date}." },
  seasonPreview: { en: "Preview (development build only)", fr: "Aperçu (version de développement seulement)" },
  tierLine: { en: "Tier {n} of 30", fr: "Palier {n} sur 30" },
  pointsLine: { en: "{into} / 100 points to the next tier · today {today}/{cap}", fr: "{into} / 100 points vers le prochain palier · aujourd'hui {today}/{cap}" },
  trackDone: { en: "Track complete!", fr: "Parcours terminé !" },
  claimAll: { en: "Claim {n}", fr: "Réclamer {n}" },
  claim: { en: "Claim", fr: "Réclamer" },
  claimed: { en: "Claimed", fr: "Réclamé" },
  locked: { en: "Tier {n}", fr: "Palier {n}" },
  rewardEmbers: { en: "{n} embers", fr: "{n} braises" },
  rewardTitleFull: { en: "{name} title", fr: "titre {name}" },
  rewardTitle: { en: "Title: {name}", fr: "Titre : {name}" },
  kindFrame: { en: "Nameplate frame", fr: "Cadre de nom" },
  kindLook: { en: "Hero look", fr: "Allure de héros" },
  kindTitle: { en: "Title", fr: "Titre" },
  howTitle: { en: "How to earn points", fr: "Comment gagner des points" },
  howStage: { en: "Campaign stage: 30 won, 10 lost", fr: "Étape de campagne : 30 gagnée, 10 perdue" },
  howCrypt: { en: "Today's crypt: 40 · practice crypt: 15", fr: "Crypte du jour : 40 · crypte d'entraînement : 15" },
  howWeekly: { en: "Weekly crypt: 60 for the week's first run, then 20", fr: "Crypte de la semaine : 60 pour la première de la semaine, puis 20" },
  howEndless: { en: "Endless Horde: 10, plus 3 a minute (up to 40)", fr: "Horde sans fin : 10, plus 3 par minute (jusqu'à 40)" },
  howCoop: { en: "Co-op: 40 won, 15 lost · raid: 60 won, 20 lost", fr: "Coop : 40 gagné, 15 perdu · raid : 60 gagné, 20 perdu" },
  howEvent: { en: "Frostfall event: 60 won, 20 lost", fr: "Événement Tombée du givre : 60 gagné, 20 perdu" },
  howCap: { en: "Up to {cap} points a day.", fr: "Jusqu'à {cap} points par jour." },
  styleTitle: { en: "Your style", fr: "Ton style" },
  styleNone: { en: "Default", fr: "Par défaut" },
  styleFrameNone: { en: "No frame", fr: "Aucun cadre" },
  styleLookNone: { en: "Plain look", fr: "Allure normale" },
  styleNote: { en: "Your title and frame show on the hub and in party lists; your hero look shows in campaign, Endless Horde and Frostfall fights (the crypts and co-op show the plain hero).", fr: "Ton titre et ton cadre s'affichent sur l'accueil et dans les listes de groupe ; ton allure s'affiche dans la campagne, la Horde sans fin et la Tombée du givre (les cryptes et la coop montrent le héros normal)." },
  lookSoon: { en: "A look dresses your hero: a wash of colour, or a whole painted set.", fr: "Une allure habille ton héros : un voile de couleur, ou un ensemble peint au complet." },
  kindPull: { en: "PULL blast", fr: "Explosion du PULL" },
  stylePullNone: { en: "Usual blast", fr: "Explosion normale" },
  kindCrown: { en: "Crown", fr: "Couronne" },
  styleCrownNone: { en: "No crown", fr: "Sans couronne" },
  // the War Banner pack (game/SupporterCard.tsx)
  packTitle: { en: "War Banner pack", fr: "Pack de l'étendard" },
  packHasTitle: { en: "The Banner Lord title", fr: "Le titre Porte-étendard" },
  packHasFrame: { en: "A golden name frame with a crown and two banners", fr: "Un cadre de nom doré avec une couronne et deux étendards" },
  packHasPull: { en: "Your PULL drops a war banner that cracks the ground, and the banner stands behind you at home", fr: "Ton PULL fait tomber un étendard de guerre qui fend le sol, et il se dresse derrière toi à l'accueil" },
  packHasCrown: { en: "A golden crown on every hero and outfit, and your friends see it too", fr: "Une couronne d'or sur chaque héros et chaque tenue, et tes amis la voient aussi" },
  packFair: { en: "Looks only: nothing here makes you stronger. You pay once, and it helps the game grow.", fr: "Juste pour le style : rien ici ne te rend plus fort. Tu paies une fois, et ça aide le jeu à grandir." },
  packBuy: { en: "Get the pack · {price}", fr: "Obtenir le pack · {price}" },
  packRestore: { en: "Restore my purchase", fr: "Restaurer mon achat" },
  packThanks: { en: "Thank you for supporting Trash Pull! Your banner, crown, frame and title are ready to wear.", fr: "Merci de soutenir Trash Pull ! Ton étendard, ta couronne, ton cadre et ton titre sont prêts à porter." },
  packWear: { en: "Wear the whole set", fr: "Porter tout l'ensemble" },
  packWorn: { en: "Thank you for supporting Trash Pull! You're wearing the whole set.", fr: "Merci de soutenir Trash Pull ! Tu portes tout l'ensemble." },
  packPending: { en: "Google Play is waiting for the payment. The pack opens as soon as it clears.", fr: "Google Play attend le paiement. Le pack s'ouvre dès qu'il est confirmé." },
  packFailed: { en: "The purchase didn't go through. Nothing was charged.", fr: "L'achat n'a pas abouti. Rien n'a été facturé." },
  packNothing: { en: "This Google account hasn't bought it yet.", fr: "Ce compte Google ne l'a pas encore acheté." },
  // the sign-up gift's news on the home (ads/signupReward.ts)
  dragonfireKicker: { en: "Thank you for signing up early", fr: "Merci de t'être inscrit si tôt" },
  dragonfireTitle: { en: "The Dragonfire set is yours", fr: "L'ensemble Feu de dragon est à toi" },
  dragonfireText: { en: "Dragon armor for all nine heroes, a dragon nameplate and a title, only for players who signed up before launch. Change them any time in Settings.", fr: "Une armure de dragon pour les neuf héros, un cadre de nom et un titre, réservés aux joueurs inscrits avant la sortie. Change-les quand tu veux dans les Réglages." },
  dragonfireWear: { en: "Wear it now", fr: "Le porter maintenant" },
  dragonfireLater: { en: "Later", fr: "Plus tard" },
  // codex
  codexAbout: { en: "Every monster you meet, boss you beat and weapon you use goes in the codex. Each first find pays a few embers (up to {cap} a day; the rest waits for the next days).", fr: "Chaque monstre croisé, boss vaincu et arme utilisée entre dans le codex. Chaque première trouvaille donne quelques braises (jusqu'à {cap} par jour ; le reste attend les jours suivants)." },
  codexMonsters: { en: "Monsters", fr: "Monstres" },
  codexBosses: { en: "Bosses", fr: "Boss" },
  codexWeapons: { en: "Weapons", fr: "Armes" },
  codexCount: { en: "{n} of {total}", fr: "{n} sur {total}" },
  codexUnknown: { en: "Not found yet", fr: "Pas encore trouvé" },
  codexMissing: { en: "Still to find", fr: "Encore à trouver" },
  codexOwed: { en: "{n} embers wait for tomorrow.", fr: "{n} braises attendent demain." },
  codexMonsterLine: { en: "{tier} · {where}", fr: "{tier} · {where}" },
  codexRanged: { en: "shoots from afar", fr: "tire de loin" },
  codexFast: { en: "fast", fr: "rapide" },
  codexSlow: { en: "slow", fr: "lent" },
  codexTier0: { en: "Trash", fr: "Menu fretin" },
  codexTier1: { en: "Fodder", fr: "Chair à canon" },
  codexTier2: { en: "Fighter", fr: "Combattant" },
  codexTier3: { en: "Heavy", fr: "Costaud" },
  codexTier4: { en: "Elite", fr: "Élite" },
  codexCrypt: { en: "the daily crypt", fr: "la crypte du jour" },
  codexCryptBoss: { en: "A lord of the daily crypt.", fr: "Un seigneur de la crypte du jour." },
  // event
  eventSoon: { en: "Opens {date}.", fr: "Ouvre le {date}." },
  eventLive: { en: "Until {date}.", fr: "Jusqu'au {date}." },
  eventOver: { en: "Frostfall is over. See you next winter.", fr: "La Tombée du givre est finie. À l'hiver prochain." },
  eventLevel: { en: "Monsters at your hero's level (at least {n}).", fr: "Monstres au niveau de ton héros (au moins {n})." },
  eventHeroLevel: { en: "Level {n} · the frost meets you at level {at}", fr: "Niveau {n} · le givre t'attend au niveau {at}" },
  eventNeedLevel: { en: "Reach level {n} with a hero to join.", fr: "Atteins le niveau {n} avec un héros pour participer." },
  eventNoHero: { en: "Play the campaign first: Frostfall takes your campaign hero.", fr: "Joue d'abord la campagne : la Tombée du givre prend ton héros de campagne." },
  eventStart: { en: "Fight in the frost", fr: "Combattre dans le givre" },
  eventRecord: { en: "Runs {runs} · wins {wins}", fr: "Parties {runs} · victoires {wins}" },
  eventTitleGot: { en: "Title earned: {name}", fr: "Titre gagné : {name}" },
  eventTitleToWin: { en: "Win once for the title {name}", fr: "Gagne une fois pour le titre {name}" },
  eventWon: { en: "Frostfall won!", fr: "Tombée du givre gagnée !" },
  eventLost: { en: "The frost won this time", fr: "Le givre a gagné cette fois" },
  eventGain: { en: "+{p} season points · +{e} embers · +{r} renown", fr: "+{p} points de saison · +{e} braises · +{r} renommée" },
  eventFirstWin: { en: "New title: {name}", fr: "Nouveau titre : {name}" },
  again: { en: "Again", fr: "Encore" },
  // the Frost Crypt event (23 Feb to 8 Mar): the same page as Frostfall, with its own words where Frostfall's speak of frost
  cryptOver: { en: "The Frost Crypt has closed. See you next winter.", fr: "La crypte de givre est fermée. À l'hiver prochain." },
  cryptHeroLevel: { en: "Level {n} · the crypt meets you at level {at}", fr: "Niveau {n} · la crypte t'attend au niveau {at}" },
  cryptNoHero: { en: "Play the campaign first: the Frost Crypt takes your campaign hero.", fr: "Joue d'abord la campagne : la crypte de givre prend ton héros de campagne." },
  cryptStart: { en: "Enter the crypt", fr: "Entrer dans la crypte" },
  cryptWon: { en: "The Warden falls!", fr: "Le Gardien tombe !" },
  cryptLost: { en: "The Warden holds the crypt this time", fr: "Le Gardien garde la crypte cette fois" },
  // run results
  gainSeason: { en: "{name}: +{n} points", fr: "{name} : +{n} points" },
  gainCodex: { en: "Codex: {n} new (+{e} embers)", fr: "Codex : {n} nouveaux (+{e} braises)" }
} satisfies Record<string, { en: string; fr: string }>;

export type SeasonWord = keyof typeof S;

export function sw(lang: Lang, key: SeasonWord, vars?: Record<string, string | number>): string {
  let out: string = S[key][lang];
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.replace(`{${k}}`, String(v));
  return out.replace(/([^.])\.\.(?!\.)/g, "$1."); // a short month ends on a full stop of its own ("23 févr.")
}

/** A local day (YYYY-MM-DD) as a short date: "Feb 9" / "9 févr.". */
export function shortDate(lang: Lang, day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString(lang === "fr" ? "fr-CA" : "en-CA", { month: "short", day: "numeric" });
}

/** A run's season points line, with the season of the day's sign, name and colour ("❄ Season of Frost: +40 points"). */
export function seasonGainLine(lang: Lang, n: number, today: string = gameDay()): { text: string; color: string } {
  const def = currentSeason(today)?.def ?? SEASON_OF_FROST;
  return { text: `${def.mark} ${sw(lang, "gainSeason", { name: def.name[lang], n })}`, color: def.color };
}
