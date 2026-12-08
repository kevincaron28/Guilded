// Cloud save: the campaign and the account (Hall, renown, Heat) copied to the player's online account, so a new phone can
// take them back. Uploaded when the player comes back to the menu and something changed.
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEYS = { campaign: "trashpull.campaign.v1", account: "trashpull.account.v1" } as const;

export async function snapshot(): Promise<string | null> {
  try {
    const [campaign, account] = await Promise.all([AsyncStorage.getItem(KEYS.campaign), AsyncStorage.getItem(KEYS.account)]);
    if (!campaign) return null;
    return JSON.stringify({ v: 1, campaign, account });
  } catch { return null; }
}

/** What a cloud save holds, for the "replace this phone's progress?" question. */
export function describe(data: string): { heroes: number; best: number } | null {
  try {
    const v = JSON.parse(data) as { v?: number; campaign?: string };
    if (v.v !== 1 || typeof v.campaign !== "string") return null;
    const c = JSON.parse(v.campaign) as { heroes?: Record<string, { level?: number }> };
    const heroes = Object.values(c.heroes ?? {});
    return { heroes: heroes.length, best: Math.max(0, ...heroes.map((h) => h.level ?? 0)) };
  } catch { return null; }
}

export async function restore(data: string): Promise<boolean> {
  try {
    const v = JSON.parse(data) as { v?: number; campaign?: string; account?: string | null };
    if (v.v !== 1 || typeof v.campaign !== "string") return false;
    await AsyncStorage.setItem(KEYS.campaign, v.campaign);
    if (typeof v.account === "string") await AsyncStorage.setItem(KEYS.account, v.account);
    return true;
  } catch { return false; }
}
