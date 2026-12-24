// Words of the 1.3 season track, the codex and the Frostfall event, English and French in tu like the rest of the game.
import type { Lang } from "../i18n";

const S = {
  back: { en: "Back", fr: "Retour" },
  // hub tiles
  seasonTile: { en: "Season of Frost", fr: "Saison du Givre" },
  seasonTileSoon: { en: "Starts {date}", fr: "Commence le {date}" },
  seasonTileLive: { en: "Tier {n}/30 · {open} to claim", fr: "Palier {n}/30 · {open} à réclamer" },
  seasonTileLiveNone: { en: "Tier {n}/30 · ends in {days} d", fr: "Palier {n}/30 · fin dans {days} j" },
  seasonTileGrace: { en: "Season over: claim by {date}", fr: "Saison finie : réclame avant le {date}" },
  codexTile: { en: "Codex", fr: "Codex" },
  codexTileSub: { en: "{n} of {total} found", fr: "{n} sur {total} trouvés" },
  eventTile: { en: "Frostfall event", fr: "Événement Tombée du givre" },
  eventTileSub: { en: "Icy ground, a title to win · until {date}", fr: "Sol glacé, un titre à gagner · jusqu'au {date}" },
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
  lookSoon: { en: "Painted class looks are coming later; this one is a colour wash over your hero.", fr: "Les allures peintes par classe arrivent plus tard ; celle-ci est un voile de couleur sur ton héros." },
  // codex
  codexAbout: { en: "Every monster you meet, boss you beat and weapon you use goes in the codex. Each first find pays a few embers (up to {cap} a day; the rest waits for the next days).", fr: "Chaque monstre croisé, boss vaincu et arme utilisée entre dans le codex. Chaque première trouvaille donne quelques braises (jusqu'à {cap} par jour ; le reste attend les jours suivants)." },
  codexMonsters: { en: "Monsters", fr: "Monstres" },
  codexBosses: { en: "Bosses", fr: "Boss" },
  codexWeapons: { en: "Weapons", fr: "Armes" },
  codexCount: { en: "{n} of {total}", fr: "{n} sur {total}" },
  codexUnknown: { en: "Not found yet", fr: "Pas encore trouvé" },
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
  cryptTile: { en: "Frost Crypt event", fr: "Événement Crypte de givre" },
  cryptTileSub: { en: "The Hoarfrost Warden, a title to win · until {date}", fr: "Le Gardien du frimas, un titre à gagner · jusqu'au {date}" },
  cryptOver: { en: "The Frost Crypt has closed. See you next winter.", fr: "La crypte de givre est fermée. À l'hiver prochain." },
  cryptHeroLevel: { en: "Level {n} · the crypt meets you at level {at}", fr: "Niveau {n} · la crypte t'attend au niveau {at}" },
  cryptNoHero: { en: "Play the campaign first: the Frost Crypt takes your campaign hero.", fr: "Joue d'abord la campagne : la crypte de givre prend ton héros de campagne." },
  cryptStart: { en: "Enter the crypt", fr: "Entrer dans la crypte" },
  cryptWon: { en: "The Warden falls!", fr: "Le Gardien tombe !" },
  tideTile: { en: "Tidebreak", fr: "Brise-marée" },
  tideTileSub: { en: "Sunken Court bosses {n}/4 · until {date}", fr: "Boss de la Cour engloutie {n}/4 · jusqu'au {date}" },
  cupTile: { en: "Key Cup", fr: "Coupe des clés" },
  cupTileSub: { en: "Best key {n} · win key {goal} for the frame · until {date}", fr: "Meilleure clé {n} · gagne la clé {goal} pour le cadre · jusqu'au {date}" },
  cupTileGot: { en: "Best key {n} · frame earned · until {date}", fr: "Meilleure clé {n} · cadre gagné · jusqu'au {date}" },
  cryptLost: { en: "The Warden holds the crypt this time", fr: "Le Gardien garde la crypte cette fois" },
  // run results
  gainSeason: { en: "Season of Frost: +{n} points", fr: "Saison du Givre : +{n} points" },
  gainCodex: { en: "Codex: {n} new (+{e} embers)", fr: "Codex : {n} nouveaux (+{e} braises)" }
} satisfies Record<string, { en: string; fr: string }>;

export type SeasonWord = keyof typeof S;

export function sw(lang: Lang, key: SeasonWord, vars?: Record<string, string | number>): string {
  let out: string = S[key][lang];
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.replace(`{${k}}`, String(v));
  return out;
}

/** A local day (YYYY-MM-DD) as a short date: "Feb 9" / "9 févr.". */
export function shortDate(lang: Lang, day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString(lang === "fr" ? "fr-CA" : "en-CA", { month: "short", day: "numeric" });
}
