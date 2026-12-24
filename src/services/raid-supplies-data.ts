import { RAID_CONSUMABLES } from "./raid-shopping-list.js";

// Raid supplies: how many of its flask and its food one raider needs for one raid night. Plain numbers in one place, because Blizzard
// said on 16 December 2026 that it is looking at raid consumables: change them here (and the items in raid-shopping-list.ts).

/** A flask lasts two hours and stays through death; food lasts 10 to 15 minutes and is lost on death, so about one per boss. */
export const SUPPLIES_PER_RAIDER = { flask: 1, food: 5 } as const;

/** The most one member can offer of one item. */
export const MAX_SUPPLY_OFFER = 200;

/** The items a member can offer: the flasks and food of the raid night list, nothing else. */
export const SUPPLY_ITEM_IDS: ReadonlySet<number> = new Set(Object.values(RAID_CONSUMABLES).map(item => item.id));
