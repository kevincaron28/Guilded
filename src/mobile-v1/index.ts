import type { MobileRoute } from "./types.js";
import { routes as groupFinder } from "./group-finder.js";
import { routes as raidRecord } from "./raid-record.js";
import { routes as quickAnswers } from "./quick-answers.js";
import { routes as absences } from "./absences.js";
import { routes as polls } from "./polls.js";
import { routes as applications } from "./applications.js";
import { routes as raidPrep } from "./raid-prep.js";
import { routes as announcements } from "./announcements.js";
import { routes as raidStatus } from "./raid-status.js";
import { routes as openRaid } from "./open-raid.js";
import { routes as craftOrders } from "./craft-orders.js";
import { routes as helpComing } from "./help-coming.js";
import { routes as bankCancel } from "./bank-cancel.js";

export type { MobileRoute, MobileRouteContext } from "./types.js";

/** Every phone app 1.0 route, by feature. */
export const MOBILE_V1_ROUTES: readonly MobileRoute[] = [...groupFinder, ...raidRecord, ...quickAnswers, ...absences, ...polls, ...applications, ...raidPrep, ...announcements, ...raidStatus, ...openRaid, ...craftOrders, ...helpComing, ...bankCancel];

export function findMobileRoute(method: string | undefined, pathname: string): MobileRoute | null {
  return MOBILE_V1_ROUTES.find((route) => route.method === method && route.path === pathname) ?? null;
}
