// Find a player, favourites and the PvP boards (phone app, December 2026). Public data only: /players/search.json and
// /leaderboards/pvp.json, the same rows as the website. Favourites live on this phone (storage.ts), never on the server.

const obj = (v: unknown): Record<string, unknown> | null => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const arr = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const str = (v: unknown, max = 80): string | null => typeof v === "string" && v ? v.slice(0, max) : null;
const int = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : null;
const num = (v: unknown): number => typeof v === "number" && Number.isFinite(v) ? v : 0;

export interface PlayerHit { id: string; name: string; realm: string | null; className: string | null; role: string | null; level: number | null; guild: string | null }
export interface PlayerSearch { players: PlayerHit[]; next: string | null }

export function parsePlayerSearch(body: unknown): PlayerSearch {
  const data = obj(body);
  if (!data || !Array.isArray(data.players)) throw new Error("The player search answer was not understood.");
  return {
    players: arr(data.players).flatMap((raw) => {
      const p = obj(raw);
      const id = str(p?.id, 40), name = str(p?.name, 60);
      return p && id && name ? [{ id, name, realm: str(p.realm), className: str(p.className, 30), role: str(p.role, 20), level: int(p.level), guild: str(p.guild) }] : [];
    }),
    next: str(data.next, 200)
  };
}

export const playerSearchUrl = (origin: string, query: string, className: string | null, after: string | null = null): string => {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim().slice(0, 40));
  if (className) params.set("class", className);
  if (after) params.set("after", after);
  return `${origin}/players/search.json${params.toString() ? `?${params.toString()}` : ""}`;
};

// ----- favourites -----

/** A followed character: its name and class, and the best rank seen when the list was last opened (to show ▲ / ▼). */
export interface Favourite { name: string; className: string | null; level: number | null; lastRank: number | null }
export const MAX_FAVOURITES = 20;

export function parseFavourites(raw: string): Favourite[] {
  try {
    return arr(JSON.parse(raw)).flatMap((value) => {
      const f = obj(value);
      const name = str(f?.name, 60);
      return f && name ? [{ name, className: str(f.className, 30), level: int(f.level), lastRank: int(f.lastRank) }] : [];
    }).slice(0, MAX_FAVOURITES);
  } catch { return []; }
}

export const isFavourite = (list: Favourite[], name: string) => list.some((f) => f.name.toLowerCase() === name.toLowerCase());

export function toggleFavourite(list: Favourite[], player: { name: string; className: string | null; level: number | null }): Favourite[] {
  if (isFavourite(list, player.name)) return list.filter((f) => f.name.toLowerCase() !== player.name.toLowerCase());
  return [{ name: player.name, className: player.className, level: player.level, lastRank: null }, ...list].slice(0, MAX_FAVOURITES);
}

/** How the best rank moved since the list was last opened: positive = climbed. Null the first time or without a rank. */
export function rankMove(fav: Favourite, rank: number | null): number | null {
  return fav.lastRank !== null && rank !== null ? fav.lastRank - rank : null;
}

// ----- PvP -----

export interface PvpPerson { name: string; realm: string | null; className: string | null; level: number | null; guild: string | null }
export interface PvpBoards {
  period: "week" | "all";
  world: { kills: number; deaths: number; players: (PvpPerson & { kills: number; deaths: number; defends: number; helped: number })[] };
  battlegrounds: { games: number; players: (PvpPerson & { games: number; wins: number; losses: number; winRate: number })[]; maps: { map: string; games: number; wins: number }[] };
}

const person = (p: Record<string, unknown>): PvpPerson | null => {
  const name = str(p.name, 60);
  return name ? { name, realm: str(p.realm), className: str(p.className, 30), level: int(p.level), guild: str(p.guild) } : null;
};

export function parsePvp(body: unknown): PvpBoards {
  const data = obj(body);
  if (!data) throw new Error("The PvP answer was not understood.");
  const world = obj(data.world) ?? {}, bg = obj(data.battlegrounds) ?? {};
  return {
    period: data.period === "all" ? "all" : "week",
    world: { kills: num(world.kills), deaths: num(world.deaths), players: arr(world.players).flatMap((raw) => {
      const p = obj(raw); const who = p ? person(p) : null;
      return p && who ? [{ ...who, kills: num(p.kills), deaths: num(p.deaths), defends: num(p.defends), helped: num(p.helped) }] : [];
    }) },
    battlegrounds: { games: num(bg.games), players: arr(bg.players).flatMap((raw) => {
      const p = obj(raw); const who = p ? person(p) : null;
      return p && who ? [{ ...who, games: num(p.games), wins: num(p.wins), losses: num(p.losses), winRate: num(p.winRate) }] : [];
    }), maps: arr(bg.maps).flatMap((raw) => { const m = obj(raw); const map = str(m?.map); return m && map ? [{ map, games: num(m.games), wins: num(m.wins) }] : []; }) }
  };
}

// ----- race to 60 (/leaderboards/levels.json) -----

export interface LevelRow { name: string; level: number; className: string | null; guild: string | null; reached60At: string | null }
export interface LevelBoard { total: number; at60: number; characters: LevelRow[] }

export function parseLevels(body: unknown): LevelBoard {
  const data = obj(body);
  if (!data || !Array.isArray(data.characters)) throw new Error("The race to 60 answer was not understood.");
  return {
    total: num(data.total), at60: num(data.at60),
    characters: arr(data.characters).flatMap((raw) => {
      const c = obj(raw);
      const name = str(c?.name, 60), level = int(c?.level);
      return c && name && level !== null ? [{ name, level, className: str(c.class, 30), guild: str(c.guild), reached60At: str(c.reached60At, 40) }] : [];
    })
  };
}
