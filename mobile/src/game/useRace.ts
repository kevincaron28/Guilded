// The weekly race behind every page (once, in GameApp): reads the race when the bot says one is open, sends a try that was kept while the
// phone was offline, and gives last week's titles.
import { useEffect } from "react";
import { readAccount, writeAccount, type Account } from "../campaign/account";
import type { CoopLink } from "../coop/relay";
import { raceTitles, sendPending } from "./race";
import { lockAccount } from "./seasonRun";

export function useRace(link: CoopLink, onChange: (a: Account) => void): void {
  const player = link.me?.id, open = link.raceOpen && link.state === "open", last = link.race?.last ?? null;
  useEffect(() => { if (player && open) void sendPending(link).then(() => link.askRace()); }, [player, open, link]);
  useEffect(() => {
    if (!last) return;
    void lockAccount(async () => { const a = await readAccount(); if (raceTitles(a, last)) { await writeAccount(a); onChange(a); } });
  // once for each finished week
  }, [last?.week]);
}
