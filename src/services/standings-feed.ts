import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { gzip } from "node:zlib";
import { promisify } from "node:util";
import { dirname } from "node:path";

// What the companion's GET /api/v1/standings answers, without rebuilding it every time.
//
// - Each (guild, member) answer is cached. It is rebuilt when the guild changed (a write
//   called markGuildChanged) or when it is older than `ttlMs`, so a change made somewhere
//   that does not report itself still arrives within that time.
// - The answer carries an ETag. A companion that already has it gets 304 and writes nothing.
// - `updatedAt` is the moment the guild's shared data (standings, prices, cores, raids) last
//   changed, not the moment of the request. Two officers' companions therefore write the
//   same stamp for the same data, and their addons do not rebroadcast it to each other.
// - A request may wait (long poll) for the next change instead of asking again later.

export interface FeedParts {
  // The same for every member of the guild: hashed for the shared `updatedAt`.
  shared: Record<string, unknown>;
  // Specific to the requesting member (their accepted ledger refs, Discord events they can see).
  personal: Record<string, unknown>;
  // Shared data that counts for the stamp without being sent on its own.
  stampOnly?: Record<string, unknown>;
  /**
   * Keys of `personal` whose object carries a `fetchedAt` (a per-build "as of" time). It is left out of the ETag and the stamp, so a
   * rebuild that read the same content gives the same ETag (304 for the companion instead of a 1 MB download every rebuild); the
   * feed fills it in: the previous value while the content is unchanged and younger than `fetchedAtMaxAgeMs`, otherwise now.
   */
  volatileFetchedAt?: string[];
}

export interface FeedAnswer { status: 200 | 304; etag: string; body?: string; gzip?: () => Promise<Buffer> }

const gzipAsync = promisify(gzip);
/** Whether an Accept-Encoding header allows gzip (a `gzip;q=0` or `*;q=0` refusal does not). */
export function acceptsGzip(header: string | string[] | undefined | null): boolean {
  const text = Array.isArray(header) ? header.join(",") : header;
  if (!text) return false;
  let star: number | undefined;
  for (const part of text.split(",")) {
    const [name, ...params] = part.trim().toLowerCase().split(";");
    const q = params.map((p) => /^\s*q\s*=\s*([0-9.]+)\s*$/.exec(p)).find(Boolean);
    const weight = q ? Number(q[1]) : 1;
    if (name === "gzip" || name === "x-gzip") return weight > 0;
    if (name === "*") star = weight;
  }
  return star !== undefined && star > 0;
}

interface Cached { at: number; generation: number; etag: string; body: string; stableHash?: string; fetchedAtMs?: number; gz?: Promise<Buffer>; gzBytes?: number }
export interface Stamp { hash: string; at: number }

export interface StandingsFeedOptions {
  ttlMs?: number;
  maxWaitMs?: number;
  // A burst of writes (an import creates many rows) wakes waiting companions once.
  wakeDelayMs?: number;
  maxEntries?: number;
  /** Total size of the cached answers; the least recently used are dropped past it (default 150 MB). */
  maxBytes?: number;
  /** How long a finished guild-wide shared read is reused while nothing changed (default 3 s), so a burst after a restart reads once. */
  sharedTtlMs?: number;
  /** A shared guild-wide read that takes longer fails for everyone waiting on it (default 25 s), so joiners never hang. */
  sharedTimeoutMs?: number;
  // A rebuild slower than this answers with the member's previous answer, if any (default 10 s).
  composeBudgetMs?: number;
  /** A rebuild with unchanged content keeps its previous `fetchedAt` for this long (default 5 min; the addon expires public vacancies at 10 min). */
  fetchedAtMaxAgeMs?: number;
  /** Every answer leaves within this time of the request (the website Worker and companions give up at 20 s). */
  answerWithinMs?: number;
  now?: () => number;
  // Called when a guild's shared stamp moves, so it can be kept across restarts.
  onStamp?: (guildId: string, stamp: Stamp) => void;
}

// Each large value of a feed answer (the standings, the loot rules, ...) is the same object for every member of a guild, so its JSON is
// made once and reused: the answer text is joined from these pieces instead of stringifying the whole 1 MB body again per member.
// The result is exactly what JSON.stringify of the whole object gives (same key order, undefined skipped), so ETags and stamps keep
// their values.
const pieces = new WeakMap<object, string | undefined>();
export function serializeObject(value: Record<string, unknown>): string {
  const out: string[] = [];
  for (const [key, entry] of Object.entries(value)) {
    let json: string | undefined;
    if (entry !== null && typeof entry === "object") {
      if (pieces.has(entry)) json = pieces.get(entry); else { json = JSON.stringify(entry); pieces.set(entry, json); }
    } else json = JSON.stringify(entry);
    if (json !== undefined) out.push(`${JSON.stringify(key)}:${json}`);
  }
  return `{${out.join(",")}}`;
}

export function contentHash(value: unknown): string {
  return createHash("sha256").update(typeof value === "string" ? value : JSON.stringify(value)).digest("hex");
}

export function createStandingsFeed(options: StandingsFeedOptions = {}) {
  const ttlMs = options.ttlMs ?? 120_000;
  const maxWaitMs = options.maxWaitMs ?? 25_000;
  const wakeDelayMs = options.wakeDelayMs ?? 1_500;
  const maxEntries = options.maxEntries ?? 500;
  const maxBytes = options.maxBytes ?? 150 * 1024 * 1024;
  const sharedTtlMs = options.sharedTtlMs ?? 3_000;
  let cachedBytes = 0;
  const fetchedAtMaxAgeMs = options.fetchedAtMaxAgeMs ?? 300_000;
  const sizeOf = (entry: Cached) => Buffer.byteLength(entry.body) + (entry.gzBytes ?? 0);
  const sharedTimeoutMs = options.sharedTimeoutMs ?? 25_000;
  const composeBudgetMs = options.composeBudgetMs ?? 10_000;
  const answerWithinMs = options.answerWithinMs ?? 17_000;
  const now = options.now ?? Date.now;
  const cache = new Map<string, Cached>();
  const inflight = new Map<string, Promise<Cached>>();
  const sharedReads = new Map<string, { generation: number; work: Promise<unknown>; doneAt?: number }>();
  const generations = new Map<string, number>();
  const stamps = new Map<string, Stamp>();
  const waiters = new Map<string, Set<() => void>>();
  const wakeTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const generation = (guildId: string) => generations.get(guildId) ?? 0;

  // One log line per guild per hour when reads keep being overtaken by writes, not one per request.
  const unstableLoggedAt = new Map<string, number>();
  function unstable(guildId: string) {
    const last = unstableLoggedAt.get(guildId);
    if (last !== undefined && now() - last < 3_600_000) return;
    unstableLoggedAt.set(guildId, now());
    // console.info: routine fallbacks, not warnings.
    console.info(`Standings for guild ${guildId} kept changing during refresh; served the latest read under the previous stamp.`);
  }
  const slowLoggedAt = new Map<string, number>();
  function slow(guildId: string) {
    const last = slowLoggedAt.get(guildId);
    if (last !== undefined && now() - last < 3_600_000) return;
    slowLoggedAt.set(guildId, now());
    console.info(`Standings for guild ${guildId} took over ${composeBudgetMs} ms to rebuild; served the previous answer meanwhile.`);
  }

  // The stamp only moves when the shared content changes, and always forward.
  function sharedStamp(guildId: string, hash: string): string {
    const last = stamps.get(guildId);
    if (last && last.hash === hash) return new Date(last.at).toISOString();
    const at = Math.max(now(), last ? last.at + 1 : 0);
    const stamp = { hash, at };
    stamps.set(guildId, stamp);
    try { stampListener?.(guildId, stamp); } catch { /* keeping the stamp is best effort */ }
    return new Date(at).toISOString();
  }
  let stampListener = options.onStamp;

  function forget(key: string) {
    const old = cache.get(key);
    if (old) { cachedBytes -= sizeOf(old); cache.delete(key); }
  }
  function remember(key: string, entry: Cached) {
    forget(key);
    cache.set(key, entry);
    cachedBytes += sizeOf(entry);
    // Least recently used first; the answer just stored always stays.
    while ((cache.size > maxEntries || cachedBytes > maxBytes) && cache.size > 1) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      forget(oldest);
    }
  }

  // Hotfix 2 (8.5): a companion gives up after 20 s, and so does the website proxy. When a
  // rebuild takes longer than `composeBudgetMs` and this member already had an answer, that
  // answer is served (its own, older stamp: never presented as newer) while the rebuild
  // finishes in the background and replaces it in the cache.
  async function build(key: string, guildId: string, compose: () => Promise<FeedParts>, header: Record<string, unknown>, previous?: Cached, budgetMs = composeBudgetMs): Promise<Cached> {
    let work = inflight.get(key);
    if (!work) {
      const started = composeOnce(key, guildId, compose, header);
      work = started;
      inflight.set(key, started);
      void started.catch(() => undefined).finally(() => { if (inflight.get(key) === started) inflight.delete(key); });
    }
    if (!previous || budgetMs <= 0) return work;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), budgetMs); });
    try {
      const winner = await Promise.race([work, late]);
      if (winner) return winner;
    } finally { clearTimeout(timer); }
    slow(guildId);
    return previous;
  }

  // The body for these parts: the ETag covers everything but the volatile `fetchedAt` values. While the content is the same as this
  // member's previous answer (cache entry, even an expired one) and that answer's fetchedAt is recent, that very answer is reused.
  function assemble(key: string, header: Record<string, unknown>, updatedAt: string, parts: FeedParts): Cached {
    const keys = parts.volatileFetchedAt ?? [];
    const stripped: Record<string, unknown> = { ...parts.personal };
    for (const k of keys) {
      const value = stripped[k];
      if (value && typeof value === "object") { const rest = { ...(value as Record<string, unknown>) }; delete rest["fetchedAt"]; stripped[k] = rest; }
    }
    const stable = serializeObject({ ...header, updatedAt, ...parts.shared, ...stripped });
    const stableHash = contentHash(stable);
    const previous = cache.get(key);
    const t = now();
    if (previous && previous.stableHash === stableHash && previous.fetchedAtMs !== undefined && t - previous.fetchedAtMs < fetchedAtMaxAgeMs && t >= previous.fetchedAtMs) return { ...previous, at: t };
    const fetchedAt = new Date(t).toISOString();
    const personal: Record<string, unknown> = { ...parts.personal };
    for (const k of keys) {
      const value = personal[k];
      if (value && typeof value === "object") personal[k] = { ...(value as Record<string, unknown>), fetchedAt };
    }
    const body = serializeObject({ ...header, updatedAt, ...parts.shared, ...personal });
    return { at: t, generation: -1, etag: `"${(keys.length ? contentHash(`${stableHash}${fetchedAt}`) : stableHash).slice(0, 32)}"`, body, stableHash, ...(keys.length ? { fetchedAtMs: t } : {}) };
  }

  async function composeOnce(key: string, guildId: string, compose: () => Promise<FeedParts>, header: Record<string, unknown>): Promise<Cached> {
    {
      let latest: FeedParts | undefined;
      const begun = now();
      for (let attempt = 0; attempt < 3; attempt++) {
        // Out of time: answer with what was read rather than reading again.
        if (attempt > 0 && now() - begun >= composeBudgetMs) break;
        const started = generation(guildId);
        const parts = await compose();
        latest = parts;
        // A write during the read invalidates this snapshot. Never stamp old data as newer
        // than another member's response; the addon trusts that timestamp when syncing.
        if (started !== generation(guildId)) continue;
        const updatedAt = sharedStamp(guildId, contentHash(`{"shared":${serializeObject(parts.shared)},"stampOnly":${parts.stampOnly ? serializeObject(parts.stampOnly) : "null"}}`));
        const entry = { ...assemble(key, header, updatedAt, parts), generation: started };
        remember(key, entry);
        return entry;
      }
      // Writes kept landing during every read (8.5: uploads every minute from several
      // companions). Answer with the freshest read rather than an error, under the guild's
      // PREVIOUS stamp (the epoch when there is none): an addon never takes it as newer than
      // what it holds, so the "never stamp old data as newer" rule stands. Not cached as fresh,
      // so the next request reads again; the stamp moves once a read completes undisturbed.
      unstable(guildId);
      const parts = latest!;
      const updatedAt = new Date(stamps.get(guildId)?.at ?? 0).toISOString();
      return { ...assemble(key, header, updatedAt, parts), generation: -1 };
    }
  }

  // Compressed once per build, on first request, and kept with the cached answer.
  function compressed(key: string, entry: Cached): Promise<Buffer> {
    if (!entry.gz) {
      entry.gz = gzipAsync(entry.body, { level: 6 });
      entry.gz.then((buffer) => {
        entry.gzBytes = buffer.length;
        if (cache.get(key) === entry) cachedBytes += buffer.length;
      }, () => { delete entry.gz; });
    }
    return entry.gz;
  }

  // Shutdown: every waiting long poll answers now (304) and no new one waits, so the server can close at once.
  let ended = false;

  function wait(guildId: string, ms: number): Promise<void> {
    if (ended) return Promise.resolve();
    return new Promise((resolve) => {
      const set = waiters.get(guildId) ?? new Set();
      waiters.set(guildId, set);
      const done = () => { clearTimeout(timer); set.delete(done); if (set.size === 0) waiters.delete(guildId); resolve(); };
      const timer = setTimeout(done, ms);
      set.add(done);
    });
  }

  return {
    async get(input: {
      guildId: string; memberKey: string; ifNoneMatch?: string | null; waitMs?: number;
      header: Record<string, unknown>; compose: () => Promise<FeedParts>;
    }): Promise<FeedAnswer> {
      const key = `${input.guildId}:${input.memberKey}`;
      // 8 Nov 2026: a long poll woken near the end of its 12 s wait could then spend the whole
      // rebuild budget (10 s) and answer after 22 s, past the Worker's 20 s limit (34 polls in
      // 2 h). The rebuild budget is what is left of answerWithinMs, never less than 1 s.
      const startedAt = now();
      const deadline = now() + Math.max(0, Math.min(maxWaitMs, input.waitMs ?? 0));
      for (;;) {
        const cached = cache.get(key);
        const fresh = cached && cached.generation === generation(input.guildId) && now() - cached.at < ttlMs;
        const budget = composeBudgetMs <= 0 ? 0 : Math.min(composeBudgetMs, Math.max(1_000, startedAt + answerWithinMs - now()));
        if (fresh) { cache.delete(key); cache.set(key, cached); }
        const entry = fresh ? cached : await build(key, input.guildId, input.compose, input.header, cached, budget);
        if (!input.ifNoneMatch || input.ifNoneMatch !== entry.etag) return { status: 200, etag: entry.etag, body: entry.body, gzip: () => compressed(key, entry) };
        const left = deadline - now();
        if (left <= 0 || ended) return { status: 304, etag: entry.etag };
        // Nothing new yet: sleep until the guild changes, the wait ends, or the cache expires.
        await wait(input.guildId, Math.min(left, Math.max(1, entry.at + ttlMs - now())));
      }
    },

    // Something this guild's companions read has changed (EP/GP, an import, a core edit).
    markChanged(guildId: string) {
      generations.set(guildId, generation(guildId) + 1);
      if (wakeTimers.has(guildId)) return;
      const timer = setTimeout(() => {
        wakeTimers.delete(guildId);
        for (const wake of [...(waiters.get(guildId) ?? [])]) wake();
      }, wakeDelayMs);
      timer.unref?.();
      wakeTimers.set(guildId, timer);
    },

    /**
     * A read that is the same for every member of the guild, made once: a request that arrives while one is running for the same
     * guild, name and generation (no change since it started) joins it instead of reading again. A change starts a new one, so
     * nothing older than the change is ever shared. A failed read is not kept.
     */
    shared<T>(guildId: string, name: string, read: () => Promise<T>): Promise<T> {
      const key = `${guildId}:${name}`;
      const current = sharedReads.get(key);
      if (current && current.generation === generation(guildId) && (current.doneAt === undefined || now() - current.doneAt < sharedTtlMs)) return current.work as Promise<T>;
      const entry: { generation: number; work: Promise<unknown>; doneAt?: number } = { generation: generation(guildId), work: undefined as unknown as Promise<unknown> };
      entry.work = new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`shared read ${name} for the guild took over ${sharedTimeoutMs} ms`)), sharedTimeoutMs);
        timer.unref?.();
        Promise.resolve().then(read).then(resolve, reject).finally(() => clearTimeout(timer));
      });
      sharedReads.set(key, entry);
      entry.work.then(() => { entry.doneAt = now(); }, () => { if (sharedReads.get(key) === entry) sharedReads.delete(key); });
      return entry.work as Promise<T>;
    },

    waiting(guildId: string) { return waiters.get(guildId)?.size ?? 0; },

    /** Before a restart: wakes every waiting long poll, which answers 304 at once, and stops new ones from waiting. */
    endWaits() {
      ended = true;
      for (const set of [...waiters.values()]) for (const wake of [...set]) wake();
    },

    // Stamps saved before a restart. Identical shared data then keeps its old stamp, so the
    // first answer after a restart does not make every in-game client rebroadcast it. Only
    // fills guilds this process has not stamped yet, and refuses stamps from the future.
    restoreStamps(saved: Record<string, Stamp>) {
      for (const [guildId, stamp] of Object.entries(saved)) {
        if (stamps.has(guildId) || typeof stamp?.hash !== "string" || !/^[0-9a-f]{64}$/.test(stamp.hash)) continue;
        if (!Number.isFinite(stamp.at) || stamp.at <= 0 || stamp.at > now() + 60_000) continue;
        stamps.set(guildId, { hash: stamp.hash, at: stamp.at });
      }
    },
    stamps(): Record<string, Stamp> { return Object.fromEntries(stamps); },
    onStamp(listener: ((guildId: string, stamp: Stamp) => void) | undefined) { stampListener = listener; },

    clear() {
      cache.clear(); cachedBytes = 0; inflight.clear(); sharedReads.clear(); generations.clear(); stamps.clear();
      for (const timer of wakeTimers.values()) clearTimeout(timer);
      wakeTimers.clear();
      for (const set of waiters.values()) for (const wake of [...set]) wake();
    }
  };
}

export type StandingsFeed = ReturnType<typeof createStandingsFeed>;

// The bot's one feed. Writers call markGuildChanged so waiting companions hear at once.
export const standingsFeed = createStandingsFeed();
export function markGuildChanged(guildId: string): void {
  standingsFeed.markChanged(guildId);
}

// Keeps the feed's shared stamps in a small private file (like backups/pilot-requests.json),
// so a restart does not wake Postgres or trigger an in-game rebroadcast of unchanged data.
// Losing the file is harmless: the next answer simply gets a new stamp, as before.
export async function keepStampsOnDisk(feed: StandingsFeed, path = "backups/standings-stamps.json", delayMs = 5_000) {
  try {
    const saved = JSON.parse(await readFile(path, "utf8")) as unknown;
    if (saved && typeof saved === "object" && !Array.isArray(saved)) feed.restoreStamps(saved as Record<string, Stamp>);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.warn(`Standings stamps not restored (${(error as Error).message}); they start fresh.`);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let writing = Promise.resolve();
  const write = () => {
    timer = undefined;
    writing = writing.then(async () => {
      const temp = `${path}.${randomUUID()}.tmp`;
      try {
        await mkdir(dirname(path), { recursive: true, mode: 0o700 });
        await writeFile(temp, JSON.stringify(feed.stamps()), { flag: "wx", mode: 0o600 });
        await rename(temp, path);
      } catch (error) {
        console.warn(`Standings stamps not saved (${(error as Error).message}).`);
      } finally { await rm(temp, { force: true }).catch(() => undefined); }
    });
  };
  feed.onStamp(() => {
    if (timer) return;
    timer = setTimeout(write, delayMs);
    timer.unref?.();
  });
  return {
    // Writes a pending change now (shutdown, tests).
    async flush() { if (timer) { clearTimeout(timer); write(); } await writing; }
  };
}

// What this bot can do for a companion, so a newer companion only uses what is there.
export const COMPANION_FEATURES = ["gzip-upload", "ledger-delta", "loot-delta", "loot-void", "etag", "long-poll", "group-relay", "pvp-events", "carry-records"] as const;
