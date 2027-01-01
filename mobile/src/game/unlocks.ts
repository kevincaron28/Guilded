// Trash Pull's calendar (owner, 24 December 2026: "plan the raids at certain dates so nothing needs extra work"): one build
// carries everything, and each part opens by itself on its day. The days below are built in; the website can move one without a
// new Play upload (site/trash-pull-calendar.json, read by game/calendarSync.ts), and a phone that is offline keeps the last
// days it read. Nothing here touches the daily crypt.
//
// Three rules keep dated openings safe:
// - A wrong phone clock: gameNow() corrects the clock from the website's own time whenever the phone has been online since the
//   game started. Offline, the phone's clock counts; the most a wrong clock does is open something early on that phone.
// - Co-op: a phone's date never changes what a party run does. A raid's opening only decides who may pick it (the leader, the
//   quick match, the AI allies): a member whose day has not turned yet still joins and fights. The new weapons join a party run
//   only when every seat says they are open for it (coop/party.ts reads the seats, never the clock).
// - Nobody loses what they had: an account that had won a raid boss before the calendar keeps the raids that were open then.
import type { Text } from "../play/engine";
import { dayKey } from "../campaign/bounties";

export type UnlockId = "raid_roost" | "raid_crown" | "raid_court" | "arsenal" | "codex" | "keys" | "powers" | "hardcore";
export interface UnlockDef { id: UnlockId; day: string; name: Text; text: Text }

const t = (en: string, fr: string): Text => ({ en, fr });

/** What opens by itself, oldest first. `day` is the first local day it is open. */
export const UNLOCKS: UnlockDef[] = [
  // open from the launch version on (Kevin, 28 December 2026: "make the new classes for 1.3.4"); in the calendar so the website can close
  // them without a new Play upload
  { id: "powers", day: "2026-12-26", name: t("Class powers", "Pouvoirs de classe"), text: t("Each class gets a power of its own, and its own way to end the PULL.", "Chaque classe reçoit son propre pouvoir et sa propre façon de finir le PULL.") },
  { id: "raid_roost", day: "2027-01-25", name: t("Raid: Obsidra's Roost", "Raid : Le perchoir d'Obsidra"), text: t("A black dragon, her keepers and far too many whelps. Level 60, with friends or AI allies.", "Une dragonne noire, ses gardiens et beaucoup trop de dragonnets. Niveau 60, entre amis ou avec des alliés IA.") },
  { id: "arsenal", day: "2027-02-09", name: t("Four new weapons", "Quatre nouvelles armes"), text: t("Four weapons with their awakenings and two relics join your level-up cards.", "Quatre armes avec leur éveil et deux reliques rejoignent tes cartes de niveau.") },
  { id: "codex", day: "2027-02-09", name: t("The Codex", "Le Codex"), text: t("Every monster, boss and weapon you meet, with embers for each discovery.", "Chaque monstre, boss et arme que tu croises, avec des braises à chaque découverte.") },
  { id: "raid_crown", day: "2027-02-23", name: t("Raid: The Hollow Crown", "Raid : La Couronne creuse"), text: t("The last king never died, and his court is waiting. Level 60, with friends or AI allies.", "Le dernier roi n'est jamais mort, et sa cour attend. Niveau 60, entre amis ou avec des alliés IA.") },
  { id: "raid_court", day: "2027-03-09", name: t("Raid: The Sunken Court", "Raid : La Cour engloutie"), text: t("A drowned palace and a queen who still holds audience. Level 60, with friends or AI allies.", "Un palais englouti et une reine qui donne encore audience. Niveau 60, entre amis ou avec des alliés IA.") },
  { id: "keys", day: "2027-03-09", name: t("Keyed dungeons", "Donjons à clé"), text: t("A key that climbs with every win, and new twists each week. For heroes who opened Heroic.", "Une clé qui monte à chaque victoire et de nouvelles surprises chaque semaine. Pour les héros qui ont ouvert l'Héroïque.") },
  // around Season 2, as its plan says (docs/plans/TRASH_PULL_HARDCORE.md)
  { id: "hardcore", day: "2027-04-06", name: t("Hardcore heroes", "Héros Hardcore"), text: t("A second set of heroes who live once. Find them on the Heroes page.", "Un deuxième groupe de héros qui ne vivent qu'une fois. Ils sont à la page des héros.") }
];

// ---- today ----

/** A phone clock this close to the website's is left alone. */
export const CLOCK_SLACK_MS = 10 * 60_000;
let offset = 0;
/** The website's time, read from an answer it just sent: a phone clock more than a few minutes off is corrected from now on. */
export function trustClock(serverMs: number, phoneMs: number = Date.now()): void {
  if (!Number.isFinite(serverMs)) return;
  const d = serverMs - phoneMs;
  offset = Math.abs(d) > CLOCK_SLACK_MS ? d : 0;
}
export const gameNow = (): Date => new Date(Date.now() + offset);
/** Today for the calendar, the events and the season: the player's local day. */
export const gameDay = (): string => dayKey(gameNow());

// ---- open or not ----

let preview = false;
/** Opens everything whatever the day: development builds (game/seasonRun.ts), the balance scripts and tests. */
export function previewUnlocks(on: boolean): void { preview = on; }

export const unlockDef = (id: UnlockId): UnlockDef => UNLOCKS.find((u) => u.id === id)!;
export const unlocked = (id: UnlockId, today: string = gameDay()): boolean => preview || today >= unlockDef(id).day;

/** Which raids wait for a day (the first raid is always open). */
const RAID_GATE: Record<string, UnlockId> = { obsidraroost: "raid_roost", hollowcrown: "raid_crown", sunkencourt: "raid_court" };
/** The raids testers could already play before the calendar. */
const OLD_RAIDS = new Set(["obsidraroost", "hollowcrown"]);
/** What waits before this raid can be picked, or null when it is open. `veteran`: the account won a raid boss before the calendar. */
export function raidGate(zoneId: string, veteran: boolean, today: string = gameDay()): UnlockDef | null {
  const id = RAID_GATE[zoneId];
  if (!id || unlocked(id, today) || (veteran && OLD_RAIDS.has(zoneId))) return null;
  return unlockDef(id);
}
export const raidVeteran = (a: { oldRaids?: boolean | undefined } | null | undefined): boolean => a?.oldRaids === true;

/** What opened in the last `days` days, newest first (the hub's "just opened" card), and what opens next. */
export function justOpened(today: string, days = 10): UnlockDef[] {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
  return UNLOCKS.filter((u) => u.day <= today && u.day > from).reverse();
}
