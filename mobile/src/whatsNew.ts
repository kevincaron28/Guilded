// "What's new" in Settings (page review 30, 22 December 2026): this version's changes in a few plain lines, in the app itself.
// Update this list in the release PR that bumps the phone app's version.
import type { Lang } from "./i18n";

export const WHATS_NEW: { en: string; fr: string }[] = [
  { en: "Groups has its own tab beside Raids: find or post a dungeon or PvP group in one tap.", fr: "Groupes a son propre onglet à côté de Raids : trouve ou publie un groupe de donjon ou PvP en une touche." },
  { en: "Raid alerts only for raids you signed up for, each with its own switch.", fr: "Alertes de raid seulement pour les raids où tu es inscrit, chacune avec son interrupteur." },
  { en: "Boards: search, class chips and your guild and followed players highlighted.", fr: "Classements : recherche, filtres par classe, ta guilde et les joueurs suivis en évidence." },
  { en: "Players: follow, compare two side by side and see your recent searches.", fr: "Joueurs : suis-en, compare-en deux côte à côte et retrouve tes recherches." },
  { en: "Character pages: a summary, top percent, best per dungeon and duel win rate.", fr: "Pages de personnage : un résumé, le top en %, le meilleur par donjon et le taux de victoire en duel." },
  { en: "News: new and read marks, day headings, topics, saved headlines and share.", fr: "Nouvelles : nouveau et lu, titres par jour, sujets, manchettes gardées et partage." },
  { en: "Me: shortcuts at the top, a shorter character list and a safer Unlink.", fr: "Moi : raccourcis en haut, liste de personnages plus courte et Délier plus sûr." },
  { en: "Badge album: next up, tiers, recently unlocked, search, share and sort.", fr: "Album de badges : prochains, rangs, débloqués récemment, recherche, partage et tri." }
];
export const whatsNew = (lang: Lang): string[] => WHATS_NEW.map((line) => line[lang]);
