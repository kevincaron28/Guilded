import { useEffect, useState } from "react";
import { GuildedClient } from "../api";
import { readSupporter, saveSupporter, type Session } from "../storage";
import { supporterActive, type SupporterMark } from "./policy";

/**
 * Whether the signed-in member is a supporter (docs/plans/SUPPORTER_REMOVES_ADS.md): the kept answer first, so an offline
 * supporter sees no ad, then the server's (GET /api/v1/me/supporter). A server without the route changes nothing; a failed
 * check keeps the last answer. Signed out or in the sample guild: not a supporter.
 */
export function useSupporter(session: Session | null): boolean {
  const [mark, setMark] = useState<SupporterMark | null>(null);
  const credential = session?.companionCredential ?? null;
  const origin = session?.apiOrigin ?? null;
  useEffect(() => {
    if (!credential || !origin) { setMark(null); return; }
    let active = true;
    void readSupporter().then((kept) => { if (active && kept) setMark(kept); });
    void new GuildedClient(origin, credential).supporter().then((answer) => {
      if (!active || !answer) return;
      setMark(answer);
      void saveSupporter(answer);
    }).catch(() => {});
    return () => { active = false; };
  }, [credential, origin]);
  return supporterActive(mark, Date.now());
}
