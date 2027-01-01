// "What's new" in Settings (page review 30, 22 December 2026): this version's changes in a few plain lines, in the app itself.
// Update this list in the release PR that bumps the phone app's version.
import type { Lang } from "./i18n";

export const WHATS_NEW: { en: string; fr: string }[] = [
  { en: "Post an open raid from the phone: the day, the hours, the loot rule. Everyone in the guild can sign up.", fr: "Publie un raid ouvert depuis le téléphone : le jour, les heures, le butin. Toute la guilde peut s'inscrire." },
  { en: "Raid prep: the supplies for the raid, with \"I'll bring it\".", fr: "Préparation de raid : les provisions du raid, avec « J'en apporte »." },
  { en: "Character pages: your best run of every dungeon this season. Tap a run to open its page.", fr: "Pages de personnage : ta meilleure run de chaque donjon cette saison. Touche une run pour ouvrir sa page." },
  { en: "Leaderboards: dungeons, raids, races, PvP and duels on one page, easier to read.", fr: "Classements : donjons, raids, courses, JcJ et duels sur une seule page, plus faciles à lire." },
  { en: "Gank log: who was ganked, where, and your guild's enemy list.", fr: "Embuscades : qui s'est fait tuer, où, et la liste d'ennemis de ta guilde." },
  { en: "Officers: guild health shows inactive members, classes and who stays.", fr: "Officiers : la santé de la guilde montre les membres inactifs, les classes et qui reste." },
  { en: "Groups has its own tab beside Raids: find or post a dungeon or PvP group in one tap.", fr: "Groupes a son propre onglet à côté de Raids : trouve ou publie un groupe de donjon ou PvP en une touche." },
  { en: "Raid alerts only for raids you signed up for, each with its own switch.", fr: "Alertes de raid seulement pour les raids où tu es inscrit, chacune avec son interrupteur." }
];
export const whatsNew = (lang: Lang): string[] => WHATS_NEW.map((line) => line[lang]);
