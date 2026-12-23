import { Platform } from "react-native";
import Constants from "expo-constants";
import { t, type CopyKey } from "./i18n";
import { notificationId, type PlannedReminder } from "./reminders";
import { ANSWER_CATEGORY, LATE_ACTION, LATE_CATEGORY, categoryActions } from "./v1/quick/actions";

export { ANSWER_CATEGORY, LATE_ACTION, LATE_CATEGORY };

export interface ReminderSync {
  supported: boolean;
  granted: boolean;
  scheduled: number;
  error?: string;
}

/**
 * Two Android channels, so a member can set each one's sound in the phone's settings: "raids" (kept for older builds) for raid
 * reminders and alerts, and "help", louder, for a guildmate's call for help, which is useless a quarter of an hour later.
 */
async function ensureChannels(Notifications: typeof import("expo-notifications")): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync("raids", { name: "Raids & reminders", importance: Notifications.AndroidImportance.DEFAULT });
  await Notifications.setNotificationChannelAsync("help", { name: "Calls for help", importance: Notifications.AndroidImportance.HIGH });
}

/**
 * Action buttons on raid notifications (v1/quick/actions.ts): reminders within two hours get Coming, Late, Can't come ("Late"
 * marks me late, page review 36: without opening the app); the other reminders and "new raid" pushes get Coming, Maybe and Can't come.
 */
/** Which reminders carry the "Running late" button: only the ones close to the start. */
export const carriesLateAction = (leadMs: number | undefined): boolean => typeof leadMs === "number" && leadMs <= 2 * 60 * 60 * 1000;

async function ensureLateCategory(Notifications: typeof import("expo-notifications"), lang: "en" | "fr"): Promise<boolean> {
  try {
    await Notifications.setNotificationCategoryAsync(LATE_CATEGORY, categoryActions(LATE_CATEGORY, lang));
    // The answer-only category is best effort: a failure there must not take the Late button away.
    try { await Notifications.setNotificationCategoryAsync(ANSWER_CATEGORY, categoryActions(ANSWER_CATEGORY, lang)); } catch { /* keep Late */ }
    return true;
  } catch { return false; }
}

let revision = 0;
let queue: Promise<unknown> = Promise.resolve();

// Serialize OS mutations; a superseded enable must never run after disable/logout.
export function syncRaidReminders(enabled: boolean, reminders: PlannedReminder[], guildDiscordId = "", lang: "en" | "fr" = "en"): Promise<ReminderSync> {
  const request = ++revision;
  const work = async (): Promise<ReminderSync> => {
    if (Platform.OS === "web") return { supported: false, granted: false, scheduled: 0 };
    try {
      const Notifications = await import("expo-notifications");
      Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });
      if (request !== revision) return { supported: true, granted: false, scheduled: 0 };
      await ensureChannels(Notifications);
      // Registered even when on-device reminders are off: the server's 60-minute push names the same category.
      const lateButton = await ensureLateCategory(Notifications, lang);
      // Keep the previous calendar if permission lookup fails. Cancellation happens only once
      // the replacement is valid, or when the owner explicitly disables reminders.
      let granted = !enabled;
      if (enabled) {
        granted = (await Notifications.getPermissionsAsync()).granted;
        if (!granted) granted = (await Notifications.requestPermissionsAsync()).granted;
      }
      if (request !== revision) return { supported: true, granted, scheduled: 0 };
      const existing = await Notifications.getAllScheduledNotificationsAsync();
      for (const item of existing.filter((item) => item.identifier.startsWith("guilded-raid-"))) await Notifications.cancelScheduledNotificationAsync(item.identifier);
      if (!enabled || !granted) return { supported: true, granted, scheduled: 0 };
      let scheduled = 0;
      for (const reminder of reminders) {
        if (request !== revision) break;
        if (Date.parse(reminder.fireAt) <= Date.now()) continue;
        await Notifications.scheduleNotificationAsync({
          identifier: notificationId(reminder.id, reminder.leadMs),
          content: { title: reminder.title, body: reminder.body, data: { type: "raid", raidId: reminder.id, guildDiscordId },
            ...(lateButton ? { categoryIdentifier: carriesLateAction(reminder.leadMs) ? LATE_CATEGORY : ANSWER_CATEGORY } : {}) },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(reminder.fireAt), channelId: "raids" }
        });
        scheduled++;
      }
      return { supported: true, granted, scheduled };
    } catch {
      return { supported: true, granted: false, scheduled: 0, error: "Notifications could not be updated. Retry or check phone settings." };
    }
  };
  const result = queue.then(work, work);
  queue = result;
  return result;
}

/**
 * Page review 17: the My week reminder the evening before reset, on this phone only. `at` null (or off) cancels it.
 * Asks for notification permission only when it is turned on; returns whether one is scheduled.
 */
export function syncWeekReminder(at: number | null, title: string, body: string | null, ask = false): Promise<boolean> {
  const work = async (): Promise<boolean> => {
    if (Platform.OS === "web") return false;
    try {
      const Notifications = await import("expo-notifications");
      await Notifications.cancelScheduledNotificationAsync(WEEK_REMINDER_ID).catch(() => undefined);
      if (at === null || !body || at <= Date.now()) return false;
      let granted = (await Notifications.getPermissionsAsync()).granted;
      if (!granted && ask) granted = (await Notifications.requestPermissionsAsync()).granted;
      if (!granted) return false;
      await ensureChannels(Notifications);
      await Notifications.scheduleNotificationAsync({
        identifier: WEEK_REMINDER_ID,
        content: { title, body, data: { type: "week" } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at), channelId: "raids" }
      });
      return true;
    } catch { return false; }
  };
  const result = queue.then(work, work);
  queue = result;
  return result;
}
const WEEK_REMINDER_ID = "guilded-week-reminder";

/** Why push could not be set up. `needsSettings` means Android will not ask again: the member must allow notifications in phone settings. */
export class PushSetupError extends Error {
  constructor(readonly key: CopyKey, readonly needsSettings = false) { super(t("en", key)); this.name = "PushSetupError"; }
}

/**
 * The Expo push token for this phone, asking for notification permission first (Android 13+ shows the POST_NOTIFICATIONS
 * prompt once a channel exists, so the channels are created before asking). Throws PushSetupError with the copy key of a
 * sentence the Alerts tab shows in the member's language. `quiet`: never show the permission prompt (background upkeep).
 */
export async function pushToken(quiet = false): Promise<string> {
  if (Platform.OS === "web") throw new PushSetupError("pushNeedsInstall");
  const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
  if (typeof projectId !== "string" || !projectId) throw new PushSetupError("pushNotLinked");
  const Notifications = await import("expo-notifications");
  await ensureChannels(Notifications);
  let permission = await Notifications.getPermissionsAsync();
  if (!quiet && !permission.granted && permission.canAskAgain !== false) permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) throw new PushSetupError("pushPermissionOff", permission.canAskAgain === false);
  try { return (await Notifications.getExpoPushTokenAsync({ projectId })).data; }
  catch { throw new PushSetupError("pushNotInBuild"); }
}

/** Page review 29: one local notification now, so a member can check that the phone shows Guilded's. False when not allowed. */
export async function sendTestNotification(title: string, body: string): Promise<boolean> {
  if (Platform.OS === "web") return false;
  try {
    const Notifications = await import("expo-notifications");
    let granted = (await Notifications.getPermissionsAsync()).granted;
    if (!granted) granted = (await Notifications.requestPermissionsAsync()).granted;
    if (!granted) return false;
    await ensureChannels(Notifications);
    await Notifications.scheduleNotificationAsync({ content: { title, body, data: { type: "test" } }, trigger: Platform.OS === "android" ? { channelId: "raids" } : null });
    return true;
  } catch { return false; }
}

/**
 * Page review 36: the short note after a raid answered from a notification's button ("Saved: you're in for …"), or that it
 * could not be saved. `data` makes the note open that raid when tapped. Never asks for permission (the answered push proves it).
 */
export async function showQuickNote(note: { title: string; body: string }, data?: Record<string, unknown>): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const Notifications = await import("expo-notifications");
    await ensureChannels(Notifications);
    await Notifications.scheduleNotificationAsync({
      content: { title: note.title, ...(note.body ? { body: note.body } : {}), data: { ...(data ?? {}), quickNote: true } },
      trigger: Platform.OS === "android" ? { channelId: "raids" } : null
    });
  } catch { /* the answer itself was handled; a missing note is not an error */ }
}
