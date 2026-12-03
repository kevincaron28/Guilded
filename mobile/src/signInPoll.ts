import { ApiError, type Grant } from "./api";

// The wait for a Discord sign-in. The member is in the browser while the phone polls, and Android may cut a background
// app's network, so a failed poll must not drop the code: only expiry or a definite refusal ends the wait.

export const POLL_MS = 2000;
export const POLL_RETRY_MAX_MS = 8000;

/** A definite refusal: the server understood and said no. No answer, a timeout, a busy or broken server are not one. */
export function pollRefused(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  return error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 425 && error.status !== 429;
}

export type PollStep =
  | { kind: "granted"; grant: Grant }
  | { kind: "wait"; delayMs: number; failures: number }
  | { kind: "expired" }
  | { kind: "refused"; error: unknown };

/** One poll. `failures` counts the polls that failed in a row, so the retries slow down. */
export async function pollStep(poll: () => Promise<Grant | "pending">, expiresAt: string, failures: number, now = Date.now()): Promise<PollStep> {
  if (Date.parse(expiresAt) <= now) return { kind: "expired" };
  try {
    const answer = await poll();
    return answer === "pending" ? { kind: "wait", delayMs: POLL_MS, failures: 0 } : { kind: "granted", grant: answer };
  } catch (error) {
    if (pollRefused(error)) return { kind: "refused", error };
    return { kind: "wait", delayMs: Math.min(POLL_RETRY_MAX_MS, POLL_MS * 2 ** Math.min(failures, 4)), failures: failures + 1 };
  }
}
