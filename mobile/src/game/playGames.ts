// Google Play Games Services in Trash Pull (docs/plans/TRASH_PULL_PLAY_GAMES.md): the native module (modules/play-games,
// Android only, Trash Pull's build only) and the ids from game-play-games.js (app config extra.playGames). Anywhere else,
// the Guilded app, the web preview, iPhone or a build without a Play Games project, every call here does nothing.
import { Platform } from "react-native";
import Constants from "expo-constants";
import { requireOptionalNativeModule } from "expo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { CampaignSave } from "../campaign/progress";
import type { Account } from "../campaign/account";
import { CRYPT_BOARD, factsOf, parseSent, planSync } from "./playGamesProgress";

interface Native {
  available(): boolean;
  isAuthenticated(): Promise<boolean>;
  signIn(): Promise<boolean>;
  player(): Promise<{ id: string; name: string } | null>;
  unlock(id: string): void;
  setSteps(id: string, steps: number): void;
  increment(id: string, steps: number): void;
  submitScore(id: string, score: number): void;
  showAchievements(): Promise<boolean>;
  showLeaderboard(id: string | null): Promise<boolean>;
  recallSession(): Promise<string | null>;
}

interface Ids { achievements: Record<string, string>; leaderboards: Record<string, string> }
const ids: Ids | null = (() => {
  const v = (Constants.expoConfig?.extra as { playGames?: Partial<Ids> } | undefined)?.playGames;
  return v ? { achievements: v.achievements ?? {}, leaderboards: v.leaderboards ?? {} } : null;
})();
const native: Native | null = Platform.OS === "android" && ids ? requireOptionalNativeModule<Native>("PlayGames") : null;

let availableCache: boolean | null = null;
/** True on Trash Pull's Android build with a Play Games project. */
export function playGamesAvailable(): boolean {
  if (availableCache === null) { try { availableCache = !!native?.available(); } catch { availableCache = false; } }
  return availableCache;
}

type Listener = (signedIn: boolean) => void;
let signedIn: boolean | null = null;
const listeners = new Set<Listener>();
const tell = (v: boolean) => { signedIn = v; for (const fn of listeners) fn(v); };
/** Whether the player is signed in to Play Games (v2 signs in by itself at launch; null until known). */
export function playGamesSignedIn(): boolean | null { return signedIn; }
export function watchPlayGames(fn: Listener): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; }

async function authenticated(): Promise<boolean> {
  if (!playGamesAvailable() || !native) return false;
  if (signedIn) return true;
  try { tell(await native.isAuthenticated()); } catch { tell(false); }
  return !!signedIn;
}
/** Ask once whether the player is signed in (the menus call it; the answer reaches watchPlayGames). */
export function checkPlayGames(): void { if (signedIn === null) void authenticated(); }
/** The "Sign in to Play Games" button (only shown while not signed in). */
export async function playGamesSignIn(): Promise<boolean> {
  if (!playGamesAvailable() || !native) return false;
  try { tell(await native.signIn()); } catch { tell(false); }
  if (signedIn) void syncNow();
  return !!signedIn;
}
export async function showAchievements(): Promise<boolean> {
  if (!(await authenticated()) || !native) return false;
  try { return await native.showAchievements(); } catch { return false; }
}
export async function showLeaderboards(key?: string): Promise<boolean> {
  if (!(await authenticated()) || !native) return false;
  const id = key ? ids?.leaderboards[key] ?? null : null;
  try { return await native.showLeaderboard(id); } catch { return false; }
}

// ---- sending progress ----

const SENT_KEY = "trashpull.playgames.sent.v1";
const CRYPTS_KEY = "trashpull.playgames.crypts.v1";
let last: { save: CampaignSave; account: Account } | null = null;
let running: Promise<void> | null = null;

/** Send what changed (from the menu, after any run). Remembers per Play Games player what each one was last sent. */
export function syncPlayGames(save: CampaignSave, account: Account): Promise<void> {
  last = { save, account };
  return syncNow();
}
function syncNow(): Promise<void> {
  if (!last || !playGamesAvailable()) return Promise.resolve();
  const run = (running ?? Promise.resolve()).then(send, send);
  running = run;
  return run;
}
async function send(): Promise<void> {
  if (!last || !native || !(await authenticated())) return;
  try {
    const player = await native.player();
    if (!player) return;
    const key = `${SENT_KEY}.${player.id}`;
    const sent = parseSent(await AsyncStorage.getItem(key));
    const crypts = Number(await AsyncStorage.getItem(CRYPTS_KEY)) || 0;
    const plan = planSync(factsOf(last.save, last.account, crypts), sent);
    for (const k of plan.unlock) { const id = ids?.achievements[k]; if (id) native.unlock(id); }
    for (const [k, n] of plan.steps) { const id = ids?.achievements[k]; if (id) native.setSteps(id, n); }
    for (const [k, n] of plan.scores) { const id = ids?.leaderboards[k]; if (id) native.submitScore(id, n); }
    if (plan.unlock.length || plan.steps.length || plan.scores.length) await AsyncStorage.setItem(key, JSON.stringify(sent));
  } catch { /* offline or refused: the next menu visit tries again */ }
}

/** A finished crypt run: counts toward the crypt achievements; a scored daily run also goes on the daily crypt board. */
export async function playGamesCrypt(score: number, daily: boolean): Promise<void> {
  if (!playGamesAvailable() || !native) return;
  try {
    const n = (Number(await AsyncStorage.getItem(CRYPTS_KEY)) || 0) + 1;
    await AsyncStorage.setItem(CRYPTS_KEY, String(n));
    if (!(await authenticated())) return;
    const board = ids?.leaderboards[CRYPT_BOARD];
    if (daily && board && score > 0) native.submitScore(board, Math.floor(score));
    await syncNow();
  } catch { /* nothing to lose: the count is kept for the next sync */ }
}

/** A Recall session id for the online hub (null when Play Games is off or the player is not signed in). */
export async function playGamesRecallSession(): Promise<string | null> {
  if (!native || !(await authenticated())) return null;
  try { return await native.recallSession(); } catch { return null; }
}
