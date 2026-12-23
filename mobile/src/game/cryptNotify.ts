// Schedules Trash Pull's crypt reminders on the phone (cryptReminders.ts plans them). The choice is kept on the phone:
// unset (never asked), "off", or the hour picked. Only identifiers with REMINDER_PREFIX are ever cancelled, so nothing else
// scheduled on the phone is touched.
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Lang } from "../i18n";
import { dayKey, previousDay } from "../play/engine";
import { readCryptDays, streakOfDays } from "../play/save";
import { REMINDER_PREFIX, isReminderHour, planCryptReminders, type ReminderHour } from "./cryptReminders";
import { countPlay } from "./playCounter";

const KEY = "trashpull.reminders";

/** undefined = never asked; null = turned off; a number = on at that hour. */
export type ReminderChoice = ReminderHour | null | undefined;

export async function readReminderChoice(): Promise<ReminderChoice> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw === null) return undefined;
    if (raw === "off") return null;
    const hour = Number(raw);
    return isReminderHour(hour) ? hour : null;
  } catch { return undefined; }
}

async function writeReminderChoice(choice: ReminderHour | null): Promise<void> {
  try { await AsyncStorage.setItem(KEY, choice === null ? "off" : String(choice)); } catch { /* not kept */ }
}

let queue: Promise<unknown> = Promise.resolve();

/** Replaces the scheduled crypt reminders with a fresh plan (none when off). Returns whether reminders are on and allowed. */
export function syncCryptReminders(lang: Lang, ask = false): Promise<boolean> {
  const work = async (): Promise<boolean> => {
    if (Platform.OS === "web") return false;
    const choice = await readReminderChoice();
    try {
      const Notifications = await import("expo-notifications");
      Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });
      let granted = false;
      if (typeof choice === "number") {
        granted = (await Notifications.getPermissionsAsync()).granted;
        if (!granted && ask) granted = (await Notifications.requestPermissionsAsync()).granted;
      }
      const existing = await Notifications.getAllScheduledNotificationsAsync();
      for (const item of existing.filter((n) => n.identifier.startsWith(REMINDER_PREFIX))) await Notifications.cancelScheduledNotificationAsync(item.identifier);
      if (typeof choice !== "number" || !granted) return false;
      if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("crypt", { name: lang === "fr" ? "Crypte du jour" : "Daily crypt", importance: Notifications.AndroidImportance.DEFAULT });
      const days = await readCryptDays();
      const today = dayKey(new Date());
      const plan = planCryptReminders({ now: new Date(), hour: choice, doneDays: days, streak: streakOfDays(days, today, previousDay).current, lang });
      for (const r of plan) {
        await Notifications.scheduleNotificationAsync({
          identifier: r.id,
          content: { title: r.title, body: r.body, data: { type: "crypt", day: r.day } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.fireAt, channelId: "crypt" }
        });
      }
      return true;
    } catch { return false; }
  };
  const next = queue.then(work, work);
  queue = next.catch(() => undefined);
  return next;
}

/** The player picked an hour or turned reminders off. Turning on asks the phone's permission once. */
export async function setReminderChoice(choice: ReminderHour | null, lang: Lang): Promise<boolean> {
  const before = await readReminderChoice();
  await writeReminderChoice(choice);
  const on = await syncCryptReminders(lang, choice !== null);
  // One anonymous "reminders turned on" count, only when they go from off to on and the phone allows them.
  if (on && choice !== null && typeof before !== "number") void countPlay("remind_on");
  return on;
}

/** Calls `open` when the player taps a crypt reminder, also one that launched the game. Returns the unsubscribe. */
export function onCryptReminderOpened(open: () => void): () => void {
  if (Platform.OS === "web") return () => {};
  let sub: { remove: () => void } | null = null;
  let live = true;
  const isCrypt = (data: unknown) => !!data && typeof data === "object" && (data as { type?: unknown }).type === "crypt";
  void import("expo-notifications").then(async (Notifications) => {
    if (!live) return;
    sub = Notifications.addNotificationResponseReceivedListener((r) => { if (isCrypt(r.notification.request.content.data)) open(); });
    const last = await Notifications.getLastNotificationResponseAsync().catch(() => null);
    if (live && last && isCrypt(last.notification.request.content.data)) open();
  }).catch(() => {});
  return () => { live = false; sub?.remove(); };
}
