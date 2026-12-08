// One link to the server for the whole game: the online hub (account, friends, invites, matchmaking) and the co-op rooms
// share it, so friends see me online on every page and an invite can arrive anywhere.
import { useEffect, useState } from "react";
import { CoopLink, RELAY_URL } from "../coop/relay";
import { phoneIdentity } from "./identity";

let link: CoopLink | null = null;

export function sharedLink(): CoopLink {
  if (!link || link.state === "closed") link = new CoopLink(RELAY_URL, undefined, phoneIdentity);
  else link.wake();
  return link;
}

/** The shared link, re-rendering on every change. */
export function useLink(): CoopLink {
  const [l] = useState(sharedLink);
  const [, bump] = useState(0);
  useEffect(() => l.watch(() => bump((n) => n + 1)), [l]);
  return l;
}
