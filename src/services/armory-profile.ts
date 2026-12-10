import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { characterSlug, type ArmoryClient, type ArmoryItemInfo, type ArmoryProfile } from "./blizzard-armory.js";

// Character sheets for website character pages (10 Dec 2026): the Blizzard Armory's gear, talents, stats, professions and PvP of
// a character that already has a public Guilded page. Blizzard's API terms ask that its data is refreshed or deleted within 30 days
// and that media is cached rather than hotlinked, so:
//   - a sheet is kept 12 hours (memory and disk), then fetched again; never served older than 7 days;
//   - static item data (item level, icon name) is kept 14 days;
//   - item icons are fetched once from render.worldofwarcraft.com and served from our own address (`/leaderboards/icon/<name>.jpg`).
// A page never waits long: a sheet that is not ready within `waitMs` is fetched in the background and shown on the next visit.

const SHEET_FRESH_MS = 12 * 3_600_000;
const SHEET_MAX_MS = 7 * 24 * 3_600_000;
const ITEM_MS = 14 * 24 * 3_600_000;
const ICON_HOST = "render.worldofwarcraft.com";
/** An icon key: "<render folder>~<file name>", e.g. "classic-us~inv_sword_39" from render.worldofwarcraft.com/classic-us/icons/56/inv_sword_39.jpg. */
const ICON_NAME = /^[a-z0-9-]{1,24}~[a-z0-9_-]{1,80}$/;
const MAX_ICON_BYTES = 200_000;

export interface SheetGear { slot: string; itemId: number; name: string; quality: string; enchants: string[]; level: number | null; icon: string | null }
export interface CharacterSheet extends Omit<ArmoryProfile, "gear" | "id"> { id: string | null; gear: SheetGear[]; fetchedAt: string }

/** The icon key from a Blizzard icon URL, or null for anything else. */
export function iconName(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.hostname !== ICON_HOST) return null;
    const match = /^\/([a-z0-9-]{1,24})\/icons\/\d+\/([a-z0-9_-]{1,80})\.jpg$/i.exec(parsed.pathname);
    if (!match) return null;
    const key = `${match[1]!.toLowerCase()}~${match[2]!.toLowerCase()}`;
    return ICON_NAME.test(key) ? key : null;
  } catch { return null; }
}
const iconUrl = (key: string) => { const [folder, file] = key.split("~"); return `https://${ICON_HOST}/${folder}/icons/56/${file}.jpg`; };

async function readJson<T>(file: string, maxAgeMs: number, now: number): Promise<T | null> {
  try {
    const info = await stat(file);
    if (now - info.mtimeMs > maxAgeMs) return null;
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch { return null; }
}
async function writeAtomic(file: string, data: string | Buffer): Promise<void> {
  try {
    await mkdir(join(file, ".."), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    await writeFile(temp, data);
    await rename(temp, file);
  } catch { /* best effort */ }
}

export const defaultSheetDir = (): string => resolve(process.cwd(), "backups", "armory-sheets");

export interface SheetDeps {
  client: Pick<ArmoryClient, "fetchForeverCharacterProfile" | "fetchForeverItemInfo"> | null;
  cacheDir?: string;
  now?: () => number;
  fetchIcon?: (url: string) => Promise<Buffer | null>;
  /** How long a page waits for a sheet that is not cached (default 2.5 s). */
  waitMs?: number;
}

async function fetchIconBytes(url: string): Promise<Buffer | null> {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(5000) });
  if (!response.ok) return null;
  const bytes = Buffer.from(await response.arrayBuffer());
  return bytes.length && bytes.length <= MAX_ICON_BYTES ? bytes : null;
}

export function createCharacterSheets(deps: SheetDeps) {
  const now = deps.now ?? Date.now;
  const waitMs = deps.waitMs ?? 2500;
  const memory = new Map<string, { at: number; sheet: CharacterSheet | null }>();
  const items = new Map<number, ArmoryItemInfo | null>();
  const inFlight = new Map<string, Promise<CharacterSheet | null>>();
  const dir = deps.cacheDir;

  async function itemInfo(id: number): Promise<ArmoryItemInfo | null> {
    if (items.has(id)) return items.get(id)!;
    const file = dir ? join(dir, "items-v2", `${id}.json`) : null;
    const onDisk = file ? await readJson<ArmoryItemInfo>(file, ITEM_MS, now()) : null;
    if (onDisk) { items.set(id, onDisk); return onDisk; }
    const info = await deps.client?.fetchForeverItemInfo?.(id).catch(() => null) ?? null;
    if (info) { if (items.size > 5000) items.clear(); items.set(id, info); if (file) await writeAtomic(file, JSON.stringify(info)); }
    return info;
  }

  async function build(slug: string): Promise<CharacterSheet | null> {
    const profile = await deps.client?.fetchForeverCharacterProfile?.(slug).catch(() => null) ?? null;
    if (!profile) return null;
    const infos = await Promise.all(profile.gear.map((g) => itemInfo(g.itemId)));
    const gear: SheetGear[] = profile.gear.map((g, i) => ({ slot: g.slot, itemId: g.itemId, name: g.name, quality: g.quality, enchants: g.enchants, level: infos[i]?.level ?? null, icon: iconName(infos[i]?.icon ?? null) }));
    return { ...profile, id: profile.id?.toString() ?? null, gear, fetchedAt: new Date(now()).toISOString() };
  }

  function refresh(slug: string): Promise<CharacterSheet | null> {
    const running = inFlight.get(slug);
    if (running) return running;
    const work = build(slug).then(async (sheet) => {
      if (sheet || !memory.has(slug)) { if (memory.size > 500) memory.delete(memory.keys().next().value as string); memory.set(slug, { at: now(), sheet }); }
      if (sheet && dir) await writeAtomic(join(dir, `${slug}.v2.json`), JSON.stringify(sheet));
      return sheet;
    }).finally(() => inFlight.delete(slug));
    inFlight.set(slug, work);
    return work;
  }

  return {
    /** The sheet of a character by full name ("First Last"), or null (none yet, unknown, or no Battle.net app). */
    async forName(fullName: string): Promise<CharacterSheet | null> {
      if (!deps.client) return null;
      const slug = characterSlug(fullName);
      if (!slug || !slug.includes("-")) return null;
      let held = memory.get(slug);
      if (!held && dir) {
        const disk = await readJson<CharacterSheet>(join(dir, `${slug}.v2.json`), SHEET_MAX_MS, now());
        if (disk) { held = { at: Date.parse(disk.fetchedAt) || 0, sheet: disk }; memory.set(slug, held); }
      }
      if (held && now() - held.at < SHEET_FRESH_MS) return held.sheet;
      const fresh = refresh(slug);
      if (held?.sheet && now() - held.at < SHEET_MAX_MS) return held.sheet;
      const timeout = new Promise<null>((done) => setTimeout(() => done(null), waitMs).unref?.());
      return Promise.race([fresh, timeout]);
    },
    /** An item icon by its file name, fetched once and kept on disk. */
    async icon(name: string): Promise<Buffer | null> {
      if (!ICON_NAME.test(name)) return null;
      const file = dir ? join(dir, "icons", `${name}.jpg`) : null;
      if (file) { try { return await readFile(file); } catch { /* not cached yet */ } }
      const bytes = await (deps.fetchIcon ?? fetchIconBytes)(iconUrl(name)).catch(() => null);
      if (bytes && file) await writeAtomic(file, bytes);
      return bytes;
    }
  };
}
export type CharacterSheets = ReturnType<typeof createCharacterSheets>;
