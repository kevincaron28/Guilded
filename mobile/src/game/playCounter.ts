// Trash Pull 1.1: anonymous play counts (Kevin, 22 December 2026: "Add the counter"). The phone keeps how many times each
// event happened since its last send and sends only those numbers to POST /api/v1/trashpull/count: no account id, no device
// id, no name. "new", "d1" and "d7" are worked out here from the phone's own first-open day, so the server never needs to
// know which phone came back. Off in Settings stops it and drops anything not sent yet. Only the game counts, never Guilded.
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";

/** The road's zones, 1 to 8: a normal fight won or lost there. */
type ZoneNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type PlayEvent = "new" | "open" | "d1" | "d7" | "camp_start" | "camp_win" | "camp_loss" | "camp_first_win" | "coop_start" | "coop_end" | "crypt_end" | "remind_on"
  | `camp_win_z${ZoneNumber}` | `camp_loss_z${ZoneNumber}`;

const QUEUE = "trashpull.counter.queue";
const OFF = "trashpull.counter.off";
const FIRST = "trashpull.counter.first";
const LAST = "trashpull.counter.last";
const isGame = (): boolean => Constants.expoConfig?.extra?.["variant"] === "game";

/** The phone's local calendar day, YYYY-MM-DD. */
export function localDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const daysBetween = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** What an app open counts: always "open" once a day, plus "new" on the first ever, "d1" and "d7" on those days after it. */
export function openEvents(first: string | null, last: string | null, today: string): PlayEvent[] {
  if (last === today) return [];
  if (!first) return ["new", "open"];
  const out: PlayEvent[] = ["open"];
  const since = daysBetween(first, today);
  if (since === 1) out.push("d1");
  if (since === 7) out.push("d7");
  return out;
}

export function addToQueue(queue: Record<string, number>, events: readonly PlayEvent[]): Record<string, number> {
  const next = { ...queue };
  for (const e of events) next[e] = Math.min(200, (next[e] ?? 0) + 1);
  return next;
}

/**
 * What a finished campaign fight counts: won or lost; for a normal fight (Heroic and keyed ones are played for more, not to go
 * on) the zone it was in too, so we can see where players get stuck; and a phone's very first win in the first fight of all.
 * `zone` is its place on the road, from 0. Leaving a fight counts as losing it.
 */
export function fightEvents(f: { won: boolean; zone: number; stage: number; hard: boolean; firstEver: boolean }): PlayEvent[] {
  const out: PlayEvent[] = [f.won ? "camp_win" : "camp_loss"];
  if (!f.hard && f.zone >= 0 && f.zone < 8) out.push(`camp_${f.won ? "win" : "loss"}_z${(f.zone + 1) as ZoneNumber}`);
  if (f.won && f.firstEver && f.zone === 0 && f.stage === 0) out.push("camp_first_win");
  return out;
}

async function readQueue(): Promise<Record<string, number>> {
  try {
    const raw = JSON.parse((await AsyncStorage.getItem(QUEUE)) ?? "{}") as unknown;
    if (!raw || typeof raw !== "object") return {};
    return Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter((e): e is [string, number] => typeof e[1] === "number" && e[1] > 0));
  } catch { return {}; }
}

let chain: Promise<unknown> = Promise.resolve();
const serial = <T>(work: () => Promise<T>): Promise<T> => { const next = chain.then(work, work); chain = next.catch(() => undefined); return next; };

export async function counterOn(): Promise<boolean> {
  try { return (await AsyncStorage.getItem(OFF)) !== "1"; } catch { return true; }
}
export function setCounterOn(on: boolean): Promise<void> {
  return serial(async () => {
    try { if (on) await AsyncStorage.removeItem(OFF); else { await AsyncStorage.setItem(OFF, "1"); await AsyncStorage.removeItem(QUEUE); } } catch { /* not kept */ }
  });
}

/** Counts events on the phone (sent later by flushCounts). Does nothing in Guilded or when the player turned it off. */
export function countPlay(...events: PlayEvent[]): Promise<void> {
  if (!isGame() || !events.length) return Promise.resolve();
  return serial(async () => {
    if (!(await counterOn())) return;
    try { await AsyncStorage.setItem(QUEUE, JSON.stringify(addToQueue(await readQueue(), events))); } catch { /* lost */ }
  });
}

/** An app open: counts "open" (once a day) and the return days. */
export function countOpen(now = new Date()): Promise<void> {
  if (!isGame()) return Promise.resolve();
  return serial(async () => {
    const today = localDay(now);
    let stored: [string | null, string | null];
    try { stored = await Promise.all([AsyncStorage.getItem(FIRST), AsyncStorage.getItem(LAST)]); } catch { return; }
    const [first, last] = stored;
    const events = openEvents(first, last, today);
    try { if (!first) await AsyncStorage.setItem(FIRST, today); await AsyncStorage.setItem(LAST, today); } catch { return; }
    if (!events.length || !(await counterOn())) return;
    try { await AsyncStorage.setItem(QUEUE, JSON.stringify(addToQueue(await readQueue(), events))); } catch { /* lost */ }
  });
}

/** Sends what is queued; keeps it for next time when the server can't be reached. */
export function flushCounts(origin: string): Promise<void> {
  if (!isGame()) return Promise.resolve();
  return serial(async () => {
    if (!(await counterOn())) return;
    const counts = await readQueue();
    if (!Object.keys(counts).length) return;
    try {
      const res = await fetch(`${origin.replace(/\/$/, "")}/api/v1/trashpull/count`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ counts }) });
      if (res.ok || res.status === 400) await AsyncStorage.removeItem(QUEUE);
    } catch { /* offline: try again next time */ }
  });
}
