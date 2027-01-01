// The companion API's background work and upload lanes: fire-and-forget tasks with a shutdown drain, the per-guild apply
// serialisation and the upload phase timer. Moved verbatim out of companion-api.ts (which re-exports every name); no behaviour change.
import { createHash } from "node:crypto";
import { ZodError } from "zod";
import { prisma } from "./database.js";
import { classifyApplyFailure } from "./services/import-apply-failure.js";
import { serializeByKey } from "./services/transaction-retry.js";

/**
 * A side effect nobody waits for (a Discord post, DM, role or directory refresh): started now, its failure only logged.
 * The upload response never waits on Discord (12 Nov 2026: uploads passed the Worker's 20 s limit while the database was idle).
 */
export function inBackground(label: string, task: () => Promise<unknown>): void {
  const work: Promise<void> = Promise.resolve().then(task).then(() => undefined, (error: unknown) => console.warn(`${label} failed`, error));
  backgroundWork.add(work);
  void work.finally(() => backgroundWork.delete(work));
}
const backgroundWork = new Set<Promise<void>>();
/** Background tasks still running (shutdown waits for them, with a deadline, before closing Discord and the database). */
export const backgroundRunning = (): number => backgroundWork.size;
/**
 * Waits until every background task has ended, including ones they start meanwhile, or `ms` has passed. True when nothing is left.
 * A restart used to cut them off mid-way (audit 2 Dec 2026): a follow-up of an import, a board or a card lost on every deploy.
 */
export async function drainBackground(ms: number): Promise<boolean> {
  const deadline = Date.now() + Math.max(0, ms);
  while (backgroundWork.size > 0) {
    const left = deadline - Date.now();
    if (left <= 0) return false;
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([Promise.allSettled([...backgroundWork]), new Promise<void>(resolve => { timer = setTimeout(resolve, left); })]);
    clearTimeout(timer);
  }
  return true;
}

// Background Discord work for one guild runs one task at a time (boards, directories and cards are find-or-post, so two
// at once could each post a new one). At most BACKGROUND_CAP wait per guild; past that, a task is told to skip its idempotent
// refresh parts (the next one catches up) but still does its per-import parts, in order.
const BACKGROUND_CAP = 5;
const backgroundDepth = new Map<string, number>();
export function inGuildBackground(guildId: string, label: string, task: (overCap: boolean) => Promise<unknown>): void {
  const depth = backgroundDepth.get(guildId) ?? 0;
  const overCap = depth >= BACKGROUND_CAP;
  backgroundDepth.set(guildId, depth + 1);
  inBackground(label, () => serializeByKey(`followup:${guildId}`, () => task(overCap)).finally(() => {
    const left = (backgroundDepth.get(guildId) ?? 1) - 1;
    if (left <= 0) backgroundDepth.delete(guildId); else backgroundDepth.set(guildId, left);
  }));
}

/** A request made in game is posted once: a task that waited its turn skips one another upload already posted (or that was closed). */
export async function craftRequestNeedsPost(id: string): Promise<boolean> {
  const row = await prisma.craftRequest.findUnique({ where: { id }, select: { threadId: true, orderMessageId: true, status: true } }).catch(() => null);
  return !!row && !row.threadId && !row.orderMessageId && row.status === "OPEN";
}

// (9.4 T1.5) Answer first, work after. The upload is already stored (the import row and its ledger refs are written before this
// point), so the response waits for the apply only for a short grace and otherwise answers "received, applying" (the companion
// handles `applying` and does not resend). The apply keeps running in the background; a failure is logged, told and retried
// (failApply / retryApplyLater), and a PREVIEWED import left by a restart is applied again shortly after the start (import-resume.ts)
// or when the companion resends the file.
export const APPLY_GRACE_MS = 2_500;
/** How long an upload's answer waits for its side-effect lanes (they carry on and the apply runs after them). */
export const LANES_WAIT_MS = Math.max(0, Math.floor(Number(process.env["UPLOAD_LANES_WAIT_MS"])) || 3_000);
export function applyWaitMs(graceMs = APPLY_GRACE_MS): number { return Math.max(0, graceMs); }
/** Applies for one guild never overlap, whoever uploaded (the lanes below only order one uploader's own uploads). */
export function runGuildApply<T>(guildId: string, work: () => Promise<T>): Promise<T> { return serializeByKey(`apply:${guildId}`, work); }
const applyLanes = new Map<string, { pending: unknown; kept: unknown[] }>();

/**
 * One apply at a time per lane (guild + uploader). While one runs, a newer job only replaces the one waiting (latest wins) and
 * null comes back: the caller answers "received" at once. When the running apply ends, the waiting job runs once, and its
 * outcome goes to `onNext`. `run` must not throw (it returns its outcome).
 * A job with `keep` (a later part of a split companion upload, which holds rows no other request carries) never replaces and is never
 * replaced: it waits in order and runs too (client audit 2 Dec 2026, finding 1).
 */
export function startApplyLane<J, O>(key: string, job: J, run: (job: J) => Promise<O>, onNext: (outcome: O, job: J) => void, onSuperseded?: (job: J) => void, options: { keep?: boolean } = {}): Promise<O> | null {
  const running = applyLanes.get(key);
  if (running) {
    if (options.keep) { running.kept.push(job); return null; }
    const replaced = running.pending as J | null;
    running.pending = job;
    if (replaced) onSuperseded?.(replaced);
    return null;
  }
  const lane: { pending: unknown; kept: unknown[] } = { pending: null, kept: [] };
  applyLanes.set(key, lane);
  const first = run(job);
  // The lane is background work until it is empty: the upload is answered long before its apply ends, and a restart must wait for it.
  inBackground("Upload lane", () => first.then(async () => {
    try {
      for (;;) {
        const next = (lane.kept.length ? lane.kept.shift() : lane.pending) as J | null;
        if (!next) break;
        if (next === lane.pending) lane.pending = null;
        onNext(await run(next), next);
      }
    } finally { applyLanes.delete(key); }
  }));
  return first;
}

/**
 * The journal line of a finished apply. `late=1` means it ended after the upload's answer went out (past the deadline, or it waited in the
 * lane behind another apply); `late=0` means the answer carried its result. The line used to be written for late applies only, with a
 * constant late=1, so it said nothing.
 */
export function applyFinishedLine(input: { guildHash: string; ms: number; late: boolean; ok: boolean; error?: unknown }): string {
  const base = `import-apply-finished guild=${input.guildHash} ms=${input.ms} late=${input.late ? 1 : 0} ok=${input.ok ? 1 : 0}`;
  if (input.ok || input.error === undefined) return base;
  // (9.4) Why it failed: the classifier's reason and code, and for unreadable data the count of each failing check (paths and codes only, no values).
  const failure = classifyApplyFailure(input.error);
  const checks = new Map<string, number>();
  if (input.error instanceof ZodError) for (const issue of input.error.issues) {
    const key = `${issue.path.map((part) => typeof part === "number" ? "[]" : String(part)).join(".").replace(/\.\[\]/g, "[]") || "-"}:${issue.code}`;
    checks.set(key, (checks.get(key) ?? 0) + 1);
  }
  const why = [...checks].slice(0, 5).map(([key, count]) => `${key}x${count}`).join(",");
  return `${base} reason=${failure.reason} code=${failure.code ?? "-"} transient=${failure.transient ? 1 : 0}${why ? ` checks=${why}` : ""}`;
}

/** The outcome of `first`, or null when it has not finished `waitMs` from now (it keeps running either way). */
export async function raceDeadline<O>(first: Promise<O>, waitMs: number): Promise<O | null> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), Math.max(0, waitMs)); });
  try { return await Promise.race([first, timeout]); } finally { clearTimeout(timer); }
}

/**
 * Phase timer for one upload: one journal line with the phases over 200 ms (no names, no Discord ids). Gap-free: `mark(name)`
 * attributes everything since the previous mark (or since `startedAt`, the request handler's first line) to `name`, and `time`
 * marks the wait before its task as `before:<name>`, so the printed phases plus `other` (what is left after the last mark: the
 * response and its close) always add up to `total`.
 */
export function createUploadTimer(startedAt = Date.now()) {
  const phases: Array<[string, number]> = [];
  let last = startedAt;
  const mark = (name: string, at = Date.now()) => { phases.push([name, at - last]); last = at; };
  // Lanes that run at the same time: each one's own time, printed apart (they overlap, so they are not part of the gap-free sum).
  const lanes: Array<[string, number]> = [];
  // Lanes still running when the line is printed (the response no longer waits for a slow one): named, with how long they have run.
  const running = new Map<string, number>();
  const lane = async <T>(name: string, task: () => Promise<T>): Promise<T> => {
    const began = Date.now();
    running.set(name, began);
    try { return await task(); } finally { running.delete(name); lanes.push([name, Date.now() - began]); }
  };
  return {
    mark,
    lane,
    /** Marks the wait before a block of concurrent lanes as `before:<name>` and the whole block (its slowest lane) as `<name>`. */
    async parallel<T>(name: string, task: () => Promise<T>): Promise<T> {
      mark(`before:${name}`);
      try { return await task(); } finally { mark(name); }
    },
    async time<T>(name: string, task: () => Promise<T>): Promise<T> {
      mark(`before:${name}`);
      try { return await task(); } finally { mark(name); }
    },
    line(guildId: string, bytes: number, officer: boolean): string {
      const total = Date.now() - startedAt;
      const spent = phases.reduce((sum, [, ms]) => sum + ms, 0);
      const slow = phases.filter(([, ms]) => ms > 200).map(([name, ms]) => `${name}:${ms}`);
      slow.push(`other:${Math.max(0, total - spent)}`);
      const overlapped = lanes.filter(([, ms]) => ms > 200).map(([name, ms]) => `${name}~${ms}`);
      for (const [name, began] of running) overlapped.push(`${name}~${Date.now() - began}+running`);
      return `upload guild=${createHash("sha256").update(guildId).digest("hex").slice(0, 8)} total=${total} bytes=${bytes} officer=${officer ? 1 : 0}${overlapped.length ? ` lanes=${overlapped.join(",")}` : ""} phases=${slow.join(",")}`;
    }
  };
}
