// Keeps line-picker.ts's memory across restarts, so a redeploy does not bring back the line just used.
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { onPick, restorePicks } from "./line-picker.js";

export async function startLineMemory(db: Pick<PrismaClient, "botLineMemory">): Promise<void> {
  onPick((slot, picks) => {
    const data = picks as unknown as Prisma.InputJsonValue;
    // A lost write only means a line may come back sooner: never worth failing the post.
    void db.botLineMemory.upsert({ where: { slot }, create: { slot, picks: data }, update: { picks: data } }).catch(() => undefined);
  });
  restorePicks(await db.botLineMemory.findMany());
}
