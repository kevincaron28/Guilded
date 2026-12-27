// TEMPORARY (never merged): a fight of five made-up players on the real online code, driven by hand, for the pictures of the shield.
import { useEffect, useState } from "react";
import { View } from "react-native";
import type { SessionInit } from "./session";
import { HEROES, type HeroId } from "./engine";
import { CoopSession } from "../coop/session";
import { allyInput } from "../coop/allies";
import { DUNGEONS, type Seat } from "../coop/party";
import { seatAccountOf } from "../campaign/account";
import { newHero, type HeroSave } from "../campaign/progress";
import { SLOTS, lootRng, makeItem } from "../campaign/gear";
import { ensureCampaignContent } from "../campaign/content";
import { ensureCampaignVisuals } from "../campaign/visuals";
import type { CoopLink } from "../coop/relay";
import { loadGame, warmGame } from "./skiaReady";
import type { GameScreen } from "./GameScreen";

const INIT: SessionInit = { mode: "coop", seed: 1, day: null, hero: "warrior" };
const LEVEL = 24, NAMES = ["Adventurer", "Tessaline", "Brix", "Oakhollow", "Juniper"], WHO: HeroId[] = ["mage", "warrior", "priest", "hunter", "rogue"] as HeroId[];
function geared(hero: HeroId, seed: number): HeroSave {
  const h = newHero(hero); h.level = LEVEL; const rng = lootRng(seed);
  SLOTS.forEach((slot, i) => { h.gear[slot] = makeItem(slot, i % 2 ? 4 : 3, LEVEL + 4, 0, rng); });
  return h;
}
export function ShieldShot() {
  const [up, setUp] = useState<{ screen: typeof GameScreen; make: () => CoopSession } | null>(null);
  useEffect(() => {
    ensureCampaignContent(); ensureCampaignVisuals();
    void warmGame().catch(() => undefined);
    void loadGame().then((screen) => {
      const q = new URLSearchParams(location.search), size = Number(q.get("n") ?? 5), at = Number(q.get("d") ?? 3), seed = Number(q.get("seed") ?? 5);
      const seats: Seat[] = WHO.slice(0, size).map((hero, i) => ({ name: NAMES[i]!, hero: HEROES.some((h) => h.id === hero) ? hero : HEROES[i]!.id, save: geared(hero, i + 1), account: seatAccountOf({ hall: {}, renown: 0, shield: true }) }));
      const stage = DUNGEONS[at]!.stage.id;
      let mine = { s: 0, p: -1 };
      const link = { frames: [] as number[][], start: { seed, dungeon: stage, heroic: false, heat: {}, in: 0 }, input: (s: number, p = -1) => { mine = { s, p: p >= 0 ? p : mine.p }; }, done: () => undefined };
      const make = () => {
        const session = new CoopSession(link as unknown as CoopLink, seats, 0);
        const w = window as unknown as Record<string, unknown>;
        w["shot"] = session;
        // the others read their cards for as long as people do: each their own time
        const read = [0, 34, 52, 41, 60];
        setInterval(() => {
          const party = session.party;
          while (link.frames.length < party.run.tick + 5 && party.run.phase === "play") {
            const row = seats.map((_, i) => {
              if (i === 0 && !w["auto"]) { const r = (((w["dir"] as number | undefined) ?? mine.s) << 2) | (mine.p + 1); mine.p = -1; return r; }
              const m = party.members[i]!, a = allyInput(party, i);
              const pick = m.offers.length && party.run.tick - (m.cardsAt ?? 0) >= (w["auto"] ? 12 : read[i]!) ? a.pick : -1;
              // real players spread out: each keeps to a side of me
              const me = party.members[0]!, far = Math.hypot(m.x - me.x, m.y - me.y) / 16;
              const stick = far < 95 ? [0, 14, 4, 6, 11][i]! : far < 125 && !w["auto"] ? 0 : a.stick;
              return (stick << 2) | (pick + 1);
            });
            link.frames.push(row);
          }
        }, 16);
        return session;
      };
      setUp({ screen, make });
    });
  }, []);
  return <View style={{ flex: 1, backgroundColor: "#140c22" }}>{up ? <up.screen lang={new URLSearchParams(location.search).get("lang") === "fr" ? "fr" : "en"} init={INIT} guild={null} submit={null} practiceBest={0} onExit={() => undefined}
    onPracticeAgain={() => undefined} onScore={() => undefined} onFinish={() => undefined} makeSession={up.make} heroLevel={LEVEL} playerName="Adventurer" /> : null}</View>;
}
