// The campaign's saves on the phone (AsyncStorage; localStorage in the web preview). One JSON document a set: every hero, the bag and the
// gold. The usual heroes are one set, the Hardcore ones (hardcore.ts) the other; the game shows one of them at a time.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { unlocked } from "../game/unlocks";
import { parseSave, type CampaignSave } from "./progress";

export type HeroSet = "main" | "hardcore";
export const SET_KEYS: Record<HeroSet, string> = { main: "trashpull.campaign.v1", hardcore: "trashpull.campaign.hardcore.v1" };
const SHOWN = "trashpull.campaign.set.v1";

/** The set the game shows: the usual heroes until the player turns to the others, and always while Hardcore is not open. */
export async function shownSet(): Promise<HeroSet> {
  if (!unlocked("hardcore")) return "main";
  try { return (await AsyncStorage.getItem(SHOWN)) === "hardcore" ? "hardcore" : "main"; } catch { return "main"; }
}
export async function showSet(set: HeroSet): Promise<void> { try { await AsyncStorage.setItem(SHOWN, set); } catch { /* the usual heroes next time */ } }

/** The set shown, or the one asked for. */
export async function readCampaign(set?: HeroSet): Promise<CampaignSave> {
  const which = set ?? await shownSet();
  const mark = (s: CampaignSave): CampaignSave => (which === "hardcore" ? { ...s, hc: true } : s);
  try { return mark(parseSave(await AsyncStorage.getItem(SET_KEYS[which]))); } catch { return mark(parseSave(null)); }
}
/** Writes a save back to the set it came from. */
export async function writeCampaign(save: CampaignSave): Promise<void> {
  try { await AsyncStorage.setItem(SET_KEYS[save.hc ? "hardcore" : "main"], JSON.stringify(save)); } catch { /* a full disk loses only this save */ }
}
