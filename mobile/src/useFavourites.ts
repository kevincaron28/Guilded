import { useEffect, useState } from "react";
import { parseFavourites, toggleFavourite, type Favourite } from "./players";
import { readFavourites, saveFavourites } from "./storage";

/** Followed characters, kept on this phone (Stats > Players). Updates are functional, so a late call never drops a newer change. */
export function useFavourites() {
  const [list, setList] = useState<Favourite[]>([]);
  useEffect(() => { let active = true; void readFavourites().then((raw) => { if (active) setList(parseFavourites(raw)); }); return () => { active = false; }; }, []);
  const update = (change: (current: Favourite[]) => Favourite[]) => setList((current) => { const next = change(current); void saveFavourites(JSON.stringify(next)); return next; });
  return {
    list,
    toggle: (player: { name: string; className: string | null; level: number | null }) => update((current) => toggleFavourite(current, player)),
    /** Remember each one's best rank now, so the next visit shows how it moved. */
    remember: (ranks: Record<string, number | null>) => update((current) => current.map((f) => ({ ...f, lastRank: ranks[f.name.toLowerCase()] ?? f.lastRank })))
  };
}
