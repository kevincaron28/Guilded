import type { PrismaClient } from "../generated/prisma/client.js";
import { config } from "../config.js";
import { codeSecret, prismaSupporterCodeStore, type CodeDeps } from "./supporter-codes.js";
import { prismaSupporterStore } from "./supporters.js";

/** The live supporter-code tools, or null when the bot has no secret to hash codes with. */
export function supporterCodeTools(prisma: PrismaClient): (CodeDeps & { secret: string }) | null {
  const secret = codeSecret(config);
  return secret ? { codes: prismaSupporterCodeStore(prisma), supporters: prismaSupporterStore(prisma), secret } : null;
}
