import { CallSpacer } from "./blizzard-items.js";
import { armoryId } from "./guild-armory-id.js";

// Blizzard's Armory (Profile API) for WoW Forever, with the bot's own Battle.net app and a client-credentials token (no member
// account involved). As of 20 Nov 2026 the API answers for Forever with `namespace=profile-forever-us` and an EMPTY realm segment:
//   GET https://us.api.blizzard.com/data/wow/guild//<slug>/roster?namespace=profile-forever-us&locale=en_US
// The slug keeps its accent ("québec-gold"; "quebec-gold" is another guild). Without credentials, or when Blizzard answers
// 403/404, every call returns null after one log line; nothing here ever throws into a scheduler.

export type ArmoryFetch = (url: string, init?: RequestInit) => Promise<Response>;
export const ARMORY_NAMESPACE = "profile-forever-us";
const API = "https://us.api.blizzard.com";
const MAX_BODY = 2_000_000;

/** A guild's Armory slug: lower case, spaces to hyphens, apostrophes removed, accents kept. */
export function guildSlug(name: string): string {
  return name.normalize("NFC").toLowerCase().replace(/['’‘`]/g, "").replace(/[^\p{L}\p{N}\s-]/gu, " ").trim().replace(/[\s-]+/g, "-").replace(/^-|-$/g, "");
}
/** Guild names compared the way the Armory does: NFC, lower case, collapsed spaces (accents matter: Québec is not Quebec). */
export const armoryNameKey = (name: string) => name.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

export const rosterUrl = (slug: string) => `${API}/data/wow/guild//${encodeURIComponent(slug)}/roster?namespace=${ARMORY_NAMESPACE}&locale=en_US`;
export const summaryUrl = (slug: string) => `${API}/data/wow/guild//${encodeURIComponent(slug)}?namespace=${ARMORY_NAMESPACE}&locale=en_US`;

export interface ArmoryMember { id: bigint; name: string; level: number | null; classId: number | null; raceId: number | null; rank: number | null }
export interface ArmoryGuildSummary { name: string; faction: string | null; memberCount: number | null; achievementPoints: number | null }
export interface ArmoryRoster { guild: { name: string | null; faction: string | null }; members: ArmoryMember[] }

const at = (value: unknown, ...path: string[]): unknown => {
  let current = value;
  for (const key of path) {
    if (!current || typeof current !== "object" || Array.isArray(current)) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
};
const int = (value: unknown, min: number, max: number) => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null;
const text = (value: unknown, max: number) => typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
const faction = (value: unknown) => { const type = text(at(value, "type"), 20) ?? text(value, 20); return type ? type.toUpperCase() : null; };

export function parseRoster(body: unknown): ArmoryRoster | null {
  const members = at(body, "members");
  if (!Array.isArray(members)) return null;
  const parsed: ArmoryMember[] = [];
  const seen = new Set<bigint>();
  for (const row of members.slice(0, 5000)) {
    const id = armoryId(at(row, "character", "id"));
    const name = text(at(row, "character", "name"), 40);
    if (id === null || !name || seen.has(id)) continue;
    seen.add(id);
    parsed.push({ id, name, level: int(at(row, "character", "level"), 1, 100), classId: int(at(row, "character", "playable_class", "id"), 1, 100),
      raceId: int(at(row, "character", "playable_race", "id"), 1, 100), rank: int(at(row, "rank"), 0, 19) });
  }
  return { guild: { name: text(at(body, "guild", "name"), 80), faction: faction(at(body, "guild", "faction")) }, members: parsed };
}

export function parseSummary(body: unknown): ArmoryGuildSummary | null {
  const name = text(at(body, "name"), 80);
  if (!name) return null;
  return { name, faction: faction(at(body, "faction")), memberCount: int(at(body, "member_count"), 0, 100_000), achievementPoints: int(at(body, "achievement_points"), 0, 10_000_000) };
}

export interface ArmoryClientOptions {
  clientId: string; clientSecret: string; fetch?: ArmoryFetch; now?: () => number; sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  /** Extra attempts after a 5xx or network error (default 2). */
  retries?: number;
  log?: (message: string) => void;
}
export interface ArmoryClient {
  fetchForeverGuildRoster(slug: string): Promise<ArmoryRoster | null>;
  fetchForeverGuildSummary(slug: string): Promise<ArmoryGuildSummary | null>;
  /** A character's picture links by Armory slug (full name, lower case, no realm), or null. Keys: avatar, avatar-sd, main-raw, main-sd-raw. */
  fetchForeverCharacterMedia(slug: string): Promise<ArmoryCharacterMedia | null>;
  /** The whole character sheet (profile, gear, talents, stats, professions, PvP); null when the character is unknown. */
  fetchForeverCharacterProfile?(slug: string): Promise<ArmoryProfile | null>;
  /** (13 Dec 2026) One call: the character's name, level, class and guild; null when unknown (or the call failed). */
  fetchForeverCharacterBasics?(slug: string): Promise<Omit<ArmoryProfile, "gear" | "specs" | "stats" | "professions" | "pvp"> | null>;
  /** Item level and icon of a static Forever item. */
  fetchForeverItemInfo?(itemId: number): Promise<ArmoryItemInfo | null>;
}
export interface ArmoryCharacterMedia { id: bigint | null; assets: Record<string, string> }

// ---------------------------------------------------------------------------------------------------------------------------
// Character sheet (10 Dec 2026). Probed on the server that day: with an EMPTY realm segment (`character//<slug>`) Forever answers
// the profile, equipment, specializations, statistics, professions and pvp-summary routes. Item levels come back empty on
// equipment, so they are read from the static item (`level`). Every parser is defensive: an unknown shape gives an empty part.

export interface ArmoryGearItem { slot: string; slotName: string | null; itemId: number; name: string; quality: string; enchants: string[] }
export interface ArmoryTalent { name: string; rank: number; spellId: number | null }
export interface ArmorySpec { name: string; points: number; talents: ArmoryTalent[] }
export interface ArmoryStat { key: string; value: number }
export interface ArmoryProfession { name: string; skill: number | null; max: number | null }
export interface ArmoryProfile {
  id: bigint | null; name: string; level: number | null; className: string | null; race: string | null; gender: string | null; faction: string | null; guild: string | null;
  gear: ArmoryGearItem[]; specs: ArmorySpec[]; stats: ArmoryStat[]; professions: ArmoryProfession[];
  pvp: { honorableKills: number | null; rank: number | null } | null;
  /** Blizzard's full-body picture (character-media "main-raw"), when it has one. */
  figureUrl?: string | null;
}
export interface ArmoryItemInfo { level: number | null; requiredLevel: number | null; icon: string | null }

const characterPath = (slug: string, part = "") => `${API}/profile/wow/character//${encodeURIComponent(slug)}${part ? `/${part}` : ""}?namespace=${ARMORY_NAMESPACE}&locale=en_US`;
const STATIC_NAMESPACE = "static-forever-us";
const CLASSIC_NAMESPACE = "static-classic1x-us";
const name = (value: unknown, max = 60) => text(at(value, "name"), max) ?? text(value, max);
const num = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;

export function parseEquipment(body: unknown): ArmoryGearItem[] {
  const list = at(body, "equipped_items");
  if (!Array.isArray(list)) return [];
  return list.slice(0, 30).flatMap((row): ArmoryGearItem[] => {
    const slot = text(at(row, "slot", "type"), 30), itemId = int(at(row, "item", "id"), 1, 10_000_000), itemName = text(at(row, "name"), 80);
    if (!slot || !itemId || !itemName) return [];
    const enchants = Array.isArray(at(row, "enchantments")) ? (at(row, "enchantments") as unknown[]).slice(0, 4).flatMap((e) => text(at(e, "display_string"), 80) ?? []) : [];
    return [{ slot, slotName: text(at(row, "slot", "name"), 30), itemId, name: itemName, quality: (text(at(row, "quality", "type"), 20) ?? "COMMON").toUpperCase(), enchants }];
  });
}

/** Talent trees: the active group's specializations with points spent and each talent's rank (Classic shape; tolerant). */
export function parseSpecializations(body: unknown): ArmorySpec[] {
  const groups = at(body, "specialization_groups");
  if (!Array.isArray(groups) || !groups.length) return [];
  const active = groups.find((g) => at(g, "is_active") === true) ?? groups[0];
  const specs = at(active, "specializations");
  if (!Array.isArray(specs)) return [];
  return specs.slice(0, 5).flatMap((spec): ArmorySpec[] => {
    const specName = text(at(spec, "specialization_name"), 40) ?? name(at(spec, "specialization"), 40);
    if (!specName) return [];
    const talents = Array.isArray(at(spec, "talents")) ? (at(spec, "talents") as unknown[]).slice(0, 40).flatMap((t): ArmoryTalent[] => {
      const talentName = text(at(t, "spell_tooltip", "spell", "name"), 60) ?? name(at(t, "talent"), 60);
      return talentName ? [{ name: talentName, rank: int(at(t, "talent_rank"), 0, 10) ?? 1, spellId: int(at(t, "spell_tooltip", "spell", "id"), 1, 10_000_000) }] : [];
    }) : [];
    const points = int(at(spec, "spent_points"), 0, 100) ?? talents.reduce((sum, t) => sum + t.rank, 0);
    return [{ name: specName, points, talents }];
  });
}

const STAT_KEYS = ["health", "power", "strength", "agility", "stamina", "intellect", "spirit", "armor", "attack_power", "melee_crit", "ranged_crit", "spell_crit", "dodge", "parry", "block", "spell_power", "mana_regen"];
export function parseStatistics(body: unknown): ArmoryStat[] {
  return STAT_KEYS.flatMap((key): ArmoryStat[] => {
    const raw = at(body, key);
    const value = num(raw) ?? num(at(raw, "effective")) ?? num(at(raw, "value"));
    return value === null ? [] : [{ key, value: Math.round(value * 100) / 100 }];
  });
}

export function parseProfessions(body: unknown): ArmoryProfession[] {
  const rows = [...(Array.isArray(at(body, "primaries")) ? at(body, "primaries") as unknown[] : []), ...(Array.isArray(at(body, "secondaries")) ? at(body, "secondaries") as unknown[] : [])];
  return rows.slice(0, 10).flatMap((row): ArmoryProfession[] => {
    const professionName = name(at(row, "profession"), 40);
    if (!professionName) return [];
    const tier = Array.isArray(at(row, "tiers")) ? (at(row, "tiers") as unknown[])[0] : row;
    return [{ name: professionName, skill: int(at(tier, "skill_points"), 0, 1000), max: int(at(tier, "max_skill_points"), 0, 1000) }];
  });
}

export function parseCharacterProfile(body: unknown): Omit<ArmoryProfile, "gear" | "specs" | "stats" | "professions" | "pvp"> | null {
  const characterName = text(at(body, "name"), 40);
  if (!characterName) return null;
  const rawId = at(body, "id");
  return { id: typeof rawId === "number" && Number.isSafeInteger(rawId) && rawId > 0 ? BigInt(rawId) : null, name: characterName,
    level: int(at(body, "level"), 1, 100), className: name(at(body, "character_class"), 30), race: name(at(body, "race"), 30),
    gender: text(at(body, "gender", "type"), 10), faction: faction(at(body, "faction")), guild: name(at(body, "guild"), 80) };
}

export function parseItemInfo(item: unknown, media: unknown): ArmoryItemInfo {
  const assets = at(media, "assets");
  const icon = Array.isArray(assets) ? assets.map((a) => (at(a, "key") === "icon" ? text(at(a, "value"), 300) : null)).find(Boolean) ?? null : null;
  return { level: int(at(item, "level"), 0, 1000) ?? int(at(item, "preview_item", "level", "value"), 0, 1000), requiredLevel: int(at(item, "required_level"), 0, 1000), icon };
}

/** A character's Armory slug: the full name, lower case, spaces to hyphens (Forever has no realm segment). */
export const characterSlug = guildSlug;
export const characterMediaUrl = (slug: string) => `${API}/profile/wow/character/${encodeURIComponent(slug)}/character-media?namespace=${ARMORY_NAMESPACE}&locale=en_US`;
export function parseCharacterMedia(body: unknown): ArmoryCharacterMedia | null {
  const assets: Record<string, string> = {};
  const list = at(body, "assets");
  if (Array.isArray(list)) for (const a of list.slice(0, 20)) {
    const key = at(a, "key"), value = at(a, "value");
    if (typeof key === "string" && typeof value === "string" && value.length < 500) assets[key] = value;
  }
  const rawId = at(at(body, "character"), "id");
  const id = typeof rawId === "number" && Number.isSafeInteger(rawId) && rawId > 0 ? BigInt(rawId) : null;
  return Object.keys(assets).length || id ? { id, assets } : null;
}

export function createArmoryClient(options: ArmoryClientOptions): ArmoryClient {
  const fetcher = options.fetch ?? ((url, init) => fetch(url, init));
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const timeoutMs = options.timeoutMs ?? 10_000;
  const retries = options.retries ?? 2;
  const log = options.log ?? ((message: string) => console.warn(message));
  const spacer = new CallSpacer(now, sleep, 100, 5000);
  const warned = new Set<string>();
  const warnOnce = (key: string, message: string) => { if (!warned.has(key)) { warned.add(key); log(message); } };
  let token: { value: string; until: number } | null = null;

  async function getToken(): Promise<string | null> {
    if (token && now() < token.until) return token.value;
    try {
      const response = await fetcher("https://oauth.battle.net/token", { method: "POST", redirect: "error", signal: AbortSignal.timeout(timeoutMs),
        headers: { "content-type": "application/x-www-form-urlencoded", authorization: `Basic ${Buffer.from(`${options.clientId}:${options.clientSecret}`).toString("base64")}` },
        body: "grant_type=client_credentials" });
      if (!response.ok) { warnOnce("token", `Armory: Battle.net token refused (${response.status}); skipping.`); return null; }
      const body: unknown = await response.json();
      const access = at(body, "access_token");
      if (typeof access !== "string" || !access || access.length > 4096) return null;
      const seconds = int(at(body, "expires_in"), 60, 86_400) ?? 3600;
      token = { value: access, until: now() + Math.max(60, seconds - 300) * 1000 };
      warned.delete("token");
      return access;
    } catch { warnOnce("token-net", "Armory: could not reach Battle.net for a token."); return null; }
  }

  /** The JSON body, or null on 403/404/any failure after the retries (logged once per kind). */
  async function get(url: string, kind: string): Promise<unknown> {
    for (let attempt = 0; attempt <= retries; attempt++) {
      const access = await getToken();
      if (!access) return null;
      if (!await spacer.take()) return null;
      try {
        const response = await fetcher(url, { redirect: "error", signal: AbortSignal.timeout(timeoutMs), headers: { authorization: `Bearer ${access}` } });
        if (response.status === 401) { token = null; continue; }
        if (response.status === 403 || response.status === 404) { warnOnce(`${kind}:${response.status}`, `Armory: ${kind} answered ${response.status}; nothing to sync.`); return null; }
        if (response.status === 429 || response.status >= 500) { await sleep(1000 * (attempt + 1)); continue; }
        if (!response.ok) { warnOnce(`${kind}:${response.status}`, `Armory: ${kind} answered ${response.status}.`); return null; }
        const body = await response.text();
        if (body.length > MAX_BODY) return null;
        return JSON.parse(body) as unknown;
      } catch { await sleep(1000 * (attempt + 1)); }
    }
    warnOnce(`${kind}:failed`, `Armory: ${kind} kept failing; will try again on the next run.`);
    return null;
  }

  return {
    async fetchForeverGuildRoster(slug) { return parseRoster(await get(rosterUrl(slug), "guild roster")); },
    async fetchForeverGuildSummary(slug) { return parseSummary(await get(summaryUrl(slug), "guild summary")); },
    async fetchForeverCharacterMedia(slug) { return parseCharacterMedia(await get(characterMediaUrl(slug), "character media")); },
    async fetchForeverCharacterBasics(slug) { return parseCharacterProfile(await get(characterPath(slug), "character profile")); },
    async fetchForeverCharacterProfile(slug) {
      const base = parseCharacterProfile(await get(characterPath(slug), "character profile"));
      if (!base) return null;
      const [gear, specs, stats, professions, pvp, media] = await Promise.all([
        get(characterPath(slug, "equipment"), "character equipment"), get(characterPath(slug, "specializations"), "character talents"),
        get(characterPath(slug, "statistics"), "character statistics"), get(characterPath(slug, "professions"), "character professions"),
        get(characterPath(slug, "pvp-summary"), "character pvp"), get(characterPath(slug, "character-media"), "character media")
      ]);
      const assets = parseCharacterMedia(media)?.assets ?? {};
      const figure = [assets["main-raw"], assets["main-sd-raw"]].find((url) => typeof url === "string" && /^https:\/\/render\.worldofwarcraft\.com\//.test(url)) ?? null;
      return { ...base, gear: parseEquipment(gear), specs: parseSpecializations(specs), stats: parseStatistics(stats), professions: parseProfessions(professions),
        figureUrl: figure, pvp: pvp ? { honorableKills: int(at(pvp, "honorable_kills"), 0, 100_000_000), rank: int(at(pvp, "pvp_rank"), 0, 20) ?? int(at(pvp, "pvp_rank", "id"), 0, 20) } : null };
    },
    async fetchForeverItemInfo(itemId) {
      if (!Number.isInteger(itemId) || itemId <= 0) return null;
      const [item, media] = await Promise.all([get(`${API}/data/wow/item/${itemId}?namespace=${STATIC_NAMESPACE}&locale=en_US`, "item"), get(`${API}/data/wow/media/item/${itemId}?namespace=${STATIC_NAMESPACE}&locale=en_US`, "item media")]);
      let info = item || media ? parseItemInfo(item, media) : null;
      // 10 Dec 2026: older items came back without an item level in the Forever namespace; the Classic Era copy of the same item has it.
      if (!info?.level) {
        const classic = await get(`${API}/data/wow/item/${itemId}?namespace=${CLASSIC_NAMESPACE}&locale=en_US`, "classic item");
        const level = classic ? parseItemInfo(classic, null).level : null;
        if (level) info = { level, requiredLevel: info?.requiredLevel ?? parseItemInfo(classic, null).requiredLevel, icon: info?.icon ?? null };
      }
      return info;
    }
  };
}

export function armoryClientFromEnv(env: { BATTLENET_CLIENT_ID?: string | undefined; BATTLENET_CLIENT_SECRET?: string | undefined }, fetcher?: ArmoryFetch): ArmoryClient | null {
  if (!env.BATTLENET_CLIENT_ID || !env.BATTLENET_CLIENT_SECRET) return null;
  return createArmoryClient({ clientId: env.BATTLENET_CLIENT_ID, clientSecret: env.BATTLENET_CLIENT_SECRET, ...(fetcher ? { fetch: fetcher } : {}) });
}
