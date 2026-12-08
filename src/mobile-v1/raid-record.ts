import { raidRecordFor } from "../services/mobile-raid-record.js";
import type { MobileRoute } from "./types.js";

// Phone app 1.0: "My raid record" (GET /api/v1/me/raid-record?guild=), read-only, the member's own data.
export const routes: MobileRoute[] = [{
  method: "GET",
  path: "/api/v1/me/raid-record",
  async handle({ prisma, discordUserId, url, allows, ok, fail }) {
    const record = await raidRecordFor(prisma, discordUserId, url.searchParams.get("guild"), allows);
    if (!record) return fail(404, "You are not an active member of that guild.");
    ok(record);
  }
}];
