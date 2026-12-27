// TEMPORARY (never merged): plays fights by itself, one after the other, for perfProbe.ts.
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import type { SessionInit } from "./session";
import { HEROES, type HeroId } from "./engine";
import { AllySession } from "../coop/allies";
import { DUNGEONS, RAID_BOSSES, type Seat } from "../coop/party";
import { newHero, stageRun, type HeroSave } from "../campaign/progress";
import { SLOTS, lootRng, makeItem } from "../campaign/gear";
import { ZONES, ensureCampaignContent } from "../campaign/content";
import { loadGame, warmGame } from "./skiaReady";
import type { GameScreen } from "./GameScreen";
import * as probe from "./perfProbe";

const SECS = 28;
function geared(hero: HeroId, level: number, seed: number): HeroSave {
  const h = newHero(hero); h.level = level;
  const rng = lootRng(seed);
  SLOTS.forEach((slot, i) => { h.gear[slot] = makeItem(slot, i % 2 ? 4 : 3, level + 4, level > 55 ? 7 : 0, rng); });
  return h;
}
const seats = (n: number, level: number): Seat[] => Array.from({ length: n }, (_, i) => { const hero = HEROES[(i * 2 + 3) % HEROES.length]!.id; return { name: `P${i}`, hero, save: geared(hero, level, i + 1) }; });
const INIT: SessionInit = { mode: "coop", seed: 1, day: null, hero: "warrior" };
const LIST: { name: string; init?: () => SessionInit; make?: () => AllySession }[] = [
  { name: "solo-first", init: () => solo(7) }, { name: "solo-again", init: () => solo(8) },
  { name: "party3", make: () => new AllySession(DUNGEONS[4]!.stage.id, seats(3, DUNGEONS[4]!.stage.level), 7, false, {}) },
  { name: "party5", make: () => new AllySession(DUNGEONS[4]!.stage.id, seats(5, DUNGEONS[4]!.stage.level), 7, false, {}) },
  { name: "raid5", make: () => new AllySession(RAID_BOSSES[1]!.stage.id, seats(5, RAID_BOSSES[1]!.stage.level), 7, false, {}) },
  { name: "solo-last", init: () => solo(9) }
];
function solo(seed: number): SessionInit {
  ensureCampaignContent();
  const stage = ZONES[4]!.stages.find((x) => x.kind === "dungeon") ?? ZONES[4]!.stages[2]!;
  return { mode: "campaign", seed, day: null, hero: "mage", run: stageRun("mage", geared("mage", stage.level, 3), stage.id, seed) };
}
export function PerfRunner() {
  const [Game, setGame] = useState<{ screen: typeof GameScreen } | null>(null);
  const [at, setAt] = useState(-1);
  const [up, setUp] = useState<{ init: SessionInit; make?: (() => AllySession) | undefined } | null>(null);
  useEffect(() => { setTimeout(() => { void warmGame().catch(() => undefined); }, 2500); void loadGame().then((screen) => setGame({ screen })); const t = setTimeout(() => setAt(0), 8000); return () => clearTimeout(t); }, []);
  useEffect(() => {
    const it = LIST[at];
    if (at >= LIST.length) console.log("PERF-DONE");
    if (!it) return;
    console.log(`PERF-START ${it.name}`);
    probe.begin(it.name);
    setUp({ init: it.init ? it.init() : INIT, make: it.make });
    const t = setTimeout(() => { probe.end(); setUp(null); setTimeout(() => setAt(at + 1), 5000); }, SECS * 1000);
    return () => clearTimeout(t);
  }, [at]);
  return <View style={{ flex: 1, backgroundColor: "#140c22" }}><Text style={{ color: "#fff", marginTop: 60 }}>{`perf ${at}`}</Text>
    {Game && up ? <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}><Game.screen key={at} lang="en" init={up.init} guild={null} submit={null} practiceBest={0} onExit={() => undefined} onPracticeAgain={() => undefined} onScore={() => undefined}
      onFinish={() => undefined} {...(up.make ? { makeSession: up.make } : {})} /></View> : null}</View>;
}
