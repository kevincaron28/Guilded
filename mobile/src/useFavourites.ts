import { useEffect, useState } from "react";
import { parseFavourites, toggleFavourite, type Favourite } from "./players";
import { readFavourites, saveFavourites } from "./storage";

/** Followed characters, kept on this phone (Stats > Find a player). */
export function useFavourites() {
  const [list, setList] = useState<Favourite[]>([]);
  useEffect(() => { let active = true; void readFavourites().then((raw) => { if (active) setList(parseFavourites(raw)); }); return () => { active = false; }; }, []);
  const save = (next: Favourite[]) => { setList(next); void saveFavourites(JSON.stringify(next)); };
  return {
    list,
    toggle: (player: { name: string; className: string | null; level: number | null }) => save(toggleFavourite(list, player)),
    /** Remember each one's best rank now, so the next visit shows how it moved. */
    remember: (ranks: Record<string, number | null>) => save(list.map((f) => ({ ...f, lastRank: ranks[f.name.toLowerCase()] ?? f.lastRank })))
  };
}
