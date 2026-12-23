import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { WebResponse } from "./web-app.js";

// The leaderboards landing page after a bot restart (23 December 2026).
// A restart empties the leaderboard caches, a cold landing page takes 25 to 36 seconds to build and the website gives up after 17,
// so for about a minute after every redeploy (and every memory-limit restart) the page answered 502 and the uptime watch alerted
// (22 December, 5:46 PM and 7:35 PM). The last good copy for a signed-out visitor is now kept in memory and on disk: when a fresh
// build takes longer than the budget, that copy is served at once and the build carries on in the background to replace it.
// A copy is never served past maxAgeMs, never to a signed-in visitor, and drop() (the leaderboard cache's clear, called when a guild
// hides its pages or a member hides a profile) deletes every copy, so a hidden name never comes back from a snapshot.

export interface LandingSnapshots {
  /** Builds the page with `render`; past the budget, answers with the last good copy for `key` when there is one. */
  serve(key: string, render: () => Promise<WebResponse | null>): Promise<WebResponse | null>;
  /** Forgets every copy, in memory and on disk. */
  drop(): void;
}

export interface LandingSnapshotOptions {
  /** Where copies outlive a restart; memory only without it. */
  dir?: string;
  /** How long a visitor waits for a fresh build before getting the copy (the website waits 17 s). */
  budgetMs?: number;
  /** The oldest copy still worth showing. */
  maxAgeMs?: number;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
}

interface Copy { at: number; status: number; headers: Record<string, string | string[]>; body: string }

const KEY = /^[a-z0-9-]{1,40}$/;
export const defaultLandingSnapshotDir = (): string => resolve(process.cwd(), "backups", "leaderboard-landing");

export function createLandingSnapshots(options: LandingSnapshotOptions = {}): LandingSnapshots {
  const budgetMs = options.budgetMs ?? 8_000;
  const maxAgeMs = options.maxAgeMs ?? 12 * 3_600_000;
  const now = options.now ?? Date.now;
  const wait = options.wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms).unref?.()));
  const memory = new Map<string, Copy>();
  // Bumped by drop(): a build that started before it never saves its copy afterwards.
  let generation = 0;
  let droppedAt = -Infinity;

  const file = (key: string) => join(options.dir!, `${key}.json`);
  async function fromDisk(key: string): Promise<Copy | null> {
    if (!options.dir) return null;
    try {
      const copy = JSON.parse(await readFile(file(key), "utf8")) as Copy;
      return typeof copy.at === "number" && copy.at > droppedAt && typeof copy.body === "string" && copy.status === 200 ? copy : null;
    } catch { return null; }
  }
  function remember(key: string, response: WebResponse, from: number): void {
    if (from !== generation) return;
    const copy: Copy = { at: now(), status: response.status, headers: response.headers, body: response.body };
    memory.set(key, copy);
    if (!options.dir) return;
    const dir = options.dir;
    void mkdir(dir, { recursive: true })
      .then(() => from === generation ? writeFile(file(key), JSON.stringify(copy)) : undefined)
      .catch(() => { /* memory still has it; the next build tries again */ });
  }
  const storable = (response: WebResponse | null): response is WebResponse =>
    !!response && response.status === 200 && !response.binaryBody && !("set-cookie" in response.headers);

  return {
    async serve(key, render) {
      if (!KEY.test(key)) return render();
      const from = generation;
      const building = render().then((response) => { if (storable(response)) remember(key, response, from); return response; });
      const late = Symbol("late");
      const first = await Promise.race([building, wait(budgetMs).then(() => late)]);
      if (first !== late) return first as WebResponse | null;
      const copy = memory.get(key) ?? await fromDisk(key);
      if (!copy || from !== generation || now() - copy.at > maxAgeMs) return building;
      memory.set(key, copy);
      building.catch(() => { /* the visitor already has the copy; the next visit builds again */ });
      return { status: 200, headers: { ...copy.headers, "cache-control": "no-store" }, body: copy.body };
    },
    drop() {
      generation++;
      droppedAt = now();
      memory.clear();
      if (options.dir) void rm(options.dir, { recursive: true, force: true }).catch(() => { /* a later drop or the age limit covers it */ });
    }
  };
}
