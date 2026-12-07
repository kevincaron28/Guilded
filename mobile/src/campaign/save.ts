// The campaign's save on the phone (AsyncStorage; localStorage in the web preview). One JSON document: every hero, the bag
// and the gold. Never sent anywhere.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { parseSave, type CampaignSave } from "./progress";

const KEY = "trashpull.campaign.v1";

export async function readCampaign(): Promise<CampaignSave> {
  try { return parseSave(await AsyncStorage.getItem(KEY)); } catch { return parseSave(null); }
}
export async function writeCampaign(save: CampaignSave): Promise<void> {
  try { await AsyncStorage.setItem(KEY, JSON.stringify(save)); } catch { /* a full disk loses only this save */ }
}
