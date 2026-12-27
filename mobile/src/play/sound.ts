// Sounds and haptics of the run. Short effects play from small pools of expo-audio players so a burst of hits never cuts
// itself off; the music (menu theme, dungeon loop, boss theme) runs under the fight. Silent mode on the phone silences them (playsInSilentMode: false), and
// the pause menu has its own switch. Haptics: light on a hit taken, success on a level-up, heavy when the boss arrives.
import { Platform } from "react-native";
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useRef } from "react";
import type { HeroId } from "./engine";
import { readSoundOn } from "./save";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const FILES: Record<string, number> = {
  hit: require("../../assets/play/sfx/hit.wav"), kill: require("../../assets/play/sfx/kill.wav"), hurt: require("../../assets/play/sfx/hurt.wav"),
  shard0: require("../../assets/play/sfx/shard0.wav"), shard1: require("../../assets/play/sfx/shard1.wav"), shard2: require("../../assets/play/sfx/shard2.wav"),
  levelup: require("../../assets/play/sfx/levelup.wav"), pick: require("../../assets/play/sfx/pick.wav"), tap: require("../../assets/play/sfx/tap.wav"),
  whoosh: require("../../assets/play/sfx/whoosh.wav"), horn: require("../../assets/play/sfx/horn.wav"), chest: require("../../assets/play/sfx/chest.wav"),
  victory: require("../../assets/play/sfx/victory.wav"), defeat: require("../../assets/play/sfx/defeat.wav"), beep: require("../../assets/play/sfx/beep.wav"),
  go: require("../../assets/play/sfx/go.wav"),
  suck: require("../../assets/play/sfx/suck.wav"), boom: require("../../assets/play/sfx/boom.wav"), ready: require("../../assets/play/sfx/ready.wav"),
  // Kenney "RPG Audio" (CC0): foley layered over the generated cues
  slice: require("../../assets/play/sfx/k-slice.mp3"), slice2: require("../../assets/play/sfx/k-slice2.mp3"), chop: require("../../assets/play/sfx/k-chop.mp3"),
  draw: require("../../assets/play/sfx/k-draw.mp3"), coins: require("../../assets/play/sfx/k-coins.mp3"), latch: require("../../assets/play/sfx/k-latch.mp3"),
  click: require("../../assets/play/sfx/k-click.mp3"), leather: require("../../assets/play/sfx/k-leather.mp3"), flip: require("../../assets/play/sfx/k-flip.mp3"),
  // "Can't Stop Winning" by Jonathan Shaw (www.jshaw.co.uk), CC-BY 3.0: the first 24 s as the victory fanfare
  fanfare: require("../../assets/play/music/victory.mp3")
};
/** Music, by Jonathan Shaw (www.jshaw.co.uk), CC-BY 3.0, credited in Settings > Credits. Mono 64 kbps cuts. */
export const TRACKS = {
  menu: require("../../assets/play/music/menu.mp3"), dungeon: require("../../assets/play/music/dungeon.mp3"), boss: require("../../assets/play/music/boss.mp3")
} as Record<"menu" | "dungeon" | "boss", number>;
/** Each hero's own weapon has its own sound (gen-play-sfx.mjs; heft.ts names the cue). Only the hero in the fight is loaded. */
const CASTS: Record<HeroId, number> = {
  warrior: require("../../assets/play/sfx/cast_warrior.wav"), paladin: require("../../assets/play/sfx/cast_paladin.wav"), hunter: require("../../assets/play/sfx/cast_hunter.wav"),
  rogue: require("../../assets/play/sfx/cast_rogue.wav"), priest: require("../../assets/play/sfx/cast_priest.wav"), shaman: require("../../assets/play/sfx/cast_shaman.wav"),
  mage: require("../../assets/play/sfx/cast_mage.wav"), warlock: require("../../assets/play/sfx/cast_warlock.wav"), druid: require("../../assets/play/sfx/cast_druid.wav")
};
/* eslint-enable @typescript-eslint/no-require-imports */
/** How loud each is: the heavy ones over the crowd, the quick ones under it. */
const CAST_VOLUME: Record<HeroId, number> = { warrior: 0.75, paladin: 0.5, hunter: 0.6, rogue: 0.35, priest: 0.35, shaman: 0.45, mage: 0.4, warlock: 0.4, druid: 0.5 };
/** The shortest time (ms) between two: with haste a spell comes several times a second. */
const CAST_GAP = 240;

/** Cue names the game uses that map to another file or to a haptic only. */
const ALIAS: Record<string, string> = { elite: "chest", bossdown: "victory", heal: "pick", deal: "flip" };
/** Extra files played with a cue: the foley on top of the generated tone. A hit alternates between two slices. */
const LAYER: Record<string, string[]> = { kill: ["chop"], whoosh: ["draw"], chest: ["latch", "coins"], tap: ["click"], pick: ["leather"], victory: ["fanfare"] };
const VOLUME: Record<string, number> = { hit: 0.2, slice: 0.45, slice2: 0.45, kill: 0.35, chop: 0.55, shard0: 0.3, shard1: 0.3, shard2: 0.3, tap: 0.4, click: 0.5,
  whoosh: 0.3, draw: 0.6, flip: 0.7, coins: 0.6, latch: 0.6, leather: 0.6, hurt: 0.8, fanfare: 0.7, suck: 0.7, boom: 1, ready: 0.5 };
const POOL: Record<string, number> = { flip: 3, hit: 3, slice: 2, slice2: 2, kill: 3, chop: 2, shard0: 2, shard1: 2, shard2: 2 };
const MUSIC_VOLUME = 0.4;
/**
 * The sounds of a crowd being mown, and the shortest time (ms) between two of the same. On Android every play() makes the game wait
 * for the phone's main thread, which is busy drawing: a big fight asked for over a hundred a second and spent most of each frame
 * waiting on sound. At most one of these also starts per frame (CROWD_GAP).
 */
const CROWD_CUES: Record<string, number> = { hit: 130, kill: 100, shard0: 70, shard1: 70, shard2: 70 };
const CROWD_GAP = 30;
/** Close kills or hits: past this gap (ms) a cue plays all its layers, inside it they take turns. */
const LAYER_GAP = 260;

/** One music player for the whole app: the menu theme, the dungeon loop and the boss fight hand over to each other. */
class Music {
  private player: AudioPlayer | null = null;
  private track: keyof typeof TRACKS | null = null;
  play(track: keyof typeof TRACKS | null): void {
    if (track === this.track) { try { if (track) this.player?.play(); } catch { /* no sound */ } return; }
    try { this.player?.remove(); } catch { /* gone */ }
    this.player = null; this.track = track;
    if (!track) return;
    try {
      const p = createAudioPlayer(TRACKS[track]); p.loop = true; p.volume = MUSIC_VOLUME; p.play();
      this.player = p;
    } catch { this.player = null; }
  }
  /** The track to fall back to when a fight ends (Trash Pull's menu theme; none in the Guilded app). */
  idle: keyof typeof TRACKS | null = null;
  pause(): void { try { this.player?.pause(); } catch { /* no sound */ } }
  get current(): keyof typeof TRACKS | null { return this.track; }
}
export const music = new Music();

/** A few players for one cue, so a burst never cuts itself off. */
interface Pool { players: AudioPlayer[]; rates: number[]; /** Started before, and never paused since. */ live: boolean[]; next: number }
/**
 * Every fight's players, made once and kept. There are some forty, and on Android each one holds up the game and the screen while
 * it is made: made together as a fight opened (and freed as it closed), they were a freeze at both ends. Now they are made one at
 * a time with a pause between, first the ones a fight needs first; a cue whose player is not there yet is silent.
 */
const BANK = new Map<string, Pool>();
const FIRST = ["go", "tap", "hit", "slice", "kill", "shard0", "whoosh", "flip", "pick", "leather", "hurt", "suck", "boom", "ready", "levelup", "horn", "beep"];
/** The pause between two (ms): longer once a fight is on, so no two frames in a row are late. */
const PLAYER_GAP = { home: 40, fight: 160 };
let filling = false, fighting = false;
let castOf: HeroId | null = null;
const pause = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); });

async function fillBank(): Promise<void> {
  if (filling) return;
  filling = true;
  try {
    for (const name of [...FIRST, ...Object.keys(FILES).filter((n) => !FIRST.includes(n))]) {
      let pool = BANK.get(name);
      if (!pool) { pool = { players: [], rates: [], live: [], next: 0 }; BANK.set(name, pool); }
      while (pool.players.length < (POOL[name] ?? 1)) {
        const p = createAudioPlayer(FILES[name]!);
        p.volume = VOLUME[name] ?? 0.8;
        pool.players.push(p); pool.rates.push(1); pool.live.push(false);
        await pause(fighting ? PLAYER_GAP.fight : PLAYER_GAP.home);
      }
    }
  } catch { /* no sound on this phone, or no more players: the ones made so far play */ }
  filling = false;
}
/** Makes the fight's players ahead of the first fight, while nothing else is going on. */
export const warmSounds = (): void => { void fillBank(); };

export class Sound {
  private pools = BANK;
  private lastCue = new Map<string, number>();
  private lastCrowd = 0;
  private turn = 0;
  on = true;
  private fight: "dungeon" | "boss" = "dungeon";
  private slices = 0;
  private ready = false;

  async start(on: boolean, hero?: HeroId): Promise<void> {
    this.on = on;
    try {
      await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: "mixWithOthers", shouldPlayInBackground: false });
    } catch { /* the defaults are fine */ }
    try {
      if (hero && hero !== castOf) {
        const old = BANK.get("cast");
        const players = [0, 1].map(() => { const p = createAudioPlayer(CASTS[hero]); p.volume = CAST_VOLUME[hero]; return p; });
        BANK.set("cast", { players, rates: [1, 1], live: [false, false], next: 0 });
        castOf = hero;
        for (const p of old?.players ?? []) { try { p.remove(); } catch { /* gone */ } }
      }
      // the phone pauses every player when the app leaves the screen
      for (const pool of BANK.values()) pool.live.fill(false);
      this.ready = true; fighting = true;
      if (on) void fillBank();
    } catch { this.ready = false; }
  }

  setOn(on: boolean): void {
    this.on = on;
    if (!on) music.pause(); else { void fillBank(); this.music(true); }
  }

  /** The fight's music: the dungeon loop, or the boss theme once the boss is up. */
  music(play: boolean): void {
    if (!this.ready) return;
    // the phone pauses every player when the app leaves the screen: each one is started afresh after a break
    for (const pool of this.pools.values()) pool.live.fill(false);
    if (play && this.on) music.play(this.fight); else music.pause();
  }

  /** The boss arrived: switch to the boss theme. */
  bossFight(): void {
    this.fight = "boss";
    if (this.on && this.ready && music.current) music.play("boss");
  }

  /** Play a cue; `rate` above or below 1 raises or lowers its pitch (hits vary a little, a run of shard pickups climbs). */
  play(cue: string, rate = 1): void {
    this.haptic(cue);
    if (!this.on || !this.ready) return;
    if (cue === "boss") { this.bossFight(); return; }
    if (cue.startsWith("cast_")) {
      const now = Date.now();
      if (now - (this.lastCue.get("cast") ?? 0) < CAST_GAP) return;
      this.lastCue.set("cast", now); this.lastCrowd = now;
      this.fire("cast", rate);
      return;
    }
    const name = ALIAS[cue] ?? cue;
    const gap = CROWD_CUES[name];
    if (gap) {
      const now = Date.now(), kind = name.startsWith("shard") ? "shard" : name, since = now - (this.lastCue.get(kind) ?? 0);
      if (since < gap || now - this.lastCrowd < CROWD_GAP) return;
      this.lastCue.set(kind, now); this.lastCrowd = now;
      if (since < LAYER_GAP && kind !== "shard") {
        const one = name === "kill" ? ["kill", "chop"] : ["hit", "slice", "hit", "slice2"];
        this.fire(one[this.turn++ % one.length]!, rate);
        return;
      }
    }
    this.fire(name, rate);
    if (name === "hit") this.fire(this.slices++ % 2 ? "slice2" : "slice", rate);
    for (const extra of LAYER[name] ?? []) this.fire(extra, name === "kill" ? rate : 1);
  }

  private fire(name: string, rate = 1): void {
    const pool = this.pools.get(name);
    if (!pool?.players.length) return;
    const at = pool.next, player = pool.players[at]!;
    pool.next = (at + 1) % pool.players.length;
    try {
      // the pitch follows the speed (no pitch correction): a 5% faster pickup is a step higher, as the genre does it
      // (the speed it already has is remembered here: asking the player waits for the phone's main thread)
      if (Math.abs(rate - pool.rates[at]!) > 0.02) { player.shouldCorrectPitch = false; player.setPlaybackRate(Math.max(0.5, Math.min(2, rate))); pool.rates[at] = rate; }
    } catch { /* a player that cannot change speed plays at its own */ }
    try {
      void player.seekTo(0);
      // Android: a player once started plays again from a rewind alone, and play() would hold the game until the phone's main thread is free
      if (Platform.OS !== "android" || !pool.live[at]) { player.play(); pool.live[at] = true; }
    } catch { /* a busy audio device skips one */ }
  }

  private haptic(cue: string): void {
    if (Platform.OS === "web") return;
    try {
      if (cue === "hurt") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      else if (cue === "levelup" || cue === "elite") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      else if (cue === "horn" || cue === "bossdown" || cue === "boom") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      else if (cue === "pick" || cue === "tap" || cue === "ready" || cue === "suck") void Haptics.selectionAsync();
    } catch { /* no haptics on this phone */ }
  }

  /** The fight is over: its music goes, its players stay for the next one. */
  stop(): void {
    music.play(this.on ? music.idle : null);
    this.ready = false; fighting = false;
  }
}

/**
 * A few cues for a screen outside the fight (the result screens): their own small players, made when the screen opens (if
 * sound is on) and freed when it closes, so a reward can land with a sound after the fight's players are gone.
 * Returns play(cue, delayMs?): later calls are cancelled when the screen closes.
 */
export function useCues(names: string[]): (cue: string, delayMs?: number) => void {
  const players = useRef(new Map<string, AudioPlayer>());
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const key = names.join(",");
  useEffect(() => {
    let live = true;
    const made = players.current;
    void readSoundOn().then((on) => {
      if (!live || !on) return;
      for (const n of key.split(",")) {
        const file = FILES[ALIAS[n] ?? n];
        if (!file) continue;
        try { const p = createAudioPlayer(file); p.volume = VOLUME[ALIAS[n] ?? n] ?? 0.8; made.set(n, p); } catch { /* no sound */ }
      }
    });
    const pending = timers.current;
    return () => {
      live = false;
      for (const t of pending) clearTimeout(t);
      for (const p of made.values()) { try { p.remove(); } catch { /* gone */ } }
      made.clear();
    };
  }, [key]);
  return useCallback((cue: string, delayMs = 0) => {
    const fire = () => { const p = players.current.get(cue); if (!p) return; try { void p.seekTo(0); p.play(); } catch { /* skip */ } };
    if (delayMs > 0) timers.current.push(setTimeout(fire, delayMs)); else fire();
  }, []);
}
