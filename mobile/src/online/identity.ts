// The phone's Trash Pull online account: an id and a secret key the server made on first connect (a guest account, like
// Supercell's games before an email sign-in). The key stays in the phone's secure storage (localStorage on the web build);
// the recovery code (id-key) moves the account to another phone.
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Identity } from "../coop/relay";

const KEY = "trashpull.online.v1";
/** The account id last linked to Play Games on this phone (no Recall session is sent again for it). */
const LINKED_KEY = "trashpull.playgames.linked.v1";
/** How long the hello waits for Play Games before going on without it. */
const RECALL_WAIT_MS = 5000;
/** The co-op party name (coop/CoopPage.tsx): a new account starts with it. */
export const NAME_KEY = "trashpull.coop.name";

async function read(): Promise<string | null> {
  if (Platform.OS === "web") return AsyncStorage.getItem(KEY);
  return SecureStore.getItemAsync(KEY);
}
async function write(value: string | null): Promise<void> {
  if (Platform.OS === "web") { if (value === null) await AsyncStorage.removeItem(KEY); else await AsyncStorage.setItem(KEY, value); return; }
  if (value === null) await SecureStore.deleteItemAsync(KEY); else await SecureStore.setItemAsync(KEY, value);
}

export const phoneIdentity: Identity = {
  async load() {
    try {
      const v = JSON.parse((await read()) ?? "null") as { id?: unknown; key?: unknown } | null;
      return v && typeof v.id === "string" && typeof v.key === "string" ? { id: v.id, key: v.key } : null;
    } catch { return null; }
  },
  async store(id, key) { await write(JSON.stringify({ id, key })); },
  async clear() { await write(null); },
  async name() { try { return await AsyncStorage.getItem(NAME_KEY); } catch { return null; } },
  async recall(id) {
    if (Platform.OS !== "android") return null;
    // Loaded on first use: Play Games pulls in Expo's native modules, which the online tests (Node) cannot load.
    const { playGamesAvailable, playGamesRecallSession } = await import("../game/playGames");
    if (!playGamesAvailable()) return null;
    if (id && (await AsyncStorage.getItem(LINKED_KEY).catch(() => null)) === id) return null;
    return Promise.race([playGamesRecallSession(), new Promise<null>((done) => setTimeout(() => done(null), RECALL_WAIT_MS))]);
  },
  async linked(id) { try { await AsyncStorage.setItem(LINKED_KEY, id); } catch { /* sent again next time */ } }
};

/** The recovery code shown in Settings: the account id and key, in groups of four. */
export function recoveryCode(id: string, key: string): string {
  return `${id}${key}`.toUpperCase().match(/.{1,4}/g)!.join("-");
}
/** Read a recovery code back (spaces, dashes and case ignored). */
export function parseRecovery(code: string): { id: string; key: string } | null {
  const flat = code.toLowerCase().replace(/[^a-f0-9]/g, "");
  return flat.length === 64 ? { id: flat.slice(0, 16), key: flat.slice(16) } : null;
}
