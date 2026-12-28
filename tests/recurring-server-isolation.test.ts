import { describe, expect, it, vi } from "vitest";
const seen = vi.hoisted(() => [] as string[]);
vi.mock("../src/services/guild-scope.js", async (original) => ({ ...await original<Record<string, unknown>>(), withGuildScope: async (_db: unknown, guildId: string) => { seen.push(guildId); if (guildId === "broken") throw new Error("review failed"); } }));
import { runRecurringDeliveries } from "../src/services/recurring-discord.js";
import { dispatchGroupWatches } from "../src/services/group-watch-discord.js";

describe("opt-in deliveries of several servers", () => {
  it.each([["recurring deliveries", runRecurringDeliveries], ["group watches", dispatchGroupWatches]])("%s: one failing server is reported and the others still get theirs", async (_name, run) => {
    seen.length = 0;
    const onError = vi.fn();
    const db = { guildSettings: { findMany: async () => ["first", "broken", "last"].map(guildId => ({ guildId, guild: { discordId: guildId } })) } };
    await run({} as never, db as never, new Date(), onError);
    expect(seen).toEqual(["first", "broken", "last"]);
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
