// The weekly crypt race on the phone (docs/plans/TRASH_PULL_RACE.md; the bot's part is src/services/trash-pull-race.ts): its words, its
// titles, and the finished try that has not reached the bot yet, kept on the phone until it has.
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Account } from "../campaign/account";
import type { CoopLink, RaceRefusal, RaceView } from "../coop/relay";
import type { Lang } from "../i18n";
import { grantCosmetic } from "./cosmetics";

const KEY = "trashpull.race.pending.v1";
/** A finished try on its way: whose, which, and its log. */
export interface PendingTry { player: string; id: string; log: string }

export function parsePending(text: string | null): PendingTry | null {
  try {
    const r = JSON.parse(text ?? "null") as Partial<PendingTry> | null;
    return r && typeof r.player === "string" && typeof r.id === "string" && typeof r.log === "string" ? { player: r.player, id: r.id, log: r.log } : null;
  } catch { return null; }
}
export const readPending = async (): Promise<PendingTry | null> => { try { return parsePending(await AsyncStorage.getItem(KEY)); } catch { return null; } };

/** Keeps a finished try, then hands it in. Null: the bot was out of reach, and the try goes with the next sign-in. */
export async function handIn(link: Pick<CoopLink, "me" | "endRace">, t: PendingTry): Promise<{ score: number } | RaceRefusal | null> {
  try { await AsyncStorage.setItem(KEY, JSON.stringify(t)); } catch { /* a full phone: it still goes out now */ }
  return deliver(link, t);
}
async function deliver(link: Pick<CoopLink, "me" | "endRace">, t: PendingTry): Promise<{ score: number } | RaceRefusal | null> {
  if (link.me?.id !== t.player) return null;
  const end = await link.endRace(t.id, t.log);
  // answered, whatever the answer: another try may have been kept since
  if (end !== null && (await readPending())?.id === t.id) { try { await AsyncStorage.removeItem(KEY); } catch { /* sent again, the same answer */ } }
  return end;
}
/** A try kept from before: sent once the phone is signed in again. */
export async function sendPending(link: Pick<CoopLink, "me" | "endRace">): Promise<void> {
  const t = await readPending();
  if (t) await deliver(link, t);
}

/** Scored tries in a finished week for its title, and the places that win the other one. */
export const RACER_TRIES = 3, CHAMPION_PLACES = 3;
/** Gives the titles of a finished week. Returns the best one given now, or null. */
export function raceTitles(a: Account, last: RaceView["last"]): "crypt_racer" | "crypt_champion" | null {
  if (!last || last.runs < RACER_TRIES) return null;
  const won = (last.place <= CHAMPION_PLACES ? ["crypt_champion", "crypt_racer"] as const : ["crypt_racer"] as const).filter((id) => !a.cosmetics?.titles.includes(id));
  for (const id of won) grantCosmetic(a, "title", id);
  return won[0] ?? null;
}

/** "3 d 4 h", "5 h 12 min" or "8 min" until the race ends. */
export function raceLeft(lang: Lang, ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60_000)), h = Math.floor(min / 60), d = Math.floor(h / 24);
  return d ? `${d} ${lang === "fr" ? "j" : "d"} ${h % 24} h` : h ? `${h} h ${min % 60} min` : `${min} min`;
}

const WORDS = {
  title: { en: "Weekly race", fr: "Course de la semaine" },
  door: { en: "This week: {hero}. {n} tries left.", fr: "Cette semaine : {hero}. Essais restants : {n}." },
  doorDone: { en: "All your tries are in. {total} points.", fr: "Tous tes essais sont joués. {total} points." },
  doorPlain: { en: "One crypt and one class for everyone.", fr: "Une crypte et une classe pour tous." },
  rules: { en: "Same crypt and same class for everyone. Ten tries count, and your best three add up.", fr: "Même crypte et même classe pour tous. Dix essais comptent, et tes trois meilleurs s'additionnent." },
  mine: { en: "My best three", fr: "Mes trois meilleurs" },
  place: { en: "Place {n} of {of}", fr: "Place {n} sur {of}" },
  none: { en: "No try yet.", fr: "Pas encore d'essai." },
  go: { en: "Race", fr: "Course" },
  goSub: { en: "Counts. {n} of {max} tries left.", fr: "Ça compte. Essais restants : {n} sur {max}." },
  noneLeft: { en: "No tries left. A new race starts Monday.", fr: "Plus d'essais. Une nouvelle course commence lundi." },
  practice: { en: "Practise", fr: "S'entraîner" },
  practiceSub: { en: "The same crypt, as often as you like. It doesn't count.", fr: "La même crypte, autant que tu veux. Ça ne compte pas." },
  board: { en: "This week", fr: "Cette semaine" },
  empty: { en: "Nobody has raced yet. Be the first.", fr: "Personne n'a encore couru. Sois le premier nom du tableau." },
  friend: { en: "Friend", fr: "Ami" },
  prize: { en: "Three tries give the title Crypt Racer when the week ends. The first three places become Crypt Champion.", fr: "Trois essais donnent le titre Coureur de crypte à la fin de la semaine. Les trois premières places deviennent Champion de la crypte." },
  last: { en: "Last week: place {n} of {of}", fr: "Semaine dernière : place {n} sur {of}" },
  scored: { en: "{score} points, counted.", fr: "{score} points, c'est compté." },
  kept: { en: "Your try is safe on this phone. It's sent when you're back online.", fr: "Ton essai est gardé sur ce téléphone. Il part dès que tu es en ligne." },
  offline: { en: "The race needs a connection. Try again in a moment.", fr: "La course a besoin d'une connexion. Réessaie dans un instant." },
  version: { en: "Update Trash Pull to race.", fr: "Mets Trash Pull à jour pour courir." },
  closed: { en: "The race is closed right now.", fr: "La course est fermée pour le moment." },
  refused: { en: "That try couldn't be counted.", fr: "Cet essai n'a pas pu être compté." },
  late: { en: "That try came in after the week ended.", fr: "Cet essai est arrivé après la fin de la semaine." }
} as const;
export type RaceWord = keyof typeof WORDS;
export function rw(lang: Lang, key: RaceWord, vars: Record<string, string | number> = {}): string {
  return WORDS[key][lang].replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""));
}
export const refusalWord = (e: RaceRefusal): RaceWord => (e === "closed" || e === "version" || e === "late" ? e : e === "tries" ? "noneLeft" : "refused");
