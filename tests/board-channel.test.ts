import { beforeEach, describe, expect, it, vi } from "vitest";

const limbo = vi.hoisted(() => ({ handleDeletedChannel: vi.fn(async () => []), tellAdminOnce: vi.fn(async () => true) }));
vi.mock("../src/services/channel-limbo.js", async (original) => ({ ...(await original<object>()), ...limbo }));
import { postBoard, wrongChannelKind } from "../src/services/board-channel.js";
import { deliverDiscordJob } from "../src/services/discord-jobs.js";

const guild = { id: "d" } as never;
const db = (channelId: string | null) => ({ guildSettings: { findUnique: async () => ({ dungeonLeaderboardChannelId: channelId }) }, discordJob: {} }) as never;
const refused = (code: number) => Object.assign(new Error("Discord said no"), { code });
const post = (channelId: string | null, refresh: () => Promise<boolean>) => postBoard(db(channelId), guild, "g1", "dungeonLeaderboardChannelId", refresh);

// 28 December 2026: a dungeon board and a professions post of the live bot had failed since October as "delivery-unavailable".
describe("a board that can't be posted", () => {
  beforeEach(() => vi.clearAllMocks());

  it("tells the server's owner when the bot can't use its channel, and keeps Discord's answer", async () => {
    for (const code of [50001, 50013]) await expect(post("c", async () => { throw refused(code); })).rejects.toMatchObject({ code });
    expect(limbo.tellAdminOnce).toHaveBeenCalledWith(expect.anything(), guild, "g1", "channel-access:c", { kind: "no-access", channelId: "c" });
    expect(limbo.handleDeletedChannel).not.toHaveBeenCalled();
  });

  it("clears a deleted channel from the settings", async () => {
    await expect(post("c", async () => { throw refused(10003); })).rejects.toMatchObject({ code: 10003 });
    expect(limbo.handleDeletedChannel).toHaveBeenCalledWith(expect.anything(), guild, "g1", "c");
  });

  it("has nothing to post without a channel, or while the board is switched off", async () => {
    const refresh = vi.fn(async () => false);
    await post(null, refresh);
    expect(refresh).not.toHaveBeenCalled();
    await post("c", refresh);
    expect(refresh).toHaveBeenCalledOnce();
    expect(limbo.tellAdminOnce).not.toHaveBeenCalled();
  });

  it("stops at once on a channel of the wrong kind, with the reason on the job", async () => {
    const job: Record<string, unknown> = { id: "j", revision: 1, attempts: 1, status: "PENDING" };
    const table = { discordJob: { updateMany: async ({ data }: { data: Record<string, unknown> }) => { const { attempts, ...rest } = data; void attempts; Object.assign(job, rest); return { count: 1 }; }, findUnique: async () => job } };
    await deliverDiscordJob(table as never, "j", async () => { throw wrongChannelKind(); });
    expect(job).toMatchObject({ status: "FAILED", lastError: "no-channel" });
  });
});
