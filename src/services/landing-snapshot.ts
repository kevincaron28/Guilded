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
// Website pick WP7 (23 December 2026): the same last good copy for the Dungeons, Characters, Duels, PvP and Raids boards
// (boardSnapshotKey), each bare board per edition and language. At most maxEntries copies are kept (the oldest goes first), and a page
// larger than maxBodyBytes is never kept, so the copies stay a few megabytes of the bot's heap (memory-limits.ts).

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
  /** Copies kept in memory at once (default 24: six boards, two languages, a spare edition); the oldest is forgotten first. */
  maxEntries?: number;
  /** A page longer than this (characters) is never kept (default 3,000,000). */
  maxBodyBytes?: number;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
}

interface Copy { at: number; status: number; headers: Record<string, string | string[]>; body: string }

const KEY = /^[a-z0-9-]{1,40}$/;

// The boards whose bare page (no filter, no search, no page number) gets a last good copy, by their address.
const SNAPSHOT_BOARDS: Readonly<Record<string, string>> = {
  "/leaderboards/": "", "/leaderboards/dungeons/": "dungeons", "/leaderboards/characters/": "characters",
  "/leaderboards/duels/": "duels", "/leaderboards/pvp/": "pvp", "/leaderboards/raids/": "raids"
};

/** The copy's key for a signed-out visitor's bare board page (only `lang` and `edition` in the query), else null. The landing page keeps
 * #1871's key (`forever-en`), so the copies already on disk still serve; `edition` must be a checked edition name. */
export function boardSnapshotKey(request: { path: string; method: string; query: URLSearchParams }, signedIn: boolean, edition: string, lang: string): string | null {
  if (signedIn || request.method !== "GET" || !Object.hasOwn(SNAPSHOT_BOARDS, request.path)) return null;
  if (![...request.query.keys()].every((key) => key === "lang" || key === "edition")) return null;
  const board = SNAPSHOT_BOARDS[request.path]!;
  const key = `${board ? `${board}-` : ""}${edition}-${lang}`;
  return KEY.test(key) ? key : null;
}
export const defaultLandingSnapshotDir = (): string => resolve(process.cwd(), "backups", "leaderboard-landing");

export function createLandingSnapshots(options: LandingSnapshotOptions = {}): LandingSnapshots {
  const budgetMs = options.budgetMs ?? 8_000;
  const maxAgeMs = options.maxAgeMs ?? 12 * 3_600_000;
  const maxEntries = Math.max(1, options.maxEntries ?? 24);
  const maxBodyBytes = options.maxBodyBytes ?? 3_000_000;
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
  // Map order is insertion order: a key set again moves to the end, so the first key is the oldest copy.
  function keep(key: string, copy: Copy): void {
    memory.delete(key);
    memory.set(key, copy);
    while (memory.size > maxEntries) memory.delete(memory.keys().next().value!);
  }
  function remember(key: string, response: WebResponse, from: number): void {
    if (from !== generation) return;
    const copy: Copy = { at: now(), status: response.status, headers: response.headers, body: response.body };
    keep(key, copy);
    if (!options.dir) return;
    const dir = options.dir;
    void mkdir(dir, { recursive: true })
      .then(() => from === generation ? writeFile(file(key), JSON.stringify(copy)) : undefined)
      .catch(() => { /* memory still has it; the next build tries again */ });
  }
  const storable = (response: WebResponse | null): response is WebResponse =>
    !!response && response.status === 200 && !response.binaryBody && !("set-cookie" in response.headers)
      && typeof response.body === "string" && response.body.length <= maxBodyBytes;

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
      keep(key, copy);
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
