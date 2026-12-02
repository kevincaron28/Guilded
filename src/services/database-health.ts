// /health answers for the database too (bot audit of 2 December 2026, 5d). The route is public, so one
// query is shared by every caller and its answer is kept for a few seconds.

export const HEALTH_QUERY_TIMEOUT_MS = 4_000;
export const HEALTH_CACHE_MS = 5_000;
/** A query still unanswered after this long (a dead connection) is given up on and another is tried. */
export const HEALTH_RETRY_HUNG_MS = 30_000;

export function createDatabaseCheck(query: () => PromiseLike<unknown>, timeoutMs = HEALTH_QUERY_TIMEOUT_MS, now: () => number = Date.now): () => Promise<boolean> {
  let last: { ok: boolean; at: number } | null = null;
  let running: { answer: Promise<boolean>; at: number } | null = null;
  return async () => {
    if (last && now() - last.at < HEALTH_CACHE_MS) return last.ok;
    if (!running || now() - running.at >= HEALTH_RETRY_HUNG_MS) {
      const started = { at: now(), answer: Promise.resolve().then(query).then(() => true, () => false) };
      running = started;
      void started.answer.then((ok) => {
        if (running !== started) return;
        running = null;
        last = { ok, at: now() };
      });
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), timeoutMs); });
    try { return await Promise.race([running.answer, late]); }
    finally { clearTimeout(timer); }
  };
}
